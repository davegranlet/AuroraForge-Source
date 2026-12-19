'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createGameModsBackupService } = require('./game-mods-backup-service');

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-game-backup-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  const mods = path.join(game, 'mods');
  fs.mkdirSync(mods, { recursive: true });
  fs.mkdirSync(path.join(game, 'sound'), { recursive: true });
  fs.writeFileSync(path.join(mods, 'a.cak'), Buffer.from('a-cak-bytes'));
  fs.writeFileSync(path.join(mods, 'app-editor-BAKEME.cak'), Buffer.from('shared-bake'));
  fs.writeFileSync(path.join(mods, 'manifest.json'), JSON.stringify({ version: 1, cakOrder: ['a.cak'], packageOrder: [] }));
  fs.writeFileSync(path.join(mods, 'manifest.imported.json'), JSON.stringify({ version: 1, cakOrder: [], packageOrder: [] }));
  fs.writeFileSync(path.join(game, 'sound', 'CustomMusic.pck'), Buffer.from('pck-bytes'));
  const backupRoot = path.join(root, 'backups');
  const service = createGameModsBackupService({
    getGameRoot: () => game,
    getAppDataRoot: () => path.join(root, 'appdata'),
    inspectArchive: () => ({ files: [] }),
    classifier: {
      classifyFolder: () => ({
        primary: { present: true, valid: true, order: ['a.cak'] },
        imported: { present: true, valid: true, order: [] },
        selection: { present: false, valid: false },
        counts: {},
        hideProviders: [],
        files: [
          { name: 'a.cak', ownership: 'user-enabled', protected: false, manifest: { primary: true }, contents: { hideTable: false } },
          { name: 'app-editor-BAKEME.cak', ownership: 'app-shared-bake', protected: true, manifest: { primary: false }, contents: {} },
          { name: 'manifest.json', ownership: 'loader-state', protected: true },
          { name: 'manifest.imported.json', ownership: 'loader-state', protected: true }
        ]
      })
    },
    copyFile: (source, target, mode) => fs.copyFileSync(source, target, mode)
  });
  return { root, game, mods, backupRoot, service };
}

test('backs up every mods file plus sound packages and writes a verified SHA-256 manifest', (t) => {
  const { game, mods, backupRoot, service } = setup(t);
  const result = service.backup({ runId: 'run-1', backupRoot, reason: 'test' });
  assert.equal(result.ok, true);
  assert.equal(result.runId, 'run-1');
  assert.ok(fs.existsSync(path.join(result.backupDir, 'mods', 'a.cak')));
  assert.ok(fs.existsSync(path.join(result.backupDir, 'mods', 'manifest.json')));
  assert.ok(fs.existsSync(path.join(result.backupDir, 'packages', 'CustomMusic.pck')));

  const manifest = JSON.parse(fs.readFileSync(result.manifest, 'utf8'));
  assert.equal(manifest.schema, 'auroraforge/game-mods-backup/v1');
  assert.equal(manifest.verified, true);
  assert.equal(manifest.files.length, 4);
  assert.equal(manifest.packages.length, 1);
  const row = manifest.files.find((file) => file.path === 'mods/a.cak');
  assert.equal(row.sha256, sha256(path.join(mods, 'a.cak')));
  assert.equal(row.sha256, sha256(row.backupPath));
  assert.equal(manifest.files.find((file) => file.path === 'mods/app-editor-BAKEME.cak').ownership, 'app-shared-bake');
  assert.equal(manifest.totals.files, 4);
  assert.equal(manifest.totals.packages, 1);

  // The game folder is untouched.
  assert.equal(fs.readFileSync(path.join(mods, 'a.cak'), 'utf8'), 'a-cak-bytes');
  assert.equal(fs.existsSync(path.join(game, 'imports')), false);
});

test('a failed copy removes only the partial run folder and leaves mods untouched', (t) => {
  const { mods, backupRoot, service } = setup(t);
  let calls = 0;
  const broken = createGameModsBackupService({
    getGameRoot: () => path.dirname(mods),
    getAppDataRoot: () => path.join(path.dirname(mods), 'appdata'),
    classifier: { classifyFolder: () => ({ files: [], packages: [], counts: {}, hideProviders: [] }) },
    copyFile: (source, target, mode) => {
      calls += 1;
      if (calls === 2) fs.writeFileSync(target, 'truncated');
      else fs.copyFileSync(source, target, mode);
    }
  });
  assert.throws(() => broken.backup({ runId: 'broken', backupRoot }), /verification failed/i);
  assert.equal(fs.existsSync(path.join(backupRoot, 'broken')), false);
  assert.equal(fs.readFileSync(path.join(mods, 'a.cak'), 'utf8'), 'a-cak-bytes');
});

test('a backup destination inside the game folder is refused', (t) => {
  const { game, backupRoot, service } = setup(t);
  assert.throws(() => service.backup({ runId: 'inside', backupRoot: path.join(game, 'backups') }), /cannot be inside/);
  assert.equal(fs.existsSync(path.join(backupRoot, 'inside')), false);
});

test('a run folder that already holds run.json can still receive its backup', (t) => {
  const { backupRoot, service } = setup(t);
  fs.mkdirSync(path.join(backupRoot, 'run-existing'), { recursive: true });
  fs.writeFileSync(path.join(backupRoot, 'run-existing', 'run.json'), '{}\n');
  const result = service.backup({ runId: 'run-existing', backupRoot });
  assert.equal(result.ok, true);
  assert.ok(fs.existsSync(path.join(backupRoot, 'run-existing', 'backup', 'backup-manifest.json')));
  assert.ok(fs.existsSync(path.join(backupRoot, 'run-existing', 'run.json')), 'the run journal is not removed');
});
