'use strict';
// WWE 2K26 `Sdb/*.sdb` container decoder (CAK v9.9 payload encryption).
//
// The game ships SDB entries in bakedfile*.cak with entry flag bits 0x11
// (EntryEncryptionFlags.Encrypted | EncryptedPlus). Stored bytes are therefore
// encrypted twice, and the two layers only touch known key material:
//
//   encryption (writer):  stored = RotateCryptV9_9( ChaCha20( rawSdb )[0..256] )
//   decryption (reader):  tmp    = RotateCryptV9_9^-1( stored[0..256] )
//                         rawSdb = ChaCha20^-1( tmp )   // whole entry
//
//   * ChaCha20  : counter 0, constant 32-byte key, 12-byte nonce (4 zero bytes
//                 then an 8-byte constant), custom 16-byte sigma constants.
//                 Only the keystream is key material; no per-entry input.
//   * RotateCryptV9_9 : first 256 bytes only, keyed by the per-entry "file
//                 mangling key" derived from the archive key, CompressedSize
//                 and DataOffset (v9.9 branch of SysCore::BakedDataFile::
//                 GetFileManglingKey).
//
// Derivation source: decompiled Discovery Meta "Bakery.Core" /
// "Bakery.Crypto" (tool-forensics/2026-11-02), functions DecryptFileDataAndCheck,
// Chacha20Crypt, GetFileManglingKey(9,9), RotateCryptV9_9Cryptor. Verified
// byte-for-byte against the live Sdb/ENG.sdb in bakedfile03.cak.
//
// This module only unwraps the container. The resulting buffer is a raw 2K26
// SDB whose string payloads are still mangled per record; index it with
// animation/tools/sdb-2k26.js (`indexRecords`).

const u32 = (value) => value >>> 0;
const rol32 = (value, shift) => {
  const amount = shift & 31;
  return amount === 0 ? u32(value) : u32((value << amount) | (value >>> (32 - amount)));
};
const rotr8 = (value, shift) => {
  const amount = shift & 7;
  return amount === 0 ? value : ((value >>> amount) | (value << (8 - amount))) & 0xff;
};
const rotl8 = (value, shift) => {
  const amount = shift & 7;
  return amount === 0 ? value : ((value << amount) | (value >>> (8 - amount))) & 0xff;
};

const CHACHA_KEY = Buffer.from('G7MGM-k_BB-iw4Y%ftP%2Rg2;-Rrp[RK', 'ascii');
const CHACHA_NONCE = Buffer.concat([Buffer.alloc(4), Buffer.from('hrA*WPe$', 'ascii')]);
const CHACHA_SIGMA = Buffer.from('a_42W0*X{W1+@N%x', 'ascii');
const CHACHA_STATE = new Uint32Array(16);
for (let index = 0; index < 4; index += 1) CHACHA_STATE[index] = CHACHA_SIGMA.readUInt32LE(index * 4);
for (let index = 0; index < 8; index += 1) CHACHA_STATE[4 + index] = CHACHA_KEY.readUInt32LE(index * 4);
CHACHA_STATE[13] = CHACHA_NONCE.readUInt32LE(0);
CHACHA_STATE[14] = CHACHA_NONCE.readUInt32LE(4);
CHACHA_STATE[15] = CHACHA_NONCE.readUInt32LE(8);

const ROTATE_BYTES = 256;
const RAW_VERSION = 256;

function chachaBlock(counter) {
  const base = new Uint32Array(16);
  base.set(CHACHA_STATE);
  base[12] = counter;
  const work = new Uint32Array(16);
  work.set(base);
  const quarter = (a, b, c, d) => {
    work[a] = u32(work[a] + work[b]); work[d] = rol32(work[d] ^ work[a], 16);
    work[c] = u32(work[c] + work[d]); work[b] = rol32(work[b] ^ work[c], 12);
    work[a] = u32(work[a] + work[b]); work[d] = rol32(work[d] ^ work[a], 8);
    work[c] = u32(work[c] + work[d]); work[b] = rol32(work[b] ^ work[c], 7);
  };
  for (let round = 0; round < 10; round += 1) {
    quarter(0, 4, 8, 12); quarter(1, 5, 9, 13); quarter(2, 6, 10, 14); quarter(3, 7, 11, 15);
    quarter(0, 5, 10, 15); quarter(1, 6, 11, 12); quarter(2, 7, 8, 13); quarter(3, 4, 9, 14);
  }
  const block = Buffer.alloc(64);
  for (let index = 0; index < 16; index += 1) block.writeUInt32LE(u32(work[index] + base[index]), index * 4);
  return block;
}

