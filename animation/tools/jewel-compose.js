'use strict';
// Aurora Jewel Studio — texture-space jewel compositor.
//
// Paint a jewel plan (stones + finishes) into an existing plate PBR map set.
// Everything here is pure and deterministic: RGBA Buffers in, new RGBA Buffers
// out, no image library, no Math.random, no mutation of the inputs.
//
// This is texture authoring only. It does not create mesh sockets, does not
// change .mcd geometry and does not introduce a new game-side system.

const PLAN_VERSION = 1;
const SHAPES = Object.freeze(['round', 'oval', 'marquise', 'square']);
const PLATES = Object.freeze(['main', 'side-left', 'side-right']);
const MAX_DIMENSION = 16384;
const MAX_PIXELS = 16 * 1024 * 1024;
const MAX_SOCKETS = 4096;

// Gem presets are sRGB base colour plus dielectric PBR scalars. Real stones are
// dielectric (metalness ~0); values stay low so a gem never reads as metal.
const GEMS = deepFreeze({
  ruby: { base: [178, 22, 46], metalness: 0.02, roughness: 0.15 },
  sapphire: { base: [18, 58, 172], metalness: 0.02, roughness: 0.13 },
  emerald: { base: [14, 148, 92], metalness: 0.02, roughness: 0.17 },
  amethyst: { base: [126, 56, 170], metalness: 0.03, roughness: 0.14 },
  diamond: { base: [232, 240, 248], metalness: 0.0, roughness: 0.05 },
});

// Shape footprint in units of radiusPx². Values are the exact area of the
// distance field used by `shapeDistance`, so `coverage` is comparable across
// shapes (1 = the whole ideal stone was painted).
const SHAPE_GEOMETRY = deepFreeze({
  round: { yScale: 1, order: 2, pointed: false, area: Math.PI, facets: 12, table: 0.44 },
  oval: { yScale: 0.68, order: 2, pointed: false, area: Math.PI * 0.68, facets: 10, table: 0.46 },
  marquise: { yScale: 0.62, order: 2, pointed: true, area: 1.6533, facets: 10, table: 0.40 },
  square: { yScale: 1, order: 8, pointed: false, area: 3.9138, facets: 8, table: 0.48 },
});

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function clamp01(value) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function bump(x, center, width) {
  const d = (x - center) / width;
  const s = 1 - d * d;
  return s > 0 ? s * s : 0;
}

