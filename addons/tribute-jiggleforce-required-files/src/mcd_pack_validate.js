#!/usr/bin/env node
'use strict';
// Aurora Forge — JiggleForce MCD content-pack validator.
//
// The JiggleForce plug-in (addons/tribute-jiggleforce-v1-2) does not read the
// `.mcd` pack at runtime: it drives the game's in-memory simulated-parameter
// records. The `.mcd` files are content. This validator checks that a user's
// own MCD pack is compatible with that contract:
//
//   1. container   — MCD! version 4, valid MDL! chunk envelope;
//   2. name table  — the nine Jig bones are present;
//   3. sim stream  — nine 65-byte simulated-parameter records, indices 0..8,
//                    each bound to a distinct Jig bone, expected float layout;
//   4. skinning    — the MBfD mesh buffer references the Jig bones, so the
//                    plug-in's forced bones actually move vertices.
//
// Read-only. Never writes, moves or renames the input. Reuses no code from the
// reference add-on; the layout below was measured from the files and from the
// game-side record model documented in addons/tribute-jiggleforce-v1-2/SPEC.md.

const fs = require('node:fs');

const SCHEMA = 'aurora-forge/jiggleforce-mcd-pack/v1';

// The nine simulated bones, in the plug-in's parameter order (ids 0..8).
const JIG_BONES = [
  'H_Gut_Jig_C', 'H_Gut_Jig_L', 'H_Gut_Jig_R',
  'H_Lat_Jig_L', 'H_Lat_Jig_R',
  'H_Pec_Jig_L', 'H_Pec_Jig_R',
  'H_Quad_Jig_L', 'H_Quad_Jig_R',
];

// Simulated-parameter record (measured, 65 bytes):
//   u32  index            0..8
//   u8   unknown[8]       observed zero on every record sampled
//   f32  blend            observed 0.8 on every record sampled
//   f32  gain             per-bone tuned value
//   f32  damping
//   f32  stiffness
//   f32  limit
//   f32  reserved
//   u16  boneNameIndex    1-based into the TEXT name table
//   u16  parentNameIndex  1-based into the TEXT name table
//   f32  tail[6]          observed rest offset / rotation
//   u8   trailing         observed 0..192, semantics not established
const RECORD_BYTES = 65;
const RECORD_INDEX_MAX = 8;
const RECORD_BLEND = 0.8;

function fail(result, code, message) {
  result.errors.push({ code, message });
}

function warn(result, code, message) {
  result.warnings.push({ code, message });
}

function info(result, message) {
  result.info.push(message);
}

// --- container -------------------------------------------------------------

function checkContainer(buffer, result) {
  if (buffer.length < 16) {
    fail(result, 'E_CONTAINER_SIZE', `file is ${buffer.length} bytes; an MCD container is at least 16`);
    return false;
  }
  const magic = buffer.toString('latin1', 0, 4);
  if (magic !== 'MCD!') {
    fail(result, 'E_CONTAINER_MAGIC', `magic is ${JSON.stringify(magic)}, expected "MCD!"`);
    return false;
  }
  const version = buffer.readUInt32LE(4);
  if (version !== 4) {
    fail(result, 'E_CONTAINER_VERSION', `version is ${version}, expected 4`);
  }
  // First chunk header: u32 size, u32 tag.
  const size = buffer.readUInt32LE(8);
  const tag = buffer.toString('latin1', 12, 16);
  if (tag !== 'MDL!') {
    fail(result, 'E_CONTAINER_CHUNK', `first chunk tag is ${JSON.stringify(tag)}, expected "MDL!"`);
    return false;
  }
  if (size === 0 || size > buffer.length - 16) {
    fail(result, 'E_CONTAINER_SIZE', `first chunk size ${size} is outside the file (${buffer.length} bytes)`);
    return false;
  }
  result.container = { magic, version, chunkTag: tag, chunkSize: size };
  info(result, `container MCD! v${version}, MDL! chunk ${size} bytes`);
  return true;
}

// --- TEXT name table -------------------------------------------------------

function readNameTable(buffer, result) {
  const needle = Buffer.from('TEXT', 'latin1');
  const tagAt = buffer.indexOf(needle);
  if (tagAt < 0) {
    fail(result, 'E_NAME_TABLE', 'no TEXT name table found');
    return null;
  }
  const count = buffer.readUInt32LE(tagAt + 8);
  if (count === 0 || count > 100000) {
    fail(result, 'E_NAME_TABLE', `TEXT count ${count} is out of range`);
    return null;
  }
  const offsetBase = tagAt + 12;
  const stringBase = offsetBase + count * 4;
  if (stringBase > buffer.length) {
    fail(result, 'E_NAME_TABLE', `TEXT string data starts at ${stringBase}, past end of file`);
    return null;
  }
  const names = new Array(count);
  for (let i = 0; i < count; i += 1) {
    const offset = buffer.readUInt32LE(offsetBase + i * 4);
    const start = stringBase + offset;
    if (start >= buffer.length) {
      fail(result, 'E_NAME_TABLE', `name ${i} offset ${offset} resolves past end of file`);
      return null;
    }
    let end = start;
    while (end < buffer.length && buffer[end] !== 0 && end - start < 256) end += 1;
    names[i] = buffer.toString('latin1', start, end);
  }
  result.nameTable = { tagOffset: tagAt, count };
  info(result, `name table: ${count} names`);
  return names;
}

