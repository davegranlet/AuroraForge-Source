'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const {
  SCHEMA,
  PLATE_MAPS,
  resolveTexconv,
  readDds,
  writeDds,
  parseTga,
  computeJeweledPlate,
} = require('./jewel-dds');
const { PLAN_VERSION } = require('./jewel-compose');

const texconvPath = resolveTexconv();
const skipReason = texconvPath
  ? false
  : 'Microsoft DirectXTex texconv is not available (checked texconvPath, umbrella-app/app/tools/texconv, PATH)';
const withTexconv = (name, fn) => test(name, { skip: skipReason }, fn);

const W = 64;
const H = 48;

function tempDir(t, prefix = 'aurora-jewel-dds-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function gradient(width = W, height = H, alpha = 200) {
  const buffer = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      buffer[i] = (x * 4) & 255;
      buffer[i + 1] = (y * 5) & 255;
      buffer[i + 2] = (x * 7 + y * 3) & 255;
      buffer[i + 3] = alpha;
    }
  }
  return buffer;
}

function flat(width, height, value, alpha = 255) {
  const [r, g, b] = Array.isArray(value) ? value : [value, value, value];
  const buffer = Buffer.alloc(width * height * 4);
  for (let i = 0; i < buffer.length; i += 4) {
    buffer[i] = r;
    buffer[i + 1] = g;
    buffer[i + 2] = b;
    buffer[i + 3] = alpha;
  }
  return buffer;
}

function stone(overrides = {}) {
  return {
    id: overrides.id === undefined ? 'centre-ruby' : overrides.id,
    u: overrides.u === undefined ? 0.5 : overrides.u,
    v: overrides.v === undefined ? 0.5 : overrides.v,
    radius: overrides.radius === undefined ? 0.2 : overrides.radius,
    shape: overrides.shape === undefined ? 'oval' : overrides.shape,
    gem: overrides.gem === undefined ? 'ruby' : overrides.gem,
    finish: {
      gloss: 0.9,
      glitter: 0.1,
      iridescent: false,
      tint: null,
      ...(overrides.finish || {}),
    },
  };
}

function planOf(sockets = [stone()], width = W, height = H) {
  return { version: PLAN_VERSION, plate: 'main', canvas: { width, height }, sockets };
}

function indexOf(x, y, width) {
  return (y * width + x) * 4;
}

function meanAbsoluteDifference(a, b) {
  let total = 0;
  for (let i = 0; i < a.length; i += 1) total += Math.abs(a[i] - b[i]);
  return total / a.length;
}

function maxAbsoluteDifference(a, b) {
  let max = 0;
  for (let i = 0; i < a.length; i += 1) {
    const delta = Math.abs(a[i] - b[i]);
    if (delta > max) max = delta;
  }
  return max;
}

// Minimal TGA builder for parser edge cases (header + raw pixels, no footer).
function buildTga({ width, height, bitsPerPixel = 32, imageType = 2, colorMapType = 0, descriptor = 0x28, id = Buffer.alloc(0), pixels }) {
  const header = Buffer.alloc(18);
  header[0] = id.length;
  header[1] = colorMapType;
  header[2] = imageType;
  header.writeUInt16LE(width, 12);
  header.writeUInt16LE(height, 14);
  header[16] = bitsPerPixel;
  header[17] = descriptor;
  return Buffer.concat([header, id, pixels]);
}

function bgra(...bytes) {
  return Buffer.from(bytes);
}

// ---------------------------------------------------------------------------
// Discovery
// ---------------------------------------------------------------------------

test('resolveTexconv returns a string and prefers an explicit existing path', (t) => {
  const found = resolveTexconv();
  assert.equal(typeof found, 'string');
  assert.ok(found === '' || path.isAbsolute(found), 'resolved path is absolute or empty');

  const dir = tempDir(t);
  const explicit = path.join(dir, 'texconv.exe');
  fs.writeFileSync(explicit, '');
  assert.equal(resolveTexconv(explicit), path.resolve(explicit), 'an existing explicit path wins');

  if (found) assert.equal(resolveTexconv(path.join(dir, 'missing.exe')), found, 'a missing explicit path falls back');
});

// ---------------------------------------------------------------------------
// TGA parser (no texconv needed)
// ---------------------------------------------------------------------------

