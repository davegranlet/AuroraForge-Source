'use strict';
// Builds app/data/pyro-effects.json (the shipped pyro asset catalogue) from the
// read-only particle inventory recorded by the particle-system workstream.
//
//   node scripts/build-pyro-catalogue.js [--check]
//
// --check re-derives the catalogue and compares it with the file on disk without
// writing, so CI/verify can prove the shipped list still matches its source.
//
// The hash is FNV-1a 64 over the lowercased, forward-slash asset path. That rule
// is not assumed: this script refuses to write until it reproduces the two hashes
// recorded in .local/particle-system/PYRO-TRIGGERS.md (vfx_laser_2 and
// vfx_106_Fire01) exactly.

const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '..', '..');
const SOURCE = path.join(REPO, '.local', 'particle-system', 'v2', 'pyro-inventory.json');
const TARGET = path.join(REPO, 'umbrella-app', 'app', 'data', 'pyro-effects.json');

// Hashes published in PYRO-TRIGGERS.md section B.1 / B.3, used as a self-check.
const KNOWN_HASHES = {
  'Particle/Popcorn/Game/Particles/lighting/vfx_laser_2.pkfx': 'c41e4babcf853728',
  'Particle/Popcorn/Game/Particles/Superstar/0106/vfx_106_Fire01.pkfx': '905c7d51575ff7aa'
};

function fnv1a64(text) {
  let hash = 0xcbf29ce484222325n;
  const bytes = Buffer.from(String(text).toLowerCase().replace(/\\/g, '/'), 'utf8');
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, '0');
}

for (const [asset, expected] of Object.entries(KNOWN_HASHES)) {
  const actual = fnv1a64(asset);
  if (actual !== expected) {
    console.error(`hash rule failed: ${asset} -> ${actual}, expected ${expected}`);
    process.exit(1);
  }
}

if (!fs.existsSync(SOURCE)) {
  console.error(`inventory source missing: ${SOURCE}`);
  process.exit(1);
}

const inventory = JSON.parse(fs.readFileSync(SOURCE, 'utf8'));
const effects = (inventory.pyroEffects || [])
  .filter((item) => item && typeof item.path === 'string')
  .map((item) => ({
    path: item.path,
    hash: fnv1a64(item.path),
    bytes: Number(item.bytes) || 0,
    refs: Number(item.refs) || 0,
    byName: item.pathHit === true
  }))
  .sort((a, b) => a.path.localeCompare(b.path));

const seen = new Set();
for (const effect of effects) {
  if (seen.has(effect.hash)) throw new Error(`duplicate hash ${effect.hash} (${effect.path})`);
  seen.add(effect.hash);
}

const catalogue = {
  schemaVersion: 1,
  generatedFrom: '.local/particle-system/v2/pyro-inventory.json',
  hashRule: 'fnv1a64 of the lowercased forward-slash asset path',
  game: 'wwe2k26',
  total: effects.length,
  effects
};

const serialised = `${JSON.stringify(catalogue, null, 1)}\n`;

if (process.argv.includes('--check')) {
  const current = fs.existsSync(TARGET) ? fs.readFileSync(TARGET, 'utf8') : '';
  if (current !== serialised) {
    console.error(`catalogue out of date: ${TARGET}`);
    process.exit(1);
  }
  console.log(`catalogue up to date: ${effects.length} effects`);
  process.exit(0);
}

fs.mkdirSync(path.dirname(TARGET), { recursive: true });
fs.writeFileSync(TARGET, serialised, 'utf8');
console.log(`wrote ${TARGET}: ${effects.length} effects, ${effects.filter((e) => e.byName).length} by name`);
