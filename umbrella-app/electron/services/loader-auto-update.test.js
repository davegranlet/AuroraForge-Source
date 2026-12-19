'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLoaderAutoUpdateService } = require('./loader-auto-update');

const NEW = 'A5D055CD41284CCB96E9388B8BECD6C78A5CAA323FFD4B6E1260BA0683F7585B';
const OLD = '685DAEB9062D8EE2E974F2D1325DACFDC4BF365A1A3928AFE4BCB1F5CC1F86E8';

function harness(overrides = {}) {
  const calls = { download: 0, install: 0, cleanup: 0, installs: [] };
  const state = {
    installed: true,
    sha256: OLD,
    ...(overrides.state || {})
  };
  const service = createLoaderAutoUpdateService({
    capabilities: {
      summarize: () => ({
        secureDataCtrlLink: {
          installed: state.installed,
          sha256: state.sha256,
          expectedSha256: NEW
        }
      })
    },
    loader: {
      install: (dllPath) => {
        calls.install += 1;
        calls.installs.push(dllPath);
        if (overrides.installThrows) throw new Error('install refused');
        state.sha256 = overrides.installLeavesOld ? OLD : NEW;
        return { result: 'verified' };
      }
    },
    releases: {
      downloadAndStage: async () => {
        calls.download += 1;
        if (overrides.downloadThrows) throw new Error('download failed');
        return { dllPath: 'C:/tmp/staged/dinput8.dll', dllSha256: NEW, version: '2.2.8' };
      },
      cleanupStagedDll: () => { calls.cleanup += 1; }
    },
    manifest: { dllSha256: NEW, loaderVersion: '2.2.8 (Steam 2026-10-28 profile)' },
    isGameRunning: overrides.isGameRunning || (() => false),
    log: () => {}
  });
  return { service, calls, state };
}

test('a user who never installed the loader is left alone', async () => {
  const { service, calls } = harness({ state: { installed: false } });
  const result = await service.updateIfNeeded({ confirm: true });
  assert.equal(result.updated, false);
  assert.equal(result.reason, 'not-installed');
  assert.equal(calls.download, 0);
  assert.equal(calls.install, 0);
});

test('an up-to-date loader is not touched', async () => {
  const { service, calls } = harness({ state: { sha256: NEW } });
  const result = await service.updateIfNeeded({ confirm: true });
  assert.equal(result.reason, 'up-to-date');
  assert.equal(calls.download + calls.install, 0);
});

test('the game running blocks the update', async () => {
  const { service, calls } = harness({ isGameRunning: () => true });
  const result = await service.updateIfNeeded({ confirm: true });
  assert.equal(result.reason, 'game-running');
  assert.equal(calls.download + calls.install, 0);
});

test('without confirmation nothing is downloaded', async () => {
  const { service, calls } = harness();
  const result = await service.updateIfNeeded();
  assert.equal(result.reason, 'confirmation-required');
  assert.equal(calls.download + calls.install, 0);
});

test('an outdated loader is downloaded, verified and installed', async () => {
  const { service, calls, state } = harness();
  const result = await service.updateIfNeeded({ confirm: true });
  assert.equal(result.updated, true);
  assert.equal(result.reason, 'installed');
  assert.equal(result.from, OLD);
  assert.equal(result.to, NEW);
  assert.equal(calls.download, 1);
  assert.equal(calls.install, 1);
  assert.equal(calls.cleanup, 1, 'the staged DLL is cleaned up');
  assert.equal(state.sha256, NEW);
});

test('a failed download installs nothing', async () => {
  const { service, calls } = harness({ downloadThrows: true });
  const result = await service.updateIfNeeded({ confirm: true });
  assert.equal(result.updated, false);
  assert.equal(result.reason, 'failed');
  assert.match(result.error, /download failed/);
  assert.equal(calls.install, 0);
  assert.equal(calls.cleanup, 0);
});

test('an install that does not reach the pinned hash is reported, not claimed', async () => {
  const { service } = harness({ installLeavesOld: true });
  const result = await service.updateIfNeeded({ confirm: true });
  assert.equal(result.updated, false);
  assert.equal(result.reason, 'verification-failed');
});

test('a throwing install is reported and the staged file is still cleaned up', async () => {
  const { service, calls } = harness({ installThrows: true });
  const result = await service.updateIfNeeded({ confirm: true });
  assert.equal(result.updated, false);
  assert.equal(result.reason, 'failed');
  assert.equal(calls.cleanup, 1);
});

test('state reports the pinned version', () => {
  const { service } = harness();
  assert.deepEqual(service.state(), {
    installed: true,
    current: OLD,
    expected: NEW,
    version: '2.2.8 (Steam 2026-10-28 profile)'
  });
});
