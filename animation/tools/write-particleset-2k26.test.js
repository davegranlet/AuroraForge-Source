'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { writeParticleSet, fnv1a64 } = require('./write-particleset-2k26');

const TEMPLATE = path.join(__dirname, 'fixtures', 'particleset', 'ParticleSet_322.jsfb');
const FOG = 'Particle/Popcorn/Game/Particles/gamePlay/vfx_wwe26_fog_hovering_blue.pkfx';

test('writes a ParticleSet with a new effect and position, touching only 12 bytes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pset-'));
  const out = path.join(dir, 'out.jsfb');
  const result = writeParticleSet(TEMPLATE, out, { effect: FOG, position: ['-238.857', '-578', '-1776.794'] });

  assert.equal(result.bytes, 144);
  assert.equal(result.effectHash, '0x' + fnv1a64(FOG).toString(16).padStart(16, '0'));

  const a = fs.readFileSync(TEMPLATE);
  const b = fs.readFileSync(out);
  const allowed = new Set();
  for (let i = 120; i < 128; i++) allowed.add(i);
  for (let i = 76; i < 88; i++) allowed.add(i);
  const outside = [];
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !allowed.has(i)) outside.push(i);
  assert.deepEqual(outside, [], 'only the effect hash and position bytes may change');
  assert.equal(b.readBigUInt64LE(120), fnv1a64(FOG));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rejects a non-144-byte template', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pset-'));
  const bad = path.join(dir, 'bad.jsfb');
  fs.writeFileSync(bad, Buffer.alloc(120));
  assert.throws(() => writeParticleSet(bad, path.join(dir, 'o.jsfb'), { effect: FOG, position: ['0', '0', '0'] }), /144/);
  fs.rmSync(dir, { recursive: true, force: true });
});
