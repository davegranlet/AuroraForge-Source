'use strict';

// Wrap a raw WWE 2K26 texture payload in a DDS container.
//
// WWE 2K26 stores texture payloads as bare block-compressed data: the archive catalog
// keeps the width, height, format and mip count, and the payload has no TEX!/DDS
// header of its own. Tools that expect a .dds therefore see "garbage". This adds the
// 128-byte header so the data opens in any image program.
//
// Geometry is either supplied explicitly or inferred from the payload length by trying
// the standard mip chain for each square size, which is exact for the sizes the game
// ships.

const fs = require('node:fs');
const path = require('node:path');

const FORMATS = {
  BC1: { fourCC: 'DXT1', blockBytes: 8 },
  BC2: { fourCC: 'DXT3', blockBytes: 16 },
  BC3: { fourCC: 'DXT5', blockBytes: 16 },
  BC4: { fourCC: 'ATI1', blockBytes: 8 },
  BC5: { fourCC: 'ATI2', blockBytes: 16 }
};

const DDS_FLAGS = {
  CAPS: 0x1,
  HEIGHT: 0x2,
  WIDTH: 0x4,
  PIXELFORMAT: 0x1000,
  MIPMAPCOUNT: 0x20000,
  LINEARSIZE: 0x80000
};

function mipChainBytes(width, height, format, mips) {
  const entry = FORMATS[String(format).toUpperCase()];
  if (!entry) throw new Error(`Unsupported texture format: ${format}`);
  let w = width;
  let h = height;
  let total = 0;
  for (let level = 0; level < mips; level += 1) {
    total += Math.ceil(w / 4) * Math.ceil(h / 4) * entry.blockBytes;
    w = Math.max(1, Math.floor(w / 2));
    h = Math.max(1, Math.floor(h / 2));
  }
  return total;
}

function fullMipCount(width, height) {
  return Math.floor(Math.log2(Math.max(width, height))) + 1;
}

// Infer {width,height,mips} from a payload length. Tries square sizes first, then the
// 2:1 / 1:2 shapes the game also uses.
function inferGeometry(byteLength, format) {
  const candidates = [];
  for (let size = 4096; size >= 4; size /= 2) candidates.push([size, size]);
  for (let size = 4096; size >= 4; size /= 2) {
    candidates.push([size, size / 2], [size / 2, size]);
  }
  for (const [width, height] of candidates) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 4 || height < 4) continue;
    for (let mips = fullMipCount(width, height); mips >= 1; mips -= 1) {
      if (mipChainBytes(width, height, format, mips) === byteLength) {
        return { width, height, mips, exact: true };
      }
    }
  }
  // Fall back to the largest single-level image that fits.
  for (const [width, height] of candidates) {
    if (mipChainBytes(width, height, format, 1) === byteLength) {
      return { width, height, mips: 1, exact: true };
    }
  }
  return null;
}

function buildDds(payload, options = {}) {
  const format = String(options.format || 'BC1').toUpperCase();
  const entry = FORMATS[format];
  if (!entry) throw new Error(`Unsupported texture format: ${options.format}`);

  let { width, height, mips } = options;
  if (!width || !height) {
    const inferred = inferGeometry(payload.length, format);
    if (!inferred) {
      throw new Error(`Could not infer texture geometry for ${payload.length} bytes as ${format}. Pass width and height.`);
    }
    width = inferred.width;
    height = inferred.height;
    mips = mips || inferred.mips;
  }
  mips = mips || fullMipCount(width, height);

  const expected = mipChainBytes(width, height, format, mips);
  if (payload.length !== expected) {
    throw new Error(`Payload is ${payload.length} bytes but ${width}x${height} ${format} with ${mips} mips needs ${expected}.`);
  }

  const header = Buffer.alloc(128);
  header.write('DDS ', 0, 'ascii');
  header.writeUInt32LE(124, 4);
  let flags = DDS_FLAGS.CAPS | DDS_FLAGS.HEIGHT | DDS_FLAGS.WIDTH | DDS_FLAGS.PIXELFORMAT | DDS_FLAGS.LINEARSIZE;
  if (mips > 1) flags |= DDS_FLAGS.MIPMAPCOUNT;
  header.writeUInt32LE(flags, 8);
  header.writeUInt32LE(height, 12);
  header.writeUInt32LE(width, 16);
  header.writeUInt32LE(Math.ceil(width / 4) * Math.ceil(height / 4) * entry.blockBytes, 20);
  header.writeUInt32LE(0, 24); // depth
  header.writeUInt32LE(mips, 28);
  // 32..72 reserved1 stays zero
  header.writeUInt32LE(32, 76);        // pixel format size
  header.writeUInt32LE(0x4, 80);       // DDPF_FOURCC
  header.write(entry.fourCC, 84, 'ascii');
  // 88..108: bits/masks stay zero for a fourCC format
  header.writeUInt32LE(0x1000, 108);   // DDSCAPS_TEXTURE
  if (mips > 1) header.writeUInt32LE(0x400008, 108); // TEXTURE | COMPLEX | MIPMAP

  return { buffer: Buffer.concat([header, payload]), width, height, mips, format, fourCC: entry.fourCC };
}

