'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createGameRootSync } = require('./game-root-sync');
const { createGameInstallRegistry } = require('./game-install-registry');

function fakeRegistry(initial = {}) {
  const state = { ...initial };
  return {
    calls: [],
    getAll() { return { ...state }; },
    set(gameId, root, details = {}) {
      this.calls.push(['set', gameId, root]);
      state[gameId] = { root, ...(details.lastVerifiedExeSha256 ? { lastVerifiedExeSha256: details.lastVerifiedExeSha256 } : {}) };
    },
    remove(gameId) {
      this.calls.push(['remove', gameId]);
      delete state[gameId];
    }
  };
}

test('registers the folder the user chose in Setup', () => {
  const registry = fakeRegistry();
  const sync = createGameRootSync({
    registry,
    readConfig: () => ({ gameFolder: 'D:/games/WWE 2K26' }),
    isDirectory: () => true
  });
  const result = sync.sync();
  assert.deepStrictEqual(result.registered, ['wwe2k26']);
  assert.strictEqual(registry.getAll().wwe2k26.root, 'D:/games/WWE 2K26');
});

test('does nothing when the registry already matches the config', () => {
  const registry = fakeRegistry({ wwe2k26: { root: 'D:/games/WWE 2K26' } });
  const sync = createGameRootSync({
    registry,
    readConfig: () => ({ gameFolder: 'D:/games/WWE 2K26' }),
    isDirectory: () => true
  });
  const result = sync.sync();
  assert.deepStrictEqual(result.unchanged, ['wwe2k26']);
  assert.deepStrictEqual(registry.calls, []);
});

test('removes the entry when the folder is cleared, so nothing stays stale', () => {
  const registry = fakeRegistry({ wwe2k26: { root: 'D:/games/WWE 2K26' } });
  const sync = createGameRootSync({
    registry,
    readConfig: () => ({}),
    isDirectory: () => true
  });
  const result = sync.sync();
  assert.deepStrictEqual(result.removed, ['wwe2k26']);
  assert.deepStrictEqual(registry.getAll(), {});
});

test('removes the entry when the configured folder no longer exists', () => {
  const registry = fakeRegistry({ wwe2k26: { root: 'D:/gone' } });
  const sync = createGameRootSync({
    registry,
    readConfig: () => ({ gameFolder: 'D:/gone' }),
    isDirectory: () => false
  });
  assert.deepStrictEqual(sync.sync().removed, ['wwe2k26']);
});

test('moving the folder re-registers it', () => {
  const registry = fakeRegistry({ wwe2k26: { root: 'D:/old' } });
  const sync = createGameRootSync({
    registry,
    readConfig: () => ({ gameFolder: 'D:/new' }),
    isDirectory: () => true
  });
  assert.deepStrictEqual(sync.sync().registered, ['wwe2k26']);
  assert.strictEqual(registry.getAll().wwe2k26.root, 'D:/new');
});

test('the 2K25 folder is projected too, and cannot leak into 2K26', () => {
  const registry = fakeRegistry();
  const sync = createGameRootSync({
    registry,
    readConfig: () => ({ gameFolder: 'D:/games/WWE 2K26', game25Folder: 'D:/games/WWE 2K25' }),
    isDirectory: () => true
  });
  const result = sync.sync();
  assert.deepStrictEqual(result.registered.sort(), ['wwe2k25', 'wwe2k26']);
  assert.strictEqual(registry.getAll().wwe2k25.root, 'D:/games/WWE 2K25');
});

test('a verified executable hash is carried into the registry', () => {
  const registry = fakeRegistry();
  const sync = createGameRootSync({
    registry,
    readConfig: () => ({ gameFolder: 'D:/games/WWE 2K26' }),
    isDirectory: () => true,
    verify: () => ({ lastVerifiedExeSha256: 'ABC123' })
  });
  sync.sync();
  assert.strictEqual(registry.getAll().wwe2k26.lastVerifiedExeSha256, 'ABC123');
});

test('the real registry persists the projection and can remove it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-game-root-'));
  const configPath = path.join(dir, 'aurora-workshop.json');
  const gameDir = path.join(dir, 'WWE 2K26');
  fs.mkdirSync(gameDir);

  const registry = createGameInstallRegistry(configPath);
  const config = { gameFolder: gameDir };
  const sync = createGameRootSync({ registry, readConfig: () => config });

  sync.sync();
  assert.strictEqual(registry.getAll().wwe2k26.root, path.resolve(gameDir));

  delete config.gameFolder;
  sync.sync();
  assert.strictEqual(registry.getAll().wwe2k26, undefined);
  assert.ok(fs.existsSync(configPath), 'the registry file survives removal');
});

test('refuses to run without remove, because a cleared folder would stay stale', () => {
  assert.throws(() => createGameRootSync({
    registry: { getAll: () => ({}), set: () => {} },
    readConfig: () => ({})
  }), /remove/);
});
