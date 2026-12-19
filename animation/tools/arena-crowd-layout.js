#!/usr/bin/env node
'use strict';

// Aurora Forge - read-only reader for the arena/stadium crowd layout family
// (.inst). This decodes the full file: chunk envelope, group/name table, and
// the per-member placement records.
//
// Layout established from the 98 native .inst files in the v116 reference
// extraction (all 98 decode with every check below passing):
//
//   header
//     0x00  char[4]  "INST"
//     0x04  u32      version (4 in all 98 files)
//     0x08  chunk stream, repeated until EOF:
//              char[4] id | u32 size | size bytes of payload
//           ids: TEXT (name table), INST (member records), GRP! (group table),
//           END! (zero-size terminator). END! is always last and the stream
//           ends exactly at the file size.
//
//   TEXT payload
//     u32   count
//     u32   offsets[count]        relative to the string data start
//     char  strings[count]        NUL-terminated, latin1
//     pad   zero bytes so the payload size is a multiple of 4
//     String data starts at payload + 4 + count*4. Offset[0] is 0 in the corpus.
//
//   INST payload
//     u32   count                 number of member records
//     record[count]               exactly 48 bytes each in all 98 files
//       48 bytes = 12 x float32 = a 3x4 row-major affine transform
//                 [ r00 r01 r02 tx ]
//                 [ r10 r11 r12 ty ]
//                 [ r20 r21 r22 tz ]
//       The 3x3 block is a proper rotation: across 303,072 real records the
//       maximum orthonormality error is 1.17e-6 and the determinant stays in
//       [0.999999, 1.000001]. Translation is the member position; observed
//       magnitudes are in the thousands (world units, scale not proven).
//       A 64-byte (16-float, 4x4) record is handled defensively but has never
//       been observed in the corpus.
//
//   GRP! payload
//     u32   count                 number of groups (== TEXT string count)
//     entry[count]                exactly 16 bytes each
//       u32 memberStart           cumulative index into the INST record array
//                                 (entry[0] == 0; entry[i] == entry[i-1].count
//                                 + entry[i-1].memberStart)
//       u32 memberCount
//       u32 groupIndex            always equal to the entry position
//       u32 animId                small enum; observed values 0,1,2,3,4,5,15
//
// Every read is bounds-checked; malformed input throws instead of guessing.
// This module never writes anything.

const fs = require('node:fs');

const MAGIC = 'INST';
const SUPPORTED_VERSIONS = [4];
const CHUNK_HEADER_BYTES = 8;
const GROUP_ENTRY_BYTES = 16;
const RECORD_BYTES_3X4 = 48; // 12 floats, observed
const RECORD_BYTES_4X4 = 64; // 16 floats, never observed, handled defensively
const MAX_CHUNKS = 16;
const MAX_GROUPS = 1 << 20;
const MAX_MEMBERS = 1 << 24;
const MAX_NAME_BYTES = 4096;
const CORPUS_CHUNK_ORDER = 'TEXT,INST,GRP!,END!';

function invalid(message) {
  const error = new Error(message);
  error.code = 'ARENA_CROWD_LAYOUT_INVALID';
  return error;
}

function ensureWithin(buffer, offset, bytes, what) {
  if (!Number.isInteger(offset) || !Number.isInteger(bytes) || offset < 0 || bytes < 0 || offset + bytes > buffer.length) {
    throw invalid(`${what} needs bytes ${offset}..${offset + bytes} but the buffer is ${buffer.length} bytes`);
  }
}

