'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createJsfbEditorService } = require('./jsfb-editor-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const skeleton = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe');

function service() {
  return createJsfbEditorService({
    appRoot,
    bundledToolPath: (...parts) => path.join(appRoot, 'tools', ...parts)
  });
}

test('JSFB editor inspects a real character mapping table', () => {
  const result = service().inspectFile(path.join(skeleton, 'Characters', 'CharacterMapping.jsfb'));
  assert.strictEqual(result.identifier, 'Char');
  assert.strictEqual(result.schemaInfo.name, 'Character mapping');
  assert.strictEqual(result.schemaInfo.status, 'writer');
  assert.ok(result.bytes > 1000);
  assert.ok(result.recordCount > 0);
  assert.ok(result.records[0].fields.length > 0);
  assert.strictEqual(result.tree.kind, 'table');
});

test('JSFB editor inspects a read-only table without claiming a writer', () => {
  const result = service().inspectFile(path.join(skeleton, 'Roster', 'CharMoveSetDataTable.jsfb'));
  assert.strictEqual(result.identifier, 'Char');
  assert.strictEqual(result.schemaInfo.name, 'Character movesets');
  assert.strictEqual(result.schemaInfo.status, 'writer');
});

test('JSFB editor follows MovieDataTable root table links before testing vector shape', () => {
  const result = service().inspectFile(path.join(skeleton, 'Movies', 'MovieDataTable.jsfb'));
  assert.strictEqual(result.identifier, 'Movi');
  assert.strictEqual(result.schemaInfo.status, 'writer');
  assert.strictEqual(result.schemaInfo.route, 'gfx-manager.html');
  assert.strictEqual(result.schemaInfo.action, 'Open GFX Manager');
  const rootFields = new Map(result.tree.fields.map((field) => [field.field, field]));
  const expectedCounts = new Map([[0, 3975], [1, 604], [2, 118]]);
  for (const [fieldId, count] of expectedCounts) {
    const rootField = rootFields.get(fieldId);
    assert.strictEqual(rootField.pointer.kind, 'table');
    assert.strictEqual(rootField.child.fields[0].pointer.kind, 'vector');
    assert.strictEqual(rootField.child.fields[0].pointer.count, count);
  }
  assert.strictEqual(result.recordCount, 0);
  assert.deepStrictEqual(result.records, []);
});

test('JSFB editor scans a folder and groups tables', () => {
  const scan = service().scanFolder(skeleton);
  assert.ok(scan.total > 0);
  assert.ok(scan.groups.length > 0);
  assert.ok(scan.groups.some((group) => group.folder === 'Characters'));
  assert.ok(scan.groups.some((group) => group.folder === 'Roster'));
});

test('JSFB editor exports a structure report', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsfb-export-'));
  const output = path.join(dir, 'character-mapping.json');
  const result = service().exportStructure(path.join(skeleton, 'Characters', 'CharacterMapping.jsfb'), output);
  assert.ok(fs.existsSync(output));
  assert.strictEqual(result.identifier, 'Char');
  const parsed = JSON.parse(fs.readFileSync(output, 'utf8'));
  assert.strictEqual(parsed.schema, 'aurora-forge-jsfb-editor/v1');
  assert.strictEqual(parsed.identifier, 'Char');
});

test('JSFB editor refuses non-jsfb files', () => {
  assert.throws(() => service().inspectFile(path.join(skeleton, 'Roster', 'missing.txt')), /regular .jsfb|ENOENT/);
});

