'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const {
  createAdditiveEntranceConverter,
  deriveAdditiveName,
  prepareSharedSdbBuffer,
  TOOLING_STATUS
} = require('./additive-entrance-converter');
const { readSdbRecordsAuto } = require('../../app/tools/entry-studio/tools/sdb-read.js');
const L = require('../../app/tools/entry-studio/tools/jsfb-append-lib.js');

const APP = path.join(__dirname, '..', '..');
const SKELETON = path.join(APP, 'app', 'skeletons', '14000-base', 'BakeMe');
const SDB = path.join(SKELETON, 'Sdb', 'ENG.sdb');
const ENTRANCE = path.join(SKELETON, 'Entrances', 'EntranceListData.jsfb');
const CSA = path.join(SKELETON, 'Cutscene', 'CsaDatabase.jsfb');
const CDEF = path.join(SKELETON, 'Cutscene', 'CdefDatabase.jsfb');
const NOREG = path.join(SKELETON, 'Cutscene', 'CutsceneNoRegistry.jsfb');

function temp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-additive-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('AF- names are derived from the mod, not from stock SDB strings', () => {
  const cases = {
    'AJ Lee [2K15]': 'AJ LEE',
    "Batista [SvR'10]": 'BATISTA',
    "CM Punk [WWE'13]": 'CM PUNK',
    'Dashing Cody': 'DASHING CODY',
    "Jeff Hardy [SvR'10]": 'JEFF HARDY',
    'Kelly Kelly [SvR\'11]': 'KELLY KELLY',
    'Kurt Angle [TNA]': 'KURT ANGLE',
    'Layla [Singles]': 'LAYLA',
    'Ryback [2K15]': 'RYBACK',
    "Brian Kendrick, THE [SvR'10]": 'BRIAN KENDRICK THE',
    'Restored Entrance Motions Mod 2K26': 'RESTORED ENTRANCE MOTIONS'
  };
  for (const [folder, expected] of Object.entries(cases)) {
    assert.equal(deriveAdditiveName(path.join('C:\\mods-2k26\\imports', folder)).name, expected, folder);
  }
});

test('shared SDB append preserves every existing record/id and dedupes AF- strings', (t) => {
  const source = fs.readFileSync(SDB);
  const before = readSdbRecordsAuto(source).records;
  const first = prepareSharedSdbBuffer(source, ['AJ LEE', 'BATISTA']);
  const after = readSdbRecordsAuto(first.buffer).records;
  assert.equal(after.length, before.length + 2);
  const byId = new Map(after.map((record) => [record.id >>> 0, record.text]));
  for (const record of before) assert.equal(byId.get(record.id >>> 0), record.text, 'stock SDB record changed: ' + record.id);
  assert.equal(byId.get(789993802), 'AJ LEE', 'stock AJ LEE string remains unchanged');
  const af = first.nameIds['AF- AJ LEE'];
  assert.equal(byId.get(af), 'AF- AJ LEE');
  const second = prepareSharedSdbBuffer(first.buffer, ['AJ LEE', 'BATISTA']);
  assert.deepEqual(second.nameIds, first.nameIds, 'existing AF- strings are reused, not duplicated');
  assert.equal(second.stats.appended, 0);
});

