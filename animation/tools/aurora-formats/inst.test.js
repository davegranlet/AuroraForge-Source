'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { inspect, readChunks, readStringTable } = require('./inst');

let temp = '';

test.before(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-inst-'));
});

test.after(() => {
  fs.rmSync(temp, { recursive: true, force: true });
});

function chunk(id, payload) {
  const head = Buffer.alloc(8);
  head.write(id, 0, 'latin1');
  head.writeUInt32LE(payload.length, 4);
  return Buffer.concat([head, payload]);
}

function textChunk(names) {
  const encoded = names.map((name) => Buffer.from(name + '\0', 'latin1'));
  const offsets = [];
  let cursor = 0;
  for (const entry of encoded) {
    offsets.push(cursor);
    cursor += entry.length;
  }
  const head = Buffer.alloc(4 + offsets.length * 4);
  head.writeUInt32LE(names.length, 0);
  offsets.forEach((offset, index) => head.writeUInt32LE(offset, 4 + index * 4));
  return chunk('TEXT', Buffer.concat([head, ...encoded]));
}

function groupChunk(entries) {
  const head = Buffer.alloc(4);
  head.writeUInt32LE(entries.length, 0);
  const body = Buffer.alloc(entries.length * 16);
  entries.forEach((entry, index) => {
    entry.forEach((word, wordIndex) => body.writeUInt32LE(word, index * 16 + wordIndex * 4));
  });
  return chunk('GRP!', Buffer.concat([head, body]));
}

function buildInst(names, entries, recordPayload) {
  const header = Buffer.alloc(8);
  header.write('INST', 0, 'latin1');
  header.writeUInt32LE(4, 4);
  return Buffer.concat([
    header,
    textChunk(names),
    chunk('INST', recordPayload || Buffer.alloc(64)),
    groupChunk(entries),
    chunk('END!', Buffer.alloc(0))
  ]);
}

const NAMES = ['AP_ROOT_41', 'AP_ROOT_43', 'AP_ROOT_46'];
const RECORD_PAYLOAD = (() => {
  const payload = Buffer.alloc(64);
  payload.writeUInt32LE(64, 0);
  return payload;
})();

test('walks the chunk stream and reads the string table', () => {
  const file = path.join(temp, 'layout.inst');
  fs.writeFileSync(file, buildInst(NAMES, [[0, 61, 0, 0], [0, 61, 1, 1], [1, 1, 1, 1]], RECORD_PAYLOAD));
  const report = inspect(fs.readFileSync(file), { filename: file });
  assert.strictEqual(report.valid, true);
  assert.deepStrictEqual(report.errors, []);
  assert.strictEqual(report.magic, 'INST');
  assert.strictEqual(report.version, 4);
  assert.deepStrictEqual(report.chunks.map((entry) => entry.id), ['TEXT', 'INST', 'GRP!', 'END!']);
  assert.strictEqual(report.stringCount, 3);
  assert.deepStrictEqual(report.strings, NAMES);
  assert.strictEqual(report.groups.matchesStringCount, true);
  assert.strictEqual(report.groups.entryBytes, 16);
  assert.deepStrictEqual(report.groups.entries.map((entry) => entry.words), [[0, 61, 0, 0], [0, 61, 1, 1], [1, 1, 1, 1]]);
  assert.deepStrictEqual(report.groups.wordRanges, [
    { word: 0, min: 0, max: 1 },
    { word: 1, min: 1, max: 61 },
    { word: 2, min: 0, max: 1 },
    { word: 3, min: 0, max: 1 }
  ]);
  assert.strictEqual(report.records.size, 64);
  assert.strictEqual(report.records.evenlyDivisibleByFirstWord, true);
});

