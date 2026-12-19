const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');
const sdbReader = require('C:/nt100-codebasemain/animation/tools/sdb-2k26');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const u32 = (b, a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (b, o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };
const read = (b, f) => (f.size === 1 ? b.readUInt8(f.at) : f.size === 2 ? b.readUInt16LE(f.at) : f.size === 4 ? b.readUInt32LE(f.at) : null);

function rowsOf(b) {
  const root = T(b, lib.readHeader(b).root);
  const f0 = root.fields[0];
  const target = f0.at + u32(b, f0.at);
  let vec = null;
  const asTable = T(b, target);
  if (asTable) {
    const cf = asTable.fields[0];
    const t = cf.at + u32(b, cf.at);
    const c = u32(b, t);
    if (c && c < 200000) vec = { at: t, count: c };
  }
  if (!vec) {
    const c = u32(b, target);
    if (c && c < 200000) vec = { at: target, count: c };
  }
  if (!vec) return [];
  const out = [];
  for (let i = 0; i < vec.count; i += 1) {
    const at = vec.at + 4 + i * 4;
    const row = T(b, at + u32(b, at));
    if (row) out.push(row);
  }
  return out;
}

// names from ENG.sdb
const sdbBuf = fs.readFileSync(ROOT + '/Sdb/ENG.sdb');
const ix = sdbReader.indexRecords(sdbBuf);
const nameOf = (id) => { const r = ix.get(id); return r && r.text ? r.text : null; };

// names by wrestler id from EntranceListData (field 0 id, field 2 name string)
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
    const nf = row.fields.find((f) => f.field === 2 && f.size === 4);
    if (!idf || !nf) continue;
    const id = read(ent, idf);
    const nameId = read(ent, nf);
    const text = nameOf(nameId);
    if (text && !nameById.has(id)) nameById.set(id, text);
  }
}
console.log('entrance names', nameById.size);

// profile types
const prof = fs.readFileSync(ROOT + '/Roster/CharProfileTable.jsfb');
const profRows = rowsOf(prof);
const byType = new Map();
for (const row of profRows) {
  const idf = row.fields.find((f) => f.field === 0 && f.size === 2);
  const pf = row.fields.find((f) => f.field === 1 && f.size === 4);
  if (!idf || !pf) continue;
  const id = read(prof, idf);
  const sub = T(prof, pf.at + u32(prof, pf.at));
  if (!sub) continue;
  const tf = sub.fields.find((f) => f.field === 1 && f.size === 1);
  if (!tf) continue;
  const t = read(prof, tf);
  if (!byType.has(t)) byType.set(t, []);
  byType.get(t).push({ id, name: nameById.get(id) || null });
}

for (const [t, rows] of [...byType.entries()].sort((a, c) => a[0] - c[0])) {
  const named = rows.filter((r) => r.name);
  console.log('\ntype', t, 'rows', rows.length, 'named', named.length);
  console.log('  ' + named.slice(0, 25).map((r) => r.id + '=' + r.name).join(' | '));
}
