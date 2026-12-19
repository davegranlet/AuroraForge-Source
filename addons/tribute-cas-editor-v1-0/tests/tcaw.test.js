'use strict';
// Aurora Forge — TCAW container codec tests (clean-room).
//
// The fixtures are built by tests/helpers/make-fixture.js, which does not
// import src/tcaw.js. A gated test reads a real sample when
// AURORA_TCAW_SAMPLE is set; it skips cleanly otherwise.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const tcaw = require('../src/tcaw.js');
const fx = require('./helpers/make-fixture.js');

const HEADER_FIXED = 39; // 19 fixed bytes + 12 nonce + 8 size fields

function makeFile(dir, name, spec) {
  const file = path.join(dir, name);
  return fx.writePack(file, spec);
}

function baseSpec(dir, name, overrides = {}) {
  return {
    file: path.join(dir, name),
    slotId: 3000,
    cawType: 1,
    uniqueId: 7,
    displayName: 'W23 TEST',
    nonce: fx.makeNonce(),
    members: fx.sampleMembers(fx.sampleAttireJson()),
    ...overrides,
  };
}

test('key derivation matches the documented static format constant', () => {
  const key = tcaw.deriveKey();
  assert.equal(key.length, 32);
  assert.equal(key.toString('hex'), tcaw.STATIC_KEY_HEX);
  assert.equal(tcaw.STATIC_KEY_HEX,
    'f4dddbfa422816ae7cb4c86ae39769a1999666ba99f3bcde4fc3a53408277c39');
});

test('header layout is the self-consistent sequential packing (SPEC §2.1 offsets corrected)', () => {
  const dir = fx.tmpDir('tcaw-header-');
  const spec = baseSpec(dir, 'header.tcaw');
  const built = makeFile(dir, 'header.tcaw', spec);
  const raw = fs.readFileSync(built.file);
  assert.equal(raw.readUInt32LE(0), tcaw.MAGIC);
  assert.equal(raw.readUInt16LE(4), 1);
  assert.equal(raw.readUInt16LE(6), 3);
  assert.equal(raw.readInt16LE(8), 3000);
  assert.equal(raw.readInt32LE(10), 1);
  assert.equal(raw.readUInt32LE(14), 7);
  assert.equal(raw.readUInt8(18), 'W23 TEST'.length);
  assert.equal(raw.toString('utf8', 19, 19 + 'W23 TEST'.length), 'W23 TEST');
  assert.equal(built.header.length, HEADER_FIXED + 'W23 TEST'.length);
  assert.equal(built.header.length + built.ciphertext.length + 16, raw.length);
});

test('independent fixture reads back with every member byte-identical', () => {
  const dir = fx.tmpDir('tcaw-read-');
  const spec = baseSpec(dir, 'read.tcaw');
  const built = makeFile(dir, 'read.tcaw', spec);
  const pack = tcaw.readPack(built.file);
  assert.ok(pack, 'readPack returned null');
  assert.equal(pack.header.slotId, 3000);
  assert.equal(pack.header.cawType, 1);
  assert.equal(pack.header.uniqueId, 7);
  assert.equal(pack.header.displayName, 'W23 TEST');
  assert.equal(pack.header.nameLen, 8);
  assert.equal(pack.uncompressedLen, built.uncompressedLen);
  assert.equal(pack.compressedLen, built.compressedLen);
  assert.equal(pack.fileLength, built.fileLength);
  assert.equal(pack.headerLength, built.header.length);
  assert.equal(pack.members.size, 8);
  for (const record of spec.members) {
    const got = pack.members.get(record.id);
    assert.ok(got, `member ${record.id} missing`);
    assert.ok(got.equals(record.payload), `member ${record.id} payload differs`);
  }
  assert.equal(pack.inner.length, built.inner.length);
  assert.ok(pack.inner.equals(built.inner));
});

test('byte-identical round trip of an independently built fixture (payload reused)', () => {
  const dir = fx.tmpDir('tcaw-rt-reuse-');
  const spec = baseSpec(dir, 'in.tcaw');
  const built = makeFile(dir, 'in.tcaw', spec);
  const pack = tcaw.readPack(built.file);
  const out = path.join(dir, 'out.tcaw');
  tcaw.writePack({
    path: out,
    header: {
      slotId: pack.header.slotId,
      cawType: pack.header.cawType,
      uniqueId: pack.header.uniqueId,
      displayName: pack.header.displayName,
    },
    members: pack.members,
    nonce: pack.nonce,
    reuse: { inner: pack.inner, ciphertext: pack.ciphertext, tag: pack.tag },
  });
  assert.ok(fs.readFileSync(out).equals(built.bytes), 'round-tripped bytes differ');
});

test('byte-identical round trip of an independently built fixture (recompress + re-encrypt)', () => {
  const dir = fx.tmpDir('tcaw-rt-crypto-');
  const spec = baseSpec(dir, 'in.tcaw');
  const built = makeFile(dir, 'in.tcaw', spec);
  const pack = tcaw.readPack(built.file);
  const out = path.join(dir, 'out.tcaw');
  tcaw.writePack({
    path: out,
    header: {
      slotId: pack.header.slotId,
      cawType: pack.header.cawType,
      uniqueId: pack.header.uniqueId,
      displayName: pack.header.displayName,
    },
    members: pack.members,
    nonce: pack.nonce,
  });
  assert.ok(fs.readFileSync(out).equals(built.bytes), 'recompressed round trip differs');
});

