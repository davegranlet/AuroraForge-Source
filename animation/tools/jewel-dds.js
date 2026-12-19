'use strict';
// Aurora Jewel Studio — DDS adapter for the texture-space jewel compositor.
//
// `jewel-compose.js` is pure RGBA in / RGBA out. Real belt plates are DDS
// (BC1/BC3/BC4/BC5/BC7 and uncompressed variants), so this module supplies the
// missing file edge:
//
//   DDS --texconv--> TGA --parseTga--> RGBA --composeJewels--> RGBA --TGA--> DDS
//
// There is deliberately no block decoder or encoder in this repository: the
// codec is Microsoft DirectXTex `texconv.exe`, the same binary the DDS
// Converter product ships. Everything around it (header inspection, TGA I/O,
// buffer/format validation, temp-file hygiene) is Node built-ins only.
//
// Texture authoring only: no mesh, no .mcd, no game-side registration.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');

const dds = require('./aurora-formats/dds-meta');
const { validatePlan, composeJewels } = require('./jewel-compose');

const SCHEMA = 'aurora-jewel-plate-result/v1';
const DEFAULT_TIMEOUT_MS = 120000;
const TEXCONV_RELATIVE = path.join('umbrella-app', 'app', 'tools', 'texconv', 'texconv.exe');
const TEXCONV_MISSING =
  'DDS adapter: Microsoft DirectXTex texconv was not found. Pass texconvPath, place it at ' +
  `${TEXCONV_RELATIVE}, or add texconv to PATH.`;

// Legacy (pre-DX10) DDS fourCC codes and the DXGI format they mean. `dds-meta`
// names DX10 formats only; belt plates are still written as DXT1/DXT5, so the
// adapter has to name those too. Names are what texconv accepts with `-f`.
const LEGACY_FOURCC = new Map([
  ['DXT1', 'BC1_UNORM'],
  ['DXT2', 'BC2_UNORM'],
  ['DXT3', 'BC2_UNORM'],
  ['DXT4', 'BC3_UNORM'],
  ['DXT5', 'BC3_UNORM'],
  ['ATI1', 'BC4_UNORM'],
  ['BC4U', 'BC4_UNORM'],
  ['BC4S', 'BC4_SNORM'],
  ['BC4 ', 'BC4_UNORM'],
  ['ATI2', 'BC5_UNORM'],
  ['BC5U', 'BC5_UNORM'],
  ['BC5S', 'BC5_SNORM'],
  ['BC5 ', 'BC5_UNORM'],
]);

// Uncompressed DDS has no fourCC; the channel masks are the format. Only the
// masks texconv itself emits/consumes are named, so a decoded plate can always
// be re-encoded with the name `readDds` reported.
const MASK_FORMATS = [
  [32, 0x00ff0000, 0x0000ff00, 0x000000ff, 0xff000000, 'B8G8R8A8_UNORM'],
  [32, 0x00ff0000, 0x0000ff00, 0x000000ff, 0x00000000, 'B8G8R8X8_UNORM'],
  [32, 0x000000ff, 0x0000ff00, 0x00ff0000, 0xff000000, 'R8G8B8A8_UNORM'],
  [32, 0x000000ff, 0x0000ff00, 0x00ff0000, 0x00000000, 'R8G8B8X8_UNORM'],
  [16, 0x0000f800, 0x000007e0, 0x0000001f, 0x00000000, 'B5G6R5_UNORM'],
  [16, 0x00007c00, 0x000003e0, 0x0000001f, 0x00008000, 'B5G5R5A1_UNORM'],
  [8, 0x00000000, 0x00000000, 0x00000000, 0x000000ff, 'A8_UNORM'],
  [8, 0x000000ff, 0x00000000, 0x00000000, 0x00000000, 'R8_UNORM'],
];

