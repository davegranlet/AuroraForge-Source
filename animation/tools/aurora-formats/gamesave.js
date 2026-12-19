'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');

// WGE/TCAW-shaped encrypted container reader and writer.
//
// Recovered from WGE_SaveData.dll (TRIBUTE 26 v1.7.0), read-only:
//
//   TCAW header (same layout as .tcaw packs)
//   AES-256-GCM, 32-byte key, 12-byte nonce, header as associated data
//   16-byte authentication tag at the end of the file
//   payload is Oodle-compressed
//   decrypted payload is a CINT member container
//   member bodies are JSON object/array trees
//
// Scope limit: this layout has not been shown to open the actual WWE 2K26
// Steam Cloud files (contents_file_a.bin, contents_file_b.bin, or the named
// chunks). The separate save-memory evidence records those files as a different
// opaque format. Do not describe this codec alone as a verified game-save
// editor or as Tribute parity.
//
// Two differences from a .tcaw pack: the key is NOT the CAW-pack key, and the
// payload is compressed with Oodle rather than zlib. Both are injected by the
// caller so this module never contains key material and never guesses a
// compressor:
//
//   key       32-byte Buffer (required to decrypt/encrypt)
//   decompress (buffer) => Buffer   for reads   (Oodle)
//   compress   (buffer) => Buffer   for writes  (Oodle)
//
// Nothing here writes to a live save; callers decide that.

const MAGIC = 0x57414354;
const INNER_MAGIC = 0x544e4943;
const VERSION = 1;
const FLAGS = 3;
const NONCE_LEN = 12;
const TAG_LEN = 16;
const MAX_UNCOMPRESSED = 512 * 1024 * 1024;
const MAX_FILE = 512 * 1024 * 1024;

function requireKey(key) {
  const buffer = Buffer.isBuffer(key) ? key : Buffer.from(key || []);
  if (buffer.length !== 32) throw new Error('save key must be exactly 32 bytes');
  return buffer;
}

function parseHeader(buffer) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
  if (buffer.length > MAX_FILE) throw new Error('save file exceeds size limit');
  const fixed = 19 + NONCE_LEN + 8 + TAG_LEN;
  if (buffer.length < fixed) throw new Error('save file is truncated');
  if (buffer.readUInt32LE(0) !== MAGIC) throw new Error('save magic is not TCAW');
  if (buffer.readUInt16LE(4) !== VERSION) throw new Error('save version is unsupported');
  if (buffer.readUInt16LE(6) !== FLAGS) throw new Error('save flags are unsupported');

  const slotId = buffer.readInt16LE(8);
  const typeId = buffer.readInt32LE(10);
  const uniqueId = buffer.readUInt32LE(14);
  const nameLength = buffer.readUInt8(18);
  const nameStart = 19;
  const nonceStart = nameStart + nameLength;
  if (nonceStart + NONCE_LEN + 8 + TAG_LEN > buffer.length) throw new Error('save header exceeds file');

  const displayName = buffer.subarray(nameStart, nonceStart).toString('utf8');
  const nonce = buffer.subarray(nonceStart, nonceStart + NONCE_LEN);
  const uncompressedBytes = buffer.readUInt32LE(nonceStart + NONCE_LEN);
  const compressedBytes = buffer.readUInt32LE(nonceStart + NONCE_LEN + 4);
  if (uncompressedBytes === 0 || uncompressedBytes > MAX_UNCOMPRESSED) {
    throw new Error('save uncompressed size is invalid');
  }
  const prefixLength = nonceStart + NONCE_LEN + 8;
  if (prefixLength + compressedBytes + TAG_LEN !== buffer.length) {
    throw new Error('save ciphertext length is invalid');
  }
  return {
    slotId,
    typeId,
    uniqueId,
    displayName,
    nonce,
    uncompressedBytes,
    compressedBytes,
    prefixLength,
  };
}

function inspect(buffer) {
  const header = parseHeader(buffer);
  return {
    schema: 'aurora-forge-gamesave-header/v1',
    bytes: buffer.length,
    header: {
      slotId: header.slotId,
      typeId: header.typeId,
      uniqueId: header.uniqueId,
      displayName: header.displayName,
    },
    uncompressedBytes: header.uncompressedBytes,
    compressedBytes: header.compressedBytes,
    encrypted: true,
  };
}

function decrypt(buffer, key) {
  const header = parseHeader(buffer);
  const prefix = buffer.subarray(0, header.prefixLength);
  const ciphertext = buffer.subarray(header.prefixLength, header.prefixLength + header.compressedBytes);
  const tag = buffer.subarray(header.prefixLength + header.compressedBytes);
  const decipher = crypto.createDecipheriv('aes-256-gcm', requireKey(key), header.nonce);
  decipher.setAAD(prefix);
  decipher.setAuthTag(tag);
  try {
    return { header, payload: Buffer.concat([decipher.update(ciphertext), decipher.final()]) };
  } catch {
    throw new Error('save authentication failed (wrong key or modified file)');
  }
}

function parseInner(buffer) {
  if (buffer.length < 6) throw new Error('save inner container is truncated');
  if (buffer.readUInt32LE(0) !== INNER_MAGIC) throw new Error('save inner magic is not CINT');
  const count = buffer.readUInt16LE(4);
  const members = [];
  let offset = 6;
  for (let index = 0; index < count; index += 1) {
    if (offset + 5 > buffer.length) throw new Error('save member header exceeds inner container');
    const id = buffer.readUInt8(offset);
    const length = buffer.readUInt32LE(offset + 1);
    offset += 5;
    if (offset + length > buffer.length) throw new Error('save member payload exceeds inner container');
    members.push({ id, body: buffer.subarray(offset, offset + length) });
    offset += length;
  }
  if (offset !== buffer.length) throw new Error('save inner container has trailing bytes');
  return members;
}

