'use strict';

// End-to-end service tests for the 2026-12-04 Setup import blockers.
//
// The converter is the real production converter; no prepareSharedSdb/convert
// stub is used on the additive path. All writes are under a temp game/appdata
// tree. No live game, save, mods, loader or manifest is touched.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createCakImportService } = require('./cak-import-service');
const { createImportSetupService } = require('./import-setup-service');
const { createImportGateService } = require('./import-gate-service');
const { createGameModsBackupService } = require('./game-mods-backup-service');
const { createCakCollisionService } = require('./cak-collision-service');
const { createGameInstallRegistry } = require('./game-install-registry');
const { createProductionAdditiveConverter } = require('./additive-converter-wiring');
const { createStockPathGuard, findStockPathHits, loadKnownPaths } = require('./stock-path-guard');
const { buildCak } = require('../archive-repackager');
const { openArchive } = require('../cak-reader');
const renderer = require('../../app/assets/js/setup-import-render.js');

const APP = path.join(__dirname, '..', '..');
const APP_ROOT = path.join(APP, 'app');
const SKELETON = path.join(APP_ROOT, 'skeletons', '14000-base', 'BakeMe');
const SDB = path.join(SKELETON, 'Sdb', 'ENG.sdb');
const OODLE = path.join(APP_ROOT, 'tools', 'cak-v93', 'oo2core_9_win64.dll');
const HELPER = path.join(APP_ROOT, 'tools', 'cak-helper', 'AuroraCakHelper.exe');
const ASSEMBLIES = path.join(__dirname, 'fixtures', 'stock', 'assemblies');
const REAL_OKADA = path.join('C:\\mods-2k26', 'imports', 'Grix', 'Kazuchika Okada 2K20 Entrance Port');

function temp(t, label) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-import-prod-' + label + '-'));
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
  const backupService = createGameModsBackupService({
    getGameRoot: () => game,
    getAppDataRoot: () => appdata,
    openArchive,
    readDictionary: () => ({}),
    log: () => {}
  });
  // Production main.js wires the gate to the backup service; the test fixture
  // must do the same or a completed backup decision can never be verified.
  const gate = createImportGateService({
    getGameRoot: () => game,
    getAppDataRoot: () => appdata,
    verifyBackupManifest: (request) => backupService.verifyManifest(request),
    log: () => {}
  });
  return { root, game, mods, imports, appdata, registry, collisions, cakImport, gate, backupService };
}

function productionSetup(context, options = {}) {
  const workRoot = path.join(context.root, 'work');
  fs.mkdirSync(workRoot, { recursive: true });
  const texturesTdb = path.join(workRoot, '_textures.tdb');
  fs.writeFileSync(texturesTdb, Buffer.alloc(16));
  const converter = createProductionAdditiveConverter({
    appRoot: APP_ROOT,
    workRoot,
    texturesTdb,
    userSdb: SDB,
    assembliesDir: ASSEMBLIES,
    catalogPath: path.join(APP_ROOT, 'data', 'cak-known-paths.json'),
    // Production main.js supplies current stock tables. The headless harness
    // uses the checked-in skeleton tables so the stock Csa variant can be read.
    resolveStockTable: (key) => ({
      entranceListData: path.join(SKELETON, 'Entrances', 'EntranceListData.jsfb'),
      csaDatabase: path.join(SKELETON, 'Cutscene', 'CsaDatabase.jsfb'),
      cdefDatabase: path.join(SKELETON, 'Cutscene', 'CdefDatabase.jsfb'),
      cutsceneNoRegistry: path.join(SKELETON, 'Cutscene', 'CutsceneNoRegistry.jsfb')
    }[key] || ''),
    oodlePath: OODLE,
    helperPath: HELPER,
    log: () => {}
  });
  const setup = createImportSetupService({
    getGameRoot: () => context.game,
    cakImport: context.cakImport,
    additiveConverter: converter,
    gate: context.gate,
    backupService: context.backupService,
    workRoot,
    getCollisionReport: (request) => context.collisions.scan(request),
    ensureStockAssembly: (id) => {
      const file = path.join(ASSEMBLIES, String(id) + '.jsfb');
      return fs.existsSync(file) ? file : '';
    },
    stockPathGuard: options.stockPathGuard || createStockPathGuard(),
    buildCak,
    oodlePath: OODLE,
    helperPath: HELPER,
    log: () => {}
  });
  return { setup, converter, workRoot };
}