// --- Jig bone set ----------------------------------------------------------

function checkJigBones(names, result) {
  const missing = JIG_BONES.filter((bone) => !names.includes(bone));
  if (missing.length > 0) {
    fail(result, 'E_JIG_BONES', `missing Jig bones: ${missing.join(', ')}`);
  }
  const indices = new Map();
  for (const bone of JIG_BONES) {
    indices.set(bone, names.indexOf(bone));
  }
  result.jigBones = Object.fromEntries(indices);
  info(result, `Jig bones present: ${JIG_BONES.length - missing.length}/${JIG_BONES.length}`);
  return missing.length === 0;
}

// --- simulated-parameter stream -------------------------------------------

function scanSimRecords(buffer, names, result) {
  const records = [];
  const needle = Buffer.alloc(4);
  needle.writeFloatLE(RECORD_BLEND, 0);
  let position = 0;
  while (position + RECORD_BYTES <= buffer.length) {
    const at = buffer.indexOf(needle, position);
    if (at < 0) break;
    position = at + 1;
    const start = at - 12;
    if (start < 0) continue;
    const index = buffer.readUInt32LE(start);
    if (index > RECORD_INDEX_MAX) continue;
    // The eight unknown bytes were zero on every sampled record; require it
    // so the scan does not lock onto unrelated float data.
    let zero = true;
    for (let k = 4; k < 12; k += 1) {
      if (buffer[start + k] !== 0) { zero = false; break; }
    }
    if (!zero) continue;
    const boneIndex = buffer.readUInt16LE(start + 36);
    if (boneIndex < 1 || boneIndex > names.length) continue;
    const boneName = names[boneIndex - 1];
    if (!JIG_BONES.includes(boneName)) continue;
    const floats = [];
    for (let k = 0; k < 6; k += 1) floats.push(buffer.readFloatLE(start + 12 + k * 4));
    const parentIndex = buffer.readUInt16LE(start + 38);
    const parentName = (parentIndex >= 1 && parentIndex <= names.length) ? names[parentIndex - 1] : null;
    records.push({
      offset: start,
      index,
      boneIndex,
      boneName,
      parentIndex,
      parentName,
      floats,
      gain: floats[1],
    });
  }

  result.simStream = {
    recordsFound: records.length,
    records: records.map((record) => ({
      offset: record.offset,
      index: record.index,
      bone: record.boneName,
      parent: record.parentName,
      blend: record.floats[0],
      gain: record.floats[1],
      damping: record.floats[2],
      stiffness: record.floats[3],
      limit: record.floats[4],
      reserved: record.floats[5],
    })),
  };

  const indices = records.map((record) => record.index);
  const bones = records.map((record) => record.boneName);
  const duplicateIndices = indices.filter((value, i) => indices.indexOf(value) !== i);
  const duplicateBones = bones.filter((value, i) => bones.indexOf(value) !== i);

  if (records.length !== JIG_BONES.length) {
    fail(result, 'E_SIM_COUNT', `sim stream has ${records.length} records, expected ${JIG_BONES.length}`);
  }
  if (duplicateIndices.length > 0) {
    fail(result, 'E_SIM_INDEX', `duplicate sim indices: ${[...new Set(duplicateIndices)].join(', ')}`);
  }
  if (duplicateBones.length > 0) {
    fail(result, 'E_SIM_BONE', `sim records bind duplicate bones: ${[...new Set(duplicateBones)].join(', ')}`);
  }
  const missingIndices = [];
  for (let i = 0; i <= RECORD_INDEX_MAX; i += 1) {
    if (!indices.includes(i)) missingIndices.push(i);
  }
  if (missingIndices.length > 0) {
    fail(result, 'E_SIM_INDEX', `missing sim indices: ${missingIndices.join(', ')}`);
  }
  const bound = new Set(bones);
  const unbound = JIG_BONES.filter((bone) => !bound.has(bone));
  if (unbound.length > 0) {
    fail(result, 'E_SIM_BONE', `sim stream does not bind: ${unbound.join(', ')}`);
  }
  const badBlend = records.filter((record) => Math.abs(record.floats[0] - RECORD_BLEND) > 0.001);
  if (badBlend.length > 0) {
    warn(result, 'W_SIM_BLEND', `${badBlend.length} record(s) do not start with the observed blend ${RECORD_BLEND}`);
  }
  const badGain = records.filter((record) => !Number.isFinite(record.gain) || record.gain < 0 || record.gain > 1000);
  if (badGain.length > 0) {
    warn(result, 'W_SIM_GAIN', `${badGain.length} record(s) have a gain outside 0..1000`);
  }
  if (records.length > 0 && result.errors.length === 0) {
    info(result, `sim stream: ${records.length} records, indices 0..${RECORD_INDEX_MAX}, all nine Jig bones bound`);
  }
  return records;
}

