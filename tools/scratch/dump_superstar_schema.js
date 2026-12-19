'use strict';
// Full schema dump of one Superstar slot-list entry, including nested tables.
const fs = require('fs');
const path = require('path');
const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';
const DICT = JSON.parse(fs.readFileSync('C:/nt100-codebasemain/umbrella-app/app/data/cak-known-paths.json', 'utf8'));

function findReport(rel) {
  for (const part of fs.readdirSync(ROOT)) {
    const p = path.join(ROOT, part, rel);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
const p = findReport(process.argv[2] || 'Particle/Superstar/0107.json');
const ro = JSON.parse(fs.readFileSync(p, 'utf8')).reader_output;
const byOff = new Map(ro.tables.map(t => [t.offset, t]));
const table = o => byOff.get(o) || null;

function show(off, depth, maxDepth) {
  const t = table(off);
  const pad = '  '.repeat(depth);
  if (!t) { console.log(pad + 'table@' + off + ' (not walked)'); return; }
  console.log(pad + 'table@' + off + ' vt=' + t.vtableBytes + ' os=' + t.objectBytes + ' fields=' + t.fields.length);
  for (const f of t.fields) {
    if (f.present === false) { console.log(pad + '  f' + f.id + ': -'); continue; }
    let desc = 'u32=' + f.u32 + ' i32=' + f.i32;
    if (f.ref) {
      if (f.ref.kind === 'string') desc += ' str=' + JSON.stringify(f.ref.value);
      else if (f.ref.kind === 'vector') { desc += ' vec n=' + f.ref.count + ' t=' + f.ref.tables + ' s=' + f.ref.strings; }
      else desc += ' -> table@' + f.ref.target;
    }
    const hex = f.bytes || '';
    console.log(pad + '  f' + f.id + ': ' + desc + '  bytes=' + (hex.match(/../g) || []).join(' '));
    if (f.ref && f.ref.kind === 'table' && depth < maxDepth) show(f.ref.target, depth + 1, maxDepth);
  }
}

const root = table(ro.rootOffset);
console.log('root table@' + ro.rootOffset);
for (const f of root.fields) {
  if (f.present === false) continue;
  console.log('  f' + f.id + ': ' + (f.ref ? f.ref.kind + (f.ref.kind === 'vector' ? ' n=' + f.ref.count : ' @' + f.ref.target) : 'u32=' + f.u32));
}
const vec = root.fields.find(f => f.id === 0 && f.present !== false);
const targets = (vec.ref && vec.ref.targets) || [];
console.log('\nfirst 2 entries in full:');
for (const off of targets.slice(0, 2)) show(off, 1, 4);
