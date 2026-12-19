'use strict';
// Resolve the small match-type name ids and inspect MatchCreatorTables for the
// selectable match-type list.
const fs = require('fs');
const path = require('path');
const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');
const sdb = indexRecords(fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb'));

function findReport(rel) {
  for (const part of fs.readdirSync(ROOT)) {
    const p = path.join(ROOT, part, rel);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
function load(rel) {
  const p = findReport(rel);
  if (!p) return null;
  const ro = JSON.parse(fs.readFileSync(p, 'utf8')).reader_output;
  return { ro, byOff: new Map(ro.tables.map(t => [t.offset, t])) };
}

const g = load('Gameplay/MatchTypes/MatchTypeGroup.json');
const t = g.byOff.get(31592);
const vec = t.fields.find(f => f.id === 0 && f.present !== false);
const out = [];
for (const off of vec.ref.targets) {
  const row = g.byOff.get(off);
  const id = row.fields.find(f => f.id === 0).u32;
  const rec = sdb.get(id >>> 0);
  out.push({ offset: off, id, text: rec ? rec.text : null });
}
console.log('MatchTypeGroup root f1 entries:', out.length);
for (const o of out) console.log('  @' + o.offset + '  id=' + o.id + '  SDB=' + JSON.stringify(o.text));

const m = load('MatchCreator/MatchCreatorTables.json');
if (m) {
  console.log('\n=== MatchCreatorTables  bytes ' + m.ro.bytes + ' tables ' + m.ro.tableCount);
  const root = m.byOff.get(m.ro.rootOffset);
  for (const f of root.fields) {
    if (f.present === false) continue;
    let d = 'root f' + f.id + ': ';
    if (f.ref && f.ref.kind === 'vector') d += 'vector n=' + f.ref.count;
    else if (f.ref && f.ref.kind === 'table') d += 'table@' + f.ref.target;
    else if (f.ref && f.ref.kind === 'string') d += JSON.stringify(f.ref.value);
    else d += 'u32=' + f.u32;
    console.log('  ' + d);
  }
  // sample any vector whose rows carry an SDB-resolvable id
  for (const f of root.fields) {
    if (f.present === false || !f.ref || f.ref.kind !== 'vector' || !f.ref.targets) continue;
    console.log('  -- f' + f.id + ' sample:');
    for (const off of f.ref.targets.slice(0, 3)) {
      const row = m.byOff.get(off);
      if (!row) continue;
      const parts = [];
      for (const x of row.fields) {
        if (x.present === false) continue;
        if (x.ref && x.ref.kind === 'string') parts.push('f' + x.id + '=' + JSON.stringify(x.ref.value));
        else {
          const rec = sdb.get((x.u32 >>> 0));
          parts.push('f' + x.id + '=' + x.u32 + (rec && rec.text ? ' SDB=' + JSON.stringify(rec.text.slice(0, 40)) : ''));
        }
      }
      console.log('     ' + parts.join('  '));
    }
  }
} else {
  console.log('\nMatchCreatorTables report not found');
}
