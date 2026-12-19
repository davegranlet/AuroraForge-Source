'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const lib = require('./jsfb-append-lib');
const writer = require('./append-2k26-character-mapping-entry');

function makeFixture(includeAttire = true) {
  const buffer = Buffer.alloc(168);
  buffer.writeUInt32LE(20, 0);
  buffer.write('Char', 4, 'ascii');
  // Root table @20, root vtable @12, field 0 -> vector @36.
  buffer.writeUInt16LE(6, 12);
  buffer.writeUInt16LE(8, 14);
  buffer.writeUInt16LE(4, 16);
  buffer.writeInt32LE(8, 20);
  buffer.writeUInt32LE(12, 24);
  // One record table in a vector @36. Record vtable @48, object @80.
  buffer.writeUInt32LE(1, 36);
  buffer.writeUInt32LE(40, 40);
  const rowVtable = [4, 8, includeAttire ? 12 : 0, 16, 24, 32, 40, 48, 56, 64, 72, 73, 80];
  buffer.writeUInt16LE(4 + rowVtable.length * 2, 48);
  buffer.writeUInt16LE(88, 50);
  rowVtable.forEach((offset, index) => buffer.writeUInt16LE(offset, 52 + index * 2));
  buffer.writeInt32LE(32, 80);
  buffer.writeUInt16LE(100, 84);
  buffer.writeUInt32LE(1234, 88);
  buffer.writeUInt8(3, 92);
  for (let i = 0; i < 7; i += 1) buffer.writeBigUInt64LE(BigInt(0x1000 + i), 96 + i * 8);
  buffer.writeUInt8(1, 152);
  buffer.writeUInt8(2, 153);
  buffer.writeBigUInt64LE(0x2000n, 160);
  return buffer;
}

function attireOptions(overrides = {}) {
  return {
    wrestlerId: 100, templateIndex: 0, attireNum: 4, linkId: 4321,
    values: Object.fromEntries(['characterFolderHash', 'attireFolderHash', 'basemodelMdlHash', 'basemodelMtlsHash', 'attireMdlHash', 'attireMtlsHash']
      .map((name, index) => [name, (0xfedcba9876543200n + BigInt(index)).toString()])),
    ...overrides,
  };
}

test('fresh alternate mapping needs no writable template and leaves unknown fields absent', () => {
  const source = makeFixture(false);
  const after = writer.appendCharacterMappingAttireEntry(source, attireOptions({ templateIndex: undefined }));
  const rows = writer.readRows(after);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], writer.readRows(source)[0]);
  assert.equal(rows[1].fields.attireNum, 4);
  assert.equal(rows[1].fields.newUnk2, 4321);
  for (const name of ['casBasemodelMdlHash','unk9','unk10','unk11']) assert.equal(rows[1].fields[name], undefined);
});

test('alternate mapping appends for an existing wrestler, preserving source and old row bytes', () => {
  const before = makeFixture();
  const snapshot = Buffer.from(before);
  const options = attireOptions();
  const after = writer.appendCharacterMappingAttireEntry(before, options);
  assert.deepEqual(before, snapshot);
  const rows = writer.readRows(after);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].wrestlerId, 100);
  assert.equal(rows[1].fields.attireNum, 4);
  assert.equal(rows[1].fields.newUnk2, 4321);
  for (const [name, value] of Object.entries(options.values)) assert.equal(rows[1].fields[name], value);
  assert.equal(rows[1].fields.unk11, '8192');
  const a = lib.tableAt(before, writer.locateRecords(before).tables[0]);
  const b = lib.tableAt(after, writer.locateRecords(after).tables[0]);
  assert.deepEqual(before.subarray(a.table, a.table + a.osize), after.subarray(b.table, b.table + b.osize));
  assert.throws(() => writer.appendCharacterMappingEntry(before, { templateId: 100, newId: 100 }), /already exists/);
});

test('alternate mapping rejects occupied slots, shared link collisions and incomplete plans', () => {
  const before = makeFixture();
  assert.throws(() => writer.appendCharacterMappingAttireEntry(before, attireOptions({ attireNum: 3 })), /already has/);
  assert.throws(() => writer.appendCharacterMappingAttireEntry(before, attireOptions({ linkId: 1234 })), /already exists/);
  assert.throws(() => writer.appendCharacterMappingAttireEntry(before, attireOptions({ attireNum: 26 })), /1 to 25/);
  assert.throws(() => writer.appendCharacterMappingAttireEntry(before, attireOptions({ values: {} })), /requires characterFolderHash/);
  assert.throws(() => writer.appendCharacterMappingAttireEntry(makeFixture(false), attireOptions()), /does not contain attireNum/);
  const once = writer.appendCharacterMappingAttireEntry(before, attireOptions());
  assert.throws(() => writer.appendCharacterMappingAttireEntry(once, attireOptions({ linkId: 5555 })), /already has/);
  assert.throws(() => writer.appendCharacterMappingAttireEntry(once, attireOptions({ wrestlerId: 101 })), /link ID/);
});

