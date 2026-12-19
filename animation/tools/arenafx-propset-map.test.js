'use strict';
// Tests for the ArenaFX prop-set field map (animation/tools/arenafx-propset-map.js).
//
// Like the lights suite, the map is derived from an independent reference
// oracle (FXEngine.dll !Deserialize_propset_26) and re-verified against
// checked-in, provenance-hashed prop-set fixtures. The negative control proves
// the verifier can fail, and the last test re-runs the existing lights map so a
// change to the shared numeric matcher cannot silently weaken that suite.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const P = require('./arenafx-propset-map.js');
const L = require('./arenafx-lights-map.js');

const FIXDIR = path.join(__dirname, 'fixtures', 'arenafx', 'propset');
const MAP = path.join(__dirname, '..', '..', 'inventory', '6th-tools', 'arenafx-propset-field-map.json');

const FIXTURES = [
  { jsfb: 'PropsSet_791.jsfb', oracle: 'oracle-propset-791.json' },
  { jsfb: 'PropsSet_501.jsfb', oracle: 'oracle-propset-501.json' },
  { jsfb: 'PropsSet_63_StoolTest.jsfb', oracle: 'oracle-propset-63-stooltest.json' },
];

function verifyFixture(jsfb, oracle, map) {
  const spec = map.types.prop_entry;
  const r = P.verifyFile(path.join(FIXDIR, jsfb), P.readOracle(path.join(FIXDIR, oracle)), spec, true);
  return r;
}

test('propset fixtures match the declared field map', () => {
  const map = JSON.parse(fs.readFileSync(MAP, 'utf8'));
  let checks = 0;
  for (const f of FIXTURES) {
    const r = verifyFixture(f.jsfb, f.oracle, map);
    assert.deepStrictEqual(r.failures, [], f.jsfb + ' mismatches');
    checks += r.checks;
  }
  assert.ok(checks >= 200, 'expected at least 200 verified key checks, got ' + checks);
});

test('map documents the record model and the wiring-critical keys', () => {
  const map = JSON.parse(fs.readFileSync(MAP, 'utf8'));
  assert.strictEqual(map.function, 'Deserialize_propset_26');
  assert.strictEqual(map.recordModel.root.recordVectorField, 0);
  assert.strictEqual(map.recordModel.root.indexIdField, 1);

  const fields = map.types.prop_entry.fields;
  const pathOf = (k) => fields[k] && fields[k].path;
  assert.strictEqual(pathOf('propsset_id'), 'f0');
  assert.strictEqual(pathOf('unk_id'), 'f1');
  assert.strictEqual(pathOf('prop_state'), 'f5');
  assert.strictEqual(pathOf('unk_1'), 'f6[]');
  assert.strictEqual(pathOf('unk_2'), 'f7');
  assert.strictEqual(pathOf('unk_3'), 'f8');
  assert.strictEqual(pathOf('unk_4'), 'f9');
  assert.strictEqual(pathOf('unk_5'), 'f10');
  assert.strictEqual(pathOf('unk_6'), 'f11');
  assert.strictEqual(pathOf('unk_7'), 'f12');

  for (const group of ['location', 'rotation', 'scale']) {
    assert.ok(map.types.prop_entry.structuralGroups[group], 'missing group ' + group);
  }
  assert.deepStrictEqual(
    ['location.x', 'location.y', 'location.z', 'rotation.x', 'rotation.y', 'rotation.z', 'scale.x', 'scale.y', 'scale.z']
      .map(pathOf),
    ['f2.f0', 'f2.f1', 'f2.f2', 'f3.f0', 'f3.f1', 'f3.f2', 'f4.f0', 'f4.f1', 'f4.f2']
  );
  // Every mapped key carries measured evidence, and no invented keys exist.
  for (const [key, spec] of Object.entries(fields)) {
    assert.ok(spec.evidence && spec.evidence.checks > 0, key + ' has no evidence');
  }
  assert.deepStrictEqual(map.types.prop_entry.conflicts, []);
});

test('a deliberately wrong mapping is rejected', () => {
  const map = JSON.parse(fs.readFileSync(MAP, 'utf8'));
  const bad = JSON.parse(JSON.stringify(map));
  bad.types.prop_entry.fields.propsset_id.path = 'f1'; // unk_id, not the id
  bad.types.prop_entry.fields['location.x'].path = 'f2.f2'; // wrong axis
  bad.types.prop_entry.fields.unk_5.path = 'f8'; // absent in the stool fixture
  bad.types.prop_entry.fields.prop_state.path = 'f6[]'; // list, not a scalar
  let checks = 0;
  let failures = 0;
  for (const f of FIXTURES) {
    const r = verifyFixture(f.jsfb, f.oracle, bad);
    checks += r.checks;
    failures += r.failures.length;
  }
  assert.ok(checks >= 200);
  assert.ok(failures > 0, 'verifier accepted a known-wrong mapping');
});

test('checked-in prop-set oracles still describe the checked-in files', () => {
  for (const f of FIXTURES) {
    const doc = JSON.parse(fs.readFileSync(path.join(FIXDIR, f.oracle), 'utf8'));
    const sha = crypto.createHash('sha256').update(fs.readFileSync(path.join(FIXDIR, f.jsfb))).digest('hex').toUpperCase();
    assert.strictEqual(doc.sourceSha256, sha, f.jsfb + ' changed without regenerating its oracle');
    assert.strictEqual(doc.function, 'Deserialize_propset_26');
    assert.ok(Array.isArray(doc.tables) && doc.tables.length > 0);
    const rec = P.propRecords(fs.readFileSync(path.join(FIXDIR, f.jsfb)));
    assert.strictEqual(rec.records.length, doc.tables.length);
  }
});

test('the existing lights map still verifies (shared matcher unchanged)', () => {
  const LIGHTS_FIX = path.join(__dirname, 'fixtures', 'lights', 'Ceiling_Lighting_Dim_Lighting.jsfb');
  const LIGHTS_ORACLE = path.join(__dirname, 'fixtures', 'lights', 'oracle-ceiling-dim-lighting.json');
  const lightsMap = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'inventory', '6th-tools', 'arenafx-lights-field-map.json'), 'utf8'));
  const a = L.analyse(LIGHTS_FIX, LIGHTS_ORACLE);
  let checks = 0;
  let failures = 0;
  for (const s of a.samples) {
    const spec = lightsMap.types[s.type];
    if (!spec) continue;
    const paths = L.collectPaths(a.buf, s.payload, 0, '', []);
    for (const o of L.oracleScalars(s.data)) {
      const p = spec.fields[o.key];
      if (!p) continue;
      const v = paths.find((x) => x.path === p);
      checks++;
      if (!v || !L.matches(o, v)) failures++;
    }
  }
  assert.strictEqual(failures, 0);
  assert.ok(checks > 4000, 'expected thousands of lights key checks, got ' + checks);
});
