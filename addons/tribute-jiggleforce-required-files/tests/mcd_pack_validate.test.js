'use strict';
// Aurora Forge — tests for the JiggleForce MCD content-pack validator.
//
// Every fixture is synthetic: the test builds a minimal MCD container in
// memory with our own writer. No real MCD, no asset and no machine path is
// used. The optional final test reads a real pack file only when
// AURORA_ADDONS_INPUT is set, and skips cleanly otherwise.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  JIG_BONES,
  RECORD_BYTES,
  validateBuffer,
  validateFile,
} = require('../src/mcd_pack_validate');

// --- synthetic MCD builder -------------------------------------------------

function buildNameTable(names) {
  const offsets = [];
  const chunks = [];
  let offset = 0;
  for (const name of names) {
    offsets.push(offset);
    const chunk = Buffer.from(`${name}\0`, 'latin1');
    chunks.push(chunk);
    offset += chunk.length;
  }
  const strings = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write('TEXT', 0, 'latin1');
  header.writeUInt32LE(offsets.length * 4 + strings.length, 4);
  header.writeUInt32LE(names.length, 8);
  const offsetBuffer = Buffer.alloc(offsets.length * 4);
  offsets.forEach((value, i) => offsetBuffer.writeUInt32LE(value, i * 4));
  return Buffer.concat([header, offsetBuffer, strings]);
}

function buildSimRecord(index, boneNameIndex, floats) {
  const record = Buffer.alloc(RECORD_BYTES);
  record.writeUInt32LE(index, 0);
  // bytes 4..11 stay zero, matching the measured records
  for (let k = 0; k < 6; k += 1) record.writeFloatLE(floats[k], 12 + k * 4);
  record.writeUInt16LE(boneNameIndex, 36);
  record.writeUInt16LE(1, 38);
  return record;
}

function buildMbfd(references) {
  const data = Buffer.alloc(references.length * 2);
  references.forEach((value, i) => data.writeUInt16LE(value, i * 2));
  const header = Buffer.alloc(8);
  header.write('MBfD', 0, 'latin1');
  header.writeUInt32LE(data.length, 4);
  return Buffer.concat([header, data]);
}

function buildMcd({ names, records, mbfdReferences }) {
  const payload = Buffer.concat([buildNameTable(names), ...records, buildMbfd(mbfdReferences)]);
  const header = Buffer.alloc(16);
  header.write('MCD!', 0, 'latin1');
  header.writeUInt32LE(4, 4);
  header.writeUInt32LE(payload.length, 8);
  header.write('MDL!', 12, 'latin1');
  return Buffer.concat([header, payload]);
}

// A name table that contains the nine Jig bones plus a few ordinary bones.
const NAMES = ['vector', 'J_Root', 'J_Hips', 'J_Spine1', ...JIG_BONES, 'H_Pec_L_1'];

// The measured per-bone values (blend, gain, damping, stiffness, limit, reserved).
const RECORD_FLOATS = [
  [0.8, 9.0, 0.17, 0.06, 0.75, 10.0],
  [0.8, 7.0, 0.15, 0.04, 0.85, 7.0],
  [0.8, 7.0, 0.15, 0.04, 0.85, 7.0],
  [0.8, 5.5, 0.12, 0.02, 0.8, 5.0],
  [0.8, 5.5, 0.12, 0.02, 0.8, 5.0],
  [0.8, 11.0, 0.15, 0.02, 0.8, 5.0],
  [0.8, 11.0, 0.15, 0.02, 0.8, 5.0],
  [0.8, 10.0, 0.15, 0.02, 0.7, 5.0],
  [0.8, 10.0, 0.15, 0.02, 0.7, 5.0],
];

function buildReferencePack() {
  const records = JIG_BONES.map((bone, index) => buildSimRecord(index, NAMES.indexOf(bone) + 1, RECORD_FLOATS[index]));
  const references = JIG_BONES.map((bone) => NAMES.indexOf(bone));
  return buildMcd({ names: NAMES, records, mbfdReferences: references });
}

// --- tests -----------------------------------------------------------------

test('accepts a synthetic pack with the nine Jig bones and nine sim records', () => {
  const result = validateBuffer(buildReferencePack());
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.errors.length, 0);
  assert.equal(result.simStream.recordsFound, 9);
  assert.equal(result.mbfd.references.H_Gut_Jig_C, 1);
  assert.equal(result.mbfd.references.H_Quad_Jig_R, 1);
});

test('rejects a file that is not an MCD container', () => {
  const result = validateBuffer(Buffer.from('not an mcd at all'));
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((entry) => entry.code === 'E_CONTAINER_MAGIC'));
});

test('rejects an unsupported container version', () => {
  const buffer = buildReferencePack();
  buffer.writeUInt32LE(5, 4);
  const result = validateBuffer(buffer);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((entry) => entry.code === 'E_CONTAINER_VERSION'));
});

