'use strict';
// Aurora Forge — tests for the ArenaFX lights named-parameter codec.
//
// The codec is clean-room and must not depend on FXEngine.dll. These tests use
// the checked-in lights fixture, the proven field map and the checked-in
// oracle dump. A gated test additionally re-runs the reference DLL oracle when
// AURORA_ADDONS_INPUT points at the read-only input set; it skips cleanly
// when the variable or `python` is unavailable.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const codec = require(path.join(ROOT, 'addons/arenafx-blender-addon-v3-1-7/src/lights-codec.js'));
const M = require(path.join(ROOT, 'animation/tools/arenafx-lights-map.js'));

const FIXTURE = path.join(ROOT, 'animation/tools/fixtures/lights/Ceiling_Lighting_Dim_Lighting.jsfb');
const ORACLE = path.join(ROOT, 'animation/tools/fixtures/lights/oracle-ceiling-dim-lighting.json');
const MAP = path.join(ROOT, 'inventory/6th-tools/arenafx-lights-field-map.json');
const MAP_JSON = JSON.parse(fs.readFileSync(MAP, 'utf8'));

const RECORD_ID = 866821162; // unique id in the fixture, used by the prior demo
const DUPLICATE_ID = 2309634897; // 6 tables share this id in the fixture

function tmp(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lights-codec-'));
  return path.join(dir, name);
}

function valueMatches(oracleScalar, v) {
  if (oracleScalar.kind === 'text') return v.kind === 'string' && v.text === oracleScalar.value;
  if (v.kind === 'string') return false;
  const n = oracleScalar.value;
  if (Number.isInteger(n) && Math.abs(n) <= 0xffffffff && Number.isInteger(v.int) && v.int === n) return true;
  return Number.isFinite(v.flt) && Math.abs(v.flt - n) <= 1e-3 * Math.max(1, Math.abs(n));
}

function findEntry(read, id, type) {
  const rec = read.records.find((r) => r.id === id);
  assert.ok(rec, 'record ' + id + ' not found');
  return rec.entries.find((e) => e.type === type);
}

test('read: identifier, stats and byte identity', () => {
  const read = codec.readLights(FIXTURE, MAP);
  assert.equal(read.identifier, 'Game');
  assert.equal(read.valid, true);
  assert.deepEqual(read.errors, []);
  assert.equal(read.bytes, 95456);
  assert.equal(read.sha256, '2F22F63004458BCAD77E5852891DFADDF22EFE0CE413ECC41F5E903EDF28ADF9');
  assert.ok(read.stats.records >= 200, 'expected at least 200 records, got ' + read.stats.records);
  assert.ok(read.stats.values > 4000, 'expected thousands of values, got ' + read.stats.values);
  assert.ok(Array.isArray(read.unmapped));
});

test('read: every oracle sample value is reproduced by the standalone reader', () => {
  const a = M.analyse(FIXTURE, ORACLE);
  const read = codec.readLights(FIXTURE, MAP);
  const byPayload = new Map();
  for (const rec of read.records) for (const entry of rec.entries) byPayload.set(entry.payload, entry);
  let checks = 0;
  let failures = 0;
  const firstFailures = [];
  for (const s of a.samples) {
    const spec = MAP_JSON.types[s.type];
    if (!spec) continue; // type not covered by the map; the codec reports it as unmapped
    const entry = byPayload.get(s.payload);
    if (!entry) { failures++; firstFailures.push(`no entry for payload ${s.payload} (${s.type})`); continue; }
    if (entry.type !== s.type) { failures++; firstFailures.push(`type mismatch at payload ${s.payload}: ${entry.type} != ${s.type}`); continue; }
    for (const o of M.oracleScalars(s.data)) {
      const fieldPath = spec.fields[o.key];
      if (!fieldPath) continue;
      const v = entry.values[o.key];
      if (!v || v.missing) { failures++; firstFailures.push(`${s.type}.${o.key} missing`); continue; }
      checks++;
      if (!valueMatches(o, v)) {
        failures++;
        if (firstFailures.length < 10) firstFailures.push(`${s.type}.${o.key}: oracle ${JSON.stringify(o.value)} != read ${JSON.stringify(v)}`);
      }
    }
  }
  assert.ok(checks > 4000, 'expected thousands of checks, got ' + checks);
  assert.equal(failures, 0, failures + ' mismatches: ' + firstFailures.join('; '));
});

test('roundtrip: no edits is byte-identical', () => {
  const out = tmp('roundtrip.jsfb');
  const result = codec.roundTrip(FIXTURE, out, MAP);
  assert.equal(result.identical, true);
  assert.equal(result.sha256, '2F22F63004458BCAD77E5852891DFADDF22EFE0CE413ECC41F5E903EDF28ADF9');
  assert.deepEqual(codec.sha256(fs.readFileSync(out)), result.sha256);
  fs.rmSync(path.dirname(out), { recursive: true, force: true });
});

