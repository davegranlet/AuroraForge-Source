'use strict';

// Stub electron-updater before loading the service, so the retry logic can be
// exercised without an Electron runtime.
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');

const updaterPath = require.resolve('electron-updater');
const fakeUpdater = new EventEmitter();
fakeUpdater.autoDownload = true;
fakeUpdater.autoInstallOnAppQuit = true;
fakeUpdater.allowPrerelease = false;
fakeUpdater.logger = null;
fakeUpdater.checkCalls = 0;
fakeUpdater.checkForUpdates = async function () {
  fakeUpdater.checkCalls += 1;
  return fakeUpdater.checkImpl(fakeUpdater.checkCalls);
};
fakeUpdater.downloadUpdate = async () => {};
fakeUpdater.quitAndInstall = () => {};

require.cache[updaterPath] = {
  id: updaterPath,
  filename: updaterPath,
  loaded: true,
  exports: { autoUpdater: fakeUpdater }
};

const { createUpdateService, compareVersions } = require('./update-service.js');

function makeService(overrides = {}) {
  const dialogs = [];
  const app = { isPackaged: true, getVersion: () => '2.2.5' };
  const dialog = {
    showMessageBox: async (_winOrOptions, maybeOptions) => {
      dialogs.push(maybeOptions || _winOrOptions);
      return { response: 1 };
    }
  };
  const service = createUpdateService({
    app,
    dialog,
    log: () => {},
    updateAttempts: 3,
    updateRetryDelayMs: 1,
    ...overrides
  });
  return { service, dialogs };
}

function reset(impl, calls = 0) {
  fakeUpdater.removeAllListeners();
  fakeUpdater.checkImpl = impl;
  fakeUpdater.checkCalls = calls;
}

test('a transient failure is retried and then succeeds', async () => {
  reset(async (call) => {
    if (call === 1) {
      const error = new Error('HttpError: 504');
      error.statusCode = 504;
      throw error;
    }
    return { updateInfo: { version: '2.2.6' } };
  });

  const { service, dialogs } = makeService();
  const result = await service.check({ manual: true });

  assert.strictEqual(result.ok, true, 'should recover on the retry');
  assert.strictEqual(result.latestVersion, '2.2.6');
  assert.strictEqual(result.attempts, 2);
  assert.strictEqual(fakeUpdater.checkCalls, 2, 'exactly one retry was needed');
  assert.strictEqual(dialogs.filter((d) => d.title === 'Update check failed').length, 0,
    'a recovered check must not show the failure dialog');
});

test('a persistent transient failure gives up after the attempt budget', async () => {
  reset(async () => {
    const error = new Error('Cannot parse releases feed: HttpError: 504');
    error.statusCode = 504;
    throw error;
  });

  const { service } = makeService();
  const result = await service.check({ manual: true });

  assert.strictEqual(result.ok, false);
  assert.match(result.error, /504/);
  assert.strictEqual(fakeUpdater.checkCalls, 3, 'attempt budget is respected');
  assert.strictEqual(result.attempts, 3);
});

test('a non-transient failure is not retried', async () => {
  reset(async () => {
    throw new Error('Cannot find channel "nope" in the configuration');
  });

  const { service } = makeService();
  const result = await service.check({ manual: true });

  assert.strictEqual(result.ok, false);
  assert.strictEqual(fakeUpdater.checkCalls, 1, 'a configuration error must fail immediately');
});

test('gateway and socket errors count as transient, 4xx do not', async () => {
  const transient = [
    'HttpError: 504',
    'Gateway Time-out',
    'read ECONNRESET',
    'getaddrinfo ENOTFOUND github.com',
    'socket hang up',
    'net::ERR_CONNECTION_RESET'
  ];
  const permanent = [
    'Cannot find channel "latest" in the configuration',
    'HttpError: 401',
    'HttpError: 403'
  ];

  for (const message of transient) {
    reset(async () => { throw new Error(message); });
    const { service } = makeService();
    const result = await service.check({ manual: false });
    assert.strictEqual(fakeUpdater.checkCalls, 3, `expected retries for: ${message}`);
    assert.strictEqual(result.ok, false);
  }

  for (const message of permanent) {
    reset(async () => { throw new Error(message); });
    const { service } = makeService();
    await service.check({ manual: false });
    assert.strictEqual(fakeUpdater.checkCalls, 1, `expected no retry for: ${message}`);
  }
});

