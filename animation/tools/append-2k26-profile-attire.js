'use strict';

// Append a scalar Attires row by relocating only the selected attire vector.
// All seven values are explicit: unknown fields are not assigned invented defaults.
const fs = require('node:fs');
const lib = require('./jsfb-append-lib');
const FIELDS = Object.freeze({ nameSdbId: [0, 4, 4], unc2: [1, 8, 8], unc3: [2, 1, 16], emptyField4: [3, 1, 17], attireId: [4, 1, 18], linkId: [5, 4, 20], renderHash: [6, 8, 24] });

function field(table, index, width) {
  const f = table && lib.fieldByIndex(table, index);
  if (!f || f.size < width) throw new Error(`Missing or invalid field ${index}`);
  return f;
}

function profiles(buffer) {
  const { root } = lib.readHeader(buffer, 'Char');
  const vector = lib.readVector(buffer, lib.followChain(buffer, root, [0]));
  return vector.tables.map(at => {
    const outer = lib.tableAt(buffer, at);
    const id = buffer.readUInt16LE(field(outer, 0, 2).at);
    const ptr = field(outer, 1, 4).at;
    const child = lib.tableAt(buffer, ptr + buffer.readUInt32LE(ptr));
    const attireField = field(child, 4, 4).at;
    const attireVector = lib.readVector(buffer, attireField + buffer.readUInt32LE(attireField));
    return { id, child: child.table, attireField, attireVector };
  });
}

function readAttire(buffer, at) {
  const table = lib.tableAt(buffer, at);
  if (!table || table.fields.some(f => f.field > 6)) throw new Error('Unsupported Attires schema');
  const values = {};
  for (const [name, [index, width]] of Object.entries(FIELDS)) {
    const f = lib.fieldByIndex(table, index);
    if (f && f.size < width) throw new Error(`Invalid Attires ${name} width`);
    values[name] = width === 8 ? (f ? buffer.readBigUInt64LE(f.at) : 0n).toString() : (f ? buffer.readUIntLE(f.at, width) : 0);
  }
  return values;
}

function readProfileAttires(buffer, wrestlerId) {
  const matches = profiles(buffer).filter(p => p.id === wrestlerId);
  if (matches.length !== 1) throw new Error('Wrestler profile must resolve uniquely');
  return matches[0].attireVector.tables.map(at => readAttire(buffer, at));
}

function appendProfileAttire(input, { wrestlerId, values } = {}) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  if (!Number.isInteger(wrestlerId) || wrestlerId < 0 || wrestlerId > 65535) throw new Error('wrestlerId must fit u16');
  if (!values || Object.keys(values).some(k => !FIELDS[k])) throw new Error('Supply only supported Attires fields');
  const encoded = {};
  for (const [name, [, width]] of Object.entries(FIELDS)) {
    if (values[name] === undefined) throw new Error(`Explicit ${name} required`);
    if (values[name] === null) { encoded[name] = null; continue; }
    if (width === 8) {
      if (!['string', 'bigint'].includes(typeof values[name])) throw new Error(`${name} requires an integer-safe string or BigInt`);
      try { encoded[name] = BigInt(values[name]); } catch { throw new Error(`Invalid ${name}`); }
      if (encoded[name] < 0n || encoded[name] > 0xffffffffffffffffn) throw new Error(`${name} outside u64`);
    } else {
      encoded[name] = values[name];
      if (typeof encoded[name] !== 'number' || !Number.isInteger(encoded[name]) || encoded[name] < 0 || encoded[name] >= 2 ** (width * 8)) throw new Error(`${name} outside u${width * 8}`);
    }
  }
  const all = profiles(source), matches = all.filter(p => p.id === wrestlerId);
  if (matches.length !== 1) throw new Error('Wrestler profile must resolve uniquely');
  const selected = matches[0];
  if (all.some(p => p !== selected && p.child === selected.child)) throw new Error('Shared profile child requires separate graph cloning');
  for (const p of all) {
    for (const at of p.attireVector.tables) if (readAttire(source, at).linkId === encoded.linkId) throw new Error('Profile attire link ID already exists');
  }
  const vectorAt = (source.length + 3) & ~3;
  const count = selected.attireVector.count + 1;
  let cursor = vectorAt + 4 + count * 4;
  const copies = selected.attireVector.tables.map(at => {
    const t = lib.tableAt(source, at);
    cursor += ((at % 8) - (cursor % 8) + 8) % 8;
    const rowAt = cursor;
    cursor += t.osize;
    if (cursor % 2) cursor++;
    const vtableAt = cursor;
    cursor += t.vsize;
    return { t, rowAt, vtableAt };
  });
  cursor = Math.ceil(cursor / 8) * 8;
  const newAt = cursor, newVtable = newAt + 32;
  const output = Buffer.alloc(newVtable + 18);
  source.copy(output);
  output.writeUInt32LE(vectorAt - selected.attireField, selected.attireField);
  output.writeUInt32LE(count, vectorAt);
  copies.forEach(({ t, rowAt, vtableAt }, i) => {
    source.copy(output, rowAt, t.table, t.table + t.osize);
    source.copy(output, vtableAt, t.vtable, t.vtable + t.vsize);
    output.writeInt32LE(rowAt - vtableAt, rowAt);
    output.writeUInt32LE(rowAt - (vectorAt + 4 + i * 4), vectorAt + 4 + i * 4);
  });
  output.writeUInt32LE(newAt - (vectorAt + count * 4), vectorAt + count * 4);
  output.writeInt32LE(newAt - newVtable, newAt);
  output.writeUInt16LE(18, newVtable); output.writeUInt16LE(32, newVtable + 2);
  for (const [name, [index, width, offset]] of Object.entries(FIELDS)) {
    if (encoded[name] === null) continue; // optional scalar deliberately absent
    output.writeUInt16LE(offset, newVtable + 4 + index * 2);
    if (width === 8) output.writeBigUInt64LE(encoded[name], newAt + offset);
    else output.writeUIntLE(encoded[name], newAt + offset, width);
  }
  // Every original byte except the single selected vector pointer is preserved.
  const ptr = selected.attireField;
  if (!source.subarray(0, ptr).equals(output.subarray(0, ptr)) || !source.subarray(ptr + 4).equals(output.subarray(ptr + 4, source.length))) throw new Error('Unrelated source bytes changed');
  const result = readProfileAttires(output, wrestlerId);
  const before = selected.attireVector.tables.map(at => readAttire(source, at));
  if (result.length !== count || JSON.stringify(result.slice(0, -1)) !== JSON.stringify(before)) throw new Error('Existing attire list changed');
  const expected = Object.fromEntries(Object.entries(encoded).map(([k,v]) => [k, v === null ? (FIELDS[k][1] === 8 ? '0' : 0) : typeof v === 'bigint' ? v.toString() : v]));
  if (JSON.stringify(result.at(-1)) !== JSON.stringify(expected)) throw new Error('New attire failed reopen');
  const addedTable = lib.tableAt(output, newAt);
  for (const [name, [index]] of Object.entries(FIELDS)) {
    if (Boolean(lib.fieldByIndex(addedTable, index)) !== (encoded[name] !== null)) throw new Error(`New attire ${name} presence failed reopen`);
  }
  return output;
}

module.exports = { FIELDS, profiles, readAttire, readProfileAttires, appendProfileAttire };
