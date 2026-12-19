'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createGameInstallRegistry } = require('./game-install-registry');
const { createOperationJournal } = require('./operation-journal');
const { createModManifestManager } = require('./mod-manifest-manager');

test('mod manifest refuses multiple enabled CAKs supplying one SDB path', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-manifest-sdb-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  fs.mkdirSync(path.join(game, 'mods'), { recursive: true });
  fs.mkdirSync(path.join(game, 'sound'), { recursive: true });
  fs.writeFileSync(path.join(game, 'mods', 'Aurora-Core.cak'), 'a');
  fs.writeFileSync(path.join(game, 'mods', 'Other-Mod.cak'), 'b');
  const registry = createGameInstallRegistry(path.join(root, 'config.json'));
  registry.set('wwe2k26', game);
  const journal = createOperationJournal(path.join(root, 'data'));
  const scan = {
    found: true,
    report: { sdbCollisions: [{ virtualPath: 'Sdb/ENG.sdb', providers: [{ archive: 'Aurora-Core.cak' }, { archive: 'Other-Mod.cak' }] }] },
    errors: []
  };
  const manager = createModManifestManager({ installRegistry: registry, journal, isGameRunning: () => false, scanCakCollisions: () => scan });
  const manifest = path.join(game, 'mods', 'manifest.json');

  assert.throws(
    () => manager.save({ cakOrder: ['Aurora-Core.cak', 'Other-Mod.cak'], packageOrder: [] }),
    /only one enabled CAK may provide each shared SDB path.*Sdb\/ENG\.sdb/
  );
  assert.equal(fs.existsSync(manifest), false);

  const result = manager.save({ cakOrder: ['Aurora-Core.cak'], packageOrder: [] });
  assert.equal(result.ok, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(manifest, 'utf8')).cakOrder, ['Aurora-Core.cak']);
});

test('mod manifest refuses an enabled CAK that could not be scanned', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-manifest-unreadable-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  fs.mkdirSync(path.join(game, 'mods'), { recursive: true });
  fs.mkdirSync(path.join(game, 'sound'), { recursive: true });
  fs.writeFileSync(path.join(game, 'mods', 'Unreadable.cak'), 'bad');
  const registry = createGameInstallRegistry(path.join(root, 'config.json'));
  registry.set('wwe2k26', game);
  const journal = createOperationJournal(path.join(root, 'data'));
  const manager = createModManifestManager({
    installRegistry: registry,
    journal,
    isGameRunning: () => false,
    scanCakCollisions: () => ({ found: true, report: { sdbCollisions: [] }, errors: [{ archive: 'Unreadable.cak', error: 'bad catalog' }] })
  });

  assert.throws(() => manager.save({ cakOrder: ['Unreadable.cak'], packageOrder: [] }), /enabled CAK could not be scanned for SDB files/);
  assert.equal(fs.existsSync(path.join(game, 'mods', 'manifest.json')), false);
});

test('mod manifest refuses any file supplied by more than one enabled CAK', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-manifest-files-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  fs.mkdirSync(path.join(game, 'mods'), { recursive: true });
  fs.mkdirSync(path.join(game, 'sound'), { recursive: true });
  fs.writeFileSync(path.join(game, 'mods', 'Aurora-Core.cak'), 'a');
  fs.writeFileSync(path.join(game, 'mods', 'Other-Mod.cak'), 'b');
  const registry = createGameInstallRegistry(path.join(root, 'config.json'));
  registry.set('wwe2k26', game);
  const journal = createOperationJournal(path.join(root, 'data'));
  const scan = {
    found: true,
    errors: [],
    report: {
      sdbCollisions: [],
      collisions: [{ virtualPath: 'Audio/MusicList.jsfb', providers: [{ archive: 'Aurora-Core.cak' }, { archive: 'Other-Mod.cak' }] }],
      filesByArchive: { 'Aurora-Core.cak': ['Audio/MusicList.jsfb'], 'Other-Mod.cak': ['Audio/MusicList.jsfb'] }
    }
  };
  const manager = createModManifestManager({ installRegistry: registry, journal, isGameRunning: () => false, scanCakCollisions: () => scan });

  assert.throws(
    () => manager.save({ cakOrder: ['Aurora-Core.cak', 'Other-Mod.cak'], packageOrder: [] }),
    /supplied by more than one enabled CAK/
  );
  assert.equal(fs.existsSync(path.join(game, 'mods', 'manifest.json')), false);
  assert.equal(fs.existsSync(path.join(game, 'mods', 'aurora-cak-index.txt')), false);

  // Disabling one provider saves the manifest and writes the loader index.
  const saved = manager.save({ cakOrder: ['Aurora-Core.cak'], packageOrder: [] });
  assert.equal(saved.ok, true);
  assert.ok(saved.cakIndex && saved.cakIndex.files === 2, 'index should list both CAK file sets');
  const index = fs.readFileSync(path.join(game, 'mods', 'aurora-cak-index.txt'), 'utf8');
  assert.match(index, /^cak Aurora-Core\.cak$/m);
  assert.match(index, /^file Audio\/MusicList\.jsfb$/m);

  // Mod catalog sidecar: written in the same pass, listing every scanned CAK's
  // files (mirroring the index exactly; the loader applies enabled filtering).
  assert.ok(saved.cakIndex.catalog, 'the mod catalog sidecar path should be reported');
  assert.equal(saved.cakIndex.catalogFiles, 2, 'catalog should list both CAK file sets');
  const catalog = JSON.parse(fs.readFileSync(saved.cakIndex.catalog, 'utf8'));
  assert.equal(catalog.version, 1);
  assert.equal(catalog.caks.length, 2, 'both scanned CAKs are catalogued');
  assert.deepEqual(catalog.caks.find((entry) => entry.cak === 'Aurora-Core.cak').files, ['Audio/MusicList.jsfb']);
  assert.deepEqual(catalog.caks.find((entry) => entry.cak === 'Other-Mod.cak').files, ['Audio/MusicList.jsfb']);
  assert.equal(catalog.caks.find((entry) => entry.cak === 'Aurora-Core.cak').enabled, true, 'a CAK in cakOrder is marked enabled');
  assert.equal(catalog.caks.find((entry) => entry.cak === 'Other-Mod.cak').enabled, false, 'a scanned but disabled CAK is marked disabled');
});

