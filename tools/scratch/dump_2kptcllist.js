'use strict';
// 2Kptcllist: group structure and the full Create/Event id lists.
const fs = require('fs');
const ro = JSON.parse(fs.readFileSync(
  'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs/part-06/Particle/2Kptcllist.json', 'utf8')).reader_output;
console.log('bytes', ro.bytes, 'tables', ro.tableCount);
const root = ro.tables.find(t => t.offset === ro.rootOffset);
for (const f of root.fields) {
  if (f.present === false) { console.log('f' + f.id + ': absent'); continue; }
  if (!f.ref) { console.log('f' + f.id + ': u32=' + f.u32); continue; }
  if (f.ref.kind === 'vector') {
    console.log('f' + f.id + ': vector n=' + f.ref.count + ' tables=' + f.ref.tables);
  } else if (f.ref.kind === 'string') {
    console.log('f' + f.id + ': str=' + f.ref.value);
  } else console.log('f' + f.id + ': table@' + f.ref.target);
}
const byOff = new Map(ro.tables.map(t => [t.offset, t]));
const rootVec = root.fields.filter(f => f.ref && f.ref.kind === 'vector');
for (const f of rootVec) {
  const names = [];
  for (let i = 0; i < f.ref.count; i++) {
    const slot = f.ref.target + 4 + i * 4;
    // resolve the vector element: element tables hold one string
    const raw = fs.readFileSync('D:/forge-files/tmp-full-v116-extract-fast/Particle/2Kptcllist.jsfb');
    const rel = raw.readUInt32LE(slot);
    const target = slot + rel;
    // find a table at target; take its first string field
    const t = byOff.get(target);
    let s = null;
    if (t) for (const g of t.fields) if (g.present !== false && g.ref && g.ref.kind === 'string') { s = g.ref.value; break; }
    names.push(s);
  }
  console.log('\nf' + f.id + ' (' + f.ref.count + ' entries):');
  const fams = new Map();
  for (const n of names) {
    const m = n ? n.split('@')[1] || n : '(null)';
    const fam = m.split('\\').slice(0, 2).join('\\');
    fams.set(fam, (fams.get(fam) || 0) + 1);
  }
  console.log('  families:', [...fams.entries()]);
  const sel = names.filter(n => n && /Create|Event/.test(n));
  console.log('  Create/Event entries:', sel.length);
  for (const n of sel.slice(0, 40)) console.log('     ', n);
  if (sel.length > 40) console.log('     ... +' + (sel.length - 40));
}
