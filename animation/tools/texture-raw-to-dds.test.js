'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDds, inferGeometry, mipChainBytes, fullMipCount, parseTextureDatabase, finalizeTexturePayload, fnv1a64 } = require('./texture-raw-to-dds');

test('mip chain sizes match the standard block-compressed layout', () => {
  // BC1 1024x1024 with full mips is the Katana colour texture size.
  assert.equal(mipChainBytes(1024, 1024, 'BC1', 11), 699064);
  // BC3 1024x1024 with full mips is the normal map size.
  assert.equal(mipChainBytes(1024, 1024, 'BC3', 11), 1398128);
  assert.equal(mipChainBytes(4, 4, 'BC1', 1), 8);
  assert.equal(fullMipCount(1024, 1024), 11);
  assert.equal(fullMipCount(2048, 512), 12);
});

test('geometry is inferred from the payload length', () => {
  assert.deepEqual(inferGeometry(699064, 'BC1'), { width: 1024, height: 1024, mips: 11, exact: true });
  assert.deepEqual(inferGeometry(1398128, 'BC3'), { width: 1024, height: 1024, mips: 11, exact: true });
  assert.equal(inferGeometry(12345, 'BC1'), null);
});

test('a DDS header is written with the right dimensions and fourCC', () => {
  const payload = Buffer.alloc(mipChainBytes(256, 256, 'BC1', 9), 7);
  const built = buildDds(payload, { format: 'BC1' });
  assert.equal(built.width, 256);
  assert.equal(built.height, 256);
  assert.equal(built.mips, 9);
  assert.equal(built.buffer.subarray(0, 4).toString('ascii'), 'DDS ');
  assert.equal(built.buffer.readUInt32LE(4), 124);
  assert.equal(built.buffer.readUInt32LE(12), 256, 'height');
  assert.equal(built.buffer.readUInt32LE(16), 256, 'width');
  assert.equal(built.buffer.subarray(84, 88).toString('ascii'), 'DXT1');
  assert.equal(built.buffer.length, 128 + payload.length);
});

test('BC3 maps to DXT5 and BC5 to ATI2', () => {
  const bc3 = buildDds(Buffer.alloc(mipChainBytes(64, 64, 'BC3', 7)), { format: 'BC3' });
  assert.equal(bc3.buffer.subarray(84, 88).toString('ascii'), 'DXT5');
  const bc5 = buildDds(Buffer.alloc(mipChainBytes(64, 64, 'BC5', 7)), { format: 'BC5' });
  assert.equal(bc5.buffer.subarray(84, 88).toString('ascii'), 'ATI2');
});

test('an explicit size that does not match the payload is refused', () => {
  assert.throws(
    () => buildDds(Buffer.alloc(1000), { format: 'BC1', width: 1024, height: 1024, mips: 11 }),
    /needs 699064/
  );
});

test('an unknown format is refused', () => {
  assert.throws(() => buildDds(Buffer.alloc(16), { format: 'RGBA' }), /Unsupported texture format/);
});
function textureDatabase(entries) {
  const records = entries.map((entry) => {
    const record = Buffer.alloc(56);
    record.writeBigUInt64LE(BigInt('0x' + fnv1a64(entry.path)), 0);
    record.writeUInt16LE(entry.width, 10);
    record.writeUInt16LE(entry.height, 12);
    record.writeUInt32LE(entry.formatHash, 36);
    record[41] = entry.mips;
    return record;
  });
  const header = Buffer.alloc(16);
  header.write('T_DB', 0, 'ascii');
  header.writeUInt32LE(6, 4);
  header.writeUInt32LE(records.length, 8);
  header.writeUInt32LE(56, 12);
  return Buffer.concat([header, ...records]);
}

test('the texture database supplies exact geometry and format', () => {
  const payload = Buffer.alloc(mipChainBytes(256, 256, 'BC3', 9), 3);
  const database = parseTextureDatabase(textureDatabase([
    { path: 'Props/x/Textures/a.tex', width: 256, height: 256, mips: 9, formatHash: 0x9ee2bd60 }
  ]));
  assert.ok(database);
  const built = finalizeTexturePayload(payload, { virtualPath: 'Props/x/Textures/a.dds', database });
  assert.equal(built.width, 256);
  assert.equal(built.height, 256);
  assert.equal(built.mips, 9);
  assert.equal(built.format, 'BC3');
  assert.equal(built.source, 'texture-database');
});

test('a missing database record falls back to inference', () => {
  const payload = Buffer.alloc(mipChainBytes(1024, 1024, 'BC1', 11), 0);
  const database = parseTextureDatabase(textureDatabase([
    { path: 'something/else.tex', width: 64, height: 64, mips: 7, formatHash: 0x9ee2bd60 }
  ]));
  const built = finalizeTexturePayload(payload, { virtualPath: 'Props/y/Textures/b.tex', database });
  assert.equal(built.width, 1024);
  assert.equal(built.format, 'BC1');
  assert.equal(built.source, 'inferred');
});

test('a malformed database is ignored rather than trusted', () => {
  assert.equal(parseTextureDatabase(Buffer.from('nope')), null);
  const wrongVersion = Buffer.from(textureDatabase([{ path: 'a.tex', width: 4, height: 4, mips: 1, formatHash: 0x7fd9cd97 }]));
  wrongVersion.writeUInt32LE(5, 4);
  assert.equal(parseTextureDatabase(wrongVersion), null);
});