test('edit: float brightness changes only the addressed field and re-reads', () => {
  const out = tmp('brightness.jsfb');
  const result = codec.applyEdits(FIXTURE, out, MAP, [
    { id: RECORD_ID, type: 'Tbl_6', key: 'brightness', value: 123.5 },
  ]);
  assert.equal(result.edits.length, 1);
  const e = result.edits[0];
  assert.equal(e.kind, 'f32');
  assert.equal(e.mode, 'float');
  assert.equal(e.from, 360);
  assert.equal(e.to, 123.5);
  // Every changed byte must lie inside the addressed field.
  for (const at of result.changedBytes) {
    assert.ok(at >= e.at && at < e.at + e.size, `changed byte ${at} outside field [${e.at}, ${e.at + e.size})`);
  }
  assert.ok(result.changedBytes.length > 0, 'the edit must change at least one byte');
  const reread = codec.readLights(out, MAP);
  const v = findEntry(reread, RECORD_ID, 'Tbl_6').values.brightness;
  assert.equal(v.kind, 'f32');
  assert.ok(Math.abs(v.flt - 123.5) < 1e-3);
  fs.rmSync(path.dirname(out), { recursive: true, force: true });
});

test('edit: int flag changes exactly one byte', () => {
  const out = tmp('flag.jsfb');
  const result = codec.applyEdits(FIXTURE, out, MAP, [
    { id: RECORD_ID, type: 'Tbl_5', key: 'light_on_ent', value: 1 },
  ]);
  const e = result.edits[0];
  assert.equal(e.kind, 'u8');
  assert.equal(e.mode, 'int');
  assert.equal(e.from, 0);
  assert.equal(e.to, 1);
  assert.equal(result.changedBytes.length, 1);
  assert.equal(result.changedBytes[0], e.at);
  const reread = codec.readLights(out, MAP);
  assert.equal(findEntry(reread, RECORD_ID, 'Tbl_5').values.light_on_ent.int, 1);
  fs.rmSync(path.dirname(out), { recursive: true, force: true });
});

test('edit: same-length string replaces in place', () => {
  const out = tmp('string.jsfb');
  const before = findEntry(codec.readLights(FIXTURE, MAP), RECORD_ID, 'Tbl_8').values['identifier.type'];
  assert.equal(before.text, '..\\..\\Light_Renderer_03');
  const replacement = '..\\..\\Light_Renderer_09';
  assert.equal(Buffer.byteLength(replacement, 'latin1'), before.size);
  const result = codec.applyEdits(FIXTURE, out, MAP, [
    { id: RECORD_ID, type: 'Tbl_8', key: 'identifier.type', value: replacement },
  ]);
  const e = result.edits[0];
  assert.equal(e.kind, 'string');
  assert.equal(e.mode, 'string');
  for (const at of result.changedBytes) {
    assert.ok(at >= e.at && at < e.at + e.size, `changed byte ${at} outside string [${e.at}, ${e.at + e.size})`);
  }
  const reread = codec.readLights(out, MAP);
  assert.equal(findEntry(reread, RECORD_ID, 'Tbl_8').values['identifier.type'].text, replacement);
  fs.rmSync(path.dirname(out), { recursive: true, force: true });
});

test('rewrite-all: every mapped value written back is byte-identical', () => {
  const out = tmp('rewrite.jsfb');
  const result = codec.rewriteAll(FIXTURE, out, MAP);
  assert.equal(result.editsApplied, result.edits.length);
  assert.equal(result.editsApplied, codec.readLights(FIXTURE, MAP).stats.values);
  assert.equal(result.changedBytes.length, 0);
  assert.equal(result.byteIdentical, true);
  assert.equal(result.sha256Before, result.sha256After);
  fs.rmSync(path.dirname(out), { recursive: true, force: true });
});

test('edit: id + occurrence resolves a duplicate record', () => {
  const out = tmp('occurrence.jsfb');
  const read = codec.readLights(FIXTURE, MAP);
  const matches = read.records.filter((r) => r.id === DUPLICATE_ID);
  assert.ok(matches.length > 1, 'fixture should contain duplicate id ' + DUPLICATE_ID);
  const result = codec.applyEdits(FIXTURE, out, MAP, [
    { id: DUPLICATE_ID, occurrence: 0, type: 'Location_table', key: 'location.x', value: 1.5 },
  ]);
  assert.equal(result.edits[0].id, DUPLICATE_ID);
  assert.equal(result.edits[0].table, matches[0].table);
  fs.rmSync(path.dirname(out), { recursive: true, force: true });
});