test('the new EntranceListData row points at the AF- string and stock row 645 is untouched', (t) => {
  const root = temp(t);
  const output = path.join(root, 'EntranceListData.jsfb');
  const nameId = 4294957742;
  const result = spawnSync(process.execPath, [path.join(__dirname, 'additive-entrance-row.js'), ENTRANCE, output, '1', '14006', '645', String(nameId)], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const b = fs.readFileSync(output);
  const { root: r } = L.readHeader(b, 'Entr');
  const vector = L.readVector(b, L.followChain(b, r, [1, 0]));
  let stock = null;
  let additive = null;
  for (const at of vector.tables) {
    const table = L.tableAt(b, at);
    const idField = L.fieldByIndex(table, 0);
    const nameField = L.fieldByIndex(table, 2);
    const id = b.readUInt16LE(idField.at);
    if (id === 645) stock = b.readUInt32LE(nameField.at);
    if (id === 14006) additive = b.readUInt32LE(nameField.at);
  }
  assert.equal(stock, 3876023962, 'the stock 645 name id is unchanged');
  assert.equal(additive, nameId, 'the additive row points at the AF- string');
});

test('missing helper and missing game DLL are tooling status, not mod must-ask', (t) => {
  const root = temp(t);
  const helper = path.join(APP, 'app', 'tools', 'cak-helper', 'AuroraCakHelper.exe');
  const fakeDll = path.join(root, 'oo2core_9_win64.dll');
  fs.writeFileSync(fakeDll, 'not really a dll');
  const noHelper = createAdditiveEntranceConverter({
    stock: { entranceListData: ENTRANCE, csaDatabase: CSA, cdefDatabase: CDEF, cutsceneNoRegistry: NOREG },
    workRoot: root, helperPath: path.join(root, 'missing-helper.exe'), oodlePath: fakeDll
  });
  const helperPlan = noHelper.planMod('C:\\mods-2k26\\imports\\AJ Lee [2K15]');
  assert.equal(helperPlan.status, TOOLING_STATUS);
  assert.match(helperPlan.reason, /AuroraCakHelper\.exe/);

  const noDll = createAdditiveEntranceConverter({
    stock: { entranceListData: ENTRANCE, csaDatabase: CSA, cdefDatabase: CDEF, cutsceneNoRegistry: NOREG },
    workRoot: root, helperPath: helper, oodlePath: path.join(root, 'missing-oodle.dll')
  });
  const dllPlan = noDll.planMod('C:\\mods-2k26\\imports\\AJ Lee [2K15]');
  assert.equal(dllPlan.status, TOOLING_STATUS);
  assert.match(dllPlan.reason, /oo2core_9_win64\.dll/);
  assert.notEqual(dllPlan.status, 'must-ask');
  assert.notEqual(dllPlan.status, 'quarantined');
  assert.notEqual(dllPlan.status, 'accepted');

  const unknown = noDll.planMod('C:\\mods-2k26\\imports\\Not A Real Mod With No Files');
  assert.notEqual(unknown.status, TOOLING_STATUS, 'an invalid mod is not excused as tooling');
});

test('explicit metadata wins over the folder name and conflicting metadata is must-ask', (t) => {
  const root = temp(t);
  const metadata = path.join(root, 'AJ Lee [2K15]');
  fs.mkdirSync(metadata, { recursive: true });
  fs.writeFileSync(path.join(metadata, 'Config.ini'), 'Name=Custom Entrance Name\nCakeviewPath=C:\\CakeView.exe\n');
  assert.equal(deriveAdditiveName(metadata).name, 'CUSTOM ENTRANCE NAME');
  fs.writeFileSync(path.join(metadata, 'manifest.json'), JSON.stringify({ name: 'Different Name' }));
  assert.equal(deriveAdditiveName(metadata).name, null);
  assert.match(deriveAdditiveName(metadata).reason, /Conflicting metadata/);
});

function writeFixture(root, rel, content) {
  const file = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

function phases(root, id) {
  for (const phase of ['10', '11', '12', '13', '14']) {
    const pair = `${phase}${String(id).padStart(5, '0')}`;
    writeFixture(root, `Animation/CaeAdvanced/${pair}.adefs`, `${phase}-adefs`);
    writeFixture(root, `Animation/CaeAdvanced/${pair}.clips`, `${phase}-clips`);
    writeFixture(root, `Cutscene/CaeAdvanced/${pair}.jsfb`, `${phase}-jsfb`);
  }
}

function configuredConverter(root) {
  const dll = path.join(root, 'oo2core_9_win64.dll');
  const tdb = path.join(root, '_textures.tdb');
  fs.writeFileSync(dll, 'fake-dll');
  fs.writeFileSync(tdb, Buffer.alloc(16));
  return createAdditiveEntranceConverter({
    stock: {
      entranceListData: ENTRANCE,
      csaDatabase: path.join(SKELETON, 'Cutscene', 'CsaDatabase.jsfb'),
      cdefDatabase: path.join(SKELETON, 'Cutscene', 'CdefDatabase.jsfb'),
      cutsceneNoRegistry: path.join(SKELETON, 'Cutscene', 'CutsceneNoRegistry.jsfb')
    },
    userSdb: SDB,
    workRoot: path.join(root, 'work'),
    oodlePath: dll,
    helperPath: path.join(APP, 'app', 'tools', 'cak-helper', 'AuroraCakHelper.exe'),
    texturesTdb: tdb
  });
}

function altPair(root, id, options = {}) {
  const pairId = 120 * 10000 + id;
  if (options.adefs !== false) writeFixture(root, `Animation/CaeAdvanced/ALT Ramp Cam/${pairId}.adefs`, 'alt-adefs');
  if (options.clips !== false) writeFixture(root, `Animation/CaeAdvanced/ALT Ramp Cam/${pairId}.clips`, 'alt-clips');
}

const REAL_OKADA_SOURCE = path.join('C:\\SteamLibrary\\steamapps\\common\\WWE 2K26', 'imports', 'Kazuchika Okada 2K20 Entrance Port');
const REAL_OODLE = path.join('C:\\SteamLibrary\\steamapps\\common\\WWE 2K26', 'oo2core_9_win64.dll');
const ASSEMBLIES = path.join(__dirname, 'fixtures', 'stock', 'assemblies');

function envExisting(name) {
  const value = process.env[name];
  return value && fs.existsSync(value) ? value : null;
}

function realOkadaSource() {
  const fromEnv = envExisting('AURORA_OKADA_SOURCE');
  if (fromEnv) return fromEnv;
  const required = ['Animation/CaeAdvanced/1000100.adefs', 'Animation/CaeAdvanced/1200100.adefs', 'Animation/CaeAdvanced/1400100.clips', 'Cutscene/CaeAdvanced/1400100.jsfb'];
  return required.every((relative) => fs.existsSync(path.join(REAL_OKADA_SOURCE, ...relative.split('/')))) ? REAL_OKADA_SOURCE : null;
}

function realOodle() {
  return envExisting('AURORA_OODLE_DLL') || (fs.existsSync(REAL_OODLE) ? REAL_OODLE : null);
}

function realConverter(root, oodlePath) {
  const tdb = path.join(root, '_textures.tdb');
  fs.writeFileSync(tdb, Buffer.alloc(16));
  return createAdditiveEntranceConverter({
    stock: {
      entranceListData: ENTRANCE,
      csaDatabase: CSA,
      cdefDatabase: CDEF,
      cutsceneNoRegistry: NOREG,
      sdb: SDB,
      assembliesDir: ASSEMBLIES
    },
    userSdb: SDB,
    workRoot: path.join(root, 'work'),
    oodlePath,
    helperPath: path.join(APP, 'app', 'tools', 'cak-helper', 'AuroraCakHelper.exe'),
    texturesTdb: tdb
  });
}

test('a lone ALT Ramp Cam .adefs is must-ask and convert refuses before stock, staging or CAK', (t) => {
  const root = temp(t);
  const source = path.join(root, 'Lone ALT Adefs');
  phases(source, 100);
  altPair(source, 100, { clips: false });
  const converter = configuredConverter(root);
  const plan = converter.classifyMod(source);
  assert.equal(plan.status, 'must-ask');
  assert.match(plan.reason, /Incomplete ALT Ramp Cam pair/);
  assert.match(plan.reason, /1200100\.adefs is present but .*1200100\.clips is missing/);
  assert.deepEqual(plan.extras, ['Animation/CaeAdvanced/ALT Ramp Cam/1200100.adefs']);
  assert.throws(() => converter.convert(source, { newId: 14099, nameString: 1, sharedSdbPath: SDB }), /incomplete ALT Ramp Cam pair|ALT Ramp Cam/);
  const baked = fs.readdirSync(root, { recursive: true }).filter((file) => /\.cak$/i.test(file));
  assert.deepEqual(baked, []);
  assert.equal(fs.existsSync(path.join(root, 'work')), false, 'convert must refuse before creating the work/staging tree');
});

test('a lone ALT Ramp Cam .clips is must-ask and convert refuses before stock, staging or CAK', (t) => {
  const root = temp(t);
  const source = path.join(root, 'Lone ALT Clips');
  phases(source, 100);
  altPair(source, 100, { adefs: false });
  const converter = configuredConverter(root);
  const plan = converter.classifyMod(source);
  assert.equal(plan.status, 'must-ask');
  assert.match(plan.reason, /Incomplete ALT Ramp Cam pair/);
  assert.match(plan.reason, /1200100\.clips is present but .*1200100\.adefs is missing/);
  assert.deepEqual(plan.extras, ['Animation/CaeAdvanced/ALT Ramp Cam/1200100.clips']);
  assert.throws(() => converter.convert(source, { newId: 14099, nameString: 1, sharedSdbPath: SDB }), /incomplete ALT Ramp Cam pair|ALT Ramp Cam/);
  const baked = fs.readdirSync(root, { recursive: true }).filter((file) => /\.cak$/i.test(file));
  assert.deepEqual(baked, []);
  assert.equal(fs.existsSync(path.join(root, 'work')), false, 'convert must refuse before creating the work/staging tree');
});

test('an ALT pair cannot replace a missing real phase 120; classify is must-ask and convert refuses before staging', (t) => {
  const root = temp(t);
  const source = path.join(root, 'ALT Masks Missing 120');
  phases(source, 100);
  for (const relative of [
    'Animation/CaeAdvanced/1200100.adefs',
    'Animation/CaeAdvanced/1200100.clips',
    'Cutscene/CaeAdvanced/1200100.jsfb'
  ]) fs.unlinkSync(path.join(source, ...relative.split('/')));
  altPair(source, 100);
  const converter = configuredConverter(root);
  const plan = converter.classifyMod(source);
  assert.equal(plan.status, 'must-ask');
  assert.match(plan.reason, /Missing phase file/);
  assert.match(plan.reason, /120\(adefs\/clips\/jsfb\)/);
  const phase120 = plan.phases.find((entry) => entry.phase === 120);
  assert.deepEqual(phase120, { phase: 120, adefs: false, clips: false, jsfb: false }, 'ALT files must not satisfy main phase 120');
  assert.deepEqual(plan.extras, []);
  assert.throws(() => converter.convert(source, { newId: 14099, nameString: 1, sharedSdbPath: SDB }), /ALT Ramp Cam pair is present but the real phase 120|ALT Ramp Cam/);
  assert.equal(fs.existsSync(path.join(root, 'work')), false, 'convert must refuse before creating any partial staging tree');
  const baked = fs.readdirSync(root, { recursive: true }).filter((file) => /\.cak$/i.test(file));
  assert.deepEqual(baked, []);
});

test('real Okada five-phase CAE plus a complete ALT pair converts with 24 entries including the ALT pair', (t) => {
  const source = realOkadaSource();
  const oodle = realOodle();
  if (!source || !oodle) {
    t.skip('real Okada source or oo2core_9_win64.dll is not available');
    return;
  }
  const root = temp(t);
  const mod = path.join(root, 'Kazuchika Okada 2K20 Entrance Port');
  fs.cpSync(source, mod, { recursive: true });
  const altDir = path.join(mod, 'Animation', 'CaeAdvanced', 'ALT Ramp Cam');
  fs.mkdirSync(altDir, { recursive: true });
  fs.copyFileSync(path.join(mod, 'Animation', 'CaeAdvanced', '1200100.adefs'), path.join(altDir, '1200100.adefs'));
  fs.copyFileSync(path.join(mod, 'Animation', 'CaeAdvanced', '1200100.clips'), path.join(altDir, '1200100.clips'));
  const converter = realConverter(root, oodle);
  const prepared = converter.prepareSharedSdb(['OKADA ALT TEST'], path.join(root, 'ENG.sdb'));
  const plan = converter.classifyMod(mod);
  assert.equal(plan.status, 'yes');
  assert.deepEqual(plan.extras, []);
  const result = converter.convert(mod, { newId: 14095, nameString: prepared.nameIds['AF- OKADA ALT TEST'], sharedSdbPath: prepared.outPath });
  assert.equal(result.fileCount, 24);
  assert.ok(result.altRampCam);
  assert.equal(result.altRampCam.pairId, 1214095);
  assert.ok(result.altRampCam.records > 0);
  const names = result.entries.map((entry) => entry.name);
  assert.equal(names.filter((name) => name.includes('ALT Ramp Cam')).length, 2);
  assert.ok(names.includes('Animation/CaeAdvanced/ALT Ramp Cam/1214095.adefs'));
  assert.ok(names.includes('Animation/CaeAdvanced/ALT Ramp Cam/1214095.clips'));
});

test('real Okada five-phase CAE without ALT converts with 22 entries and no ALT payload', (t) => {
  const source = realOkadaSource();
  const oodle = realOodle();
  if (!source || !oodle) {
    t.skip('real Okada source or oo2core_9_win64.dll is not available');
    return;
  }
  const root = temp(t);
  const mod = path.join(root, 'Kazuchika Okada 2K20 Entrance Port');
  fs.cpSync(source, mod, { recursive: true });
  const converter = realConverter(root, oodle);
  const prepared = converter.prepareSharedSdb(['OKADA CONTROL TEST'], path.join(root, 'ENG.sdb'));
  const plan = converter.classifyMod(mod);
  assert.equal(plan.status, 'yes');
  assert.deepEqual(plan.extras, []);
  const result = converter.convert(mod, { newId: 14095, nameString: prepared.nameIds['AF- OKADA CONTROL TEST'], sharedSdbPath: prepared.outPath });
  assert.equal(result.fileCount, 22);
  assert.equal(result.altRampCam, undefined);
  assert.equal(result.entries.filter((entry) => entry.name.includes('ALT Ramp Cam')).length, 0);
});

test('a mixed CAE plus Particle/Props payload is refused by convert and writes no CAK', (t) => {
  const root = temp(t);
  const source = path.join(root, 'Mixed CAE');
  phases(source, 100);
  writeFixture(source, 'Particle/Superstar/0330.jsfb', 'particle');
  writeFixture(source, 'Props/9294_Mug_A/9294_Mug_A.mcd', 'prop');
  const converter = configuredConverter(root);
  const plan = converter.classifyMod(source);
  assert.notEqual(plan.status, 'yes');
  assert.match(plan.reason, /non-phase payload/);
  assert.ok(plan.extras.includes('Particle/Superstar/0330.jsfb'));
  assert.throws(() => converter.convert(source, { newId: 14099, nameString: 1, sharedSdbPath: SDB }), /non-phase payload|non-phase or misplaced|Refusing/);
  const baked = fs.readdirSync(root, { recursive: true }).filter((file) => /\.cak$/i.test(file));
  assert.deepEqual(baked, []);
  assert.equal(fs.existsSync(path.join(root, 'work')), false, 'convert must refuse before creating the work/staging tree');
});

test('a phase-shaped Particle/Superstar jsfb is a named extra and convert refuses it before staging', (t) => {
  const root = temp(t);
  const source = path.join(root, 'Particle Phase Extra');
  phases(source, 100);
  writeFixture(source, 'Particle/Superstar/1000100.jsfb', 'particle');
  const converter = configuredConverter(root);
  const plan = converter.classifyMod(source);
  assert.equal(plan.status, 'must-ask');
  assert.match(plan.reason, /non-phase payload/);
  assert.deepEqual(plan.extras, ['Particle/Superstar/1000100.jsfb']);
  assert.throws(() => converter.convert(source, { newId: 14099, nameString: 1, sharedSdbPath: SDB }), /non-phase or misplaced|Particle\/Superstar\/1000100\.jsfb|Refusing/);
  const baked = fs.readdirSync(root, { recursive: true }).filter((file) => /\.cak$/i.test(file));
  assert.deepEqual(baked, []);
  assert.equal(fs.existsSync(path.join(root, 'work')), false, 'no staging/work directory is created for a refused extra');
});

test('an ALT Ramp Cam jsfb extra is refused by convert while legitimate ALT adefs/clips stay yes', (t) => {
  const root = temp(t);
  const legitimate = path.join(root, 'ALT Legit');
  phases(legitimate, 100);
  writeFixture(legitimate, 'Animation/CaeAdvanced/ALT Ramp Cam/1200100.adefs', 'alt-adefs');
  writeFixture(legitimate, 'Animation/CaeAdvanced/ALT Ramp Cam/1200100.clips', 'alt-clips');
  const converter = configuredConverter(root);
  const legitPlan = converter.classifyMod(legitimate);
  assert.equal(legitPlan.status, 'yes');
  assert.deepEqual(legitPlan.extras, []);

  const smuggled = path.join(root, 'ALT Jsfb Extra');
  phases(smuggled, 100);
  writeFixture(smuggled, 'Animation/CaeAdvanced/ALT Ramp Cam/1200100.jsfb', 'alt-jsfb');
  const plan = converter.classifyMod(smuggled);
  assert.equal(plan.status, 'must-ask');
  assert.match(plan.reason, /non-phase payload/);
  assert.deepEqual(plan.extras, ['Animation/CaeAdvanced/ALT Ramp Cam/1200100.jsfb']);
  assert.throws(() => converter.convert(smuggled, { newId: 14099, nameString: 1, sharedSdbPath: SDB }), /non-phase or misplaced|ALT Ramp Cam|Refusing/);
  const baked = fs.readdirSync(root, { recursive: true }).filter((file) => /\.cak$/i.test(file));
  assert.deepEqual(baked, []);
  assert.equal(fs.existsSync(path.join(root, 'work')), false);
});

test('a BakeMe/-wrapped complete CAE is must-ask and convert refuses it', (t) => {
  const root = temp(t);
  const source = path.join(root, 'Wrapped CAE');
  for (const phase of ['10', '11', '12', '13', '14']) {
    const pair = `${phase}00100`;
    writeFixture(source, `BakeMe/Animation/CaeAdvanced/${pair}.adefs`, `${phase}-adefs`);
    writeFixture(source, `BakeMe/Animation/CaeAdvanced/${pair}.clips`, `${phase}-clips`);
    writeFixture(source, `BakeMe/Cutscene/CaeAdvanced/${pair}.jsfb`, `${phase}-jsfb`);
  }
  const converter = configuredConverter(root);
  const plan = converter.classifyMod(source);
  assert.equal(plan.status, 'must-ask');
  assert.match(plan.reason, /BakeMe\//);
  assert.throws(() => converter.convert(source, { newId: 14099, nameString: 1, sharedSdbPath: SDB }), /BakeMe\/|Refusing/);
  const baked = fs.readdirSync(root, { recursive: true }).filter((file) => /\.cak$/i.test(file));
  assert.deepEqual(baked, []);
  assert.equal(fs.existsSync(path.join(root, 'work')), false);
});

test('a Tag stock entrance is must-ask and convert refuses it before any CAK is written', (t) => {
  const root = temp(t);
  const source = path.join(root, 'Hardy_Boyz_2K14_Entrance_Fix');
  phases(source, 1317);
  const converter = configuredConverter(root);
  const plan = converter.planMod(source);
  assert.equal(plan.status, 'must-ask');
  assert.match(plan.reason, /Csa variant=Tag/);
  assert.throws(() => converter.convert(source, { newId: 14099, nameString: 1, sharedSdbPath: SDB }), /Csa variant=Tag|Refusing/);
  const baked = fs.readdirSync(root, { recursive: true }).filter((file) => /\.cak$/i.test(file));
  assert.deepEqual(baked, []);
});

test('a clips-only five-phase set is must-ask under the converter', (t) => {
  const root = temp(t);
  const source = path.join(root, 'Clips Only');
  phases(source, 100);
  for (const phase of ['10', '11', '12', '13', '14']) {
    fs.unlinkSync(path.join(source, 'Animation', 'CaeAdvanced', `${phase}00100.adefs`));
    fs.unlinkSync(path.join(source, 'Cutscene', 'CaeAdvanced', `${phase}00100.jsfb`));
  }
  const plan = createAdditiveEntranceConverter({}).classifyMod(source);
  assert.notEqual(plan.status, 'yes');
  assert.match(plan.reason, /Missing phase file/);
});

