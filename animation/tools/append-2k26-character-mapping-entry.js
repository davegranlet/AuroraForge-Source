'use strict';

// Aurora-owned WWE 2K26 CharacterMapping JSFB editor.
// Uses the observed Char root/vector, resolves the selected row's vtable
// dynamically, and preserves every existing record during append/update.

const fs = require('node:fs');
const path = require('node:path');
const lib = require('./jsfb-append-lib');

const FIELDS = Object.freeze({
  wrestlerId: { index: 0, width: 2, kind: 'u16' },
  newUnk2: { index: 1, width: 4, kind: 'u32' },
  attireNum: { index: 2, width: 1, kind: 'u8' },
  characterFolderHash: { index: 3, width: 8, kind: 'u64' },
  attireFolderHash: { index: 4, width: 8, kind: 'u64' },
  basemodelMdlHash: { index: 5, width: 8, kind: 'u64' },
  basemodelMtlsHash: { index: 6, width: 8, kind: 'u64' },
  attireMdlHash: { index: 7, width: 8, kind: 'u64' },
  attireMtlsHash: { index: 8, width: 8, kind: 'u64' },
  casBasemodelMdlHash: { index: 9, width: 8, kind: 'u64' },
  unk9: { index: 10, width: 1, kind: 'u8' },
  unk10: { index: 11, width: 1, kind: 'u8' },
  unk11: { index: 12, width: 8, kind: 'u64' },
});

function locateRecords(buffer) {
  const { root } = lib.readHeader(buffer, 'Char');
  const vec = lib.followChain(buffer, root, [0]);
  return lib.readVector(buffer, vec);
}

function getId(buffer, table) {
  const resolved = lib.tableAt(buffer, table);
  if (!resolved) return null;
  const field = lib.fieldByIndex(resolved, FIELDS.wrestlerId.index);
  if (!field || field.size < FIELDS.wrestlerId.width) return null;
  return { id: buffer.readUInt16LE(field.at), resolved };
}

function findById(buffer, vector, id) {
  const wanted = Number(id);
  for (let index = 0; index < vector.count; index += 1) {
    const table = vector.tables[index];
    if (table === null) continue;
    const row = getId(buffer, table);
    if (row && row.id === wanted) return { index, table, ...row };
  }
  return null;
}

function readRows(buffer) {
  const vector = locateRecords(buffer);
  return vector.tables.map((table, index) => {
    if (table === null) return null;
    const resolved = lib.tableAt(buffer, table);
    if (!resolved) return null;
    const values = {};
    for (const [name, definition] of Object.entries(FIELDS)) {
      const field = lib.fieldByIndex(resolved, definition.index);
      if (!field || field.size < definition.width) continue;
      let value;
      if (definition.kind === 'u64') value = buffer.readBigUInt64LE(field.at).toString();
      else if (definition.kind === 'u32') value = buffer.readUInt32LE(field.at);
      else if (definition.kind === 'u16') value = buffer.readUInt16LE(field.at);
      else value = buffer.readUInt8(field.at);
      values[name] = value;
    }
    return { rowIndex: index, wrestlerId: values.wrestlerId, fields: values };
  }).filter(Boolean);
}

function coerce(value, field, name) {
  let number;
  if (field.kind === 'u64') {
    if (typeof value === 'number' && !Number.isSafeInteger(value)) throw new Error(`${name} requires an integer-safe value`);
    try { number = BigInt(value); } catch { throw new Error(`${name} must be an unsigned 64-bit integer or decimal/hex string`); }
    if (number < 0n || number > 0xffffffffffffffffn) throw new Error(`${name} is outside the unsigned 64-bit range`);
    return number;
  }
  number = Number(value);
  const max = field.width === 1 ? 0xff : field.width === 2 ? 0xffff : 0xffffffff;
  if (!Number.isInteger(number) || number < 0 || number > max) throw new Error(`${name} must be an unsigned ${field.width * 8}-bit integer`);
  return number;
}