test('writer output is readable and preserves header and members', () => {
  const dir = fx.tmpDir('tcaw-write-');
  const file = path.join(dir, 'written.tcaw');
  const members = new Map([
    [1, Buffer.from('slot', 'utf8')],
    [3, Buffer.from(fx.sampleAttireJson(), 'utf8')],
    [8, Buffer.from('extra', 'utf8')],
  ]);
  const info = tcaw.writePack({
    path: file,
    header: { slotId: -2, cawType: 9, uniqueId: 42, displayName: 'WRITER' },
    members,
  });
  assert.equal(info.memberCount, 3);
  assert.equal(info.fileLength, fs.statSync(file).size);
  const pack = tcaw.readPack(file);
  assert.equal(pack.header.slotId, -2);
  assert.equal(pack.header.cawType, 9);
  assert.equal(pack.header.uniqueId, 42);
  assert.equal(pack.header.displayName, 'WRITER');
  assert.equal(pack.members.size, 3);
  assert.ok(pack.members.get(1).equals(Buffer.from('slot', 'utf8')));
  assert.ok(pack.members.get(8).equals(Buffer.from('extra', 'utf8')));
  assert.equal(fs.existsSync(file + '.tmp'), false, 'temporary file left behind');
});

test('exact-length invariant rejects truncation and trailing bytes', () => {
  const dir = fx.tmpDir('tcaw-len-');
  const built = makeFile(dir, 'len.tcaw', baseSpec(dir, 'len.tcaw'));
  const raw = fs.readFileSync(built.file);
  const truncated = path.join(dir, 'truncated.tcaw');
  fs.writeFileSync(truncated, raw.subarray(0, raw.length - 1));
  const trailing = path.join(dir, 'trailing.tcaw');
  fs.writeFileSync(trailing, Buffer.concat([raw, Buffer.from([0])]));
  assert.equal(tcaw.readPackDetailed(truncated).code, 'BAD_FILE_LENGTH');
  assert.equal(tcaw.readPackDetailed(trailing).code, 'BAD_FILE_LENGTH');
});

test('bad magic, version and flags are rejected', () => {
  const dir = fx.tmpDir('tcaw-badhead-');
  const built = makeFile(dir, 'bad.tcaw', baseSpec(dir, 'bad.tcaw'));
  const raw = fs.readFileSync(built.file);
  const cases = [
    ['BAD_MAGIC', (b) => b.writeUInt32LE(0, 0)],
    ['BAD_VERSION', (b) => b.writeUInt16LE(2, 4)],
    ['BAD_FLAGS', (b) => b.writeUInt16LE(1, 6)],
  ];
  for (const [code, mutate] of cases) {
    const copy = Buffer.from(raw);
    mutate(copy);
    const file = path.join(dir, code.toLowerCase() + '.tcaw');
    fs.writeFileSync(file, copy);
    const result = tcaw.readPackDetailed(file);
    assert.equal(result.ok, false, `${code} was accepted`);
    assert.equal(result.code, code);
  }
});

test('uncompressedLen outside 1..256 MiB is rejected', () => {
  const dir = fx.tmpDir('tcaw-uncomp-');
  const built = makeFile(dir, 'uncomp.tcaw', baseSpec(dir, 'uncomp.tcaw'));
  const raw = fs.readFileSync(built.file);
  const nameLen = raw.readUInt8(18);
  const sizesStart = 19 + nameLen + 12;
  for (const [value, code] of [[0, 'BAD_UNCOMPRESSED_LEN'], [268435457, 'BAD_UNCOMPRESSED_LEN']]) {
    const copy = Buffer.from(raw);
    copy.writeUInt32LE(value, sizesStart);
    const file = path.join(dir, `uncomp-${value}.tcaw`);
    fs.writeFileSync(file, copy);
    assert.equal(tcaw.readPackDetailed(file).code, code);
  }
});

test('ciphertext and tag tampering fail GCM authentication', () => {
  const dir = fx.tmpDir('tcaw-tamper-');
  const built = makeFile(dir, 'tamper.tcaw', baseSpec(dir, 'tamper.tcaw'));
  const raw = fs.readFileSync(built.file);
  const nameLen = raw.readUInt8(18);
  const headerEnd = HEADER_FIXED + nameLen;
  const ct = Buffer.from(raw);
  ct[headerEnd] ^= 0xff;
  const ctFile = path.join(dir, 'ct.tcaw');
  fs.writeFileSync(ctFile, ct);
  assert.equal(tcaw.readPackDetailed(ctFile).code, 'GCM_FAILURE');

  const tag = Buffer.from(raw);
  tag[tag.length - 1] ^= 0xff;
  const tagFile = path.join(dir, 'tag.tcaw');
  fs.writeFileSync(tagFile, tag);
  assert.equal(tcaw.readPackDetailed(tagFile).code, 'GCM_FAILURE');
});

