'use strict';

// Loaded lazily: electron-updater pulls in its own dependency tree, and a missing or
// damaged package in an installed build must disable updates, not crash the app on
// startup. Users hit exactly that with "Cannot find module 'fs-extra'".
let autoUpdater = null;
let updaterLoadError = null;

// The 3-Series cap was lifted by the owner on 2026-11-27. An empty value means no
// ceiling: every published release on this channel is offered. A value set through
// options or AURORA_MAX_UPDATE_VERSION still acts as a hard ceiling.
const DEFAULT_MAX_UPDATE_VERSION = '';

function parseVersion(value) {
  const text = String(value || '').trim();
  const [core, prerelease = ''] = text.split('-', 2);
  const parts = core.split('.').map((part) => {
    const number = Number.parseInt(part, 10);
    return Number.isFinite(number) ? number : 0;
  });
  return { parts, prerelease };
}

function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  for (let index = 0; index < 3; index += 1) {
    const av = a.parts[index] || 0;
    const bv = b.parts[index] || 0;
    if (av !== bv) return av > bv ? 1 : -1;
  }
  if (a.prerelease === b.prerelease) return 0;
  if (!a.prerelease) return 1;
  if (!b.prerelease) return -1;
  return a.prerelease > b.prerelease ? 1 : -1;
}