function writeScalar(buffer, at, field, value) {
  if (field.kind === 'u64') buffer.writeBigUInt64LE(value, at);
  else if (field.kind === 'u32') buffer.writeUInt32LE(value, at);
  else if (field.kind === 'u16') buffer.writeUInt16LE(value, at);
  else buffer.writeUInt8(value, at);
}

function patchRow(buffer, table, values = {}) {
  const resolved = lib.tableAt(buffer, table);
  if (!resolved) throw new Error('CharacterMapping row is not a valid FlatBuffer table.');
  const edits = [];
  for (const [name, raw] of Object.entries(values)) {
    const definition = FIELDS[name];
    if (!definition) throw new Error(`Unsupported CharacterMapping field: ${name}`);
    const field = lib.fieldByIndex(resolved, definition.index);
    if (!field || field.size < definition.width) {
      throw new Error(`The selected row does not contain ${name}; choose a template/row with that field.`);
    }
    edits.push({ name, field, definition, value: coerce(raw, definition, name) });
  }
  for (const edit of edits) writeScalar(buffer, edit.field.at, edit.definition, edit.value);
  return edits.map(({ name, value }) => ({ field: name, value: String(value) }));
}

function assertOldRowsUnchanged(before, after, beforeVector, afterVector) {
  if (afterVector.count !== beforeVector.count + 1) throw new Error('CharacterMapping append did not add exactly one row.');
  for (let i = 0; i < beforeVector.count; i += 1) {
    const a = lib.tableAt(before, beforeVector.tables[i]);
    const b = lib.tableAt(after, afterVector.tables[i]);
    if (!a || !b || a.osize !== b.osize) throw new Error(`CharacterMapping row ${i} changed shape during append.`);
    if (!before.subarray(a.table, a.table + a.osize).equals(after.subarray(b.table, b.table + b.osize))) {
      throw new Error(`CharacterMapping existing row ${i} changed during append.`);
    }
  }
}

function appendCharacterMappingEntry(input, options = {}) {
  return appendMappingRow(input, options, false);
}

// Lower-level part of coordinated Add Attire. Callers must supply the link ID
// shared with CostumesTable/Profile; this function does not allocate that ID.
function appendCharacterMappingAttireEntry(input, options = {}) {
  const attireNum = coerce(options.attireNum, FIELDS.attireNum, 'attireNum');
  if (attireNum < 1 || attireNum > 25) throw new Error('attireNum must be an alternate slot from 1 to 25');
  const linkId = coerce(options.linkId, FIELDS.newUnk2, 'linkId');
  const values = { ...options.values, attireNum, newUnk2: linkId };
  for (const name of ['characterFolderHash', 'attireFolderHash', 'basemodelMdlHash', 'basemodelMtlsHash', 'attireMdlHash', 'attireMtlsHash']) {
    if (values[name] === undefined) throw new Error(`Add Attire requires ${name}`);
  }
  if (options.templateIndex === undefined) return appendFreshAttireMapping(input, { ...values, wrestlerId: options.wrestlerId });
  return appendMappingRow(input, { ...options, newId: options.wrestlerId, values }, true);
}

