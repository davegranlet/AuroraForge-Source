'use strict';
// Aurora Forge — TCAW container codec (clean-room implementation).
//
// Reads and writes the community CAW pack container described in
// addons/tribute-cas-editor-v1-0/SPEC.md §2:
//   plaintext header ("TCAW") -> AES-256-GCM -> zlib -> "CINT" member table.
//
// This module is Aurora-owned code written from the published format spec.
// It contains no code, strings or assets from the third-party tool.
//
// Container layout (all integers little-endian):
//   magic u32 | version u16 | flags u16 | slotId i16 | cawType i32 |
//   uniqueId u32 | nameLen u8 | displayName bytes | nonce[12] |
//   uncompressedLen u32 | compressedLen u32 | ciphertext | tag[16]
//
// NOTE on SPEC §2.1: the table there lists uniqueId at offset 12 and nameLen at
// offset 16, which cannot be reconciled with the field order in the same table
// (slotId ends at 10, cawType ends at 14). The self-consistent sequential
// packing is uniqueId at 14 and nameLen at 18; this module uses that, and the
// header/AAD invariant below is expressed in terms of the computed header end.
//
// The derived container key is a static format constant (see SPEC §2.2). It is
// never printed by this module or by the CLI.

const fs = require('node:fs');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const MAGIC = 0x57414354; // bytes 54 43 41 57 = "TCAW"
const INNER_MAGIC = 0x544e4943; // bytes 43 49 4E 54 = "CINT"
const VERSION = 1;
const FLAGS_V1 = 3;
const NONCE_LEN = 12;
const TAG_LEN = 16;
const MAX_UNCOMPRESSED = 268435456; // 256 MiB
const MAX_COMPRESSED = 0xffffffff;
const KEY_LEN = 32;
const MAX_MEMBERS = 0xffff; // memberCount is uint16

// Format constants required for interoperability (SPEC §2.2). Key word i is
// MixA[i] ^ MixB[i], serialised little-endian.
const MIX_A = [
  2814582352, 435468333, 1846389188, 995618834,
  3369225879, 1369486911, 3835460888, 797353419,
];
const MIX_B = [
  1561904036, 3085078639, 80027064, 2587781105,
  1924454414, 2400994726, 3493445207, 385516227,
];
const STATIC_KEY_HEX =
  'f4dddbfa422816ae7cb4c86ae39769a1999666ba99f3bcde4fc3a53408277c39';

const MEMBER_NAMES = {
  1: 'SlotJson',
  2: 'MetaJson',
  3: 'AttireJson',
  4: 'BodyBin',
  5: 'AttireBin',
  6: 'PreviewBin',
  7: 'RenderBin',
  8: 'ExtraBin',
};
const ATTIRE_MEMBER_ID = 3;

class TcawError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'TcawError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

function deriveKey() {
  const key = Buffer.alloc(KEY_LEN);
  for (let i = 0; i < 8; i++) {
    key.writeUInt32LE(((MIX_A[i] >>> 0) ^ (MIX_B[i] >>> 0)) >>> 0, i * 4);
  }
  return key;
}

const KEY = deriveKey();
if (KEY.toString('hex') !== STATIC_KEY_HEX) {
  // The derivation is a format self-check: if the constants ever disagree the
  // codec must fail loudly instead of producing unreadable packs.
  throw new TcawError(
    'KEY_DERIVATION_MISMATCH',
    'derived container key does not match the documented format constant',
  );
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();
}

function memberName(id) {
  return MEMBER_NAMES[id] || `Unknown(${id})`;
}

function toBuffer(value, what) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  if (typeof value === 'string') return Buffer.from(value, 'utf8');
  throw new TcawError('BAD_MEMBER_TYPE', `${what} must be bytes or a string`);
}

// Accept a Map<id, bytes> or a plain object {id: bytes}. Returns a Map.
function normalizeMembers(members) {
  if (members instanceof Map) return members;
  if (members && typeof members === 'object') {
    const out = new Map();
    for (const [k, v] of Object.entries(members)) out.set(Number(k), v);
    return out;
  }
  throw new TcawError('BAD_MEMBERS', 'members must be a Map or plain object');
}

