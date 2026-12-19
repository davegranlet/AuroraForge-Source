'use strict';
// Extract every interactive entrance Sequence into a placement spec:
// effect path, world position, timing step, sound cue.
const fs = require('fs');
const path = require('path');
const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';

function findReport(rel) {
  for (const part of fs.readdirSync(ROOT)) {
    const p = path.join(ROOT, part, rel);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

const names = [
  'RingFireworkSmall', 'RingFireworkMedium', 'RingFireworkLarge',
  'StageFireworkSmall', 'StageFireworkMedium', 'StageFireworkLarge',
  'StageFlames', 'RheaFireworks', 'LaserDemoSequence',
];

const out = [];
for (const n of names) {
  const p = findReport('Cutscene/Sequences/' + n + '.json');
  if (!p) { console.log('MISSING', n); continue; }
  const ro = JSON.parse(fs.readFileSync(p, 'utf8')).reader_output;
  const placements = [];
  const sounds = [];
  const steps = [];
  const paths = new Set();
  for (const t of ro.tables) {
    const strs = t.fields.filter(f => f.present !== false && f.ref && f.ref.kind === 'string' && f.ref.value).map(f => f.ref.value);
    for (const s of strs) {
      if (/\.pkfx$/i.test(s)) paths.add(s);
      else if (/^Play_/i.test(s)) sounds.push(s);
    }
    // placement = table with a pkfx string in f0 plus 3 finite floats
    const isPlacement = strs.some(s => /\.pkfx$/i.test(s)) && t.fields.some(f => typeof f.f32 === 'number' && Number.isFinite(f.f32));
    if (isPlacement) {
      const nums = t.fields.filter(f => f.present !== false && Number.isFinite(f.f32)).map(f => ({ id: f.id, v: Number(f.f32.toFixed(4)) }));
      placements.push({ table: t.offset, floats: nums });
    }
    // step table: integer id + two ints
    const ints = t.fields.filter(f => f.present !== false && !f.ref && !Number.isFinite(f.f32));
    if (ints.length >= 2 && ints.length <= 3 && t.fields.length <= 4) {
      steps.push({ table: t.offset, ints: t.fields.filter(f => f.present !== false).map(f => ({ id: f.id, u32: f.u32, f32: f.f32 })) });
    }
  }
  out.push({ name: n, bytes: ro.bytes, tables: ro.tableCount, paths: [...paths], sounds, placements, steps });
  console.log('=== ' + n + '  (' + ro.bytes + ' B, ' + ro.tableCount + ' tables)');
  console.log('  pkfx paths: ' + [...paths].join(', '));
  console.log('  sounds: ' + (sounds.join(', ') || '-'));
  for (const pl of placements) console.log('  placement @' + pl.table + '  ' + pl.floats.map(f => 'f' + f.id + '=' + f.v).join(' '));
  for (const s of steps) console.log('  step @' + s.table + '  ' + s.ints.map(i => 'f' + i.id + '=' + i.u32).join(' '));
}
fs.writeFileSync('C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/results/interactive-sequences.json',
  JSON.stringify(out, null, 2));
console.log('\nwritten results/interactive-sequences.json');
