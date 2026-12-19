'use strict';

// Aurora-owned WWE 2K26 attire removal.
//
// A row is removed with a single negative splice: the four-byte vector slot is
// deleted, the tail moves down by four bytes, and every structural reference
// that crosses the splice point is repaired and verified (the same reference
// model the append tools use). Nothing is compacted and no row is rewritten,
// so unrelated tables, shared vtables and trailing payloads keep their bytes.
// The removed row's table body stays in the file as unreachable bytes.
//
// The supported row schemas are scalar-only (CostumesTable, CharacterMapping,
// profile Attires). Schemas with extra fields are refused instead of guessed.

const fs = require('node:fs');
const lib = require('./jsfb-append-lib');
const costume = require('./append-2k26-costume-entry');
const mapping = require('./append-2k26-character-mapping-entry');
const profile = require('./append-2k26-profile-attire');

// The deleted slot and the deleted row's own table must not participate in the
// repair pass: their pre-edit addresses are now occupied by different records.
function collectRefs(source, vector, root, rowIndex) {
  const slots = [];
  for (let index = 0; index < vector.count; index += 1) {
    if (index === rowIndex) continue;
    const pos = vector.slotsOff + index * 4;
    const rel = lib.u32(source, pos);
    if (!rel) continue;
    slots.push({ pos, target: pos + rel, kind: 'slot' });
  }
  const tables = [...new Set(slots.map((ref) => ref.target))];
  return [
    ...slots,
    ...lib.collectSoffs(source, tables),
    ...lib.collectRootSoff(source, root)
  ];
}

function spliceRemove(source, { vector, root, rowIndex }) {
  if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= vector.count) {
    throw new Error(`Attire row ${rowIndex} is outside the vector (${vector.count} rows).`);
  }
  const removeAt = vector.slotsOff + rowIndex * 4;
  if (removeAt <= vector.vec || removeAt <= root) {
    throw new Error('Attire removal would move the vector header or root table; unsupported layout.');
  }
  const refs = collectRefs(source, vector, root, rowIndex);
  const output = Buffer.alloc(source.length - 4);
  source.copy(output, 0, 0, removeAt);
  source.copy(output, removeAt, removeAt + 4);
  output.writeUInt32LE(vector.count - 1, vector.countOff);
  lib.applyShiftRepair(output, refs, removeAt, -4);
  lib.verifyRefs(source, output, refs, removeAt, -4);
  return { buffer: output, removeAt, keepCount: vector.count - 1 };
}

// A nested vector (profile Attires) is rebuilt at EOF instead of spliced: its
// owning table sits in the middle of the file, so a negative splice would move
// unrelated profile vectors without a complete reference map. Only the single
// Attires pointer changes; the retained rows are copied after the new vector.
function rebuildNestedVectorWithout(source, { vectorFieldAt, vector, rowIndex }) {
  if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= vector.count) {
    throw new Error(`Attire row ${rowIndex} is outside the vector (${vector.count} rows).`);
  }
  const kept = vector.tables.filter((_table, index) => index !== rowIndex);
  const vectorAt = Math.ceil(source.length / 4) * 4;
  let cursor = vectorAt + 4 + kept.length * 4;
  const copies = kept.map((at) => {
    if (at === null) return null;
    const table = lib.tableAt(source, at);
    if (!table) throw new Error('A retained attire entry is not a valid FlatBuffer table.');
    if (table.fields.some((field) => field.field > 6)) throw new Error('Attire entry has fields outside the traced schema.');
    cursor = Math.ceil(cursor / 8) * 8;
    const rowAt = cursor;
    cursor += table.osize;
    if (cursor % 2) cursor += 1;
    const vtableAt = cursor;
    cursor += table.vsize;
    return { table, rowAt, vtableAt };
  });
  const output = Buffer.alloc(cursor);
  source.copy(output, 0);
  output.writeUInt32LE(vectorAt - vectorFieldAt, vectorFieldAt);
  output.writeUInt32LE(kept.length, vectorAt);
  copies.forEach((copy, index) => {
    const slot = vectorAt + 4 + index * 4;
    if (!copy) { output.writeUInt32LE(0, slot); return; }
    source.copy(output, copy.rowAt, copy.table.table, copy.table.table + copy.table.osize);
    source.copy(output, copy.vtableAt, copy.table.vtable, copy.table.vtable + copy.table.vsize);
    output.writeInt32LE(copy.rowAt - copy.vtableAt, copy.rowAt);
    output.writeUInt32LE(copy.rowAt - slot, slot);
  });
  if (!source.subarray(0, vectorFieldAt).equals(output.subarray(0, vectorFieldAt))
    || !source.subarray(vectorFieldAt + 4).equals(output.subarray(vectorFieldAt + 4, source.length))) {
    throw new Error('Attire removal changed bytes outside the Attires pointer.');
  }
  return output;
}