test('2K26 mapping writer clones a selected row and keeps every original row byte-identical', () => {
  const before = makeFixture();
  const beforeVector = writer.locateRecords(before);
  const after = writer.appendCharacterMappingEntry(before, { templateId: 100, newId: 15000, values: { attireNum: 4, characterFolderHash: '0xABCDEF0123456789' } });
  const afterVector = writer.locateRecords(after);
  assert.equal(afterVector.count, beforeVector.count + 1);
  const added = writer.findById(after, afterVector, 15000);
  assert.ok(added);
  assert.equal(added.index, beforeVector.count);
  assert.equal(after.readUInt8(lib.fieldByIndex(added.resolved, 2).at), 4);
  assert.equal(after.readBigUInt64LE(lib.fieldByIndex(added.resolved, 3).at), 0xabcdef0123456789n);
  for (let index = 0; index < beforeVector.count; index += 1) {
    const a = lib.tableAt(before, beforeVector.tables[index]);
    const b = lib.tableAt(after, afterVector.tables[index]);
    assert.ok(before.subarray(a.table, a.table + a.osize).equals(after.subarray(b.table, b.table + b.osize)), `row ${index} differs`);
  }
});

test('2K26 mapping writer edits a supported field and leaves other rows untouched', () => {
  const before = makeFixture();
  const vector = writer.locateRecords(before);
  const target = writer.findById(before, vector, 100);
  assert.ok(target);
  const after = writer.updateCharacterMappingEntry(before, { rowIndex: target.index, expectedWrestlerId: 100, values: { attireNum: 5, unk11: '0xFEDCBA9876543210' } });
  const updated = writer.findById(after, writer.locateRecords(after), 100);
  assert.equal(updated.index, target.index);
  assert.equal(after.readUInt8(lib.fieldByIndex(updated.resolved, 2).at), 5);
  assert.equal(after.readBigUInt64LE(lib.fieldByIndex(updated.resolved, 12).at), 0xfedcba9876543210n);
});

test('2K26 mapping writer can clone the selected row index when wrestler IDs repeat', () => {
  const first = writer.appendCharacterMappingEntry(makeFixture(), { templateId: 100, newId: 101 });
  const second = writer.updateCharacterMappingEntry(first, { rowIndex: 1, expectedWrestlerId: 101, values: { newUnk2: 4321 } });
  const after = writer.appendCharacterMappingEntry(second, { templateIndex: 1, newId: 15000 });
  const rows = writer.readRows(after);
  assert.equal(rows[2].wrestlerId, 15000);
  assert.equal(rows[2].fields.newUnk2, 4321);
});

test('2K26 mapping replace-ID changes only the selected wrestler ID and leaves other fields and rows byte-identical', () => {
  const before = writer.appendCharacterMappingEntry(makeFixture(), { templateId: 100, newId: 101 });
  const beforeRows = writer.readRows(before);
  const beforeVector = writer.locateRecords(before);
  const after = writer.replaceCharacterMappingWrestlerId(before, { rowIndex: 1, expectedWrestlerId: 101, wrestlerId: 15000 });
  const afterRows = writer.readRows(after);
  const afterVector = writer.locateRecords(after);

  assert.equal(afterRows.length, beforeRows.length);
  assert.equal(afterVector.count, beforeVector.count);
  assert.equal(afterRows[1].wrestlerId, 15000);
  for (const key of Object.keys(beforeRows[1].fields)) {
    if (key === 'wrestlerId') continue;
    assert.equal(afterRows[1].fields[key], beforeRows[1].fields[key], `row 1 field ${key} changed`);
  }
  assert.deepEqual(Object.keys(afterRows[1].fields), Object.keys(beforeRows[1].fields));
  assert.deepEqual(afterRows[0], beforeRows[0]);

  for (let index = 0; index < beforeVector.count; index += 1) {
    const a = lib.tableAt(before, beforeVector.tables[index]);
    const b = lib.tableAt(after, afterVector.tables[index]);
    assert.equal(b.osize, a.osize, `row ${index} shape changed`);
    if (index === 1) continue;
    assert.ok(before.subarray(a.table, a.table + a.osize).equals(after.subarray(b.table, b.table + b.osize)), `row ${index} differs`);
  }

  // The selected row must differ in its u16 wrestler-ID field only.
  const rowBefore = lib.tableAt(before, beforeVector.tables[1]);
  const rowAfter = lib.tableAt(after, afterVector.tables[1]);
  const beforeBytes = before.subarray(rowBefore.table, rowBefore.table + rowBefore.osize);
  const afterBytes = after.subarray(rowAfter.table, rowAfter.table + rowAfter.osize);
  const idField = lib.fieldByIndex(rowBefore, 0);
  const local = idField.at - rowBefore.table;
  assert.ok(beforeBytes.subarray(0, local).equals(afterBytes.subarray(0, local)));
  assert.ok(beforeBytes.subarray(local + 2).equals(afterBytes.subarray(local + 2)));
  assert.equal(before.readUInt16LE(idField.at), 101);
  assert.equal(after.readUInt16LE(idField.at), 15000);
});

