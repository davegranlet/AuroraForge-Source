const fs = require('fs');
const path = require('path');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');
const sdbReader = require('C:/nt100-codebasemain/animation/tools/sdb-2k26');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const OUT = 'D:/WWE2k26-resources/demo/test/Hide/reports';
fs.mkdirSync(OUT, { recursive: true });

const u32 = (b, a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (b, o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };
const read = (b, f) => (f.size === 1 ? b.readUInt8(f.at) : f.size === 2 ? b.readUInt16LE(f.at) : f.size === 4 ? b.readUInt32LE(f.at) : f.size === 8 ? Number(b.readBigUInt64LE(f.at)) : null);

// names from ENG.sdb
const sdbBuf = fs.readFileSync(ROOT + '/Sdb/ENG.sdb');
const ix = sdbReader.indexRecords(sdbBuf);
const nameOf = (id) => { const r = ix.get(id); return r && r.text ? r.text : null; };

// id -> name from EntranceListData (any field 1/2 that resolves to a string)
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
    for (const nf of row.fields) {
      if (nf.size !== 4 || nf.field === 0) continue;
      const text = nameOf(read(ent, nf));
      if (text && !nameById.has(read(ent, idf))) { nameById.set(read(ent, idf), text); break; }
    }
  }
}

// profile table
const b = fs.readFileSync(ROOT + '/Roster/CharProfileTable.jsfb');
const root = T(b, lib.readHeader(b).root);
const f0 = root.fields[0];
const t0 = T(b, f0.at + u32(b, f0.at));
const vec = t0 ? (t0.fields[0].at + u32(b, t0.fields[0].at)) : (f0.at + u32(b, f0.at));
const n = u32(b, vec);

const rows = [];
const fieldIds = new Set();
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
  const id = read(b, idf);
  const values = {};
  for (const f of sub.fields) {
    fieldIds.add(f.field);
    values[f.field] = read(b, f);
  }
  const ownField = [7, 8, 36, 9].find((n) => values[n] !== undefined && nameOf(values[n]));
  const ownName = ownField !== undefined ? nameOf(values[ownField]) : null;
  rows.push({
    index: i,
    id,
    name: ownName || nameById.get(id) || null,
    nameSource: ownName ? ('profile f' + ownField) : (nameById.has(id) ? 'entrance' : null),
    table: row.table,
    child: sub.table,
    values
  });
}

rows.sort((a, c) => a.id - c.id);
const ids = [...fieldIds].sort((a, c) => a - c);

const csv = ['id,name,profile_table,child_table,' + ids.map((f) => 'f' + f).join(',')];
for (const row of rows) {
  csv.push([row.id, JSON.stringify(row.name || ''), row.table, row.child, ...ids.map((f) => (row.values[f] === undefined ? '' : row.values[f]))].join(','));
}
const csvPath = path.join(OUT, 'locked-characters.csv');
fs.writeFileSync(csvPath, csv.join('\n') + '\n', 'utf8');

const jsonPath = path.join(OUT, 'locked-characters.json');
fs.writeFileSync(jsonPath, JSON.stringify({
  source: ROOT + '/Roster/CharProfileTable.jsfb',
  criterion: 'child field 13 (UNLOCK/TYPE) absent',
  rows: rows.length,
  named: rows.filter((r) => r.name).length,
  fields: ids,
  characters: rows
}, null, 2), 'utf8');

console.log('rows', rows.length, 'named', rows.filter((r) => r.name).length, 'fields', ids.length);
console.log(csvPath, fs.statSync(csvPath).size);
console.log(jsonPath, fs.statSync(jsonPath).size);
console.log('first 3 data lines:');
console.log(csv.slice(0, 4).join('\n').slice(0, 900));
