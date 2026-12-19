'use strict';
// Aggregate all Particle/Superstar/*.jsfb slot lists:
//   slot id -> how many files use it, which effect families land on it.
// This is what tells us whether slot ids are physical emitter positions.
const fs = require('fs');
const path = require('path');

const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';
const DICT = JSON.parse(fs.readFileSync('C:/nt100-codebasemain/umbrella-app/app/data/cak-known-paths.json', 'utf8'));

function collect() {
  const out = [];
  for (const part of fs.readdirSync(ROOT)) {
    const dir = path.join(ROOT, part, 'Particle', 'Superstar');
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) if (f.endsWith('.json')) out.push({ part, file: f, p: path.join(dir, f) });
  }
  return out;
}

const u64hex = (f) => (f && f.bytes && f.bytes.length >= 16) ? Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex') : null;

const perSlot = new Map();   // slot -> { files:Set, fam:Map, effects:Map }
const perFile = [];
let parsed = 0, bad = 0;
const files = collect();
console.log('superstar reports found:', files.length);

for (const { part, file, p } of files) {
  let ro;
  try { ro = JSON.parse(fs.readFileSync(p, 'utf8')).reader_output; } catch (e) { bad++; continue; }
  if (!ro || !ro.tables) { bad++; continue; }
  parsed++;
  const byOff = new Map(ro.tables.map(t => [t.offset, t]));
  const table = o => byOff.get(o) || null;
  const root = table(ro.rootOffset);
  if (!root) { bad++; continue; }
  const vec = root.fields.find(f => f.id === 0 && f.present !== false);
  const targets = (vec && vec.ref && vec.ref.targets) || [];
  const slots = [];
  for (const off of targets) {
    const t = table(off);
    if (!t) continue;
    const idF = t.fields.find(f => f.id === 1 && f.present !== false);
    const refF = t.fields.find(f => f.id === 3 && f.present !== false);
    if (!idF) continue;
    const slot = idF.u32;
    let pth = null;
    if (refF && refF.ref && refF.ref.kind === 'table') {
      const inner = table(refF.ref.target);
      const h = inner ? u64hex(inner.fields.find(f => f.id === 0 && f.present !== false)) : null;
      if (h) pth = DICT[h] || ('#' + h);
    }
    slots.push({ slot, path: pth });
    if (!perSlot.has(slot)) perSlot.set(slot, { files: new Set(), effects: new Map() });
    const s = perSlot.get(slot);
    s.files.add(file);
    const k = pth || '(none)';
    s.effects.set(k, (s.effects.get(k) || 0) + 1);
  }
  perFile.push({ file: file.replace('.json', ''), part, count: slots.length, slots });
}

console.log('parsed:', parsed, 'bad:', bad);
const slotIds = [...perSlot.keys()].sort((a, b) => a - b);
console.log('distinct slot ids:', slotIds.length, 'range', slotIds[0], '..', slotIds[slotIds.length - 1]);

const fam = (p) => {
  if (!p || p.startsWith('#')) return 'unresolved';
  const s = p.toLowerCase();
  if (/ringpyro|ring_pyro|ringfire/.test(s)) return 'ring pyro';
  if (/sfire|stagefire|stage_fire|stage_flame/.test(s)) return 'stage fire';
  if (/firework|_stand\.|single_stand|pyro_stand/.test(s)) return 'fireworks/stand';
  if (/ramp/.test(s)) return 'ramp';
  if (/corner/.test(s)) return 'corner';
  if (/smoke|smk|fog|mist/.test(s)) return 'smoke/fog';
  if (/laser/.test(s)) return 'laser';
  if (/fire|flame|pyro/.test(s)) return 'fire/pyro (other)';
  if (/spark/.test(s)) return 'spark';
  return 'other';
};

console.log('\nslot | files | dominant families');
for (const s of slotIds) {
  const d = perSlot.get(s);
  const fams = new Map();
  for (const [p, n] of d.effects) fams.set(fam(p), (fams.get(fam(p)) || 0) + n);
  const top = [...fams.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([k, v]) => k + ':' + v).join(', ');
  console.log(String(s).padStart(4) + ' | ' + String(d.files.size).padStart(5) + ' | ' + top);
}

fs.writeFileSync('C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/results/superstar-slot-map.json',
  JSON.stringify({
    parsed, bad,
    slots: slotIds.map(s => ({
      slot: s,
      fileCount: perSlot.get(s).files.size,
      effects: [...perSlot.get(s).effects.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([p, n]) => ({ path: p, count: n, family: fam(p) })),
    })),
    files: perFile,
  }, null, 2));
console.log('\nwritten results/superstar-slot-map.json');
