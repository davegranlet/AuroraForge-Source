'use strict';
// Second pass for the label rename: fixes the phrases a mechanical word swap
// leaves awkward, and updates the meta descriptions and aria labels that the
// first pass deliberately masked because they live inside attributes.
//
//   node tools/scratch/rename-series-labels-polish.js [--write]

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..', 'umbrella-app', 'website');

const EDITS = [
  ['index.html', 'Aurora Forge 2-Series app', 'Aurora Forge Stable app'],
  ['index.html', 'aria-label="Aurora Forge 2-Series features"', 'aria-label="Aurora Forge Stable features"'],
  ['index.html', 'The Stable is the free channel.', 'The Stable line is the free channel.'],
  ['index.html', 'All source Stable', 'Stable all-source'],
  ['index.html', 'Development ALPHA / VERIFIED ACCESS', 'DEVELOPMENT LINE / VERIFIED ACCESS'],
  ['index.html', 'The AuroraForge NT100 Development is the separate development build.', 'The AuroraForge NT100 Development line is the separate build.'],
  ['index.html', 'Its published source remains available separately from the Development line.', 'Its published source remains available separately from the Development line.'],
  ['install.html', 'Install the free AuroraForge NT100 2-Series app', 'Install the free AuroraForge NT100 Stable app'],
  ['2-series.html', 'Download the free Aurora Forge 2-Series app', 'Download the free Aurora Forge Stable app'],
  ['3-series.html', 'The Aurora Forge 3-Series is the separate development channel for the newest tools. Mod with the free 2-Series app', 'The Aurora Forge Development line is the separate channel for the newest tools. Mod with the free Stable app'],
  ['3-series.html', 'Development ALPHA / VERIFIED ACCESS', 'DEVELOPMENT LINE / VERIFIED ACCESS']
];

const write = process.argv.includes('--write');
let applied = 0;
const missing = [];

for (const [file, from, to] of EDITS) {
  const full = path.join(ROOT, file);
  const before = fs.readFileSync(full, 'utf8');
  if (!before.includes(from)) {
    if (before.includes(to)) continue; // already applied
    missing.push(`${file}: ${from}`);
    continue;
  }
  const after = before.split(from).join(to);
  const count = before.split(from).length - 1;
  applied += count;
  if (write && after !== before) fs.writeFileSync(full, after, 'utf8');
  console.log(`${file}: ${count}x ${from.slice(0, 56)}`);
}

if (missing.length) {
  console.log('\nnot found (check before assuming they were applied):');
  for (const item of missing) console.log(`  ${item}`);
}
console.log(`\n${write ? 'applied' : 'dry run:'} ${applied} edit(s)`);
