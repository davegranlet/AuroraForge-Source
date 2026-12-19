'use strict';

// Aurora Forge - read-only reader for WWE .inst audience/crowd layout files.
//
// Established from the 98 native .inst files in the v116 reference extraction:
//
//   0x00  "INST"
//   0x04  u32 version (observed 4)
//   0x08  chunk stream, each: 4-byte id | u32 size | payload
//         observed ids: TEXT (string table), INST (instance records),
//         GRP! (group table), END! (zero-size terminator)
//         the chunk sizes end exactly at the file size
//
//   TEXT payload: u32 count | u32 offsets (relative to the string data) |
//                 NUL-terminated strings
//
// The record layout inside the INST and GRP! chunks is NOT established, so
// this reader reports the chunk table, the string table, and observable payload
// evidence only. It never claims field meanings and has no writer.

const CHUNK_HEADER_BYTES = 8;
const MAX_CHUNKS = 64;
const MAX_STRINGS = 100000;

function readChunks(buffer) {
  const chunks = [];
  const errors = [];
  let offset = 8;
  if (buffer.length < 8) {
    return { chunks, errors: ['file is shorter than the 8-byte header'], endOffset: buffer.length };
  }
  while (offset + CHUNK_HEADER_BYTES <= buffer.length) {
    const id = buffer.toString('latin1', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const payloadOffset = offset + CHUNK_HEADER_BYTES;
    if (payloadOffset + size > buffer.length) {
      errors.push(`chunk ${id} at 0x${offset.toString(16)} declares ${size} bytes, which does not fit the file`);
      break;
    }
    chunks.push({ id, offset, size, payloadOffset, payloadBytes: size });
    offset = payloadOffset + size;
    if (chunks.length >= MAX_CHUNKS) {
      errors.push(`chunk limit ${MAX_CHUNKS} reached`);
      break;
    }
  }
  if (!errors.length && offset !== buffer.length) {
    errors.push(`chunks end at 0x${offset.toString(16)} but the file is 0x${buffer.length.toString(16)} bytes`);
  }
  return { chunks, errors, endOffset: offset };
}

function readStringTable(buffer, chunk) {
  const table = { count: 0, strings: [], errors: [] };
  if (!chunk || chunk.size < 4) {
    table.errors.push('TEXT chunk is too small for a string table');
    return table;
  }
  const base = chunk.payloadOffset;
  const count = buffer.readUInt32LE(base);
  table.count = count;
  if (count > MAX_STRINGS || base + 4 + count * 4 > chunk.payloadOffset + chunk.size) {
    table.errors.push(`TEXT chunk declares ${count} strings, which does not fit the chunk`);
    return table;
  }
  const stringBase = base + 4 + count * 4;
  const limit = chunk.payloadOffset + chunk.size;
  for (let index = 0; index < count; index += 1) {
    const relative = buffer.readUInt32LE(base + 4 + index * 4);
    const at = stringBase + relative;
    if (at < stringBase || at >= limit) {
      table.errors.push(`string ${index} offset ${relative} points outside the TEXT chunk`);
      table.strings.push(null);
      continue;
    }
    let end = at;
    while (end < limit && buffer[end] !== 0) end += 1;
    table.strings.push(buffer.toString('latin1', at, end));
  }
  return table;
}

function floatRuns(buffer, start, end, minimum = 4) {
  const runs = [];
  let runStart = -1;
  let length = 0;
  for (let offset = start; offset + 4 <= end; offset += 4) {
    const value = buffer.readFloatLE(offset);
    const usable = Number.isFinite(value) && Math.abs(value) > 1e-6 && Math.abs(value) < 1e7;
    if (usable) {
      if (runStart < 0) runStart = offset;
      length += 1;
      continue;
    }
    if (length >= minimum) runs.push({ offset: runStart, count: length });
    runStart = -1;
    length = 0;
  }
  if (length >= minimum) runs.push({ offset: runStart, count: length });
  return runs;
}

function inspect(buffer, options = {}) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer || []);
  const report = {
    schema: 'aurora-forge-inst/v1',
    bytes: buffer.length,
    valid: false,
    errors: [],
    magic: null,
    version: null,
    chunks: [],
    strings: [],
    records: null,
    groups: null,
    notes: ['Chunk stream, string table, and terminator are established. The record layout inside the INST and GRP! chunks is not established, so no field meanings are claimed.']
  };
  if (options.filename) report.filename = String(options.filename);
  if (buffer.length < 8) {
    report.errors.push('file is shorter than the 8-byte header');
    return report;
  }
  report.magic = buffer.toString('latin1', 0, 4);
  report.version = buffer.readUInt32LE(4);
  if (report.magic !== 'INST') report.errors.push(`magic is ${JSON.stringify(report.magic)}, expected "INST"`);
  if (report.version !== 4) report.errors.push(`version is ${report.version}, expected 4`);

  const walked = readChunks(buffer);
  report.chunks = walked.chunks.map((chunk) => ({ id: chunk.id, offset: chunk.offset, size: chunk.size, payloadOffset: chunk.payloadOffset, payloadBytes: chunk.payloadBytes }));
  report.errors.push(...walked.errors);
  if (!walked.chunks.some((chunk) => chunk.id === 'END!')) report.errors.push('no END! terminator chunk was found');
  const text = walked.chunks.find((chunk) => chunk.id === 'TEXT');
  if (!text) {
    report.errors.push('no TEXT chunk was found');
  } else {
    const table = readStringTable(buffer, text);
    report.strings = table.strings;
    report.errors.push(...table.errors.map((error) => `TEXT: ${error}`));
    report.stringCount = table.count;
  }
  const records = walked.chunks.find((chunk) => chunk.id === 'INST');
  if (records) {
    const runs = floatRuns(buffer, records.payloadOffset, records.payloadOffset + records.size);
    report.records = {
      offset: records.offset,
      size: records.size,
      firstWord: records.size >= 4 ? buffer.readUInt32LE(records.payloadOffset) : null,
      floatRuns: runs.length,
      longestFloatRun: runs.reduce((best, run) => Math.max(best, run.count), 0),
      evenlyDivisibleByFirstWord: records.size >= 4 && buffer.readUInt32LE(records.payloadOffset) > 0 && records.size % buffer.readUInt32LE(records.payloadOffset) === 0
    };
  }
  const groups = walked.chunks.find((chunk) => chunk.id === 'GRP!');
  if (groups && groups.size >= 4) {
    const count = buffer.readUInt32LE(groups.payloadOffset);
    const entryBytes = count > 0 && (groups.size - 4) % count === 0 ? (groups.size - 4) / count : null;
    report.groups = {
      offset: groups.offset,
      size: groups.size,
      firstWord: count,
      entryBytes,
      matchesStringCount: report.stringCount === undefined ? null : count === report.stringCount,
      entries: []
    };
    if (entryBytes === 16) {
      const base = groups.payloadOffset + 4;
      for (let index = 0; index < count; index += 1) {
        const at = base + index * 16;
        report.groups.entries.push({
          index,
          words: [0, 1, 2, 3].map((word) => buffer.readUInt32LE(at + word * 4))
        });
      }
      const ranges = [0, 1, 2, 3].map((word) => {
        const values = report.groups.entries.map((entry) => entry.words[word]);
        return { word, min: Math.min(...values), max: Math.max(...values) };
      });
      report.groups.wordRanges = ranges;
    }
  }
  report.valid = report.errors.length === 0;
  return report;
}

module.exports = { inspect, readChunks, readStringTable };