function chachaKeystream(length) {
  const stream = Buffer.alloc(length);
  for (let position = 0, counter = 0; position < length; counter += 1) {
    const block = chachaBlock(counter);
    const count = Math.min(64, length - position);
    block.copy(stream, position, 0, count);
    position += count;
  }
  return stream;
}

function xorKeystream(input) {
  const output = Buffer.from(input);
  for (let position = 0, counter = 0; position < output.length; counter += 1) {
    const block = chachaBlock(counter);
    const count = Math.min(64, output.length - position);
    for (let index = 0; index < count; index += 1) output[position + index] ^= block[index];
    position += count;
  }
  return output;
}

function crc32cByteRaw(seed, value) {
  let crc = u32(seed ^ (value & 0xff));
  for (let bit = 0; bit < 8; bit += 1) crc = u32((crc >>> 1) ^ ((crc & 1) ? 0x82f63b78 : 0));
  return crc;
}

function crc32cU32Raw(seed, value) {
  let crc = seed >>> 0;
  for (let index = 0; index < 4; index += 1) crc = crc32cByteRaw(crc, (value >>> (index * 8)) & 0xff);
  return crc;
}

function fnv1a64Signed(input) {
  let hash = 0xcbf29ce484222325n;
  for (const byte of input) hash = BigInt.asUintN(64, (hash ^ BigInt((byte << 24) >> 24)) * 0x100000001b3n);
  return hash;
}

function scrambleGenSeed(bytes) {
  let value = 0;
  for (const byte of bytes) {
    value = u32((value << 4) + byte);
    value = u32((value ^ (u32(value & 0xf0000000) >>> 24)) & 0x0fffffff);
  }
  return value;
}

// SysCore::BakedDataFile::GetFileManglingKey, cake v9.9 branch.
function fileManglingKey(archiveKey, storedSize, dataOffset) {
  const key = archiveKey >>> 0;
  const size = storedSize >>> 0;
  const offset = BigInt(dataOffset);
  const mixed = Number((offset ^ BigInt(key)) & 0xffffffffn);
  const high = Number((offset >> 32n) & 0xffffffffn);
  const seedBytes = Buffer.alloc(32);
  seedBytes.writeUInt32LE(key, 0);
  seedBytes.writeUInt32LE(u32(~size), 4);
  seedBytes.writeUInt32LE(mixed, 8);
  seedBytes.writeUInt32LE(high, 12);
  seedBytes.writeUInt32LE(u32(~size), 16);
  seedBytes.writeUInt32LE(key, 20);
  seedBytes.writeUInt32LE(crc32cU32Raw(u32(~size), key), 24);
  seedBytes.writeUInt32LE(crc32cU32Raw(mixed, high), 28);
  const hash = fnv1a64Signed(seedBytes);
  const folded = u32(Number(((~hash) >> 32n) & 0xffffffffn));
  const littleEndian = Buffer.alloc(8);
  littleEndian.writeBigUInt64LE(hash);
  const scrambled = scrambleGenSeed(littleEndian);
  return u32(folded ^ u32(scrambled ^ Number(hash & 0xffffffffn)));
}

function rotateDecryptByte(cipherByte, index, keyBytes) {
  const keyIndex = (((index - 1) % 4) + 4) % 4;
  const mask = (keyBytes[keyIndex] + (index + 1)) & 0xff;
  const rotateAmount = (31 - ((index + 1) % 8)) & 7;
  const rotated = rotr8(cipherByte, rotateAmount);
  return rotl8((rotated ^ mask) & 0xff, ((((index - 1) % 8) + 8) % 8) & 7);
}

function rotateDecryptFirstBytes(buffer, key) {
  const inverted = u32(~key);
  const keyBytes = [inverted & 0xff, (inverted >>> 8) & 0xff, (inverted >>> 16) & 0xff, (inverted >>> 24) & 0xff];
  const limit = Math.min(ROTATE_BYTES, buffer.length);
  for (let index = 0; index < limit; index += 1) buffer[index] = rotateDecryptByte(buffer[index], index, keyBytes);
}

