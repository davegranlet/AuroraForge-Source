'use strict';

// Clean-room appender for WWE 2K26 Arena/ArenaData.jsfb. The registry is a
// root vector of 200 wide arena records. This clones one record, appends one
// vector slot, patches the arena ID field, and verifies every old record.
// It does not decode display names, arena-definition references, or world
// placement; those are separate editor steps.

const fs = require('node:fs');
const path = require('node:path');
const lib = require('./jsfb-append-lib');

function locateRecords(buffer) {
  const { root } = lib.readHeader(buffer, 'Aren');
  const vec = lib.followChain(buffer, root, [0]);
  return lib.readVector(buffer, vec);
}

function readId(buffer, table) {
  const resolved = lib.tableAt(buffer, table);
  if (!resolved) return null;
  const field = lib.fieldByIndex(resolved, 2);
  if (!field || field.size < 2) return null;
  return { vtable: resolved.vtable, osize: resolved.osize, id: buffer.readUInt16LE(field.at) };
}

function readNameId(buffer, table) {
  const resolved = lib.tableAt(buffer, table);
  if (!resolved) return null;
  const field = lib.fieldByIndex(resolved, 0);
  if (!field || field.size < 4) return null;
  return buffer.readUInt32LE(field.at) >>> 0;
}

function findById(buffer, vecInfo, id) {
  for (let index = 0; index < vecInfo.count; index += 1) {
    const table = vecInfo.tables[index];
    if (table === null) continue;
    const record = readId(buffer, table);
    if (record && record.id === (id & 0xffff)) return { index, table, ...record };
  }
  return null;
}

function appendArenaEntry(input, options) {
  const buffer = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const { templateId, newId, nameId } = options || {};
  if (!Number.isInteger(templateId) || !Number.isInteger(newId)) {
    throw new Error('appendArenaEntry: templateId and newId are required integers');
  }
  if (newId < 0 || newId > 0xffff) throw new Error('appendArenaEntry: newId must fit u16');
  if (nameId !== undefined && (!Number.isInteger(nameId) || nameId < 0 || nameId > 0xffffffff)) {
    throw new Error('appendArenaEntry: nameId must fit u32');
  }
  const vecInfo = locateRecords(buffer);
  if (findById(buffer, vecInfo, newId)) throw new Error(`appendArenaEntry: arena id ${newId} already exists`);
  const template = findById(buffer, vecInfo, templateId);
  if (!template) throw new Error(`appendArenaEntry: template arena id ${templateId} not found`);
  const templateBytes = buffer.subarray(template.table, template.table + template.osize);
  const refs = [...lib.collectSlots(buffer, vecInfo), ...lib.collectRootSoff(buffer, lib.readHeader(buffer, 'Aren').root)];
  const spliced = lib.spliceAppend(buffer, vecInfo, templateBytes, refs);
  const out = spliced.buffer;
  const shift = (position) => position + (position >= spliced.insertAt ? 4 : 0);
  const tablePosition = spliced.newTablePos;
  out.writeInt32LE(tablePosition - shift(template.vtable), tablePosition);
  const idField = lib.fieldByIndex(lib.tableAt(out, tablePosition), 2);
  if (!idField) throw new Error('appendArenaEntry: cloned record has no ID field');
  out.writeUInt16LE(newId & 0xffff, idField.at);
  if (nameId !== undefined) {
    const nameField = lib.fieldByIndex(lib.tableAt(out, tablePosition), 0);
    if (!nameField || nameField.size < 4) throw new Error('appendArenaEntry: cloned record has no u32 name field');
    out.writeUInt32LE(nameId >>> 0, nameField.at);
  }

  const afterVec = locateRecords(out);
  if (afterVec.count !== vecInfo.count + 1) throw new Error('appendArenaEntry: count validation failed');
  const created = findById(out, afterVec, newId);
  if (!created || created.index !== vecInfo.count) throw new Error('appendArenaEntry: new arena validation failed');
  if (nameId !== undefined && readNameId(out, created.table) !== (nameId >>> 0)) {
    throw new Error('appendArenaEntry: new name ID validation failed');
  }
  for (let index = 0; index < vecInfo.count; index += 1) {
    const beforeTable = vecInfo.tables[index];
    const afterTable = afterVec.tables[index];
    if (beforeTable === null) {
      if (afterTable !== null) throw new Error(`appendArenaEntry: null record ${index} changed`);
      continue;
    }
    const beforeResolved = lib.tableAt(buffer, beforeTable);
    const afterResolved = lib.tableAt(out, afterTable);
    if (!beforeResolved || !afterResolved || beforeResolved.osize !== afterResolved.osize) {
      throw new Error(`appendArenaEntry: record ${index} shape changed`);
    }
    if (!buffer.subarray(beforeTable, beforeTable + beforeResolved.osize)
      .equals(out.subarray(afterTable, afterTable + afterResolved.osize))) {
      throw new Error(`appendArenaEntry: record ${index} changed`);
    }
  }
  return out;
}

module.exports = { appendArenaEntry, locateRecords, findById };

if (require.main === module) {
  const source = process.argv[2];
  const output = process.argv[3];
  const get = (name) => {
    const index = process.argv.indexOf(name);
    return index < 0 ? undefined : Number(process.argv[index + 1]);
  };
  if (!source || !output) {
    console.error('Usage: node append_2k26_arena_entry.js <ArenaData.jsfb> <output.jsfb> --template-id 23 --new-id 200');
    process.exit(2);
  }
  try {
    const result = appendArenaEntry(fs.readFileSync(source), {
      templateId: get('--template-id'),
      newId: get('--new-id')
    });
    fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
    fs.writeFileSync(output, result);
    console.log(JSON.stringify({ output: path.resolve(output), bytes: result.length }, null, 2));
  } catch (error) {
    console.error(error.stack || error.message);
    process.exit(1);
  }
}
