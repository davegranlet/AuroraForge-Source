'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const modsets = require('../src/modsets');

function tempDir(label) {
  return fs.mkdtempSync(path.join(process.env.AURORA_TEST_TEMP || os.tmpdir(), `aurora-${label}-`));
}

function writeFile(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
}

test('parseManifest accepts the loader shape and rejects what the loader rejects', () => {
  const ok = modsets.parseManifest('{"version":1,"cakOrder":["a.cak"],"packageOrder":["Custom_Music.pck"]}');
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.cakOrder, ['a.cak']);
  assert.deepEqual(ok.packageOrder, ['Custom_Music.pck']);

  assert.equal(modsets.parseManifest('{"version":2,"cakOrder":[],"packageOrder":[]}').valid, false);
  assert.equal(modsets.parseManifest('{"version":1,"cakOrder":[],"packageOrder":[],"extra":1}').error, 'unknown manifest field');
  assert.equal(modsets.parseManifest('{"version":1,"cakOrder":["a.txt"],"packageOrder":[]}').error, 'CAK entries must end in .cak');
  assert.equal(modsets.parseManifest('{"version":1,"cakOrder":[],"packageOrder":["music.pck"]}').error,
    'package entries must match Custom*.pck');
  assert.equal(modsets.parseManifest('{"version":1,"cakOrder":["a.cak","A.CAK"],"packageOrder":[]}').error,
    'duplicate manifest entry');
  assert.equal(modsets.parseManifest('{"version":1,"cakOrder":[],"cakOrder":[]}').error, 'duplicate object key');
  assert.equal(modsets.parseManifest('{"version":1,"cakOrder":[],"packageOrder":[]} trailing').error,
    'trailing content after JSON value');
  assert.equal(modsets.parseManifest('{"version":1,"cakOrder":["a\\u0063ak"],"packageOrder":[]}').error,
    'unsupported or invalid string escape');
});

test('parseSelection accepts .cak/.pck entries and rejects unknown fields', () => {
  const ok = modsets.parseSelection('{"version":1,"mods":[{"name":"a.cak","enabled":false},{"name":"Custom_Music.pck","enabled":true}]}');
  assert.equal(ok.valid, true);
  assert.equal(ok.entries.length, 2);
  assert.equal(ok.entries[0].package, false);
  assert.equal(ok.entries[1].package, true);

  assert.equal(modsets.parseSelection('{"version":1,"mods":[{"name":"a.txt","enabled":true}]}').valid, false);
  assert.equal(modsets.parseSelection('{"version":1,"mods":[{"name":"a.cak","enabled":true,"x":1}]}').valid, false);
  assert.equal(modsets.parseSelection('{"version":1,"mods":[]}').valid, true);
});

