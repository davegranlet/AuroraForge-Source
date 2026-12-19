'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { inspect, inspectFile, walkChunks, readHeader, INSPECT_SCHEMA, HEADER_BYTES, CHUNK_HEADER_BYTES } = require('./ycl-inspect');

let temp = '';

test.before(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-ycl-'));
});

test.after(() => {
  fs.rmSync(temp, { recursive: true, force: true });
});

// Builds a container with the layout the two reference samples establish:
// a 0x20-byte header, then contiguous 16-byte chunk headers with payloads.
function buildYcl(chunks, options = {}) {
  const header = Buffer.alloc(HEADER_BYTES);
  const parts = [header];
  let size = HEADER_BYTES;
  for (const chunk of chunks) {
    const payload = chunk.payload || Buffer.alloc(0);
    const total = CHUNK_HEADER_BYTES + payload.length;
    const head = Buffer.alloc(CHUNK_HEADER_BYTES);
    head.writeUInt32LE(chunk.type, 0);
    head.writeUInt32LE(chunk.flags || 0, 4);
    head.writeUInt32LE(total, 8);
    head.writeUInt32LE(chunk.count || 0, 12);
    parts.push(head, payload);
    size += total;
  }
  header.writeUInt32LE(0, 0);
  header.writeUInt32LE(HEADER_BYTES, 4);
  header.writeUInt32LE(size, 8);
  header.writeUInt32LE(chunks.length, 12);
  if (options.word4 !== undefined) header.writeUInt32LE(options.word4, 16);
  if (options.word5 !== undefined) header.writeUInt32LE(options.word5, 20);
  return Buffer.concat(parts);
}

function fixture(name, chunks, options) {
  const file = path.join(temp, name);
  fs.writeFileSync(file, buildYcl(chunks, options));
  return file;
}

function stringPayload(value) {
  return Buffer.concat([Buffer.from(value + '\0', 'latin1'), Buffer.alloc(48 - value.length - 1)]);
}

test('walks the chunk table established by the two reference samples', () => {
  const file = fixture('small.ycl', [
    { type: 1, flags: 0x40, count: 1, payload: Buffer.alloc(192) },
    { type: 0x17, flags: 0x20, count: 1, payload: stringPayload('C_001') },
    { type: 0x19, flags: 0x20, count: 1, payload: stringPayload('root') }
  ]);
  const report = inspectFile(file);
  assert.strictEqual(report.schema, INSPECT_SCHEMA);
  assert.strictEqual(report.valid, true);
  assert.deepStrictEqual(report.errors, []);
  assert.strictEqual(report.bytes, 0x20 + (16 + 192) + 64 + 64);
  assert.strictEqual(report.header.word0, 0);
  assert.strictEqual(report.header.headerSize, HEADER_BYTES);
  assert.strictEqual(report.header.fileSize, report.bytes);
  assert.strictEqual(report.header.chunkCount, 3);
  assert.deepStrictEqual(report.chunkTypes, [{ type: 1, count: 1 }, { type: 0x17, count: 1 }, { type: 0x19, count: 1 }]);
  assert.deepStrictEqual(report.chunks.map((chunk) => chunk.type), [1, 0x17, 0x19]);
  assert.strictEqual(report.chunks[1].strings.length, 1);
  assert.strictEqual(report.chunks[1].strings[0].value, 'C_001');
  assert.strictEqual(report.chunks[2].strings[0].value, 'root');
  assert.ok(report.notes.some((note) => /layout inside a chunk is not established/.test(note)));
});

test('reports multi-entry name chunks and float evidence', () => {
  const names = ['bone01', 'bone02', 'bone03', 'bone04'];
  const payload = Buffer.concat(names.map((name, index) => {
    const entry = Buffer.alloc(56);
    entry.write(name, 0, 'latin1');
    if (index === 0) {
      // A genuine run of consecutive floats, as a transform block would hold.
      for (let value = 0; value < 6; value += 1) entry.writeFloatLE(0.5 + value * 0.25, 24 + value * 4);
    }
    return entry;
  }));
  const file = fixture('bones.ycl', [
    { type: 5, flags: 0x30, count: 1, payload: Buffer.alloc(64) },
    { type: 0x17, flags: 0x20, count: names.length, payload }
  ]);
  const report = inspectFile(file);
  assert.strictEqual(report.valid, true);
  assert.strictEqual(report.chunks[1].count, 4);
  const values = report.chunks[1].strings.map((entry) => entry.value);
  for (const name of names) assert.ok(values.includes(name), `missing ${name} in ${JSON.stringify(values)}`);
  assert.strictEqual(report.chunks[1].floatRuns.length, 1);
  assert.strictEqual(report.chunks[1].floatRuns[0].count, 6);
  assert.strictEqual(report.chunks[0].floatRuns.length, 0);
});

