const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');
const sdbReader = require('C:/nt100-codebasemain/animation/tools/sdb-2k26');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const u32 = (b, a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (b, o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };
const read = (b, f) => (f.size === 1 ? b.readUInt8(f.at) : f.size === 2 ? b.readUInt16LE(f.at) : f.size === 4 ? b.readUInt32LE(f.at) : null);

// 1. find the string
const sdbBuf = fs.readFileSync(ROOT + '/Sdb/ENG.sdb');
const ix = sdbReader.indexRecords(sdbBuf);
const count = sdbBuf.readUInt32LE(4);
const matches = [];
for (let i = 0; i < count; i += 1) {
  const id = sdbBuf.readUInt32LE(8 + i * 12 + 8);
  const row = ix.get(id);
  if (!row || !row.text) continue;
  if (/psych?o\s*sally|sally/i.test(row.text)) matches.push({ id: id >>> 0, text: row.text.slice(0, 60) });
}
console.log('sdb matches', JSON.stringify(matches.slice(0, 10)));

// 2. find the wrestler id referencing those name ids
const nameIds = new Set(matches.map((m) => m.id));
const ent = fs.readFileSync(ROOT + '/Entrances/EntranceListData.jsfb');
const entRoot = T(ent, lib.readHeader(ent).root);
const found = [];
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
    const nf = row.fields.find((f) => f.field === 2 && f.size === 4);
    if (!nf) continue;
    const nameId = read(ent, nf);
    if (nameIds.has(nameId) && idf) found.push({ section: rf.field, id: read(ent, idf), nameId });
  }
}
console.log('entrance rows referencing that name', JSON.stringify(found));

// 3. profile type for those ids
const prof = fs.readFileSync(ROOT + '/Roster/CharProfileTable.jsfb');
const root = T(prof, lib.readHeader(prof).root);
const f0 = root.fields[0];
const t0 = T(prof, f0.at + u32(prof, f0.at));
const vec = t0 ? (t0.fields[0].at + u32(prof, t0.fields[0].at)) : (f0.at + u32(prof, f0.at));
const n = u32(prof, vec);
const wanted = new Set(found.map((f) => f.id));
for (let i = 0; i < n; i += 1) {
  const at = vec + 4 + i * 4;
  const row = T(prof, at + u32(prof, at));
  if (!row) continue;
  const idf = row.fields.find((f) => f.field === 0 && f.size === 2);
  if (!idf) continue;
  const id = read(prof, idf);
  if (!wanted.has(id)) continue;
  const pf = row.fields.find((f) => f.field === 1 && f.size === 4);
  const sub = pf ? T(prof, pf.at + u32(prof, pf.at)) : null;
  const tf = sub ? sub.fields.find((f) => f.field === 1 && f.size === 1) : null;
  console.log('profile id', id, 'type', tf ? read(prof, tf) : null, 'table', row.table, sub ? sub.table : null);
}