test('parseTga decodes 32-bit top-left BGRA into RGBA', () => {
  const pixels = bgra(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16);
  const parsed = parseTga(buildTga({ width: 2, height: 2, descriptor: 0x28, pixels }));

  assert.equal(parsed.width, 2);
  assert.equal(parsed.height, 2);
  assert.equal(parsed.topLeft, true);
  assert.deepEqual([...parsed.rgba], [3, 2, 1, 4, 7, 6, 5, 8, 11, 10, 9, 12, 15, 14, 13, 16]);
});

test('parseTga flips rows for a bottom-left origin and columns for right-to-left storage', () => {
  // Bytes are BGRA, file order for a bottom-left, right-to-left 2x2 image is
  // visual (1,1), (0,1), (1,0), (0,0).
  const filePixels = Buffer.from([
    255, 0, 0, 255, // visual (1,1) = blue  (BGRA)
    0, 255, 0, 255, // visual (0,1) = green
    0, 0, 255, 255, // visual (1,0) = red
    255, 255, 255, 255, // visual (0,0) = white
  ]);
  const parsed = parseTga(buildTga({ width: 2, height: 2, descriptor: 0x18, pixels: filePixels }));

  assert.deepEqual([...parsed.rgba], [
    255, 255, 255, 255, 255, 0, 0, 255, // top row: white, red
    0, 255, 0, 255, 0, 0, 255, 255, // bottom row: green, blue
  ]);
});

test('parseTga expands 24-bit pixels to opaque RGBA and skips the image ID', () => {
  const pixels = bgra(1, 2, 3, 4, 5, 6);
  const parsed = parseTga(buildTga({ width: 2, height: 1, bitsPerPixel: 24, id: Buffer.from('hello'), pixels }));

  assert.equal(parsed.pixelDepth, 24);
  assert.deepEqual([...parsed.rgba], [3, 2, 1, 255, 6, 5, 4, 255]);
});

test('parseTga decodes RLE packets (type 10)', () => {
  // 4 pixels: run of 2 red, then raw green + blue.
  const packets = Buffer.concat([
    Buffer.from([0x81]), bgra(0, 0, 200, 255), // RLE run, count 2
    Buffer.from([0x01]), bgra(0, 180, 0, 255), bgra(200, 0, 0, 255), // raw, count 2
  ]);
  const parsed = parseTga(buildTga({ width: 2, height: 2, imageType: 10, pixels: packets }));

  assert.deepEqual([...parsed.rgba], [
    200, 0, 0, 255, 200, 0, 0, 255,
    0, 180, 0, 255, 0, 0, 200, 255,
  ]);
});

test('parseTga expands grayscale pixels (8-bit and 8+8 gray+alpha)', () => {
  const gray = parseTga(
    buildTga({ width: 2, height: 1, imageType: 3, bitsPerPixel: 8, descriptor: 0x20, pixels: Buffer.from([0, 200]) }),
  );
  assert.deepEqual([...gray.rgba], [0, 0, 0, 255, 200, 200, 200, 255]);

  const grayAlpha = parseTga(
    buildTga({ width: 2, height: 1, imageType: 3, bitsPerPixel: 16, descriptor: 0x28, pixels: Buffer.from([10, 128, 20, 64]) }),
  );
  assert.deepEqual([...grayAlpha.rgba], [10, 10, 10, 128, 20, 20, 20, 64]);
});

test('parseTga decodes RLE grayscale (type 11)', () => {
  const parsed = parseTga(
    buildTga({
      width: 3,
      height: 1,
      imageType: 11,
      bitsPerPixel: 8,
      descriptor: 0x20,
      pixels: Buffer.from([0x81, 50, 0x00, 90]),
    }),
  );
  assert.deepEqual([...parsed.rgba], [50, 50, 50, 255, 50, 50, 50, 255, 90, 90, 90, 255]);
});