function appendFreshAttireMapping(input, values) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const names = Object.keys(FIELDS).slice(0, 9);
  if (Object.keys(values).some(k => !names.includes(k))) throw new Error('Fresh attire mapping accepts only the nine traced fields');
  const encoded = Object.fromEntries(names.map(name => [name, coerce(values[name], FIELDS[name], name)]));
  const old = readRows(source);
  if (old.some(r => r.wrestlerId === encoded.wrestlerId && (r.fields.attireNum ?? 0) === encoded.attireNum)) throw new Error('CharacterMapping attire slot already exists');
  if (old.some(r => r.fields.newUnk2 === encoded.newUnk2)) throw new Error('CharacterMapping link ID already exists');
  const vector = locateRecords(source), { root } = lib.readHeader(source, 'Char');
  const refs = [...lib.collectSlots(source, vector), ...lib.collectSoffs(source, vector.tables), ...lib.collectRootSoff(source, root)];
  const padding = (8 - ((source.length + 4) % 8)) % 8;
  const bytes = Buffer.alloc(padding + 86), table = padding, vtable = table + 64;
  bytes.writeInt32LE(-64, table); bytes.writeUInt16LE(22, vtable); bytes.writeUInt16LE(64, vtable + 2);
  const offsets = [4, 8, 12, 16, 24, 32, 40, 48, 56];
  names.forEach((name, i) => {
    bytes.writeUInt16LE(offsets[i], vtable + 4 + i * 2);
    writeScalar(bytes, table + offsets[i], FIELDS[name], encoded[name]);
  });
  const result = lib.spliceAppend(source, vector, bytes, refs);
  result.buffer.writeUInt32LE(result.newTablePos + padding - result.newSlotPos, result.newSlotPos);
  lib.verifyRefs(source, result.buffer, refs, result.insertAt, 4);
  const after = readRows(result.buffer);
  if (after.length !== old.length + 1 || JSON.stringify(after.slice(0, -1)) !== JSON.stringify(old)) throw new Error('Existing mapping values changed');
  const afterVector = locateRecords(result.buffer);
  vector.tables.forEach((at, index) => {
    const beforeTable = lib.tableAt(source, at), afterTable = lib.tableAt(result.buffer, afterVector.tables[index]);
    if (!beforeTable || !afterTable || !source.subarray(at + 4, at + beforeTable.osize).equals(result.buffer.subarray(afterTable.table + 4, afterTable.table + afterTable.osize))) throw new Error(`Existing mapping row ${index} body changed`);
  });
  const last = after.at(-1).fields;
  for (const name of names) if (String(last[name]) !== String(encoded[name])) throw new Error(`New mapping ${name} failed reopen`);
  return result.buffer;
}

function appendMappingRow(input, options, attireAppend) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const newId = Number(options.newId);
  if (!Number.isInteger(newId) || newId < 0 || newId > 0xffff) throw new Error('newId must fit u16');
  const beforeVector = locateRecords(source);
  if (!attireAppend && findById(source, beforeVector, newId)) throw new Error(`CharacterMapping wrestler ID ${newId} already exists.`);
  if (attireAppend) {
    for (const row of readRows(source)) {
      if (row.wrestlerId === newId && (row.fields.attireNum ?? 0) === options.values.attireNum) {
        throw new Error(`CharacterMapping wrestler ${newId} already has this attire slot.`);
      }
      if (row.fields.newUnk2 === options.values.newUnk2) throw new Error(`CharacterMapping link ID ${options.values.newUnk2} already exists.`);
    }
  }
  let template;
  if (options.templateIndex !== undefined) {
    const templateIndex = Number(options.templateIndex);
    if (!Number.isInteger(templateIndex) || templateIndex < 0 || templateIndex >= beforeVector.count) throw new Error('templateIndex does not identify a CharacterMapping row.');
    const table = beforeVector.tables[templateIndex];
    const row = table === null ? null : getId(source, table);
    if (row) template = { index: templateIndex, table, ...row };
  } else {
    const templateId = Number(options.templateId);
    if (!Number.isInteger(templateId) || templateId < 0 || templateId > 0xffff) throw new Error('templateId must fit u16');
    template = findById(source, beforeVector, templateId);
  }
  if (!template) throw new Error('CharacterMapping template row was not found or is unreadable.');

  const templateBytes = Buffer.from(source.subarray(template.table, template.table + template.resolved.osize));
  const refs = lib.collectSlots(source, beforeVector);
  const inserted = lib.spliceAppend(source, beforeVector, Buffer.alloc(templateBytes.length), refs);
  const tablePos = inserted.newTablePos;
  templateBytes.copy(inserted.buffer, tablePos);
  const shift = (pos) => pos + (pos >= inserted.insertAt ? 4 : 0);
  inserted.buffer.writeInt32LE(tablePos - shift(template.resolved.vtable), tablePos);
  const afterVector = locateRecords(inserted.buffer);
  const created = afterVector.tables[afterVector.count - 1];
  patchRow(inserted.buffer, created, { ...options.values, wrestlerId: newId });
  assertOldRowsUnchanged(source, inserted.buffer, beforeVector, afterVector);
  const added = getId(inserted.buffer, created);
  const verified = added && added.id === newId ? { index: afterVector.count - 1 } : null;
  if (!verified || verified.index !== beforeVector.count) throw new Error('New CharacterMapping row did not reopen at the expected index.');
  return inserted.buffer;
}

