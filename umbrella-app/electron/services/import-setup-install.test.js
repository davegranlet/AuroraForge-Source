'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createImportSetupService } = require('./import-setup-service');
const { createCakImportService } = require('./cak-import-service');
const { createImportGateService } = require('./import-gate-service');
const { buildCak } = require('../archive-repackager');
const { openArchive } = require('../cak-reader');
const { classifyMod } = require('./additive-entrance-converter');
const renderer = require('../../app/assets/js/setup-import-render.js');

function temp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-setup-install-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
function write(root, rel, content) {
  const file = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}
function phaseFiles(root, id) {
  for (const phase of ['10', '11', '12', '13', '14']) {
    const pair = `${phase}${String(id).padStart(5, '0')}`;
    write(root, `Animation/CaeAdvanced/${pair}.adefs`, `${phase}-adefs`);
    write(root, `Animation/CaeAdvanced/${pair}.clips`, `${phase}-clips`);
    write(root, `Cutscene/CaeAdvanced/${pair}.jsfb`, `${phase}-jsfb`);
  }
}
function fixture(t) {
  const root = temp(t);
  const game = path.join(root, 'game');
  const mods = path.join(game, 'mods');
  const imports = path.join(game, 'imports');
  fs.mkdirSync(mods, { recursive: true });
  fs.mkdirSync(imports, { recursive: true });
  fs.writeFileSync(path.join(mods, 'manifest.json'), JSON.stringify({ version: 1, cakOrder: [], packageOrder: [] }));
  fs.writeFileSync(path.join(mods, 'manifest.imported.json'), JSON.stringify({ version: 1, cakOrder: [], packageOrder: [] }));
  fs.writeFileSync(path.join(mods, 'aurora-cak-index.txt'), '');
  fs.writeFileSync(path.join(mods, 'aurora-mod-catalog.json'), '{"version":1,"caks":[]}\n');
  const cakImport = createCakImportService({
    getGameRoot: () => game,
    getModsRoot: () => mods,
    isGameRunning: () => false,
    openArchive,
    readDictionary: () => ({}),
    scanCakCollisions: () => {
      const filesByArchive = {};
      for (const name of fs.readdirSync(mods).filter((entry) => /\.cak$/i.test(entry))) filesByArchive[name] = ['test/file.jsfb'];
      return { found: true, report: { collisions: [], sdbCollisions: [], hideProviders: [], musicProviders: [], filesByArchive } };
    },
    getBackupsRoot: () => path.join(root, 'backups'),
    getRollbackRoot: () => path.join(root, 'rollback'),
    getJournal: () => null,
    log: () => {}
  });
  const converter = {
    classifyMod,
    stockCsaVariant: () => ({ variant: 'Single', group: 'Default' }),
    planMod: (sourcePath) => ({ status: 'yes', folder: path.basename(sourcePath), derivedName: 'TRIBUTE LOOSE', afName: 'AF- TRIBUTE LOOSE', missingPhases: [], reason: 'Complete five-phase animation-only CAE payload.' }),
    allocateId: () => 14006,
    prepareSharedSdb: () => ({ outPath: path.join(root, 'shared.sdb'), nameIds: { 'AF- TRIBUTE LOOSE': 4294957742 } }),
    convert: (sourcePath, request) => {
      const bake = path.join(root, 'bake-' + request.newId);
      write(bake, 'Animation/CaeAdvanced/1014006.adefs', 'baked');
      const output = path.join(root, 'Tribute_Loose_' + request.newId + '.cak');
      buildCak(bake, output, { storeRaw: true });
      return { output, archiveName: path.basename(output), archiveKey: openArchive(output, {}).key, bytes: fs.statSync(output).size, sha256: 'TEST' };
    }
  };
  const gate = createImportGateService({ getGameRoot: () => game, getAppDataRoot: () => path.join(root, 'appdata'), log: () => {} });
  const setup = createImportSetupService({ getGameRoot: () => game, cakImport, additiveConverter: converter, gate, workRoot: path.join(root, 'work'), log: () => {} });
  return { root, game, mods, imports, cakImport, gate, setup };
}