test('parseTga rejects malformed headers, truncation and RLE overrun', () => {
  const good = buildTga({ width: 1, height: 1, pixels: bgra(1, 2, 3, 255) });
  const withHeader = (overrides, tail) => Buffer.concat([buildTga(overrides).subarray(0, 18), tail || Buffer.alloc(0)]);

  assert.throws(() => parseTga(Buffer.alloc(4)), /header is truncated/);
  assert.throws(
    () => parseTga(withHeader({ width: 1, height: 1, colorMapType: 1, imageType: 1, pixels: Buffer.alloc(0) }, bgra(1, 2, 3, 255))),
    /colour-mapped/,
  );
  assert.throws(() => parseTga(withHeader({ width: 1, height: 1, imageType: 0, pixels: Buffer.alloc(0) })), /image type 0 is not supported/);
  assert.throws(() => parseTga(withHeader({ width: 1, height: 1, bitsPerPixel: 8, pixels: Buffer.alloc(0) }, Buffer.from([7]))), /8-bit/);
  assert.throws(
    () => parseTga(withHeader({ width: 1, height: 1, imageType: 3, bitsPerPixel: 24, pixels: Buffer.alloc(0) }, Buffer.alloc(3))),
    /24-bit/,
  );
  assert.throws(() => parseTga(withHeader({ width: 0, height: 1, pixels: Buffer.alloc(0) })), /width and height must be positive/);
  assert.throws(() => parseTga(good.subarray(0, good.length - 1)), /truncated/);
  const idOverrun = Buffer.concat([
    buildTga({ width: 2, height: 1, id: Buffer.alloc(200), pixels: Buffer.alloc(0) }).subarray(0, 18),
    bgra(1, 2, 3, 255),
  ]);
  assert.throws(() => parseTga(idOverrun), /image ID extends/);

  const overrun = buildTga({ width: 2, height: 2, imageType: 10, pixels: Buffer.from([0x84, 1, 2, 3, 255]) });
  assert.throws(() => parseTga(overrun), /RLE packet overruns/);

  const truncatedRun = buildTga({ width: 4, height: 1, imageType: 10, pixels: Buffer.from([0x83, 1]) });
  assert.throws(() => parseTga(truncatedRun), /RLE run is truncated/);

  const truncatedRaw = buildTga({ width: 4, height: 1, imageType: 10, pixels: Buffer.from([0x03, 1, 2, 3, 255]) });
  assert.throws(() => parseTga(truncatedRaw), /RLE raw packet is truncated/);
});

// ---------------------------------------------------------------------------
// Input validation (runs even when texconv is missing)
// ---------------------------------------------------------------------------

test('writeDds refuses mismatched buffer lengths before invoking texconv', (t) => {
  const dir = tempDir(t);
  const target = path.join(dir, 'bad.dds');

  assert.throws(
    () => writeDds({ width: W, height: H, rgba: Buffer.alloc(W * H * 4 - 4), format: 'BC7_UNORM' }, target),
    /rgba must be 12288 bytes for 64x48 \(got 12284\)/,
  );
  assert.throws(
    () => writeDds({ width: W, height: H, rgba: Buffer.alloc(W * H * 4 + 4), format: 'BC7_UNORM' }, target),
    /rgba must be 12288 bytes/,
  );
  assert.throws(
    () => writeDds({ width: W, height: H, rgba: new Uint8Array(W * H * 4), format: 'BC7_UNORM' }, target),
    /rgba must be a Buffer/,
  );
  assert.throws(() => writeDds({ width: 0, height: H, rgba: Buffer.alloc(4), format: 'BC7_UNORM' }, target), /width must be a positive integer/);
  assert.throws(() => writeDds({ width: W + 0.5, height: H, rgba: Buffer.alloc(W * H * 4), format: 'BC7_UNORM' }, target), /width must be a positive integer/);
  assert.throws(() => writeDds({ width: W, height: H, rgba: Buffer.alloc(W * H * 4), format: 'BC7 UNORM' }, target), /format must be a DirectXTex format name/);
  assert.throws(() => writeDds({ width: W, height: H, rgba: Buffer.alloc(W * H * 4), format: '-f' }, target), /format must be a DirectXTex format name/);
  assert.throws(() => writeDds({ width: W, height: H, rgba: Buffer.alloc(W * H * 4), format: 'BC6H_UF16' }, target), /HDR/);
  assert.throws(() => writeDds({ width: W, height: H, rgba: Buffer.alloc(W * H * 4), format: 'BC4_SNORM' }, target), /signed/);
  assert.throws(() => writeDds({ width: W, height: H, rgba: Buffer.alloc(W * H * 4), format: 'BC7_UNORM' }, target.replace('.dds', '.tga')), /must end in \.dds/);
  assert.throws(() => writeDds({ width: W, height: H, rgba: Buffer.alloc(W * H * 4), format: 'BC7_UNORM' }, target, { mipmaps: 17 }), /mipmaps must be an integer/);
  assert.throws(() => writeDds(null, target), /expects \{ width, height, rgba, format \}/);
  assert.equal(fs.existsSync(target), false, 'validation failures must not create an output file');
});

