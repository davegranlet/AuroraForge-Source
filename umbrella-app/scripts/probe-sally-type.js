const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const u32 = (b, a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (b, o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };
const read = (b, f) => (f.size === 1 ? b.readUInt8(f.at) : f.size === 2 ? b.readUInt16LE(f.at) : f.size === 4 ? b.readUInt32LE(f.at) : null);
const NAME_ID = 2164979267;

const ent = fs.readFileSync(ROOT + '/Entrances/EntranceListData.jsfb');
const root = T(ent, lib.readHeader(ent).root);
const rf = root.fields[8];
const child = T(ent, rf.at + u32(ent, rf.at));
let vec = null;
for (const cf of child.fields) {
  const t = cf.at + u32(ent, cf.at);
  const c = u32(ent, t);
  if (!c || c > 200000) continue;
  const r0 = u32(ent, t + 4);
  if (r0 === null || !T(ent, t + 4 + r0)) continue;
  vec = { at: t, count: c }; break;
}
console.log('section 8 rows', vec.count);
let targetId = null;
for (let i = 0; i < vec.count; i += 1) {
  const at = vec.at + 4 + i * 4;
  const row = T(ent, at + u32(ent, at));
  if (!row) continue;
  const nf = row.fields.find((f) => f.field === 1 && f.size === 4);
  if (!nf) continue;
  if (read(ent, nf) !== NAME_ID) continue;
  console.log('row', i, JSON.stringify(row.fields.map((f) => ({ f: f.field, w: f.size, v: read(ent, f) }))));
  const idf = row.fields.find((f) => f.field === 0);
  if (idf) targetId = read(ent, idf);
}
console.log('sally wrestler id', targetId);

// profile type
const prof = fs.readFileSync(ROOT + '/Roster/CharProfileTable.jsfb');
const proot = T(prof, lib.readHeader(prof).root);
const f0 = proot.fields[0];
const t0 = T(prof, f0.at + u32(prof, f0.at));
const pvec = t0 ? (t0.fields[0].at + u32(prof, t0.fields[0].at)) : (f0.at + u32(prof, f0.at));
const n = u32(prof, pvec);
for (let i = 0; i < n; i += 1) {
  const at = pvec + 4 + i * 4;
  const row = T(prof, at + u32(prof, at));
  if (!row) continue;
  const idf = row.fields.find((f) => f.field === 0 && f.size === 2);
  if (!idf) continue;
  const id = read(prof, idf);
  if (id !== targetId) continue;
  const pf = row.fields.find((f) => f.field === 1 && f.size === 4);
  const sub = pf ? T(prof, pf.at + u32(prof, pf.at)) : null;
  const tf = sub ? sub.fields.find((f) => f.field === 1 && f.size === 1) : null;
  console.log('profile row', id, 'type', tf ? read(prof, tf) : null, 'table', row.table);
}