function buildInner(members) {
  if (!Array.isArray(members) || members.length === 0) throw new Error('save members are required');
  if (members.length > 255) throw new Error('save has too many members');
  const entries = members.map((member) => {
    const id = typeof member === 'number' ? member : member.id;
    const body = member && member.body ? Buffer.from(member.body) : Buffer.alloc(0);
    if (!Number.isInteger(id) || id < 0 || id > 255) throw new Error(`invalid save member id ${id}`);
    return { id, body };
  }).sort((a, b) => a.id - b.id);
  const total = 6 + entries.reduce((sum, entry) => sum + 5 + entry.body.length, 0);
  const out = Buffer.alloc(total);
  out.writeUInt32LE(INNER_MAGIC, 0);
  out.writeUInt16LE(entries.length, 4);
  let offset = 6;
  for (const entry of entries) {
    out.writeUInt8(entry.id, offset);
    out.writeUInt32LE(entry.body.length, offset + 1);
    entry.body.copy(out, offset + 5);
    offset += 5 + entry.body.length;
  }
  return out;
}

function looksLikeJson(body) {
  const text = body.subarray(0, 64).toString('utf8').trimStart();
  return text.startsWith('{') || text.startsWith('[');
}

function parse(buffer, options = {}) {
  if (!options.key) throw new Error('a 32-byte save key is required');
  const { header, payload } = decrypt(buffer, options.key);

  let raw;
  if (payload.length >= 4 && payload.readUInt32LE(0) === INNER_MAGIC) {
    raw = payload;
  } else {
    if (typeof options.decompress !== 'function') {
      throw new Error('save payload is compressed and no decompress function was supplied');
    }
    raw = options.decompress(payload);
    if (!Buffer.isBuffer(raw)) raw = Buffer.from(raw);
    if (raw.readUInt32LE(0) !== INNER_MAGIC) throw new Error('decompressed save payload is not CINT');
  }
  if (raw.length !== header.uncompressedBytes) {
    throw new Error(`save uncompressed size mismatch (${raw.length} != ${header.uncompressedBytes})`);
  }

  const members = parseInner(raw).map((member) => {
    let json = null;
    if (looksLikeJson(member.body)) {
      try {
        json = JSON.parse(member.body.toString('utf8'));
      } catch {
        json = null;
      }
    }
    return { id: member.id, bytes: member.body.length, body: member.body, json };
  });

  return {
    schema: 'aurora-forge-gamesave/v1',
    header: {
      slotId: header.slotId,
      typeId: header.typeId,
      uniqueId: header.uniqueId,
      displayName: header.displayName,
    },
    bytes: buffer.length,
    uncompressedBytes: header.uncompressedBytes,
    compressedBytes: header.compressedBytes,
    members,
  };
}

function parseFile(file, options = {}) {
  const stat = fs.statSync(file);
  if (!stat.isFile()) throw new Error('input is not a file');
  if (stat.size <= 0 || stat.size > MAX_FILE) throw new Error('save file is outside size bounds');
  return parse(fs.readFileSync(file), options);
}

function encode(doc, options = {}) {
  if (!doc || !Array.isArray(doc.members)) throw new Error('save document is missing members');
  if (!options.key) throw new Error('a 32-byte save key is required');
  if (typeof options.compress !== 'function') throw new Error('an Oodle compress function is required');

  const inner = buildInner(doc.members);
  if (inner.length > MAX_UNCOMPRESSED) throw new Error('save payload exceeds size limit');
  const payload = options.compress(inner);
  if (!Buffer.isBuffer(payload)) throw new Error('compress must return a Buffer');

  const nameBytes = Buffer.from(String(doc.displayName || ''), 'utf8').subarray(0, 255);
  const nonce = options.nonce ? Buffer.from(options.nonce) : crypto.randomBytes(NONCE_LEN);
  if (nonce.length !== NONCE_LEN) throw new Error('nonce must be 12 bytes');

  const prefix = Buffer.alloc(19 + nameBytes.length + NONCE_LEN + 8);
  prefix.writeUInt32LE(MAGIC, 0);
  prefix.writeUInt16LE(VERSION, 4);
  prefix.writeUInt16LE(FLAGS, 6);
  prefix.writeInt16LE(doc.header?.slotId ?? 0, 8);
  prefix.writeInt32LE(doc.header?.typeId ?? 0, 10);
  prefix.writeUInt32LE((doc.header?.uniqueId ?? 0) >>> 0, 14);
  prefix.writeUInt8(nameBytes.length, 18);
  nameBytes.copy(prefix, 19);
  nonce.copy(prefix, 19 + nameBytes.length);
  prefix.writeUInt32LE(inner.length, 19 + nameBytes.length + NONCE_LEN);
  prefix.writeUInt32LE(payload.length, 19 + nameBytes.length + NONCE_LEN + 4);

  const cipher = crypto.createCipheriv('aes-256-gcm', requireKey(options.key), nonce);
  cipher.setAAD(prefix);
  const ciphertext = Buffer.concat([cipher.update(payload), cipher.final()]);
  return Buffer.concat([prefix, ciphertext, cipher.getAuthTag()]);
}

module.exports = {
  MAGIC,
  INNER_MAGIC,
  VERSION,
  FLAGS,
  inspect,
  parse,
  parseFile,
  encode,
  buildInner,
  parseInner,
  decrypt,
  parseHeader,
};