test('reports a missing Jig bone in the name table', () => {
  const names = NAMES.filter((name) => name !== 'H_Pec_Jig_L');
  const records = JIG_BONES
    .filter((bone) => bone !== 'H_Pec_Jig_L')
    .map((bone, index) => buildSimRecord(index, names.indexOf(bone) + 1, RECORD_FLOATS[index]));
  const references = JIG_BONES.filter((bone) => bone !== 'H_Pec_Jig_L').map((bone) => names.indexOf(bone));
  const result = validateBuffer(buildMcd({ names, records, mbfdReferences: references }));
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((entry) => entry.code === 'E_JIG_BONES'));
});

test('requires exactly nine sim records with indices 0..8', () => {
  const records = JIG_BONES.slice(0, 8).map((bone, index) => buildSimRecord(index, NAMES.indexOf(bone) + 1, RECORD_FLOATS[index]));
  const references = JIG_BONES.map((bone) => NAMES.indexOf(bone));
  const result = validateBuffer(buildMcd({ names: NAMES, records, mbfdReferences: references }));
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((entry) => entry.code === 'E_SIM_COUNT'));
  assert.ok(result.errors.some((entry) => entry.code === 'E_SIM_INDEX'));
  assert.ok(result.errors.some((entry) => entry.code === 'E_SIM_BONE'));
});

test('rejects duplicate sim indices', () => {
  const records = JIG_BONES.map((bone, index) => buildSimRecord(index % 8, NAMES.indexOf(bone) + 1, RECORD_FLOATS[index]));
  const references = JIG_BONES.map((bone) => NAMES.indexOf(bone));
  const result = validateBuffer(buildMcd({ names: NAMES, records, mbfdReferences: references }));
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((entry) => entry.code === 'E_SIM_INDEX'));
});

test('ignores a sim record bound to a non-Jig bone', () => {
  const records = JIG_BONES.map((bone, index) => {
    const boneIndex = index === 0 ? NAMES.indexOf('J_Root') + 1 : NAMES.indexOf(bone) + 1;
    return buildSimRecord(index, boneIndex, RECORD_FLOATS[index]);
  });
  const references = JIG_BONES.map((bone) => NAMES.indexOf(bone));
  const result = validateBuffer(buildMcd({ names: NAMES, records, mbfdReferences: references }));
  assert.equal(result.ok, false);
  assert.equal(result.simStream.recordsFound, 8);
  assert.ok(result.errors.some((entry) => entry.code === 'E_SIM_BONE'));
});

test('warns when the MBfD stream does not reference a Jig bone', () => {
  const records = JIG_BONES.map((bone, index) => buildSimRecord(index, NAMES.indexOf(bone) + 1, RECORD_FLOATS[index]));
  const references = JIG_BONES.filter((bone) => bone !== 'H_Quad_Jig_R').map((bone) => NAMES.indexOf(bone));
  const result = validateBuffer(buildMcd({ names: NAMES, records, mbfdReferences: references }));
  assert.equal(result.ok, true);
  assert.ok(result.warnings.some((entry) => entry.code === 'W_MBFD_JIG'));
  assert.equal(result.mbfd.references.H_Quad_Jig_R, 0);
});

test('warns when the MBfD stream is absent', () => {
  const records = JIG_BONES.map((bone, index) => buildSimRecord(index, NAMES.indexOf(bone) + 1, RECORD_FLOATS[index]));
  const payload = Buffer.concat([buildNameTable(NAMES), ...records]);
  const header = Buffer.alloc(16);
  header.write('MCD!', 0, 'latin1');
  header.writeUInt32LE(4, 4);
  header.writeUInt32LE(payload.length, 8);
  header.write('MDL!', 12, 'latin1');
  const result = validateBuffer(Buffer.concat([header, payload]));
  assert.equal(result.ok, true);
  assert.ok(result.warnings.some((entry) => entry.code === 'W_MBFD'));
});

// Optional real-file check. Skips cleanly when the env var is unset.
const ADDONS = process.env.AURORA_ADDONS_INPUT;
const REAL_PACK = ADDONS
  ? path.join(ADDONS, 'TRIBUTE JiggleForce Required Files', 'TRIBUTE JiggleForce Required Files', 'BakeMe', 'Characters', '1031_Nikkita_Lyons', '1031_Default_Attire', '1031_Attire.mcd')
  : null;

test('validates a real pack file when AURORA_ADDONS_INPUT is set', { skip: REAL_PACK === null }, () => {
  const result = validateFile(REAL_PACK);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.simStream.recordsFound, 9);
  for (const bone of JIG_BONES) {
    assert.ok(result.mbfd.references[bone] > 0, `${bone} not referenced`);
  }
});
