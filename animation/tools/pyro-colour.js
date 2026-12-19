'use strict';

// Pyro colour engine.
//
// What this can and cannot prove:
//   * Colours that come from a colour texture can be recoloured losslessly in place:
//     every DDS byte stays the same size, the format and mip count stay the same,
//     and only the RGB endpoints of BC1/BC2/BC3 colour blocks change. The alpha
//     channel and helper maps are untouched.
//   * Colours that are baked into pkfx attribute defaults are NOT written here.
//     The attribute byte layout is not established, so this module refuses to
//     guess; `colourCandidates` only names textures the effect actually references.
//
// Texture references in a .pkfx are written with their authoring extension (.png).
// The game stores the same asset as .dds under Particle/Popcorn/Game/, which is the
// path this module returns.

const zlib = require('node:zlib');

const DDS_MAGIC = 0x20534444; // 'DDS '
const GAME_ROOT = 'Particle/Popcorn/Game/';
const TEXTURE_RX = /(?:Textures\/FX|Meshes)\/[^\x00-\x20"';?<>|*]+?\.(?:png|dds|tga)/gi;
const HELPER_RX = /(normal|nmap|_nrm|_n\.|metal|rough|mask|alpha|opacity|distort|white|black|gray|grey|emissivemask|opacitymask)/i;

function readDdsInfo(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 128) throw new Error('This file is too short to be a DDS texture.');
  if (buffer.readUInt32LE(0) !== DDS_MAGIC) throw new Error('This file is not a DDS texture.');
  const height = buffer.readUInt32LE(12);
  const width = buffer.readUInt32LE(16);
  const mipCount = Math.max(1, buffer.readUInt32LE(28) || 1);
  const fourCC = buffer.toString('latin1', 84, 88);
  if (!width || !height || width > 16384 || height > 16384) throw new Error('This DDS texture has an unsupported size.');
  let dataOffset = 128;
  let format = fourCC;
  if (fourCC === 'DX10') {
    if (buffer.length < 148) throw new Error('This DX10 DDS texture is truncated.');
    const dxgi = buffer.readUInt32LE(128);
    dataOffset = 148;
    const DXGI = { 70: 'BC1', 71: 'BC1', 72: 'BC2', 73: 'BC2', 74: 'BC3', 75: 'BC3', 76: 'BC4', 77: 'BC4', 78: 'BC5', 79: 'BC5', 80: 'BC1', 81: 'BC4', 82: 'BC4', 83: 'BC5', 84: 'BC5', 95: 'BC6H', 96: 'BC6H', 97: 'BC7', 98: 'BC7', 99: 'BC7' };
    format = DXGI[dxgi] || 'DX10';
  }
  const block = /^BC[123]$|^DXT[1-5]$|^ATI[12]$/.test(format) ? (/^(BC1|DXT1|ATI1)$/.test(format) ? 8 : 16) : 0;
  return { width, height, mipCount, format, block, dataOffset };
}

function rgb565(value) {
  const r = (value >> 11) & 0x1f;
  const g = (value >> 5) & 0x3f;
  const b = value & 0x1f;
  return [
    Math.round((r * 255) / 31),
    Math.round((g * 255) / 63),
    Math.round((b * 255) / 31)
  ];
}

function to565(r, g, b) {
  const rr = Math.max(0, Math.min(31, Math.round((r * 31) / 255)));
  const gg = Math.max(0, Math.min(63, Math.round((g * 63) / 255)));
  const bb = Math.max(0, Math.min(31, Math.round((b * 31) / 255)));
  return (rr << 11) | (gg << 5) | bb;
}

function rgbToHsv(r, g, b) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max === 0 ? 0 : d / max, max];
}

