'use strict';
// Offline tests for the hotfix delta report.
//   node --test addons/remastered-hotfixes/tests/*.test.js
// Real-pack test gated on AURORA_ADDONS_INPUT, AURORA_2K26_EXTRACT (\Root),
// AURORA_OODLE_DLL; no machine path is baked in.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { run, classify } = require('../src/hotfix_report');
const { applyPatches } = require('../../../animation/tools/jsfb-field-editor');
const { summarize } = require('../../../animation/tools/diff-jsfb-tables');

const REPO = path.resolve(__dirname, '..', '..', '..');
const FIXTURE = path.join(REPO, 'animation', 'tools', 'fixtures', 'matchtype', 'Rules', 'GameTypeData.jsfb');
const ADDONS = process.env.AURORA_ADDONS_INPUT;
const EXTRACT = process.env.AURORA_2K26_EXTRACT;
const OODLE = process.env.AURORA_OODLE_DLL;
const PACK = ADDONS ? path.join(ADDONS, 'Remastered Hotfixes', 'Remastered Hotfixes', 'BakeMe') : null;
const FIXPACK = ADDONS ? path.join(ADDONS, 'Match Editor Error Fix Files', 'BakeMe') : null;
const haveReal = Boolean(PACK && EXTRACT && OODLE && fs.existsSync(PACK) && fs.existsSync(EXTRACT) && fs.existsSync(OODLE));

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'hotfix-')); }
function write(file, data) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data); }

test('classify prefers stock, then peers, then changed', () => {
  assert.equal(classify('A', 'A', { other: 'B' }), 'stock');
  assert.equal(classify('B', 'A', { other: 'B' }), 'same-as:other');
  assert.equal(classify('C', 'A', { other: 'B' }), 'changed');
});

test('reports stock and changed files against a reference', () => {
  const dir = tmp();
  const ref = path.join(dir, 'ref');
  const pack = path.join(dir, 'pack');
  write(path.join(ref, 'Rules', 'same.txt'), 'same');
  write(path.join(pack, 'Rules', 'same.txt'), 'same');
  write(path.join(ref, 'Rules', 'edit.bin'), 'AAAA');
  write(path.join(pack, 'Rules', 'edit.bin'), 'AAAABB');
  const result = run(pack, { reference: ref });
  assert.equal(result.ok, true);
  const byRel = Object.fromEntries(result.files.map((file) => [file.rel, file]));
  assert.equal(byRel['Rules/same.txt'].classification, 'stock');
  assert.equal(byRel['Rules/edit.bin'].classification, 'changed');
  assert.equal(byRel['Rules/edit.bin'].delta.byteDelta, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a shrinking non-JSFB file fails closed', () => {
  const dir = tmp();
  const ref = path.join(dir, 'ref');
  const pack = path.join(dir, 'pack');
  write(path.join(ref, 'Rules', 'edit.bin'), 'AAAA');
  write(path.join(pack, 'Rules', 'edit.bin'), 'AA');
  const result = run(pack, { reference: ref });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.code === 'E105'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('JSFB delta reports reference bands and record changes', () => {
  const dir = tmp();
  const ref = path.join(dir, 'ref', 'Rules');
  const pack = path.join(dir, 'pack', 'Rules');
  fs.mkdirSync(ref, { recursive: true });
  fs.mkdirSync(pack, { recursive: true });
  fs.copyFileSync(FIXTURE, path.join(ref, 'GameTypeData.jsfb'));
  const info = summarize(FIXTURE);
  const table = info.records[18].tableOffset;
  applyPatches(FIXTURE, path.join(pack, 'GameTypeData.jsfb'), [{ table, field: 5, value: 0x11223344 }]);
  const result = run(path.join(dir, 'pack'), { reference: path.join(dir, 'ref') });
  const row = result.files.find((file) => file.rel.endsWith('GameTypeData.jsfb'));
  assert.equal(row.classification, 'changed');
  assert.equal(row.delta.recordsChanged, 1);
  assert.equal(row.delta.recordsRemoved, 0);
  assert.ok(row.delta.referenceBands.bands.every((band) => band.delta === 0));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the real hotfix pack: five stock copies, two changed', { skip: !haveReal }, () => {
  const result = run(PACK, { reference: EXTRACT, peers: { fixpack: FIXPACK }, oodle: OODLE });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  const byRel = Object.fromEntries(result.files.map((file) => [file.rel, file]));
  for (const rel of ['Gameplay/MatchTypes/MatchTypeGroup.jsfb', 'MatchCreator/MatchCreatorTables.jsfb',
    'Rules/GameTypeData.jsfb', 'Rules/TagRuleData.jsfb', 'SharedGameplay/MatchTypeData.jsfb']) {
    assert.equal(byRel[rel].classification, 'stock', rel);
  }
  assert.equal(byRel['Gameplay/GameplayGroup.jsfb'].classification, 'changed');
  assert.equal(byRel['AnimSystem/wwe/wwe.adefs'].classification, 'changed');
  assert.equal(result.adefs.variant, 'project');
  assert.equal(result.adefs.payloadDelta, 13492679);
  assert.equal(result.adefs.newNames, 54);
  assert.equal(result.adefs.removedNames, 0);
  const bands = byRel['Gameplay/GameplayGroup.jsfb'].delta.referenceBands.bands;
  assert.deepEqual(bands.map((band) => band.delta), [0, 4]);
});