test('negative: unknown key, wrong mode, string length, ambiguous id, non-finite', () => {
  const out = tmp('negative.jsfb');
  assert.throws(() => codec.applyEdits(FIXTURE, out, MAP, [
    { id: RECORD_ID, type: 'Tbl_6', key: 'no_such_key', value: 1 },
  ]), /not in the field map/);
  assert.throws(() => codec.applyEdits(FIXTURE, out, MAP, [
    { id: RECORD_ID, type: 'Tbl_5', key: 'light_on_ent', value: 1, mode: 'float' },
  ]), /float mode needs a 4-byte field/);
  assert.throws(() => codec.applyEdits(FIXTURE, out, MAP, [
    { id: RECORD_ID, type: 'Tbl_8', key: 'identifier.type', value: 'too-short' },
  ]), /FlatBuffer offsets cannot move/);
  assert.throws(() => codec.applyEdits(FIXTURE, out, MAP, [
    { id: DUPLICATE_ID, type: 'Location_table', key: 'location.x', value: 1 },
  ]), /ambiguous/);
  assert.throws(() => codec.applyEdits(FIXTURE, out, MAP, [
    { id: RECORD_ID, type: 'Tbl_6', key: 'brightness', value: Infinity },
  ]), /finite/);
  assert.throws(() => codec.applyEdits(FIXTURE, out, MAP, [
    { id: RECORD_ID, type: 'Tbl_5', key: 'light_on_ent', value: 999 },
  ]), /u8 overflow/);
  fs.rmSync(path.dirname(out), { recursive: true, force: true });
});

test('clean-room: the codec never references the proprietary DLL', () => {
  const raw = fs.readFileSync(path.join(ROOT, 'addons/arenafx-blender-addon-v3-1-7/src/lights-codec.js'), 'utf8');
  // Strip line and block comments so a provenance note cannot trip the check.
  const src = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  for (const needle of ['FXEngine', 'ctypes', 'Deserialize_', 'Serialize_', 'Created Using ArenaFX', 'child_process', 'CDLL', 'loadLibrary']) {
    assert.ok(!src.includes(needle), 'codec code must not reference ' + needle);
  }
});

// ---------------------------------------------------------------- gated oracle
// Re-run the reference FXEngine.dll oracle on the fixture and on a patched
// copy. Skips when AURORA_ADDONS_INPUT or `python` is unavailable.
const INPUT_ROOT = process.env.AURORA_ADDONS_INPUT;
const INPUT_DLL = INPUT_ROOT
  ? path.join(INPUT_ROOT, 'ArenaFX_Blender_Addon_v3.1.7', 'ArenaFX_Blender_Addon', 'Engine', 'FXEngine.dll')
  : null;
const ORACLE_PY = path.join(ROOT, 'animation/tools/arenafx-oracle.py');
const oracleAvailable = Boolean(INPUT_DLL && fs.existsSync(INPUT_DLL) && fs.existsSync(ORACLE_PY));

function runOracle(file, outJson) {
  execFileSync('python', [ORACLE_PY, file, outJson, '--dll', INPUT_DLL], { stdio: 'pipe' });
  return JSON.parse(fs.readFileSync(outJson, 'utf8'));
}

test('oracle: checked-in oracle dump matches the input DLL', { skip: oracleAvailable ? false : 'AURORA_ADDONS_INPUT/python unavailable' }, () => {
  const outJson = tmp('oracle.json');
  const fresh = runOracle(FIXTURE, outJson);
  const checkedIn = JSON.parse(fs.readFileSync(ORACLE, 'utf8'));
  // The checked-in dump flattens the DLL's node tree and adds provenance.
  const flat = [];
  (function walk(node, depth) {
    flat.push({ id: node.id, depth, entries: (node.entries || []).map((e) => ({ data_type: e.data_type, data: e.data })) });
    for (const c of node.children || []) walk(c, depth + 1);
  })(fresh, 0);
  assert.deepEqual(flat, checkedIn.nodes);
  assert.equal(checkedIn.sourceSha256, codec.sha256(fs.readFileSync(FIXTURE)));
  fs.rmSync(path.dirname(outJson), { recursive: true, force: true });
});

test('oracle: patched value is seen by the reference deserializer', { skip: oracleAvailable ? false : 'AURORA_ADDONS_INPUT/python unavailable' }, () => {
  const patched = tmp('patched.jsfb');
  codec.applyEdits(FIXTURE, patched, MAP, [
    { id: RECORD_ID, type: 'Tbl_6', key: 'brightness', value: 123.5 },
  ]);
  const outJson = tmp('oracle-patched.json');
  const fresh = runOracle(patched, outJson);
  let found = null;
  (function walk(n) {
    if (n.id === RECORD_ID) found = n;
    for (const c of n.children || []) walk(c);
  })(fresh);
  assert.ok(found, 'record not found in oracle output');
  const entry = found.entries.find((e) => e.data_type === 'Tbl_6');
  assert.ok(entry, 'Tbl_6 entry not found');
  assert.equal(entry.data.brightness, 123.5);
  fs.rmSync(path.dirname(patched), { recursive: true, force: true });
  fs.rmSync(path.dirname(outJson), { recursive: true, force: true });
});
