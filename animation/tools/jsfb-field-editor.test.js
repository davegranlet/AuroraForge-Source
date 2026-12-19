'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { listFields, applyPatches, fnv1a64 } = require('./jsfb-field-editor');

const LIGHTS = path.join(__dirname, 'fixtures', 'lights', 'Ceiling_Lighting_Dim_Lighting.jsfb');
const FOG = 'Particle/Popcorn/Game/Particles/gamePlay/vfx_wwe26_fog_hovering_blue.pkfx';

test('walks a real lights graph', () => {
  const rows = listFields(LIGHTS);
  assert.ok(new Set(rows.map(r => r.table)).size > 1000, 'expected a large light graph');
  assert.ok(rows.some(r => r.width === 4));
});

test('scalar patch changes only the addressed field', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsfbfe-'));
  const out = path.join(dir, 'out.jsfb');
  const rows = listFields(LIGHTS).filter(r => r.kind === 'u32' && !r.structural);
  const pick = rows.find(r => r.value !== 0 && r.value !== 1 && r.value < 1000000) || rows[0];
  const res = applyPatches(LIGHTS, out, [{ table: pick.table, field: pick.field, value: 12345 }]);
  assert.equal(res.touched.length, 1);

  const a = fs.readFileSync(LIGHTS), b = fs.readFileSync(out);
  const allowed = new Set();
  for (let i = pick.at; i < pick.at + 4; i++) allowed.add(i);
  const outside = [];
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !allowed.has(i)) outside.push(i);
  assert.deepEqual(outside, []);
  assert.equal(b.readUInt32LE(pick.at), 12345);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('hash patch writes the 8-byte LE path hash', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsfbfe-'));
  const out = path.join(dir, 'hash.jsfb');
  const rows = listFields(LIGHTS).filter(r => r.width >= 8);
  assert.ok(rows.length > 0, 'fixture must contain a 64-bit field');
  const pick = rows[0];
  applyPatches(LIGHTS, out, [{ table: pick.table, field: pick.field, hash: FOG }]);
  const b = fs.readFileSync(out);
  assert.equal(b.readBigUInt64LE(pick.at), fnv1a64(FOG));
  fs.rmSync(dir, { recursive: true, force: true });
});

const CUTSCENE = path.join(__dirname, 'fixtures', 'cutscene', 'CutsceneNoRegistry.jsfb');

test('table and vector references are reported as structural, not as data', () => {
  const rows = listFields(CUTSCENE);
  assert.ok(rows.some((row) => row.structural), 'a real table graph has references');
  assert.ok(rows.some((row) => !row.structural), 'and it has data fields');
});

test('a write that would change the table structure is refused, and nothing is written', () => {
  const out = path.join(os.tmpdir(), `struct-${Date.now()}.jsfb`);
  const structural = listFields(CUTSCENE).find((row) => row.structural);
  // Zeroing a table reference removes that table and its children from the graph: the copy
  // would no longer describe the same file, so the writer must refuse it.
  assert.throws(
    () => applyPatches(CUTSCENE, out, [{ table: structural.table, field: structural.field, value: 0 }]),
    /structure/
  );
  assert.equal(fs.existsSync(out), false, 'nothing is written when the write is refused');
});

test('every four-byte slot of a wide record can be written and read back', () => {
  const out = path.join(os.tmpdir(), `slot-${Date.now()}.jsfb`);
  const rows = listFields(CUTSCENE);
  const wide = rows.find((row) => row.width === 12 && !row.structural && (row.slots || []).length === 3);
  applyPatches(CUTSCENE, out, [{ table: wide.table, field: wide.field, sub: 2, value: 424242 }]);
  const target = rowByKey(out, wide);
  assert.equal(target.slots[2].value, 424242);
  fs.rmSync(out, { force: true });
});

test('a float-only patch is accepted for a four-byte field', () => {
  const out = path.join(os.tmpdir(), `float-${Date.now()}.jsfb`);
  const pick = listFields(CUTSCENE).find((row) => row.width === 4 && !row.structural);
  applyPatches(CUTSCENE, out, [{ table: pick.table, field: pick.field, float: 1.5 }]);
  const after = rowByKey(out, pick);
  assert.equal(Math.fround(after.f32), 1.5);
  fs.rmSync(out, { force: true });
});

function rowByKey(file, row) {
  return listFields(file).find((entry) => entry.table === row.table && entry.field === row.field);
}

const MOVIE_TABLE = path.join(__dirname, '..', '..', 'umbrella-app', 'app', 'skeletons', '14000-base', 'BakeMe', 'Movies', 'MovieDataTable.jsfb');

test('a graph with overlapping vectors is walked once instead of growing a million-entry queue', () => {
  const started = Date.now();
  const rows = listFields(MOVIE_TABLE);
  const elapsed = Date.now() - started;
  assert.ok(rows.length > 20000, `expected the full field set, saw ${rows.length}`);
  assert.ok(new Set(rows.map((row) => row.table)).size > 4000, 'expected thousands of tables');
  assert.ok(elapsed < 15000, `the walk took ${elapsed} ms`);
});