function convertFile(inputPath, outputPath, options = {}) {
  const payload = fs.readFileSync(inputPath);
  const built = buildDds(payload, options);
  const out = outputPath || inputPath.replace(/\.[^.]+$/, '') + '.dds';
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, built.buffer);
  return {
    input: path.resolve(inputPath),
    output: path.resolve(out),
    bytes: built.buffer.length,
    width: built.width,
    height: built.height,
    mips: built.mips,
    format: built.format,
    fourCC: built.fourCC
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const arg = (name) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
  const input = arg('--input');
  if (!input) {
    console.error('usage: node texture-raw-to-dds.js --input <raw-texture> [--out out.dds] [--format BC1|BC3|BC5] [--width N --height N --mips N]');
    process.exit(2);
  }
  try {
    const result = convertFile(input, arg('--out'), {
      format: arg('--format') || 'BC1',
      width: arg('--width') ? Number(arg('--width')) : undefined,
      height: arg('--height') ? Number(arg('--height')) : undefined,
      mips: arg('--mips') ? Number(arg('--mips')) : undefined
    });
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error('texture conversion failed: ' + String(error.message || error));
    process.exit(1);
  }
}

module.exports = { buildDds, convertFile, inferGeometry, mipChainBytes, fullMipCount, FORMATS };

// --- archive metadata -------------------------------------------------------
//
// The archive catalog carries the texture metadata in a v6 "texture database"
// (`T_DB`): a 16-byte header then 56-byte records keyed by the FNV-1a64 of the
// lowercased `.tex` virtual path. Reading it removes the need to guess geometry.

const RECORD_SIZE = 56;

function parseTextureDatabase(buffer) {
  if (!buffer || buffer.length < 16) return null;
  if (buffer.toString('ascii', 0, 4) !== 'T_DB') return null;
  const version = buffer.readUInt32LE(4);
  const count = buffer.readUInt32LE(8);
  const size = buffer.readUInt32LE(12);
  if (version !== 6 || size !== RECORD_SIZE) return null;
  if (16 + count * RECORD_SIZE > buffer.length) return null;
  const records = new Map();
  for (let index = 0; index < count; index += 1) {
    const start = 16 + index * RECORD_SIZE;
    const record = buffer.subarray(start, start + RECORD_SIZE);
    records.set(record.readBigUInt64LE(0).toString(16), record);
  }
  return { version, count, records };
}

function fnv1a64(value) {
  let hash = 0xcbf29ce484222325n;
  for (const char of String(value).toLowerCase()) {
    hash ^= BigInt(char.charCodeAt(0) & 0xff);
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}

const FORMAT_BY_HASH = new Map([
  [0x7fd9cd97, 'BC1'], [0x6c893e63, 'BC2'], [0x9ee2bd60, 'BC3'],
  [0x4a28d98b, 'BC4'], [0xb8435a88, 'BC5']
]);

function metadataFromRecord(record) {
  const width = record.readUInt16LE(10);
  const height = record.readUInt16LE(12);
  const mips = record[41] || 1;
  const format = FORMAT_BY_HASH.get(record.readUInt32LE(36)) || null;
  return { width, height, mips, format };
}

// Convert one extracted payload. `virtualPath` is the archive path (`.tex`), which is
// what the database is keyed on; `.dds` is accepted and normalised to `.tex`.
function finalizeTexturePayload(payload, options = {}) {
  const virtualPath = String(options.virtualPath || '').replace(/\.dds$/i, '.tex');
  const database = options.database || null;
  let meta = null;
  if (database && virtualPath) {
    const record = database.records.get(fnv1a64(virtualPath));
    if (record) meta = metadataFromRecord(record);
  }
  const format = (meta && meta.format) || options.format || null;

  if (format) {
    try {
      return { ...buildDds(payload, { format, width: meta && meta.width, height: meta && meta.height, mips: meta && meta.mips }), source: 'texture-database' };
    } catch (_error) {
      // Fall through to inference: a database record that disagrees with the payload
      // should not block the export.
    }
  }
  for (const candidate of ['BC1', 'BC3', 'BC5', 'BC2', 'BC4']) {
    try {
      return { ...buildDds(payload, { format: candidate }), source: 'inferred' };
    } catch (_error) { /* try the next format */ }
  }
  throw new Error(`Could not determine a DDS layout for ${payload.length} bytes (${virtualPath || 'unknown path'}).`);
}

module.exports = { buildDds, convertFile, inferGeometry, mipChainBytes, fullMipCount, FORMATS, parseTextureDatabase, metadataFromRecord, finalizeTexturePayload, fnv1a64 };