test('a zlib-wrapped JSFB opens and reports the wrapper', () => {
  const zlib = require('node:zlib');
  const source = fs.readFileSync(path.join(skeleton, 'Characters', 'CharacterMapping.jsfb'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsfb-zlib-'));
  try {
    const file = path.join(dir, 'wrapped.jsfb');
    fs.writeFileSync(file, zlib.deflateSync(source));
    const inspection = service().inspectFile(file);
    assert.strictEqual(inspection.wrapper, 'zlib');
    assert.strictEqual(inspection.identifier, 'Char');
    const fields = service().listFields(file);
    assert.ok(fields.count > 0);
    assert.throws(() => service().writeFields(file, path.join(dir, 'out.jsfb'), [{ table: inspection.rootOffset, field: 0 }]),
      /wrapped \(zlib\)/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a short-prefixed JSFB opens, and a garbage file reports its first bytes', () => {
  const source = fs.readFileSync(path.join(skeleton, 'Characters', 'CharacterMapping.jsfb'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsfb-prefix-'));
  try {
    const prefixed = path.join(dir, 'prefixed.jsfb');
    fs.writeFileSync(prefixed, Buffer.concat([Buffer.from([1, 0, 0, 0]), source]));
    const inspection = service().inspectFile(prefixed);
    assert.strictEqual(inspection.wrapper, '4-byte prefix');
    assert.strictEqual(inspection.prefixBytes, 4);
    assert.strictEqual(inspection.identifier, 'Char');

    const garbage = path.join(dir, 'garbage.jsfb');
    fs.writeFileSync(garbage, Buffer.from('this is not a flatbuffer at all'));
    assert.throws(() => service().inspectFile(garbage), /not a readable JSFB: the first bytes \(.*\)/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('JSFB editor does not special-case Hide control data', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsfb-protected-'));
  const file = path.join(dir, 'HideCtrlData.hidelink.jsfb');
  fs.writeFileSync(file, Buffer.from('not a normal table'));
  assert.throws(() => service().inspectFile(file));
});

// Minimal JSFB builder with the same table shapes as the real MatchTypeData
// fixtures: a root table whose field 0 is a vector of 5-field records, where
// field 4 of each record is a vector of 2-field sub-tables.
function buildTable(records) {
  const chunks = [];
  let offset = 0;
  const place = (buffer) => {
    const at = offset;
    chunks.push({ at, buffer });
    offset += buffer.length;
    return at;
  };
  place(Buffer.alloc(8));
  const rootVtable = Buffer.alloc(6);
  rootVtable.writeUInt16LE(6, 0);
  rootVtable.writeUInt16LE(8, 2);
  rootVtable.writeUInt16LE(4, 4);
  const rootVtableAt = place(rootVtable);
  place(Buffer.alloc(2));
  const rootTableAt = place(Buffer.alloc(8));
  const recordVectorAt = place(Buffer.alloc(4 + records.length * 4));
  const layout = records.map((record) => {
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
    table.writeBigUInt64LE(BigInt(record.f3), 20);
    const subVectorAt = place(Buffer.alloc(4 + record.subs.length * 4));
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
  buffer.write('Matc', 4, 'ascii');
  buffer.writeInt32LE(rootTableAt - rootVtableAt, rootTableAt);
  buffer.writeUInt32LE(recordVectorAt - (rootTableAt + 4), rootTableAt + 4);
  buffer.writeUInt32LE(records.length, recordVectorAt);
  layout.forEach((entry, index) => {
    const slotAt = recordVectorAt + 4 + index * 4;
    buffer.writeUInt32LE(entry.tableAt - slotAt, slotAt);
    buffer.writeUInt32LE(entry.subVectorAt - (entry.tableAt + 16), entry.tableAt + 16);
    buffer.writeUInt32LE(entry.subs.length, entry.subVectorAt);
    entry.subLayout.forEach((sub, subIndex) => {
      const subSlotAt = entry.subVectorAt + 4 + subIndex * 4;
      buffer.writeUInt32LE(sub.tableAt - subSlotAt, subSlotAt);
    });
  });
  return buffer;
}

const compareRecords = [
  { f0: 0x20, f1: 0x78d63fad, f2: 0x85818802, f3: '0x0c2863897c83a9e8', f4: 12, subs: [{ f0: 0x8e, f1: 0x5f6164c0 }] },
  { f0: 0x11, f1: 0x0a0b0c0d, f2: 0x0e0f1011, f3: '0x0000000000000000', f4: 12, subs: [{ f0: 0x33, f1: 0x44556677 }] }
];

test('JSFB editor compares two tables and reports nested changes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsfb-compare-'));
  try {
    const baseFile = path.join(dir, 'base.jsfb');
    const changedFile = path.join(dir, 'changed.jsfb');
    fs.writeFileSync(baseFile, buildTable(compareRecords));
    const appended = compareRecords.map((record, index) => (index === 0
      ? { ...record, subs: record.subs.concat([{ f0: 0x12, f1: 0x6e0c1079 }, { f0: 0x60, f1: 0x7fc45cd2 }]) }
      : record));
    fs.writeFileSync(changedFile, buildTable(appended));
    const report = service().compareFiles(baseFile, changedFile);
    assert.strictEqual(report.schema, 'aurora-forge-jsfb-compare/v1');
    assert.strictEqual(report.a.identifier, 'Matc');
    assert.strictEqual(report.summary.byteEqual, false);
    assert.strictEqual(report.summary.identifierEqual, true);
    assert.strictEqual(report.summary.recordCountDelta, 0);
    assert.strictEqual(report.summary.recordsChanged, 1);
    assert.strictEqual(report.summary.recordsAdded, 0);
    assert.strictEqual(report.summary.recordsRemoved, 0);
    assert.strictEqual(report.summary.nestedVectorChanges, 3);
    assert.strictEqual(report.changes.length, 1);
    assert.strictEqual(report.changes[0].index, 0);
    const kinds = report.changes[0].changes.map((change) => change.kind);
    assert.ok(kinds.includes('vectorCount'));
    assert.strictEqual(kinds.filter((kind) => kind === 'entryAdded').length, 2);
    const count = report.changes[0].changes.find((change) => change.kind === 'vectorCount');
    assert.strictEqual(count.a.count, 1);
    assert.strictEqual(count.b.count, 3);
    const added = report.changes[0].changes.filter((change) => change.kind === 'entryAdded');
    assert.deepStrictEqual(added.map((change) => change.b.fields), [['12', '79100C6E'], ['60', 'D25CC47F']]);
    assert.strictEqual(report.truncated, false);

    const same = service().compareFiles(baseFile, baseFile);
    assert.strictEqual(same.summary.byteEqual, true);
    assert.strictEqual(same.summary.recordsChanged, 0);
    assert.strictEqual(same.changes.length, 0);

    const other = path.join(dir, 'other.txt');
    fs.writeFileSync(other, 'not a table');
    assert.throws(() => service().compareFiles(baseFile, other), /Only .jsfb files can be compared/);
    assert.throws(() => service().compareFiles(path.join(dir, 'missing.jsfb'), baseFile), /ENOENT/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
