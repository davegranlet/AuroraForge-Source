'use strict';

// Pyro placement editing. Scene placements put an effect hash and position floats in one record
// (verified on real bytes: ParticleSet_322 — positions at 76/80/84, hash at 120). The test uses
// that exact byte layout with a test hash, so it is self-contained and permanent.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createPyroService } = require('./pyro-service');

// ParticleSet_322 layout, hash replaced with a test id:
// positions -238.857 / -578 / -1776.794 at 76/80/84, hash at 120.
const record = Buffer.alloc(144, 0);
record.writeUInt32LE(8, 0);                       // identifier length
record.write('Part', 4, 'ascii');                 // identifier
record.writeUInt32LE(0x80, 12);
record.writeUInt32LE(8, 16);
record.writeUInt32LE(1, 20);
record.writeUInt32LE(1, 24);
record.writeUInt32LE(0x10, 28);
const SOURCE_HASH = '0000000000000001';
record.writeBigUInt64LE(BigInt('0x' + SOURCE_HASH), 120);
const ORIGINAL = { x: -238.857, y: -578.0, z: -1776.794 };
record.writeFloatLE(ORIGINAL.x, 76);
record.writeFloatLE(ORIGINAL.y, 80);
record.writeFloatLE(ORIGINAL.z, 84);

const YELLOW = '2a71cd54b8baa10c'; // in-game vfx_wwe26_fog_hovering_yellow.pkfx

function harness() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-pyro-place-'));
  const cataloguePath = path.join(dir, 'catalogue.json');
  fs.writeFileSync(cataloguePath, JSON.stringify({
    effects: [
      { hash: SOURCE_HASH, path: 'Particle/Popcorn/Game/Particles/test/test_source.pkfx', bytes: 0, refs: 0, byName: true },
      { hash: YELLOW, path: 'Particle/Popcorn/Game/Particles/gamePlay/vfx_wwe26_fog_hovering_yellow.pkfx', bytes: 0, refs: 0, byName: true }
    ]
  }));
  const file = path.join(dir, 'placement.jsfb');
  fs.writeFileSync(file, record);
  const service = createPyroService({ cataloguePath, isGameRunning: () => false });
  return { dir, file, service };
}

test('scene placements are listed with their effect and a verified position', () => {
  const { dir, file, service } = harness();
  try {
    const listing = service.listPlacements({ file });
    assert.strictEqual(listing.placements.length, 1);
    const placement = listing.placements[0];
    assert.strictEqual(placement.hashOffset, 120);
    assert.strictEqual(placement.effect.name, 'test_source.pkfx');
    assert.strictEqual(placement.position.verified, true);
    assert.ok(Math.abs(placement.position.x - ORIGINAL.x) < 0.01, 'x');
    assert.ok(Math.abs(placement.position.y - ORIGINAL.y) < 0.01, 'y');
    assert.ok(Math.abs(placement.position.z - ORIGINAL.z) < 0.01, 'z');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an effect swap is written into a copy and read back, source untouched', () => {
  const { dir, file, service } = harness();
  try {
    const before = sha(file);
    const output = path.join(dir, 'retarget.jsfb');
    const result = service.writePlacement({ file, hashOffset: 120, effectHash: YELLOW, output, confirm: true });
    assert.strictEqual(result.sourceUnchanged, true, 'the source must not change');
    assert.strictEqual(result.effect.path.includes('vfx_wwe26_fog_hovering_yellow'), true);
    const written = fs.readFileSync(output);
    assert.strictEqual(written.readBigUInt64LE(120).toString(16), YELLOW.toLowerCase());
    assert.ok(Math.abs(Math.fround(written.readFloatLE(76)) - ORIGINAL.x) < 0.01, 'positions must survive an effect swap');
    assert.strictEqual(sha(file), before);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a position move is written into a copy and read back', () => {
  const { dir, file, service } = harness();
  try {
    const output = path.join(dir, 'moved.jsfb');
    const result = service.writePlacement({ file, hashOffset: 120, x: -300, y: 25, z: -1800, output, confirm: true });
    assert.deepStrictEqual(
      [result.position.x, result.position.y, result.position.z],
      [-300, 25, -1800]
    );
    const written = fs.readFileSync(output);
    assert.ok(Math.abs(Math.fround(written.readFloatLE(76)) - (-300)) < 0.01, 'x');
    assert.ok(Math.abs(Math.fround(written.readFloatLE(80)) - 25) < 0.01, 'y');
    assert.ok(Math.abs(Math.fround(written.readFloatLE(84)) - (-1800)) < 0.01, 'z');
    assert.strictEqual(written.readBigUInt64LE(120), BigInt('0x' + SOURCE_HASH), 'the effect must survive a position move');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a record whose position layout does not verify refuses position editing', () => {
  const { dir, file, service } = harness();
  try {
    const broken = Buffer.from(record);
    broken.writeFloatLE(Number.NaN, 76);
    const brokenFile = path.join(dir, 'broken.jsfb');
    fs.writeFileSync(brokenFile, broken);
    assert.throws(
      () => service.writePlacement({ file: brokenFile, hashOffset: 120, x: 5, output: path.join(dir, 'x.jsfb'), confirm: true }),
      /verified position layout/i
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function sha(file) {
  return require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
