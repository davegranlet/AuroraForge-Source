'use strict';

// P0 regression tests for the 2026-12-04 app-import panel:
//   * persistent additive ID allocation
//   * two sequential additive imports through Setup with one SDB provider
//   * nested-CAK Setup rendering
// All fixtures are temp; the live game/save/mods are read-only or untouched.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createAdditiveEntranceConverter } = require('./additive-entrance-converter');
const { createProductionAdditiveConverter } = require('./additive-converter-wiring');
const { createAdditiveIdRegistry, collectUsedAdditiveIds, ADDITIVE_START, ADDITIVE_END } = require('./additive-id-registry');
const { createSharedSdbProvider } = require('./shared-sdb-provider-service');
const { createImportSetupService } = require('./import-setup-service');
const { createImportGateService } = require('./import-gate-service');
const { createGameModsBackupService } = require('./game-mods-backup-service');
const { createCakImportService } = require('./cak-import-service');
const { createCakCollisionService } = require('./cak-collision-service');
const { createGameInstallRegistry } = require('./game-install-registry');
const { createStockPathGuard } = require('./stock-path-guard');
const { createStockAssetService } = require('./stock-asset-service');
const { createCakEntryExtractor } = require('./cak-entry-extractor');
const { createLegacyProviderMigration } = require('./legacy-provider-migration');
const L = require('../../app/tools/entry-studio/tools/jsfb-append-lib');
const { locateCutsceneVector } = require('../../app/tools/entry-studio/tools/clips-codec/locate-cutscene-vector');
const { buildCak } = require('../archive-repackager');
const { openArchive } = require('../cak-reader');
const { readSdbRecordsAuto } = require('../../app/tools/entry-studio/tools/sdb-read.js');
const renderer = require('../../app/assets/js/setup-import-render.js');

const APP = path.join(__dirname, '..', '..');
const APP_ROOT = path.join(APP, 'app');
const SKELETON = path.join(APP_ROOT, 'skeletons', '14000-base', 'BakeMe');
const SDB = path.join(SKELETON, 'Sdb', 'ENG.sdb');
const OODLE = path.join(APP_ROOT, 'tools', 'cak-v93', 'oo2core_9_win64.dll');
const HELPER = path.join(APP_ROOT, 'tools', 'cak-helper', 'AuroraCakHelper.exe');
const ASSEMBLIES = path.join(__dirname, 'fixtures', 'stock', 'assemblies');
const AJ = path.join('C:\\mods-2k26', 'imports', 'AJ Lee [2K15]');
const OKADA = path.join('C:\\mods-2k26', 'imports', 'Grix', 'Kazuchika Okada 2K20 Entrance Port');
const LIVE_LEGACY = path.join('C:\\SteamLibrary', 'steamapps', 'common', 'WWE 2K26', 'mods', 'AJ_Lee_2K15_14006.cak');