test('readDds rejects a missing file and a non-DDS file', (t) => {
  const dir = tempDir(t);
  assert.throws(() => readDds(path.join(dir, 'nope.dds')), /DDS file not found/);
  const fake = path.join(dir, 'fake.dds');
  fs.writeFileSync(fake, Buffer.alloc(256));
  assert.throws(() => readDds(fake), /DDS magic is invalid/);

  // DX10 header naming a format this adapter does not name (R8G8B8A8_UNORM = 28).
  const dx10 = Buffer.alloc(148);
  dx10.writeUInt32LE(0x20534444, 0);
  dx10.writeUInt32LE(124, 4);
  dx10.writeUInt32LE(1, 12);
  dx10.writeUInt32LE(1, 16);
  dx10.writeUInt32LE(0x4, 80);
  dx10.write('DX10', 84, 'latin1');
  dx10.writeUInt32LE(28, 128);
  fs.writeFileSync(path.join(dir, 'dx10.dds'), dx10);
  assert.throws(() => readDds(path.join(dir, 'dx10.dds')), /unsupported DX10 pixel format 28/);
});

test('computeJeweledPlate refuses the input folder and missing maps before any write', (t) => {
  const sourceDir = tempDir(t);
  const plan = planOf();
  const scribble = path.join(sourceDir, 'keep-me.txt');
  fs.writeFileSync(scribble, 'source textures are read-only');

  assert.throws(() => computeJeweledPlate({ folder: sourceDir, plate: 'main', plan, outFolder: sourceDir }), /read-only/);
  assert.throws(
    () => computeJeweledPlate({ folder: sourceDir, plate: 'main', plan, outFolder: path.join(sourceDir, 'painted') }),
    /read-only/,
  );
  assert.throws(
    () => computeJeweledPlate({ folder: path.join(sourceDir, 'missing'), plate: 'main', plan, outFolder: path.join(tempDir(t)) }),
    /plate folder not found/,
  );
  assert.throws(() => computeJeweledPlate({ folder: sourceDir, plate: 'main', plan }), /outFolder is required/);
  assert.throws(
    () => computeJeweledPlate({ folder: sourceDir, plate: 'side-left', plan, outFolder: tempDir(t) }),
    /does not match plan\.plate/,
  );
  assert.throws(
    () => computeJeweledPlate({ folder: sourceDir, plate: 'main', plan, outFolder: tempDir(t) }),
    /missing color map/,
  );
  assert.deepEqual(fs.readdirSync(sourceDir), ['keep-me.txt'], 'nothing was created in the source folder');
});

// ---------------------------------------------------------------------------
// DDS round trips (texconv required)
// ---------------------------------------------------------------------------

withTexconv('uncompressed B8G8R8A8_UNORM round-trips exactly (dimensions, format, alpha)', (t) => {
  const dir = tempDir(t);
  const rgba = gradient();
  const before = fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith('aurora-jewel-dds-'));

  const written = writeDds({ width: W, height: H, rgba, format: 'B8G8R8A8_UNORM' }, path.join(dir, 'exact.dds'), { mipmaps: 1 });
  assert.equal(written.bytes, fs.statSync(written.path).size);
  assert.equal(written.sha256, sha256(fs.readFileSync(written.path)));
  assert.equal(fs.readFileSync(written.path).toString('latin1', 0, 4), 'DDS ');

  const read = readDds(written.path);
  assert.equal(read.width, W);
  assert.equal(read.height, H);
  assert.equal(read.format, 'B8G8R8A8_UNORM');
  assert.equal(read.mipmaps, 1);
  assert.ok(read.rgba.equals(rgba), 'B8G8R8A8_UNORM must be byte-exact, including alpha');

  const after = fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith('aurora-jewel-dds-'));
  assert.deepEqual(after, before, 'temporary TGA directories are cleaned up');
});