test('Import installs a CAK child into mods with manifest/index/catalog entries', (t) => {
  const { root, mods, imports, cakImport, setup } = fixture(t);
  const bake = path.join(root, 'cak-bake');
  write(bake, 'Audio/Test.jsfb', 'payload');
  buildCak(bake, path.join(imports, 'Old_Mod.cak'), { storeRaw: true });
  const scan = setup.scanChildren({ folder: imports });
  assert.equal(scan.children.find((child) => child.name === 'Old_Mod.cak').status, 'accepted');
  const committed = cakImport.commit({ scanId: scan.scanId, cakOrder: ['Old_Mod.cak'], approve: true });
  assert.equal(committed.ok, true);
  assert.equal(fs.existsSync(path.join(mods, 'Old_Mod.cak')), true);
  const manifest = JSON.parse(fs.readFileSync(path.join(mods, 'manifest.imported.json'), 'utf8'));
  assert.deepEqual(manifest.cakOrder, ['Old_Mod.cak']);
  assert.match(fs.readFileSync(path.join(mods, 'aurora-cak-index.txt'), 'utf8'), /^cak Old_Mod\.cak$/m);
  const catalog = JSON.parse(fs.readFileSync(path.join(mods, 'aurora-mod-catalog.json'), 'utf8'));
  assert.equal(catalog.caks.find((entry) => entry.cak === 'Old_Mod.cak').enabled, true);
});

test('Import bakes a loose CAE child and commits the CAK into mods', (t) => {
  const { mods, imports, setup } = fixture(t);
  phaseFiles(path.join(imports, 'Tribute Loose'), 14006);
  const scan = setup.scanChildren({ folder: imports });
  const loose = scan.children.find((child) => child.name === 'Tribute Loose');
  assert.equal(loose.status, 'convertible-additive');
  const result = setup.convertAdditive({ sourcePath: loose.path, folder: imports });
  assert.equal(result.ok, true);
  assert.equal(fs.existsSync(path.join(mods, result.installed)), true);
  const manifest = JSON.parse(fs.readFileSync(path.join(mods, 'manifest.imported.json'), 'utf8'));
  assert.ok(manifest.cakOrder.includes(result.installed));
  assert.match(fs.readFileSync(path.join(mods, 'aurora-cak-index.txt'), 'utf8'), new RegExp('^cak ' + result.installed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'm'));
});

test('unsupported model/prop and archives stay explicit next actions, never imported', (t) => {
  const { mods, imports, setup } = fixture(t);
  write(imports, 'model/characters/cas/foo/foo.jsfb', 'model');
  write(imports, 'Prop/Props/chair/chair.jsfb', 'prop');
  write(imports, 'pack.zip', 'zip');
  const scan = setup.scanChildren({ folder: imports });
  const model = scan.children.find((child) => child.name === 'model');
  const prop = scan.children.find((child) => child.name === 'Prop');
  const archive = scan.children.find((child) => child.name === 'pack.zip');
  assert.equal(model.status, 'unsupported-adapter');
  assert.equal(prop.status, 'unsupported-adapter');
  assert.equal(archive.status, 'extract-archive');
  const html = renderer.render(scan);
  assert.match(html, /Next action \(not imported\)/);
  assert.match(html, /extract this archive/i);
  assert.doesNotMatch(html, /data-additive-convert="[^"]*model/);
  assert.deepEqual(fs.readdirSync(mods).filter((name) => /\.cak$/i.test(name)), []);
});

test('setup conversion refuses a must-ask extras payload and commits no CAK', (t) => {
  const { game, mods, imports } = fixture(t);
  const mixed = path.join(imports, 'Mixed CAE');
  phaseFiles(mixed, 100);
  write(mixed, 'Particle/Superstar/0330.jsfb', 'particle');
  write(mixed, 'Props/9294_Mug_A/9294_Mug_A.mcd', 'prop');
  const cakImport = {
    scan: () => ({ scanId: 'scan-extras', folder: imports, mode: 'add', counts: { imported: 0, rejected: 0 }, imported: [], rejected: [], warnings: [] }),
    commit: () => { throw new Error('must not commit an extras payload'); }
  };
  const converter = {
    classifyMod,
    stockCsaVariant: () => ({ variant: 'Single', group: 'Default' }),
    planMod: (sourcePath) => classifyMod(sourcePath),
    allocateId: () => 14099,
    prepareSharedSdb: () => { throw new Error('must not prepare SDB for a must-ask payload'); },
    convert: () => { throw new Error('must not convert an extras payload'); }
  };
  const service = createImportSetupService({ getGameRoot: () => game, cakImport, additiveConverter: converter, workRoot: path.join(game, 'work'), log: () => {} });
  const scan = service.scanChildren({ folder: imports });
  const child = scan.children.find((entry) => entry.name === 'Mixed CAE');
  assert.equal(child.status, 'must-ask');
  assert.match(child.reason, /non-phase payload/);
  assert.throws(() => service.convertAdditive({ sourcePath: child.path, folder: imports }), /needs a decision|non-phase payload|Refusing/);
  assert.deepEqual(fs.readdirSync(mods).filter((name) => /\.cak$/i.test(name)), []);
});