// Inner payload: "CINT" magic, uint16 member count, then records sorted by
// member id ascending. Record = uint8 id, uint32 length, payload bytes.
function buildInner(members) {
  const map = normalizeMembers(members);
  if (map.size === 0) {
    throw new TcawError('EMPTY_PACK', 'a TCAW pack must contain at least one member');
  }
  if (map.size > MAX_MEMBERS) {
    throw new TcawError('TOO_MANY_MEMBERS', `member count ${map.size} exceeds ${MAX_MEMBERS}`);
  }
  const ids = [...map.keys()].sort((a, b) => a - b);
  let total = 6; // magic + count
  for (const id of ids) {
    if (!Number.isInteger(id) || id < 1 || id > 8) {
      throw new TcawError('BAD_MEMBER_ID', `member id ${id} is outside 1..8`);
    }
    total += 5 + toBuffer(map.get(id), `member ${id}`).length;
  }
  const out = Buffer.alloc(total);
  out.writeUInt32LE(INNER_MAGIC, 0);
  out.writeUInt16LE(ids.length, 4);
  let pos = 6;
  for (const id of ids) {
    const payload = toBuffer(map.get(id), `member ${id}`);
    out.writeUInt8(id, pos);
    out.writeUInt32LE(payload.length, pos + 1);
    payload.copy(out, pos + 5);
    pos += 5 + payload.length;
  }
  return out;
}

// Parse the inner payload. Returns Map<id, Buffer>. The buffer must be consumed
// exactly; a length that runs past the end or trailing bytes are both failures.
function parseInner(buf) {
  if (buf.length < 4) {
    throw new TcawError('BAD_INNER_MAGIC', 'inner payload is shorter than the CINT magic');
  }
  if (buf.readUInt32LE(0) !== INNER_MAGIC) {
    throw new TcawError('BAD_INNER_MAGIC', 'inner payload magic is not CINT');
  }
  if (buf.length < 6) {
    throw new TcawError('INNER_OVERRUN', 'inner payload is shorter than the member count');
  }
  const count = buf.readUInt16LE(4);
  const members = new Map();
  let pos = 6;
  for (let i = 0; i < count; i++) {
    if (pos + 5 > buf.length) {
      throw new TcawError('INNER_OVERRUN', `member record ${i} header runs past the inner payload`);
    }
    const id = buf.readUInt8(pos);
    if (id < 1 || id > 8) {
      throw new TcawError('BAD_MEMBER_ID', `member id ${id} is outside 1..8`);
    }
    const len = buf.readUInt32LE(pos + 1);
    if (len > buf.length - (pos + 5)) {
      throw new TcawError('INNER_OVERRUN', `member ${id} length ${len} runs past the inner payload`);
    }
    members.set(id, Buffer.from(buf.subarray(pos + 5, pos + 5 + len)));
    pos += 5 + len;
  }
  if (pos !== buf.length) {
    throw new TcawError('INNER_TRAILING', `inner payload has ${buf.length - pos} trailing byte(s)`);
  }
  return members;
}

function compressInner(inner) {
  // zlib wrapper (not raw deflate, not gzip), maximum compression.
  return zlib.deflateSync(inner, { level: 9 });
}

function decompressInner(compressed, expectedLen) {
  let out;
  try {
    out = zlib.inflateSync(compressed);
  } catch (err) {
    throw new TcawError('ZLIB_FAILURE', `zlib inflate failed: ${err.message}`);
  }
  if (out.length !== expectedLen) {
    throw new TcawError(
      'ZLIB_SIZE_MISMATCH',
      `zlib output is ${out.length} bytes, expected exactly ${expectedLen}`,
    );
  }
  return out;
}

function encryptPayload(header, plaintext, nonce) {
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, nonce);
  cipher.setAAD(header, { plaintextLength: plaintext.length });
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return { ciphertext, tag: cipher.getAuthTag() };
}

function decryptPayload(header, ciphertext, tag, nonce) {
  const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, nonce);
  decipher.setAAD(header, { plaintextLength: ciphertext.length });
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch (err) {
    throw new TcawError('GCM_FAILURE', `AES-256-GCM authentication failed: ${err.message}`);
  }
}

