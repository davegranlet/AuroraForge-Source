const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');
const sdbReader = require('C:/nt100-codebasemain/animation/tools/sdb-2k26');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const u32 = (b, a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (b, o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };
const read = (b, f) => (f.size === 1 ? b.readUInt8(f.at) : f.size === 2 ? b.readUInt16LE(f.at) : f.size === 4 ? b.readUInt32LE(f.at) : null);

const sdbBuf = fs.readFileSync(ROOT + '/Sdb/ENG.sdb');
const ix = sdbReader.indexRecords(sdbBuf);
const text = (id) => { const r = ix.get(id); return r && r.text ? r.text : null; };

// profile row 903
const b = fs.readFileSync(ROOT + '/Roster/CharProfileTable.jsfb');
const root = T(b, lib.readHeader(b).root);
const f0 = root.fields[0];
const t0 = T(b, f0.at + u32(b, f0.at));
const vec = t0 ? (t0.fields[0].at + u32(b, t0.fields[0].at)) : (f0.at + u32(b, f0.at));
const n = u32(b, vec);
for (let i = 0; i < n; i += 1) {
  const at = vec + 4 + i * 4;
  const row = T(b, at + u32(b, at));
  if (!row) continue;
  const idf = row.fields.find((f) => f.field === 0 && f.size === 2);
  if (!idf || read(b, idf) !== 903) continue;
  const pf = row.fields.find((f) => f.field === 1 && f.size === 4);
  const sub = T(b, pf.at + u32(b, pf.at));
  console.log('profile row 903 at index', i, 'table', row.table);
  console.log('  parent', JSON.stringify(row.fields.map((f) => ({ f: f.field, w: f.size, v: read(b, f) }))));
  console.log('  child ', JSON.stringify(sub.fields.map((f) => ({ f: f.field, w: f.size, v: read(b, f) }))));
  for (const f of sub.fields) {
    if (f.size !== 4) continue;
    const v = read(b, f);
    const t = text(v >>> 0);
    if (t) console.log('    f' + f.field + ' -> SDB', v, JSON.stringify(t.slice(0, 60)));
  }
}

// entrance rows for 903
const ent = fs.readFileSync(ROOT + '/Entrances/EntranceListData.jsfb');
const er = T(ent, lib.readHeader(ent).root);
for (const rf of er.fields) {
  const child = T(ent, rf.at + u32(ent, rf.at));
  if (!child) continue;
  let ev = null;
  for (const cf of child.fields) {
    const t = cf.at + u32(ent, cf.at);
    const c = u32(ent, t);
    if (!c || c > 200000) continue;
    const r0 = u32(ent, t + 4);
    if (r0 === null || !T(ent, t + 4 + r0)) continue;
    ev = { at: t, count: c }; break;
  }
  if (!ev) continue;
  for (let i = 0; i < ev.count; i += 1) {
    const at = ev.at + 4 + i * 4;
    const row = T(ent, at + u32(ent, at));
    if (!row) continue;
    const idf = row.fields.find((f) => f.field === 0 && f.size === 4);
    if (!idf || read(ent, idf) !== 903) continue;
    console.log('entrance section', rf.field, 'row', i, JSON.stringify(row.fields.map((f) => ({ f: f.field, w: f.size, v: read(ent, f) }))));
    for (const f of row.fields) {
      if (f.size !== 4) continue;
      const t = text(read(ent, f));
      if (t) console.log('   entrance f' + f.field + ' ->', JSON.stringify(t.slice(0, 60)));
    }
  }
}

// stars membership
const st = fs.readFileSync(ROOT + '/GMMode/stars.jsfb');
const sr = T(st, lib.readHeader(st).root);
const sf = sr.fields[0];
const s0 = T(st, sf.at + u32(st, sf.at));
const svec = s0 ? (s0.fields[0].at + u32(st, s0.fields[0].at)) : (sf.at + u32(st, sf.at));
const sn = u32(st, svec);
let inStars = false;
for (let i = 0; i < sn; i += 1) {
  const at = svec + 4 + i * 4;
  const row = T(st, at + u32(st, at));
  if (!row) continue;
  const f = row.fields[0];
  if (!f) continue;
  const v = f.size === 2 ? st.readUInt16LE(f.at) : st.readUInt32LE(f.at);
  if (v === 903) inStars = true;
}
console.log('903 in GMMode stars?', inStars);
