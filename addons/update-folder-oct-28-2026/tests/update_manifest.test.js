'use strict';
// Offline tests for the update-folder delta manifest.
//   node --test addons/update-folder-oct-28-2026/tests/*.test.js
// Real-pack test gated on AURORA_ADDONS_INPUT and AURORA_2K26_EXTRACT (the
// latter already is the \Root directory).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { build, classifySdb } = require('../src/update_manifest');
const { applyPatches } = require('../../../animation/tools/jsfb-field-editor');
const { summarize } = require('../../../animation/tools/diff-jsfb-tables');

const REPO = path.resolve(__dirname, '..', '..', '..');
const FIXTURE = path.join(REPO, 'animation', 'tools', 'fixtures', 'matchtype', 'Rules', 'GameTypeData.jsfb');
const ADDONS = process.env.AURORA_ADDONS_INPUT;
const EXTRACT = process.env.AURORA_2K26_EXTRACT;
const PACK = ADDONS ? path.join(ADDONS, 'UPDATE FOLDER OCT 28 2026', 'UPDATE FOLDER') : null;
const haveReal = Boolean(PACK && EXTRACT && fs.existsSync(PACK) && fs.existsSync(EXTRACT));

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'upd-')); }
function write(file, data) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data); }

function sdb(version, records) {
  const header = Buffer.alloc(8 + records.length * 12);
  header.writeUInt32LE(version, 0); header.writeUInt32LE(records.length, 4);
  let offset = header.length;
  records.forEach((record, index) => {
    const at = 8 + index * 12;
    header.writeUInt32LE(offset, at); header.writeUInt32LE(record.data.length, at + 4); header.writeUInt32LE(record.id, at + 8);
    offset += record.data.length;
  });
  return Buffer.concat([header, ...records.map((record) => record.data)]);
}

test('classifies stock copies and in-place field edits', () => {
  const dir = tmp();
  const ref = path.join(dir, 'ref', 'Rules');
  const pack = path.join(dir, 'pack', 'Rules');
  fs.mkdirSync(ref, { recursive: true });
  fs.mkdirSync(pack, { recursive: true });
  fs.copyFileSync(FIXTURE, path.join(ref, 'GameTypeData.jsfb'));
  const info = summarize(FIXTURE);
  const table = info.records[18].tableOffset;
  applyPatches(FIXTURE, path.join(pack, 'GameTypeData.jsfb'), [{ table, field: 5, value: 0x11223344 }]);
  fs.copyFileSync(FIXTURE, path.join(ref, 'Other.jsfb'));
  fs.copyFileSync(FIXTURE, path.join(pack, 'Other.jsfb'));
  const manifest = build(path.join(dir, 'pack'), { reference: path.join(dir, 'ref') });
  assert.deepEqual(manifest.totals, { files: 2, stock: 1, changed: 1, new: 0, unclassified: 0 });
  const changed = manifest.files.find((file) => file.class === 'changed');
  assert.equal(changed.changeKind, 'in-place');
  assert.equal(changed.patchable, 'field-editor');
  assert.equal(changed.delta.recordsChanged, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('SDB comparison reports added ids and raw-store handling', () => {
  const dir = tmp();
  const ref = path.join(dir, 'ref.sdb');
  const pack = path.join(dir, 'pack.sdb');
  write(ref, sdb(0, []));
  write(pack, sdb(0, [{ id: 42, data: Buffer.from([1]) }]));
  const row = classifySdb(pack, ref);
  assert.equal(row.recordsA, 0);
  assert.equal(row.recordsB, 1);
  assert.equal(row.added, 1);
  assert.equal(row.removed, 0);
  assert.equal(row.changeKind, 'raw-store');
  assert.equal(row.patchable, 'raw-only');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a non-JSFB changed file is classified other', () => {
  const dir = tmp();
  write(path.join(dir, 'ref', 'X', 'a.txt'), 'AAAA');
  write(path.join(dir, 'pack', 'X', 'a.txt'), 'AAAAA');
  const manifest = build(path.join(dir, 'pack'), { reference: path.join(dir, 'ref') });
  const row = manifest.files[0];
  assert.equal(row.class, 'changed');
  assert.equal(row.changeKind, 'other');
  assert.equal(row.patchable, 'no');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the real update folder: 48 files, 30 stock, 18 changed', { skip: !haveReal }, () => {
  const manifest = build(PACK, { reference: EXTRACT });
  assert.deepEqual(manifest.totals, { files: 48, stock: 30, changed: 18, new: 0, unclassified: 0 });
  assert.deepEqual(manifest.errors, []);
  const sdbRow = manifest.files.find((file) => file.rel === 'Sdb/ENG.sdb');
  assert.equal(sdbRow.changeKind, 'raw-store');
  assert.equal(sdbRow.recordsA, 113838);
  assert.equal(sdbRow.recordsB, 113992);
  assert.equal(sdbRow.added, 154);
  assert.equal(sdbRow.removed, 0);
  const families = manifest.families;
  assert.equal(families.Roster.stock + families.Roster.changed, 4);
  assert.equal(families.CreateShow.stock + families.CreateShow.changed, 12);
  const kinds = new Set(manifest.files.filter((file) => file.class === 'changed').map((file) => file.changeKind));
  for (const kind of ['append', 'append+changes', 'large-append-or-structural', 'large-in-place-or-repack', 'raw-store']) {
    assert.ok(kinds.has(kind), kind);
  }
});