withTexconv('BC7 round-trips within tolerance and keeps the format, size and mip chain', (t) => {
  const dir = tempDir(t);
  const rgba = gradient(W, H, 255);
  const written = writeDds({ width: W, height: H, rgba, format: 'BC7_UNORM' }, path.join(dir, 'lossy.dds'), { mipmaps: 3 });
  const read = readDds(written.path);

  assert.equal(read.width, W);
  assert.equal(read.height, H);
  assert.equal(read.format, 'BC7_UNORM');
  assert.equal(read.mipmaps, 3);
  assert.equal(read.rgba.length, rgba.length);

  const mean = meanAbsoluteDifference(rgba, read.rgba);
  const max = maxAbsoluteDifference(rgba, read.rgba);
  assert.ok(mean < 3, `BC7 mean absolute error ${mean.toFixed(2)} must stay below 3`);
  assert.ok(max <= 40, `BC7 max channel error ${max} must stay below 41`);
  for (let i = 3; i < read.rgba.length; i += 4) {
    assert.ok(Math.abs(read.rgba[i] - 255) <= 4, `opaque alpha survives BC7 within its 8-bit quantisation (got ${read.rgba[i]})`);
  }
});

withTexconv('legacy BC1 headers are named BC1_UNORM, keep their dimensions and drop alpha', (t) => {
  const dir = tempDir(t);
  const rgba = gradient(W, H, 255);
  const written = writeDds({ width: W, height: H, rgba, format: 'BC1_UNORM' }, path.join(dir, 'legacy.dds'), { mipmaps: 1 });
  const read = readDds(written.path);

  assert.equal(read.width, W);
  assert.equal(read.height, H);
  assert.equal(read.format, 'BC1_UNORM');
  assert.ok(meanAbsoluteDifference(rgba, read.rgba) < 8, 'BC1 is lossy but recognisably the same image');
  for (let i = 3; i < read.rgba.length; i += 4) assert.equal(read.rgba[i], 255, 'BC1 has no alpha channel');
});

withTexconv('single- and two-channel BC formats (BC4/BC5) survive the TGA bridge', (t) => {
  const dir = tempDir(t);

  const grayWritten = writeDds(
    { width: W, height: H, rgba: flat(W, H, 90), format: 'BC4_UNORM' },
    path.join(dir, 'metal.dds'),
    { mipmaps: 1 },
  );
  const gray = readDds(grayWritten.path);
  assert.equal(gray.format, 'BC4_UNORM');
  assert.equal(gray.width, W);
  assert.equal(gray.height, H);
  for (let i = 0; i < gray.rgba.length; i += 4) {
    assert.ok(Math.abs(gray.rgba[i] - 90) <= 2, `BC4 red stayed near 90 (got ${gray.rgba[i]})`);
    assert.equal(gray.rgba[i + 1], gray.rgba[i], 'BC4 is replicated to grey on read');
    assert.equal(gray.rgba[i + 2], gray.rgba[i], 'BC4 is replicated to grey on read');
    assert.equal(gray.rgba[i + 3], 255, 'BC4 has no alpha');
  }

  const xy = Buffer.alloc(W * H * 4);
  for (let i = 0; i < xy.length; i += 4) {
    xy[i] = 100;
    xy[i + 1] = 150;
    xy[i + 2] = 255;
    xy[i + 3] = 255;
  }
  const normalWritten = writeDds(
    { width: W, height: H, rgba: xy, format: 'BC5_UNORM' },
    path.join(dir, 'normal.dds'),
    { mipmaps: 1 },
  );
  const normal = readDds(normalWritten.path);
  assert.equal(normal.format, 'BC5_UNORM');
  assert.ok(Math.abs(normal.rgba[0] - 100) <= 2, `BC5 X stayed near 100 (got ${normal.rgba[0]})`);
  assert.ok(Math.abs(normal.rgba[1] - 150) <= 2, `BC5 Y stayed near 150 (got ${normal.rgba[1]})`);
  assert.equal(normal.rgba[2], 0, 'BC5 has no Z channel: reconstructed normals must come from the shader');
});

withTexconv('an _SRGB target survives a raw-value round trip', (t) => {
  const dir = tempDir(t);
  const rgba = flat(8, 8, 128);
  const written = writeDds({ width: 8, height: 8, rgba, format: 'BC7_UNORM_SRGB' }, path.join(dir, 'srgb.dds'), { mipmaps: 1 });
  const read = readDds(written.path);

  assert.equal(read.format, 'BC7_UNORM_SRGB');
  for (let i = 0; i < 3; i += 1) {
    assert.ok(Math.abs(read.rgba[i] - 128) <= 2, `srgb channel ${i} stayed near 128 (got ${read.rgba[i]})`);
  }
});

