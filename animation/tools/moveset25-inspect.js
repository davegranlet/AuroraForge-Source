'use strict';

// Aurora Forge - read-only static structure report for 2K25 .moveset25 profiles.
//
// The reference collection ships one 5,700-byte sample and a native x64
// converter with no output sample, so no schema is proven. This tool reports
// only what is directly observable in the bytes: header words, an identifier
// candidate, value histograms, aligned in-range words, zero runs, per-block
// entropy, and a byte autocorrelation that can reveal a fixed record stride.
// It never guesses field meanings and never writes.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const REPORT_SCHEMA = 'aurora-forge-moveset25-static/v1';
const HEADER_BYTES = 0x24;
const IDENTIFIER_OFFSET = 0x14;
const IDENTIFIER_BYTES = 16;
const MAX_FILE_BYTES = 64 * 1024 * 1024;
const MAX_ZERO_RUNS = 400;
const MAX_HISTOGRAM = 24;
const MAX_ALIGNED_WORDS = 400;
const STRIDE_MIN = 4;
const STRIDE_MAX = 512;
const BLOCK_BYTES = 512;

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

function entropy(buffer) {
  if (!buffer.length) return 0;
  const counts = new Array(256).fill(0);
  for (const byte of buffer) counts[byte] += 1;
  let total = 0;
  for (const count of counts) {
    if (!count) continue;
    const probability = count / buffer.length;
    total -= probability * Math.log2(probability);
  }
  return total;
}

function guidForms(bytes) {
  const hex = Buffer.from(bytes).toString('hex').toUpperCase();
  const mixed = [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32)
  ].join('-');
  // Some engines store a GUID in big-endian groups; report both readings rather
  // than choosing one.
  const swapped = [
    hex.slice(6, 8) + hex.slice(4, 6) + hex.slice(2, 4) + hex.slice(0, 2),
    hex.slice(10, 12) + hex.slice(8, 10),
    hex.slice(14, 16) + hex.slice(12, 14),
    hex.slice(16, 20),
    hex.slice(20, 32)
  ].join('-');
  return { hex, mixed, swapped };
}

function zeroRuns(buffer, minimum) {
  const runs = [];
  let start = 0;
  let length = 0;
  for (let index = 0; index < buffer.length; index += 1) {
    if (buffer[index] === 0) {
      if (!length) start = index;
      length += 1;
      continue;
    }
    if (length >= minimum) runs.push({ offset: start, length });
    length = 0;
  }
  if (length >= minimum) runs.push({ offset: start, length });
  return {
    count: runs.length,
    totalBytes: runs.reduce((sum, run) => sum + run.length, 0),
    runs: runs.slice(0, MAX_ZERO_RUNS)
  };
}

function strideCorrelation(buffer) {
  const results = [];
  for (let stride = STRIDE_MIN; stride <= Math.min(STRIDE_MAX, buffer.length - 1); stride += 1) {
    let equal = 0;
    for (let index = 0; index + stride < buffer.length; index += 1) {
      if (buffer[index] === buffer[index + stride]) equal += 1;
    }
    const samples = buffer.length - stride;
    results.push({ stride, ratio: samples ? equal / samples : 0, equal, samples });
  }
  results.sort((a, b) => b.ratio - a.ratio || a.stride - b.stride);
  return results.slice(0, 12);
}

function inspect(file, options = {}) {
  const resolved = path.resolve(String(file || ''));
  const stats = fs.statSync(resolved);
  const report = {
    schema: REPORT_SCHEMA,
    file: resolved,
    bytes: stats.size,
    sha256: sha256(fs.readFileSync(resolved)),
    valid: false,
    errors: [],
    header: null,
    identifier: null,
    valueHistogram: [],
    alignedInRangeWords: [],
    zeroRuns: null,
    blocks: [],
    strideCandidates: [],
    notes: []
  };
  if (!stats.isFile()) {
    report.errors.push('not a regular file');
    return report;
  }
  if (stats.size <= 0 || stats.size > MAX_FILE_BYTES) {
    report.errors.push(`file size ${stats.size} is outside the 1..${MAX_FILE_BYTES} byte inspection range`);
    return report;
  }
  if (path.extname(resolved).toLowerCase() !== '.moveset25') {
    report.notes.push('the file does not use the .moveset25 extension; the report still describes the bytes');
  }
  const buffer = fs.readFileSync(resolved);

  if (buffer.length < HEADER_BYTES) {
    report.errors.push(`file is shorter than the ${HEADER_BYTES}-byte header this reader expects`);
    return report;
  }
  const headerWords = [];
  for (let offset = 0; offset < HEADER_BYTES; offset += 4) {
    headerWords.push({ offset, u32: buffer.readUInt32LE(offset), hex: buffer.subarray(offset, offset + 4).toString('hex').toUpperCase() });
  }
  report.header = { bytes: HEADER_BYTES, words: headerWords };
  report.identifier = {
    offset: IDENTIFIER_OFFSET,
    bytes: IDENTIFIER_BYTES,
    forms: guidForms(buffer.subarray(IDENTIFIER_OFFSET, IDENTIFIER_OFFSET + IDENTIFIER_BYTES)),
    note: 'candidate identifier. Its role is not proven; no matching identifier table is available.'
  };

  const histogram = new Map();
  for (let offset = 0; offset + 4 <= buffer.length; offset += 1) {
    const value = buffer.readUInt32LE(offset);
    histogram.set(value, (histogram.get(value) || 0) + 1);
  }
  report.valueHistogram = Array.from(histogram.entries())
    .map(([value, count]) => ({ value, hex: `0x${value.toString(16).toUpperCase().padStart(8, '0')}`, count }))
    .sort((a, b) => b.count - a.count || a.value - b.value)
    .slice(0, MAX_HISTOGRAM);

  const aligned = [];
  for (let offset = 0; offset + 4 <= buffer.length; offset += 4) {
    const value = buffer.readUInt32LE(offset);
    if (value > 0 && value < buffer.length) aligned.push({ offset, value });
    if (aligned.length >= MAX_ALIGNED_WORDS) break;
  }
  report.alignedInRangeWords = aligned;

  report.zeroRuns = zeroRuns(buffer, 8);
  const blockCount = Math.ceil(buffer.length / BLOCK_BYTES);
  for (let index = 0; index < blockCount; index += 1) {
    const start = index * BLOCK_BYTES;
    const block = buffer.subarray(start, Math.min(start + BLOCK_BYTES, buffer.length));
    report.blocks.push({ index, offset: start, bytes: block.length, entropy: Number(entropy(block).toFixed(4)) });
  }
  report.strideCandidates = strideCorrelation(buffer);
  report.valid = report.errors.length === 0;
  return report;
}

function inspectFile(file, options) {
  return inspect(file, options);
}

if (require.main === module) {
  const file = process.argv[2];
  const out = process.argv[3];
  if (!file) {
    console.error('Usage: node moveset25-inspect.js <file.moveset25> [out.json]');
    process.exitCode = 2;
  } else {
    try {
      const report = inspectFile(file);
      const text = JSON.stringify(report, null, 2) + '\n';
      if (out) {
        fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
        fs.writeFileSync(path.resolve(out), text, 'utf8');
        console.log(`wrote ${out}`);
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

module.exports = { inspect, inspectFile, REPORT_SCHEMA, guidForms, zeroRuns, strideCorrelation, entropy };