function temp(t, label) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-p0-' + label + '-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function write(root, rel, content) {
  const file = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

function cleanCak(root, name, relative, content) {
  const bake = path.join(root, 'bake-' + name);
  write(bake, relative, content);
  const output = path.join(root, name);
  buildCak(bake, output, { storeRaw: true });
  return output;
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function vectorIds(buffer, tag, chain) {
  const { root } = L.readHeader(buffer, tag);
  const vector = L.readVector(buffer, L.followChain(buffer, root, chain));
  return vector.tables.filter(Boolean).map((at) => {
    const table = L.tableAt(buffer, at);
    const field = L.fieldByIndex(table, 0);
    return field ? (field.size === 8 ? Number(buffer.readBigUInt64LE(field.at)) : field.size === 4 ? buffer.readUInt32LE(field.at) : buffer.readUInt16LE(field.at)) : null;
  }).filter((value) => value !== null);
}

function csaIds(buffer) {
  const { root } = L.readHeader(buffer, 'Cont');
  const vector = L.readVector(buffer, L.followChain(buffer, root, [0]));
  return vector.tables.filter(Boolean).map((at) => {
    const table = L.tableAt(buffer, at);
    const field = L.fieldByIndex(table, 1);
    return field ? buffer.readUInt32LE(field.at) : null;
  }).filter((value) => value !== null);
}

function cdefIds(buffer) {
  const { root } = L.readHeader(buffer, 'Cont');
  const vector = L.readVector(buffer, L.followChain(buffer, root, [0]));
  return vector.tables.filter(Boolean).map((at) => {
    const table = L.tableAt(buffer, at);
    const field = L.fieldByIndex(table, 0);
    return field ? buffer.readUInt32LE(field.at) : null;
  }).filter((value) => value !== null);
}

function registryIds(buffer) {
  const loc = locateCutsceneVector(buffer);
  const ids = [];
  for (let index = 0; index < loc.count; index += 1) {
    const slot = loc.slotsOffset + 4 * index;
    const relative = buffer.readUInt32LE(slot);
    if (!relative) continue;
    ids.push(buffer.readUInt32LE(slot + relative + 8));
  }
  return ids;
}

function extractProvider(context, label) {
  const extractor = createCakEntryExtractor({
    openArchive,
    helperPath: HELPER,
    oodlePath: OODLE
  });
  const root = path.join(context.root, 'provider-extract-' + label);
  const entries = [
    'Entrances/EntranceListData.jsfb',
    'Cutscene/CsaDatabase.jsfb',
    'Cutscene/CdefDatabase.jsfb',
    'Cutscene/CutsceneNoRegistry.jsfb',
    'Sdb/ENG.sdb'
  ];
  extractor.extract(path.join(context.mods, 'Aurora_Shared_Data.cak'), entries, root);
  return {
    root,
    entrance: vectorIds(fs.readFileSync(path.join(root, 'Entrances', 'EntranceListData.jsfb')), 'Entr', [1, 0])
      .concat(vectorIds(fs.readFileSync(path.join(root, 'Entrances', 'EntranceListData.jsfb')), 'Entr', [2, 0]))
      .concat(vectorIds(fs.readFileSync(path.join(root, 'Entrances', 'EntranceListData.jsfb')), 'Entr', [3, 0])),
    csa: csaIds(fs.readFileSync(path.join(root, 'Cutscene', 'CsaDatabase.jsfb'))),
    cdef: cdefIds(fs.readFileSync(path.join(root, 'Cutscene', 'CdefDatabase.jsfb'))),
    registry: registryIds(fs.readFileSync(path.join(root, 'Cutscene', 'CutsceneNoRegistry.jsfb'))),
    sdb: new Set(readSdbRecordsAuto(fs.readFileSync(path.join(root, 'Sdb', 'ENG.sdb'))).records.map((record) => record.text))
  };
}

function migrationFor() {
  const extractor = createCakEntryExtractor({ openArchive, helperPath: HELPER, oodlePath: OODLE });
  return createLegacyProviderMigration({
    openArchive,
    buildCak,
    oodlePath: OODLE,
    helperPath: HELPER,
    extractor,
    log: () => {}
  });
}

function legacyAfNames(cakPath, outputRoot) {
  const extractor = createCakEntryExtractor({ openArchive, helperPath: HELPER, oodlePath: OODLE });
  extractor.extract(cakPath, ['Sdb/ENG.sdb'], outputRoot);
  return readSdbRecordsAuto(fs.readFileSync(path.join(outputRoot, 'Sdb', 'ENG.sdb'))).records
    .map((record) => record.text)
    .filter((text) => /^AF- /.test(text));
}

function completeSource(folder) {
  const required = ['Animation/CaeAdvanced/1000645.adefs', 'Animation/CaeAdvanced/1400645.clips', 'Cutscene/CaeAdvanced/1400645.jsfb'];
  if (folder === AJ) return required.every((rel) => fs.existsSync(path.join(folder, ...rel.split('/'))));
  return ['Animation/CaeAdvanced/1000100.adefs', 'Animation/CaeAdvanced/1400100.clips', 'Cutscene/CaeAdvanced/1400100.jsfb']
    .every((rel) => fs.existsSync(path.join(folder, ...rel.split('/'))));
}

function converterFor(root, registry, includeSharedSdb = true) {
  const workRoot = path.join(root, 'converter-work');
  fs.mkdirSync(workRoot, { recursive: true });
  const texturesTdb = path.join(workRoot, '_textures.tdb');
  fs.writeFileSync(texturesTdb, Buffer.alloc(16));
  return createAdditiveEntranceConverter({
    stock: {
      entranceListData: path.join(SKELETON, 'Entrances', 'EntranceListData.jsfb'),
      csaDatabase: path.join(SKELETON, 'Cutscene', 'CsaDatabase.jsfb'),
      cdefDatabase: path.join(SKELETON, 'Cutscene', 'CdefDatabase.jsfb'),
      cutsceneNoRegistry: path.join(SKELETON, 'Cutscene', 'CutsceneNoRegistry.jsfb')
    },
    userSdb: SDB,
    workRoot,
    texturesTdb,
    oodlePath: OODLE,
    helperPath: HELPER,
    assembliesDir: ASSEMBLIES,
    idRegistry: registry,
    includeSharedSdb,
    log: () => {}
  });
}

test('fresh registry starts at 14006 and two converter instances do not share an id', (t) => {
  const root = temp(t, 'ids');
  const registryFile = path.join(root, 'additive-ids.json');
  const registryA = createAdditiveIdRegistry({ file: registryFile });
  const registryB = createAdditiveIdRegistry({ file: registryFile });
  const converterA = converterFor(root, registryA);
  const converterB = converterFor(root, registryB);
  const first = converterA.allocateId();
  const second = converterB.allocateId();
  assert.equal(first, ADDITIVE_START);
  assert.equal(second, ADDITIVE_START + 1);
  assert.notEqual(first, second);
});

test('used IDs in live mods/index/catalog are reconciled before allocation', (t) => {
  const root = temp(t, 'live-ids');
  const game = path.join(root, 'game');
  const mods = path.join(game, 'mods');
  fs.mkdirSync(mods, { recursive: true });
  const cak = cleanCak(root, 'Existing.cak', 'Animation/CaeAdvanced/1014006.adefs', 'existing');
  fs.copyFileSync(cak, path.join(mods, 'Existing.cak'));
  fs.writeFileSync(path.join(mods, 'aurora-cak-index.txt'), 'cak Existing.cak\nfile Cutscene/CutsceneAssembly/14007.jsfb\n');
  fs.writeFileSync(path.join(mods, 'aurora-mod-catalog.json'), JSON.stringify({ version: 1, caks: [{ cak: 'Existing.cak', files: ['Animation/CaeAdvanced/1114008.clips'] }] }));
  const used = collectUsedAdditiveIds({ modsRoot: mods, openArchive });
  assert.equal(used.has(14006), true, 'CAK payload scan finds 14006');
  assert.equal(used.has(14007), true, 'index scan finds 14007');
  assert.equal(used.has(14008), true, 'catalog scan finds 14008');
  const registry = createAdditiveIdRegistry({ file: path.join(root, 'ids.json'), getLiveUsedIds: () => used });
  const converter = converterFor(root, registry);
  assert.equal(converter.allocateId(), 14009);
});

test('live-discovered ids are persisted and never reused after the evidence disappears', (t) => {
  const root = temp(t, 'ids-disappear');
  const file = path.join(root, 'ids.json');
  let live = new Set([14006]);
  const first = createAdditiveIdRegistry({ file, getLiveUsedIds: () => live });
  assert.equal(first.allocate(), 14007);
  live = new Set();
  const restarted = createAdditiveIdRegistry({ file, getLiveUsedIds: () => live });
  const next = restarted.allocate();
  assert.equal(next, 14008, '14006 and 14007 stay burnt after live CAK/index/catalog evidence is gone');
  assert.notEqual(next, 14006);
  const state = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(state.used.some((row) => row.id === 14006 && row.source === 'live-reconcile'));
  assert.ok(state.used.some((row) => row.id === 14007));
});

test('registry refuses a reused id and fails closed on exhaustion', (t) => {
  const root = temp(t, 'ids-exhaust');
  const registry = createAdditiveIdRegistry({ file: path.join(root, 'ids.json') });
  assert.equal(registry.reserve(ADDITIVE_START), true);
  assert.equal(registry.reserve(ADDITIVE_START), false, 'an append-only reservation cannot be reused');
  const full = [];
  for (let id = ADDITIVE_START; id < ADDITIVE_END; id += 1) full.push(id);
  const exhausted = createAdditiveIdRegistry({ file: path.join(root, 'full.json'), getLiveUsedIds: () => new Set(full) });
  assert.throws(() => exhausted.allocate(), /No free additive entrance id/);
});

function fixture(t, label) {
  const root = temp(t, label);
  const game = path.join(root, 'game');
  const mods = path.join(game, 'mods');
  const imports = path.join(game, 'imports');
  const appdata = path.join(root, 'appdata');
  fs.mkdirSync(mods, { recursive: true });
  fs.mkdirSync(imports, { recursive: true });
  fs.mkdirSync(path.join(game, 'sound'), { recursive: true });
  fs.writeFileSync(path.join(mods, 'manifest.json'), JSON.stringify({ version: 1, cakOrder: [], packageOrder: [] }));
  fs.writeFileSync(path.join(mods, 'manifest.imported.json'), JSON.stringify({ version: 1, cakOrder: [], packageOrder: [] }));
  fs.writeFileSync(path.join(mods, 'aurora-cak-index.txt'), '');
  fs.writeFileSync(path.join(mods, 'aurora-mod-catalog.json'), '{"version":1,"caks":[]}\n');
  const registry = createGameInstallRegistry(path.join(root, 'config.json'));
  registry.set('wwe2k26', game);
  const collisions = createCakCollisionService({ installRegistry: registry, openArchive, readDictionary: () => ({}) });
  const cakImport = createCakImportService({
    getGameRoot: () => game,
    getModsRoot: () => mods,
    isGameRunning: () => false,
    scanCakCollisions: (options) => collisions.scan(options),
    getRollbackRoot: () => path.join(root, 'rollback'),
    getJournal: () => null,
    openArchive,
    readDictionary: () => ({}),
    stockPathGuard: createStockPathGuard(),
    log: () => {}
  });
  const gate = createImportGateService({ getGameRoot: () => game, getAppDataRoot: () => appdata, log: () => {} });
  const backupService = createGameModsBackupService({ getGameRoot: () => game, getAppDataRoot: () => appdata, openArchive, readDictionary: () => ({}), log: () => {} });
  return { root, game, mods, imports, appdata, registry, collisions, cakImport, gate, backupService };
}

function productionSetup(context, overrides = {}) {
  const workRoot = path.join(context.root, 'work');
  fs.mkdirSync(workRoot, { recursive: true });
  const texturesTdb = path.join(workRoot, '_textures.tdb');
  fs.writeFileSync(texturesTdb, Buffer.alloc(16));
  const idRegistry = createAdditiveIdRegistry({
    file: path.join(context.appdata, 'additive-ids.json'),
    getLiveUsedIds: () => collectUsedAdditiveIds({ modsRoot: context.mods, openArchive })
  });
  const sharedSdbProvider = overrides.sharedSdbProvider || createSharedSdbProvider({
    getBaseSdbPath: () => SDB,
    accumulatedPath: path.join(context.appdata, 'shared-sdb', 'Sdb', 'ENG.sdb'),
    baseTables: {
      entranceListData: path.join(SKELETON, 'Entrances', 'EntranceListData.jsfb'),
      csaDatabase: path.join(SKELETON, 'Cutscene', 'CsaDatabase.jsfb'),
      cdefDatabase: path.join(SKELETON, 'Cutscene', 'CdefDatabase.jsfb'),
      cutsceneNoRegistry: path.join(SKELETON, 'Cutscene', 'CutsceneNoRegistry.jsfb')
    },
    buildCak,
    oodlePath: OODLE,
    helperPath: HELPER,
    log: () => {}
  });
  const converter = overrides.converter || createProductionAdditiveConverter({
    appRoot: APP_ROOT,
    workRoot,
    texturesTdb,
    userSdb: SDB,
    assembliesDir: ASSEMBLIES,
    catalogPath: path.join(APP_ROOT, 'data', 'cak-known-paths.json'),
    oodlePath: OODLE,
    helperPath: HELPER,
    idRegistry,
    includeSharedSdb: false,
    includeSharedTables: false,
    sharedTablesDir: sharedSdbProvider.providerRoot,
    resolveStockTable: (key) => sharedSdbProvider.tablePaths()[key],
    log: () => {}
  });
  const setup = createImportSetupService({
    getGameRoot: () => context.game,
    cakImport: overrides.cakImport || context.cakImport,
    additiveConverter: converter,
    gate: context.gate,
    backupService: context.backupService,
    workRoot,
    getCollisionReport: (request) => context.collisions.scan(request),
    ensureStockAssembly: (id) => {
      const file = path.join(ASSEMBLIES, String(id) + '.jsfb');
      return fs.existsSync(file) ? file : '';
    },
    sharedSdbProvider,
    // Production always supplies the migration service; the test harness must
    // too, or the mounted-provider reseed path is never exercised.
    legacyProviderMigration: overrides.legacyProviderMigration === undefined ? migrationFor() : overrides.legacyProviderMigration,
    stockPathGuard: createStockPathGuard(),
    buildCak,
    oodlePath: OODLE,
    helperPath: HELPER,
    log: () => {}
  });
  return { setup, converter, idRegistry, sharedSdbProvider, workRoot };
}

test('two real additive imports commit with one accumulated SDB provider', (t) => {
  if (!completeSource(AJ) || !completeSource(OKADA)) {
    t.skip('the two real complete CAE sources are not available');
    return;
  }
  const context = fixture(t, 'two-imports');
  const { setup, sharedSdbProvider } = productionSetup(context);
  const aj = path.join(context.imports, 'AJ Lee [2K15]');
  const okada = path.join(context.imports, 'Kazuchika Okada 2K20 Entrance Port');
  fs.cpSync(AJ, aj, { recursive: true });
  fs.cpSync(OKADA, okada, { recursive: true });

  const scan = setup.scanChildren({ folder: context.imports });
  const ajChild = scan.children.find((child) => child.name === 'AJ Lee [2K15]');
  const okadaChild = scan.children.find((child) => child.name === 'Kazuchika Okada 2K20 Entrance Port');
  assert.equal(ajChild.status, 'convertible-additive');
  assert.equal(okadaChild.status, 'convertible-additive');

  const first = setup.convertAdditive({ sourcePath: ajChild.path, folder: context.imports, decision: 'backup', approve: true });
  assert.equal(first.mode, 'additive');
  assert.ok(first.gate.gateId, 'the first import records a terminal gate decision');
  const firstGate = JSON.parse(fs.readFileSync(context.gate.gatePath('wwe2k26'), 'utf8'));
  assert.ok(['completed', 'skipped'].includes(firstGate.status));
  assert.doesNotThrow(() => context.gate.assertInstallAllowed('wwe2k26', first.gate.gateId), 'a first import now satisfies the later loader-install gate');
  const firstProvider = extractProvider(context, 'first');
  assert.ok(firstProvider.entrance.includes(first.conversion.newId), 'new entrance row reached the committed provider EntranceListData');
  assert.ok(firstProvider.csa.includes(first.conversion.newId), 'new Csa row reached the committed provider');
  for (const phase of [100, 110, 120, 130, 140]) assert.ok(firstProvider.cdef.includes(phase * 10000 + first.conversion.newId), 'new Cdef row ' + phase + ' reached the committed provider');
  assert.ok(firstProvider.registry.includes(first.conversion.newId), 'new registry row reached the committed provider');
  assert.ok(firstProvider.sdb.has('AF- AJ LEE'), 'new AF- name is in the committed provider SDB');
  const firstRebake = sharedSdbProvider.bake(path.join(context.root, 'rebake-first'));
  assert.equal(sha256File(path.join(context.mods, sharedSdbProvider.providerName)), firstRebake.sha256, 'committed provider equals a post-conversion re-bake');

  const second = setup.convertAdditive({ sourcePath: okadaChild.path, folder: context.imports, decision: 'backup', approve: true });
  assert.equal(second.mode, 'additive');
  assert.ok(second.gate.backup, 'the second import has a verified backup');

  const imported = JSON.parse(fs.readFileSync(path.join(context.mods, 'manifest.imported.json'), 'utf8')).cakOrder;
  assert.ok(imported.includes(first.installed));
  assert.ok(imported.includes(second.installed));
  assert.ok(imported.includes(sharedSdbProvider.providerName));
  const providerCaks = imported.filter((name) => name.toLowerCase() === sharedSdbProvider.providerName.toLowerCase());
  assert.equal(providerCaks.length, 1, 'exactly one shared SDB provider CAK is mounted');

  const sdbProviders = [];
  for (const name of imported) {
    const session = openArchive(path.join(context.mods, name), {});
    const names = (session.files || []).map((file) => String(file.name || '').replace(/\\/g, '/').toLowerCase());
    if (names.includes('sdb/eng.sdb')) sdbProviders.push(name);
    if (name !== sharedSdbProvider.providerName) assert.equal(names.includes('sdb/eng.sdb'), false, 'additive CAK must not embed a second SDB: ' + name);
  }
  assert.deepEqual(sdbProviders, [sharedSdbProvider.providerName]);

  const collision = context.collisions.scan();
  assert.equal((collision.report.sdbCollisions || []).filter((row) => row.providers.length > 1).length, 0, 'no duplicate SDB provider');

  const secondProvider = extractProvider(context, 'second');
  assert.ok(secondProvider.entrance.includes(first.conversion.newId), 'first entrance row survived the second provider update');
  assert.ok(secondProvider.entrance.includes(second.conversion.newId), 'second entrance row reached the committed provider');
  assert.ok(secondProvider.csa.includes(second.conversion.newId));
  for (const phase of [100, 110, 120, 130, 140]) assert.ok(secondProvider.cdef.includes(phase * 10000 + second.conversion.newId));
  assert.ok(secondProvider.registry.includes(second.conversion.newId));
  assert.ok(secondProvider.sdb.has('AF- AJ LEE'));
  assert.ok(secondProvider.sdb.has('AF- KAZUCHIKA OKADA 2K20 ENTRANCE PORT'));
  const secondRebake = sharedSdbProvider.bake(path.join(context.root, 'rebake-second'));
  assert.equal(sha256File(path.join(context.mods, sharedSdbProvider.providerName)), secondRebake.sha256, 'second provider equals a post-conversion re-bake');

  const accumulated = readSdbRecordsAuto(fs.readFileSync(sharedSdbProvider.accumulatedPath)).records;
  const texts = new Set(accumulated.map((record) => record.text));
  assert.equal(texts.has('AF- AJ LEE'), true, 'first AF- name resolves');
  assert.equal(texts.has('AF- KAZUCHIKA OKADA 2K20 ENTRANCE PORT'), true, 'second AF- name resolves');
});

test('legacy shared-data CAK is adopted, rebaked without shared paths and loses no AF- name or row', (t) => {
  if (!fs.existsSync(LIVE_LEGACY) || !completeSource(OKADA)) {
    t.skip('the live legacy CAK or real Okada source is not available');
    return;
  }
  const context = fixture(t, 'legacy-migration');
  const legacyName = 'AJ_Lee_2K15_14006.cak';
  const legacyPath = path.join(context.mods, legacyName);
  fs.copyFileSync(LIVE_LEGACY, legacyPath);
  fs.writeFileSync(path.join(context.mods, 'manifest.json'), JSON.stringify({ version: 1, cakOrder: [legacyName], packageOrder: [] }));
  const legacyNames = legacyAfNames(legacyPath, path.join(context.root, 'legacy-sdb-before'));
  assert.ok(legacyNames.length >= 1, 'the real legacy CAK carries AF- names');
  assert.ok(legacyNames.includes('AF- AJ LEE'));
  const legacyBytesBefore = fs.readFileSync(legacyPath);
  const migration = migrationFor();
  const setup = productionSetup(context, { legacyProviderMigration: migration }).setup;
  const source = path.join(context.imports, 'Kazuchika Okada 2K20 Entrance Port');
  fs.cpSync(OKADA, source, { recursive: true });
  const scan = setup.scanChildren({ folder: context.imports });
  const child = scan.children.find((entry) => entry.name === 'Kazuchika Okada 2K20 Entrance Port');
  const result = setup.convertAdditive({ sourcePath: child.path, folder: context.imports, decision: 'backup', approve: true });
  assert.equal(result.mode, 'additive');
  assert.ok(result.legacyMigration && result.legacyMigration.name === legacyName);

  const legacyAfter = openArchive(legacyPath, {});
  const legacyEntries = (legacyAfter.files || []).map((entry) => String(entry.name || '').replace(/\\/g, '/').toLowerCase());
  for (const shared of ['sdb/eng.sdb', 'entrances/entrancelistdata.jsfb', 'cutscene/csadatabase.jsfb', 'cutscene/cdefdatabase.jsfb', 'cutscene/cutscenenoregistry.jsfb']) {
    assert.equal(legacyEntries.includes(shared), false, 'legacy CAK no longer supplies ' + shared);
  }
  assert.notDeepEqual(fs.readFileSync(legacyPath), legacyBytesBefore, 'the legacy CAK was rebaked, not merely disabled');
  assert.ok(legacyEntries.some((entry) => entry === 'cutscene/cutsceneassembly/14006.jsfb'), 'legacy assembly payload survived');
  assert.ok(legacyEntries.some((entry) => /^animation\/caeadvanced\/\d+14006\.(adefs|clips)$/.test(entry)), 'legacy animation payload survived');

  const backup = result.gate.backup;
  assert.ok(backup && Array.isArray(backup.files));
  const legacyBackup = backup.files.find((entry) => String(entry.path).toLowerCase() === ('mods/' + legacyName).toLowerCase());
  assert.ok(legacyBackup && fs.existsSync(legacyBackup.backupPath), 'the original legacy CAK has a verified backup');

  const provider = extractProvider(context, 'legacy');
  for (const name of legacyNames) assert.ok(provider.sdb.has(name), 'legacy AF- name survived: ' + name);
  assert.ok(provider.sdb.has('AF- KAZUCHIKA OKADA 2K20 ENTRANCE PORT'), 'new AF- name was added');
  assert.ok(provider.entrance.includes(14006), 'legacy 14006 entrance row survived');
  assert.ok(provider.csa.includes(14006), 'legacy 14006 Csa row survived');
  for (const phase of [100, 110, 120, 130, 140]) assert.ok(provider.cdef.includes(phase * 10000 + 14006), 'legacy 14006 Cdef row survived: ' + phase);
  assert.ok(provider.registry.includes(14006), 'legacy 14006 registry row survived');
  assert.ok(provider.entrance.includes(result.conversion.newId), 'new entrance row is present');
  assert.ok(provider.registry.includes(result.conversion.newId), 'new registry row is present');

  const enabled = [...JSON.parse(fs.readFileSync(path.join(context.mods, 'manifest.json'), 'utf8')).cakOrder,
    ...JSON.parse(fs.readFileSync(path.join(context.mods, 'manifest.imported.json'), 'utf8')).cakOrder];
  const providers = [];
  for (const name of enabled) {
    const session = openArchive(path.join(context.mods, name), {});
    if ((session.files || []).some((entry) => String(entry.name || '').replace(/\\/g, '/').toLowerCase() === 'sdb/eng.sdb')) providers.push(name);
  }
  assert.deepEqual(providers, ['Aurora_Shared_Data.cak'], 'exactly one shared-data provider remains enabled');
});

test('fresh appdata seeds from the mounted provider and preserves prior names and rows', (t) => {
  if (!completeSource(AJ) || !completeSource(OKADA)) { t.skip('real sources are not available'); return; }
  const context = fixture(t, 'fresh-appdata-provider');
  const firstSetup = productionSetup(context).setup;
  const aj = path.join(context.imports, 'AJ Lee [2K15]');
  fs.cpSync(AJ, aj, { recursive: true });
  const firstScan = firstSetup.scanChildren({ folder: context.imports });
  const ajChild = firstScan.children.find((entry) => entry.name === 'AJ Lee [2K15]');
  const first = firstSetup.convertAdditive({ sourcePath: ajChild.path, folder: context.imports, decision: 'backup', approve: true });
  assert.equal(first.mode, 'additive');
  const providerDir = path.join(context.appdata, 'shared-sdb');
  assert.equal(fs.existsSync(path.join(providerDir, 'Sdb', 'ENG.sdb')), true);
  fs.rmSync(providerDir, { recursive: true, force: true });

  const secondSetup = productionSetup(context).setup;
  const okada = path.join(context.imports, 'Kazuchika Okada 2K20 Entrance Port');
  fs.cpSync(OKADA, okada, { recursive: true });
  const secondScan = secondSetup.scanChildren({ folder: context.imports });
  const okadaChild = secondScan.children.find((entry) => entry.name === 'Kazuchika Okada 2K20 Entrance Port');
  const second = secondSetup.convertAdditive({ sourcePath: okadaChild.path, folder: context.imports, decision: 'backup', approve: true });
  assert.equal(second.mode, 'additive');

  const provider = extractProvider(context, 'fresh-appdata');
  assert.ok(provider.sdb.has('AF- AJ LEE'), 'prior AF- name survived a fresh appdata');
  assert.ok(provider.sdb.has('AF- KAZUCHIKA OKADA 2K20 ENTRANCE PORT'), 'new AF- name added');
  assert.ok(provider.entrance.includes(first.conversion.newId), 'prior entrance row survived');
  assert.ok(provider.entrance.includes(second.conversion.newId), 'new entrance row added');
  assert.ok(provider.registry.includes(first.conversion.newId));
  const enabled = [...JSON.parse(fs.readFileSync(path.join(context.mods, 'manifest.json'), 'utf8')).cakOrder,
    ...JSON.parse(fs.readFileSync(path.join(context.mods, 'manifest.imported.json'), 'utf8')).cakOrder];
  const providers = [];
  for (const name of enabled) {
    const session = openArchive(path.join(context.mods, name), {});
    if ((session.files || []).some((entry) => String(entry.name || '').replace(/\\/g, '/').toLowerCase() === 'sdb/eng.sdb')) providers.push(name);
  }
  assert.deepEqual(providers, ['Aurora_Shared_Data.cak']);
});

test('missing or modified shared tables fail closed instead of reseeding from the skeleton', (t) => {
  const context = fixture(t, 'missing-table');
  const seeded = productionSetup(context);
  seeded.sharedSdbProvider.tablePaths();
  seeded.sharedSdbProvider.accumulate(['SEED NAME']);
  seeded.sharedSdbProvider.markTablesCommitted();
  seeded.sharedSdbProvider.bake(path.join(context.root, 'seed-bake'));
  const tables = seeded.sharedSdbProvider.tablePaths();
  const original = fs.readFileSync(tables.csaDatabase);
  fs.writeFileSync(tables.csaDatabase, Buffer.concat([original, Buffer.from('partial')]));
  assert.throws(() => seeded.sharedSdbProvider.tablePaths(), /failed its recorded state check|missing a required table/);
  fs.unlinkSync(tables.csaDatabase);
  assert.throws(() => seeded.sharedSdbProvider.tablePaths(), /missing a required table|failed its recorded state check/);
});

test('conversion failure restores the accumulated provider and records a failed gate', (t) => {
  if (!completeSource(OKADA)) { t.skip('real Okada source is not available'); return; }
  const context = fixture(t, 'fail-convert');
  const seeded = productionSetup(context);
  const failingConverter = Object.assign({}, seeded.converter, {
    convert: () => { throw new Error('injected conversion failure'); }
  });
  const setup = productionSetup(context, {
    sharedSdbProvider: seeded.sharedSdbProvider,
    converter: failingConverter
  }).setup;
  const source = path.join(context.imports, 'Kazuchika Okada 2K20 Entrance Port');
  fs.cpSync(OKADA, source, { recursive: true });
  const scan = setup.scanChildren({ folder: context.imports });
  const child = scan.children.find((entry) => entry.name === 'Kazuchika Okada 2K20 Entrance Port');
  const before = seeded.sharedSdbProvider.state();
  const beforeHashes = Object.fromEntries(Object.entries(before.tables).map(([key, file]) => [key, fs.existsSync(file) ? sha256File(file) : null]));
  assert.throws(() => setup.convertAdditive({ sourcePath: child.path, folder: context.imports, decision: 'backup', approve: true }), /injected conversion failure/);
  const after = seeded.sharedSdbProvider.state();
  assert.equal(after.exists, before.exists, 'the accumulated SDB exists flag is restored');
  for (const [key, hash] of Object.entries(beforeHashes)) assert.equal(fs.existsSync(after.tables[key]) ? sha256File(after.tables[key]) : null, hash, 'table restored: ' + key);
  assert.equal(fs.existsSync(path.join(context.mods, seeded.sharedSdbProvider.providerName)), false);
  const gate = JSON.parse(fs.readFileSync(context.gate.gatePath('wwe2k26'), 'utf8'));
  assert.equal(gate.status, 'failed');
});

test('provider bake failure restores the accumulated provider and records a failed gate', (t) => {
  if (!completeSource(OKADA)) { t.skip('real Okada source is not available'); return; }
  const context = fixture(t, 'fail-bake');
  const seeded = productionSetup(context);
  const failingProvider = Object.assign({}, seeded.sharedSdbProvider, {
    bake: () => { throw new Error('injected provider bake failure'); }
  });
  const setup = productionSetup(context, { sharedSdbProvider: failingProvider }).setup;
  const source = path.join(context.imports, 'Kazuchika Okada 2K20 Entrance Port');
  fs.cpSync(OKADA, source, { recursive: true });
  const scan = setup.scanChildren({ folder: context.imports });
  const child = scan.children.find((entry) => entry.name === 'Kazuchika Okada 2K20 Entrance Port');
  const before = seeded.sharedSdbProvider.state();
  const beforeHashes = Object.fromEntries(Object.entries(before.tables).map(([key, file]) => [key, fs.existsSync(file) ? sha256File(file) : null]));
  assert.throws(() => setup.convertAdditive({ sourcePath: child.path, folder: context.imports, decision: 'backup', approve: true }), /injected provider bake failure/);
  const after = seeded.sharedSdbProvider.state();
  assert.equal(after.exists, before.exists, 'provider SDB exists flag restored after bake failure');
  for (const [key, hash] of Object.entries(beforeHashes)) assert.equal(fs.existsSync(after.tables[key]) ? sha256File(after.tables[key]) : null, hash, 'table restored: ' + key);
  assert.equal(fs.existsSync(path.join(context.mods, seeded.sharedSdbProvider.providerName)), false);
  const gate = JSON.parse(fs.readFileSync(context.gate.gatePath('wwe2k26'), 'utf8'));
  assert.equal(gate.status, 'failed');
});

test('commit failure leaves the previous provider bytes and accumulated tables intact', (t) => {
  if (!completeSource(OKADA)) { t.skip('real Okada source is not available'); return; }
  const context = fixture(t, 'fail-commit');
  const seeded = productionSetup(context);
  seeded.sharedSdbProvider.accumulate(['SEED NAME']);
  const seedCak = seeded.sharedSdbProvider.bake(path.join(context.root, 'seed-bake')).output;
  const providerPath = path.join(context.mods, seeded.sharedSdbProvider.providerName);
  fs.copyFileSync(seedCak, providerPath);
  const seedBytes = fs.readFileSync(providerPath);
  fs.writeFileSync(path.join(context.mods, 'manifest.imported.json'), JSON.stringify({ version: 1, cakOrder: [seeded.sharedSdbProvider.providerName], packageOrder: [] }));
  const failingCakImport = Object.assign({}, context.cakImport, {
    commit: () => { throw new Error('injected commit failure'); }
  });
  const setup = productionSetup(context, {
    sharedSdbProvider: seeded.sharedSdbProvider,
    cakImport: failingCakImport
  }).setup;
  const source = path.join(context.imports, 'Kazuchika Okada 2K20 Entrance Port');
  fs.cpSync(OKADA, source, { recursive: true });
  const scan = setup.scanChildren({ folder: context.imports });
  const child = scan.children.find((entry) => entry.name === 'Kazuchika Okada 2K20 Entrance Port');
  assert.throws(() => setup.convertAdditive({ sourcePath: child.path, folder: context.imports, decision: 'backup', approve: true }), /injected commit failure/);
  assert.deepEqual(fs.readFileSync(providerPath), seedBytes, 'the previous provider CAK bytes are restored');
  const texts = new Set(readSdbRecordsAuto(fs.readFileSync(seeded.sharedSdbProvider.accumulatedPath)).records.map((record) => record.text));
  assert.equal(texts.has('AF- SEED NAME'), true);
  assert.equal(texts.has('AF- KAZUCHIKA OKADA 2K20 ENTRANCE PORT'), false, 'the failed import did not leak its AF- name into the provider');
  const gate = JSON.parse(fs.readFileSync(context.gate.gatePath('wwe2k26'), 'utf8'));
  assert.equal(gate.status, 'failed');
});

test('a failed shared-table write leaves the prior provider tables intact and records a failed gate', (t) => {
  if (!completeSource(OKADA)) { t.skip('real Okada source is not available'); return; }
  const context = fixture(t, 'fail-table-write');
  const seeded = productionSetup(context);
  seeded.sharedSdbProvider.tablePaths();
  seeded.sharedSdbProvider.accumulate(['SEED NAME']);
  seeded.sharedSdbProvider.markTablesCommitted();
  const setup = productionSetup(context, { sharedSdbProvider: seeded.sharedSdbProvider }).setup;
  const source = path.join(context.imports, 'Kazuchika Okada 2K20 Entrance Port');
  fs.cpSync(OKADA, source, { recursive: true });
  const scan = setup.scanChildren({ folder: context.imports });
  const child = scan.children.find((entry) => entry.name === 'Kazuchika Okada 2K20 Entrance Port');
  const before = seeded.sharedSdbProvider.state();
  const beforeHashes = Object.fromEntries(Object.entries(before.tables).map(([key, file]) => [key, fs.existsSync(file) ? sha256File(file) : null]));
  const beforeSdb = fs.readFileSync(seeded.sharedSdbProvider.accumulatedPath);
  const originalRename = fs.renameSync;
  fs.renameSync = function (from, to) {
    if (String(from).includes('.tmp-') && String(to).replace(/\\/g, '/').endsWith('Entrances/EntranceListData.jsfb')) {
      throw new Error('injected shared table rename failure');
    }
    return originalRename.apply(this, arguments);
  };
  try {
    assert.throws(() => setup.convertAdditive({ sourcePath: child.path, folder: context.imports, decision: 'backup', approve: true }), /injected shared table rename failure/);
  } finally {
    fs.renameSync = originalRename;
  }
  const after = seeded.sharedSdbProvider.state();
  for (const [key, hash] of Object.entries(beforeHashes)) {
    assert.equal(fs.existsSync(after.tables[key]) ? sha256File(after.tables[key]) : null, hash, 'shared table restored after the write failure: ' + key);
  }
  assert.deepEqual(fs.readFileSync(seeded.sharedSdbProvider.accumulatedPath), beforeSdb, 'the accumulated SDB survived the table write failure');
  const gate = JSON.parse(fs.readFileSync(context.gate.gatePath('wwe2k26'), 'utf8'));
  assert.equal(gate.status, 'failed');
});

test('a CAK beside an unsupported model payload keeps the unsupported warning', (t) => {
  const context = fixture(t, 'mixed-unsupported');
  const mixed = path.join(context.imports, 'mixed');
  fs.mkdirSync(mixed, { recursive: true });
  const cak = cleanCak(context.root, 'Drop.cak', 'Audio/Drop.jsfb', 'drop');
  fs.copyFileSync(cak, path.join(mixed, 'Drop.cak'));
  write(mixed, 'model/characters/cas/foo/foo.jsfb', 'model');
  const { setup } = productionSetup(context);
  const scan = setup.scanChildren({ folder: context.imports });
  const child = scan.children.find((entry) => entry.name === 'mixed');
  assert.equal(child.kind, 'cak-folder');
  assert.equal(child.status, 'must-ask');
  assert.ok((child.items || []).length > 0, 'the model/prop plan remains visible');
  assert.match(child.reason, /model|attire|prop|adapter/i);
});

test('stock asset service extracts a real assembly through AuroraCakHelper into its own cache', (t) => {
  const root = temp(t, 'stock-extract');
  const game = path.join(root, 'game');
  fs.mkdirSync(game, { recursive: true });
  const bake = path.join(root, 'baked');
  const assembly = fs.readFileSync(path.join(ASSEMBLIES, '100.jsfb'));
  write(bake, 'Cutscene/CutsceneAssembly/100.jsfb', assembly);
  buildCak(bake, path.join(game, 'bakedfile01.cak'), { storeRaw: true });
  const service = createStockAssetService({
    getGameRoot: () => game,
    getCacheRoot: () => path.join(root, 'cache'),
    getHelperPath: () => HELPER,
    getOodlePath: () => OODLE,
    openArchive,
    log: () => {}
  });
  const extracted = service.assembly(100);
  assert.equal(fs.existsSync(extracted), true);
  assert.deepEqual(fs.readFileSync(extracted), assembly, 'the helper extracted the exact stock assembly bytes');
  assert.equal(path.resolve(extracted).startsWith(path.resolve(root, 'cache')), true, 'extraction stays in the app cache');
});

test('stock asset cache is keyed by game root, not only virtual path', (t) => {
  const root = temp(t, 'stock-cache-root');
  const cacheRoot = path.join(root, 'cache');
  const makeGame = (label, bytes) => {
    const game = path.join(root, label);
    fs.mkdirSync(game, { recursive: true });
    const bake = path.join(root, label + '-bake');
    write(bake, 'Cutscene/CutsceneAssembly/100.jsfb', bytes);
    buildCak(bake, path.join(game, 'bakedfile01.cak'), { storeRaw: true });
    return game;
  };
  const gameA = makeGame('game-a', 'stock-a');
  const gameB = makeGame('game-b', 'stock-b');
  let current = gameA;
  const service = createStockAssetService({
    getGameRoot: () => current,
    getCacheRoot: () => cacheRoot,
    getHelperPath: () => HELPER,
    getOodlePath: () => OODLE,
    openArchive,
    log: () => {}
  });
  const first = service.assembly(100);
  assert.equal(fs.readFileSync(first, 'utf8'), 'stock-a');
  current = gameB;
  const second = service.assembly(100);
  assert.equal(fs.readFileSync(second, 'utf8'), 'stock-b');
  assert.notEqual(path.resolve(first), path.resolve(second), 'different game roots use different cache files');
});

test('nested CAK from the real scanner renders a checkbox in the Setup import list', (t) => {
  const context = fixture(t, 'nested-render');
  const source = cleanCak(context.root, 'Nested_Mod.cak', 'Audio/Nested_Mod.jsfb', 'nested');
  const nested = path.join(context.imports, 'nested', 'deeper');
  fs.mkdirSync(nested, { recursive: true });
  fs.copyFileSync(source, path.join(nested, 'Nested_Mod.cak'));
  const { setup } = productionSetup(context);
  const scan = setup.scanChildren({ folder: context.imports });
  const row = scan.imported.find((entry) => entry.file === 'Nested_Mod.cak');
  assert.ok(row);
  assert.equal(row.relative, 'nested/deeper/Nested_Mod.cak');
  const html = renderer.render(scan, { mode: 'additive' });
  assert.match(html, /data-import="Nested_Mod\.cak"/, 'the nested real row renders a checkbox');
  assert.doesNotMatch(html, /Accepted CAK<\/b><\/span><\/div>/);
});
