'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PLAN_VERSION, SHAPES, GEMS, validatePlan, composeJewels } = require('./jewel-compose');

const W = 64;
const H = 48;
const GEM_NAMES = ['ruby', 'sapphire', 'emerald', 'amethyst', 'diamond'];

function solid(value) {
  const [r, g, b] = Array.isArray(value) ? value : [value, value, value];
  const buffer = Buffer.alloc(W * H * 4);
  for (let i = 0; i < buffer.length; i += 4) {
    buffer[i] = r;
    buffer[i + 1] = g;
    buffer[i + 2] = b;
    buffer[i + 3] = 255;
  }
  return buffer;
}

function flatNormal() {
  const buffer = Buffer.alloc(W * H * 4);
  for (let i = 0; i < buffer.length; i += 4) {
    buffer[i] = 128;
    buffer[i + 1] = 128;
    buffer[i + 2] = 255;
    buffer[i + 3] = 255;
  }
  return buffer;
}

function stone(overrides = {}) {
  return {
    id: overrides.id === undefined ? 'centre' : overrides.id,
    u: overrides.u === undefined ? 0.5 : overrides.u,
    v: overrides.v === undefined ? 0.5 : overrides.v,
    radius: overrides.radius === undefined ? 0.25 : overrides.radius,
    shape: overrides.shape === undefined ? 'round' : overrides.shape,
    gem: overrides.gem === undefined ? 'ruby' : overrides.gem,
    finish: {
      gloss: 0.8,
      glitter: 0,
      iridescent: false,
      tint: null,
      ...(overrides.finish || {}),
    },
  };
}

function planOf(sockets) {
  return { version: PLAN_VERSION, plate: 'main', canvas: { width: W, height: H }, sockets };
}

function run(plan, maps = {}) {
  return composeJewels({
    width: W,
    height: H,
    color: maps.color === undefined ? solid(40) : maps.color,
    metal: maps.metal === undefined ? solid(200) : maps.metal,
    roughness: maps.roughness === undefined ? solid(90) : maps.roughness,
    normal: maps.normal === undefined ? flatNormal() : maps.normal,
    plan,
  });
}

function mutatePlan(mutator) {
  const plan = planOf([stone()]);
  mutator(plan);
  return plan;
}

test('GEMS exposes the five gem presets with dielectric PBR values', () => {
  assert.deepEqual(Object.keys(GEMS).sort(), [...GEM_NAMES].sort());
  for (const name of GEM_NAMES) {
    const gem = GEMS[name];
    assert.equal(gem.base.length, 3, `${name}.base is rgb`);
    for (const channel of gem.base) assert.ok(Number.isInteger(channel) && channel >= 0 && channel <= 255);
    assert.ok(gem.metalness >= 0 && gem.metalness <= 0.1, `${name} must stay dielectric`);
    assert.ok(gem.roughness > 0 && gem.roughness <= 0.5, `${name}.roughness is a polish value`);
  }
  assert.ok(Object.isFrozen(GEMS) && Object.isFrozen(GEMS.ruby));
});

test('validatePlan accepts a canonical plan and returns a frozen copy without mutating it', () => {
  const input = planOf([stone(), stone({ id: 'side-left', u: 0.1, shape: 'square', finish: { tint: '#AABBCC' } })]);
  const snapshot = JSON.parse(JSON.stringify(input));
  const normalized = validatePlan(input);

  assert.equal(normalized.version, 1);
  assert.equal(normalized.plate, 'main');
  assert.deepEqual(normalized.canvas, { width: W, height: H });
  assert.equal(normalized.sockets.length, 2);
  assert.ok(Object.isFrozen(normalized));
  assert.ok(Object.isFrozen(normalized.canvas));
  assert.ok(Object.isFrozen(normalized.sockets));
  assert.ok(Object.isFrozen(normalized.sockets[0]));
  assert.ok(Object.isFrozen(normalized.sockets[0].finish));

  assert.deepEqual(input, snapshot, 'validation must not mutate the caller plan');
});

