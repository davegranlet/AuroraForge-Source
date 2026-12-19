'use strict';
// Where do the four MatchTypeGroup ids appear, and does MatchCreatorTables carry
// SDB-resolvable match-type names?
const fs = require('fs');
const path = require('path');
const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');
const sdb = indexRecords(fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb'));

const ids = [262466, 263094, 263109, 262464];
const needles = ids.map(i => '"u32": ' + i + ',');
const hits = new Map();

function walk(dir, cb) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, cb);
    else if (e.name.endsWith('.json')) cb(p);
  }
}
walk(ROOT, (p) => {
  let t;
  try { t = fs.readFileSync(p, 'utf8'); } catch (e) { return; }
  for (let i = 0; i < needles.length; i++) {
    if (t.includes(needles[i])) {
      if (!hits.has(ids[i])) hits.set(ids[i], new Set());
      hits.get(ids[i]).add(path.relative(ROOT, p).split('\\').join('/'));
    }
  }
});
console.log('occurrences of the four MatchTypeGroup ids:');
for (const id of ids) {
  const s = hits.get(id) || new Set();
  console.log('  ' + id + ': ' + s.size + ' file(s)');
  for (const f of s) console.log('      ' + f);
}

// MatchCreatorTables SDB-resolvable texts
function findReport(rel) {
  for (const part of fs.readdirSync(ROOT)) {
    const p = path.join(ROOT, part, rel);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
const mPath = findReport('MatchCreator/MatchCreatorTables.json');
if (mPath) {
  const ro = JSON.parse(fs.readFileSync(mPath, 'utf8')).reader_output;
  const texts = new Map();
  for (const t of ro.tables) for (const f of t.fields) {
    if (f.present === false) continue;
    if (typeof f.u32 !== 'number') continue;
    const r = sdb.get(f.u32 >>> 0);
    if (r && r.text && r.text.trim()) texts.set(r.text, (texts.get(r.text) || 0) + 1);
  }
  console.log('\nMatchCreatorTables: distinct SDB texts = ' + texts.size);
  const list = [...texts.entries()].sort((a, b) => b[1] - a[1]);
  for (const [t, n] of list.slice(0, 40)) console.log('  ' + n + 'x ' + JSON.stringify(t.slice(0, 60)));
} else {
  console.log('\nMatchCreatorTables report not found');
}
