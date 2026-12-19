'use strict';
// Read-only: structure of the real match-type table(s).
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
const u64 = f => (f && f.bytes && f.bytes.length >= 16) ? Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex') : null;

for (const rel of ['Gameplay/MatchTypes/MatchTypeGroup.json']) {
  const p = findReport(rel);
  console.log('=== ' + rel + ' -> ' + (p ? 'found' : 'MISSING'));
  if (!p) continue;
  const ro = JSON.parse(fs.readFileSync(p, 'utf8')).reader_output;
  console.log('bytes ' + ro.bytes + ' ident ' + ro.identifier + ' tables ' + ro.tableCount + ' truncated ' + ro.truncated);
  const byOff = new Map(ro.tables.map(t => [t.offset, t]));
  const root = byOff.get(ro.rootOffset);
  console.log('root fields:');
  for (const f of root.fields) {
    if (f.present === false) { console.log('  f' + f.id + ': -'); continue; }
    let d = 'f' + f.id + ': ';
    if (f.ref && f.ref.kind === 'vector') d += 'vector n=' + f.ref.count + ' tables=' + f.ref.tables + ' strings=' + f.ref.strings;
    else if (f.ref && f.ref.kind === 'table') d += 'table@' + f.ref.target;
    else if (f.ref && f.ref.kind === 'string') d += JSON.stringify(f.ref.value);
    else d += 'u32=' + f.u32;
    console.log('  ' + d);
  }
  // sample the first few rows of every root vector
  for (const f of root.fields) {
    if (f.present === false || !f.ref || f.ref.kind !== 'vector' || !f.ref.targets) continue;
    console.log('\n--- f' + f.id + ' vector, first 6 rows ---');
    for (const off of f.ref.targets.slice(0, 6)) {
      const t = byOff.get(off);
      if (!t) { console.log('  @' + off + ' (not walked)'); continue; }
      const parts = [];
      for (const g of t.fields) {
        if (g.present === false) continue;
        let d = 'f' + g.id + '=';
        if (g.ref && g.ref.kind === 'string') d += JSON.stringify(g.ref.value);
        else if (g.ref && g.ref.kind === 'vector') d += 'v(' + g.ref.count + ')';
        else if (g.ref && g.ref.kind === 'table') d += '@' + g.ref.target;
        else {
          d += String(g.u32);
          const rec = sdb.get(g.u32 >>> 0);
          if (rec && rec.text && rec.text.trim()) d += ' SDB=' + JSON.stringify(rec.text);
        }
        parts.push(d);
      }
      console.log('  @' + off + '  ' + parts.join('  '));
    }
  }
}
