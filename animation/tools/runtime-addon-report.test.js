'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readRuntimeAddons, readIni, readIdList, REPORT_SCHEMA } = require('./runtime-addon-report');

let temp = '';

test.before(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-runtime-addons-'));
});

test.after(() => {
  fs.rmSync(temp, { recursive: true, force: true });
});

test('parses INI sections, values, and trailing comments', () => {
  const text = [
    '; leading comment',
    '# another comment',
    '[Squash]',
    'Enabled=1                ; squash matches on/off',
    'SquashablesFile=TRIBUTE_Squashables.txt',
    '',
    '[Display]',
    'TimerCorner=TopRight     ; TopLeft | TopRight',
    'Scale=0.7',
    'not a pair'
  ].join('\r\n');
  const parsed = readIni(text);
  assert.deepStrictEqual(parsed.sections.map((section) => section.name), ['Squash', 'Display']);
  assert.deepStrictEqual(parsed.sections[0].entries, [
    { key: 'Enabled', value: '1', line: 4 },
    { key: 'SquashablesFile', value: 'TRIBUTE_Squashables.txt', line: 5 }
  ]);
  assert.deepStrictEqual(parsed.sections[1].entries[0], { key: 'TimerCorner', value: 'TopRight', line: 8 });
  assert.strictEqual(parsed.sections[1].entries[1].value, '0.7');
  assert.deepStrictEqual(parsed.errors, ['line 10 is not a key=value pair']);
});

test('reads a comma separated ID list and reports duplicates and junk', () => {
  const list = readIdList('176,180, 214 ,218\n235,272,291,176\nabc,9999999');
  assert.strictEqual(list.count, 8);
  assert.strictEqual(list.min, 176);
  assert.strictEqual(list.max, 291);
  assert.deepStrictEqual(list.duplicates, [{ id: 176, count: 2 }]);
  assert.deepStrictEqual(list.invalid, ['abc', '9999999']);
  const empty = readIdList('   \n\n');
  assert.strictEqual(empty.count, 0);
  assert.strictEqual(empty.min, null);
});

test('classifies binaries and text without ever marking anything installable', () => {
  const root = path.join(temp, 'pack');
  fs.mkdirSync(path.join(root, 'Plugins'), { recursive: true });
  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(root, 'Plugins', 'Thing.dlp'), Buffer.from([1, 2, 3]));
  fs.writeFileSync(path.join(root, 'scripts', 'Thing.asi'), Buffer.from([4, 5, 6]));
  fs.writeFileSync(path.join(root, 'dinput8.dll'), Buffer.from([7, 8]));
  fs.writeFileSync(path.join(root, 'Patcher.exe'), Buffer.from([9]));
  fs.writeFileSync(path.join(root, 'Thing.ini'), '[A]\nKey=Value\n');
  fs.writeFileSync(path.join(root, 'Ids.txt'), '10,11,12,13,14,15\n');
  fs.writeFileSync(path.join(root, 'Readme.md'), 'not a config');
  const report = readRuntimeAddons(root);
  assert.strictEqual(report.schema, REPORT_SCHEMA);
  assert.strictEqual(report.valid, true);
  assert.deepStrictEqual(report.binaries.map((entry) => entry.kind).sort(), ['asi-hook', 'cakehook-plugin', 'native-library', 'standalone-executable']);
  assert.ok(report.binaries.every((entry) => entry.installable === false));
  assert.ok(report.binaries.every((entry) => /^[0-9A-F]{64}$/.test(entry.sha256)));
  assert.strictEqual(report.configs.length, 1);
  assert.strictEqual(report.configs[0].sections[0].name, 'A');
  assert.strictEqual(report.idLists.length, 1);
  assert.strictEqual(report.idLists[0].count, 6);
  assert.strictEqual(report.summary.binaryCount, 4);
  assert.strictEqual(report.summary.configCount, 1);
  assert.strictEqual(report.summary.idListCount, 1);
  assert.strictEqual(report.summary.totalIds, 6);
  assert.strictEqual(report.summary.installedByAurora, false);
  assert.ok(report.notes.some((note) => /never installed, loaded, or executed/.test(note)));
});

test('ignores prose text files that are not ID lists', () => {
  const root = path.join(temp, 'prose');
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'README.txt'), 'Install this pack by copying the folder.\nThen bake it.\n');
  const report = readRuntimeAddons(root);
  assert.strictEqual(report.idLists.length, 0);
  assert.strictEqual(report.configs.length, 0);
  assert.strictEqual(report.binaries.length, 0);
});

test('rejects a missing folder instead of guessing', () => {
  const report = readRuntimeAddons(path.join(temp, 'nope'));
  assert.strictEqual(report.valid, false);
  assert.ok(report.errors.some((error) => /existing extracted package folder/.test(error)));
});

test('reads the locally supplied runtime packs when they are present', () => {
  const base = 'D:/release-tests/tools/extracted';
  const samples = [
    ['DirectorHub-1.2-Hotfix', 3, 2, 0],
    ['DISCOVERY - Quality of Life Skip', 1, 0, 0],
    ['TRIBUTE Squash Match 26 v2.0', 1, 1, 1]
  ].filter(([name]) => fs.existsSync(path.join(base, name)));
  if (!samples.length) {
    console.log('runtime add-on samples not present; skipping local evidence check');
    return;
  }
  for (const [name, binaries, configs, idLists] of samples) {
    const report = readRuntimeAddons(path.join(base, name));
    assert.strictEqual(report.valid, true, `${name}: ${report.errors.join('; ')}`);
    assert.strictEqual(report.summary.binaryCount, binaries, `${name} binaries`);
    assert.strictEqual(report.summary.configCount, configs, `${name} configs`);
    assert.strictEqual(report.summary.idListCount, idLists, `${name} id lists`);
    assert.strictEqual(report.summary.installedByAurora, false);
    if (idLists) {
      const squash = report.idLists[0];
      assert.ok(squash.count > 100, `${name} id count`);
      assert.deepStrictEqual(squash.duplicates, []);
      assert.deepStrictEqual(squash.invalid, []);
    }
  }
});