test('validatePlan rejects malformed plans', () => {
  assert.throws(() => validatePlan(null), /plain object/);
  assert.throws(() => validatePlan([]), /plain object/);
  assert.throws(() => validatePlan(planOf([stone()]).sockets), /plain object/);
  assert.throws(() => validatePlan({ ...planOf([stone()]), version: 2 }), /version/);
  assert.throws(() => validatePlan({ ...planOf([stone()]), extra: true }), /unknown key "extra"/);
  assert.throws(() => validatePlan({ ...planOf([stone()]), plate: 'back' }), /plate/);

  const { canvas, ...withoutCanvas } = planOf([stone()]);
  assert.throws(() => validatePlan(withoutCanvas), /missing required key "canvas"/);

  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.canvas = { width: 0, height: H }; })), /canvas\.width/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.canvas = { width: 12.5, height: H }; })), /integer/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.canvas = { width: 1e6, height: H }; })), /between 1 and/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.canvas = { width: W, height: H, depth: 1 }; })), /unknown key "depth"/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets = 'none'; })), /must be an array/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets = [stone(), stone()]; })), /duplicates socket id/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets = [stone({ id: 'has space' })]; })), /sockets\[0\]\.id/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets = [stone({ u: 1.2 })]; })), /sockets\[0\]\.u/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets = [stone({ v: -0.01 })]; })), /sockets\[0\]\.v/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets = [stone({ radius: 0 })]; })), /greater than 0/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets = [stone({ radius: 0.51 })]; })), /radius/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets = [stone({ shape: 'pear' })]; })), /shape/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets = [stone({ gem: 'opal' })]; })), /gem/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets = [stone({ u: NaN })]; })), /finite/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets = [stone()]; plan.sockets[0].size = 4; })), /unknown key "size"/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { delete plan.sockets[0].finish; })), /missing required key "finish"/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets[0].finish.gloss = 2; })), /gloss/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets[0].finish.glitter = -0.1; })), /glitter/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets[0].finish.iridescent = 'yes'; })), /iridescent/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets[0].finish.tint = 'red'; })), /tint/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets[0].finish.tint = '#fff'; })), /tint/);
  assert.throws(() => validatePlan(mutatePlan((plan) => { plan.sockets[0].finish.shine = 1; })), /unknown key "shine"/);

  const tooMany = planOf(Array.from({ length: 4097 }, (_, i) => stone({ id: `gem-${i}` })));
  assert.throws(() => validatePlan(tooMany), /exceeds 4096 sockets/);
});

test('composeJewels is deterministic and never mutates its inputs', () => {
  const plan = planOf([
    stone(),
    stone({ id: 'side', u: 0.2, v: 0.7, gem: 'sapphire', finish: { gloss: 0.5, glitter: 0.6, iridescent: true, tint: '#00ff00' } }),
  ]);
  const maps = { color: solid(40), metal: solid(200), roughness: solid(90), normal: flatNormal() };
  const snapshots = {};
  for (const key of Object.keys(maps)) snapshots[key] = Buffer.from(maps[key]);

  const first = run(plan, maps);
  const second = run(plan, maps);

  for (const key of ['color', 'metal', 'roughness', 'normal']) {
    assert.ok(first[key].equals(second[key]), `${key} output is deterministic`);
    assert.ok(maps[key].equals(snapshots[key]), `${key} input was mutated`);
    assert.notEqual(first[key], maps[key], `${key} output must be a copy`);
    assert.equal(first[key].length, W * H * 4, `${key} output keeps its length`);
    for (let i = 3; i < first[key].length; i += 4) assert.equal(first[key][i], 255, `${key} alpha stays opaque`);
  }
  assert.deepEqual(first.sockets, second.sockets);
});

test('only pixels inside the stone disc change', () => {
  const out = run(planOf([stone({ radius: 0.3 })]));
  const socket = out.sockets[0];
  let changedInside = 0;

  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const index = (y * W + x) * 4;
      const distance = Math.hypot(x - socket.px, y - socket.py);
      const changed =
        out.color[index] !== 40 || out.color[index + 1] !== 40 || out.color[index + 2] !== 40 ||
        out.metal[index] !== 200 || out.roughness[index] !== 90 ||
        out.normal[index] !== 128 || out.normal[index + 1] !== 128 || out.normal[index + 2] !== 255;
      if (distance > socket.radiusPx + 2.5) {
        assert.equal(changed, false, `pixel ${x},${y} outside the disc changed`);
      } else if (changed) {
        changedInside += 1;
      }
    }
  }

  assert.ok(changedInside > 0.5 * Math.PI * socket.radiusPx * socket.radiusPx, 'the disc is actually painted');
});

