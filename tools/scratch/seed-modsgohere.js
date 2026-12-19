'use strict';
// Seed ModsGoHere with the required base files from the bundled skeleton.
//
//   node tools/scratch/seed-modsgohere.js [--root <path>]
//
// Never overwrites: an existing file is reported as kept. Prints a per-file line and a summary,
// so the result is evidence, not a claim.

const fs = require('node:fs');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..', '..');
const SKELETON = path.join(REPO, 'umbrella-app', 'app', 'skeletons', '14000-base', 'BakeMe');
const CATALOG = path.join(REPO, 'umbrella-app', 'app', 'data', 'not-tribute-2k26.json');

const rootArgIndex = process.argv.indexOf('--root');
const ROOT = rootArgIndex > -1
  ? path.resolve(process.argv[rootArgIndex + 1])
  : path.join(process.env.USERPROFILE || '', 'Documents', 'AuroraForge NT100', 'ModsGoHere');

const required = JSON.parse(fs.readFileSync(CATALOG, 'utf8')).modsGoHere.requiredBaseFiles;

let seeded = 0;
let kept = 0;
let missing = 0;
const missingList = [];

for (const relative of required) {
  const source = path.join(SKELETON, ...relative.split('/'));
  const target = path.join(ROOT, ...relative.split('/'));
  if (!fs.existsSync(source)) {
    missing += 1;
    missingList.push(relative);
    continue;
  }
  if (fs.existsSync(target)) {
    kept += 1;
    continue;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
  seeded += 1;
  console.log(`seeded ${relative} (${fs.statSync(target).size} B)`);
}

console.log(`\nroot: ${ROOT}`);
console.log(`required ${required.length} · seeded ${seeded} · kept ${kept} · not in skeleton ${missing}`);
if (missingList.length) console.log(`not in skeleton: ${missingList.join(', ')}`);
const total = fs.readdirSync(ROOT, { recursive: true }).length;
console.log(`files now under ModsGoHere: ${total}`);
