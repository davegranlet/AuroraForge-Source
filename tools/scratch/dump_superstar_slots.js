'use strict';
// Dump Particle/Superstar/<id>.jsfb slot lists: slot id -> pkfx path.
// Uses the decoded reports so no re-decode is needed.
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

const file = process.argv[2];
if (!file) { console.error('usage: node dump_superstar_slots.js <Superstar/0107.json>'); process.exit(2); }
const p = findReport(file);
if (!p) { console.error('not found:', file); process.exit(1); }
const ro = JSON.parse(fs.readFileSync(p, 'utf8')).reader_output;
const byOff = new Map(ro.tables.map(t => [t.offset, t]));
const table = (o) => byOff.get(o) || null;
const field = (t, id) => t && t.fields.find(f => f.id === id && f.present !== false) || null;
const u64hex = (f) => (f && f.bytes && f.bytes.length >= 16) ? Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex') : null;
const vecTargets = (f) => (f && f.ref && f.ref.kind === 'vector' && f.ref.targets) ? f.ref.targets : [];

console.log('file:', p.split('outputs' + path.sep)[1].split(path.sep).join('/'), 'bytes', ro.bytes, 'tables', ro.tableCount);
const root = table(ro.rootOffset);
for (const f of root.fields) {
  if (f.present === false) continue;
  console.log('  root f' + f.id + ': ' + (f.ref ? f.ref.kind + (f.ref.kind === 'vector' ? ' n=' + f.ref.count : '') : 'scalar u32=' + f.u32));
}

// Entries are a vector of tables; each entry carries a slot id and an effect ref.
const entries = vecTargets(field(root, 0));
console.log('\nentries:', entries.length);
const rows = [];
for (const off of entries) {
  const t = table(off);
  if (!t) continue;
  const vals = {};
  for (const f of t.fields) {
    if (f.present === false) continue;
    if (f.ref && f.ref.kind === 'string') vals['f' + f.id] = f.ref.value;
    else if (f.ref && f.ref.kind === 'table') {
      const inner = table(f.ref.target);
      const h = inner ? u64hex(field(inner, 0)) : null;
      vals['f' + f.id] = h ? (DICT[h] || ('#' + h)) : ('table@' + f.ref.target);
    } else vals['f' + f.id] = f.u32;
  }
  rows.push(vals);
}
for (const r of rows) console.log(JSON.stringify(r));
