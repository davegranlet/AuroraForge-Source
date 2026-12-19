'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { diffJsfbFiles, summarize, findRecordVector } = require('./diff-jsfb-tables');

// Builds a JSFB/FlatBuffer file with the same table shapes observed in the real
// MatchTypeData.jsfb fixtures: a root table with one vector of 5-field records,
// where field 4 of each record points at a vector of 2-field sub-tables.
// rels are [7, 8, 12, 20, 16] so field 0 is 1 byte wide and field 3 is 8 bytes.
function buildJsfb(ident, records) {
  const chunks = [];
  let offset = 0;
  const place = (buffer) => {
    const at = offset;
    chunks.push({ at, buffer });
    offset += buffer.length;
    return at;
  };
  const pad = (size) => place(Buffer.alloc(size));

  place(Buffer.alloc(8)); // header: root offset + identifier, patched later
  const rootVtable = Buffer.alloc(6);
  rootVtable.writeUInt16LE(6, 0);
  rootVtable.writeUInt16LE(8, 2);
  rootVtable.writeUInt16LE(4, 4);
  const rootVtableAt = place(rootVtable);
  pad(2);
  const rootTableAt = place(Buffer.alloc(8));
  const recordVectorAt = place(Buffer.alloc(4 + records.length * 4));

  const recordLayout = records.map((record) => {
    const vtable = Buffer.alloc(14);
    vtable.writeUInt16LE(14, 0);
    vtable.writeUInt16LE(28, 2);
    [7, 8, 12, 20, 16].forEach((rel, index) => vtable.writeUInt16LE(rel, 4 + index * 2));
    const vtableAt = place(vtable);
    const tableAt = place(Buffer.alloc(28));
    const table = chunks.find((chunk) => chunk.at === tableAt).buffer;
    table.writeInt32LE(tableAt - vtableAt, 0);
    table.writeUInt8(record.f0 & 0xff, 7);
    table.writeUInt32LE(record.f1 >>> 0, 8);
    table.writeUInt32LE(record.f2 >>> 0, 12);
    table.writeUInt32LE(record.f4 >>> 0, 16);
    table.writeBigUInt64LE(BigInt(record.f3), 20);    const subVectorAt = place(Buffer.alloc(4 + record.subs.length * 4));
    const subVector = chunks.find((chunk) => chunk.at === subVectorAt).buffer;
    subVector.writeUInt32LE(record.subs.length, 0);
    const subLayout = record.subs.map((sub) => {
      const subVtable = Buffer.alloc(8);
      subVtable.writeUInt16LE(8, 0);
      subVtable.writeUInt16LE(12, 2);
      subVtable.writeUInt16LE(7, 4);
      subVtable.writeUInt16LE(8, 6);
      const subVtableAt = place(subVtable);
      const subTableAt = place(Buffer.alloc(12));
      const subTable = chunks.find((chunk) => chunk.at === subTableAt).buffer;
      subTable.writeInt32LE(subTableAt - subVtableAt, 0);
      subTable.writeUInt8(sub.f0 & 0xff, 7);
      subTable.writeUInt32LE(sub.f1 >>> 0, 8);
      return { tableAt: subTableAt };
    });
    return { tableAt, subVectorAt, subLayout, subs: record.subs };
  });

  const buffer = Buffer.alloc(offset);
  for (const chunk of chunks) chunk.buffer.copy(buffer, chunk.at);
  buffer.writeUInt32LE(rootTableAt, 0);
  buffer.write(ident, 4, 'ascii');
  buffer.writeInt32LE(rootTableAt - rootVtableAt, rootTableAt);
  buffer.writeUInt32LE(recordVectorAt - (rootTableAt + 4), rootTableAt + 4);
  buffer.writeUInt32LE(records.length, recordVectorAt);
  recordLayout.forEach((layout, index) => {
    const slotAt = recordVectorAt + 4 + index * 4;
    buffer.writeUInt32LE(layout.tableAt - slotAt, slotAt);
    buffer.writeUInt32LE(layout.subVectorAt - (layout.tableAt + 16), layout.tableAt + 16);
    buffer.writeUInt32LE(layout.subs.length, layout.subVectorAt);
    layout.subLayout.forEach((sub, subIndex) => {
      const subSlotAt = layout.subVectorAt + 4 + subIndex * 4;
      buffer.writeUInt32LE(sub.tableAt - subSlotAt, subSlotAt);
    });
  });
  return buffer;
}

function writeFixture(dir, name, ident, records) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, buildJsfb(ident, records));
  return file;
}

const baseRecords = [
  { f0: 0x20, f1: 0x78d63fad, f2: 0x85818802, f3: '0x0c2863897c83a9e8', f4: 12, subs: [{ f0: 0x8e, f1: 0x5f6164c0 }] },
  { f0: 0x11, f1: 0x0a0b0c0d, f2: 0x0e0f1011, f3: '0x0000000000000000', f4: 12, subs: [{ f0: 0x33, f1: 0x44556677 }] }
];

let temp = '';

test.before(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-jsfb-diff-'));
});

test.after(() => {
  fs.rmSync(temp, { recursive: true, force: true });
});

