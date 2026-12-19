'use strict';

// Aurora Forge — minimal ZIP archive tests (clean-room). The archive format
// is the pipeline's own backup container; these tests pin its round-trip,
// CRC and name-safety behaviour.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const archive = require('../src/bakeme-archive.js');

test('writeArchive/readArchive round-trips text, binary, empty and large payloads', () => {
  const entries = [
    { name: 'a.txt', data: 'hello' },
    { name: 'dir/b.bin', data: Buffer.from([0, 1, 2, 253, 254, 255]) },
    { name: 'empty', data: Buffer.alloc(0) },
    { name: 'unicode/éè.txt', data: 'unicode' },
    { name: 'big.bin', data: crypto.randomBytes(256 * 1024) },
  ];
  const bytes = archive.writeArchive(entries);
  const read = archive.readArchive(bytes);
  assert.equal(read.length, entries.length);
  for (let i = 0; i < entries.length; i += 1) {
    const expected = Buffer.isBuffer(entries[i].data) ? entries[i].data : Buffer.from(entries[i].data, 'utf8');
    assert.equal(read[i].name, entries[i].name);
    assert.ok(read[i].data.equals(expected), `payload mismatch for ${entries[i].name}`);
  }
});

test('readArchive detects a CRC mismatch', () => {
  const bytes = archive.writeArchive([{ name: 'a.txt', data: 'hello world' }]);
  const eocdAt = bytes.length - 22;
  const cdOffset = bytes.readUInt32LE(eocdAt + 16);
  const damaged = Buffer.from(bytes);
  const recorded = damaged.readUInt32LE(cdOffset + 16);
  damaged.writeUInt32LE((recorded ^ 0xffffffff) >>> 0, cdOffset + 16);
  assert.throws(() => archive.readArchive(damaged), (error) => {
    assert.equal(error.code, 'CRC_MISMATCH');
    return true;
  });
});

test('normalizeName rejects unsafe member names', () => {
  for (const bad of ['../evil', 'a/../../evil', '/absolute', 'C:/drive', 'a\\..\\b', '', 'a//b', 'a/./b']) {
    assert.throws(() => archive.normalizeName(bad), (error) => {
      assert.equal(error.code, 'BAD_NAME', bad);
      return true;
    }, bad);
  }
  assert.equal(archive.normalizeName('a\\b\\c.txt'), 'a/b/c.txt');
});

test('writeArchive rejects duplicate names', () => {
  assert.throws(
    () => archive.writeArchive([{ name: 'a', data: '1' }, { name: 'a', data: '2' }]),
    (error) => error.code === 'DUPLICATE_NAME',
  );
});

test('readArchive rejects truncated and garbage input', () => {
  assert.throws(() => archive.readArchive(Buffer.alloc(32, 0xff)), (error) => {
    assert.equal(error.code, 'NO_EOCD');
    return true;
  });
  const valid = archive.writeArchive([{ name: 'a', data: '1' }]);
  assert.throws(() => archive.readArchive(valid.subarray(0, 20)), (error) => {
    assert.equal(error.code, 'TRUNCATED');
    return true;
  });
});
