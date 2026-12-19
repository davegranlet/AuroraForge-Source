'use strict';

// Keeps the installed Secure DataCtrlLink loader in step with the reviewed release
// pinned in the app's compatibility manifest.
//
// Deliberately conservative:
//  - it never installs a loader for a user who has not already installed one;
//  - it never touches files while the game is running;
//  - the download is verified against the pinned ZIP and DLL hashes before use;
//  - every outcome is reported, and failures are logged rather than thrown.

function createLoaderAutoUpdateService(options) {
  const capabilities = options.capabilities;
  const loader = options.loader;
  const releases = options.releases;
  const manifest = options.manifest || {};
  const isGameRunning = options.isGameRunning || (() => false);
  const log = options.log || (() => {});

  function state() {
    let summary = null;
    try { summary = capabilities.summarize(); } catch (_error) { summary = null; }
    const entry = summary && summary.secureDataCtrlLink ? summary.secureDataCtrlLink : null;
    return {
      installed: Boolean(entry && entry.installed),
      current: String((entry && entry.sha256) || '').toUpperCase(),
      expected: String(manifest.dllSha256 || '').toUpperCase(),
      version: manifest.loaderVersion || ''
    };
  }

  async function updateIfNeeded({ confirm = false } = {}) {
    const before = state();
    if (!before.installed) return { updated: false, reason: 'not-installed' };
    if (!before.expected) return { updated: false, reason: 'no-pinned-release' };
    if (before.current === before.expected) return { updated: false, reason: 'up-to-date' };
    if (isGameRunning()) return { updated: false, reason: 'game-running' };
    if (!confirm) return { updated: false, reason: 'confirmation-required' };

    let staged = null;
    try {
      staged = await releases.downloadAndStage();
      if (!staged || !staged.dllPath) throw new Error('The loader release could not be staged.');
      const operation = loader.install(staged.dllPath);
      const after = state();
      log(`loader auto-update: ${before.current.slice(0, 12)} -> ${after.current.slice(0, 12)} (${staged.version})`);
      return {
        updated: after.current === before.expected,
        from: before.current,
        to: after.current,
        expected: before.expected,
        version: staged.version || before.version,
        operation,
        reason: after.current === before.expected ? 'installed' : 'verification-failed'
      };
    } catch (error) {
      const message = String(error.message || error);
      log('loader auto-update failed: ' + message);
      return { updated: false, reason: 'failed', error: message };
    } finally {
      if (staged && staged.dllPath) {
        try { releases.cleanupStagedDll(staged.dllPath); } catch (_error) { /* staging cleanup is best effort */ }
      }
    }
  }

  return { state, updateIfNeeded };
}

module.exports = { createLoaderAutoUpdateService };
