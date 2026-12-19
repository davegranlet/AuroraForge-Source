'use strict';
// Does the Superstar slot-list id space match CharacterMapping ids?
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
const p = findReport('Roster/CharacterMapping.json') || findReport('Characters/CharacterMapping.json');
if (!p) { console.log('CharacterMapping report not found; searching...'); process.exit(0); }
const ro = JSON.parse(fs.readFileSync(p, 'utf8')).reader_output;
console.log('file', p.split('outputs')[1], 'bytes', ro.bytes, 'tables', ro.tableCount);

const superstar = new Set();
for (const part of fs.readdirSync(ROOT)) {
  const d = path.join(ROOT, part, 'Particle', 'Superstar');
  if (!fs.existsSync(d)) continue;
  for (const f of fs.readdirSync(d)) { const m = /^(\d+)\.json$/.exec(f); if (m) superstar.add(parseInt(m[1], 10)); }
}

// collect every numeric field value per table, look at the shape of the first rows
const rows = [];
for (const t of ro.tables) {
  const nums = t.fields.filter(f => f.present !== false && !f.ref).map(f => ({ id: f.id, u32: f.u32 }));
  if (nums.length >= 2) rows.push({ off: t.offset, nums });
}
console.log('tables with >=2 scalar fields:', rows.length);
console.log('first 8 rows:');
for (const r of rows.slice(0, 8)) console.log('  @' + r.off + '  ' + r.nums.map(n => 'f' + n.id + '=' + n.u32).join(' '));

for (const fid of [0, 1, 2, 3]) {
  const vals = new Set(rows.map(r => (r.nums.find(n => n.id === fid) || {}).u32).filter(v => typeof v === 'number'));
  const inter = [...vals].filter(v => superstar.has(v));
  console.log('field f' + fid + ': distinct=' + vals.size + '  overlap=' + inter.length + '  (' + (100 * inter.length / superstar.size).toFixed(0) + '% of 347)');
}
