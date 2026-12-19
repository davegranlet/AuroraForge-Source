'use strict';
// 1) Does any file reference the 8 interactive-entrance Sequence names?
// 2) Does the UI tree contain an entrance-editor / CAE project at all?
const fs = require('fs');
const path = require('path');

const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';
const NEEDLES = [
  'RingFireworkSmall', 'RingFireworkMedium', 'RingFireworkLarge',
  'StageFireworkSmall', 'StageFireworkMedium', 'StageFireworkLarge',
  'StageFlames', 'RheaFireworks', 'LaserDemoSequence',
  'InteractiveRing', 'InteractiveStage', 'Interactive_Entrances',
];

function walk(dir, acc) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, acc);
    else if (e.name.endsWith('.json')) acc.push(p);
  }
  return acc;
}

const files = walk(ROOT, []);
console.log('decoded report files:', files.length);

const hits = new Map();
for (const f of files) {
  let text;
  try { text = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
  for (const n of NEEDLES) {
    if (text.includes(n)) {
      const rel = path.relative(ROOT, f).split('\\').join('/');
      if (!hits.has(n)) hits.set(n, new Set());
      hits.get(n).add(rel);
    }
  }
}
console.log('\nname references:');
if (!hits.size) console.log('  (none)');
for (const [n, set] of [...hits.entries()].sort()) {
  console.log('  %-22s %d file(s)', n, set.size);
  for (const f of set) console.log('        ' + f);
}

// UI project inventory (top two levels under each part's UI/Projects)
console.log('\nUI/Projects directories present in the decode:');
const dirs = new Set();
for (const p of fs.readdirSync(ROOT)) {
  const ui = path.join(ROOT, p, 'UI', 'Projects');
  if (!fs.existsSync(ui)) continue;
  for (const e of fs.readdirSync(ui, { withFileTypes: true })) if (e.isDirectory()) dirs.add(e.name);
}
for (const d of [...dirs].sort()) console.log('   ' + d);