test('Setup can write the loader index without a manifest save', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-index-auto-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  fs.mkdirSync(path.join(game, 'mods'), { recursive: true });
  fs.writeFileSync(path.join(game, 'mods', 'Aurora-Core.cak'), 'a');
  const registry = createGameInstallRegistry(path.join(root, 'config.json'));
  registry.set('wwe2k26', game);
  const journal = createOperationJournal(path.join(root, 'data'));
  const scan = {
    found: true,
    errors: [],
    report: { sdbCollisions: [], collisions: [], filesByArchive: { 'Aurora-Core.cak': ['Audio/MusicList.jsfb'] } }
  };
  const manager = createModManifestManager({ installRegistry: registry, journal, isGameRunning: () => false, scanCakCollisions: () => scan });
  const result = manager.ensureIndex();
  assert.equal(result.ok, true);
  assert.ok(fs.existsSync(path.join(game, 'mods', 'aurora-cak-index.txt')));
  assert.match(fs.readFileSync(path.join(game, 'mods', 'aurora-cak-index.txt'), 'utf8'), /^cak Aurora-Core\.cak$/m);
  assert.equal(fs.existsSync(path.join(game, 'mods', 'manifest.json')), false, 'creating the index must not invent a manifest');
  const catalogPath = path.join(game, 'mods', 'aurora-mod-catalog.json');
  assert.ok(fs.existsSync(catalogPath), 'the mod catalog sidecar is written by ensureIndex');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  assert.equal(catalog.caks.length, 1);
  assert.equal(catalog.caks[0].cak, 'Aurora-Core.cak');
  assert.equal(catalog.caks[0].enabled, false, 'without a saved manifest no CAK is reported enabled');
});

test('unchecking an imported CAK persists the disable in manifest.imported.json', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-manifest-disable-imported-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  fs.mkdirSync(path.join(game, 'mods'), { recursive: true });
  fs.mkdirSync(path.join(game, 'sound'), { recursive: true });
  fs.writeFileSync(path.join(game, 'mods', 'A.cak'), 'a');
  fs.writeFileSync(path.join(game, 'mods', 'B.cak'), 'b');
  fs.writeFileSync(path.join(game, 'mods', 'manifest.json'), JSON.stringify({ version: 1, cakOrder: ['A.cak'], packageOrder: [] }));
  fs.writeFileSync(path.join(game, 'mods', 'manifest.imported.json'), JSON.stringify({ version: 1, cakOrder: ['B.cak'], packageOrder: [] }));
  const registry = createGameInstallRegistry(path.join(root, 'config.json'));
  registry.set('wwe2k26', game);
  const journal = createOperationJournal(path.join(root, 'data'));
  const scan = { found: true, errors: [], report: { sdbCollisions: [], collisions: [], filesByArchive: { 'A.cak': ['A/file'], 'B.cak': ['B/file'] } } };
  const manager = createModManifestManager({ installRegistry: registry, journal, isGameRunning: () => false, scanCakCollisions: () => scan });
  const saved = manager.save({ cakOrder: ['A.cak'], packageOrder: [], disableImported: ['B.cak'] });
  assert.equal(saved.ok, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(game, 'mods', 'manifest.imported.json'), 'utf8')).cakOrder, []);
  const state = manager.read();
  assert.equal(state.caks.find((entry) => entry.name === 'B.cak').enabled, false, 'a disabled imported CAK stays disabled after reload');
  assert.equal(state.caks.find((entry) => entry.name === 'A.cak').enabled, true);
});

