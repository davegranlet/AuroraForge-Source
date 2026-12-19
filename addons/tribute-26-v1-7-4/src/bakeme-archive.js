'use strict';

// Aurora Forge — minimal ZIP reader/writer for BakeMe numbered backups.
//
// The reference host stores its BakeMe backups as numbered `.dat` archives
// (SPEC §3.2 / §4.1: `zip_folder` / `unzip_folder`). The archive flavour is
// not established by the input, so this module implements the small, standard
// subset the pipeline needs: store (0) and deflate (8) entries, CRC-32
// verification, forward-slash names, no zip64, no encryption, no spanning.
//
// It deliberately refuses anything that could escape an extraction root:
// absolute names, drive letters, `..` segments, backslashes and duplicate
// entries are all hard errors.

const zlib = require('node:zlib');

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;
const UTF8_FLAG = 0x0800;
const MAX_NAME = 4096;

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

class ArchiveError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// Normalize and validate an archive member name. Returns the canonical
// forward-slash name. Throws ArchiveError on anything unsafe.
function normalizeName(name) {
  if (typeof name !== 'string' || name.length === 0) {
    throw new ArchiveError('BAD_NAME', 'archive member name is empty');
  }
  if (name.length > MAX_NAME) {
    throw new ArchiveError('BAD_NAME', `archive member name is too long (${name.length})`);
  }
  if (name.includes('\0')) {
    throw new ArchiveError('BAD_NAME', 'archive member name contains a NUL byte');
  }
  if (/^[A-Za-z]:/.test(name) || /^\/[^\/]/.test(name) || name.startsWith('\\\\')) {
    throw new ArchiveError('BAD_NAME', `archive member name is absolute: ${name}`);
  }
  const normalized = name.replaceAll('\\', '/');
  const segments = normalized.split('/');
  if (segments.some((segment) => segment === '..' || segment === '' || segment === '.')) {
    throw new ArchiveError('BAD_NAME', `archive member name has an unsafe segment: ${name}`);
  }
  return segments.join('/');
}

function dosDateTime(date) {
  const d = date instanceof Date ? date : new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const day = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time: time & 0xffff, date: day & 0xffff };
}

// entries: [{ name, data: Buffer|string, mtime?: Date }]
// Returns a Buffer containing a complete ZIP archive.
function writeArchive(entries) {
  if (!Array.isArray(entries)) throw new ArchiveError('BAD_INPUT', 'entries must be an array');
  const seen = new Set();
  const prepared = entries.map((entry, index) => {
    if (!entry || typeof entry !== 'object') {
      throw new ArchiveError('BAD_INPUT', `entry ${index} is not an object`);
    }
    const name = normalizeName(entry.name);
    if (seen.has(name)) throw new ArchiveError('DUPLICATE_NAME', `duplicate archive member: ${name}`);
    seen.add(name);
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), 'utf8');
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    return {
      name,
      data,
      method: useDeflate ? 8 : 0,
      payload: useDeflate ? deflated : data,
      crc: crc32(data),
      mtime: entry.mtime,
    };
  });

  const { time, date } = dosDateTime(new Date());
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const entry of prepared) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_SIG, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(UTF8_FLAG, 6);
    local.writeUInt16LE(entry.method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(entry.crc, 14);
    local.writeUInt32LE(entry.payload.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, entry.payload);

    const head = Buffer.alloc(46);
    head.writeUInt32LE(CENTRAL_SIG, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(20, 6);
    head.writeUInt16LE(UTF8_FLAG, 8);
    head.writeUInt16LE(entry.method, 10);
    head.writeUInt16LE(time, 12);
    head.writeUInt16LE(date, 14);
    head.writeUInt32LE(entry.crc, 16);
    head.writeUInt32LE(entry.payload.length, 20);
    head.writeUInt32LE(entry.data.length, 24);
    head.writeUInt16LE(nameBuf.length, 28);
    head.writeUInt16LE(0, 30);
    head.writeUInt16LE(0, 32);
    head.writeUInt16LE(0, 34);
    head.writeUInt16LE(0, 36);
    head.writeUInt32LE(0, 38);
    head.writeUInt32LE(offset, 42);
    central.push(head, nameBuf);

    offset += local.length + nameBuf.length + entry.payload.length;
  }

  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIG, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(prepared.length, 8);
  eocd.writeUInt16LE(prepared.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...chunks, centralBuf, eocd]);
}

