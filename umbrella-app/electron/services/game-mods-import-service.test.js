'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createGameModsImportService } = require('./game-mods-import-service');

function setup(t, options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-game-stage-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  const mods = path.join(game, 'mods');
  fs.mkdirSync(mods, { recursive: true });
  fs.mkdirSync(path.join(game, 'sound'), { recursive: true });
  fs.writeFileSync(path.join(mods, 'old-mod.cak'), Buffer.from('old-mod'));
  fs.writeFileSync(path.join(mods, 'app-editor-BAKEME.cak'), Buffer.from('shared'));
  fs.writeFileSync(path.join(mods, 'disabled-mod.cak'), Buffer.from('disabled'));
  fs.writeFileSync(path.join(mods, 'manifest.json'), JSON.stringify({ version: 1, cakOrder: [], packageOrder: [] }));
  fs.writeFileSync(path.join(mods, 'manifest.imported.json'), JSON.stringify({ version: 1, cakOrder: [], packageOrder: [] }));
  fs.writeFileSync(path.join(mods, 'mod-selection.json'), JSON.stringify({ version: 1, mods: [{ name: 'disabled-mod.cak', enabled: false }] }));
  const classifier = options.classifier || {
    classifyFolder: () => ({
      files: [
        { name: 'old-mod.cak', path: path.join(mods, 'old-mod.cak'), isCak: true, regular: true, symlink: false, readable: true, ownership: 'third-party', protected: false, reason: '' },
        { name: 'app-editor-BAKEME.cak', path: path.join(mods, 'app-editor-BAKEME.cak'), isCak: true, regular: true, symlink: false, readable: true, ownership: 'app-shared-bake', protected: true, reason: 'shared bake' },
        { name: 'disabled-mod.cak', path: path.join(mods, 'disabled-mod.cak'), isCak: true, regular: true, symlink: false, readable: true, ownership: 'user-disabled', protected: true, reason: 'disabled' }
      ]
    })
  };
  const service = createGameModsImportService({
    getGameRoot: () => game,
    isGameRunning: () => false,
    classifier,
    copyFile: options.copyFile,
    removeFile: options.removeFile
  });
  return { root, game, mods, service };
}

test('stages only non-protected CAKs into imports and leaves every original in mods', (t) => {
  const { game, mods, service } = setup(t);
  const result = service.stageFromMods({ approve: true, runId: 'stage-1' });
  assert.equal(result.ok, true);
  assert.equal(result.totals.staged, 1);
  assert.ok(fs.existsSync(path.join(game, 'imports', 'old-mod.cak')));
  assert.ok(fs.existsSync(path.join(mods, 'old-mod.cak')), 'the original stays in mods');
  assert.equal(fs.existsSync(path.join(game, 'imports', 'app-editor-BAKEME.cak')), false, 'the shared bake is never staged');
  assert.equal(fs.existsSync(path.join(game, 'imports', 'disabled-mod.cak')), false, 'a disabled mod is never staged');
  assert.ok(result.skipped.some((entry) => entry.file === 'app-editor-BAKEME.cak'));
  assert.ok(fs.existsSync(result.stageManifest));
  const manifest = JSON.parse(fs.readFileSync(result.stageManifest, 'utf8'));
  assert.equal(manifest.schema, 'auroraforge/import-stage/v1');
  assert.equal(manifest.originalsMoved, false);
  assert.equal(manifest.records.find((entry) => entry.file === 'old-mod.cak').status, 'staged');
});

test('re-running against an identical imports copy reports already-present and overwrites nothing', (t) => {
  const { game, mods, service } = setup(t);
  fs.mkdirSync(path.join(game, 'imports'), { recursive: true });
  fs.copyFileSync(path.join(mods, 'old-mod.cak'), path.join(game, 'imports', 'old-mod.cak'));
  const before = fs.readFileSync(path.join(game, 'imports', 'old-mod.cak'), 'utf8');
  const result = service.stageFromMods({ approve: true, runId: 'stage-2' });
  assert.equal(result.totals.alreadyPresent, 1);
  assert.equal(result.totals.staged, 0);
  assert.equal(fs.readFileSync(path.join(game, 'imports', 'old-mod.cak'), 'utf8'), before);
});

test('same name with different bytes is a name collision, not an overwrite or rename', (t) => {
  const { game, service } = setup(t);
  fs.mkdirSync(path.join(game, 'imports'), { recursive: true });
  fs.writeFileSync(path.join(game, 'imports', 'old-mod.cak'), Buffer.from('different-bytes'));
  const result = service.stageFromMods({ approve: true, runId: 'stage-3' });
  assert.equal(result.totals.nameCollisions, 1);
  assert.equal(result.totals.staged, 0);
  assert.equal(fs.readFileSync(path.join(game, 'imports', 'old-mod.cak'), 'utf8'), 'different-bytes');
  assert.equal(fs.existsSync(path.join(game, 'imports', 'old-mod-2.cak')), false, 'a CAK is never renamed');
});

test('an explicitly named protected file is refused', (t) => {
  const { game, service } = setup(t);
  const result = service.stageFromMods({ approve: true, runId: 'stage-4', names: ['app-editor-BAKEME.cak', 'disabled-mod.cak'] });
  assert.equal(result.totals.staged, 0);
  assert.equal(result.skipped.length, 2);
  assert.equal(fs.existsSync(path.join(game, 'imports', 'app-editor-BAKEME.cak')), false);
});

test('rollback removes only the copies this run created, never the originals', (t) => {
  const { game, mods, service } = setup(t);
  const result = service.stageFromMods({ approve: true, runId: 'stage-5' });
  assert.ok(fs.existsSync(path.join(game, 'imports', 'old-mod.cak')));
  const rolled = service.rollbackStage({ approve: true, runId: 'stage-5' });
  assert.deepEqual(rolled.removed, ['old-mod.cak']);
  assert.equal(fs.existsSync(path.join(game, 'imports', 'old-mod.cak')), false);
  assert.equal(fs.existsSync(path.join(mods, 'old-mod.cak')), true);
  assert.equal(fs.existsSync(result.stageDir), false);
});

test('staging requires explicit approval', (t) => {
  const { service } = setup(t);
  assert.throws(() => service.stageFromMods({ runId: 'no-approval' }), /needs your confirmation/);
});
