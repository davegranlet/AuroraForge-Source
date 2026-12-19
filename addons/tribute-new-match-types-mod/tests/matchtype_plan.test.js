'use strict';
// Offline tests for the match-type row-patch planner.
//
// Run from the repository root:
//   node --test addons/tribute-new-match-types-mod/tests/*.test.js
//
// Stock fixtures come from the repository (animation/tools/fixtures/matchtype).
// Tests that need the supplied mod pack skip cleanly when the input root is
// absent; no `.jsfb` from the pack is ever copied into the repository.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const { planFromFiles, applyPlan, inspectFile } = require('../src/matchtype_plan');
const { applyPatches, listFields } = require('../../../animation/tools/jsfb-field-editor');
const { summarize } = require('../../../animation/tools/diff-jsfb-tables');

const REPO = path.resolve(__dirname, '..', '..', '..');
const STOCK = path.join(REPO, 'animation', 'tools', 'fixtures', 'matchtype');
// External inputs come from the environment; never bake machine paths in.
const MOD_ROOT = process.env.AURORA_ADDONS_INPUT
  ? path.join(process.env.AURORA_ADDONS_INPUT, 'TRIBUTE - New Match Types Mod', 'TRIBUTE - New Match Types Mod')
  : path.join(__dirname, '__no_input__');
const VARIANT_A = path.join(MOD_ROOT, 'I QUIT HIAC ONLY - KEEP UNDERGROUND HANDICAP', 'BakeMe');
const EXTRACT = process.env.AURORA_2K26_EXTRACT
  ? process.env.AURORA_2K26_EXTRACT
  : path.join(__dirname, '__no_input__');

const haveMod = fs.existsSync(VARIANT_A);
const haveExtract = fs.existsSync(path.join(EXTRACT, 'SharedGameplay', 'MatchTypeData.jsfb'));

function sha(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mtp-'));
}

function stock(rel) {
  return path.join(STOCK, rel);
}

test('inspect reports table/field counts for the stock fixtures', () => {
  const rows = inspectFile(stock('Rules/GameTypeData.jsfb'));
  assert.equal(rows.identifier, 'Game');
  assert.equal(rows.recordCount, 156);
  assert.ok(rows.tableCount > 1000);
  assert.ok(rows.fields > rows.tableCount);
  assert.equal(rows.fieldWidths[4] > 0, true);
});

test('an unmodified same-width pass is byte-identical', () => {
  const dir = tmp();
  const src = stock('Rules/GameTypeData.jsfb');
  const out = path.join(dir, 'out.jsfb');
  applyPatches(src, out, []);
  assert.equal(sha(out), sha(src));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a value-only synthetic change plans and applies losslessly', () => {
  const dir = tmp();
  const src = stock('Rules/GameTypeData.jsfb');
  const info = summarize(src);
  const table = info.records[18].tableOffset;
  const field = 5;
  const before = listFields(src).find((row) => row.table === table && row.field === field);
  assert.ok(before && before.width === 4);

  // Build a synthetic "mod" that changes exactly one 4-byte field.
  const synthetic = path.join(dir, 'synthetic.jsfb');
  applyPatches(src, synthetic, [{ table, field, value: 0x11223344 }]);
  const changed = [];
  const a = fs.readFileSync(src);
  const b = fs.readFileSync(synthetic);
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) changed.push(i);
  assert.deepEqual(changed.sort((x, y) => x - y),
    [before.at, before.at + 1, before.at + 2, before.at + 3]);

  const plan = planFromFiles(src, synthetic);
  assert.equal(plan.applicable, true, JSON.stringify(plan.structural));
  assert.equal(plan.changedRecords.length, 1);
  assert.equal(plan.changedRecords[0], 18);
  assert.equal(plan.writes.length, 1);
  assert.equal(plan.writes[0].field, field);

  const planFile = path.join(dir, 'plan.json');
  fs.writeFileSync(planFile, JSON.stringify(plan));
  const out = path.join(dir, 'patched.jsfb');
  applyPlan(src, planFile, out);

  // Same bytes outside the field, and the requested value in place.
  const patched = fs.readFileSync(out);
  const outside = [];
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== patched[i] && (i < before.at || i >= before.at + 4)) outside.push(i);
  }
  assert.deepEqual(outside, []);
  assert.equal(patched.readUInt32LE(before.at), 0x11223344);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('apply refuses a plan that is not fully same-width', () => {
  const dir = tmp();
  const planFile = path.join(dir, 'bad.json');
  fs.writeFileSync(planFile, JSON.stringify({ schema: 'aurora-forge/matchtype-row-patch/v1',
    applicable: false, writes: [], structural: [{ kind: 'vectorCount' }] }));
  assert.throws(() => applyPlan(stock('Rules/GameTypeData.jsfb'), planFile,
    path.join(dir, 'x.jsfb')), /structural/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('apply refuses a stock file whose hash changed', () => {
  const dir = tmp();
  const src = stock('Rules/GameTypeData.jsfb');
  const plan = planFromFiles(src, src);           // no changes, not applicable
  const planFile = path.join(dir, 'p.json');
  fs.writeFileSync(planFile, JSON.stringify({ ...plan, applicable: true,
    writes: [{ table: summarize(src).records[18].tableOffset, field: 5, afterU32: 1, bytes: 4 }],
    stockSha256: '0'.repeat(64) }));
  assert.throws(() => applyPlan(src, planFile, path.join(dir, 'x.jsfb')), /hash mismatch/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('GameTypeData from the pack is not fully same-width (vtable fields change)',
  { skip: !haveMod }, () => {
    const plan = planFromFiles(stock('Rules/GameTypeData.jsfb'),
      path.join(VARIANT_A, 'Rules', 'GameTypeData.jsfb'));
    assert.equal(plan.applicable, false);
    assert.deepEqual(plan.changedRecords, [18]);
    assert.ok(plan.writes.length >= 6, 'same-width subset is reported');
    assert.ok(plan.structural.length >= 5, 'field-presence changes are reported');
  });

test('TagRuleData and MatchCreator need structural edits too', { skip: !haveMod }, () => {
  const tag = planFromFiles(stock('Rules/TagRuleData.jsfb'),
    path.join(VARIANT_A, 'Rules', 'TagRuleData.jsfb'));
  assert.equal(tag.applicable, false);
  assert.ok(tag.changedRecords.length > 10);
  assert.ok(tag.structural.length > 0);

  const mc = planFromFiles(stock('MatchCreator/MatchCreatorTables.jsfb'),
    path.join(VARIANT_A, 'MatchCreator', 'MatchCreatorTables.jsfb'));
  assert.equal(mc.applicable, false);
  assert.deepEqual(mc.changedRecords, [18]);
  assert.ok(mc.structural.length > 0);
});

test('MatchTypeData is vector-structural, not a field patch', { skip: !haveExtract || !haveMod }, () => {
  const plan = planFromFiles(path.join(EXTRACT, 'SharedGameplay', 'MatchTypeData.jsfb'),
    path.join(VARIANT_A, 'SharedGameplay', 'MatchTypeData.jsfb'));
  assert.equal(plan.applicable, false);
  assert.deepEqual(plan.changedRecords, [5, 10, 11, 13]);
  assert.ok(plan.structural.some((change) => change.kind.includes('vector') ||
    change.kind.includes('entry')));
});
