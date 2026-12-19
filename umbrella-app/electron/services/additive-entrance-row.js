'use strict';
// Append one scalar row to a chosen entrance-list section while preserving every
// original byte of the source graph at a shifted base. Derived from the
// owner-verified section-8 clone used for the 2K19 Dolph Ziggler conversion.
const fs = require('fs');

const [source, output, sectionArg, entryArg, cloneArg, nameArg] = process.argv.slice(2);
if (!source || !output) throw new Error('usage: node append-entrance-row.js <in> <out> <section> <entryId> <cloneId> <nameString>');
const sectionWanted = Number(sectionArg), entryId = Number(entryArg), cloneId = Number(cloneArg), nameString = Number(nameArg);
if (![sectionWanted, entryId, cloneId, nameString].every(Number.isSafeInteger)) throw new Error('arguments must be integers');
if (sectionWanted < 0 || sectionWanted > 8) throw new Error('section must be 0..8');

const b = fs.readFileSync(source);
if (b.toString('ascii', 4, 8) !== 'Entr') throw new Error('input is not EntranceListData.jsfb');
const u16 = (o) => b.readUInt16LE(o), u32 = (o) => b.readUInt32LE(o), i32 = (o) => b.readInt32LE(o);
function field(table, id) { const vtable = table - i32(table), slot = vtable + 4 + id * 2; if (slot + 2 > vtable + u16(vtable)) return null; const relative = u16(slot); return relative ? table + relative : null; }
function target(table, id) { const at = field(table, id); if (at === null) throw new Error(`missing field ${id} at ${table}`); return at + u32(at); }
const root = u32(0);
const oldVector = target(target(root, sectionWanted), 0);
const count = u32(oldVector);
const tables = Array.from({ length: count }, (_, index) => { const slot = oldVector + 4 + index * 4; return slot + u32(slot); });
if (tables.some((table) => u16(field(table, 0)) === entryId)) throw new Error(`entry ${entryId} already exists in section ${sectionWanted}`);
const clone = tables.find((table) => u16(field(table, 0)) === cloneId);
if (!clone) throw new Error(`clone ${cloneId} not found in section ${sectionWanted}`);

const cloneVtable = clone - i32(clone), cloneVtableBytes = u16(cloneVtable), cloneTableBytes = u16(cloneVtable + 2);
const rootVtable = 8, newRoot = 32, wrapperVtable = 72, wrapper = 80, vector = 88;
const recordVtable = vector + 4 + (count + 1) * 4;
const record = (recordVtable + cloneVtableBytes + 7) & ~7;
const shift = (record + cloneTableBytes + 7) & ~7;
const out = Buffer.alloc(shift + b.length);
b.copy(out, shift);
out.writeUInt32LE(newRoot, 0); out.write('Entr', 4, 4, 'ascii');
out.writeUInt16LE(22, rootVtable); out.writeUInt16LE(40, rootVtable + 2); out.writeInt32LE(newRoot - rootVtable, newRoot);
for (let id = 0; id < 9; id++) {
  out.writeUInt16LE(4 + id * 4, rootVtable + 4 + id * 2);
  const at = newRoot + 4 + id * 4;
  const to = id === sectionWanted ? wrapper : target(root, id) + shift;
  out.writeUInt32LE(to - at, at);
}
out.writeUInt16LE(6, wrapperVtable); out.writeUInt16LE(8, wrapperVtable + 2); out.writeUInt16LE(4, wrapperVtable + 4);
out.writeInt32LE(wrapper - wrapperVtable, wrapper); out.writeUInt32LE(vector - (wrapper + 4), wrapper + 4);
out.writeUInt32LE(count + 1, vector);
tables.concat([null]).forEach((table, index) => { const at = vector + 4 + index * 4; out.writeUInt32LE((table === null ? record : table + shift) - at, at); });
b.copy(out, recordVtable, cloneVtable, cloneVtable + cloneVtableBytes);
b.copy(out, record, clone, clone + cloneTableBytes);
out.writeInt32LE(record - recordVtable, record);
const idField = field(clone, 0), nameField = field(clone, 2);
out.writeUInt16LE(entryId, record + (idField - clone));
out.writeUInt32LE(nameString, record + (nameField - clone));
if (!out.subarray(shift).equals(b)) throw new Error('original graph failed byte-preservation check');
for (let index = 0; index < tables.length; index++) {
  const at = vector + 4 + index * 4;
  if (at + out.readUInt32LE(at) !== tables[index] + shift) throw new Error(`existing slot ${index} changed`);
}
const newVtable = record - out.readInt32LE(record);
const nameCheck = out.readUInt32LE(record + (nameField - clone));
if (out.readUInt16LE(record + (idField - clone)) !== entryId || nameCheck !== nameString) throw new Error('new row fields did not apply');
fs.writeFileSync(output, out, { flag: 'wx' });
console.log(JSON.stringify({ output, section: sectionWanted, entryId, cloneId, nameString, sourceBytes: b.length, bytes: out.length, shift, countBefore: count, countAfter: count + 1 }, null, 2));