function hashString(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function hash32(a, b) {
  let h = (a ^ Math.imul((b + 0x9e3779b9) | 0, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function random01(a, b) {
  return (hash32(a, b) >>> 8) / 16777216;
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function clampByte(value) {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

// Luma-preserving hue rotation (the classic 3x3 hue matrix). Identity at 0°.
function hueMatrix(degrees) {
  const a = (degrees * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [
    0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072,
  ];
}

const HUE_IDENTITY = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1]);

// ---------------------------------------------------------------------------
// Plan validation (aurora-jewel-plan/v1)
// ---------------------------------------------------------------------------

function planError(path, message) {
  throw new TypeError(`jewel plan ${path}: ${message}`);
}

function checkKeys(object, allowed, path) {
  for (const key of Object.keys(object)) {
    if (!allowed.includes(key)) planError(path, `has unknown key "${key}"`);
  }
  for (const key of allowed) {
    if (!Object.prototype.hasOwnProperty.call(object, key)) planError(path, `is missing required key "${key}"`);
  }
}

function requireNumber(value, path, min, max) {
  if (typeof value !== 'number' || !Number.isFinite(value)) planError(path, 'must be a finite number');
  if (value < min || value > max) planError(path, `must be between ${min} and ${max} (got ${value})`);
  return value;
}

function requireInteger(value, path, min, max) {
  if (!Number.isInteger(value)) planError(path, 'must be an integer');
  if (value < min || value > max) planError(path, `must be between ${min} and ${max} (got ${value})`);
  return value;
}

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const TINT_PATTERN = /^#[0-9a-fA-F]{6}$/;

function validateFinish(finish, path) {
  if (!isPlainObject(finish)) planError(path, 'must be a plain object');
  checkKeys(finish, ['gloss', 'glitter', 'iridescent', 'tint'], path);
  const gloss = requireNumber(finish.gloss, `${path}.gloss`, 0, 1);
  const glitter = requireNumber(finish.glitter, `${path}.glitter`, 0, 1);
  if (typeof finish.iridescent !== 'boolean') planError(`${path}.iridescent`, 'must be a boolean');
  if (finish.tint !== null && (typeof finish.tint !== 'string' || !TINT_PATTERN.test(finish.tint))) {
    planError(`${path}.tint`, 'must be null or "#RRGGBB"');
  }
  return Object.freeze({ gloss, glitter, iridescent: finish.iridescent, tint: finish.tint });
}

function validateSocket(socket, index, seenIds) {
  const path = `plan.sockets[${index}]`;
  if (!isPlainObject(socket)) planError(path, 'must be a plain object');
  checkKeys(socket, ['id', 'u', 'v', 'radius', 'shape', 'gem', 'finish'], path);

  if (typeof socket.id !== 'string' || !ID_PATTERN.test(socket.id)) {
    planError(`${path}.id`, 'must be 1-64 characters of [A-Za-z0-9._:-] starting alphanumeric');
  }
  if (seenIds.has(socket.id)) planError(`${path}.id`, `duplicates socket id "${socket.id}"`);
  seenIds.add(socket.id);

  const u = requireNumber(socket.u, `${path}.u`, 0, 1);
  const v = requireNumber(socket.v, `${path}.v`, 0, 1);
  const radius = requireNumber(socket.radius, `${path}.radius`, 0, 0.5);
  if (radius === 0) planError(`${path}.radius`, 'must be greater than 0');

  if (!SHAPES.includes(socket.shape)) planError(`${path}.shape`, `must be one of ${SHAPES.join(', ')}`);
  if (typeof socket.gem !== 'string' || !Object.prototype.hasOwnProperty.call(GEMS, socket.gem)) {
    planError(`${path}.gem`, `must be one of ${Object.keys(GEMS).join(', ')}`);
  }

  const finish = validateFinish(socket.finish, `${path}.finish`);
  return Object.freeze({ id: socket.id, u, v, radius, shape: socket.shape, gem: socket.gem, finish });
}

function validatePlan(plan) {
  if (!isPlainObject(plan)) planError('(root)', 'must be a plain object');
  checkKeys(plan, ['version', 'plate', 'canvas', 'sockets'], '(root)');

  if (plan.version !== PLAN_VERSION) planError('plan.version', `must be ${PLAN_VERSION}`);
  if (!PLATES.includes(plan.plate)) planError('plan.plate', `must be one of ${PLATES.join(', ')}`);

  if (!isPlainObject(plan.canvas)) planError('plan.canvas', 'must be a plain object');
  checkKeys(plan.canvas, ['width', 'height'], 'plan.canvas');
  const width = requireInteger(plan.canvas.width, 'plan.canvas.width', 1, MAX_DIMENSION);
  const height = requireInteger(plan.canvas.height, 'plan.canvas.height', 1, MAX_DIMENSION);
  if (width * height > MAX_PIXELS) planError('plan.canvas', `exceeds ${MAX_PIXELS} pixels`);

  if (!Array.isArray(plan.sockets)) planError('plan.sockets', 'must be an array');
  if (plan.sockets.length > MAX_SOCKETS) planError('plan.sockets', `exceeds ${MAX_SOCKETS} sockets`);

  const seenIds = new Set();
  const sockets = plan.sockets.map((socket, index) => validateSocket(socket, index, seenIds));

  return deepFreeze({
    version: PLAN_VERSION,
    plate: plan.plate,
    canvas: { width, height },
    sockets,
  });
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function shapeDistance(shape, dx, dy, radiusPx) {
  const geom = SHAPE_GEOMETRY[shape];
  const u = dx / radiusPx;
  const v = dy / (radiusPx * geom.yScale);
  if (geom.pointed) return Math.abs(u) + v * v; // marquise: pointed ends, cusped tips
  if (geom.order === 2) return Math.sqrt(u * u + v * v); // round / oval
  const u2 = u * u;
  const v2 = v * v;
  return Math.pow(u2 * u2 * u2 * u2 + v2 * v2 * v2 * v2, 0.125); // rounded square
}

function tintScale(tint) {
  if (tint === null) return [1, 1, 1];
  return [
    0.35 + 0.65 * (parseInt(tint.slice(1, 3), 16) / 255),
    0.35 + 0.65 * (parseInt(tint.slice(3, 5), 16) / 255),
    0.35 + 0.65 * (parseInt(tint.slice(5, 7), 16) / 255),
  ];
}

function paintSocket(target, width, height, socket, index) {
  const { source, out } = target;
  const gem = GEMS[socket.gem];
  const geom = SHAPE_GEOMETRY[socket.shape];
  const minDim = Math.min(width, height);
  const radiusPx = socket.radius * minDim;
  const cx = socket.u * (width - 1);
  const cy = socket.v * (height - 1);
  const seed = (hashString(socket.id) ^ Math.imul(index + 1, 0x9e3779b9)) >>> 0;

  const facetCount = geom.facets;
  const totalFacets = facetCount * 2;
  const matrix = new Float64Array(totalFacets * 9);
  const tiltX = new Float64Array(totalFacets);
  const tiltY = new Float64Array(totalFacets);
  const tiltZ = new Float64Array(totalFacets);
  const facetRough = new Float64Array(totalFacets);
  const tint = tintScale(socket.finish.tint);
  const gloss = socket.finish.gloss;
  const glitter = socket.finish.glitter;

  for (let f = 0; f < totalFacets; f += 1) {
    const ring = f < facetCount ? 0 : 1;
    const wedge = f % facetCount;
    const roll = random01(seed, f);
    const table = ring === 0;
    const shadeValue = table ? 1.02 + roll * 0.06 : 0.74 + roll * 0.40;

    const hue = socket.finish.iridescent
      ? hueMatrix(((f / totalFacets) * 130) + (roll - 0.5) * 16)
      : HUE_IDENTITY;
    // matrix = shade · hue · diag(tint): tint filters the gem base first,
    // iridescence rotates the resulting hue, the facet shade scales it.
    matrix[f * 9 + 0] = hue[0] * tint[0] * shadeValue;
    matrix[f * 9 + 1] = hue[1] * tint[1] * shadeValue;
    matrix[f * 9 + 2] = hue[2] * tint[2] * shadeValue;
    matrix[f * 9 + 3] = hue[3] * tint[0] * shadeValue;
    matrix[f * 9 + 4] = hue[4] * tint[1] * shadeValue;
    matrix[f * 9 + 5] = hue[5] * tint[2] * shadeValue;
    matrix[f * 9 + 6] = hue[6] * tint[0] * shadeValue;
    matrix[f * 9 + 7] = hue[7] * tint[1] * shadeValue;
    matrix[f * 9 + 8] = hue[8] * tint[2] * shadeValue;

    if (table) {
      tiltX[f] = 0;
      tiltY[f] = 0;
      tiltZ[f] = 1;
    } else {
      const angle = ((wedge + 0.5) / facetCount) * Math.PI * 2 - Math.PI;
      const magnitude = 0.28 + roll * 0.24;
      const nx = Math.cos(angle) * magnitude;
      const ny = Math.sin(angle) * magnitude;
      tiltX[f] = nx;
      tiltY[f] = ny;
      tiltZ[f] = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    }

    facetRough[f] = clamp01(
      0.04 + (1 - gloss) * 0.30 + glitter * 0.05 + roll * 0.035 - (table ? 0.012 : 0),
    );
  }

  const baseR = gem.base[0] / 255;
  const baseG = gem.base[1] / 255;
  const baseB = gem.base[2] / 255;
  const targetMetal = clamp01(gem.metalness) * 255;

  const aa = 0.75 / radiusPx; // half-pixel feather each side of the boundary
  const x0 = Math.max(0, Math.floor(cx - radiusPx - 2));
  const x1 = Math.min(width - 1, Math.ceil(cx + radiusPx + 2));
  const spanY = radiusPx * geom.yScale;
  const y0 = Math.max(0, Math.floor(cy - spanY - 2));
  const y1 = Math.min(height - 1, Math.ceil(cy + spanY + 2));
  const invAa = 1 / (2 * aa);

  let coverageSum = 0;

  for (let y = y0; y <= y1; y += 1) {
    const dy = y - cy;
    for (let x = x0; x <= x1; x += 1) {
      const dx = x - cx;
      const q = shapeDistance(socket.shape, dx, dy, radiusPx);
      if (q > 1 + aa) continue;
      const cov = clamp01((1 + aa - q) * invAa);
      if (cov <= 0) continue;

      const t = q < 0 ? 0 : q;
      const u = dx / radiusPx;
      const v = dy / (radiusPx * geom.yScale);
      const angle = Math.atan2(dy, dx);
      const wedge = Math.floor(((angle + Math.PI) / (Math.PI * 2)) * facetCount) % facetCount;
      const facet = (t < geom.table ? 0 : 1) * facetCount + wedge;
      const m = facet * 9;

      let r = matrix[m] * baseR + matrix[m + 1] * baseG + matrix[m + 2] * baseB;
      let g = matrix[m + 3] * baseR + matrix[m + 4] * baseG + matrix[m + 5] * baseB;
      let b = matrix[m + 6] * baseR + matrix[m + 7] * baseG + matrix[m + 8] * baseB;

      const rim = 1 - 0.44 * smoothstep(0.68, 1.02, t);
      const girdle = 0.09 * bump(t, 0.93, 0.09);
      r = r * rim + girdle;
      g = g * rim + girdle;
      b = b * rim + girdle;

      let spec = 0;
      const h1 = (u + 0.30) * (u + 0.30) + (v + 0.32) * (v + 0.32);
      if (h1 < 0.12) spec += (1 - h1 / 0.12) * (1 - h1 / 0.12) * (0.45 + 0.55 * gloss);
      const h2 = (u - 0.26) * (u - 0.26) + (v - 0.24) * (v - 0.24);
      if (h2 < 0.035) spec += (1 - h2 / 0.035) * (1 - h2 / 0.035) * (0.22 + 0.33 * gloss);

      let sparkle = 0;
      if (glitter > 0) {
        const noise = hash32(seed ^ 0x27d4eb2d, Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
        if (noise / 4294967296 < glitter * 0.14) {
          sparkle = (0.40 + 0.60 * ((noise >>> 8) / 16777216)) * glitter;
        }
      }

      const idx = (y * width + x) * 4;
      const colorOut = out.color;
      colorOut[idx] = clampByte(source.color[idx] + ((r + spec + sparkle * 0.85) * 255 - source.color[idx]) * cov);
      colorOut[idx + 1] = clampByte(source.color[idx + 1] + ((g + spec + sparkle * 0.85) * 255 - source.color[idx + 1]) * cov);
      colorOut[idx + 2] = clampByte(source.color[idx + 2] + ((b + spec + sparkle * 0.85) * 255 - source.color[idx + 2]) * cov);

      out.metal[idx] = clampByte(source.metal[idx] + (targetMetal - source.metal[idx]) * cov);
      out.metal[idx + 1] = out.metal[idx];
      out.metal[idx + 2] = out.metal[idx];

      const roughTarget = clamp01(facetRough[facet] + (sparkle > 0 ? 0.12 * glitter : 0)) * 255;
      out.roughness[idx] = clampByte(source.roughness[idx] + (roughTarget - source.roughness[idx]) * cov);
      out.roughness[idx + 1] = out.roughness[idx];
      out.roughness[idx + 2] = out.roughness[idx];

      if (out.normal) {
        const normalOut = out.normal;
        const bx = source.normal[idx] / 127.5 - 1;
        const by = source.normal[idx + 1] / 127.5 - 1;
        const bz = source.normal[idx + 2] / 127.5 - 1;
        let nx = bx + (tiltX[facet] - bx) * cov;
        let ny = by + (tiltY[facet] - by) * cov;
        let nz = bz + (tiltZ[facet] - bz) * cov;
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;
        normalOut[idx] = clampByte((nx * 0.5 + 0.5) * 255);
        normalOut[idx + 1] = clampByte((ny * 0.5 + 0.5) * 255);
        normalOut[idx + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      }

      coverageSum += cov;
    }
  }

  return {
    id: socket.id,
    px: round4(cx),
    py: round4(cy),
    radiusPx: round4(radiusPx),
    coverage: clamp01(coverageSum / (SHAPE_GEOMETRY[socket.shape].area * radiusPx * radiusPx)),
  };
}

function requireRgba(name, value, expectedLength) {
  if (!Buffer.isBuffer(value)) throw new TypeError(`composeJewels: ${name} must be a Buffer`);
  if (value.length !== expectedLength) {
    throw new Error(`composeJewels: ${name} must be ${expectedLength} bytes (got ${value.length})`);
  }
}

/**
 * Paint a jewel plan into a plate PBR map set.
 *
 * @param {object} options
 * @param {number} options.width
 * @param {number} options.height
 * @param {Buffer} options.color  RGBA
 * @param {Buffer} options.metal  RGBA
 * @param {Buffer} options.roughness RGBA
 * @param {Buffer|null} options.normal RGBA or null
 * @param {object} options.plan aurora-jewel-plan/v1
 * @returns {{color:Buffer, metal:Buffer, roughness:Buffer, normal:Buffer|null,
 *   sockets:Array<{id:string,px:number,py:number,radiusPx:number,coverage:number}>}}
 */
function composeJewels(options) {
  if (!isPlainObject(options)) throw new TypeError('composeJewels: options must be a plain object');
  const { width, height, color, metal, roughness, plan } = options;
  const normal = options.normal === undefined ? null : options.normal;

  if (!Number.isInteger(width) || width < 1 || width > MAX_DIMENSION) {
    throw new Error(`composeJewels: width must be an integer in 1..${MAX_DIMENSION}`);
  }
  if (!Number.isInteger(height) || height < 1 || height > MAX_DIMENSION) {
    throw new Error(`composeJewels: height must be an integer in 1..${MAX_DIMENSION}`);
  }

  const validated = validatePlan(plan);
  if (validated.canvas.width !== width || validated.canvas.height !== height) {
    throw new Error(
      `composeJewels: plan canvas ${validated.canvas.width}x${validated.canvas.height} does not match maps ${width}x${height}`,
    );
  }

  const expected = width * height * 4;
  requireRgba('color', color, expected);
  requireRgba('metal', metal, expected);
  requireRgba('roughness', roughness, expected);
  if (normal !== null) requireRgba('normal', normal, expected);

  const out = {
    color: Buffer.from(color),
    metal: Buffer.from(metal),
    roughness: Buffer.from(roughness),
    normal: normal === null ? null : Buffer.from(normal),
  };
  for (let i = 3; i < expected; i += 4) {
    out.color[i] = 255;
    out.metal[i] = 255;
    out.roughness[i] = 255;
    if (out.normal) out.normal[i] = 255;
  }

  const target = { source: { color, metal, roughness, normal }, out };
  const sockets = validated.sockets.map((socket, index) => paintSocket(target, width, height, socket, index));

  return { color: out.color, metal: out.metal, roughness: out.roughness, normal: out.normal, sockets };
}

module.exports = { PLAN_VERSION, SHAPES, GEMS, validatePlan, composeJewels };

// Library page entry point: validate a plan without painting anything.
if (require.main === module) {
  const fs = require('node:fs');
  const [command, planPath] = process.argv.slice(2);
  if (command !== 'validate' || !planPath) {
    console.error('Usage: node jewel-compose.js validate <plan.json>');
    process.exit(2);
  }
  try {
    const plan = validatePlan(JSON.parse(fs.readFileSync(planPath, 'utf8')));
    console.log(JSON.stringify({
      ok: true,
      version: plan.version,
      plate: plan.plate,
      canvas: plan.canvas,
      sockets: plan.sockets.length,
      shapes: [...new Set(plan.sockets.map((socket) => socket.shape))],
      gems: [...new Set(plan.sockets.map((socket) => socket.gem))],
    }, null, 2));
  } catch (error) {
    console.error('jewel-compose: ' + error.message);
    process.exit(1);
  }
}