withTexconv('readDds fails loudly when a map dimension disagrees with the plate', (t) => {
  const sourceDir = tempDir(t);
  writeDds({ width: W, height: H, rgba: gradient(), format: 'BC1_UNORM' }, path.join(sourceDir, 'belt_color.dds'), { mipmaps: 1 });
  writeDds({ width: 32, height: 32, rgba: flat(32, 32, 128), format: 'BC7_UNORM' }, path.join(sourceDir, 'belt_metal.dds'), { mipmaps: 1 });
  writeDds({ width: W, height: H, rgba: flat(W, H, 90), format: 'BC7_UNORM' }, path.join(sourceDir, 'belt_roughness.dds'), { mipmaps: 1 });
  writeDds({ width: W, height: H, rgba: flat(W, H, [128, 128, 255]), format: 'BC7_UNORM' }, path.join(sourceDir, 'belt_normal.dds'), { mipmaps: 1 });

  assert.throws(
    () => computeJeweledPlate({ folder: sourceDir, plate: 'main', plan: planOf(), outFolder: tempDir(t) }),
    /belt_metal\.dds is 32x32 but belt_color\.dds is 64x48/,
  );
});

// ---------------------------------------------------------------------------
// Full plate composition
// ---------------------------------------------------------------------------

withTexconv('computeJeweledPlate paints all four maps without touching the source folder', (t) => {
  const sourceDir = tempDir(t);
  const outDir = path.join(tempDir(t), 'jewelled');

  // Real belt 080 formats: BC3 colour, BC4 scalar metal/roughness, BC5 normal.
  const sourceMaps = {
    color: { rgba: gradient(), format: 'BC3_UNORM', mipmaps: 2 },
    metal: { rgba: flat(W, H, 200), format: 'BC4_UNORM', mipmaps: 1 },
    roughness: { rgba: flat(W, H, 90), format: 'BC4_UNORM', mipmaps: 1 },
    normal: { rgba: flat(W, H, [128, 128, 255]), format: 'BC5_UNORM', mipmaps: 1 },
  };
  const names = { color: 'belt_color.dds', metal: 'belt_metal.dds', roughness: 'belt_roughness.dds', normal: 'belt_nrm.dds' };
  for (const key of Object.keys(sourceMaps)) {
    writeDds(
      { width: W, height: H, rgba: sourceMaps[key].rgba, format: sourceMaps[key].format },
      path.join(sourceDir, names[key]),
      { mipmaps: sourceMaps[key].mipmaps },
    );
  }

  const sourceListBefore = fs.readdirSync(sourceDir).sort();
  const sourceHashesBefore = new Map(
    sourceListBefore.map((name) => [name, sha256(fs.readFileSync(path.join(sourceDir, name)))]),
  );

  const plan = planOf([stone({ radius: 0.22 })]);
  const result = computeJeweledPlate({ folder: sourceDir, plate: 'main', plan, outFolder: outDir });

  // Source untouched, byte for byte.
  assert.deepEqual(fs.readdirSync(sourceDir).sort(), sourceListBefore, 'source folder keeps exactly its own files');
  for (const [name, hash] of sourceHashesBefore) {
    assert.equal(sha256(fs.readFileSync(path.join(sourceDir, name))), hash, `${name} was not modified`);
  }

  // Four outputs + the plan, nothing else.
  assert.deepEqual(fs.readdirSync(outDir).sort(), ['belt_color.dds', 'belt_metal.dds', 'belt_nrm.dds', 'belt_roughness.dds', 'jewel-plan.json']);
  assert.equal(result.files.length, 4);
  assert.equal(result.sockets.length, 1);
  assert.equal(result.canvas.width, W);
  assert.equal(result.canvas.height, H);

  const byKey = new Map(result.files.map((file) => [file.key, file]));
  for (const key of Object.keys(sourceMaps)) {
    const file = byKey.get(key);
    assert.equal(file.source, names[key], 'belt_nrm keeps the source basename so the material still samples it');
    assert.equal(file.output, names[key]);
    assert.equal(file.format, sourceMaps[key].format, `${key} keeps its source format`);
    assert.equal(file.width, W);
    assert.equal(file.height, H);
    assert.equal(file.mipmaps, sourceMaps[key].mipmaps, `${key} keeps its source mip count`);
    assert.equal(file.beforeSha256, sourceHashesBefore.get(names[key]));
    assert.equal(file.afterSha256, sha256(fs.readFileSync(file.path)));
    assert.notEqual(file.afterSha256, file.beforeSha256, `${key} was actually repainted`);
  }

  // The stone landed where the plan asked, with the gem's dielectric response.
  const sourceColor = readDds(path.join(sourceDir, names.color));
  const outColor = readDds(path.join(outDir, names.color));
  const outMetal = readDds(path.join(outDir, names.metal));
  const outRoughness = readDds(path.join(outDir, names.roughness));
  const outNormal = readDds(path.join(outDir, names.normal));

  const socket = result.sockets[0];
  const centre = indexOf(Math.round(socket.px), Math.round(socket.py), W);
  assert.ok(outColor.rgba[centre] > 90, 'the ruby body reads red at the stone centre');
  assert.ok(outColor.rgba[centre] > sourceColor.rgba[centre], 'colour changed under the stone');
  assert.ok(outMetal.rgba[centre] < 40, `metalness collapses under the stone (got ${outMetal.rgba[centre]})`);
  assert.ok(outRoughness.rgba[centre] < 70, `roughness drops under the stone (got ${outRoughness.rgba[centre]})`);
  // BC works on 4x4 blocks, so a table pixel next to the crown picks up part of
  // its tilt. Allow that block bleed, and prove the crown itself is tilted.
  // BC5 stores X/Y only, so the table's Z channel reads back as 0.
  for (const channel of [0, 1]) {
    assert.ok(
      Math.abs(outNormal.rgba[centre + channel] - 128) <= 20,
      `table facet stays near flat (got ${outNormal.rgba[centre + channel]})`,
    );
  }
  assert.equal(outNormal.rgba[centre + 2], 0, 'BC5 drops the normal Z channel');
  const crown = indexOf(Math.round(socket.px + socket.radiusPx * 0.8), Math.round(socket.py), W);
  const crownTilt = Math.abs(outNormal.rgba[crown] - 128) + Math.abs(outNormal.rgba[crown + 1] - 128);
  assert.ok(crownTilt > 10, `crown facets tilt away from the surface normal (deviation ${crownTilt})`);

  // The plan record is reproducible JSON with the same schema the compositor reports.
  const record = JSON.parse(fs.readFileSync(result.planPath, 'utf8'));
  assert.equal(record.schema, SCHEMA);
  assert.equal(record.plate, 'main');
  assert.deepEqual(record.canvas, { width: W, height: H });
  assert.equal(record.plan.version, PLAN_VERSION);
  assert.equal(record.maps.length, 4);
  assert.deepEqual(record.sockets, result.sockets);
  assert.equal(record.maps.find((map) => map.key === 'normal').format, 'BC5_UNORM');
});

