const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const u32 = (b, a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (b, o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };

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

function readField(b, f) {
  if (f.size === 1) return b.readUInt8(f.at);
  if (f.size === 2) return b.readUInt16LE(f.at);
  if (f.size === 4) return b.readUInt32LE(f.at);
  return null;
}

// referees: collect every 1-2 byte value and every 4-byte value under 2000 as candidate ids
const ref = fs.readFileSync(ROOT + '/Roster/RefereeSelect.jsfb');
const refRows = rowsOf(ref);
const refIds = new Set();
for (const row of refRows) {
  for (const f of row.fields) {
    const v = readField(ref, f);
    if (v !== null && v > 0 && v < 2000) refIds.add(v);
  }
}
console.log('referee rows', refRows.length, 'candidate ids', refIds.size);
console.log('sample ids', [...refIds].slice(0, 20).join(', '));

// profile rows
const prof = fs.readFileSync(ROOT + '/Roster/CharProfileTable.jsfb');
const profRows = rowsOf(prof);
console.log('profile rows', profRows.length);

// find the wrestler id field: a u16 that is distinct across rows
const idCandidates = new Map();
for (const row of profRows) {
  for (const f of row.fields) {
    if (f.size !== 2) continue;
    if (!idCandidates.has(f.field)) idCandidates.set(f.field, new Set());
    idCandidates.get(f.field).add(readField(prof, f));
  }
}
for (const [field, values] of idCandidates) {
  if (values.size > profRows.length * 0.8) console.log('u16 field', field, 'distinct', values.size, '-> likely id');
}

// For each row, take the u16 field with the most distinct values as the id; check u8 fields against referee set
let idField = null;
let bestDistinct = 0;
for (const [field, values] of idCandidates) if (values.size > bestDistinct) { bestDistinct = values.size; idField = field; }
console.log('id field chosen', idField, 'distinct', bestDistinct);

const u8Fields = new Map();
for (const row of profRows) {
  const idf = row.fields.find((f) => f.field === idField);
  if (!idf) continue;
  const id = readField(prof, idf);
  for (const f of row.fields) {
    if (f.size !== 1) continue;
    if (!u8Fields.has(f.field)) u8Fields.set(f.field, new Map());
    const m = u8Fields.get(f.field);
    if (!m.has(id)) m.set(id, readField(prof, f));
  }
}

for (const [field, byId] of u8Fields) {
  const refValues = new Set();
  for (const [id, v] of byId) if (refIds.has(id)) refValues.add(v);
  const allValues = new Set(byId.values());
  if (refValues.size === 1 && allValues.size > 1 && byId.size > 100) {
    const v = [...refValues][0];
    let same = 0, other = 0;
    for (const [, value] of byId) { if (value === v) same += 1; else other += 1; }
    console.log('u8 field', field, 'referee value', v, 'rows with it', same, 'others', other);
  }
}
