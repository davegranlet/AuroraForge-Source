const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');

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

const ref = fs.readFileSync(ROOT + '/Roster/RefereeSelect.jsfb');
const refRows = rowsOf(ref);
console.log('referee rows', refRows.length);
for (const row of refRows.slice(0, 3)) {
  console.log(JSON.stringify(row.fields.map((f) => ({ f: f.field, w: f.size, v: read(ref, f) }))));
}

// profile
const prof = fs.readFileSync(ROOT + '/Roster/CharProfileTable.jsfb');
const profRows = rowsOf(prof);
const ids = new Set();
const u8 = new Map();
for (const row of profRows) {
  const idf = row.fields.find((f) => f.field === 0 && f.size === 2);
  const pf = row.fields.find((f) => f.field === 1 && f.size === 4);
  if (!idf || !pf) continue;
  const id = read(prof, idf);
  const sub = T(prof, pf.at + u32(prof, pf.at));
  if (!sub) continue;
  ids.add(id);
  for (const f of sub.fields) {
    if (f.size !== 1) continue;
    if (!u8.has(f.field)) u8.set(f.field, new Map());
    u8.get(f.field).set(id, read(prof, f));
  }
}
console.log('profile ids', ids.size);

// referee ids: any 1-2 byte value in referee rows that appears in profile ids
const refIds = new Set();
for (const row of refRows) {
  for (const f of row.fields) {
    const v = read(ref, f);
    if (v !== null && ids.has(v)) refIds.add(v);
  }
}
console.log('referee ids present in profile', refIds.size, [...refIds].slice(0, 80).join(','));

for (const [field, byId] of [...u8.entries()].sort((a, c) => a[0] - c[0])) {
  let good = true;
  const values = new Set();
  for (const id of refIds) {
    if (!byId.has(id)) { good = false; break; }
    values.add(byId.get(id));
  }
  if (!good || values.size !== 1 || refIds.size < 10) continue;
  const v = [...values][0];
  let refWith = 0, otherWith = 0, others = 0;
  for (const [id, value] of byId) {
    if (refIds.has(id)) { if (value === v) refWith += 1; }
    else { others += 1; if (value === v) otherWith += 1; }
  }
  console.log('candidate u8 field', field, 'referee value', v, 'refWith', refWith, 'othersWith', otherWith + '/' + others);
}
