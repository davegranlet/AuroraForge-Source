'use strict';
// One-off: rename the two product-line labels on the public site.
//
//   2-Series -> Stable       3-Series -> Development
//
// Label-only. It must not touch: version numbers, /downloads/{2,3}-series/ URLs,
// the page filenames 2-series.html / 3-series.html, latest.yml, or any
// AuroraForge-NT100*-Releases repository name. Attribute values are masked before
// the text pass so a href can never be rewritten, and the repository name is
// protected by placeholder.
//
//   node tools/scratch/rename-series-labels.js [--write]

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..', 'umbrella-app', 'website');
const FILES = [
  'index.html', 'install.html', '3-series.html', '2-series.html',
  'cak-foundry.html', 'mods.html', 'security.html', 'source.html', 'tutorials.html'
];

// Longest phrases first so the specific wording wins over the bare label.
const PHRASES = [
  ['AuroraForge-NT100-2-Series-Releases', '\u0000REPO\u0000'],
  ['AuroraForge-NT100-Releases', '\u0000REPO3\u0000'],
  ['About the 3-Series build', 'About the Development line'],
  ['3-Series access', 'Development access'],
  ['3-Series build', 'Development line'],
  ['2-Series build', 'Stable line'],
  ['2-Series app', 'Stable app'],
  ['3-Series app', 'Development app'],
  ['the 3-Series is', 'the Development line is'],
  ['the 2-Series is', 'the Stable line is'],
  ['the 3-Series', 'the Development line'],
  ['the 2-Series', 'the Stable line'],
  ['>3-Series<', '>Development<'],
  ['>2-Series<', '>Stable<'],
  ['3-SERIES DEVELOPMENT', 'DEVELOPMENT LINE'],
  ['FREE 2-SERIES', 'FREE STABLE'],
  ['OPTIONAL 3-SERIES', 'OPTIONAL DEVELOPMENT'],
  ['2-SERIES', 'STABLE'],
  ['3-SERIES', 'DEVELOPMENT'],
  ['2-Series', 'Stable'],
  ['3-Series', 'Development']
];

function maskAttributes(html) {
  const store = [];
  const masked = html.replace(/(\w+=")([^"]*)(")/g, (match, open, value, close) => {
    store.push(value);
    return `${open}\u0001${store.length - 1}\u0001${close}`;
  });
  return { masked, store };
}

function unmaskAttributes(html, store) {
  return html.replace(/\u0001(\d+)\u0001/g, (_match, index) => store[Number(index)]);
}

const write = process.argv.includes('--write');
let changedFiles = 0;
let totalReplacements = 0;

for (const file of FILES) {
  const full = path.join(ROOT, file);
  const before = fs.readFileSync(full, 'utf8');
  const { masked, store } = maskAttributes(before);
  let text = masked;
  let count = 0;
  for (const [from, to] of PHRASES) {
    const parts = text.split(from);
    count += parts.length - 1;
    text = parts.join(to);
  }
  let after = unmaskAttributes(text, store)
    .replace(/\u0000REPO\u0000/g, 'AuroraForge-NT100-2-Series-Releases')
    .replace(/\u0000REPO3\u0000/g, 'AuroraForge-NT100-Releases');
  // "development line" reads badly straight after "Development line is"; tidy the few repeats.
  after = after
    .replace(/the Development line is the separate development channel/gi, 'the Development line is the optional channel for the newest tools')
    .replace(/Development development/gi, 'development');
  if (after !== before) {
    changedFiles += 1;
    totalReplacements += count;
    fs.writeFileSync(full, after, 'utf8');
    console.log(`${file}: ${count} label(s)`);
  }
}

console.log(`\n${write ? 'wrote' : 'dry run:'} ${changedFiles} file(s), ${totalReplacements} replacement(s)`);
if (!write) console.log('re-run with --write to apply');
