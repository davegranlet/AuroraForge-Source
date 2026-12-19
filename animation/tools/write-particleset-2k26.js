#!/usr/bin/env node
'use strict';
// Aurora Forge — ParticleSet writer (2K26).
//
// A ParticleSet is a 144-byte `Part` JSFB holding exactly one effect placement.
// Layout (identical in both shipped samples, ParticleSet_322 / _950):
//   108..  table with the effect reference
//   120..  u64 effect path hash, little-endian
//    76..  f32 X, 80.. f32 Y, 84.. f32 Z
// Everything else is fixed framing. The writer copies a stock template and
// rewrites only those 12 bytes, so no FlatBuffer offset moves and no table is
// rebuilt. The result is re-read and asserted before it is written.
//
//   node write-particleset-2k26.js <template.jsfb> <out.jsfb> \
//        --effect <path.pkfx | 16-hex-hash> --position X,Y,Z
const fs = require('fs');
const path = require('path');
const { readParticleSet } = require('./aurora-formats/particle-set');

const EFFECT_OFFSET = 120;
const POSITION_OFFSET = 76;

function fnv1a64(str) {
  let h = 0xcbf29ce484222325n;
  const p = 0x100000001b3n;
  for (const b of Buffer.from(str.toLowerCase().replace(/\\/g, '/'), 'utf8')) { h ^= BigInt(b); h = BigInt.asUintN(64, h * p); }
  return BigInt.asUintN(64, h);
}
function arg(name) {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? undefined : process.argv[i + 1];
}

function writeParticleSet(template, output, { effect, position }) {
  const buf = Buffer.from(fs.readFileSync(template));
  if (buf.length !== 144) throw new Error('template must be exactly 144 bytes, got ' + buf.length);
  if (buf.toString('ascii', 4, 8) !== 'Part') throw new Error('template identifier is not "Part"');

  let hash;
  if (/^[0-9a-f]{16}$/i.test(effect)) hash = BigInt('0x' + effect);
  else if (effect.includes('/') || effect.toLowerCase().endsWith('.pkfx')) hash = fnv1a64(effect);
  else throw new Error('--effect must be a .pkfx path or a 16-hex hash');

  const [x, y, z] = position.map(Number);
  if (![x, y, z].every(Number.isFinite)) throw new Error('--position needs three finite numbers X,Y,Z');

  buf.writeBigUInt64LE(hash, EFFECT_OFFSET);
  buf.writeFloatLE(x, POSITION_OFFSET);
  buf.writeFloatLE(y, POSITION_OFFSET + 4);
  buf.writeFloatLE(z, POSITION_OFFSET + 8);

  fs.writeFileSync(output, buf);

  // Verify by re-reading the file through the existing reader.
  const read = readParticleSet(output);
  if (!read.valid) throw new Error('written ParticleSet is not valid: ' + (read.errors || []).join('; '));
  const check = Buffer.from(fs.readFileSync(output));
  const gotHash = check.readBigUInt64LE(EFFECT_OFFSET);
  const gotPos = [check.readFloatLE(POSITION_OFFSET), check.readFloatLE(POSITION_OFFSET + 4), check.readFloatLE(POSITION_OFFSET + 8)];
  if (gotHash !== hash) throw new Error('hash verification failed');
  const target = [x, y, z];
  if (gotPos.some((v, i) => Math.abs(v - target[i]) > Math.max(1e-3, Math.abs(target[i]) * 1e-6))) {
    throw new Error('position verification failed');
  }

  return {
    output: path.resolve(output),
    bytes: check.length,
    effectHash: '0x' + hash.toString(16).padStart(16, '0'),
    position: gotPos,
    sha256: require('crypto').createHash('sha256').update(check).digest('hex').toUpperCase(),
  };
}

module.exports = { writeParticleSet, fnv1a64, EFFECT_OFFSET, POSITION_OFFSET };

if (require.main === module) {
  const [template, output] = process.argv.slice(2, 4);
  if (!template || !output) { console.error('usage: node write-particleset-2k26.js <template.jsfb> <out.jsfb> --effect <path|hash> --position X,Y,Z'); process.exit(2); }
  const result = writeParticleSet(template, output, {
    effect: arg('effect'),
    position: (arg('position') || '').split(','),
  });
  console.log(JSON.stringify(result, null, 2));
}
