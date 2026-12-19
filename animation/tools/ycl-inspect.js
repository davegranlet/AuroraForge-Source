'use strict';

// Aurora Forge - read-only chunk inspector for WWE .ycl collision/link files.
//
// Two independent samples (a 368-byte table link and a 801,792-byte jacket
// link) establish a container layout and nothing more:
//
//   0x00  u32 0
//   0x04  u32 32            header size
//   0x08  u32 file size
//   0x0C  u32 chunk count
//   0x10  zero padding to 0x20
//   0x20  chunk table, contiguous, each 16-byte header followed by payload:
//           u32 type | u32 flags | u32 size | u32 count
//         where size covers the header plus its payload, and the chunks end
//         exactly at the file size.
//
// The layout inside a chunk is NOT established, so this tool reports the chunk
// table plus observable payload evidence (ASCII strings, float runs) and never
// claims field meanings. It is read-only and has no writer.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const INSPECT_SCHEMA = 'aurora-forge-ycl-chunks/v1';
const HEADER_BYTES = 0x20;
const CHUNK_HEADER_BYTES = 16;
const MAX_CHUNKS = 4096;
const MAX_STRINGS = 200;
const MAX_FLOAT_RUNS = 64;
const FLOAT_RUN_MIN = 4;

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

function readHeader(buffer) {
  if (buffer.length < HEADER_BYTES) return null;
  return {
    word0: buffer.readUInt32LE(0),
    headerSize: buffer.readUInt32LE(4),
    fileSize: buffer.readUInt32LE(8),
    chunkCount: buffer.readUInt32LE(12),
    // Bytes 0x10..0x1F are observed but carry no established meaning; they are
    // reported rather than required to be zero.
    word4: buffer.readUInt32LE(16),
    word5: buffer.readUInt32LE(20),
    word6: buffer.readUInt32LE(24),
    word7: buffer.readUInt32LE(28)
  };
}

function asciiStrings(buffer, limit) {
  const found = [];
  let start = -1;
  for (let index = 0; index <= buffer.length; index += 1) {
    const byte = index < buffer.length ? buffer[index] : 0;
    const printable = byte >= 0x20 && byte <= 0x7e;
    if (printable && start < 0) start = index;
    if (!printable && start >= 0) {
      const value = buffer.toString('latin1', start, index).replace(/\0+$/, '');
      if (value.length >= 2) found.push({ offset: start, value });
      start = -1;
      if (found.length >= limit) break;
    }
  }
  return found;
}

function floatRuns(buffer, limit) {
  const runs = [];
  let start = -1;
  let length = 0;
  for (let index = 0; index + 4 <= buffer.length; index += 4) {
    const value = buffer.readFloatLE(index);
    const usable = Number.isFinite(value) && Math.abs(value) > 1e-6 && Math.abs(value) < 1e6;
    if (usable) {
      if (start < 0) start = index;
      length += 1;
      continue;
    }
    if (length >= FLOAT_RUN_MIN) runs.push({ offset: start, count: length });
    start = -1;
    length = 0;
    if (runs.length >= limit) break;
  }
  if (length >= FLOAT_RUN_MIN) runs.push({ offset: start, count: length });
  return runs;
}