test('discovery enumerates caks, custom packages and BakeMe trees', () => {
  const root = tempDir('discover');
  try {
    writeFile(path.join(root, 'game', 'mods', 'b.cak'), 'x');
    writeFile(path.join(root, 'game', 'mods', 'A.cak'), 'x');
    writeFile(path.join(root, 'game', 'mods', 'not-a-mod.txt'), 'x');
    writeFile(path.join(root, 'game', 'sound', 'Custom_Music.pck'), 'x');
    writeFile(path.join(root, 'game', 'sound', 'other.pck'), 'x');
    fs.mkdirSync(path.join(root, 'root', 'BakeMe_Characters'), { recursive: true });
    fs.mkdirSync(path.join(root, 'root', 'BakeMe_2'), { recursive: true });
    fs.mkdirSync(path.join(root, 'root', 'Other'), { recursive: true });

    const found = modsets.discoverPackages({ gameDir: path.join(root, 'game'), rootPath: path.join(root, 'root') });
    assert.deepEqual(found.caks.map((c) => c.name), ['A.cak', 'b.cak']);
    assert.deepEqual(found.packages.map((p) => p.name), ['Custom_Music.pck']);
    assert.deepEqual(found.bakeTrees.map((t) => t.name), ['BakeMe_2', 'BakeMe_Characters']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('effectiveOrder follows the loader: manifest order, auto-enabled unlisted caks, selection wins', () => {
  const manifest = modsets.parseManifest('{"version":1,"cakOrder":["zeta.cak","alpha.cak"],"packageOrder":["Custom_A.pck"]}');
  const selection = modsets.parseSelection('{"version":1,"mods":[{"name":"alpha.cak","enabled":false}]}');
  const discovered = {
    caks: [{ name: 'zeta.cak', path: 'z' }, { name: 'alpha.cak', path: 'a' }, { name: 'beta.cak', path: 'b' }],
    packages: [{ name: 'Custom_A.pck', path: 'p' }, { name: 'Custom_B.pck', path: 'q' }],
    bakeTrees: [],
  };
  const order = modsets.effectiveOrder({ manifest, selection, discovered });
  assert.deepEqual(order.caks.map((p) => p.name), ['zeta.cak', 'beta.cak']);
  assert.deepEqual(order.packages.map((p) => p.name), ['Custom_A.pck']);
  assert.equal(order.enabledMap.get('alpha.cak'), false);
  assert.equal(order.enabledMap.get('beta.cak'), true);
  assert.equal(order.enabledMap.get('custom_b.pck'), false);
  assert.ok(order.notes.some((note) => note.includes('alpha.cak')) === false);
});

test('effectiveOrder notes manifest entries that are not on disk', () => {
  const manifest = modsets.parseManifest('{"version":1,"cakOrder":["gone.cak"],"packageOrder":[]}');
  const order = modsets.effectiveOrder({ manifest, selection: { present: false, valid: false, entries: [] }, discovered: { caks: [], packages: [], bakeTrees: [] } });
  assert.deepEqual(order.caks, []);
  assert.ok(order.notes.some((note) => note.includes('gone.cak')));
});

test('planFromState disables and enables packages without touching the filesystem', () => {
  const manifestText = '{"version":1,"cakOrder":["a.cak","b.cak"],"packageOrder":["Custom_A.pck"]}';
  const selectionText = '{"version":1,"mods":[]}';
  const manifest = modsets.parseManifest(manifestText);
  const selection = modsets.parseSelection(selectionText);
  const discovered = {
    caks: [{ name: 'a.cak', path: 'a' }, { name: 'b.cak', path: 'b' }],
    packages: [{ name: 'Custom_A.pck', path: 'p' }],
    bakeTrees: [],
  };
  const plan = modsets.planFromState({
    manifest,
    selection,
    discovered,
    set: { 'b.cak': false, 'Custom_A.pck': true },
    options: { manifestText, selectionText },
  });
  assert.deepEqual(plan.changes, [{ name: 'b.cak', kind: 'cak', from: true, to: false }]);
  assert.deepEqual(plan.manifest.cakOrder, ['a.cak']);
  assert.deepEqual(plan.manifest.packageOrder, ['Custom_A.pck']);
  assert.equal(plan.selection.entries.find((entry) => entry.name === 'b.cak').enabled, false);
  assert.equal(plan.baseline.manifestHash.length, 64);
  assert.equal(plan.baseline.selectionHash.length, 64);
});

test('planFromState leaves rows that the set does not mention alone', () => {
  const manifest = modsets.parseManifest('{"version":1,"cakOrder":["a.cak","b.cak"],"packageOrder":[]}');
  const selection = modsets.parseSelection('{"version":1,"mods":[{"name":"a.cak","enabled":false}]}');
  const discovered = { caks: [{ name: 'a.cak', path: 'a' }, { name: 'b.cak', path: 'b' }], packages: [], bakeTrees: [] };
  const plan = modsets.planFromState({
    manifest,
    selection,
    discovered,
    set: { 'b.cak': true },
    options: { manifestText: '', selectionText: '' },
  });
  assert.equal(plan.changes.length, 0);
  assert.equal(plan.selection.entries.find((entry) => entry.name === 'a.cak').enabled, false);
  assert.equal(plan.selection.entries.find((entry) => entry.name === 'b.cak').enabled, true);
});

test('planFromState reports unknown set entries instead of applying them', () => {
  const manifest = modsets.parseManifest('{"version":1,"cakOrder":[],"packageOrder":[]}');
  const plan = modsets.planFromState({
    manifest,
    selection: { present: false, valid: false, entries: [] },
    discovered: { caks: [], packages: [], bakeTrees: [] },
    set: { 'ghost.cak': true },
    options: { manifestText: '', selectionText: '' },
  });
  assert.equal(plan.changes.length, 0);
  assert.ok(plan.unknownSetEntries.some((note) => note.includes('ghost.cak')));
});

test('detectClashes reports a path claimed by two enabled packages with the later one winning', () => {
  const packages = [
    { name: 'a.cak', kind: 'cak', enabled: true },
    { name: 'b.cak', kind: 'cak', enabled: true },
    { name: 'c.cak', kind: 'cak', enabled: false },
  ];
  const resolver = (pkg) => {
    if (pkg.name === 'a.cak') return ['Roster/CharProfileTable.jsfb', 'shared.jsfb'];
    if (pkg.name === 'b.cak') return ['roster/charprofiletable.jsfb'];
    return ['roster/charprofiletable.jsfb'];
  };
  const clashes = modsets.detectClashes(packages, { resolver, order: ['a.cak', 'b.cak'] });
  assert.equal(clashes.length, 1);
  assert.equal(clashes[0].path, 'roster/charprofiletable.jsfb');
  assert.deepEqual(clashes[0].packages, ['a.cak', 'b.cak']);
  assert.equal(clashes[0].winner, 'b.cak');
});

test('detectClashes works over real folder trees', () => {
  const root = tempDir('clash');
  try {
    writeFile(path.join(root, 'A', 'Roster', 'CharProfileTable.jsfb'), 'a');
    writeFile(path.join(root, 'A', 'only-a.jsfb'), 'a');
    writeFile(path.join(root, 'B', 'roster', 'charprofiletable.jsfb'), 'b');
    const packages = [
      { name: 'A', kind: 'folder', path: path.join(root, 'A'), enabled: true },
      { name: 'B', kind: 'folder', path: path.join(root, 'B'), enabled: true },
    ];
    const clashes = modsets.detectClashes(packages, { order: ['A', 'B'] });
    assert.equal(clashes.length, 1);
    assert.equal(clashes[0].path, 'roster/charprofiletable.jsfb');
    assert.equal(clashes[0].winner, 'B');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('bakeTreePackages matches enabled cak basenames exactly', () => {
  const trees = [{ name: 'BakeMe_a.cak', path: 'x' }, { name: 'BakeMe_other', path: 'y' }];
  const packages = modsets.bakeTreePackages({ bakeTrees: trees, enabledCaks: ['a.cak'] });
  assert.deepEqual(packages.map((pkg) => pkg.name), ['BakeMe_a.cak']);
});

test('serializeManifest and serializeSelection are loader-readable', () => {
  const manifestText = modsets.serializeManifest({ version: 1, cakOrder: ['a.cak'], packageOrder: ['Custom_A.pck'] });
  const parsedManifest = modsets.parseManifest(manifestText);
  assert.equal(parsedManifest.valid, true);
  const selectionText = modsets.serializeSelection({ entries: [{ name: 'a.cak', enabled: false }] });
  const parsedSelection = modsets.parseSelection(selectionText);
  assert.equal(parsedSelection.valid, true);
  assert.equal(parsedSelection.entries[0].enabled, false);
});

test('default CAK resolver is exercised only when an archive fixture is supplied', { skip: !process.env.AURORA_MODTOOLBOX_TEST_CAK }, () => {
  const cak = process.env.AURORA_MODTOOLBOX_TEST_CAK;
  const keys = modsets.createCakPathResolver()({ name: path.basename(cak), kind: 'cak', path: cak });
  assert.ok(Array.isArray(keys));
  assert.ok(keys.every((key) => key === key.toLowerCase()));
});