function oldMod(context) {
  const source = cleanCak(context.root, 'Old_Mod.cak', 'Audio/Old_Mod.jsfb', 'old-audio');
  fs.copyFileSync(source, path.join(context.mods, 'Old_Mod.cak'));
  fs.writeFileSync(path.join(context.mods, 'manifest.json'), JSON.stringify({ version: 1, cakOrder: ['Old_Mod.cak'], packageOrder: [] }));
}

function okadaSource() {
  const required = [
    'Animation/CaeAdvanced/1000100.adefs',
    'Animation/CaeAdvanced/1400100.clips',
    'Cutscene/CaeAdvanced/1400100.jsfb'
  ];
  if (process.env.AURORA_OKADA_SOURCE) return process.env.AURORA_OKADA_SOURCE;
  return required.every((rel) => fs.existsSync(path.join(REAL_OKADA, ...rel.split('/')))) ? REAL_OKADA : '';
}

test('production additive wiring supplies user SDB, stock assemblies and catalog', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-wiring-'));
  try {
    const workRoot = path.join(root, 'work');
    fs.mkdirSync(workRoot, { recursive: true });
    const texturesTdb = path.join(workRoot, '_textures.tdb');
    fs.writeFileSync(texturesTdb, Buffer.alloc(16));
    const converter = createProductionAdditiveConverter({
      appRoot: APP_ROOT,
      workRoot,
      texturesTdb,
      userSdb: SDB,
      assembliesDir: ASSEMBLIES,
      catalogPath: path.join(APP_ROOT, 'data', 'cak-known-paths.json'),
      oodlePath: OODLE,
      helperPath: HELPER,
      log: () => {}
    });
    assert.equal(converter.__wiring.userSdb, SDB);
    assert.equal(converter.__wiring.catalogPath, path.join(APP_ROOT, 'data', 'cak-known-paths.json'));
    assert.equal(converter.__wiring.assemblyFor, true);
    assert.equal(fs.existsSync(path.join(ASSEMBLIES, '100.jsfb')), true);
    assert.equal(converter.preflightTooling().ok, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('real converter Bake & import uses the gate and verified backup (additive default)', (t) => {
  const source = okadaSource();
  if (!source) {
    t.skip('real complete CAE source is not available');
    return;
  }
  const context = fixture(t, 'additive-real');
  oldMod(context);
  const { setup } = productionSetup(context);
  const mod = path.join(context.imports, 'Kazuchika Okada 2K20 Entrance Port');
  fs.cpSync(source, mod, { recursive: true });
  const scan = setup.scanChildren({ folder: context.imports });
  assert.equal(scan.mode, 'additive', 'Setup defaults to additive');
  const child = scan.children.find((entry) => entry.name === 'Kazuchika Okada 2K20 Entrance Port');
  assert.equal(child.status, 'convertible-additive');
  const oldBefore = fs.readFileSync(path.join(context.mods, 'Old_Mod.cak'));
  const primaryBefore = fs.readFileSync(path.join(context.mods, 'manifest.json'));

  const result = setup.convertAdditive({ sourcePath: child.path, folder: context.imports, decision: 'backup', approve: true });
  assert.equal(result.mode, 'additive');
  assert.equal(fs.existsSync(path.join(context.mods, result.installed)), true);
  assert.ok(result.conversion.fileCount > 20, 'the real converter baked the five-phase CAE');
  assert.equal(result.committed.replaced.length, 0, 'additive mode never replaces an existing CAK');
  assert.deepEqual(fs.readFileSync(path.join(context.mods, 'Old_Mod.cak')), oldBefore, 'the owner CAK is unchanged');
  assert.deepEqual(fs.readFileSync(path.join(context.mods, 'manifest.json')), primaryBefore, 'the owner manifest is untouched');
  const imported = JSON.parse(fs.readFileSync(path.join(context.mods, 'manifest.imported.json'), 'utf8'));
  assert.ok(imported.cakOrder.includes(result.installed));
  assert.match(fs.readFileSync(path.join(context.mods, 'aurora-cak-index.txt'), 'utf8'), new RegExp('^cak ' + result.installed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'm'));
  const catalog = JSON.parse(fs.readFileSync(path.join(context.mods, 'aurora-mod-catalog.json'), 'utf8'));
  assert.equal(catalog.caks.find((entry) => entry.cak === result.installed).enabled, true);
  assert.ok(result.gate.backup, 'an existing mods set is backed up before the additive import');
  assert.equal(fs.existsSync(result.gate.backup.manifest), true);
  const gateRecord = JSON.parse(fs.readFileSync(context.gate.gatePath('wwe2k26'), 'utf8'));
  assert.equal(gateRecord.status, 'completed');
});

test('nested CAKs are scanned, shown through the child scan and committed through the gate', (t) => {
  const context = fixture(t, 'nested');
  oldMod(context);
  const source = cleanCak(context.root, 'Nested_Mod.cak', 'Audio/Nested_Mod.jsfb', 'nested-audio');
  const nested = path.join(context.imports, 'nested', 'deeper');
  fs.mkdirSync(nested, { recursive: true });
  fs.copyFileSync(source, path.join(nested, 'Nested_Mod.cak'));
  const { setup } = productionSetup(context);
  const scan = setup.scanChildren({ folder: context.imports });
  const row = scan.imported.find((entry) => entry.file === 'Nested_Mod.cak');
  assert.ok(row, 'the real scanner returns a row for a nested CAK');
  assert.equal(row.relative, 'nested/deeper/Nested_Mod.cak');
  const child = scan.children.find((entry) => entry.name === 'nested');
  assert.equal(child.kind, 'cak-folder');
  assert.equal(child.status, 'accepted');
  const result = setup.commitCaks({ scanId: scan.scanId, cakOrder: ['Nested_Mod.cak'], mode: 'additive', decision: 'backup', approve: true });
  assert.equal(result.ok, true);
  assert.equal(fs.existsSync(path.join(context.mods, 'Nested_Mod.cak')), true);
  const imported = JSON.parse(fs.readFileSync(path.join(context.mods, 'manifest.imported.json'), 'utf8'));
  assert.ok(imported.cakOrder.includes('Nested_Mod.cak'));
});

test('additive mode blocks unsupported model/prop assets and never half-imports them', (t) => {
  const context = fixture(t, 'unsupported');
  write(context.imports, 'model/characters/cas/foo/foo.jsfb', 'model');
  const { setup, workRoot } = productionSetup(context);
  const scan = setup.scanChildren({ folder: context.imports });
  const child = scan.children.find((entry) => entry.name === 'model');
  assert.equal(child.status, 'unsupported-adapter');
  assert.throws(() => setup.convertAdditive({ sourcePath: child.path, folder: context.imports, decision: 'backup', approve: true }), /needs a decision|Missing phase|not a directory|adapter/i);
  assert.deepEqual(fs.readdirSync(context.mods).filter((name) => /\.cak$/i.test(name)), []);
  const baked = fs.existsSync(workRoot) ? fs.readdirSync(workRoot, { recursive: true }).filter((name) => /\.cak$/i.test(name)) : [];
  assert.deepEqual(baked, [], 'nothing was baked for an unsupported additive asset');
});

test('overwrite is opt-in: approval is required before any bake, and plan names stock hits without writing', (t) => {
  const context = fixture(t, 'overwrite-plan');
  const source = path.join(context.root, 'stock-path-source');
  write(source, 'Particle/Popcorn/Game/Meshes/rock_flameBase/rock_flameBase.popcorn.pkmm', 'stock-bytes');
  const { setup, workRoot } = productionSetup(context);
  const plan = setup.planOverwrite({ sourcePath: source });
  assert.equal(plan.mode, 'overwrite');
  assert.equal(plan.fileCount, 1);
  assert.ok(plan.stockHits.includes('Particle/Popcorn/Game/Meshes/rock_flameBase/rock_flameBase.popcorn.pkmm'));
  assert.throws(() => setup.convertOverwrite({ sourcePath: source, folder: context.imports, approve: true }), /explicit approval|approveOverwrite/i);
  assert.equal(fs.existsSync(path.join(workRoot, plan.outputName)), false, 'no overwrite CAK is baked without explicit consent');
  assert.equal(fs.existsSync(path.join(context.imports, plan.outputName)), false);
});

test('the real bundled stock catalog blocks the candidate E rock_flameBase path', () => {
  const known = loadKnownPaths();
  const hits = findStockPathHits([
    'Particle/Popcorn/Game/Meshes/rock_flameBase/rock_flameBase.popcorn.pkmm',
    'Audio/Clean.jsfb'
  ], known);
  assert.deepEqual(hits, ['Particle/Popcorn/Game/Meshes/rock_flameBase/rock_flameBase.popcorn.pkmm']);
});

test('commit refuses a stock-path hit unless overwrite mode is explicitly approved', (t) => {
  const context = fixture(t, 'stock-guard-commit');
  const source = cleanCak(context.root, 'Flagged.cak', 'Audio/Flagged.jsfb', 'flagged');
  fs.copyFileSync(source, path.join(context.imports, 'Flagged.cak'));
  const guardedImport = createCakImportService({
    getGameRoot: () => context.game,
    getModsRoot: () => context.mods,
    isGameRunning: () => false,
    scanCakCollisions: (options) => context.collisions.scan(options),
    getRollbackRoot: () => path.join(context.root, 'rollback'),
    getJournal: () => null,
    openArchive,
    readDictionary: () => ({}),
    stockPathGuard: { check: (names) => names.includes('Audio/Flagged.jsfb') ? ['Audio/Flagged.jsfb'] : [] },
    log: () => {}
  });
  const scan = guardedImport.scan({ folder: context.imports, mode: 'add' });
  assert.deepEqual(scan.imported[0].stockPathHits, ['Audio/Flagged.jsfb']);
  assert.throws(() => guardedImport.commit({ scanId: scan.scanId, cakOrder: ['Flagged.cak'], mode: 'add', approve: true }), /stock asset path/i);
  assert.equal(fs.existsSync(path.join(context.mods, 'Flagged.cak')), false);
});

test('Setup Import UI defaults to additive and exposes overwrite only as an explicit opt-in', () => {
  const html = fs.readFileSync(path.join(APP, 'app', 'setup.html'), 'utf8');
  const setupJs = fs.readFileSync(path.join(APP, 'app', 'assets', 'js', 'setup.js'), 'utf8');
  assert.match(html, /<option value="additive" selected>/);
  assert.match(html, /<option value="overwrite">/);
  assert.match(html, /overwrites stock paths/i);
  assert.doesNotMatch(html, /<option value="overwrite"[^>]*selected/);
  assert.match(setupJs, /mode: 'additive'/);
  assert.match(setupJs, /approveOverwrite: mode === 'overwrite'/);
  assert.match(html, /I understand overwrite mode replaces files/i);
});

test('renderer separates additive from overwrite and shows the overwrite ledger', () => {
  const result = {
    children: [{
      name: 'Loose',
      path: 'C:/imports/Loose',
      status: 'convertible-additive',
      kind: 'loose-cae-payload',
      overwrite: {
        ok: true,
        fileCount: 1,
        totalBytes: 4,
        files: [{ relative: 'Particle/Stock/particle.jsfb', bytes: 4 }],
        stockHits: ['Particle/Stock/particle.jsfb'],
        conflicts: []
      }
    }],
    imported: [],
    rejected: [],
    counts: { children: 1 }
  };
  const additive = renderer.render(result, { mode: 'additive' });
  assert.match(additive, /Bake &amp; import \(additive\)/);
  assert.doesNotMatch(additive, /Overwrite bake/);
  const overwrite = renderer.render(result, { mode: 'overwrite' });
  assert.match(overwrite, /Overwrite mode overwrites stock paths/);
  assert.match(overwrite, /Show every file that will be written/);
  assert.match(overwrite, /data-overwrite-convert=/);
});

test('harness metadata contract matches the app five-file state', () => {
  const harness = path.join(APP, '..', 'outputs', 'import-feature-20261203', 'gangrel-harness');
  if (!fs.existsSync(harness)) return;
  const run = fs.readFileSync(path.join(harness, 'run-candidate.ps1'), 'utf8');
  const lib = fs.readFileSync(path.join(harness, 'harness-lib.ps1'), 'utf8');
  const readme = fs.readFileSync(path.join(harness, 'README.md'), 'utf8');
  for (const name of ['manifest.json', 'manifest.imported.json', 'aurora-cak-index.txt', 'aurora-mod-catalog.json', 'mod-selection.json']) {
    assert.match(run, new RegExp("'" + name.replace(/\./g, '\\.') + "'"));
    assert.match(lib, new RegExp("'" + name.replace(/\./g, '\\.') + "'"));
  }
  assert.match(readme, /test-only/i);
  assert.match(readme, /five-file state contract/i);
});