function createUpdateService(options) {
  const app = options.app;
  const dialog = options.dialog;
  const getWindow = options.getWindow || (() => null);
  const log = options.log || (() => {});
  const checkAttempts = Number(options.updateAttempts) > 0 ? Number(options.updateAttempts) : 3;
  const retryDelayMs = Number.isFinite(Number(options.updateRetryDelayMs))
    ? Number(options.updateRetryDelayMs)
    : 1500;
  const maxUpdateVersion = String(
    options.maxUpdateVersion || process.env.AURORA_MAX_UPDATE_VERSION || DEFAULT_MAX_UPDATE_VERSION,
  ).trim();

  let initialized = false;
  let manualCheck = false;
  let suppressErrorDialog = false;
  let status = {
    state: 'idle',
    version: app.getVersion(),
    maxVersion: maxUpdateVersion,
    message: '',
  };

  function isAboveMax(version) {
    if (!maxUpdateVersion) return false;
    return Boolean(version) && compareVersions(version, maxUpdateVersion) > 0;
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // GitHub intermittently answers the release feed with a gateway error (504)
  // or drops the connection. That is not a broken release and not something the
  // user can act on, so retry before reporting failure.
  function isTransientError(error) {
    const text = String((error && (error.message || error)) || '');
    return /\b(408|429|500|502|503|504)\b|gateway|timed?\s?out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|socket hang up|network error|net::ERR/i.test(text);
  }

  function window() {
    try { return getWindow() || null; } catch (_error) { return null; }
  }

  function updateStatus(state, extra = {}) {
    // `state` is a string; spreading it into the object silently produced
    // character keys and left status.state stuck on 'idle'.
    status = { ...status, ...extra, state, at: new Date().toISOString() };
    log('update: ' + status.state + (status.message ? ' - ' + status.message : ''));
    return status;
  }

  function show(options) {
    const win = window();
    return win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options);
  }

  async function promptDownload(info) {
    if (isAboveMax(info.version)) {
      updateStatus('current', {
        latestVersion: info.version,
        capped: true,
        maxVersion: maxUpdateVersion,
        message: `Updates are capped at ${maxUpdateVersion}`,
      });
      return;
    }
    const result = await show({
      type: 'info',
      title: 'AuroraForge NT100 update available',
      message: `AuroraForge NT100 ${info.version} is available.`,
      detail: `You are running ${app.getVersion()}. Download the update now? The update will install when the app restarts.`,
      buttons: ['Download update', 'Later'],
      defaultId: 0,
      cancelId: 1
    });
    if (result.response === 0) {
      try {
        await autoUpdater.downloadUpdate();
      } catch (error) {
        updateStatus('error', { message: String(error.message || error) });
        await show({ type: 'error', title: 'Update download failed', message: 'The update could not be downloaded.', detail: String(error.message || error) });
      }
    }
  }

  async function promptInstall(info) {
    if (isAboveMax(info.version)) {
      updateStatus('current', {
        latestVersion: info.version,
        capped: true,
        maxVersion: maxUpdateVersion,
        message: `Updates are capped at ${maxUpdateVersion}`,
      });
      return;
    }
    const result = await show({
      type: 'info',
      title: 'AuroraForge NT100 update ready',
      message: `AuroraForge NT100 ${info.version} has been downloaded.`,
      detail: 'Restart AuroraForge NT100 to install the update.',
      buttons: ['Restart and install', 'Later'],
      defaultId: 0,
      cancelId: 1
    });
    if (result.response === 0) autoUpdater.quitAndInstall(false, true);
  }

  function init() {
    if (initialized) return;
    initialized = true;
    if (!app.isPackaged) {
      updateStatus('dev', { message: 'Automatic updates are active in packaged builds.' });
      return;
    }

    try {
      autoUpdater = require('electron-updater').autoUpdater;
    } catch (error) {
      updaterLoadError = error;
      const message = String(error.message || error);
      updateStatus('error', { message: 'Updates are unavailable in this build: ' + message });
      log('update: electron-updater could not load (' + message + '); automatic updates are disabled');
      return;
    }

    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = false;
    autoUpdater.logger = {
      info: (message) => log('updater: ' + message),
      warn: (message) => log('updater warning: ' + message),
      error: (message) => log('updater error: ' + message),
      debug: () => {}
    };

    autoUpdater.on('checking-for-update', () => updateStatus('checking'));
    autoUpdater.on('update-available', (info) => {
      if (isAboveMax(info.version)) {
        updateStatus('current', {
          latestVersion: info.version,
          capped: true,
          maxVersion: maxUpdateVersion,
          message: `Updates are capped at ${maxUpdateVersion}`,
        });
        log(`update: ${info.version} is above the ${maxUpdateVersion} cap; ignoring`);
        return;
      }
      updateStatus('available', { latestVersion: info.version });
      promptDownload(info).catch((error) => log('update prompt failed: ' + String(error.message || error)));
    });
    autoUpdater.on('update-not-available', (info) => {
      updateStatus('current', { latestVersion: info.version });
      if (manualCheck) {
        show({
          type: 'info',
          title: 'AuroraForge NT100 is up to date',
          message: `You are running the latest version (${app.getVersion()}).`
        }).catch(() => {});
      }
    });
    autoUpdater.on('download-progress', (progress) => {
      updateStatus('downloading', { percent: Number(progress.percent.toFixed(1)), transferred: progress.transferred, total: progress.total });
    });
    autoUpdater.on('update-downloaded', (info) => {
      updateStatus('downloaded', { latestVersion: info.version });
      promptInstall(info).catch((error) => log('install prompt failed: ' + String(error.message || error)));
    });
    autoUpdater.on('error', (error) => {
      updateStatus('error', { message: String(error.message || error) });
      if (manualCheck && !suppressErrorDialog) {
        show({
          type: 'error',
          title: 'Update check failed',
          message: 'AuroraForge NT100 could not check for updates.',
          detail: String(error.message || error)
        }).catch(() => {});
      }
    });
  }

  async function check(payload = {}) {
    init();
    if (!app.isPackaged) {
      updateStatus('dev', { message: 'Automatic updates are active in packaged builds.' });
      if (payload.manual) {
        await show({
          type: 'info',
          title: 'Updates',
          message: 'Automatic updates are active in packaged builds.',
          detail: 'Run the packaged application to check GitHub Releases for updates.'
        });
      }
      return { ok: false, reason: 'not-packaged', version: app.getVersion() };
    }
    if (!autoUpdater) {
      if (payload.manual) {
        await show({
          type: 'error',
          title: 'Updates unavailable',
          message: 'This build cannot check for updates.',
          detail: String((updaterLoadError && updaterLoadError.message) || 'The updater component is missing from this installation. Reinstall AuroraForge NT100.')
        });
      }
      return { ok: false, reason: 'updater-unavailable', version: app.getVersion() };
    }
    manualCheck = Boolean(payload.manual);
    let attempt = 0;
    let lastError = null;
    try {
      while (attempt < checkAttempts) {
        attempt += 1;
        // Only the final attempt is allowed to raise the error dialog.
        suppressErrorDialog = attempt < checkAttempts;
        try {
          const result = await autoUpdater.checkForUpdates();
          suppressErrorDialog = false;
          const latestVersion = result?.updateInfo?.version || null;
          if (isAboveMax(latestVersion)) {
            updateStatus('current', {
              latestVersion,
              capped: true,
              maxVersion: maxUpdateVersion,
              message: `Updates are capped at ${maxUpdateVersion}`,
            });
            if (payload.manual) {
              await show({
                type: 'info',
                title: 'Updates',
                message: `Updates are capped at ${maxUpdateVersion}.`,
                detail: `You are running ${app.getVersion()}. Newer versions are not offered on this channel.`,
              });
            }
            return {
              ok: true,
              version: app.getVersion(),
              latestVersion,
              capped: true,
              maxVersion: maxUpdateVersion,
              attempts: attempt,
            };
          }
          return {
            ok: true,
            version: app.getVersion(),
            latestVersion,
            attempts: attempt
          };
        } catch (error) {
          lastError = error;
          const transient = isTransientError(error);
          if (!transient || attempt >= checkAttempts) break;
          const detail = String(error.message || error);
          log(`update: attempt ${attempt} of ${checkAttempts} failed (${detail}); retrying`);
          updateStatus('checking', {
            message: `Update server hiccup, retrying (${attempt + 1} of ${checkAttempts})`
          });
          await wait(retryDelayMs * attempt);
        }
      }

      suppressErrorDialog = false;
      const message = String((lastError && (lastError.message || lastError)) || 'unknown error');
      updateStatus('error', { message });
      return { ok: false, error: message, attempts: attempt, version: app.getVersion() };
    } finally {
      suppressErrorDialog = false;
      manualCheck = false;
    }
  }

  async function download() {
    init();
    if (!app.isPackaged) return { ok: false, reason: 'not-packaged' };
    if (!autoUpdater) return { ok: false, reason: 'updater-unavailable' };
    if (status.capped || isAboveMax(status.latestVersion)) {
      return {
        ok: false,
        reason: 'capped',
        latestVersion: status.latestVersion || null,
        maxVersion: maxUpdateVersion,
      };
    }
    try {
      await autoUpdater.downloadUpdate();
      return { ok: true };
    } catch (error) {
      updateStatus('error', { message: String(error.message || error) });
      return { ok: false, error: String(error.message || error) };
    }
  }

  async function install() {
    init();
    if (!app.isPackaged) return { ok: false, reason: 'not-packaged' };
    if (!autoUpdater) return { ok: false, reason: 'updater-unavailable' };
    if (status.capped || isAboveMax(status.latestVersion)) {
      return {
        ok: false,
        reason: 'capped',
        latestVersion: status.latestVersion || null,
        maxVersion: maxUpdateVersion,
      };
    }
    autoUpdater.quitAndInstall(false, true);
    return { ok: true };
  }

  return { init, check, download, install, getStatus: () => status };
}

module.exports = { createUpdateService, compareVersions, DEFAULT_MAX_UPDATE_VERSION };
