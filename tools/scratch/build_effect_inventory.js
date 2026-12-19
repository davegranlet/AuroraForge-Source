'use strict';
// Build the complete effect inventory:
//   every .pkfx in the extract, its FNV-1a-64 hash, size, family classification,
//   and every place we have already proven a reference to it.
const fs = require('fs');
const path = require('path');

const SRC = 'D:/forge-files/tmp-full-v116-extract-fast/Particle';
const OUT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/results';
const DEC = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106';

function fnv1a64(str) {
  let h = 0xcbf29ce484222325n;
  const p = 0x100000001b3n;
  for (const b of Buffer.from(str.toLowerCase(), 'utf8')) { h ^= BigInt(b); h = BigInt.asUintN(64, h * p); }
  return BigInt.asUintN(64, h).toString(16).padStart(16, '0');
}

const rows = [];
(function walk(dir, rel) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) walk(full, r);
    else if (e.name.toLowerCase().endsWith('.pkfx')) {
      const stat = fs.statSync(full);
      const relPath = 'Particle/' + r;
      rows.push({ path: relPath, bytes: stat.size, hash: fnv1a64(relPath) });
    }
  }
})(SRC, '');

console.log('pkfx found:', rows.length);

const familyOf = (p) => {
  const s = p.toLowerCase();
  if (/\/superstar\/vfx_rtcs_emitter_stnd_geo\//.test(s)) return 'emitter template (stand)';
  if (/\/superstar\/vfx_rtcs_/.test(s)) return 'shared RTCS library';
  if (/\/superstar\/\d+\//.test(s)) return 'per-character';
  if (/interactive_entrances/.test(s)) return 'interactive entrance';
  if (/\/gameplay\//.test(s) || /\/gameplay\//.test(s)) return 'gameplay';
  if (/\/env\//.test(s) || /env_fx|orion_amb/.test(s)) return 'environment';
  if (/partymode/.test(s)) return 'party mode';
  if (/myrise/.test(s)) return 'myRise';
  if (/\/ui\//.test(s)) return 'UI';
  if (/\/car\//.test(s)) return 'create-a-ring';
  if (/\/gm\//.test(s)) return 'GM mode';
  if (/lighting/.test(s)) return 'lighting';
  if (/\/prop\//.test(s)) return 'prop';
  if (/test|sdk/.test(s)) return 'test/SDK';
  if (/template/.test(s)) return 'template';
  return 'other';
};
const kindOf = (p) => {
  const s = p.toLowerCase();
  if (/fog|mist|haze/.test(s)) return 'fog';
  if (/smoke|smk/.test(s)) return 'smoke';
  if (/firework|pyro|pearls/.test(s)) return 'fireworks/pyro';
  if (/fireball|fire|flame|flare|inferno|torch|candle|lava|ember/.test(s)) return 'fire/flame';
  if (/laser|beam/.test(s)) return 'laser';
  if (/spark|sparkle|glow|flash|star/.test(s)) return 'spark/glow';
  if (/sweat|blood|spit|venom|water|drip|bubble|fluid|splash/.test(s)) return 'fluid/body';
  if (/confetti|debris|glass|chunk|dust|ash/.test(s)) return 'debris/confetti';
  if (/teleport|portal|soul|energy|electric|lightning|thunder|stun|shield|aura/.test(s)) return 'energy/sci-fi';
  return 'other';
};
for (const r of rows) { r.family = familyOf(r.path); r.kind = kindOf(r.path); }

// proven reference sites we already computed
const refs = new Map();
const addRef = (p, site) => { if (!refs.has(p)) refs.set(p, new Set()); refs.get(p).add(site); };

function loadSlotMap() {
  const f = path.join(OUT, 'superstar-slot-map.json');
  if (!fs.existsSync(f)) return;
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const s of d.slots) for (const e of s.effects) {
    if (e.path && !e.path.startsWith('#')) addRef(e.path, 'superstar slot list');
  }
}
function loadSequences() {
  const f = path.join(OUT, 'interactive-sequences.json');
  if (!fs.existsSync(f)) return;
  for (const s of JSON.parse(fs.readFileSync(f, 'utf8'))) for (const p of s.paths) addRef(p, 'interactive sequence: ' + s.name);
}
function loadCatalogue() {
  const f = path.join(OUT, 'effect-catalogue.json');
  if (!fs.existsSync(f)) return;
  for (const r of JSON.parse(fs.readFileSync(f, 'utf8')).rows) if (r.pkfx_path) addRef(r.pkfx_path, 'gamejptclconfig id ' + r.id);
}
function loadInferno() {
  const f = path.join(OUT, 'inferno-match-hashes.json');
  if (!fs.existsSync(f)) return;
  for (const r of JSON.parse(fs.readFileSync(f, 'utf8')).resolved) if (/\.pkfx$/i.test(r.path)) addRef(r.path, 'Inferno match type');
}
loadSlotMap(); loadSequences(); loadCatalogue(); loadInferno();

for (const r of rows) r.referencedBy = refs.has(r.path) ? [...refs.get(r.path)] : [];

const byFamily = new Map();
for (const r of rows) {
  if (!byFamily.has(r.family)) byFamily.set(r.family, []);
  byFamily.get(r.family).push(r);
}
console.log('\nfamilies:');
for (const [k, v] of [...byFamily.entries()].sort((a, b) => b[1].length - a[1].length)) {
  console.log('  ' + String(v.length).padStart(4) + '  ' + k + '  (' + (v.reduce((a, x) => a + x.bytes, 0) / 1024 / 1024).toFixed(1) + ' MB)');
}
const byKind = new Map();
for (const r of rows) byKind.set(r.kind, (byKind.get(r.kind) || 0) + 1);
console.log('\nkinds:');
for (const [k, v] of [...byKind.entries()].sort((a, b) => b[1] - a[1])) console.log('  ' + String(v).padStart(4) + '  ' + k);

fs.writeFileSync(path.join(OUT, 'all-effects.json'), JSON.stringify(rows, null, 2));
console.log('\nwritten results/all-effects.json');

// markdown grouped by family then kind
const lines = [];
lines.push('# All particle effects in WWE 2K26');
lines.push('');
lines.push('Generated from `D:/forge-files/tmp-full-v116-extract-fast/Particle` — **' + rows.length + ' `.pkfx` files**.');
lines.push('Hash column is FNV-1a-64 of the lowercased forward-slash path.');
lines.push('');
for (const [fam, list] of [...byFamily.entries()].sort((a, b) => b[1].length - a[1].length)) {
  lines.push('## ' + fam + ' — ' + list.length + ' effects');
  lines.push('');
  lines.push('| Effect | Kind | Bytes | Hash | Referenced by |');
  lines.push('|---|---|---:|---|---|');
  for (const r of list.sort((a, b) => a.path.localeCompare(b.path))) {
    const name = r.path.replace('Particle/Popcorn/Game/Particles/', '').replace('Particle/', '');
    lines.push('| `' + name + '` | ' + r.kind + ' | ' + r.bytes + ' | `' + r.hash + '` | ' + (r.referencedBy.length ? r.referencedBy.join('; ') : '—') + ' |');
  }
  lines.push('');
}
fs.writeFileSync(path.join(OUT, 'ALL-EFFECTS.md'), lines.join('\n'));
console.log('written results/ALL-EFFECTS.md');