function hsvToRgb(h, s, v) {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

// Recolours the RGB endpoints of every colour block while keeping each pixel's
// brightness. This is what turns orange flame textures blue without flattening
// them into a single solid colour.
function recolourDds(buffer, options = {}) {
  const info = readDdsInfo(buffer);
  if (!/^(BC1|BC2|BC3|DXT1|DXT2|DXT3|DXT4|DXT5)$/.test(info.format)) {
    throw new Error(`This texture format (${info.format}) is not a BC1/BC2/BC3 colour texture, so Aurora will not recolour it.`);
  }
  const hue = Number.isFinite(options.hue) ? ((options.hue % 360) + 360) % 360 : 0;
  const saturation = Math.max(0, Math.min(1, Number.isFinite(options.saturation) ? options.saturation : 1));
  const strength = Math.max(0, Math.min(1, Number.isFinite(options.strength) ? options.strength : 1));
  const out = Buffer.from(buffer);
  let cursor = info.dataOffset;
  let blocks = 0;
  let width = info.width;
  let height = info.height;
  const isDxt1 = info.format === 'BC1' || info.format === 'DXT1';
  for (let mip = 0; mip < info.mipCount && cursor + info.block <= out.length; mip += 1) {
    const cols = Math.max(1, Math.ceil(width / 4));
    const rows = Math.max(1, Math.ceil(height / 4));
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        const at = cursor + (y * cols + x) * info.block;
        if (at + 4 > out.length) break;
        const c0 = out.readUInt16LE(at);
        const c1 = out.readUInt16LE(at + 2);
        const [r0, g0, b0] = rgb565(c0);
        const [r1, g1, b1] = rgb565(c1);
        const next = (r, g, b, original) => {
          const [, , v] = rgbToHsv(r, g, b);
          const [nr, ng, nb] = hsvToRgb(hue, saturation, v);
          return [
            Math.round(original[0] + (nr - original[0]) * strength),
            Math.round(original[1] + (ng - original[1]) * strength),
            Math.round(original[2] + (nb - original[2]) * strength)
          ];
        };
        let n0 = to565(...next(r0, g0, b0, [r0, g0, b0]));
        let n1 = to565(...next(r1, g1, b1, [r1, g1, b1]));
        if (isDxt1 && n0 <= n1) {
          // Keep the opaque four-colour mode the source block used.
          n0 = Math.min(0xffff, n1 + 1);
          if (n0 <= n1) n1 = Math.max(0, n0 - 1);
        }
        out.writeUInt16LE(n0, at);
        out.writeUInt16LE(n1, at + 2);
        blocks += 1;
      }
    }
    cursor += cols * rows * info.block;
    width = Math.max(1, width >> 1);
    height = Math.max(1, height >> 1);
  }
  return { buffer: out, info, blocks };
}

// Decodes the top mip of a BC1/BC3 texture to RGBA for a thumbnail. The preview is
// for choosing, not for judging final quality; the written texture is unchanged
// except for the endpoints.
function decodePreview(buffer, maxSize = 160) {
  const info = readDdsInfo(buffer);
  const bc1 = /^(BC1|DXT1)$/.test(info.format);
  const bc3 = /^(BC3|DXT5)$/.test(info.format);
  if (!bc1 && !bc3) throw new Error(`Preview is only available for BC1 and BC3 colour textures (this is ${info.format}).`);
  const cols = Math.ceil(info.width / 4);
  const rows = Math.ceil(info.height / 4);
  const blockBytes = bc1 ? 8 : 16;
  const pixels = new Uint8ClampedArray(info.width * info.height * 4);
  let cursor = info.dataOffset;
  for (let by = 0; by < rows; by += 1) {
    for (let bx = 0; bx < cols; bx += 1) {
      const at = cursor + (by * cols + bx) * blockBytes;
      if (at + blockBytes > buffer.length) break;
      const c0 = buffer.readUInt16LE(at), c1 = buffer.readUInt16LE(at + 2);
      const e0 = rgb565(c0), e1 = rgb565(c1);
      const palette = [e0, e1];
      if (c0 > c1) {
        palette.push([Math.round((2 * e0[0] + e1[0]) / 3), Math.round((2 * e0[1] + e1[1]) / 3), Math.round((2 * e0[2] + e1[2]) / 3)]);
        palette.push([Math.round((e0[0] + 2 * e1[0]) / 3), Math.round((e0[1] + 2 * e1[1]) / 3), Math.round((e0[2] + 2 * e1[2]) / 3)]);
      } else {
        palette.push([Math.round((e0[0] + e1[0]) / 2), Math.round((e0[1] + e1[1]) / 2), Math.round((e0[2] + e1[2]) / 2)]);
        palette.push([0, 0, 0]);
      }
      const indices = buffer.readUInt32LE(at + 4);
      const a0 = buffer.readUInt8(at + 8), a1 = buffer.readUInt8(at + 9);
      const alphaBits = buffer.readBigUInt64LE(at + 8);
      for (let py = 0; py < 4; py += 1) {
        for (let px = 0; px < 4; px += 1) {
          const x = bx * 4 + px, y = by * 4 + py;
          if (x >= info.width || y >= info.height) continue;
          const index = (indices >> (2 * (py * 4 + px))) & 3;
          const colour = palette[index];
          let alpha = 255;
          if (bc3) {
            const code = Number((alphaBits >> BigInt(3 * (py * 4 + px) + 16)) & 7n);
            if (a0 > a1) {
              const table = [a0, a1, Math.round((6 * a0 + a1) / 7), Math.round((5 * a0 + 2 * a1) / 7), Math.round((4 * a0 + 3 * a1) / 7), Math.round((3 * a0 + 4 * a1) / 7), Math.round((2 * a0 + 5 * a1) / 7), Math.round((a0 + 6 * a1) / 7)];
              alpha = table[code];
            } else {
              const table = [a0, a1, Math.round((4 * a0 + a1) / 5), Math.round((3 * a0 + 2 * a1) / 5), Math.round((2 * a0 + 3 * a1) / 5), Math.round((a0 + 4 * a1) / 5), 0, 255];
              alpha = table[code];
            }
          }
          const p = (y * info.width + x) * 4;
          pixels[p] = colour[0]; pixels[p + 1] = colour[1]; pixels[p + 2] = colour[2]; pixels[p + 3] = alpha;
        }
      }
    }
  }
  return downsample(pixels, info.width, info.height, maxSize);
}

