'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const zlib = require('node:zlib');

const gamesave = require('./gamesave');

const KEY = Buffer.alloc(32, 7);
const compress = (buffer) => zlib.deflateSync(buffer, { level: 9 });
const decompress = (buffer) => zlib.inflateSync(buffer);

function sampleDoc() {
  return {
    displayName: 'slot 01',
    header: { slotId: 1, typeId: 26, uniqueId: 0x1234 },
    members: [
      { id: 2, body: Buffer.from([0, 1, 2, 3, 4]) },
      { id: 1, body: Buffer.from(JSON.stringify({ shows: [{ id: 3 }], count: 1 })) },
    ],
  };
}

test('round-trips a save through encode and parse', () => {
  const encoded = gamesave.encode(sampleDoc(), { key: KEY, compress, nonce: Buffer.alloc(12, 9) });
  const parsed = gamesave.parse(encoded, { key: KEY, decompress });

  assert.equal(parsed.schema, 'aurora-forge-gamesave/v1');
  assert.equal(parsed.header.displayName, 'slot 01');
  assert.equal(parsed.header.slotId, 1);
  assert.equal(parsed.header.typeId, 26);
  assert.equal(parsed.header.uniqueId, 0x1234);
  assert.equal(parsed.members.length, 2);
  assert.equal(parsed.members[0].id, 1);
  assert.deepEqual(parsed.members[0].json, { shows: [{ id: 3 }], count: 1 });
  assert.equal(parsed.members[1].id, 2);
  assert.deepEqual([...parsed.members[1].body], [0, 1, 2, 3, 4]);
});

test('reports the header without a key', () => {
  const encoded = gamesave.encode(sampleDoc(), { key: KEY, compress });
  const info = gamesave.inspect(encoded);
  assert.equal(info.encrypted, true);
  assert.equal(info.header.displayName, 'slot 01');
  assert.ok(info.uncompressedBytes > 0);
  assert.ok(info.compressedBytes > 0);
});

test('rejects a wrong key', () => {
  const encoded = gamesave.encode(sampleDoc(), { key: KEY, compress });
  assert.throws(() => gamesave.parse(encoded, { key: Buffer.alloc(32, 8), decompress }),
    /authentication failed/);
});

test('rejects a tampered header because it is authenticated', () => {
  const encoded = gamesave.encode(sampleDoc(), { key: KEY, compress });
  const tampered = Buffer.from(encoded);
  tampered.writeInt16LE(9, 8);
  assert.throws(() => gamesave.parse(tampered, { key: KEY, decompress }), /authentication failed/);
});

test('rejects truncated files and bad magic', () => {
  const encoded = gamesave.encode(sampleDoc(), { key: KEY, compress });
  assert.throws(() => gamesave.parse(encoded.subarray(0, 20), { key: KEY, decompress }), /truncated/);
  const badMagic = Buffer.from(encoded);
  badMagic.writeUInt32LE(0, 0);
  assert.throws(() => gamesave.inspect(badMagic), /magic/);
  const badVersion = Buffer.from(encoded);
  badVersion.writeUInt16LE(2, 4);
  assert.throws(() => gamesave.inspect(badVersion), /version/);
});

test('requires a decompressor when the payload is compressed', () => {
  const encoded = gamesave.encode(sampleDoc(), { key: KEY, compress });
  assert.throws(() => gamesave.parse(encoded, { key: KEY }), /no decompress function/);
});

test('accepts an uncompressed payload for inspection tooling', () => {
  const unzipped = {
    displayName: 'raw',
    header: { slotId: 2, typeId: 26, uniqueId: 0 },
    members: [{ id: 1, body: Buffer.from('{"count":0}') }],
  };
  const encoded = gamesave.encode(unzipped, { key: KEY, compress: (buffer) => buffer });
  const parsed = gamesave.parse(encoded, { key: KEY });
  assert.deepEqual(parsed.members[0].json, { count: 0 });
});

test('validates the key length and member bounds', () => {
  assert.throws(() => gamesave.encode(sampleDoc(), { key: Buffer.alloc(16), compress }), /32 bytes/);
  assert.throws(() => gamesave.encode({ members: [] }, { key: KEY, compress }), /members are required/);
  assert.throws(() => gamesave.encode({ members: [{ id: 300, body: Buffer.alloc(0) }] },
    { key: KEY, compress }), /invalid save member id/);
});
