const fs = require('fs');
const path = require('path');
const { inspect } = require('C:/nt100-codebasemain/animation/tools/inspect-jsfb-graph.js');

const extract = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const listFile = path.join(extract, 'Particle', '2Kptcllist.jsfb');
const rep = inspect(listFile, 200000, 200000);

// collect all strings
const strs = new Set();
for (const t of rep.tables) for (const f of t.fields || []) {
  const r = f.ref || {};
  if (r.kind === 'string' && r.value) strs.add(r.value);
  if (Array.isArray(r.strings)) for (const s of r.strings) strs.add(s);
  if (Array.isArray(r.targets)) { /* tables */ }
}
console.log('2Kptcllist strings:', strs.size);

// group by @path
const groups = {};
let total = 0, found = 0, missing = 0;
const missingList = [];
for (const s of strs) {
  const at = s.indexOf('@');
  if (at < 0) continue;
  const p = s.slice(at + 1); // e.g. Particle\Superstar\0102.jtable
  const norm = p.replace(/\\/g, '/');
  const fam = norm.split('/')[1] || '?';
  groups[fam] = (groups[fam] || 0) + 1;
  total++;
  // candidate 1: replace .jtable with .jsfb
  const cand1 = path.join(extract, norm.replace(/\.jtable$/i, '.jsfb'));
  // candidate 2: same dir, maybe different ext
  const exists = fs.existsSync(cand1);
  if (exists) found++; else { missing++; if (missingList.length < 40) missingList.push(norm); }
}
console.log('total refs:', total, 'file exists as .jsfb:', found, 'missing:', missing);
console.log('by family:', groups);
console.log('\nmissing examples:');
for (const m of missingList) console.log('  ', m);