// --- MBfD skinning ---------------------------------------------------------

function scanMbfd(buffer, names, result) {
  const needle = Buffer.from('MBfD', 'latin1');
  const tagAt = buffer.indexOf(needle);
  if (tagAt < 0) {
    warn(result, 'W_MBFD', 'no MBfD mesh-buffer stream found; skinning cannot be checked');
    return null;
  }
  const size = buffer.readUInt32LE(tagAt + 4);
  const start = tagAt + 8;
  const end = Math.min(buffer.length, start + size);
  if (size === 0 || end <= start) {
    warn(result, 'W_MBFD', `MBfD stream size ${size} is empty or out of range`);
    return null;
  }
  const jigIndices = new Set();
  for (const bone of JIG_BONES) {
    const index = names.indexOf(bone);
    if (index >= 0) jigIndices.add(index);
  }
  const counts = new Map();
  for (let i = start; i + 2 <= end; i += 1) {
    const value = buffer.readUInt16LE(i);
    if (jigIndices.has(value)) counts.set(value, (counts.get(value) || 0) + 1);
  }
  const references = {};
  for (const bone of JIG_BONES) {
    const index = names.indexOf(bone);
    references[bone] = index >= 0 ? (counts.get(index) || 0) : 0;
  }
  result.mbfd = { tagOffset: tagAt, size, references };
  const zero = JIG_BONES.filter((bone) => references[bone] === 0);
  if (zero.length > 0) {
    warn(result, 'W_MBFD_JIG', `MBfD does not reference: ${zero.join(', ')} (the plug-in's effect would be invisible for those bones)`);
  } else {
    info(result, `MBfD references all nine Jig bones (${size} bytes)`);
  }
  return result.mbfd;
}

// --- entry points ----------------------------------------------------------

function validateBuffer(buffer, options = {}) {
  const result = {
    schema: SCHEMA,
    ok: false,
    errors: [],
    warnings: [],
    info: [],
    container: null,
    nameTable: null,
    jigBones: null,
    simStream: null,
    mbfd: null,
  };
  if (!Buffer.isBuffer(buffer)) {
    fail(result, 'E_INPUT', 'input is not a Buffer');
    return result;
  }
  if (!checkContainer(buffer, result)) return result;
  const names = readNameTable(buffer, result);
  if (!names) return result;
  checkJigBones(names, result);
  scanSimRecords(buffer, names, result);
  scanMbfd(buffer, names, result);
  if (!options.requireMbfd && result.mbfd === null) {
    // A missing MBfD is a warning, not an error, so a bare model can still be
    // reported as structurally compatible.
  }
  result.ok = result.errors.length === 0;
  return result;
}

function validateFile(file, options = {}) {
  const result = validateBuffer(fs.readFileSync(file), options);
  result.file = file;
  return result;
}

function formatText(result) {
  const lines = [];
  lines.push(`${result.ok ? 'COMPATIBLE' : 'INCOMPATIBLE'} — ${result.schema}`);
  for (const message of result.info) lines.push(`  note: ${message}`);
  for (const entry of result.warnings) lines.push(`  warn [${entry.code}]: ${entry.message}`);
  for (const entry of result.errors) lines.push(`  ERROR [${entry.code}]: ${entry.message}`);
  if (result.simStream) {
    lines.push(`  sim records: ${result.simStream.recordsFound}`);
    for (const record of result.simStream.records) {
      lines.push(`    ${record.index} ${record.bone} gain=${record.gain.toFixed(3)} damping=${record.damping.toFixed(3)} stiffness=${record.stiffness.toFixed(3)}`);
    }
  }
  if (result.mbfd) {
    lines.push('  MBfD Jig references:');
    for (const [bone, count] of Object.entries(result.mbfd.references)) {
      lines.push(`    ${bone}: ${count}`);
    }
  }
  return lines.join('\n');
}

module.exports = {
  SCHEMA,
  JIG_BONES,
  RECORD_BYTES,
  validateBuffer,
  validateFile,
  formatText,
};

if (require.main === module) {
  const [command, file] = process.argv.slice(2);
  if (command !== 'validate' || !file) {
    console.error('usage: node mcd_pack_validate.js validate <file.mcd> [--json]');
    process.exit(2);
  }
  const json = process.argv.includes('--json');
  let result;
  try {
    result = validateFile(file);
  } catch (error) {
    console.error(`error: ${error.message}`);
    process.exit(1);
  }
  console.log(json ? JSON.stringify(result, null, 2) : formatText(result));
  process.exit(result.ok ? 0 : 1);
}
