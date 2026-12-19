'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { buildCak } = require('../archive-repackager');
const { openArchive } = require('../cak-reader');
const { deriveArchiveKeyV99 } = require('../cak-v99-key');
const { createCakImportService } = require('./cak-import-service');

test('a finished CAK renamed after baking is refused instead of copied with the old key', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-cak-key-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  const mods = path.join(game, 'mods');
  const imports = path.join(root, 'imports');
  const bake = path.join(root, 'bake');
  fs.mkdirSync(mods, { recursive: true });
  fs.mkdirSync(imports, { recursive: true });
  fs.mkdirSync(path.join(bake, 'Audio'), { recursive: true });
  fs.writeFileSync(path.join(bake, 'Audio', 'Test.jsfb'), 'not real payload, still a CAK entry');
  const original = path.join(imports, 'AJ_Lee_2K15_14006.cak');
  buildCak(bake, original, { storeRaw: true });
  const renamed = path.join(imports, 'EntrancePack1.cak');
  fs.copyFileSync(original, renamed);
  const originalSession = openArchive(original, {});
  const renamedSession = openArchive(renamed, {});
  assert.equal(originalSession.key, deriveArchiveKeyV99('AJ_Lee_2K15_14006.cak'), 'the correctly named CAK matches its basename key');
  assert.equal(renamedSession.key, originalSession.key, 'the renamed archive still carries the original key');
  assert.notEqual(renamedSession.key, deriveArchiveKeyV99('EntrancePack1.cak'), 'the renamed basename expects a different key');

  const service = createCakImportService({
    getGameRoot: () => game,
    getModsRoot: () => mods,
    isGameRunning: () => false,
    openArchive,
    readDictionary: () => ({}),
    scanCakCollisions: () => ({ found: true, report: { collisions: [], sdbCollisions: [], hideProviders: [], musicProviders: [] } }),
    getBackupsRoot: () => path.join(root, 'backups'),
    getRollbackRoot: () => path.join(root, 'rollback'),
    getJournal: () => null,
    log: () => {}
  });
  const scan = service.scan({ folder: imports, mode: 'add' });
  const accepted = scan.imported.find((row) => row.file === 'AJ_Lee_2K15_14006.cak');
  const refused = scan.rejected.find((row) => row.file === 'EntrancePack1.cak');
  assert.ok(accepted, 'the correctly named CAK is accepted');
  assert.ok(refused, 'the renamed CAK is refused');
  assert.equal(refused.reasonCode, 'cak-basename-key-mismatch');
  assert.match(refused.reason, /renamed after it was baked/i);
  assert.match(refused.reason, /rebake/i);
  assert.equal(fs.existsSync(path.join(mods, 'EntrancePack1.cak')), false);
});