test('sockets report placement and sane coverage for every shape', () => {
  const interior = run(planOf([stone()]));
  const socket = interior.sockets[0];
  assert.equal(socket.id, 'centre');
  assert.ok(Math.abs(socket.px - (W - 1) / 2) < 1e-4, 'px maps u through the pixel grid');
  assert.ok(Math.abs(socket.py - (H - 1) / 2) < 1e-4, 'py maps v through the pixel grid');
  assert.ok(Math.abs(socket.radiusPx - 0.25 * Math.min(W, H)) < 1e-4, 'radiusPx is a fraction of min(width, height)');
  assert.ok(socket.coverage > 0.85 && socket.coverage <= 1, `interior coverage ${socket.coverage}`);

  const corner = run(planOf([stone({ u: 0, v: 0.5 })]));
  assert.ok(corner.sockets[0].coverage > 0.4 && corner.sockets[0].coverage < 0.65, 'clipped stone reports partial coverage');

  for (const shape of SHAPES) {
    const out = run(planOf([stone({ shape })]));
    assert.ok(out.sockets[0].coverage > 0.9, `${shape} coverage ${out.sockets[0].coverage}`);
    assert.ok(out.sockets[0].coverage <= 1);
  }

  const edges = run(planOf([
    stone({ id: 'a', u: 0, v: 0, radius: 0.2 }),
    stone({ id: 'b', u: 1, v: 1, radius: 0.2 }),
  ]));
  assert.equal(edges.sockets[0].px, 0);
  assert.equal(edges.sockets[0].py, 0);
  assert.equal(edges.sockets[1].px, W - 1);
  assert.equal(edges.sockets[1].py, H - 1);
});

test('tint, iridescence and glitter each change the rendered stone', () => {
  const base = run(planOf([stone()])).color;
  const greenTint = run(planOf([stone({ finish: { tint: '#00ff00' } })])).color;
  const redTint = run(planOf([stone({ finish: { tint: '#ff0000' } })])).color;
  const iridescent = run(planOf([stone({ finish: { iridescent: true } })])).color;
  const glittered = run(planOf([stone({ finish: { glitter: 0.9 } })])).color;

  assert.ok(!base.equals(greenTint), 'tint changes output');
  assert.ok(!base.equals(iridescent), 'iridescence changes output');
  assert.ok(!base.equals(glittered), 'glitter changes output');
  assert.ok(!greenTint.equals(redTint), 'different tints produce different stones');

  const centre = (buffer) => {
    const x = Math.round((W - 1) / 2);
    const y = Math.round((H - 1) / 2);
    const index = (y * W + x) * 4;
    return [buffer[index], buffer[index + 1], buffer[index + 2]];
  };
  const green = centre(greenTint);
  const red = centre(redTint);
  assert.ok(green[1] > red[1], 'a green tint keeps more green than a red tint');
  assert.ok(red[0] > green[0], 'a red tint keeps more red than a green tint');
});

test('gem optics drive metalness and roughness, and gloss controls polish', () => {
  const maps = { metal: solid(255), roughness: solid(255) };
  const ruby = run(planOf([stone({ gem: 'ruby' })]), maps);
  const diamond = run(planOf([stone({ gem: 'diamond' })]), maps);
  const glossy = run(planOf([stone({ finish: { gloss: 1 } })]), maps);
  const matte = run(planOf([stone({ finish: { gloss: 0 } })]), maps);

  const indexOf = (out) => (Math.round(out.sockets[0].py) * W + Math.round(out.sockets[0].px)) * 4;
  const rubyIndex = indexOf(ruby);
  const diamondIndex = indexOf(diamond);

  assert.ok(ruby.metal[rubyIndex] <= 6, `ruby metalness should be dielectric, got ${ruby.metal[rubyIndex]}`);
  assert.ok(diamond.metal[diamondIndex] <= 1, 'diamond is fully dielectric');
  assert.ok(ruby.metal[rubyIndex] < 255, 'metalness drops under the stone');

  const glossyIndex = indexOf(glossy);
  const matteIndex = indexOf(matte);
  assert.ok(glossy.roughness[glossyIndex] < matte.roughness[matteIndex], 'gloss lowers roughness');
  assert.ok(matte.roughness[matteIndex] < 255, 'roughness follows the finish');

  const outside = (0 * W + 0) * 4;
  assert.equal(ruby.metal[outside], 255);
  assert.equal(ruby.roughness[outside], 255);
});