function downsample(pixels, width, height, maxSize) {
  const scale = Math.min(1, maxSize / Math.max(width, height));
  const outW = Math.max(1, Math.round(width * scale));
  const outH = Math.max(1, Math.round(height * scale));
  const out = new Uint8ClampedArray(outW * outH * 4);
  const stepX = width / outW, stepY = height / outH;
  for (let y = 0; y < outH; y += 1) {
    for (let x = 0; x < outW; x += 1) {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      const x0 = Math.floor(x * stepX), x1 = Math.max(x0 + 1, Math.floor((x + 1) * stepX));
      const y0 = Math.floor(y * stepY), y1 = Math.max(y0 + 1, Math.floor((y + 1) * stepY));
      for (let sy = y0; sy < y1 && sy < height; sy += 1) {
        for (let sx = x0; sx < x1 && sx < width; sx += 1) {
          const p = (sy * width + sx) * 4;
          r += pixels[p]; g += pixels[p + 1]; b += pixels[p + 2]; a += pixels[p + 3]; n += 1;
        }
      }
      const p = (y * outW + x) * 4;
      out[p] = r / n; out[p + 1] = g / n; out[p + 2] = b / n; out[p + 3] = a / n;
    }
  }
  return { width: outW, height: outH, pixels: out };
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function pngFromRgba(pixels, width, height) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(pixels.buffer, pixels.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; header[9] = 6; header[10] = 0; header[11] = 0; header[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function previewDataUrl(buffer, maxSize = 160) {
  const preview = decodePreview(buffer, maxSize);
  const png = pngFromRgba(preview.pixels, preview.width, preview.height);
  return { width: preview.width, height: preview.height, png, dataUrl: 'data:image/png;base64,' + png.toString('base64') };
}

// Colour textures an effect actually names. Helper maps are listed separately so
// the screen can show them as untouched rather than offering a box that would
// wreck a normal map.
function colourCandidates(pkfxBuffer) {
  if (!Buffer.isBuffer(pkfxBuffer) || pkfxBuffer.length < 24) throw new Error('This effect file is too short to be a PopcornFX package.');
  const text = pkfxBuffer.toString('latin1');
  const seen = new Set();
  const colour = [];
  const helper = [];
  for (const match of text.matchAll(TEXTURE_RX)) {
    const reference = match[0];
    const dedupe = reference.toLowerCase().replace(/\.(png|tga|dds)$/, '.dds');
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const asset = reference.replace(/\.(png|tga|dds)$/i, '.dds');
    const name = asset.split('/').pop();
    const entry = {
      reference,
      assetPath: GAME_ROOT + asset,
      name,
      kind: HELPER_RX.test(name) ? 'helper' : 'colour'
    };
    (entry.kind === 'colour' ? colour : helper).push(entry);
  }
  return { colour, helper };
}

function fnv1a64(text) {
  let hash = 0xcbf29ce484222325n;
  for (const byte of Buffer.from(String(text).toLowerCase().replace(/\\/g, '/'), 'utf8')) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, '0');
}

function ddsFromHeaderless(payload, header) {
  if (!Buffer.isBuffer(payload) || !payload.length) throw new Error('The texture payload is empty.');
  if (payload.subarray(0, 4).toString('latin1') === 'DDS ') return payload;
  if (!Buffer.isBuffer(header) || header.length < 128 || header.subarray(0, 4).toString('latin1') !== 'DDS ') {
    throw new Error('Aurora has no DDS header for this texture, so it cannot read or recolour it yet.');
  }
  return Buffer.concat([header, payload]);
}

module.exports = {
  GAME_ROOT,
  readDdsInfo,
  recolourDds,
  decodePreview,
  previewDataUrl,
  pngFromRgba,
  colourCandidates,
  fnv1a64,
  ddsFromHeaderless
};