test('status reports the retry and then the successful state', async () => {
  reset(async (call) => {
    if (call === 1) throw new Error('HttpError: 503');
    fakeUpdater.emit('update-available', { version: '2.2.6' });
    return { updateInfo: { version: '2.2.6' } };
  });

  const { service } = makeService();
  const result = await service.check({ manual: false });
  await new Promise((resolve) => setImmediate(resolve));

  assert.strictEqual(result.attempts, 2);
  const finalStatus = service.getStatus();
  assert.strictEqual(finalStatus.state, 'available');
  assert.strictEqual(finalStatus.latestVersion, '2.2.6');
});
test('version comparison is numeric, not lexical', () => {
  assert.strictEqual(compareVersions('3.0.100', '3.0.52'), 1);
  assert.strictEqual(compareVersions('3.0.52', '3.0.100'), -1);
  assert.strictEqual(compareVersions('3.0.52', '3.0.52'), 0);
  assert.strictEqual(compareVersions('3.0.52', '3.0.52-beta'), 1);
});

test('an update above the cap is ignored and cannot be downloaded', async () => {
  reset(async () => {
    fakeUpdater.emit('update-available', { version: '3.0.57' });
    return { updateInfo: { version: '3.0.57' } };
  });

  const { service, dialogs } = makeService({ maxUpdateVersion: '3.0.52' });
  const result = await service.check({ manual: false });
  await new Promise((resolve) => setImmediate(resolve));

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.capped, true);
  assert.strictEqual(result.latestVersion, '3.0.57');
  assert.strictEqual(service.getStatus().state, 'current');
  assert.strictEqual(service.getStatus().capped, true);
  assert.strictEqual(
    dialogs.filter((dialog) => dialog.title === 'AuroraForge NT100 update available').length,
    0,
    'a capped update must not prompt'
  );

  assert.deepStrictEqual(await service.download(), {
    ok: false,
    reason: 'capped',
    latestVersion: '3.0.57',
    maxVersion: '3.0.52'
  });
  assert.deepStrictEqual(await service.install(), {
    ok: false,
    reason: 'capped',
    latestVersion: '3.0.57',
    maxVersion: '3.0.52'
  });
});

test('an update at or below the cap is still offered', async () => {
  reset(async () => {
    fakeUpdater.emit('update-available', { version: '2.2.6' });
    return { updateInfo: { version: '2.2.6' } };
  });

  const { service, dialogs } = makeService({ maxUpdateVersion: '3.0.52' });
  await service.check({ manual: false });
  await new Promise((resolve) => setImmediate(resolve));

  assert.strictEqual(service.getStatus().state, 'available');
  assert.strictEqual(
    dialogs.filter((dialog) => dialog.title === 'AuroraForge NT100 update available').length,
    1
  );
});

test('with the cap lifted, any published version is offered', async () => {
  reset(async () => {
    fakeUpdater.emit('update-available', { version: '3.1.0' });
    return { updateInfo: { version: '3.1.0' } };
  });

  const { service, dialogs } = makeService();
  await service.check({ manual: false });
  await new Promise((resolve) => setImmediate(resolve));

  assert.strictEqual(service.getStatus().state, 'available');
  assert.strictEqual(
    dialogs.filter((dialog) => dialog.title === 'AuroraForge NT100 update available').length,
    1
  );
});

test('a broken electron-updater module disables updates instead of crashing', async () => {
  const updaterPath = require.resolve('electron-updater');
  const original = require.cache[updaterPath];
  // Simulate the installed-app failure: the module resolves but its dependency tree is
  // damaged, so requiring it throws. Load the service fresh so module-level updater
  // state from earlier tests cannot mask it.
  Object.defineProperty(require.cache[updaterPath], 'exports', {
    configurable: true,
    get() { throw new Error("Cannot find module 'fs-extra'"); }
  });
  const servicePath = require.resolve('./update-service');
  delete require.cache[servicePath];
  try {
    const { createUpdateService } = require('./update-service');
    const service = createUpdateService({
      app: { isPackaged: true, getVersion: () => '2.2.10' },
      dialog: { showMessageBox: async () => ({ response: 1 }) },
      log: () => {}
    });
    const result = await service.check({ manual: false });
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'updater-unavailable');
    assert.match(service.getStatus().message, /updates are unavailable/i);

    assert.deepEqual(await service.download(), { ok: false, reason: 'updater-unavailable' });
    assert.deepEqual(await service.install(), { ok: false, reason: 'updater-unavailable' });
  } finally {
    require.cache[updaterPath] = original;
    delete require.cache[servicePath];
  }
});