test('reports chunk and string-table problems instead of guessing', () => {
  const badMagic = Buffer.concat([Buffer.from('NOPE'), buildInst(NAMES, [[0, 1, 0, 0]]).subarray(4)]);
  const magicReport = inspect(badMagic);
  assert.strictEqual(magicReport.valid, false);
  assert.ok(magicReport.errors.some((error) => /magic is/.test(error)));

  const badVersion = Buffer.from(buildInst(NAMES, [[0, 1, 0, 0]]));
  badVersion.writeUInt32LE(5, 4);
  assert.strictEqual(inspect(badVersion).valid, false);

  const noTerminator = Buffer.concat([buildInst(NAMES, [[0, 1, 0, 0]]).subarray(0, 8), textChunk(NAMES), chunk('INST', Buffer.alloc(8))]);
  const terminatorReport = inspect(noTerminator);
  assert.strictEqual(terminatorReport.valid, false);
  assert.ok(terminatorReport.errors.some((error) => /END! terminator/.test(error)));

  const overrun = Buffer.concat([buildInst(NAMES, [[0, 1, 0, 0]]).subarray(0, 24), chunk('INST', Buffer.alloc(8))]);
  overrun.writeUInt32LE(4096, 20);
  const overrunReport = inspect(overrun);
  assert.strictEqual(overrunReport.valid, false);
  assert.ok(overrunReport.errors.some((error) => /does not fit the file/.test(error)));

  const badStringOffset = Buffer.from(buildInst(NAMES, [[0, 1, 0, 0]]));
  badStringOffset.writeUInt32LE(9999, 0x14);
  const stringReport = inspect(badStringOffset);
  assert.strictEqual(stringReport.valid, false);
  assert.ok(stringReport.errors.some((error) => /points outside the TEXT chunk/.test(error)));

  assert.strictEqual(inspect(Buffer.alloc(4)).valid, false);
  assert.strictEqual(inspect(Buffer.alloc(0)).valid, false);
});

test('readStringTable rejects a chunk that cannot hold its own count', () => {
  const tiny = chunk('TEXT', Buffer.alloc(4));
  tiny.writeUInt32LE(50, 8);
  const table = readStringTable(tiny, { payloadOffset: 8, size: 4 });
  assert.strictEqual(table.count, 50);
  assert.strictEqual(table.strings.length, 0);
  assert.ok(table.errors.some((error) => /does not fit the chunk/.test(error)));
  const empty = readStringTable(Buffer.alloc(8), null);
  assert.ok(empty.errors.length >= 1);
});

test('readChunks reports where the stream stops', () => {
  const buffer = buildInst(NAMES, [[0, 1, 0, 0]]);
  const walked = readChunks(buffer);
  assert.strictEqual(walked.chunks.length, 4);
  assert.deepStrictEqual(walked.errors, []);
  assert.strictEqual(walked.endOffset, buffer.length);
  const cut = readChunks(buffer.subarray(0, buffer.length - 2));
  assert.ok(cut.errors.length >= 1);
});

test('reads the locally supplied native .inst corpus when it is present', () => {
  // Local evidence only: the corpus lives in the v116 reference extraction, is
  // never written to, and its absence is a skip rather than a failure.
  const root = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Arena';
  if (!fs.existsSync(root)) {
    console.log('v116 reference extraction not present; skipping .inst corpus check');
    return;
  }
  const files = [];
  const walk = (dir) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (_error) {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) walk(full);
      else if (entry.name.toLowerCase().endsWith('.inst')) files.push(full);
    }
  };
  walk(root);
  assert.ok(files.length > 0, 'no .inst samples found');
  let checked = 0;
  for (const file of files) {
    const report = inspect(fs.readFileSync(file));
    assert.strictEqual(report.valid, true, `${file}: ${report.errors.join('; ')}`);
    assert.strictEqual(report.magic, 'INST');
    assert.strictEqual(report.version, 4);
    assert.deepStrictEqual(report.chunks.map((entry) => entry.id), ['TEXT', 'INST', 'GRP!', 'END!']);
    assert.strictEqual(report.groups.matchesStringCount, true, `${file}: GRP! count ${report.groups.firstWord} != strings ${report.stringCount}`);
    assert.strictEqual(report.groups.entryBytes, 16, `${file}: GRP! entry size ${report.groups.entryBytes}`);
    assert.strictEqual(report.groups.entries.length, report.stringCount);
    assert.ok(report.strings.every((value) => typeof value === 'string' && value.length > 0));
    checked += 1;
  }
  console.log(`validated ${checked} native .inst samples`);
});
