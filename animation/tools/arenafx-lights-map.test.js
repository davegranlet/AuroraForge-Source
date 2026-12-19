'use strict';
// Tests for the ArenaFX lights field map (animation/tools/arenafx-lights-map.js).
//
// The map is derived from an independent reference oracle (FXEngine.dll) and is
// re-verified here against the checked-in lights fixture. The negative control
// proves the verifier can actually fail, so a green run is meaningful.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const M = require('./arenafx-lights-map.js');

const FIXTURE = path.join(__dirname, 'fixtures', 'lights', 'Ceiling_Lighting_Dim_Lighting.jsfb');
const ORACLE = path.join(__dirname, 'fixtures', 'lights', 'oracle-ceiling-dim-lighting.json');
const MAP = path.join(__dirname, '..', '..', 'inventory', '6th-tools', 'arenafx-lights-field-map.json');

function countChecks(jsfb, oraclePath, map) {
  const a = M.analyse(jsfb, oraclePath);
  let checks = 0, failures = 0;
  for (const s of a.samples) {
    const spec = map.types[s.type];
    if (!spec) continue;
    const paths = M.collectPaths(a.buf, s.payload, 0, '', []);
    for (const o of M.oracleScalars(s.data)) {
      const p = spec.fields[o.key];
      if (!p) continue;
      const v = paths.find((x) => x.path === p);
      checks++;
      if (!v || !M.matches(o, v)) failures++;
    }
  }
  return { checks, failures };
}

test('lights fixture matches the declared field map', () => {
  const map = JSON.parse(fs.readFileSync(MAP, 'utf8'));
  const { checks, failures } = countChecks(FIXTURE, ORACLE, map);
  assert.strictEqual(failures, 0);
  assert.ok(checks > 4000, 'expected thousands of verified key checks, got ' + checks);
});

test('map covers the record model and the wiring-critical keys', () => {
  const map = JSON.parse(fs.readFileSync(MAP, 'utf8'));
  for (const type of ['Location_table', 'Tbl_5', 'Tbl_6', 'Tbl_9', 'Tbl_12', 'Tbl_8', 'Tbl_2', 'Tbl_4']) {
    assert.ok(map.types[type], 'missing type ' + type);
  }
  assert.strictEqual(map.types.Location_table.nameId, 1);
  assert.deepStrictEqual(
    ['location.x', 'location.y', 'location.z', 'rotation.x'].map((k) => map.types.Location_table.fields[k]),
    ['f0.f0', 'f0.f1', 'f0.f2', 'f1.f0']
  );
  assert.strictEqual(map.types.Tbl_6.fields.brightness, 'f3');
  assert.strictEqual(map.types.Tbl_6.fields.color_group, 'f4');
  assert.strictEqual(map.types.Tbl_5.fields.light_on_ent, 'f1');
  assert.strictEqual(map.types.Tbl_9.fields.unk_4, 'f3');
  assert.strictEqual(map.types.Tbl_12.fields.anim, 'f1');
});

test('a deliberately wrong mapping is rejected', () => {
  const map = JSON.parse(fs.readFileSync(MAP, 'utf8'));
  const bad = JSON.parse(JSON.stringify(map));
  bad.types.Tbl_6.fields.brightness = 'f0'; // f0 is the colour sub-table offset
  bad.types.Location_table.fields['location.x'] = 'f0.f1'; // wrong axis
  const { checks, failures } = countChecks(FIXTURE, ORACLE, bad);
  assert.ok(checks > 4000);
  assert.ok(failures > 0, 'verifier accepted a known-wrong mapping');
});

test('the checked-in oracle fixture still describes the checked-in lights file', () => {
  const oracle = JSON.parse(fs.readFileSync(ORACLE, 'utf8'));
  const crypto = require('crypto');
  const sha = crypto.createHash('sha256').update(fs.readFileSync(FIXTURE)).digest('hex').toUpperCase();
  assert.strictEqual(oracle.sourceSha256, sha);
  assert.ok(Array.isArray(oracle.nodes) && oracle.nodes.length > 200);
  assert.ok(oracle.nodes.some((n) => (n.entries || []).some((e) => e.data_type === 'Location_table')));
});
