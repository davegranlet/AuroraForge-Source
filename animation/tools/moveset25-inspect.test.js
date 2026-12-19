'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { inspect, guidForms, zeroRuns, strideCorrelation, entropy, REPORT_SCHEMA } = require('./moveset25-inspect');

let temp = '';

test.before(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-moveset25-'));
});

test.after(() => {
  fs.rmSync(temp, { recursive: true, force: true });
});

function fixture(name, bytes) {
  const file = path.join(temp, name);
  fs.writeFileSync(file, Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes));
  return file;
}

// A synthetic profile: the two-word header, a 16-byte identifier, then fixed
// 0x40-byte records with a 4-byte counter, a marker, and zero padding.
function buildSample() {
  const parts = [];
  const header = Buffer.alloc(0x24);
  header.writeUInt32LE(200, 0);
  header.writeUInt32LE(200, 4);
  header.writeUInt32LE(0x11223344, 0x18);
  header.writeUInt32LE(0x55667788, 0x1c);
  header.writeUInt32LE(0x99aabbcc, 0x20);
  parts.push(header);
  for (let record = 0; record < 6; record += 1) {
    const body = Buffer.alloc(0x40);
    body.writeUInt32LE(record, 0);
    body.writeUInt32LE(0x0000ffff, 4);
    parts.push(body);
  }
  return Buffer.concat(parts);
}

test('reports header words, the identifier candidate, and value histogram', () => {
  const file = fixture('sample.moveset25', buildSample());
  const report = inspect(file);
  assert.strictEqual(report.schema, REPORT_SCHEMA);
  assert.strictEqual(report.valid, true);
  assert.deepStrictEqual(report.errors, []);
  assert.strictEqual(report.bytes, 0x24 + 6 * 0x40);
  assert.strictEqual(report.header.words.length, 9);
  assert.strictEqual(report.header.words[0].u32, 200);
  assert.strictEqual(report.header.words[1].u32, 200);
  assert.strictEqual(report.header.words[8].hex, 'CCBBAA99');
  assert.strictEqual(report.identifier.offset, 0x14);
  assert.strictEqual(report.identifier.bytes, 16);
  assert.strictEqual(report.identifier.forms.hex, '000000004433221188776655CCBBAA99');
  const top = report.valueHistogram[0];
  assert.strictEqual(top.value, 0);
  assert.strictEqual(top.hex, '0x00000000');
  assert.ok(top.count > 10);
});

test('reports aligned in-range words, zero runs, and block entropy', () => {
  const file = fixture('runs.moveset25', buildSample());
  const report = inspect(file);
  assert.ok(report.alignedInRangeWords.every((word) => word.value > 0 && word.value < report.bytes));
  assert.strictEqual(report.zeroRuns.count > 0, true);
  assert.strictEqual(report.zeroRuns.totalBytes > 0, true);
  assert.ok(report.zeroRuns.runs.every((run) => run.length >= 8));
  assert.strictEqual(report.blocks.length, Math.ceil(report.bytes / 512));
  assert.ok(report.blocks.every((block) => block.entropy >= 0 && block.entropy <= 8));
  // A file of a single repeated byte has zero entropy.
  const flat = fixture('flat.moveset25', Buffer.alloc(2048, 0x41));
  assert.strictEqual(inspect(flat).blocks[0].entropy, 0);
});

test('stride correlation ranks the true record stride first on a clean fixture', () => {
  const body = Buffer.alloc(0x40 * 64);
  for (let record = 0; record < 64; record += 1) {
    body.writeUInt32LE(0x0000ffff, record * 0x40 + 4);
  }
  const file = fixture('stride.moveset25', Buffer.concat([Buffer.alloc(0x24), body]));
  const candidates = strideCorrelation(fs.readFileSync(file));
  assert.strictEqual(candidates[0].stride, 0x40);
  assert.ok(candidates[0].ratio > 0.9);
});

test('guidForms reports both byte orders without choosing one', () => {
  const forms = guidForms(Buffer.from('0102030405060708090a0b0c0d0e0f10', 'hex'));
  assert.strictEqual(forms.hex, '0102030405060708090A0B0C0D0E0F10');
  assert.strictEqual(forms.mixed, '01020304-0506-0708-090A-0B0C0D0E0F10');
  assert.strictEqual(forms.swapped, '04030201-0605-0807-090A-0B0C0D0E0F10');
});

test('rejects empty, oversized, and non-file input instead of guessing', () => {
  const empty = fixture('empty.moveset25', Buffer.alloc(0));
  const emptyReport = inspect(empty);
  assert.strictEqual(emptyReport.valid, false);
  assert.ok(emptyReport.errors.some((error) => /outside the/.test(error)));

  const short = fixture('short.moveset25', Buffer.alloc(0x10, 7));
  const shortReport = inspect(short);
  assert.strictEqual(shortReport.valid, false);
  assert.ok(shortReport.errors.some((error) => /shorter than/.test(error)));

  const wrongExtension = fixture('sample.bin', buildSample());
  const other = inspect(wrongExtension);
  assert.strictEqual(other.valid, true);
  assert.ok(other.notes.some((note) => /does not use the .moveset25 extension/.test(note)));

  assert.throws(() => inspect(path.join(temp, 'missing.moveset25')), /ENOENT/);
});

test('reads the locally supplied reference sample when it is present', () => {
  // Local evidence only: the sample is not part of the repository and is never
  // written to. Absence is a skip, not a failure.
  const reference = 'D:/release-tests/tools/extracted/Tribute_Moveset_Converter/Tribute_Moveset_Converter/TestExample.moveset25';
  if (!fs.existsSync(reference)) {
    console.log('moveset25 reference sample not present; skipping local evidence check');
    return;
  }
  const report = inspect(reference);
  assert.strictEqual(report.valid, true);
  assert.strictEqual(report.bytes, 5700);
  assert.strictEqual(report.sha256, '05E7F3FE88788813CB9A0CBBC544619387EBF2605B8221C49DA29C293862E9DD');
  assert.strictEqual(report.header.words[0].u32, 200);
  assert.strictEqual(report.header.words[1].u32, 200);
  assert.strictEqual(report.identifier.offset, 0x14);
  assert.ok(report.valueHistogram.length > 0);
  assert.strictEqual(report.strideCandidates[0].stride, 4);
});
