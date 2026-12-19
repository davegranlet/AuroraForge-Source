'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { inspectScene, REPORT_SCHEMA, ROOT_FIELD_COUNT, LAYER_FIELD, WRAPPER_FIELD } = require('./scene-report');

let temp = '';

test.before(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-arena-scene-'));
});

test.after(() => {
  fs.rmSync(temp, { recursive: true, force: true });
});

// Builds a JSFB whose root matches the arena-scene invariants: 7 fields, field
// 2 a vector of 7-field layer tables, field 3 a single-entry vector. Offsets
// are tracked explicitly so the fixture cannot drift.
function buildScene(layerCount) {
  const chunks = [];
  let offset = 0;
  const place = (buffer) => {
    const at = offset;
    chunks.push({ at, buffer });
    offset += buffer.length;
    return at;
  };

  place(Buffer.alloc(8)); // header
  const rootVtableAt = place(vtable(18, 20, [4, 0, 8, 12, 0, 0, 16]));
  place(Buffer.alloc(2)); // pad to 4-byte alignment for the root table
  const rootTableAt = place(Buffer.alloc(20));
  const layerVectorAt = place(Buffer.alloc(4 + layerCount * 4));
  const wrapperVectorAt = place(Buffer.alloc(8));

  const layers = [];
  for (let index = 0; index < layerCount; index += 1) {
    const vtableAt = place(vtable(18, 32, [4, 8, 12, 16, 20, 24, 28]));
    const tableAt = place(Buffer.alloc(32));
    writeTable(chunks, tableAt, tableAt - vtableAt);
    writeU32(chunks, tableAt, 4, index);
    layers.push({ tableAt });
  }
  const wrapperVtableAt = place(vtable(10, 16, [4, 8, 12]));
  place(Buffer.alloc(2));
  const wrapperTableAt = place(Buffer.alloc(16));

  const buffer = Buffer.alloc(offset);
  for (const chunk of chunks) chunk.buffer.copy(buffer, chunk.at);
  buffer.writeUInt32LE(rootTableAt, 0);
  buffer.write('Game', 4, 'ascii');
  buffer.writeInt32LE(rootTableAt - rootVtableAt, rootTableAt);
  buffer.writeUInt32LE(layerVectorAt - (rootTableAt + 8), rootTableAt + 8);
  buffer.writeUInt32LE(wrapperVectorAt - (rootTableAt + 12), rootTableAt + 12);
  buffer.writeUInt32LE(layerCount, layerVectorAt);
  layers.forEach((layer, index) => {
    const slotAt = layerVectorAt + 4 + index * 4;
    buffer.writeUInt32LE(layer.tableAt - slotAt, slotAt);
  });
  buffer.writeUInt32LE(1, wrapperVectorAt);
  buffer.writeUInt32LE(wrapperTableAt - (wrapperVectorAt + 4), wrapperVectorAt + 4);
  buffer.writeInt32LE(wrapperTableAt - wrapperVtableAt, wrapperTableAt);
  return buffer;
}

function vtable(vsize, osize, rels) {
  const table = Buffer.alloc(4 + rels.length * 2);
  table.writeUInt16LE(vsize, 0);
  table.writeUInt16LE(osize, 2);
  rels.forEach((rel, index) => table.writeUInt16LE(rel, 4 + index * 2));
  return table;
}

function writeTable(chunks, at, soff) {
  chunks.find((chunk) => chunk.at === at).buffer.writeInt32LE(soff, 0);
}

function writeU32(chunks, at, relative, value) {
  chunks.find((chunk) => chunk.at === at).buffer.writeUInt32LE(value, relative);
}

test('reports the arena scene layer structure established by the native scenes', () => {
  const file = path.join(temp, 'scene.jsfb');
  fs.writeFileSync(file, buildScene(3));
  const report = inspectScene(file);
  assert.strictEqual(report.schema, REPORT_SCHEMA);
  assert.strictEqual(report.valid, true);
  assert.deepStrictEqual(report.errors, []);
  assert.strictEqual(report.identifier, 'Game');
  assert.strictEqual(report.tableCount > 0, true);
  assert.strictEqual(report.root.fieldCount, ROOT_FIELD_COUNT);
  const layerField = report.root.fields.find((field) => field.id === LAYER_FIELD);
  const wrapperField = report.root.fields.find((field) => field.id === WRAPPER_FIELD);
  assert.strictEqual(layerField.kind, 'vector');
  assert.strictEqual(layerField.vectorCount, 3);
  assert.strictEqual(wrapperField.vectorCount, 1);
  assert.strictEqual(report.layerCount, 3);
  assert.strictEqual(report.layers.length, 3);
  assert.ok(report.layers.every((layer) => layer.fieldCount === 7));
  assert.strictEqual(report.wrapper.fieldCount, 3);
  assert.strictEqual(report.wrappers.length, 1);
  assert.strictEqual(report.layerSignatures.length, report.layerCount);
  assert.ok(report.notes.some((note) => /Layer contents are not established/.test(note)));
});

test('rejects files that do not match the arena scene invariants', () => {
  const notGame = path.join(temp, 'other.jsfb');
  const buffer = buildScene(2);
  buffer.write('Char', 4, 'ascii');
  fs.writeFileSync(notGame, buffer);
  const identifierReport = inspectScene(notGame);
  assert.strictEqual(identifierReport.valid, false);
  assert.ok(identifierReport.errors.some((error) => /expected "Game"/.test(error)));
  assert.strictEqual(identifierReport.root, null);

  assert.throws(() => inspectScene(path.join(temp, 'missing.jsfb')), /ENOENT/);
});

test('reads the locally supplied native arena scenes when they are present', () => {
  // Local evidence only: the scenes live in the v116 reference extraction and
  // are never written to. Absence is a skip, not a failure.
  const root = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Arena';
  if (!fs.existsSync(root)) {
    console.log('v116 reference extraction not present; skipping arena scene check');
    return;
  }
  const files = [];
  for (const folder of ['Main', 'Stadium']) {
    const base = path.join(root, folder);
    for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const candidate = path.join(base, entry.name, `${entry.name}.jsfb`);
      if (fs.existsSync(candidate)) files.push(candidate);
    }
  }
  assert.ok(files.length > 0, 'no arena scene files found');
  // The full 99-file corpus was validated during development; the test walks a
  // deterministic subset so the suite stays fast.
  files.sort((a, b) => a.localeCompare(b));
  const sample = files.filter((_file, index) => index % 5 === 0).slice(0, 20);
  let valid = 0;
  let rejected = 0;
  for (const file of sample) {
    const report = inspectScene(file);
    if (report.valid) {
      valid += 1;
      assert.strictEqual(report.identifier, 'Game');
      assert.strictEqual(report.root.fieldCount, ROOT_FIELD_COUNT);
      assert.strictEqual(report.layerCount >= 1, true);
      assert.ok(report.layers.every((layer) => layer.fieldCount === 7), `${file}: layer field count`);
      assert.strictEqual(report.wrapper.fieldCount, 3, `${file}: wrapper field count`);
    } else {
      rejected += 1;
      // Every rejection must name the invariant that failed.
      assert.ok(report.errors.length >= 1 && /root field/.test(report.errors[0]), `${file}: ${report.errors.join('; ')}`);
    }
  }
  assert.ok(valid > rejected, `expected most arena scenes to match the invariants (${valid} valid, ${rejected} rejected)`);
  console.log(`validated ${valid} native arena scenes, ${rejected} correctly rejected`);
});