test('manifest save counts the imported list toward the 32-CAK union limit', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-manifest-union-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  fs.mkdirSync(path.join(game, 'mods'), { recursive: true });
  fs.mkdirSync(path.join(game, 'sound'), { recursive: true });
  const primary = [];
  for (let index = 0; index < 32; index += 1) {
    const name = 'primary-' + String(index).padStart(2, '0') + '.cak';
    primary.push(name);
    fs.writeFileSync(path.join(game, 'mods', name), 'a');
  }
  fs.writeFileSync(path.join(game, 'mods', 'manifest.imported.json'), JSON.stringify({ version: 1, cakOrder: ['extra-import.cak'], packageOrder: [] }));
  const registry = createGameInstallRegistry(path.join(root, 'config.json'));
  registry.set('wwe2k26', game);
  const journal = createOperationJournal(path.join(root, 'data'));
  const scan = { found: true, errors: [], report: { sdbCollisions: [], collisions: [], filesByArchive: {} } };
  const manager = createModManifestManager({ installRegistry: registry, journal, isGameRunning: () => false, scanCakCollisions: () => scan });
  assert.throws(() => manager.save({ cakOrder: primary, packageOrder: [] }), /would mount 33 CAKs|at most 32/);
  assert.equal(fs.existsSync(path.join(game, 'mods', 'manifest.json')), false);
});

test('read() reports an imported CAK as enabled, matching the loader mount union', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-manifest-imported-read-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  fs.mkdirSync(path.join(game, 'mods'), { recursive: true });
  fs.writeFileSync(path.join(game, 'mods', 'Owner.cak'), 'owner');
  fs.writeFileSync(path.join(game, 'mods', 'Imported.cak'), 'imported');
  fs.writeFileSync(path.join(game, 'mods', 'manifest.json'), JSON.stringify({ version: 1, cakOrder: ['Owner.cak'], packageOrder: [] }));
  fs.writeFileSync(path.join(game, 'mods', 'manifest.imported.json'), JSON.stringify({ version: 1, cakOrder: ['Imported.cak'], packageOrder: [] }));
  const registry = createGameInstallRegistry(path.join(root, 'config.json'));
  registry.set('wwe2k26', game);
  const journal = createOperationJournal(path.join(root, 'data'));
  const manager = createModManifestManager({ installRegistry: registry, journal, isGameRunning: () => false, scanCakCollisions: () => ({ found: true, report: { sdbCollisions: [], collisions: [], filesByArchive: {} } }) });
  const state = manager.read();
  assert.equal(state.caks.find((entry) => entry.name === 'Owner.cak').enabled, true);
  assert.equal(state.caks.find((entry) => entry.name === 'Imported.cak').enabled, true, 'imported CAK is mounted, so it must read enabled');
  assert.equal(state.caks.find((entry) => entry.name === 'Imported.cak').imported, true);
});

test('manifest save and index treat imported CAKs as enabled in the union', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-manifest-union-index-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  fs.mkdirSync(path.join(game, 'mods'), { recursive: true });
  fs.mkdirSync(path.join(game, 'sound'), { recursive: true });
  fs.writeFileSync(path.join(game, 'mods', 'A.cak'), 'a');
  fs.writeFileSync(path.join(game, 'mods', 'B.cak'), 'b');
  fs.writeFileSync(path.join(game, 'mods', 'manifest.imported.json'), JSON.stringify({ version: 1, cakOrder: ['B.cak'], packageOrder: [] }));
  const registry = createGameInstallRegistry(path.join(root, 'config.json'));
  registry.set('wwe2k26', game);
  const journal = createOperationJournal(path.join(root, 'data'));
  const scan = {
    found: true,
    errors: [],
    report: { sdbCollisions: [], collisions: [], filesByArchive: { 'A.cak': ['A/file'], 'B.cak': ['B/file'] } }
  };
  const calls = [];
  const manager = createModManifestManager({ installRegistry: registry, journal, isGameRunning: () => false, scanCakCollisions: (request) => { calls.push(request); return scan; } });
  const saved = manager.save({ cakOrder: ['A.cak'], packageOrder: [] });
  assert.deepEqual(calls[0], { includeImports: true }, 'manifest save validates the imports folder too');
  assert.equal(saved.ok, true);
  const catalog = JSON.parse(fs.readFileSync(saved.cakIndex.catalog, 'utf8'));
  assert.equal(catalog.caks.find((entry) => entry.cak === 'A.cak').enabled, true);
  assert.equal(catalog.caks.find((entry) => entry.cak === 'B.cak').enabled, true, 'an imported CAK is enabled in the union');
});