function rootVector(source, identifier) {
  const { root } = lib.readHeader(source, identifier);
  const table = lib.tableAt(source, root);
  const field = lib.fieldByIndex(table, 0);
  if (!field || field.size < 4) throw new Error(`${identifier} root has no readable row vector.`);
  const vector = lib.readVector(source, field.at + lib.u32(source, field.at));
  if (vector.vec !== field.at + lib.u32(source, field.at)) throw new Error(`${identifier} vector pointer is not stable.`);
  return { root, vector, vectorFieldAt: field.at };
}

function checkExpected(actual, expected, label) {
  if (expected === undefined || expected === null || expected === '') return;
  const wanted = typeof expected === 'string' && /^\d+$/.test(expected) ? Number(expected) : expected;
  if (String(actual) !== String(wanted)) {
    throw new Error(`${label} changed since it was loaded (expected ${expected}, saw ${actual}); refresh before removing.`);
  }
}

function stripIndex(row) {
  const copy = { ...row };
  delete copy.rowIndex;
  return copy;
}

function assertRemovedRows(before, after, removedIndex, label) {
  const expected = before.filter((_row, index) => index !== removedIndex).map(stripIndex);
  const actual = after.map(stripIndex);
  if (after.length !== before.length - 1) throw new Error(`${label} removal did not reopen with one fewer row.`);
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${label} removal changed a retained row.`);
}

// Remove one CostumesTable row. The caller must prove it still owns the exact
// link ID / wrestler ID / attire number it displayed.
function removeCostumeEntry(input, options = {}) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const rows = costume.readRows(source);
  const rowIndex = Number(options.rowIndex);
  if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= rows.length) {
    throw new Error(`Costume row ${options.rowIndex} does not exist.`);
  }
  const target = rows[rowIndex];
  checkExpected(target.linkId, options.expectedLinkId, 'Costume link ID');
  checkExpected(target.wrestlerId, options.expectedWrestlerId, 'Costume wrestler ID');
  checkExpected(target.attireNum, options.expectedAttireNum, 'Costume attire number');
  if (target.attireNum === 0) throw new Error('The default attire (slot 0) cannot be removed.');
  if (target.attireNum > 25) throw new Error(`Costume attire number ${target.attireNum} is outside the editable 1..25 range.`);
  if (rows.filter((row) => row.wrestlerId === target.wrestlerId).length < 2) {
    throw new Error(`Wrestler ${target.wrestlerId} would be left without any costume row; keep the default attire.`);
  }
  const owner = rootVector(source, 'Cost');
  if (owner.vector.count !== rows.length) throw new Error('Costume row count does not match its vector.');
  const removed = spliceRemove(source, { vector: owner.vector, root: owner.root, rowIndex });
  assertRemovedRows(rows, costume.readRows(removed.buffer), rowIndex, 'Costume');
  return { buffer: removed.buffer, removed: target, removeAt: removed.removeAt };
}

// Remove one CharacterMapping row that represents an alternate attire. The
// default mapping row (attire number 0 or absent) is refused.
function removeCharacterMappingAttire(input, options = {}) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const owner = rootVector(source, 'Char');
  const vector = mapping.locateRecords(source);
  if (owner.vector.vec !== vector.vec) throw new Error('CharacterMapping root pointer does not own the row vector.');
  const rows = mapping.readRows(source);
  const rowIndex = Number(options.rowIndex);
  if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= vector.count) {
    throw new Error(`CharacterMapping row ${options.rowIndex} does not exist.`);
  }
  const target = rows.find((row) => row.rowIndex === rowIndex);
  if (!target) throw new Error(`CharacterMapping row ${rowIndex} is not readable.`);
  const resolved = lib.tableAt(source, vector.tables[rowIndex]);
  if (!resolved) throw new Error(`CharacterMapping row ${rowIndex} is empty.`);
  if (resolved.fields.some((field) => field.field > 12)) {
    throw new Error('CharacterMapping row has fields outside the traced 13-field schema; removal is unsupported.');
  }
  checkExpected(target.wrestlerId, options.expectedWrestlerId, 'CharacterMapping wrestler ID');
  checkExpected(target.fields.newUnk2, options.expectedLinkId, 'CharacterMapping link ID');
  const attireNum = target.fields.attireNum ?? 0;
  if (attireNum === 0) throw new Error('The default CharacterMapping row cannot be removed.');
  if (attireNum > 25) throw new Error(`CharacterMapping attire number ${attireNum} is outside the editable 1..25 range.`);
  const sameWrestler = rows.filter((row) => row.wrestlerId === target.wrestlerId);
  if (!sameWrestler.some((row) => (row.fields.attireNum ?? 0) === 0)) {
    throw new Error(`Wrestler ${target.wrestlerId} would be left without a default mapping row.`);
  }
  const removed = spliceRemove(source, { vector, root: owner.root, rowIndex });
  const after = mapping.readRows(removed.buffer);
  if (after.length !== rows.length - 1) throw new Error('CharacterMapping removal did not reopen with one fewer row.');
  const expected = rows.filter((row) => row.rowIndex !== rowIndex).map((row) => JSON.stringify(row.fields));
  if (JSON.stringify(after.map((row) => JSON.stringify(row.fields))) !== JSON.stringify(expected)) {
    throw new Error('CharacterMapping removal changed a retained row.');
  }
  return { buffer: removed.buffer, removed: target, removeAt: removed.removeAt };
}

// Remove one profile Attires entry by its unique link ID.
function removeProfileAttire(input, options = {}) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const wrestlerId = Number(options.wrestlerId);
  const linkId = Number(options.linkId);
  if (!Number.isInteger(wrestlerId) || wrestlerId < 0 || wrestlerId > 0xffff) throw new Error('Profile wrestler ID must fit uint16.');
  if (!Number.isInteger(linkId) || linkId < 1 || linkId > 0xffffffff) throw new Error('Profile attire link ID must be a nonzero uint32.');
  const matches = profile.profiles(source).filter((row) => row.id === wrestlerId);
  if (matches.length !== 1) throw new Error('Wrestler profile must resolve uniquely.');
  const selected = matches[0];
  const values = profile.readProfileAttires(source, wrestlerId);
  const rowIndex = values.findIndex((entry) => Number(entry.linkId) === linkId);
  if (rowIndex < 0) throw new Error(`Profile ${wrestlerId} has no attire link ID ${linkId}.`);
  if (values.length < 2) throw new Error(`Profile ${wrestlerId} would be left without any attire entry.`);
  const output = rebuildNestedVectorWithout(source, {
    vectorFieldAt: selected.attireField,
    vector: selected.attireVector,
    rowIndex
  });
  const after = profile.readProfileAttires(output, wrestlerId);
  const expected = values.filter((_entry, index) => index !== rowIndex);
  if (JSON.stringify(after) !== JSON.stringify(expected)) throw new Error('Profile attire removal changed a retained entry.');
  return { buffer: output, removed: values[rowIndex], vectorAt: output.length };
}

// ---------------------------------------------------------------------------
// Whole-registration row removal (roster slot deletion).
//
// A wrestler registration row lives in a root-level vector: Char root f0 for
// CharacterMapping / CharProfileTable / CharProfilePro, Play root f0 for
// FaceTextures, Cost root f0 for CostumesTable. Removing one of those vector
// slots uses the same single negative splice as attire removal: the four-byte
// slot is deleted, the tail moves down four bytes, and every structural
// reference that crosses the splice point is repaired and verified. Row bodies
// are never rewritten, so a retained row stays byte-identical and the removed
// row's body remains in the file as unreachable bytes.
//
// The precondition below is what makes the splice safe without a full uoffset
// map: every row body must sit after the vector slot area. A forward uoffset
// whose field and target both move by the same -4 bytes keeps its relative
// value, so only the row vector slots and the (often shared, backward) vtable
// soffsets need repair.
// ---------------------------------------------------------------------------

function assertRowBodiesAfterVector(source, vector, label) {
  const slotsEnd = vector.slotsOff + vector.count * 4;
  for (let rowIndex = 0; rowIndex < vector.count; rowIndex += 1) {
    const at = vector.tables[rowIndex];
    if (at === null || at === undefined) throw new Error(`${label} row ${rowIndex} is empty; slot removal is unsupported.`);
    if (at < slotsEnd) throw new Error(`${label} row ${rowIndex} body sits before its row vector; negative-splice removal is unsupported for this layout.`);
    if (!lib.tableAt(source, at)) throw new Error(`${label} row ${rowIndex} is not a readable FlatBuffer table.`);
  }
}

function removeRootVectorRows(input, options = {}) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const { identifier, read, label } = options;
  if (typeof read !== 'function') throw new Error(`${label || 'Row'} removal requires a row reader.`);
  const before = read(source);
  const indexes = [...new Set((options.rowIndexes || []).map(Number))].sort((a, b) => a - b);
  if (!indexes.length) throw new Error(`No ${label || 'row'} rows were selected for removal.`);
  let buffer = source;
  let removedCount = 0;
  for (const rowIndex of [...indexes].sort((a, b) => b - a)) {
    const { root, vector } = rootVector(buffer, identifier);
    if (vector.count !== before.length - removedCount) throw new Error(`${label || 'Row'} count does not match its row vector.`);
    if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= vector.count) {
      throw new Error(`${label || 'Row'} row ${rowIndex} does not exist.`);
    }
    assertRowBodiesAfterVector(buffer, vector, label || 'Row');
    buffer = spliceRemove(buffer, { vector, root, rowIndex }).buffer;
    removedCount += 1;
  }
  const after = read(buffer);
  if (after.length !== before.length - indexes.length) {
    throw new Error(`${label || 'Row'} removal did not reopen with the expected row count.`);
  }
  const expected = before.filter((_row, index) => !indexes.includes(index)).map(stripIndex);
  if (JSON.stringify(after.map(stripIndex)) !== JSON.stringify(expected)) {
    throw new Error(`${label || 'Row'} removal changed a retained row.`);
  }
  return buffer;
}

// CharacterMapping: every vector slot is a readable registration row.
function readCharacterMappingSlotRows(input) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const vector = mapping.locateRecords(source);
  const rows = mapping.readRows(source);
  if (rows.length !== vector.count) throw new Error('CharacterMapping contains an empty or unreadable row; slot removal is unsupported.');
  return rows;
}

function removeCharacterMappingSlotRows(input, options = {}) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const wrestlerId = Number(options.wrestlerId);
  const rowIndexes = [...new Set((options.rowIndexes || []).map(Number))].sort((a, b) => a - b);
  if (!Number.isInteger(wrestlerId) || wrestlerId < 0 || wrestlerId > 0xffff) throw new Error('Wrestler ID must fit uint16.');
  if (!rowIndexes.length) throw new Error('Choose at least one CharacterMapping row to remove.');
  const vector = mapping.locateRecords(source);
  const rows = mapping.readRows(source);
  for (const rowIndex of rowIndexes) {
    if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= vector.count) throw new Error(`CharacterMapping row ${rowIndex} does not exist.`);
    const resolved = vector.tables[rowIndex] === null ? null : lib.tableAt(source, vector.tables[rowIndex]);
    if (!resolved) throw new Error(`CharacterMapping row ${rowIndex} is empty.`);
    if (resolved.fields.some((field) => field.field > 12)) {
      throw new Error('CharacterMapping row has fields outside the traced 13-field schema; slot removal is unsupported.');
    }
    const row = rows.find((item) => item.rowIndex === rowIndex);
    if (!row || row.wrestlerId !== wrestlerId) {
      throw new Error(`CharacterMapping row ${rowIndex} does not belong to wrestler ${wrestlerId}.`);
    }
  }
  return removeRootVectorRows(source, { identifier: 'Char', rowIndexes, read: readCharacterMappingSlotRows, label: 'CharacterMapping' });
}

// CharProfileTable: one row per wrestler; the row's child table and its
// profile-attire vector become unreachable with the removed slot.
function readProfileSlotRows(input) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const { root } = lib.readHeader(source, 'Char');
  const vector = lib.readVector(source, lib.followChain(source, root, [0]));
  const profiles = profile.profiles(source);
  if (profiles.length !== vector.count) throw new Error('CharProfileTable contains an empty or unreadable row; slot removal is unsupported.');
  return profiles.map((entry, rowIndex) => {
    const outer = lib.tableAt(source, vector.tables[rowIndex]);
    if (!outer) throw new Error(`CharProfileTable row ${rowIndex} is not readable.`);
    const child = lib.tableAt(source, entry.child);
    const nameField = child ? lib.fieldByIndex(child, 7) : null;
    return {
      rowIndex,
      wrestlerId: entry.id,
      shape: `${outer.osize}:${outer.vsize}`,
      nameId: nameField && nameField.size >= 4 ? source.readUInt32LE(nameField.at) >>> 0 : null,
      attireLinkIds: entry.attireVector.tables.map((at) => Number(profile.readAttire(source, at).linkId))
    };
  });
}

function removeProfileTableSlotRows(input, options = {}) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const wrestlerId = Number(options.wrestlerId);
  const rowIndexes = [...new Set((options.rowIndexes || []).map(Number))].sort((a, b) => a - b);
  if (!Number.isInteger(wrestlerId) || wrestlerId < 0 || wrestlerId > 0xffff) throw new Error('Wrestler ID must fit uint16.');
  if (!rowIndexes.length) throw new Error('Choose the CharProfileTable row to remove.');
  const rows = readProfileSlotRows(source);
  for (const rowIndex of rowIndexes) {
    const row = rows.find((item) => item.rowIndex === rowIndex);
    if (!row) throw new Error(`CharProfileTable row ${rowIndex} does not exist.`);
    if (row.wrestlerId !== wrestlerId) throw new Error(`CharProfileTable row ${rowIndex} belongs to wrestler ${row.wrestlerId}, not ${wrestlerId}.`);
  }
  return removeRootVectorRows(source, { identifier: 'Char', rowIndexes, read: readProfileSlotRows, label: 'CharProfileTable' });
}

// CostumesTable: the scalar four-field schema only.
function removeCostumeSlotRows(input, options = {}) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const wrestlerId = Number(options.wrestlerId);
  const rowIndexes = [...new Set((options.rowIndexes || []).map(Number))].sort((a, b) => a - b);
  if (!Number.isInteger(wrestlerId) || wrestlerId < 0 || wrestlerId > 0xffff) throw new Error('Wrestler ID must fit uint16.');
  if (!rowIndexes.length) throw new Error('Choose at least one CostumesTable row to remove.');
  const rows = costume.readRows(source);
  for (const rowIndex of rowIndexes) {
    const row = rows.find((item) => item.rowIndex === rowIndex);
    if (!row) throw new Error(`CostumesTable row ${rowIndex} does not exist.`);
    if (row.wrestlerId !== wrestlerId) throw new Error(`CostumesTable row ${rowIndex} belongs to wrestler ${row.wrestlerId}, not ${wrestlerId}.`);
    if (!Number.isInteger(row.linkId) || row.linkId <= 0) throw new Error(`CostumesTable row ${rowIndex} has no nonzero link ID; removal is unsupported.`);
    if (!Number.isInteger(row.attireNum) || row.attireNum < 0 || row.attireNum > 25) throw new Error(`CostumesTable row ${rowIndex} has an out-of-range attire number; removal is unsupported.`);
  }
  return removeRootVectorRows(source, { identifier: 'Cost', rowIndexes, read: costume.readRows, label: 'CostumesTable' });
}

// FaceTextures: measured 12:8 row with a u16 wrestler/face ID in field 0 and a
// uoffset to a per-record child vector of face-hash tables. The table has no
// attire field, so the row is identity-linked only. The child hashes are part
// of the row's logical value, so the removal verification notices a broken
// nested pointer instead of silently leaving one behind.
function readFaceChildren(source, table, rowIndex) {
  const pointer = lib.fieldByIndex(table, 1);
  if (!pointer || pointer.size < 4) throw new Error(`FaceTextures row ${rowIndex} has no child vector.`);
  const sub = pointer.at + lib.u32(source, pointer.at);
  if (sub + 4 > source.length) throw new Error(`FaceTextures row ${rowIndex} child vector is out of bounds.`);
  const count = lib.u32(source, sub);
  if (sub + 4 + count * 4 > source.length) throw new Error(`FaceTextures row ${rowIndex} child vector overruns the file.`);
  const hashes = [];
  for (let index = 0; index < count; index += 1) {
    const slot = sub + 4 + index * 4;
    const relative = lib.u32(source, slot);
    if (!relative) { hashes.push(null); continue; }
    const child = lib.tableAt(source, slot + relative);
    if (!child) throw new Error(`FaceTextures row ${rowIndex} child ${index} is not readable.`);
    const hash = lib.fieldByIndex(child, 0);
    hashes.push(hash && hash.size >= 8 ? source.readBigUInt64LE(hash.at).toString() : null);
  }
  return hashes;
}

function readFaceTextureSlotRows(input) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const { root } = lib.readHeader(source, 'Play');
  const vector = lib.readVector(source, lib.followChain(source, root, [0]));
  if (vector.tables.some((at) => at === null)) throw new Error('FaceTextures contains an empty row; slot removal is unsupported.');
  return vector.tables.map((at, rowIndex) => {
    const table = lib.tableAt(source, at);
    if (!table) throw new Error(`FaceTextures row ${rowIndex} is not readable.`);
    if (table.osize !== 12 || table.vsize !== 8 || table.fields.some((field) => field.field > 1)) {
      throw new Error('FaceTextures row uses an unmeasured layout; slot removal is unsupported.');
    }
    const idField = lib.fieldByIndex(table, 0);
    if (!idField || idField.size < 2) throw new Error(`FaceTextures row ${rowIndex} has no readable wrestler ID.`);
    return {
      rowIndex,
      wrestlerId: source.readUInt16LE(idField.at),
      childHashes: readFaceChildren(source, table, rowIndex),
      shape: `${table.osize}:${table.vsize}`
    };
  });
}

function removeFaceTextureSlotRows(input, options = {}) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const wrestlerId = Number(options.wrestlerId);
  const rowIndexes = [...new Set((options.rowIndexes || []).map(Number))].sort((a, b) => a - b);
  if (!Number.isInteger(wrestlerId) || wrestlerId < 0 || wrestlerId > 0xffff) throw new Error('Wrestler ID must fit uint16.');
  if (rowIndexes.length !== 1) throw new Error('FaceTextures removal expects exactly one linked row.');
  const rows = readFaceTextureSlotRows(source);
  const row = rows.find((item) => item.rowIndex === rowIndexes[0]);
  if (!row) throw new Error(`FaceTextures row ${rowIndexes[0]} does not exist.`);
  if (row.wrestlerId !== wrestlerId) throw new Error(`FaceTextures row ${rowIndexes[0]} belongs to wrestler ${row.wrestlerId}, not ${wrestlerId}.`);
  return removeRootVectorRows(source, { identifier: 'Play', rowIndexes, read: readFaceTextureSlotRows, label: 'FaceTextures' });
}

// CharProfilePro: the writer's measured identity is three mirrored u16 words
// (fields 0, 1 and 3). A row that merely happens to hold the wrestler ID in
// field 0 but has no mirrored words is a legacy layout we cannot prove, so the
// caller refuses instead of guessing.
function readProfileProSlotRows(input) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const { root } = lib.readHeader(source, 'Char');
  const vector = lib.readVector(source, lib.followChain(source, root, [0]));
  if (vector.tables.some((at) => at === null)) throw new Error('CharProfilePro contains an empty row; slot removal is unsupported.');
  return vector.tables.map((at, rowIndex) => {
    const table = lib.tableAt(source, at);
    if (!table) throw new Error(`CharProfilePro row ${rowIndex} is not readable.`);
    const idFields = [0, 1, 3].map((index) => lib.fieldByIndex(table, index));
    const field0 = idFields[0] && idFields[0].size >= 2 ? source.readUInt16LE(idFields[0].at) : null;
    const mirrored = idFields.every((field) => field && field.size >= 2)
      ? source.readUInt16LE(idFields[0].at) === source.readUInt16LE(idFields[1].at)
        && source.readUInt16LE(idFields[1].at) === source.readUInt16LE(idFields[2].at)
      : false;
    return {
      rowIndex,
      field0,
      mirroredId: mirrored ? field0 : null,
      shape: `${table.osize}:${table.vsize}`
    };
  });
}

function removeProfileProSlotRows(input, options = {}) {
  const source = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const wrestlerId = Number(options.wrestlerId);
  const rowIndexes = [...new Set((options.rowIndexes || []).map(Number))].sort((a, b) => a - b);
  if (!Number.isInteger(wrestlerId) || wrestlerId < 0 || wrestlerId > 0xffff) throw new Error('Wrestler ID must fit uint16.');
  if (rowIndexes.length !== 1) throw new Error('CharProfilePro removal expects exactly one linked row.');
  const rows = readProfileProSlotRows(source);
  const row = rows.find((item) => item.rowIndex === rowIndexes[0]);
  if (!row) throw new Error(`CharProfilePro row ${rowIndexes[0]} does not exist.`);
  if (row.mirroredId !== wrestlerId) {
    throw new Error(`CharProfilePro row ${rowIndexes[0]} does not carry the measured mirrored wrestler ID ${wrestlerId}; removal is unsupported.`);
  }
  return removeRootVectorRows(source, { identifier: 'Char', rowIndexes, read: readProfileProSlotRows, label: 'CharProfilePro' });
}

module.exports = {
  removeCostumeEntry,
  removeCharacterMappingAttire,
  removeProfileAttire,
  removeRootVectorRows,
  readCharacterMappingSlotRows,
  removeCharacterMappingSlotRows,
  readProfileSlotRows,
  removeProfileTableSlotRows,
  removeCostumeSlotRows,
  readFaceTextureSlotRows,
  removeFaceTextureSlotRows,
  readProfileProSlotRows,
  removeProfileProSlotRows
};

if (require.main === module) {
  const [source, output, operation] = process.argv.slice(2, 5);
  const value = (flag) => { const i = process.argv.indexOf(flag); return i < 0 ? undefined : process.argv[i + 1]; };
  try {
    if (!source || !output || !operation) throw new Error('Usage: node remove-2k26-attire-entry.js <input> <output> <costume|mapping|profile> --row-index N|--link-id N [--wrestler-id N] [--expected-link-id N] [--attire-num N]');
    const input = fs.readFileSync(source);
    const result = operation === 'costume'
      ? removeCostumeEntry(input, { rowIndex: value('--row-index'), expectedLinkId: value('--expected-link-id'), expectedWrestlerId: value('--wrestler-id'), expectedAttireNum: value('--attire-num') })
      : operation === 'mapping'
        ? removeCharacterMappingAttire(input, { rowIndex: value('--row-index'), expectedWrestlerId: value('--wrestler-id'), expectedLinkId: value('--expected-link-id') })
        : operation === 'profile'
          ? removeProfileAttire(input, { wrestlerId: value('--wrestler-id'), linkId: value('--link-id') })
          : (() => { throw new Error(`Unknown operation: ${operation}`); })();
    fs.mkdirSync(require('node:path').dirname(require('node:path').resolve(output)), { recursive: true });
    fs.writeFileSync(output, result.buffer);
    console.log(JSON.stringify({ operation, output: require('node:path').resolve(output), bytes: result.buffer.length }, null, 2));
  } catch (error) {
    console.error(error.stack || error.message);
    process.exit(1);
  }
}