// Serialize the plaintext header. displayName is UTF-8 and truncated to 255
// bytes (a multi-byte character may be cut, matching the documented rule).
function buildHeader(spec) {
  const displayName = spec.displayName == null ? '' : String(spec.displayName);
  let nameBytes = Buffer.from(displayName, 'utf8');
  if (nameBytes.length > 255) nameBytes = nameBytes.subarray(0, 255);
  const nonce = spec.nonce || crypto.randomBytes(NONCE_LEN);
  if (nonce.length !== NONCE_LEN) {
    throw new TcawError('BAD_NONCE_LEN', `nonce must be ${NONCE_LEN} bytes`);
  }
  const header = Buffer.alloc(39 + nameBytes.length);
  header.writeUInt32LE(MAGIC, 0);
  header.writeUInt16LE(VERSION, 4);
  header.writeUInt16LE(FLAGS_V1, 6);
  header.writeInt16LE(spec.slotId | 0, 8);
  header.writeInt32LE(spec.cawType | 0, 10);
  header.writeUInt32LE(spec.uniqueId >>> 0, 14);
  header.writeUInt8(nameBytes.length, 18);
  nameBytes.copy(header, 19);
  nonce.copy(header, 19 + nameBytes.length);
  header.writeUInt32LE(spec.uncompressedLen >>> 0, 31 + nameBytes.length);
  header.writeUInt32LE(spec.compressedLen >>> 0, 35 + nameBytes.length);
  return { header, nonce, nameLen: nameBytes.length };
}

// Write a pack atomically: write "<path>.tmp" then rename over the destination.
// If `reuse` is supplied ({inner, ciphertext, tag}) the exact encrypted payload
// is preserved (used by the round-trip command); the inner bytes must match.
function writePack(spec) {
  const members = normalizeMembers(spec.members);
  const inner = buildInner(members);
  if (inner.length > MAX_UNCOMPRESSED) {
    throw new TcawError('PACK_TOO_LARGE', `inner payload is ${inner.length} bytes, limit ${MAX_UNCOMPRESSED}`);
  }

  let compressed;
  let tag;
  if (spec.reuse) {
    if (sha256(spec.reuse.inner) !== sha256(inner)) {
      throw new TcawError('REUSE_MISMATCH', 'members changed; the original encrypted payload cannot be reused');
    }
    compressed = spec.reuse.ciphertext;
    tag = spec.reuse.tag;
  } else {
    compressed = compressInner(inner);
    if (compressed.length > MAX_COMPRESSED) {
      throw new TcawError('COMPRESSED_TOO_LARGE', `compressed payload is ${compressed.length} bytes`);
    }
  }

  const { header, nonce, nameLen } = buildHeader({
    slotId: spec.header.slotId,
    cawType: spec.header.cawType,
    uniqueId: spec.header.uniqueId,
    displayName: spec.header.displayName,
    nonce: spec.nonce,
    uncompressedLen: inner.length,
    compressedLen: compressed.length,
  });

  let ciphertext;
  let finalTag;
  if (spec.reuse) {
    ciphertext = compressed;
    finalTag = tag;
  } else {
    const enc = encryptPayload(header, compressed, nonce);
    ciphertext = enc.ciphertext;
    finalTag = enc.tag;
  }

  const out = Buffer.concat([header, ciphertext, finalTag]);
  const tmp = spec.path + '.tmp';
  try {
    fs.writeFileSync(tmp, out);
    fs.renameSync(tmp, spec.path);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    throw new TcawError('WRITE_FAILED', `could not write ${spec.path}: ${err.message}`);
  }

  return {
    path: spec.path,
    nonce,
    nameLen,
    headerLength: header.length,
    uncompressedLen: inner.length,
    compressedLen: ciphertext.length,
    fileLength: out.length,
    memberCount: members.size,
    sha256: sha256(out),
  };
}