function findEocd(buf) {
  if (buf.length < 22) throw new ArchiveError('TRUNCATED', 'archive is shorter than an end-of-central-directory record');
  const min = Math.max(0, buf.length - 22 - 65535);
  for (let pos = buf.length - 22; pos >= min; pos -= 1) {
    if (buf.readUInt32LE(pos) !== EOCD_SIG) continue;
    const commentLen = buf.readUInt16LE(pos + 20);
    if (pos + 22 + commentLen !== buf.length) continue;
    const total = buf.readUInt16LE(pos + 10);
    const cdSize = buf.readUInt32LE(pos + 12);
    const cdOffset = buf.readUInt32LE(pos + 16);
    if (cdOffset + cdSize > pos) {
      throw new ArchiveError('BAD_CD', `central directory overruns the archive (offset ${cdOffset}, size ${cdSize})`);
    }
    return { total, cdSize, cdOffset };
  }
  throw new ArchiveError('NO_EOCD', 'end-of-central-directory record not found');
}

// Returns [{ name, data, method, crc32 }]. Throws ArchiveError on any
// inconsistency, including a CRC mismatch or an unsafe member name.
function readArchive(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  const eocd = findEocd(buf);
  const entries = [];
  const seen = new Set();
  let pos = eocd.cdOffset;
  for (let i = 0; i < eocd.total; i += 1) {
    if (pos + 46 > buf.length) throw new ArchiveError('BAD_CD', `central directory entry ${i} is out of bounds`);
    if (buf.readUInt32LE(pos) !== CENTRAL_SIG) {
      throw new ArchiveError('BAD_CD', `central directory entry ${i} has a bad signature`);
    }
    const flags = buf.readUInt16LE(pos + 8);
    const method = buf.readUInt16LE(pos + 10);
    const crc = buf.readUInt32LE(pos + 16);
    const compSize = buf.readUInt32LE(pos + 20);
    const uncompSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    if (method !== 0 && method !== 8) {
      throw new ArchiveError('UNSUPPORTED', `entry ${i} uses unsupported compression method ${method}`);
    }
    if (compSize === 0xffffffff || uncompSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new ArchiveError('UNSUPPORTED', `entry ${i} uses zip64 markers, which this reader does not support`);
    }
    if (pos + 46 + nameLen + extraLen + commentLen > buf.length) {
      throw new ArchiveError('BAD_CD', `entry ${i} name/extra/comment overruns the archive`);
    }
    const rawName = buf.subarray(pos + 46, pos + 46 + nameLen);
    const name = normalizeName(flags & UTF8_FLAG ? rawName.toString('utf8') : rawName.toString('latin1'));
    if (seen.has(name)) throw new ArchiveError('DUPLICATE_NAME', `duplicate archive member: ${name}`);
    seen.add(name);

    if (localOffset + 30 > buf.length) {
      throw new ArchiveError('BAD_LOCAL', `entry ${i} local header is out of bounds`);
    }
    if (buf.readUInt32LE(localOffset) !== LOCAL_SIG) {
      throw new ArchiveError('BAD_LOCAL', `entry ${i} local header has a bad signature`);
    }
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + compSize > buf.length) {
      throw new ArchiveError('BAD_LOCAL', `entry ${i} payload overruns the archive`);
    }
    const payload = buf.subarray(dataStart, dataStart + compSize);
    let data;
    if (method === 8) {
      try {
        data = zlib.inflateRawSync(payload);
      } catch (error) {
        throw new ArchiveError('BAD_DATA', `entry ${i} (${name}) does not inflate: ${error.message}`);
      }
    } else {
      data = Buffer.from(payload);
    }
    if (data.length !== uncompSize) {
      throw new ArchiveError('BAD_DATA', `entry ${i} (${name}) is ${data.length} bytes, header says ${uncompSize}`);
    }
    if (crc32(data) !== crc) {
      throw new ArchiveError('CRC_MISMATCH', `entry ${i} (${name}) CRC-32 mismatch`);
    }
    entries.push({ name, data, method, crc32: crc });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

module.exports = {
  ArchiveError,
  crc32,
  normalizeName,
  writeArchive,
  readArchive,
};