function walkChunks(buffer, expectedCount) {
  const chunks = [];
  const errors = [];
  let offset = HEADER_BYTES;
  for (let index = 0; index < expectedCount; index += 1) {
    if (offset + CHUNK_HEADER_BYTES > buffer.length) {
      errors.push(`chunk ${index} at 0x${offset.toString(16)} starts past the end of the file`);
      break;
    }
    const type = buffer.readUInt32LE(offset);
    const flags = buffer.readUInt32LE(offset + 4);
    const size = buffer.readUInt32LE(offset + 8);
    const count = buffer.readUInt32LE(offset + 12);
    const payloadStart = offset + CHUNK_HEADER_BYTES;
    const payloadEnd = offset + size;
    if (size < CHUNK_HEADER_BYTES || payloadEnd > buffer.length) {
      errors.push(`chunk ${index} at 0x${offset.toString(16)} declares size ${size}, which does not fit the file`);
      break;
    }
    const payload = buffer.subarray(payloadStart, payloadEnd);
    chunks.push({
      index,
      offset,
      type,
      flags,
      size,
      count,
      payloadOffset: payloadStart,
      payloadBytes: payload.length,
      strings: asciiStrings(payload, MAX_STRINGS).map((entry) => ({ offset: payloadStart + entry.offset, value: entry.value })),
      floatRuns: floatRuns(payload, MAX_FLOAT_RUNS).map((entry) => ({ offset: payloadStart + entry.offset, count: entry.count }))
    });
    offset = payloadEnd;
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

function inspect(buffer, options = {}) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer || []);
  const report = {
    schema: INSPECT_SCHEMA,
    bytes: buffer.length,
    valid: false,
    errors: [],
    header: null,
    chunks: [],
    chunkTypes: [],
    strings: [],
    notes: [
      'The chunk table and the 0x20-byte file header are established by two independent samples. The layout inside a chunk is not established, so no field meanings are claimed.'
    ]
  };
  if (buffer.length === 0) {
    report.errors.push('YCL input is empty');
    return report;
  }
  if (options.filename) report.filename = String(options.filename);
  const header = readHeader(buffer);
  if (!header) {
    report.errors.push(`file is shorter than the ${HEADER_BYTES}-byte header`);
    return report;
  }
  report.header = header;
  if (header.word0 !== 0) report.errors.push(`header word 0 is ${header.word0}, expected 0`);
  if (header.headerSize !== HEADER_BYTES) report.errors.push(`header size is ${header.headerSize}, expected ${HEADER_BYTES}`);
  if (header.fileSize !== buffer.length) report.errors.push(`header file size ${header.fileSize} does not match the actual ${buffer.length} bytes`);
  if (header.chunkCount < 1 || header.chunkCount > MAX_CHUNKS) report.errors.push(`chunk count ${header.chunkCount} is outside 1..${MAX_CHUNKS}`);
  if (report.errors.length) return report;

  const walked = walkChunks(buffer, header.chunkCount);
  report.chunks = walked.chunks;
  report.errors.push(...walked.errors);
  const types = new Map();
  for (const chunk of walked.chunks) types.set(chunk.type, (types.get(chunk.type) || 0) + 1);
  report.chunkTypes = Array.from(types.entries()).map(([type, count]) => ({ type, count })).sort((a, b) => a.type - b.type);
  report.strings = walked.chunks.flatMap((chunk) => chunk.strings.map((entry) => ({ ...entry, chunk: chunk.index })));
  report.valid = report.errors.length === 0;
  return report;
}

function inspectFile(file) {
  const resolved = path.resolve(String(file || ''));
  const buffer = fs.readFileSync(resolved);
  const report = inspect(buffer, { filename: resolved });
  report.sha256 = sha256(buffer);
  return report;
}

if (require.main === module) {
  const file = process.argv[2];
  if (!file) {
    console.error('Usage: node ycl-inspect.js <file.ycl> [out.json]');
    process.exitCode = 2;
  } else {
    try {
      const report = inspectFile(file);
      const text = JSON.stringify(report, null, 2) + '\n';
      if (process.argv[3]) {
        fs.mkdirSync(path.dirname(path.resolve(process.argv[3])), { recursive: true });
        fs.writeFileSync(path.resolve(process.argv[3]), text, 'utf8');
        console.log(`wrote ${process.argv[3]}`);
      } else {
        process.stdout.write(text);
      }
      process.exitCode = report.valid ? 0 : 1;
    } catch (error) {
      console.error(String(error && error.message ? error.message : error));
      process.exitCode = 2;
    }
  }
}

module.exports = { inspect, inspectFile, walkChunks, readHeader, INSPECT_SCHEMA, HEADER_BYTES, CHUNK_HEADER_BYTES };
