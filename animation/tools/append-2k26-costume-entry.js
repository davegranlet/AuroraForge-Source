'use strict';

// Aurora-owned scalar CostumesTable appender. Schema widths are corroborated
// by the 2K26 generated Costume model and extracted stock rows.
const fs = require('node:fs');
const lib = require('./jsfb-append-lib');
const FIELDS = Object.freeze({ linkId: [0, 4], wrestlerId: [1, 2], attireNum: [2, 2], unk1: [3, 1] });

function locate(buffer) {
  const { root } = lib.readHeader(buffer, 'Cost');
  return { root, vector: lib.readVector(buffer, lib.followChain(buffer, root, [0])) };
}

function readRows(buffer) {
  return locate(buffer).vector.tables.map((at, rowIndex) => {
    const table = lib.tableAt(buffer, at);
    if (!table) throw new Error(`Invalid Costume row ${rowIndex}`);
    if (table.fields.some(f => f.field > 3)) throw new Error('Unsupported Costume schema: additional fields');
    const values = { rowIndex };
    for (const [name, [index, width]] of Object.entries(FIELDS)) {
      const field = lib.fieldByIndex(table, index);
      if (field && field.size < width) throw new Error(`Costume ${name} has an invalid width`);
      values[name] = field ? buffer.readUIntLE(field.at, width) : 0;
    }
    return values;
  });
}

function uint(value, width, name) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 2 ** (width * 8) - 1) {
    throw new Error(`${name} must be an unsigned ${width * 8}-bit number`);
  }
  return value;
}

function appendCostumeEntry(input, options = {}) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const values = {
    linkId: uint(options.linkId, 4, 'linkId'),
    wrestlerId: uint(options.wrestlerId, 2, 'wrestlerId'),
    attireNum: uint(options.attireNum, 2, 'attireNum'),
    unk1: 1,
  };
  if (values.attireNum < 1 || values.attireNum > 25) throw new Error('attireNum must be an alternate slot from 1 to 25');
  const rows = readRows(source);
  if (rows.some(r => r.linkId === values.linkId)) throw new Error(`Costume link ID ${values.linkId} already exists`);
  if (rows.some(r => r.wrestlerId === values.wrestlerId && r.attireNum === values.attireNum)) throw new Error('Costume wrestler/attire slot already exists');
  const { root, vector } = locate(source);
  const refs = [...lib.collectSlots(source, vector), ...lib.collectSoffs(source, vector.tables), ...lib.collectRootSoff(source, root)];
  // New scalar row followed by its vtable. Row at an aligned address; every
  // field is explicitly present, including zero-valued scalars.
  const padding = (4 - ((source.length + 4) % 4)) % 4;
  const chunk = Buffer.alloc(padding + 28);
  const at = padding;
  chunk.writeInt32LE(-16, at);
  chunk.writeUInt32LE(values.linkId, at + 4);
  chunk.writeUInt16LE(values.wrestlerId, at + 8);
  chunk.writeUInt16LE(values.attireNum, at + 10);
  chunk.writeUInt8(1, at + 12);
  [12, 16, 4, 8, 10, 12].forEach((v, i) => chunk.writeUInt16LE(v, at + 16 + i * 2));
  const res = lib.spliceAppend(source, vector, chunk, refs);
  res.buffer.writeUInt32LE(res.newTablePos + padding - res.newSlotPos, res.newSlotPos);
  lib.verifyRefs(source, res.buffer, refs, res.insertAt, 4);
  const after = readRows(res.buffer);
  const afterVector = locate(res.buffer).vector;
  if (after.length !== rows.length + 1) throw new Error('Costume append row count failed');
  for (let i = 0; i < rows.length; i++) {
    if (JSON.stringify(rows[i]) !== JSON.stringify(after[i])) throw new Error(`Costume row ${i} changed`);
    const old = lib.tableAt(source, vector.tables[i]);
    const next = lib.tableAt(res.buffer, afterVector.tables[i]);
    if (!source.subarray(old.table + 4, old.table + old.osize).equals(res.buffer.subarray(next.table + 4, next.table + next.osize))) throw new Error(`Costume row ${i} body changed`);
  }
  const added = after.at(-1);
  for (const key of Object.keys(values)) if (added[key] !== values[key]) throw new Error(`Costume ${key} failed reopen`);
  return res.buffer;
}

module.exports = { FIELDS, locate, readRows, appendCostumeEntry };
