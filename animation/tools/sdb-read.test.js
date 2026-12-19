'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { decode, readSdbRecords, readSdbRecordsAuto, findSdbRecord, summarizeSdb } = require('./sdb-read');
const { transform: transform26 } = require('./sdb-2k26');

function key(offset) { return (offset & 0xff) ^ 0xcd; }
function encode(bytes, offset) {
  const out = Buffer.alloc(bytes.length);
  let previous = key(offset);
  for (let i = 0; i < bytes.length; i++) { out[i] = bytes[i] ^ previous; previous = out[i]; }
  return out;
}
// Two records sharing one payload (deduplicated alias), one unique record.
function fixture() {
  const count = 3, tableEnd = 8 + count * 12;
  const alpha = Buffer.from('ALPHA'), beta = Buffer.from('Testing 6');
  const alphaAt = tableEnd, betaAt = alphaAt + alpha.length + 1;
  const out = Buffer.alloc(betaAt + beta.length + 1);
  out.writeUInt32LE(256, 0); out.writeUInt32LE(count, 4);
  [[alphaAt, alpha.length, 1], [betaAt, beta.length, 2], [alphaAt, alpha.length, 3]].forEach((record, i) => {
    const at = 8 + i * 12;
    out.writeUInt32LE(record[0], at); out.writeUInt32LE(record[1], at + 4); out.writeUInt32LE(record[2], at + 8);
  });
  // The header declares version 256, so the pool must use the 2K26 offset-keyed
  // cipher (sdb-2k26.transform), not the legacy rolling-XOR the decode() test covers.
  transform26(alpha, alphaAt).copy(out, alphaAt);
  transform26(beta, betaAt).copy(out, betaAt);
  return out;
}

test('sdb-read decodes every record including shared payloads', () => {
  const records = readSdbRecords(fixture());
  assert.deepStrictEqual(records.map(({ id, text }) => ({ id, text })), [
    { id: 1, text: 'ALPHA' }, { id: 2, text: 'Testing 6' }, { id: 3, text: 'ALPHA' },
  ]);
  assert.strictEqual(records[0].offset, records[2].offset, 'shared payload offsets must match');
});

test('sdb-read finds records by unsigned id and misses cleanly', () => {
  const buffer = fixture();
  assert.strictEqual(findSdbRecord(buffer, 2).text, 'Testing 6');
  assert.strictEqual(findSdbRecord(buffer, 0xffffffff), null);
});

test('sdb-read rejects truncated tables', () => {
  assert.throws(() => readSdbRecords(Buffer.alloc(4)), /too short/);
  const bad = Buffer.alloc(8);
  bad.writeUInt32LE(256, 0); bad.writeUInt32LE(99, 4);
  assert.throws(() => readSdbRecords(bad), /exceeds buffer/);
});

test('sdb-read decode matches the documented rolling-XOR scheme', () => {
  const offset = 0x6f0000;
  const raw = encode(Buffer.from('Draven'), offset);
  assert.strictEqual(decode(raw, offset).toString('utf8'), 'Draven');
});

test('sdb-read summarizes printable stock-cipher records', () => {
  assert.deepStrictEqual(summarizeSdb(fixture()), {
    bytes: fixture().length,
    count: 3,
    decodable: 3,
    lastId: 3,
  });
});

test('sdb-readauto picks the legacy pool when version 256 carries rolling-XOR', () => {
  const count = 2, tableEnd = 8 + count * 12;
  const alpha = Buffer.from('ONE ON ONE'), beta = Buffer.from('NORMAL');
  const alphaAt = tableEnd, betaAt = alphaAt + alpha.length;
  const out = Buffer.alloc(betaAt + beta.length);
  out.writeUInt32LE(256, 0); out.writeUInt32LE(count, 4);
  [[alphaAt, alpha.length, 11], [betaAt, beta.length, 12]].forEach((record, i) => {
    const at = 8 + i * 12;
    out.writeUInt32LE(record[0], at); out.writeUInt32LE(record[1], at + 4); out.writeUInt32LE(record[2], at + 8);
  });
  encode(alpha, alphaAt).copy(out, alphaAt);
  encode(beta, betaAt).copy(out, betaAt);
  const result = readSdbRecordsAuto(out);
  assert.strictEqual(result.encoding, 'legacy-rolling-xor');
  assert.deepStrictEqual(result.records.map(({ id, text }) => ({ id, text })), [
    { id: 11, text: 'ONE ON ONE' }, { id: 12, text: 'NORMAL' },
  ]);
});

test('sdb-readauto picks the 2K26 pool for an offset-keyed version 256 file', () => {
  const result = readSdbRecordsAuto(fixture());
  assert.strictEqual(result.encoding, '2k26-offset-keyed');
  assert.deepStrictEqual(result.records.map(({ id, text }) => ({ id, text })), [
    { id: 1, text: 'ALPHA' }, { id: 2, text: 'Testing 6' }, { id: 3, text: 'ALPHA' },
  ]);
});

test('sdb-readauto refuses a pool it cannot decode', () => {
  const bad = Buffer.alloc(8 + 12 + 8);
  bad.writeUInt32LE(256, 0); bad.writeUInt32LE(1, 4);
  bad.writeUInt32LE(20, 8); bad.writeUInt32LE(8, 12); bad.writeUInt32LE(7, 16);
  assert.throws(() => readSdbRecordsAuto(bad), /could not decode the string pool/);
});