// Canonical belt plate map set. The normal map is spelled `belt_normal` on some
// belts and `belt_nrm` on others; both are read, and the output keeps the
// source basename so a belt_nrm material keeps sampling belt_nrm.
const PLATE_MAPS = Object.freeze([
  Object.freeze({ key: 'color', candidates: Object.freeze(['belt_color.dds']) }),
  Object.freeze({ key: 'metal', candidates: Object.freeze(['belt_metal.dds']) }),
  Object.freeze({ key: 'roughness', candidates: Object.freeze(['belt_roughness.dds']) }),
  Object.freeze({ key: 'normal', candidates: Object.freeze(['belt_normal.dds', 'belt_nrm.dds']) }),
]);

const FORMAT_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;

// The TGA bridge is 8-bit UNORM. Signed (SNORM) and HDR (BC6H) sources cannot be
// round-tripped through it without silently changing the data, so refuse them.
function assertSupportedFormat(format) {
  if (/_SNORM$/i.test(format)) {
    throw new Error(`DDS adapter: ${format} is a signed format; only 8-bit UNORM/BC formats are supported`);
  }
  if (/^BC6H/i.test(format)) {
    throw new Error(`DDS adapter: ${format} is HDR; only 8-bit UNORM/BC formats are supported`);
  }
  return format;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function isFile(candidate) {
  try {
    return fs.statSync(candidate).isFile();
  } catch {
    return false;
  }
}

function isDirectory(candidate) {
  try {
    return fs.statSync(candidate).isDirectory();
  } catch {
    return false;
  }
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function assertPathValue(value, name) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(`DDS adapter: ${name} must be a non-empty path string`);
  }
  return path.resolve(value);
}

function assertPositiveInteger(value, name) {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`DDS adapter: ${name} must be a positive integer (got ${value})`);
  }
  return value;
}

// Resolve symlinks/junctions when the path exists (C:\AFnt100b3 is a junction to
// THE BASE, so a lexical compare alone is not enough to prove "same folder").
function canonical(candidate) {
  try {
    return fs.realpathSync.native(candidate);
  } catch {
    return path.resolve(candidate);
  }
}

function comparablePath(candidate) {
  const value = canonical(candidate);
  return process.platform === 'win32' ? value.toLowerCase() : value;
}

function isSameOrInside(child, parent) {
  const c = comparablePath(child);
  const p = comparablePath(parent);
  if (c === p) return true;
  const withSeparator = p.endsWith(path.sep) ? p : p + path.sep;
  return c.startsWith(withSeparator);
}

function normalizeTimeout(options) {
  const value = options && options.timeoutMs !== undefined ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`DDS adapter: timeoutMs must be a positive integer (got ${value})`);
  }
  return value;
}

// `mipmaps`: 1..16 exact levels, 0 = full chain (texconv convention). Default 1.
function normalizeMipmaps(value, name = 'mipmaps') {
  if (value === undefined || value === null) return 1;
  if (!Number.isInteger(value) || value < 0 || value > 16) {
    throw new Error(`DDS adapter: ${name} must be an integer 0..16 (0 = full chain), got ${value}`);
  }
  return value;
}

// ---------------------------------------------------------------------------
// texconv discovery and execution
// ---------------------------------------------------------------------------

function bundledTexconv() {
  return path.join(__dirname, '..', '..', TEXCONV_RELATIVE);
}

function findTexconvOnPath() {
  const names = process.platform === 'win32' ? ['texconv.exe', 'texconv'] : ['texconv'];
  const entries = (process.env.PATH || '').split(path.delimiter);
  for (const entry of entries) {
    if (!entry) continue;
    for (const name of names) {
      const candidate = path.join(entry, name);
      if (isFile(candidate)) return candidate;
    }
  }
  return '';
}

/**
 * Locate Microsoft DirectXTex texconv.
 * Search order: explicit path, the bundled app copy, then PATH.
 * @param {string} [explicitPath]
 * @returns {string} absolute path, or '' when no converter is available
 */