// Fallback when the caller only has the archive key: every raw 2K26 SDB starts
// with the little-endian tag 00 01 00 00, which pins the four rotate key bytes
// after the ChaCha20 keystream is known. The recovered key is then validated by
// the full index-table check below, so this does not accept arbitrary data.
function recoverRotateKey(stored) {
  const stream = chachaKeystream(ROTATE_BYTES);
  const expected = [0x00, 0x01, 0x00, 0x00];
  const keyBytes = [0, 0, 0, 0];
  for (let index = 0; index < 4; index += 1) {
    const keyIndex = (((index - 1) % 4) + 4) % 4;
    let found = -1;
    for (let candidate = 0; candidate < 256; candidate += 1) {
      const trial = [0, 0, 0, 0];
      trial[keyIndex] = candidate;
      if ((rotateDecryptByte(stored[index], index, trial) ^ stream[index]) === expected[index]) { found = candidate; break; }
    }
    if (found < 0) throw new Error('Could not recover the SDB container rotate key.');
    keyBytes[keyIndex] = found;
  }
  return keyBytes;
}

function validateRawSdb(buffer) {
  if (buffer.length < 8) throw new Error('Decoded SDB is truncated.');
  const version = buffer.readUInt32LE(0);
  if (version !== 0 && version !== RAW_VERSION) throw new Error(`Decoded SDB has an invalid version ${version}.`);
  const count = buffer.readUInt32LE(4);
  if (count < 1) throw new Error('Decoded SDB contains no records.');
  const tableEnd = 8 + count * 12;
  if (tableEnd > buffer.length) throw new Error('Decoded SDB index table exceeds the file.');
  const first = { offset: buffer.readUInt32LE(8), length: buffer.readUInt32LE(12) };
  if (first.offset !== tableEnd) throw new Error('Decoded SDB index table does not start at the string pool.');
  const ids = new Set();
  for (let index = 0; index < count; index += 1) {
    const at = 8 + index * 12;
    const offset = buffer.readUInt32LE(at);
    const length = buffer.readUInt32LE(at + 4);
    const id = buffer.readUInt32LE(at + 8);
    if (offset < tableEnd || length > buffer.length - offset) throw new Error(`Decoded SDB record ${index} exceeds the string pool.`);
    if (ids.has(id)) throw new Error(`Decoded SDB id ${id} is duplicated.`);
    ids.add(id);
  }
  // Offsets are not monotonic: identical strings are de-duplicated and share a
  // pool offset, so only bounds and id uniqueness are structural invariants.
  return { version, count };
}

function isContainer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) return false;
  const version = buffer.readUInt32LE(0);
  return version !== 0 && version !== RAW_VERSION;
}

function decodeContainer(buffer, options = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) throw new Error('The SDB container input must be a Buffer of at least 8 bytes.');
  const { archiveKey, chunks, storedSize, offset } = options;
  if (!isContainer(buffer)) return Buffer.from(buffer); // already raw: idempotent
  if (buffer.length < ROTATE_BYTES) throw new Error('The SDB container is truncated: the protected block is incomplete.');
  if (Array.isArray(chunks) && chunks.length) {
    const last = typeof chunks[chunks.length - 1] === 'number' ? chunks[chunks.length - 1] : chunks[chunks.length - 1] && chunks[chunks.length - 1].end;
    if (Number(last) !== buffer.length) throw new Error(`The SDB container length ${buffer.length} does not match the chunk table end ${last}.`);
  }
  const tmp = Buffer.from(buffer);
  if (archiveKey !== undefined && offset !== undefined) {
    const key = fileManglingKey(archiveKey, storedSize === undefined ? buffer.length : storedSize, offset);
    rotateDecryptFirstBytes(tmp, key);
  } else {
    const keyBytes = recoverRotateKey(buffer);
    const limit = Math.min(ROTATE_BYTES, tmp.length);
    for (let index = 0; index < limit; index += 1) tmp[index] = rotateDecryptByte(buffer[index], index, keyBytes);
  }
  const decoded = xorKeystream(tmp);
  validateRawSdb(decoded);
  return decoded;
}

module.exports = { decodeContainer, isContainer, fileManglingKey, chachaDecrypt: xorKeystream, validateRawSdb };

if (require.main === module) {
  const fs = require('fs');
  const [input, output] = process.argv.slice(2);
  if (!input || !output) {
    console.error('Usage: node sdb-container-2k26.js <packed.sdb> <out.sdb> [--key <hex>] [--offset <n>] [--size <n>]');
    process.exit(2);
  }
  const args = process.argv.slice(4);
  const option = (name) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };
  const key = option('--key');
  const offset = option('--offset');
  const size = option('--size');
  const decoded = decodeContainer(fs.readFileSync(input), {
    archiveKey: key === undefined ? undefined : parseInt(key, 16),
    offset: offset === undefined ? undefined : Number(offset),
    storedSize: size === undefined ? undefined : Number(size)
  });
  fs.writeFileSync(output, decoded);
  console.log('ok', output, decoded.length, 'bytes');
}