test('2K26 mapping replace-ID refuses a duplicate ID and names both rows without writing', () => {
  const before = writer.appendCharacterMappingEntry(makeFixture(), { templateId: 100, newId: 101 });
  const snapshot = Buffer.from(before);
  assert.throws(() => writer.replaceCharacterMappingWrestlerId(before, { rowIndex: 1, expectedWrestlerId: 101, wrestlerId: 100 }), /already exists in row 0; row 1 was not changed/);
  assert.throws(() => writer.replaceCharacterMappingWrestlerId(before, { rowIndex: 0, expectedWrestlerId: 100, wrestlerId: 101 }), /already exists in row 1; row 0 was not changed/);
  assert.throws(() => writer.replaceCharacterMappingWrestlerId(before, { rowIndex: 1, expectedWrestlerId: 101, wrestlerId: 101 }), /already exists in row 1/);
  assert.deepEqual(before, snapshot, 'the source buffer is not modified');
});

test('2K26 mapping replace-ID refuses a stale expected ID and invalid input', () => {
  const before = makeFixture();
  const snapshot = Buffer.from(before);
  assert.throws(() => writer.replaceCharacterMappingWrestlerId(before, { rowIndex: 0, expectedWrestlerId: 101, wrestlerId: 15000 }), /now holds wrestler ID 100, not 101/);
  assert.throws(() => writer.replaceCharacterMappingWrestlerId(before, { rowIndex: 0, wrestlerId: 15000 }), /currently displayed ID/);
  assert.throws(() => writer.replaceCharacterMappingWrestlerId(before, { rowIndex: 4, expectedWrestlerId: 100, wrestlerId: 15000 }), /does not identify/);
  assert.throws(() => writer.replaceCharacterMappingWrestlerId(before, { rowIndex: 0, expectedWrestlerId: 100, wrestlerId: 70000 }), /16-bit/);
  assert.deepEqual(before, snapshot);
});

test('2K26 mapping replace-ID runs standalone on a file with no project and leaves the input file untouched', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'charmap-replace-id-'));
  const standalone = path.join(dir, 'Characters', 'CharacterMapping.jsfb');
  fs.mkdirSync(path.dirname(standalone), { recursive: true });
  fs.writeFileSync(standalone, makeFixture());
  const after = writer.replaceCharacterMappingWrestlerId(standalone, { rowIndex: 0, expectedWrestlerId: 100, wrestlerId: 15000 });
  assert.equal(writer.readRows(after)[0].wrestlerId, 15000);
  assert.equal(writer.readRows(fs.readFileSync(standalone))[0].wrestlerId, 100, 'the input file is not modified');
});

test('2K26 mapping writer refuses absent fields and duplicate IDs', () => {
  const before = makeFixture(false);
  assert.throws(() => writer.appendCharacterMappingEntry(before, { templateId: 100, newId: 100 }), /already exists/);
  assert.throws(() => writer.updateCharacterMappingEntry(before, { rowIndex: 0, expectedWrestlerId: 100, values: { attireNum: 5 } }), /does not contain attireNum/);
  const withSecond = writer.appendCharacterMappingEntry(before, { templateId: 100, newId: 101 });
  assert.throws(() => writer.updateCharacterMappingEntry(withSecond, { rowIndex: 0, expectedWrestlerId: 100, values: { wrestlerId: 101 } }), /already exists/);
  const editSecond = writer.updateCharacterMappingEntry(withSecond, { rowIndex: 1, expectedWrestlerId: 101, values: { newUnk2: 4321 } });
  assert.equal(writer.readRows(editSecond)[0].fields.newUnk2, 1234);
  assert.equal(writer.readRows(editSecond)[1].fields.newUnk2, 4321);
});