function updateCharacterMappingEntry(input, options = {}) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const vector = locateRecords(source);
  const rowIndex = Number(options.rowIndex);
  if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= vector.count) throw new Error('rowIndex does not identify a CharacterMapping row.');
  const table = vector.tables[rowIndex];
  if (table === null) throw new Error(`CharacterMapping row ${rowIndex} is empty.`);
  const target = getId(source, table);
  if (!target) throw new Error(`CharacterMapping row ${rowIndex} is unreadable.`);
  if (options.expectedWrestlerId !== undefined && target.id !== Number(options.expectedWrestlerId)) {
    throw new Error(`CharacterMapping row ${rowIndex} changed since it was loaded; refresh the editor before saving.`);
  }
  const output = Buffer.from(source);
  if (options.values && options.values.wrestlerId !== undefined) {
    const replacementId = coerce(options.values.wrestlerId, FIELDS.wrestlerId, 'wrestlerId');
    for (let i = 0; i < vector.count; i += 1) {
      if (i === rowIndex || vector.tables[i] === null) continue;
      const other = getId(source, vector.tables[i]);
      if (other && other.id === replacementId) throw new Error(`CharacterMapping wrestler ID ${replacementId} already exists in row ${i}.`);
    }
  }
  patchRow(output, table, options.values);
  const checkVector = locateRecords(output);
  const verified = getId(output, checkVector.tables[rowIndex]);
  if (!verified || (options.values && options.values.wrestlerId !== undefined && verified.id !== Number(options.values.wrestlerId))) throw new Error('Edited CharacterMapping row failed reopen validation.');
  for (let i = 0; i < vector.count; i += 1) {
    if (i === rowIndex) continue;
    const beforeRow = lib.tableAt(source, vector.tables[i]);
    const afterRow = lib.tableAt(output, checkVector.tables[i]);
    if (!beforeRow || !afterRow || !source.subarray(beforeRow.table, beforeRow.table + beforeRow.osize).equals(output.subarray(afterRow.table, afterRow.table + afterRow.osize))) {
      throw new Error(`Editing CharacterMapping row changed unrelated row ${i}.`);
    }
  }
  return output;
}

// Replace only the selected row's wrestler-ID field (u16). Distinct from the
// generic field edit: it refuses a duplicate ID (naming both rows) and a stale
// expected ID, and it asserts that every other field and row keeps its bytes.
function replaceCharacterMappingWrestlerId(input, options = {}) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const vector = locateRecords(source);
  const rowIndex = Number(options.rowIndex);
  if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= vector.count) throw new Error('rowIndex does not identify a CharacterMapping row.');
  if (options.expectedWrestlerId === undefined || options.expectedWrestlerId === null || options.expectedWrestlerId === '') {
    throw new Error('Replacing a CharacterMapping wrestler ID requires the currently displayed ID (expectedWrestlerId).');
  }
  const expected = coerce(options.expectedWrestlerId, FIELDS.wrestlerId, 'expectedWrestlerId');
  const replacement = coerce(options.wrestlerId, FIELDS.wrestlerId, 'wrestlerId');
  const table = vector.tables[rowIndex];
  if (table === null) throw new Error(`CharacterMapping row ${rowIndex} is empty.`);
  const resolved = lib.tableAt(source, table);
  const field = resolved && lib.fieldByIndex(resolved, FIELDS.wrestlerId.index);
  if (!resolved || !field || field.size < FIELDS.wrestlerId.width) {
    throw new Error(`CharacterMapping row ${rowIndex} has no readable wrestler-ID field.`);
  }
  const current = source.readUInt16LE(field.at);
  if (current !== expected) {
    throw new Error(`CharacterMapping row ${rowIndex} now holds wrestler ID ${current}, not ${expected}. Refresh the editor before replacing; nothing was written.`);
  }
  const duplicate = findById(source, vector, replacement);
  if (duplicate) {
    throw new Error(`CharacterMapping wrestler ID ${replacement} already exists in row ${duplicate.index}; row ${rowIndex} was not changed.`);
  }
  const output = Buffer.from(source);
  output.writeUInt16LE(replacement, field.at);
  assertReplacedIdOnly(source, output, vector, rowIndex, table, resolved, field, replacement);
  return output;
}