function parsePackBuffer(buf) {
  // Minimum header: 19 fixed bytes + 0 name + 12 nonce + 8 sizes = 39.
  if (buf.length < 39) {
    throw new TcawError('TRUNCATED_HEADER', `file is ${buf.length} bytes, header needs at least 39`);
  }
  if (buf.readUInt32LE(0) !== MAGIC) {
    throw new TcawError('BAD_MAGIC', 'outer magic is not TCAW');
  }
  if (buf.readUInt16LE(4) !== VERSION) {
    throw new TcawError('BAD_VERSION', `version ${buf.readUInt16LE(4)} is not ${VERSION}`);
  }
  if (buf.readUInt16LE(6) !== FLAGS_V1) {
    throw new TcawError('BAD_FLAGS', `flags ${buf.readUInt16LE(6)} is not ${FLAGS_V1}`);
  }
  const slotId = buf.readInt16LE(8);
  const cawType = buf.readInt32LE(10);
  const uniqueId = buf.readUInt32LE(14);
  const nameLen = buf.readUInt8(18);
  const nameStart = 19;
  const nonceStart = nameStart + nameLen;
  const sizesStart = nonceStart + NONCE_LEN;
  const headerEnd = sizesStart + 8;
  if (buf.length < headerEnd) {
    throw new TcawError('TRUNCATED_HEADER', `file is ${buf.length} bytes, header needs ${headerEnd}`);
  }
  const displayName = buf.toString('utf8', nameStart, nonceStart);
  const nonce = Buffer.from(buf.subarray(nonceStart, sizesStart));
  const uncompressedLen = buf.readUInt32LE(sizesStart);
  const compressedLen = buf.readUInt32LE(sizesStart + 4);
  if (uncompressedLen < 1 || uncompressedLen > MAX_UNCOMPRESSED) {
    throw new TcawError(
      'BAD_UNCOMPRESSED_LEN',
      `uncompressed length ${uncompressedLen} is outside 1..${MAX_UNCOMPRESSED}`,
    );
  }
  // Exact-length invariant: headerEnd + compressedLen + tag == fileLength.
  if (headerEnd + compressedLen + TAG_LEN !== buf.length) {
    throw new TcawError(
      'BAD_FILE_LENGTH',
      `header ${headerEnd} + ciphertext ${compressedLen} + tag ${TAG_LEN} != file ${buf.length}`,
    );
  }
  const ciphertext = Buffer.from(buf.subarray(headerEnd, headerEnd + compressedLen));
  const tag = Buffer.from(buf.subarray(headerEnd + compressedLen, headerEnd + compressedLen + TAG_LEN));
  const header = Buffer.from(buf.subarray(0, headerEnd));
  const plaintext = decryptPayload(header, ciphertext, tag, nonce);
  const inner = decompressInner(plaintext, uncompressedLen);
  const members = parseInner(inner);
  if (members.size === 0) {
    throw new TcawError('EMPTY_PACK', 'pack contains no members');
  }
  return {
    header: {
      magic: 'TCAW',
      version: VERSION,
      flags: FLAGS_V1,
      slotId,
      cawType,
      uniqueId,
      displayName,
      nameLen,
    },
    nonce,
    members,
    inner,
    ciphertext,
    tag,
    uncompressedLen,
    compressedLen,
    headerLength: headerEnd,
    fileLength: buf.length,
    sha256: sha256(buf),
  };
}

// Reference-compatible read: returns the pack object or null on any failure.
function readPack(filePath) {
  const detail = readPackDetailed(filePath);
  return detail.ok ? detail.pack : null;
}

// Diagnostic read: never throws, returns {ok, code, message, pack}.
function readPackDetailed(filePath) {
  let buf;
  try {
    buf = fs.readFileSync(filePath);
  } catch (err) {
    return { ok: false, code: 'READ_FAILED', message: `could not read ${filePath}: ${err.message}`, pack: null };
  }
  try {
    const pack = parsePackBuffer(buf);
    return { ok: true, code: null, message: null, pack };
  } catch (err) {
    if (err instanceof TcawError) {
      return { ok: false, code: err.code, message: err.message, pack: null };
    }
    return { ok: false, code: 'READ_FAILED', message: err.message, pack: null };
  }
}

function getMember(members, id) {
  return members instanceof Map ? members.get(id) || null : null;
}

module.exports = {
  TcawError,
  MAGIC,
  INNER_MAGIC,
  VERSION,
  FLAGS_V1,
  NONCE_LEN,
  TAG_LEN,
  MAX_UNCOMPRESSED,
  MEMBER_NAMES,
  ATTIRE_MEMBER_ID,
  MIX_A,
  MIX_B,
  STATIC_KEY_HEX,
  deriveKey,
  sha256,
  memberName,
  buildInner,
  parseInner,
  compressInner,
  decompressInner,
  buildHeader,
  writePack,
  readPack,
  readPackDetailed,
  getMember,
};
