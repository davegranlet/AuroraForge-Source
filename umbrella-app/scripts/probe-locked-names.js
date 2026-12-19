const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');
const sdbReader = require('C:/nt100-codebasemain/animation/tools/sdb-2k26');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const u32 = (b, a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (b, o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };
const read = (b, f) => (f.size === 1 ? b.readUInt8(f.at) : f.size === 2 ? b.readUInt16LE(f.at) : f.size === 4 ? b.readUInt32LE(f.at) : null);

const sdbBuf = fs.readFileSync(ROOT + '/Sdb/ENG.sdb');
const ix = sdbReader.indexRecords(sdbBuf);
const nameOf = (id) => { const r = ix.get(id); return r && r.text ? r.text : null; };

// names by id from EntranceListData
const ent = fs.readFileSync(ROOT + '/Entrances/EntranceListData.jsfb');
const entRoot = T(ent, lib.readHeader(ent).root);
const nameById = new Map();
for (const rf of entRoot.fields) {
  const child = T(ent, rf.at + u32(ent, rf.at));
  if (!child) continue;
  let vec = null;
  for (const cf of child.fields) {
    const t = cf.at + u32(ent, cf.at);
    const c = u32(ent, t);
    if (!c || c > 200000) continue;
    const r0 = u32(ent, t + 4);
    if (r0 === null || !T(ent, t + 4 + r0)) continue;
    vec = { at: t, count: c }; break;
  }
  if (!vec) continue;
  for (let i = 0; i < vec.count; i += 1) {
    const at = vec.at + 4 + i * 4;
    const row = T(ent, at + u32(ent, at));
    if (!row) continue;
    const idf = row.fields.find((f) => f.field === 0 && f.size === 4);
    if (!idf) continue;
    const nf = row.fields.find((f) => (f.field === 2 || f.field === 1) && f.size === 4);
    if (!nf) continue;
    const text = nameOf(read(ent, nf));
    if (text && !nameById.has(read(ent, idf))) nameById.set(read(ent, idf), text);
  }
}

// profile locked rows
const b = fs.readFileSync(ROOT + '/Roster/CharProfileTable.jsfb');
const root = T(b, lib.readHeader(b).root);
const f0 = root.fields[0];
const t0 = T(b, f0.at + u32(b, f0.at));
const vec = t0 ? (t0.fields[0].at + u32(b, t0.fields[0].at)) : (f0.at + u32(b, f0.at));
const n = u32(b, vec);
const locked = [];
for (let i = 0; i < n; i += 1) {
  const at = vec + 4 + i * 4;
  const row = T(b, at + u32(b, at));
  if (!row) continue;
  const idf = row.fields.find((f) => f.field === 0 && f.size === 2);
  const pf = row.fields.find((f) => f.field === 1 && f.size === 4);
  if (!idf || !pf) continue;
  const sub = T(b, pf.at + u32(b, pf.at));
  if (!sub) continue;
  const tf = sub.fields.find((f) => f.field === 13 && f.size === 1);
  if (tf) continue;
  locked.push(read(b, idf));
}
const named = locked.filter((id) => nameById.has(id));
console.log('locked rows', locked.length, 'with an entrance name', named.length);
console.log('locked id ranges', JSON.stringify({ min: Math.min(...locked), max: Math.max(...locked), sample: locked.slice(0, 20) }));
console.log('named locked sample', named.slice(0, 40).map((id) => id + '=' + nameById.get(id)).join(' | '));