test('summarizes a synthetic JSFB graph and finds the record vector', () => {
    const file = writeFixture(temp, 'base.jsfb', 'Matc', baseRecords);
    const summary = summarize(file);
    assert.strictEqual(summary.identifier, 'Matc');
    assert.strictEqual(summary.recordCount, 2);
    assert.strictEqual(summary.truncated, false);
    assert.strictEqual(summary.recordVector.count, 2);
    assert.strictEqual(summary.recordVector.fromField, 0);
    assert.strictEqual(summary.records[0].fieldCount, 5);
    assert.strictEqual(summary.records[0].fields[0].storageWidth, 1);
    assert.strictEqual(summary.records[0].fields[3].storageWidth, 8);
    assert.strictEqual(summary.records[0].vectors.length, 1);
    assert.strictEqual(summary.records[0].vectors[0].fromField, 4);
    assert.strictEqual(summary.records[0].vectors[0].count, 1);
    assert.strictEqual(summary.records[0].vectors[0].entries.length, 1);
    assert.strictEqual(summary.records[0].vectors[0].entries[0].fields[0].storageBytes, '8E');
    assert.strictEqual(summary.records[0].vectors[0].entries[0].fields[1].storageBytes, 'C064615F');
    assert.strictEqual(summary.recordVector.tableEntries, 2);
    assert.strictEqual(summary.recordVector.depth, 0);
  });

  test('reports appended nested entries and unchanged top-level records', () => {
    const a = writeFixture(temp, 'a.jsfb', 'Matc', baseRecords);
    const appended = baseRecords.map((record, index) => (index === 0
      ? { ...record, subs: record.subs.concat([{ f0: 0x12, f1: 0x6e0c1079 }, { f0: 0x60, f1: 0x7fc45cd2 }]) }
      : record));
    const b = writeFixture(temp, 'b.jsfb', 'Matc', appended);
    const diff = diffJsfbFiles(a, b);
    assert.strictEqual(diff.summary.byteEqual, false);
    assert.strictEqual(diff.summary.identifierEqual, true);
    assert.strictEqual(diff.summary.recordCountA, 2);
    assert.strictEqual(diff.summary.recordCountB, 2);
    assert.strictEqual(diff.summary.recordsChanged, 1);
    assert.strictEqual(diff.summary.nestedVectorChanges, 3);
    assert.strictEqual(diff.records[1].status, 'same');
    const changed = diff.records[0];
    assert.strictEqual(changed.status, 'changed');
    const kinds = changed.changes.map((change) => `${change.kind}@${change.path}`);
    assert.ok(kinds.includes('vectorCount@record[0]f4'));
    const added = changed.changes.filter((change) => change.kind === 'entryAdded');
    assert.strictEqual(added.length, 2);
    assert.deepStrictEqual(added.map((change) => change.b.fields.map((field) => field.storageBytes)), [['12', '79100C6E'], ['60', 'D25CC47F']]);
    assert.strictEqual(changed.changes.some((change) => change.kind === 'value'), false);
  });

  test('reports a removed nested entry and a changed inline value', () => {
    const a = writeFixture(temp, 'c.jsfb', 'Matc', baseRecords);
    const shrunk = baseRecords.map((record, index) => (index === 1
      ? { ...record, subs: [{ f0: 0x99, f1: 0x11223344 }], f1: 0x0a0b0c0e }
      : record));
    const b = writeFixture(temp, 'd.jsfb', 'Matc', shrunk);
    const diff = diffJsfbFiles(a, b);
    assert.strictEqual(diff.summary.recordsChanged, 1);
    const changed = diff.records[1];
    const kinds = changed.changes.map((change) => `${change.kind}@${change.path}${change.field === undefined ? '' : `:${change.field}`}`);
    assert.ok(kinds.includes('value@record[1]:1'));
    assert.ok(kinds.includes('entryRemoved@record[1]f4'));
    assert.ok(kinds.includes('entryAdded@record[1]f4'));
    const removed = changed.changes.find((change) => change.kind === 'entryRemoved');
    assert.deepStrictEqual(removed.a.fields.map((field) => field.storageBytes), ['33', '77665544']);
    const added = changed.changes.find((change) => change.kind === 'entryAdded');
    assert.deepStrictEqual(added.b.fields.map((field) => field.storageBytes), ['99', '44332211']);
  });

  test('reports added and removed top-level records and identical files', () => {
    const a = writeFixture(temp, 'e.jsfb', 'Matc', baseRecords);
    const longer = baseRecords.concat([{ f0: 0x44, f1: 0x55667788, f2: 0x99aabbcc, f3: '0102030405060708', f4: 12, subs: [] }]);
    const b = writeFixture(temp, 'f.jsfb', 'Matc', longer);
    const diff = diffJsfbFiles(a, b);
    assert.strictEqual(diff.summary.recordsAdded, 1);
    assert.strictEqual(diff.summary.recordsRemoved, 0);
    assert.strictEqual(diff.records[2].status, 'added');
    assert.strictEqual(diff.records[0].status, 'same');

    const same = diffJsfbFiles(a, a);
    assert.strictEqual(same.summary.byteEqual, true);
    assert.strictEqual(same.summary.recordsChanged, 0);
    assert.strictEqual(same.summary.tableCountDelta, 0);
    assert.deepStrictEqual(same.summary.stringsAdded, []);
    assert.deepStrictEqual(same.summary.shapeDeltas, []);

    const c = writeFixture(temp, 'g.jsfb', 'Rule', baseRecords);
    const other = diffJsfbFiles(a, c);
    assert.strictEqual(other.summary.identifierEqual, false);
    assert.strictEqual(other.summary.recordCountDelta, 0);
  });

  test('rejects unreadable input instead of guessing', () => {
    assert.throws(() => summarize(path.join(temp, 'missing.jsfb')), /ENOENT|no such file/);
    const broken = path.join(temp, 'broken.jsfb');
    fs.writeFileSync(broken, Buffer.from('nope'));
    assert.throws(() => summarize(broken), /root offset/);
  });

  console.log('JSFB table differ test passed.');