function assertReplacedIdOnly(source, output, vector, rowIndex, table, resolved, field, replacement) {
  const checkVector = locateRecords(output);
  if (checkVector.count !== vector.count) throw new Error('Replacing a CharacterMapping wrestler ID changed the row count.');
  const reopened = getId(output, checkVector.tables[rowIndex]);
  if (!reopened || reopened.id !== replacement) throw new Error(`Replacing the wrestler ID on CharacterMapping row ${rowIndex} failed reopen validation.`);
  const afterTable = checkVector.tables[rowIndex];
  const afterRow = lib.tableAt(output, afterTable);
  if (!afterRow || afterRow.osize !== resolved.osize) throw new Error(`Replacing the wrestler ID on CharacterMapping row ${rowIndex} changed the row shape.`);
  const local = field.at - table;
  const beforeRow = source.subarray(table, table + resolved.osize);
  const reopenedRow = output.subarray(afterTable, afterTable + afterRow.osize);
  if (!beforeRow.subarray(0, local).equals(reopenedRow.subarray(0, local))
    || !beforeRow.subarray(local + FIELDS.wrestlerId.width).equals(reopenedRow.subarray(local + FIELDS.wrestlerId.width))) {
    throw new Error(`Replacing the wrestler ID on CharacterMapping row ${rowIndex} changed another field.`);
  }
  for (let i = 0; i < vector.count; i += 1) {
    if (i === rowIndex || vector.tables[i] === null) continue;
    const beforeOther = lib.tableAt(source, vector.tables[i]);
    const afterOther = lib.tableAt(output, checkVector.tables[i]);
    if (!beforeOther || !afterOther || beforeOther.osize !== afterOther.osize) throw new Error(`Replacing a wrestler ID changed CharacterMapping row ${i} shape.`);
    if (!source.subarray(beforeOther.table, beforeOther.table + beforeOther.osize).equals(output.subarray(afterOther.table, afterOther.table + afterOther.osize))) {
      throw new Error(`Replacing a wrestler ID changed unrelated CharacterMapping row ${i}.`);
    }
  }
}

module.exports = { FIELDS, locateRecords, findById, readRows, patchRow, appendCharacterMappingEntry, appendCharacterMappingAttireEntry, updateCharacterMappingEntry, replaceCharacterMappingWrestlerId };

if (require.main === module) {
  const [source, output, operation] = process.argv.slice(2, 5);
  const value = (flag) => { const i = process.argv.indexOf(flag); return i < 0 ? undefined : process.argv[i + 1]; };
  const parseValues = () => JSON.parse(value('--values') || '{}');
  try {
    if (!source || !output || !operation) throw new Error('Usage: node append-2k26-character-mapping-entry.js <input> <output> <append|update|replace-id> --template-id N|--template-index N --new-id N [--row-index N --expected-wrestler-id N] [--values JSON]');
    const input = fs.readFileSync(source);
    const result = operation === 'append'
      ? appendCharacterMappingEntry(input, { templateId: value('--template-id'), templateIndex: value('--template-index'), newId: value('--new-id'), values: parseValues() })
      : operation === 'update'
        ? updateCharacterMappingEntry(input, { rowIndex: value('--row-index'), expectedWrestlerId: value('--expected-wrestler-id'), values: parseValues() })
        : operation === 'replace-id'
          ? replaceCharacterMappingWrestlerId(input, { rowIndex: value('--row-index'), expectedWrestlerId: value('--expected-wrestler-id'), wrestlerId: value('--new-id') })
          : (() => { throw new Error(`Unknown operation: ${operation}`); })();
    fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
    fs.writeFileSync(output, result);
    console.log(JSON.stringify({ operation, output: path.resolve(output), bytes: result.length }, null, 2));
  } catch (error) {
    console.error(error.stack || error.message);
    process.exit(1);
  }
}