withTexconv('computeJeweledPlate accepts a mip override', (t) => {
  const sourceDir = tempDir(t);
  const outDir = path.join(tempDir(t), 'out');
  writeDds({ width: W, height: H, rgba: gradient(), format: 'BC7_UNORM' }, path.join(sourceDir, 'belt_color.dds'), { mipmaps: 4 });
  writeDds({ width: W, height: H, rgba: flat(W, H, 200), format: 'BC7_UNORM' }, path.join(sourceDir, 'belt_metal.dds'), { mipmaps: 4 });
  writeDds({ width: W, height: H, rgba: flat(W, H, 90), format: 'BC7_UNORM' }, path.join(sourceDir, 'belt_roughness.dds'), { mipmaps: 4 });
  writeDds({ width: W, height: H, rgba: flat(W, H, [128, 128, 255]), format: 'BC7_UNORM' }, path.join(sourceDir, 'belt_normal.dds'), { mipmaps: 4 });

  const result = computeJeweledPlate({ folder: sourceDir, plate: 'main', plan: planOf(), outFolder: outDir, mipmaps: 1 });
  for (const file of result.files) {
    assert.equal(file.mipmaps, 1);
    assert.equal(readDds(file.path).mipmaps, 1);
  }
});

test('PLATE_MAPS names the canonical belt texture set', () => {
  assert.deepEqual(
    PLATE_MAPS.map((entry) => entry.key),
    ['color', 'metal', 'roughness', 'normal'],
  );
  assert.deepEqual(PLATE_MAPS[3].candidates, ['belt_normal.dds', 'belt_nrm.dds']);
});
