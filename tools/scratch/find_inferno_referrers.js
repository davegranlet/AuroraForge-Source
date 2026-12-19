'use strict';
// Who loads Inferno_Match.jsfb, and where else do the six inferno pkfx appear?
const fs = require('fs');
const path = require('path');

const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';
const DICT = JSON.parse(fs.readFileSync('C:/nt100-codebasemain/umbrella-app/app/data/cak-known-paths.json', 'utf8'));

function fnv1a64(str) {
  let h = 0xcbf29ce484222325n;
  const p = 0x100000001b3n;
  for (const b of Buffer.from(str, 'utf8')) { h ^= BigInt(b); h = BigInt.asUintN(64, h * p); }
  return BigInt.asUintN(64, h).toString(16).padStart(16, '0');
}
// stored bytes are little-endian of the u64 -> hex string in the report is reversed
function storedHex(hashHex) {
  const be = Buffer.from(hashHex, 'hex');
  const le = Buffer.from(be).reverse();
  return le.toString('hex').toUpperCase();
}

const targets = {
  'Inferno_Match.jsfb': 'Environment/Match_Types/Inferno/Inferno_Match.jsfb',
  'PostProcess_Inferno.jsfb': 'Gameplay/MatchTypes/Inferno/PostProcess_Inferno.jsfb',
  'infernoMatch_X': 'Particle/Popcorn/Game/Particles/gamePlay/vfx_wwe26_infernoMatch_X.pkfx',
  'infernoMatch_Z': 'Particle/Popcorn/Game/Particles/gamePlay/vfx_wwe26_infernoMatch_Z.pkfx',
  'infernoFlareUp_X': 'Particle/Popcorn/Game/Particles/gamePlay/vfx_wwe26_infernoFlareUp_X.pkfx',
  'infernoFlareUp_Z': 'Particle/Popcorn/Game/Particles/gamePlay/vfx_wwe26_infernoFlareUp_Z.pkfx',
  'infernoOff_X': 'Particle/Popcorn/Game/Particles/gamePlay/vfx_wwe26_infernoOff_X.pkfx',
  'infernoOff_Z': 'Particle/Popcorn/Game/Particles/gamePlay/vfx_wwe26_infernoOff_Z.pkfx',
  'Inferno_Flame_Tray.mcd': 'Arena/Parts/Inferno_Flame_Tray/Inferno_Flame_Tray.mcd',
};

const needles = [];
for (const [label, p] of Object.entries(targets)) {
  const h = fnv1a64(p.toLowerCase());
  needles.push({ label, path: p, hash: h, hex: storedHex(h) });
}
console.log('targets (path hash -> stored LE hex):');
for (const n of needles) console.log('  ' + n.label.padEnd(24) + n.hash + '  ' + n.hex);

// single pass over every decoded report, byte-substring match on the stored hex
const files = [];
for (const part of fs.readdirSync(ROOT)) {
  const d = path.join(ROOT, part);
  if (!fs.existsSync(d)) continue;
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.json')) files.push(p);
    }
  })(d);
}
console.log('\nscanning', files.length, 'reports...');
const hits = new Map();
for (const f of files) {
  let text;
  try { text = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
  for (const n of needles) {
    if (text.toUpperCase().includes(n.hex)) {
      if (!hits.has(n.label)) hits.set(n.label, new Set());
      hits.get(n.label).add(path.relative(ROOT, f).split('\\').join('/'));
    }
  }
}
console.log('\n--- referrers ---');
for (const n of needles) {
  const s = hits.get(n.label) || new Set();
  console.log(n.label + '  (' + s.size + ')');
  for (const f of s) console.log('     ' + f);
}