test('normal is optional and receives facet tilts only when provided', () => {
  const withoutNormal = run(planOf([stone()]), { normal: null });
  const withNormal = run(planOf([stone()]));

  assert.equal(withoutNormal.normal, null, 'null normal is accepted and returned as null');
  assert.ok(withoutNormal.color.equals(withNormal.color), 'a normal map does not change the colour result');
  assert.ok(!withNormal.normal.equals(flatNormal()), 'facet tilts are written into the normal map');

  const socket = withNormal.sockets[0];
  const tableIndex = (Math.round(socket.py) * W + Math.round(socket.px)) * 4;
  assert.equal(withNormal.normal[tableIndex + 2], 255, 'the table facet stays flat');

  const crownX = Math.round(socket.px + socket.radiusPx * 0.55);
  const crownY = Math.round(socket.py + socket.radiusPx * 0.55);
  const crownIndex = (crownY * W + crownX) * 4;
  assert.notEqual(withNormal.normal[crownIndex], 128, 'crown facets tilt on X');
  assert.notEqual(withNormal.normal[crownIndex + 1], 128, 'crown facets tilt on Y');
  assert.ok(withNormal.normal[crownIndex + 2] < 255, 'crown facets lean away from the surface normal');
});

test('an empty plan returns unchanged copies with opaque alpha', () => {
  const transparent = solid(40);
  for (let i = 3; i < transparent.length; i += 4) transparent[i] = 0;

  const out = run(planOf([]), { color: transparent, normal: null });
  assert.deepEqual(out.sockets, []);
  assert.ok(out.color.equals(solid(40)), 'colour is unchanged but alpha is forced opaque');
  assert.equal(out.color[3], 255);
  assert.ok(out.metal.equals(solid(200)));
  assert.equal(out.normal, null);
});

test('composeJewels rejects mismatched maps and canvas sizes', () => {
  const plan = planOf([stone()]);
  const maps = { color: solid(40), metal: solid(200), roughness: solid(90), normal: null };

  assert.throws(
    () => composeJewels({ width: W + 1, height: H, ...maps, plan }),
    /canvas 64x48 does not match maps 65x48/,
  );
  assert.throws(
    () => composeJewels({ width: W, height: H, ...maps, color: Buffer.alloc(W * H * 4 - 4), plan }),
    /color must be/,
  );
  assert.throws(
    () => composeJewels({ width: W, height: H, ...maps, color: new Uint8Array(W * H * 4), plan }),
    /must be a Buffer/,
  );
  assert.throws(
    () => composeJewels({ width: W, height: H, ...maps, normal: Buffer.alloc(4), plan }),
    /normal must be/,
  );
  assert.throws(() => composeJewels(null), /plain object/);
  assert.throws(() => composeJewels({ width: W + 0.5, height: H, ...maps, plan }), /width must be an integer/);
  assert.throws(
    () => composeJewels({ width: W, height: H, ...maps, plan: { ...plan, version: 2 } }),
    /version/,
  );
});

test('1024x1024 with dozens of sockets composes in practical time', () => {
  const width = 1024;
  const height = 1024;
  const size = width * height * 4;
  const color = Buffer.alloc(size, 40);
  const metal = Buffer.alloc(size, 200);
  const roughness = Buffer.alloc(size, 90);
  for (let i = 3; i < size; i += 4) {
    color[i] = 255;
    metal[i] = 255;
    roughness[i] = 255;
  }

  const sockets = [];
  for (let i = 0; i < 24; i += 1) {
    sockets.push({
      id: `gem-${i}`,
      u: 0.06 + (i % 6) * 0.176,
      v: 0.1 + Math.floor(i / 6) * 0.25,
      radius: 0.075,
      shape: SHAPES[i % SHAPES.length],
      gem: GEM_NAMES[i % GEM_NAMES.length],
      finish: { gloss: 0.8, glitter: 0.2, iridescent: i % 3 === 0, tint: i % 4 === 0 ? '#ffddaa' : null },
    });
  }

  const started = process.hrtime.bigint();
  const out = composeJewels({ width, height, color, metal, roughness, normal: null, plan: { version: 1, plate: 'main', canvas: { width, height }, sockets } });
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;

  assert.equal(out.sockets.length, 24);
  for (const socket of out.sockets) {
    assert.ok(socket.coverage > 0 && socket.coverage <= 1);
    assert.ok(socket.radiusPx > 0);
  }
  for (const key of ['color', 'metal', 'roughness']) assert.equal(out[key].length, size);
  assert.ok(elapsedMs < 15000, `compose took ${elapsedMs.toFixed(1)}ms`);
});