function readChunkTable(buffer) {
  const chunks = [];
  if (buffer.length < 8) throw invalid(`file is ${buffer.length} bytes, shorter than the 8-byte INST header`);
  const magic = buffer.toString('latin1', 0, 4);
  if (magic !== MAGIC) throw invalid(`magic is ${JSON.stringify(magic)}, expected ${JSON.stringify(MAGIC)}`);
  const version = buffer.readUInt32LE(4);

  let offset = 8;
  while (offset < buffer.length) {
    ensureWithin(buffer, offset, CHUNK_HEADER_BYTES, `chunk header at 0x${offset.toString(16)}`);
    const id = buffer.toString('latin1', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    ensureWithin(buffer, offset + CHUNK_HEADER_BYTES, size, `chunk ${JSON.stringify(id)} at 0x${offset.toString(16)}`);
    chunks.push({ id, offset, size, payloadOffset: offset + CHUNK_HEADER_BYTES });
    offset += CHUNK_HEADER_BYTES + size;
    if (chunks.length > MAX_CHUNKS) throw invalid(`more than ${MAX_CHUNKS} chunks; refusing to walk further`);
  }
  if (offset !== buffer.length) {
    throw invalid(`chunk stream ends at 0x${offset.toString(16)} but the file is ${buffer.length} (0x${buffer.length.toString(16)}) bytes`);
  }
  const end = chunks[chunks.length - 1];
  if (!end || end.id !== 'END!') throw invalid(`last chunk is ${end ? JSON.stringify(end.id) : 'missing'}, expected "END!"`);
  if (end.size !== 0) throw invalid(`END! chunk declares ${end.size} bytes, expected 0`);

  const byId = new Map();
  for (const chunk of chunks) {
    if (byId.has(chunk.id)) throw invalid(`duplicate ${JSON.stringify(chunk.id)} chunk at 0x${chunk.offset.toString(16)}`);
    byId.set(chunk.id, chunk);
  }
  for (const id of ['TEXT', 'INST', 'GRP!']) {
    if (!byId.has(id)) throw invalid(`no ${JSON.stringify(id)} chunk was found`);
  }
  return { version, chunks, byId };
}

function readNameTable(buffer, chunk) {
  const warnings = [];
  if (chunk.size < 4) throw invalid(`TEXT chunk is ${chunk.size} bytes, too small for its u32 count`);
  const payloadOffset = chunk.payloadOffset;
  const limit = payloadOffset + chunk.size;
  const count = buffer.readUInt32LE(payloadOffset);
  if (count > MAX_GROUPS) throw invalid(`TEXT declares ${count} strings, above the ${MAX_GROUPS} limit`);
  const tableBytes = count * 4;
  if (payloadOffset + 4 + tableBytes > limit) throw invalid(`TEXT declares ${count} string offsets, which do not fit the ${chunk.size}-byte chunk`);
  const stringBase = payloadOffset + 4 + tableBytes;

  const strings = [];
  let usedEnd = 4 + tableBytes;
  for (let index = 0; index < count; index += 1) {
    const relative = buffer.readUInt32LE(payloadOffset + 4 + index * 4);
    const at = stringBase + relative;
    if (at < stringBase || at >= limit) {
      throw invalid(`TEXT string ${index} offset ${relative} points outside the chunk's string data`);
    }
    let end = at;
    while (end < limit && buffer[end] !== 0) end += 1;
    if (end >= limit) throw invalid(`TEXT string ${index} at relative ${relative} is not NUL-terminated inside the chunk`);
    const text = buffer.toString('latin1', at, end);
    if (text.length > MAX_NAME_BYTES) throw invalid(`TEXT string ${index} is ${text.length} bytes, above the ${MAX_NAME_BYTES} limit`);
    if (text.length === 0) warnings.push(`TEXT string ${index} is empty`);
    strings.push(text);
    usedEnd = Math.max(usedEnd, at - payloadOffset + text.length + 1);
  }
  if (usedEnd < chunk.size) {
    for (let at = payloadOffset + usedEnd; at < limit; at += 1) {
      if (buffer[at] !== 0) {
        warnings.push(`TEXT has ${chunk.size - usedEnd} trailing bytes after the last string and they are not all zero`);
        break;
      }
    }
  }
  return { count, strings, warnings };
}

function readGroupTable(buffer, chunk, warnings) {
  if (chunk.size < 4) throw invalid(`GRP! chunk is ${chunk.size} bytes, too small for its u32 count`);
  const payloadOffset = chunk.payloadOffset;
  const count = buffer.readUInt32LE(payloadOffset);
  if (count > MAX_GROUPS) throw invalid(`GRP! declares ${count} groups, above the ${MAX_GROUPS} limit`);
  if (count === 0) {
    if (chunk.size !== 4) throw invalid(`GRP! declares 0 groups but carries ${chunk.size} bytes`);
    warnings.push('layout has no groups');
    return [];
  }
  const bodyBytes = chunk.size - 4;
  if (bodyBytes % count !== 0) throw invalid(`GRP! body ${bodyBytes} bytes is not divisible by ${count} groups`);
  const entryBytes = bodyBytes / count;
  if (entryBytes !== GROUP_ENTRY_BYTES) throw invalid(`GRP! entries are ${entryBytes} bytes, expected ${GROUP_ENTRY_BYTES}`);

  const groups = [];
  let expectedStart = 0;
  for (let index = 0; index < count; index += 1) {
    const at = payloadOffset + 4 + index * entryBytes;
    const memberStart = buffer.readUInt32LE(at);
    const memberCount = buffer.readUInt32LE(at + 4);
    const groupIndex = buffer.readUInt32LE(at + 8);
    const animId = buffer.readUInt32LE(at + 12);
    if (groupIndex !== index) throw invalid(`GRP! entry ${index} declares groupIndex ${groupIndex}`);
    if (memberStart !== expectedStart) throw invalid(`GRP! entry ${index} declares memberStart ${memberStart}, expected the cumulative ${expectedStart}`);
    groups.push({ index, memberStart, memberCount, animId });
    expectedStart += memberCount;
  }
  return groups;
}

function readMembers(buffer, chunk, groups, warnings) {
  if (chunk.size < 4) throw invalid(`INST chunk is ${chunk.size} bytes, too small for its u32 count`);
  const payloadOffset = chunk.payloadOffset;
  const count = buffer.readUInt32LE(payloadOffset);
  if (count > MAX_MEMBERS) throw invalid(`INST declares ${count} members, above the ${MAX_MEMBERS} limit`);
  const bodyBytes = chunk.size - 4;

  let stride = RECORD_BYTES_3X4;
  if (count === 0) {
    if (bodyBytes !== 0) throw invalid(`INST declares 0 members but carries ${bodyBytes} bytes of records`);
  } else {
    if (bodyBytes % count !== 0) throw invalid(`INST body ${bodyBytes} bytes is not divisible by ${count} members`);
    stride = bodyBytes / count;
    if (stride !== RECORD_BYTES_3X4 && stride !== RECORD_BYTES_4X4) {
      throw invalid(`INST records are ${stride} bytes; this reader only understands ${RECORD_BYTES_3X4} (12 floats) and ${RECORD_BYTES_4X4} (16 floats)`);
    }
    if (stride === RECORD_BYTES_4X4) warnings.push('INST records are 64 bytes (16 floats); the last 4 floats are unestablished and are returned as part of the matrix');
  }

  let expected = 0;
  for (const group of groups) expected += group.memberCount;
  if (expected !== count) throw invalid(`GRP! group member counts total ${expected} but INST declares ${count} records`);

  const floatCount = stride / 4;
  const records = new Array(count);
  const recordBase = payloadOffset + 4;
  for (let index = 0; index < count; index += 1) {
    const at = recordBase + index * stride;
    const matrix = new Array(floatCount);
    for (let k = 0; k < floatCount; k += 1) matrix[k] = buffer.readFloatLE(at + k * 4);
    records[index] = { matrix, flags: null };
  }
  return { records, stride };
}

function parseCrowdLayout(buffer, options = {}) {
  if (!Buffer.isBuffer(buffer)) {
    if (buffer instanceof Uint8Array) buffer = Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    else throw invalid('parseCrowdLayout expects a Buffer');
  }
  const { version, chunks, byId } = readChunkTable(buffer);
  if (!SUPPORTED_VERSIONS.includes(version)) {
    throw invalid(`INST version is ${version}; this reader only knows version ${SUPPORTED_VERSIONS.join('/')}`);
  }
  const warnings = [];
  const order = chunks.map((chunk) => chunk.id).join(',');
  if (order !== CORPUS_CHUNK_ORDER) warnings.push(`chunk order is ${order}, while all 98 corpus files use ${CORPUS_CHUNK_ORDER}`);

  const text = readNameTable(buffer, byId.get('TEXT'));
  warnings.push(...text.warnings);
  const groupRows = readGroupTable(buffer, byId.get('GRP!'), warnings);
  if (text.count !== groupRows.length) {
    throw invalid(`TEXT declares ${text.count} names but GRP! declares ${groupRows.length} groups`);
  }
  const inst = readMembers(buffer, byId.get('INST'), groupRows, warnings);

  const groups = groupRows.map((row) => {
    const members = inst.records.slice(row.memberStart, row.memberStart + row.memberCount);
    return {
      name: text.strings[row.index],
      animId: row.animId,
      count: row.memberCount,
      members,
    };
  });

  const layout = {
    version,
    bytes: buffer.length,
    groups,
    warnings,
  };
  if (options.source) layout.source = String(options.source);
  return layout;
}

function readCrowdLayout(filePath) {
  if (typeof filePath !== 'string' || filePath.length === 0) throw invalid('readCrowdLayout expects a file path');
  let buffer;
  try {
    buffer = fs.readFileSync(filePath);
  } catch (error) {
    throw invalid(`cannot read ${filePath}: ${error.message}`);
  }
  return parseCrowdLayout(buffer, { source: filePath });
}

function summarizeCrowdLayout(layout) {
  if (!layout || !Array.isArray(layout.groups)) throw invalid('summarizeCrowdLayout expects the object returned by readCrowdLayout');
  const animIds = new Map();
  const names = new Set();
  const strideHistogram = new Map();
  let members = 0;
  let nonFinite = 0;
  let orthonormalMaxError = 0;
  let determinantMin = Infinity;
  let determinantMax = -Infinity;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];

  for (const group of layout.groups) {
    const bucket = animIds.get(group.animId) || { animId: group.animId, groups: 0, members: 0 };
    bucket.groups += 1;
    bucket.members += group.count;
    animIds.set(group.animId, bucket);
    names.add(group.name);
    for (const member of group.members) {
      members += 1;
      const m = member.matrix;
      strideHistogram.set(m.length, (strideHistogram.get(m.length) || 0) + 1);
      if (m.length < 12 || m.some((value) => !Number.isFinite(value))) {
        nonFinite += 1;
        continue;
      }
      const rows = [m.slice(0, 3), m.slice(4, 7), m.slice(8, 11)];
      for (let a = 0; a < 3; a += 1) {
        for (let c = 0; c < 3; c += 1) {
          const dot = rows[a][0] * rows[c][0] + rows[a][1] * rows[c][1] + rows[a][2] * rows[c][2];
          orthonormalMaxError = Math.max(orthonormalMaxError, Math.abs(dot - (a === c ? 1 : 0)));
        }
      }
      const determinant = rows[0][0] * (rows[1][1] * rows[2][2] - rows[1][2] * rows[2][1])
        - rows[0][1] * (rows[1][0] * rows[2][2] - rows[1][2] * rows[2][0])
        + rows[0][2] * (rows[1][0] * rows[2][1] - rows[1][1] * rows[2][0]);
      determinantMin = Math.min(determinantMin, determinant);
      determinantMax = Math.max(determinantMax, determinant);
      const translation = [m[3], m[7], m[11]];
      for (let k = 0; k < 3; k += 1) {
        min[k] = Math.min(min[k], translation[k]);
        max[k] = Math.max(max[k], translation[k]);
      }
    }
  }

  return {
    version: layout.version,
    bytes: layout.bytes,
    groups: layout.groups.length,
    members,
    animIds: [...animIds.values()].sort((a, b) => a.animId - b.animId),
    names: {
      distinct: names.size,
      sameOrderAsGroups: names.size === layout.groups.length,
      sample: layout.groups.slice(0, 5).map((group) => group.name),
    },
    matrixFloats: [...strideHistogram.entries()].sort((a, b) => a[0] - b[0]).map(([floats, count]) => ({ floats, members: count })),
    transform: {
      nonFiniteMembers: nonFinite,
      orthonormalMaxError,
      determinantMin,
      determinantMax,
    },
    translationBounds: members === 0 ? null : { min, max },
    warnings: layout.warnings.slice(),
  };
}

module.exports = {
  readCrowdLayout,
  parseCrowdLayout,
  summarizeCrowdLayout,
  constants: {
    MAGIC,
    SUPPORTED_VERSIONS,
    CHUNK_HEADER_BYTES,
    GROUP_ENTRY_BYTES,
    RECORD_BYTES_3X4,
    RECORD_BYTES_4X4,
    CORPUS_CHUNK_ORDER,
  },
};

if (require.main === module) {
  const [command, file] = process.argv.slice(2);
  const usage = 'usage: node arena-crowd-layout.js inspect <file.inst> | groups <file.inst>';
  try {
    if (!command || !file) {
      console.error(usage);
      process.exit(2);
    }
    const layout = readCrowdLayout(file);
    if (command === 'inspect') {
      console.log(JSON.stringify(summarizeCrowdLayout(layout), null, 2));
    } else if (command === 'groups') {
      for (const group of layout.groups) {
        console.log(`${group.animId}\t${group.count}\t${group.name}`);
      }
    } else {
      console.error(usage);
      process.exit(2);
    }
    for (const warning of layout.warnings) console.error(`warning: ${warning}`);
  } catch (error) {
    console.error(`error: ${error.message}`);
    process.exit(1);
  }
}