function resolveTexconv(explicitPath) {
  if (explicitPath !== undefined && explicitPath !== null && explicitPath !== '') {
    if (typeof explicitPath !== 'string') {
      throw new TypeError('DDS adapter: texconvPath must be a string');
    }
    const explicit = path.resolve(explicitPath);
    if (isFile(explicit)) return explicit;
  }
  const bundled = bundledTexconv();
  if (isFile(bundled)) return bundled;
  return findTexconvOnPath();
}

function requireTexconv(explicitPath) {
  const exe = resolveTexconv(explicitPath);
  if (!exe) throw new Error(TEXCONV_MISSING);
  return exe;
}

function runTexconv(exe, args, timeoutMs) {
  const result = cp.spawnSync(exe, args, {
    encoding: 'utf8',
    windowsHide: true,
    timeout: timeoutMs,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) {
    if (result.error.code === 'ETIMEDOUT') {
      throw new Error(`DDS adapter: texconv timed out after ${timeoutMs} ms`);
    }
    throw new Error(`DDS adapter: texconv could not be started: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const detail = `${result.stderr || ''} ${result.stdout || ''}`.trim();
    throw new Error(`DDS adapter: texconv exited with code ${result.status}${detail ? `: ${detail}` : ''}`);
  }
  return result;
}

function tempDirectory() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-jewel-dds-'));
}

// ---------------------------------------------------------------------------
// TGA (Truevision Targa) — the only intermediate texconv is asked for
// ---------------------------------------------------------------------------

const TGA_HEADER_BYTES = 18;

/**
 * Parse an uncompressed or RLE TGA into RGBA.
 * Supports truecolour 24/32 bpp and grayscale 8/16 bpp (texconv writes BC4
 * maps as grayscale), top-left/bottom-left origin and left/right-to-left storage.
 * @param {Buffer} buffer
 * @returns {{width:number,height:number,rgba:Buffer,pixelDepth:number,topLeft:boolean}}
 */
function parseTga(buffer) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
  if (buffer.length < TGA_HEADER_BYTES) {
    throw new Error('TGA: header is truncated (need 18 bytes)');
  }
  const idLength = buffer[0];
  const colorMapType = buffer[1];
  const imageType = buffer[2];
  if (colorMapType !== 0) throw new Error('TGA: colour-mapped images are not supported');
  const trueColour = imageType === 2 || imageType === 10;
  const grayscale = imageType === 3 || imageType === 11;
  if (!trueColour && !grayscale) {
    throw new Error(`TGA: image type ${imageType} is not supported (2/10 truecolour, 3/11 grayscale)`);
  }
  const rle = imageType === 10 || imageType === 11;

  const width = buffer.readUInt16LE(12);
  const height = buffer.readUInt16LE(14);
  const pixelDepth = buffer[16];
  const descriptor = buffer[17];
  if (width < 1 || height < 1) throw new Error('TGA: width and height must be positive');
  const validDepth = trueColour ? pixelDepth === 24 || pixelDepth === 32 : pixelDepth === 8 || pixelDepth === 16;
  if (!validDepth) {
    throw new Error(
      `TGA: ${pixelDepth}-bit pixels are not supported (${trueColour ? '24 or 32 for truecolour' : '8 or 16 for grayscale'})`,
    );
  }

  const bytesPerPixel = pixelDepth / 8;
  const pixelCount = width * height;
  const pixelBytes = pixelCount * bytesPerPixel;
  const start = TGA_HEADER_BYTES + idLength;
  if (start > buffer.length) throw new Error('TGA: image ID extends past the end of the file');

  let pixels;
  if (!rle) {
    if (start + pixelBytes > buffer.length) {
      throw new Error(`TGA: pixel data is truncated (need ${pixelBytes} bytes, have ${buffer.length - start})`);
    }
    pixels = buffer.subarray(start, start + pixelBytes);
  } else {
    pixels = Buffer.alloc(pixelBytes);
    let read = start;
    let written = 0;
    while (written < pixelBytes) {
      if (read >= buffer.length) throw new Error('TGA: RLE stream is truncated');
      const packet = buffer[read];
      read += 1;
      const count = (packet & 0x7f) + 1;
      const span = count * bytesPerPixel;
      if (written + span > pixelBytes) throw new Error('TGA: RLE packet overruns the image');
      if (packet & 0x80) {
        if (read + bytesPerPixel > buffer.length) throw new Error('TGA: RLE run is truncated');
        for (let n = 0; n < count; n += 1) {
          buffer.copy(pixels, written, read, read + bytesPerPixel);
          written += bytesPerPixel;
        }
        read += bytesPerPixel;
      } else {
        if (read + span > buffer.length) throw new Error('TGA: RLE raw packet is truncated');
        buffer.copy(pixels, written, read, read + span);
        written += span;
        read += span;
      }
    }
  }

  const topLeft = (descriptor & 0x20) !== 0;
  const rightToLeft = (descriptor & 0x10) !== 0;
  const rgba = Buffer.alloc(pixelCount * 4);
  for (let row = 0; row < height; row += 1) {
    const sourceRow = topLeft ? row : height - 1 - row;
    for (let column = 0; column < width; column += 1) {
      const sourceColumn = rightToLeft ? width - 1 - column : column;
      const s = (sourceRow * width + sourceColumn) * bytesPerPixel;
      const d = (row * width + column) * 4;
      if (grayscale) {
        const gray = pixels[s];
        rgba[d] = gray;
        rgba[d + 1] = gray;
        rgba[d + 2] = gray;
        rgba[d + 3] = bytesPerPixel === 2 ? pixels[s + 1] : 255;
      } else {
        rgba[d] = pixels[s + 2];
        rgba[d + 1] = pixels[s + 1];
        rgba[d + 2] = pixels[s];
        rgba[d + 3] = bytesPerPixel === 4 ? pixels[s + 3] : 255;
      }
    }
  }

  return { width, height, rgba, pixelDepth, topLeft };
}

function encodeTga(width, height, rgba) {
  const expected = width * height * 4;
  const header = Buffer.alloc(TGA_HEADER_BYTES);
  header[2] = 2; // uncompressed truecolour
  header.writeUInt16LE(width, 12);
  header.writeUInt16LE(height, 14);
  header[16] = 32;
  header[17] = 0x28; // 8 alpha bits + top-left origin; texconv writes the same
  const pixels = Buffer.alloc(expected);
  for (let i = 0; i < expected; i += 4) {
    pixels[i] = rgba[i + 2];
    pixels[i + 1] = rgba[i + 1];
    pixels[i + 2] = rgba[i];
    pixels[i + 3] = rgba[i + 3];
  }
  return Buffer.concat([header, pixels]);
}

// ---------------------------------------------------------------------------
// DDS header -> format name
// ---------------------------------------------------------------------------

function maskFormatName(bits, red, green, blue, alpha) {
  for (const [depth, r, g, b, a, name] of MASK_FORMATS) {
    if (depth !== bits) continue;
    if (r === red && g === green && b === blue && a === alpha) return name;
  }
  return '';
}

function formatNameFromHeader(info, buffer) {
  if (info.fourCC === 'DX10') {
    const name = dds.DXGI_NAMES.get(info.dxgiFormat);
    if (!name) {
      throw new Error(
        `DDS adapter: unsupported DX10 pixel format ${info.dxgiFormat}; this adapter names BC1-BC7/BC6H only`,
      );
    }
    return name;
  }
  if (info.fourCC) {
    const legacy = LEGACY_FOURCC.get(info.fourCC);
    if (!legacy) {
      throw new Error(`DDS adapter: unsupported legacy DDS fourCC ${JSON.stringify(info.fourCC.trim())}`);
    }
    return legacy;
  }
  const named = maskFormatName(
    info.rgbBits,
    buffer.readUInt32LE(92),
    buffer.readUInt32LE(96),
    buffer.readUInt32LE(100),
    buffer.readUInt32LE(104),
  );
  if (!named) {
    throw new Error(`DDS adapter: unsupported uncompressed DDS pixel layout (${info.rgbBits}-bit masks)`);
  }
  return named;
}

// ---------------------------------------------------------------------------
// readDds / writeDds
// ---------------------------------------------------------------------------

/**
 * Decode a DDS file to RGBA using texconv (TGA intermediate).
 * @param {string} filePath
 * @param {{texconvPath?:string, timeoutMs?:number}} [options]
 * @returns {{width:number,height:number,format:string,mipmaps:number,rgba:Buffer,
 *   fourCC:string,dxgiFormat:number|null}}
 */
function readDds(filePath, options = {}) {
  if (options === null || options === undefined) options = {};
  const file = assertPathValue(filePath, 'filePath');
  if (!isFile(file)) throw new Error(`DDS adapter: DDS file not found: ${file}`);
  const timeoutMs = normalizeTimeout(options);
  const buffer = fs.readFileSync(file);
  const info = dds.inspect(buffer);
  const format = assertSupportedFormat(formatNameFromHeader(info, buffer));
  const exe = requireTexconv(options.texconvPath);

  const work = tempDirectory();
  try {
    const stem = path.basename(file, path.extname(file));
    // Force a TGA-representable target: texconv cannot write R8G8 (BC5) or R8
    // (BC4) directly to TGA. B8G8R8A8_UNORM keeps every channel (BC4 is
    // replicated to grey, BC5 keeps X/Y with Z = 0) and alpha. An _SRGB source
    // is decoded to the matching _SRGB target so the stored texel values are
    // not linearised: the compositor paints in stored (sRGB) byte space.
    const tgaFormat = /_SRGB$/i.test(format) ? 'B8G8R8A8_UNORM_SRGB' : 'B8G8R8A8_UNORM';
    runTexconv(exe, ['-nologo', '-y', '-ft', 'tga', '-f', tgaFormat, '-o', work, file], timeoutMs);
    const tgaPath = path.join(work, `${stem}.tga`);
    if (!isFile(tgaPath)) {
      throw new Error(`DDS adapter: texconv did not produce ${path.basename(tgaPath)} for ${path.basename(file)}`);
    }
    const tga = parseTga(fs.readFileSync(tgaPath));
    if (tga.width !== info.width || tga.height !== info.height) {
      throw new Error(
        `DDS adapter: texconv produced ${tga.width}x${tga.height} for a ${info.width}x${info.height} DDS (${path.basename(file)})`,
      );
    }
    return {
      width: info.width,
      height: info.height,
      format,
      mipmaps: info.mipCount,
      rgba: tga.rgba,
      fourCC: info.fourCC,
      dxgiFormat: info.dxgiFormat,
    };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

/**
 * Encode RGBA to a DDS file with a requested format using texconv.
 * @param {{width:number,height:number,rgba:Buffer,format:string}} map
 * @param {string} filePath destination `.dds`
 * @param {{texconvPath?:string, mipmaps?:number, timeoutMs?:number}} [options]
 * @returns {{path:string,bytes:number,sha256:string}}
 */
function writeDds(map, filePath, options = {}) {
  if (options === null || options === undefined) options = {};
  if (map === null || typeof map !== 'object' || Array.isArray(map)) {
    throw new TypeError('DDS adapter: writeDds expects { width, height, rgba, format }');
  }
  const width = assertPositiveInteger(map.width, 'width');
  const height = assertPositiveInteger(map.height, 'height');
  if (!Buffer.isBuffer(map.rgba)) throw new TypeError('DDS adapter: rgba must be a Buffer');
  const expected = width * height * 4;
  if (map.rgba.length !== expected) {
    throw new Error(`DDS adapter: rgba must be ${expected} bytes for ${width}x${height} (got ${map.rgba.length})`);
  }
  if (typeof map.format !== 'string' || !FORMAT_PATTERN.test(map.format)) {
    throw new Error(`DDS adapter: format must be a DirectXTex format name (got ${JSON.stringify(map.format)})`);
  }
  const format = assertSupportedFormat(map.format);
  let target = assertPathValue(filePath, 'filePath');
  if (path.extname(target).toLowerCase() !== '.dds') {
    throw new Error(`DDS adapter: destination must end in .dds (got ${path.basename(target)})`);
  }
  const mipmaps = normalizeMipmaps(options.mipmaps);
  const timeoutMs = normalizeTimeout(options);
  const exe = requireTexconv(options.texconvPath);

  fs.mkdirSync(path.dirname(target), { recursive: true });
  const work = tempDirectory();
  try {
    const stem = path.basename(target, path.extname(target));
    const tgaPath = path.join(work, `${stem}.tga`);
    fs.writeFileSync(tgaPath, encodeTga(width, height, map.rgba));
    // texconv treats a TGA as linear and gamma-encodes it when the target is an
    // _SRGB format. `-srgbi` declares the TGA as sRGB so the encode/decode pair
    // cancels out and the stored texels stay the values we were given. It must
    // not be passed for UNORM targets (that would linearise the image).
    const colorSpaceArgs = /_SRGB$/i.test(format) ? ['-srgbi'] : [];
    runTexconv(
      exe,
      ['-nologo', '-y', '-f', format, '-m', String(mipmaps), ...colorSpaceArgs, '-o', path.dirname(target), tgaPath],
      timeoutMs,
    );
    const produced = path.join(path.dirname(target), `${stem}.dds`);
    if (!isFile(produced)) {
      throw new Error(`DDS adapter: texconv did not produce ${stem}.dds`);
    }
    if (comparablePath(produced) !== comparablePath(target)) {
      fs.renameSync(produced, target);
      target = path.resolve(target);
    }
    const bytes = fs.readFileSync(target);
    // Verify the encoder honoured the request instead of trusting it: dimensions
    // must match, the header must name the requested format, and an explicit mip
    // count must appear in the header.
    const header = dds.inspect(bytes);
    if (header.width !== width || header.height !== height) {
      throw new Error(
        `DDS adapter: texconv wrote ${header.width}x${header.height} instead of ${width}x${height} (${path.basename(target)})`,
      );
    }
    const writtenFormat = formatNameFromHeader(header, bytes);
    if (writtenFormat !== format) {
      throw new Error(
        `DDS adapter: texconv wrote ${writtenFormat} instead of ${format} (${path.basename(target)})`,
      );
    }
    if (mipmaps > 0 && header.mipCount !== mipmaps) {
      throw new Error(
        `DDS adapter: texconv wrote ${header.mipCount} mip levels instead of ${mipmaps} (${path.basename(target)})`,
      );
    }
    return { path: target, bytes: bytes.length, sha256: sha256(bytes) };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// Plate composition: folder in, outFolder out (never the source folder)
// ---------------------------------------------------------------------------

function resolvePlateMap(folder, candidates) {
  for (const name of candidates) {
    const candidate = path.join(folder, name);
    if (isFile(candidate)) return candidate;
  }
  return '';
}

/**
 * Decode a belt plate's four maps, paint the jewel plan, encode the four maps
 * and write `jewel-plan.json` into `outFolder`.
 *
 * The source folder is read-only: writing into it (or any subfolder of it) is
 * refused before anything is created.
 *
 * @param {object} options
 * @param {string} options.folder folder holding belt_color/metal/roughness/normal(.dds)
 * @param {('main'|'side-left'|'side-right')} [options.plate] must match plan.plate when given
 * @param {object} options.plan aurora-jewel-plan/v1
 * @param {string} options.outFolder destination folder (outside `folder`)
 * @param {string} [options.texconvPath]
 * @param {number} [options.mipmaps] override for every output; default = source chain length
 * @param {number} [options.timeoutMs]
 * @returns {{schema:string,folder:string,outFolder:string,plate:string,canvas:{width:number,height:number},
 *   sockets:Array<object>,files:Array<object>,planPath:string}}
 */
function computeJeweledPlate(options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('DDS adapter: computeJeweledPlate expects an options object');
  }
  const sourceDir = assertPathValue(options.folder, 'folder');
  if (!isDirectory(sourceDir)) throw new Error(`DDS adapter: plate folder not found: ${sourceDir}`);
  if (options.outFolder === undefined) {
    throw new TypeError('DDS adapter: outFolder is required (the plate folder is never written to)');
  }
  const outDir = assertPathValue(options.outFolder, 'outFolder');
  if (isSameOrInside(outDir, sourceDir)) {
    throw new Error(
      `DDS adapter: outFolder "${outDir}" is the input folder or inside it; source plate textures are read-only`,
    );
  }
  if (isFile(outDir)) throw new Error(`DDS adapter: outFolder is a file: ${outDir}`);
  const timeoutMs = normalizeTimeout(options);
  const plan = validatePlan(options.plan);
  const plate = options.plate === undefined ? plan.plate : options.plate;
  if (typeof plate !== 'string' || plate.trim() === '') {
    throw new Error('DDS adapter: plate must be a non-empty string');
  }
  if (plate !== plan.plate) {
    throw new Error(
      `DDS adapter: plate "${plate}" does not match plan.plate "${plan.plate}" (refusing to paint the wrong plate)`,
    );
  }

  const sources = [];
  for (const descriptor of PLATE_MAPS) {
    const file = resolvePlateMap(sourceDir, descriptor.candidates);
    if (!file) {
      throw new Error(
        `DDS adapter: missing ${descriptor.key} map in ${sourceDir} (expected ${descriptor.candidates.join(' or ')})`,
      );
    }
    sources.push({ key: descriptor.key, file, name: path.basename(file), before: fs.readFileSync(file) });
  }

  const maps = {};
  for (const source of sources) {
    maps[source.key] = readDds(source.file, { texconvPath: options.texconvPath, timeoutMs });
  }
  const color = maps.color;
  for (const source of sources) {
    const map = maps[source.key];
    if (map.width !== color.width || map.height !== color.height) {
      throw new Error(
        `DDS adapter: ${source.name} is ${map.width}x${map.height} but ${sources[0].name} is ` +
          `${color.width}x${color.height}; plate maps must share dimensions`,
      );
    }
  }

  const composed = composeJewels({
    width: color.width,
    height: color.height,
    color: maps.color.rgba,
    metal: maps.metal.rgba,
    roughness: maps.roughness.rgba,
    normal: maps.normal.rgba,
    plan,
  });

  const outBuffers = {
    color: composed.color,
    metal: composed.metal,
    roughness: composed.roughness,
    normal: composed.normal,
  };

  fs.mkdirSync(outDir, { recursive: true });
  const explicitMipmaps = options.mipmaps === undefined ? null : normalizeMipmaps(options.mipmaps);
  const files = [];
  for (const source of sources) {
    const map = maps[source.key];
    const outputPath = path.join(outDir, source.name);
    const written = writeDds(
      { width: color.width, height: color.height, rgba: outBuffers[source.key], format: map.format },
      outputPath,
      {
        texconvPath: options.texconvPath,
        mipmaps: explicitMipmaps === null ? map.mipmaps : explicitMipmaps,
        timeoutMs,
      },
    );
    files.push({
      key: source.key,
      source: source.name,
      output: source.name,
      path: written.path,
      format: map.format,
      width: color.width,
      height: color.height,
      mipmaps: explicitMipmaps === null ? map.mipmaps : explicitMipmaps,
      bytes: written.bytes,
      beforeSha256: sha256(source.before),
      afterSha256: written.sha256,
    });
  }

  const planPath = path.join(outDir, 'jewel-plan.json');
  const record = {
    schema: SCHEMA,
    plate,
    canvas: { width: color.width, height: color.height },
    plan: {
      version: plan.version,
      plate: plan.plate,
      canvas: { width: plan.canvas.width, height: plan.canvas.height },
      sockets: plan.sockets.map((socket) => ({
        id: socket.id,
        u: socket.u,
        v: socket.v,
        radius: socket.radius,
        shape: socket.shape,
        gem: socket.gem,
        finish: { ...socket.finish },
      })),
    },
    sockets: composed.sockets,
    maps: files.map((file) => ({
      key: file.key,
      source: file.source,
      output: file.output,
      format: file.format,
      width: file.width,
      height: file.height,
      mipmaps: file.mipmaps,
      bytes: file.bytes,
      beforeSha256: file.beforeSha256,
      afterSha256: file.afterSha256,
    })),
  };
  fs.writeFileSync(planPath, `${JSON.stringify(record, null, 2)}\n`, 'utf8');

  return {
    schema: SCHEMA,
    folder: sourceDir,
    outFolder: outDir,
    plate,
    canvas: { width: color.width, height: color.height },
    sockets: composed.sockets,
    files,
    planPath,
  };
}

module.exports = {
  SCHEMA,
  PLATE_MAPS,
  resolveTexconv,
  readDds,
  writeDds,
  parseTga,
  computeJeweledPlate,
};

// Library page entry point: read-only map inspection, or folder-in/outFolder-out
// composition. The source plate folder is never written to.
if (require.main === module) {
  const [command, ...rest] = process.argv.slice(2);
  const usage = [
    'Usage:',
    '  node jewel-dds.js inspect <file.dds>',
    '  node jewel-dds.js compose <plate-folder> <plan.json> <out-folder> [--texconv <texconv.exe>] [--mipmaps <count>]',
  ].join('\n');
  const option = (name) => {
    const at = rest.indexOf(name);
    return at < 0 ? undefined : rest[at + 1];
  };
  // The module's default lookup assumes the canonical repository layout. The
  // library copy lives under app/tools/sl (dev) or resources/sl (packaged), so
  // probe the app's bundled texconv before reporting it missing.
  const appTexconv = [
    path.join(__dirname, '..', '..', '..', 'texconv', 'texconv.exe'),
    process.resourcesPath
      ? path.join(process.resourcesPath, 'app.asar.unpacked', 'app', 'tools', 'texconv', 'texconv.exe')
      : '',
  ].find((candidate) => candidate && isFile(candidate));
  try {
    if (command === 'inspect' && rest[0]) {
      const file = path.resolve(rest[0]);
      const map = readDds(file, { texconvPath: option('--texconv') || appTexconv });
      console.log(JSON.stringify({
        file,
        width: map.width,
        height: map.height,
        format: map.format,
        mipmaps: map.mipmaps,
        fourCC: map.fourCC,
        dxgiFormat: map.dxgiFormat,
        bytes: fs.statSync(file).size,
      }, null, 2));
    } else if (command === 'compose' && rest[0] && rest[1] && rest[2]) {
      const plan = JSON.parse(fs.readFileSync(rest[1], 'utf8'));
      const mipmaps = option('--mipmaps');
      const result = computeJeweledPlate({
        folder: rest[0],
        plan,
        outFolder: rest[2],
        texconvPath: option('--texconv') || appTexconv,
        ...(mipmaps === undefined ? {} : { mipmaps: Number(mipmaps) }),
      });
      console.log(JSON.stringify({
        ...result,
        files: result.files.map((file) => ({
          key: file.key,
          output: file.output,
          path: file.path,
          format: file.format,
          bytes: file.bytes,
          afterSha256: file.afterSha256,
        })),
      }, null, 2));
    } else {
      console.error(usage);
      process.exit(2);
    }
  } catch (error) {
    console.error('jewel-dds: ' + error.message);
    process.exit(1);
  }
}