test('CINT table: exact consumption, member id range and length overrun', () => {
  const valid = tcaw.buildInner(new Map([[1, Buffer.from('a')], [3, Buffer.from('bb')]]));
  const parsed = tcaw.parseInner(valid);
  assert.equal(parsed.size, 2);
  assert.ok(parsed.get(1).equals(Buffer.from('a')));
  assert.ok(parsed.get(3).equals(Buffer.from('bb')));

  const trailing = Buffer.concat([valid, Buffer.from([0])]);
  assert.throws(() => tcaw.parseInner(trailing), (e) => e.code === 'INNER_TRAILING');

  const overrun = Buffer.alloc(6 + 5 + 4);
  overrun.writeUInt32LE(tcaw.INNER_MAGIC, 0);
  overrun.writeUInt16LE(1, 4);
  overrun.writeUInt8(1, 6);
  overrun.writeUInt32LE(99, 7);
  assert.throws(() => tcaw.parseInner(overrun), (e) => e.code === 'INNER_OVERRUN');

  const badId = Buffer.alloc(6 + 5);
  badId.writeUInt32LE(tcaw.INNER_MAGIC, 0);
  badId.writeUInt16LE(1, 4);
  badId.writeUInt8(9, 6);
  badId.writeUInt32LE(0, 7);
  assert.throws(() => tcaw.parseInner(badId), (e) => e.code === 'BAD_MEMBER_ID');

  const badMagic = Buffer.alloc(6);
  badMagic.writeUInt32LE(0, 0);
  badMagic.writeUInt16LE(0, 4);
  assert.throws(() => tcaw.parseInner(badMagic), (e) => e.code === 'BAD_INNER_MAGIC');
});

test('empty packs are refused on write and read', () => {
  const dir = fx.tmpDir('tcaw-empty-');
  const file = path.join(dir, 'empty.tcaw');
  assert.throws(() => tcaw.writePack({
    path: file,
    header: { slotId: 0, cawType: 0, uniqueId: 0, displayName: '' },
    members: new Map(),
  }), (e) => e.code === 'EMPTY_PACK');

  const built = fx.buildPack({
    slotId: 0, cawType: 0, uniqueId: 0, displayName: '', nonce: fx.makeNonce(), members: [],
  });
  const emptyFile = path.join(dir, 'empty-container.tcaw');
  fs.writeFileSync(emptyFile, built.bytes);
  assert.equal(tcaw.readPackDetailed(emptyFile).code, 'EMPTY_PACK');
});

test('displayName is truncated to 255 bytes on write', () => {
  const dir = fx.tmpDir('tcaw-name-');
  const file = path.join(dir, 'name.tcaw');
  const longName = 'A'.repeat(300);
  tcaw.writePack({
    path: file,
    header: { slotId: 0, cawType: 0, uniqueId: 0, displayName: longName },
    members: new Map([[3, Buffer.from('{}', 'utf8')]]),
  });
  const pack = tcaw.readPack(file);
  assert.equal(pack.header.nameLen, 255);
  assert.equal(Buffer.byteLength(pack.header.displayName, 'utf8'), 255);
});

test('zlib output must match the declared uncompressed length exactly', () => {
  const inner = Buffer.from('hello world', 'utf8');
  const compressed = tcaw.compressInner(inner);
  assert.ok(tcaw.decompressInner(compressed, inner.length).equals(inner));
  assert.throws(() => tcaw.decompressInner(compressed, inner.length + 1), (e) => e.code === 'ZLIB_SIZE_MISMATCH');
  assert.throws(() => tcaw.decompressInner(compressed, inner.length - 1), (e) => e.code === 'ZLIB_SIZE_MISMATCH');
  assert.throws(() => tcaw.decompressInner(Buffer.from('not zlib', 'utf8'), 5), (e) => e.code === 'ZLIB_FAILURE');
});

test('reuse of an encrypted payload is refused when members changed', () => {
  const dir = fx.tmpDir('tcaw-reuse-');
  const built = makeFile(dir, 'reuse.tcaw', baseSpec(dir, 'reuse.tcaw'));
  const pack = tcaw.readPack(built.file);
  const changed = new Map(pack.members);
  changed.set(3, Buffer.from('{"schema":1}', 'utf8'));
  assert.throws(() => tcaw.writePack({
    path: path.join(dir, 'changed.tcaw'),
    header: { slotId: 0, cawType: 0, uniqueId: 0, displayName: '' },
    members: changed,
    nonce: pack.nonce,
    reuse: { inner: pack.inner, ciphertext: pack.ciphertext, tag: pack.tag },
  }), (e) => e.code === 'REUSE_MISMATCH');
});

test('real sample (gated on AURORA_TCAW_SAMPLE)', { skip: process.env.AURORA_TCAW_SAMPLE ? false : 'AURORA_TCAW_SAMPLE is unset' }, () => {
  const result = tcaw.readPackDetailed(process.env.AURORA_TCAW_SAMPLE);
  assert.equal(result.ok, true, result.message);
  assert.ok(result.pack.members.size > 0);
});