test('rejects containers whose chunk table does not describe the file', () => {
  const good = buildYcl([{ type: 1, flags: 0x20, count: 1, payload: Buffer.alloc(32) }]);
  const wrongSize = Buffer.from(good);
  wrongSize.writeUInt32LE(wrongSize.length + 16, 8);
  const sizeReport = inspect(wrongSize);
  assert.strictEqual(sizeReport.valid, false);
  assert.ok(sizeReport.errors.some((error) => /does not match the actual/.test(error)));

  const wrongCount = Buffer.from(good);
  wrongCount.writeUInt32LE(4, 12);
  const countReport = inspect(wrongCount);
  assert.strictEqual(countReport.valid, false);
  assert.ok(countReport.errors.some((error) => /starts past the end/.test(error)));

  const badHeaderSize = Buffer.from(good);
  badHeaderSize.writeUInt32LE(64, 4);
  assert.strictEqual(inspect(badHeaderSize).valid, false);

  const truncated = Buffer.concat([good.subarray(0, HEADER_BYTES + CHUNK_HEADER_BYTES + 8)]);
  truncated.writeUInt32LE(truncated.length, 8);
  const truncatedReport = inspect(truncated);
  assert.strictEqual(truncatedReport.valid, false);
  assert.ok(truncatedReport.errors.some((error) => /does not fit the file/.test(error)));

  assert.strictEqual(inspect(Buffer.alloc(0)).valid, false);
  assert.strictEqual(inspect(Buffer.alloc(8)).valid, false);
});

test('readHeader reports the unexplained tail words without claiming meaning', () => {
  const header = readHeader(buildYcl([{ type: 1, count: 0, payload: Buffer.alloc(8) }], { word4: 65536, word5: 0xffffffff }));
  assert.strictEqual(header.word4, 65536);
  assert.strictEqual(header.word5, 0xffffffff);
  assert.strictEqual(header.word6, 0);
  assert.strictEqual(header.word7, 0);
});

test('walkChunks is bounded and reports its own limit', () => {
  const chunks = [];
  for (let index = 0; index < 40; index += 1) chunks.push({ type: index, count: 0, payload: Buffer.alloc(4) });
  const buffer = buildYcl(chunks);
  const walked = walkChunks(buffer, chunks.length);
  assert.strictEqual(walked.chunks.length, 40);
  assert.deepStrictEqual(walked.errors, []);
  assert.strictEqual(walked.endOffset, buffer.length);
});

test('reads the locally supplied reference samples when they are present', () => {
  // Local evidence only: the samples are not part of the repository and are
  // never written to. Absence is a skip, not a failure.
  const samples = [
    'D:/release-tests/tools/extracted/Realistic Tables/BakeMe_NewTable/Props/0005_table/0005_table.ycl',
    'D:/release-tests/tools/extracted/Animation pack #3 2K26 By JOEMASHUPS/Animation Pack #3/Chris Masters/Props/2946_Triple_H_Jacket/2946_Triple_H_Jacket.ycl'
  ].filter((file) => fs.existsSync(file));
  if (!samples.length) {
    console.log('no YCL reference samples present; skipping local evidence check');
    return;
  }
  for (const file of samples) {
    const report = inspectFile(file);
    assert.strictEqual(report.valid, true, `${file}: ${report.errors.join('; ')}`);
    assert.strictEqual(report.header.headerSize, HEADER_BYTES);
    assert.strictEqual(report.header.fileSize, report.bytes);
    // Both samples end their chunk table with types 0x17 and 0x19.
    const types = report.chunks.map((chunk) => chunk.type);
    assert.strictEqual(types[types.length - 2], 0x17);
    assert.strictEqual(types[types.length - 1], 0x19);
    const last = report.chunks[report.chunks.length - 1];
    assert.strictEqual(last.strings.length, last.count);
    assert.ok(report.sha256 && /^[0-9A-F]{64}$/.test(report.sha256));
  }
});
