'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('./jsfb-append-lib');
const w = require('./append-2k26-profile-attire');
const render = require('./resolve-2k26-attire-render');

function fixture() {
  const b = Buffer.alloc(148);
  b.writeUInt32LE(16, 0); b.write('Char', 4);
  [6, 8, 4].forEach((v,i) => b.writeUInt16LE(v, 8+i*2));
  b.writeInt32LE(8, 16); b.writeUInt32LE(4, 20);
  b.writeUInt32LE(2, 24); b.writeUInt32LE(28, 28); b.writeUInt32LE(40, 32);
  [8, 12, 6, 8].forEach((v,i) => b.writeUInt16LE(v, 40+i*2));
  b.writeInt32LE(16, 56); b.writeUInt16LE(100, 62); b.writeUInt32LE(48, 64);
  b.writeInt32LE(32, 72); b.writeUInt16LE(101, 78); b.writeUInt32LE(48, 80);
  [14, 8, 0, 0, 0, 0, 4].forEach((v,i) => b.writeUInt16LE(v, 88+i*2));
  b.writeInt32LE(24, 112); b.writeUInt32LE(28, 116);
  b.writeInt32LE(40, 128); b.writeUInt32LE(12, 132);
  return b;
}
const values = { nameSdbId: 0xffffffff, unc2: '18364758544493064720', unc3: 5, emptyField4: 0, attireId: 3, linkId: 1234, renderHash: '18446744073709551615' };

test('default render reads the first profile attire, including absent render, and refuses empty list', () => {
  assert.throws(() => render.defaultAttireRender(fixture(), 100), /no existing attire/);
  const one = w.appendProfileAttire(fixture(), { wrestlerId: 100, values });
  const two = w.appendProfileAttire(one, { wrestlerId: 100, values: { ...values, linkId: 1235, renderHash: '123' } });
  assert.equal(render.defaultAttireRender(two, 100).renderHash, values.renderHash);
  const absent = w.appendProfileAttire(fixture(), { wrestlerId: 100, values: { ...values, renderHash: null } });
  assert.equal(render.defaultAttireRender(absent, 100).renderHash, '0');
});

test('custom render hashes the virtual tex path and keeps the DDS authoring path', () => {
  const r = render.customAttireRender('Sample', 14000, 2);
  assert.equal(r.ddsPath, 'ui/assets/roster/typea/sample_attire2.dds');
  assert.equal(r.archivePath, 'ui/assets/roster/typea/sample_attire2.tex');
  assert.notEqual(r.renderHash, '0');
  assert.throws(() => render.customAttireRender('../escape', 14000, 2));
});

test('new profile attire distinguishes absent optional fields from explicit zero', () => {
  const out = w.appendProfileAttire(fixture(), { wrestlerId: 100, values: { ...values, unc2: null, unc3: null, emptyField4: null, attireId: null } });
  const row = lib.tableAt(out, w.profiles(out).find(p => p.id === 100).attireVector.tables[0]);
  for (const index of [1, 2, 3, 4]) assert.equal(lib.fieldByIndex(row, index), null);
  for (const index of [0, 5, 6]) assert.ok(lib.fieldByIndex(row, index));
});

test('profile attire appends to empty shared vector without changing another profile', () => {
  const src = fixture(), snapshot = Buffer.from(src);
  const out = w.appendProfileAttire(src, { wrestlerId: 100, values });
  assert.deepEqual(src, snapshot);
  assert.deepEqual(w.readProfileAttires(out, 100), [values]);
  assert.deepEqual(w.readProfileAttires(out, 101), []);
  const twice = w.appendProfileAttire(out, { wrestlerId: 100, values: { ...values, linkId: 1235 } });
  assert.deepEqual(w.readProfileAttires(twice, 100), [values, { ...values, linkId: 1235 }]);
});

test('profile attire retains omitted fields and raw old rows during relocation', () => {
  const src = w.appendProfileAttire(fixture(), { wrestlerId: 100, values });
  const p = w.profiles(src).find(p => p.id === 100);
  const row = lib.tableAt(src, p.attireVector.tables[0]);
  src.writeUInt16LE(0, row.vtable + 6); // absent unc2: preserve presence and old padding
  const expected = w.readProfileAttires(src, 100);
  const out = w.appendProfileAttire(src, { wrestlerId: 100, values: { ...values, linkId: 1235 } });
  assert.deepEqual(w.readProfileAttires(out, 100)[0], expected[0]);
  const copy = lib.tableAt(out, w.profiles(out).find(p => p.id === 100).attireVector.tables[0]);
  assert.equal(lib.fieldByIndex(copy, 1), null);
  assert.deepEqual(out.subarray(copy.table+4,copy.table+copy.osize),src.subarray(row.table+4,row.table+row.osize));
});

test('profile attire refuses duplicate links, unsafe hashes, unknown fields and missing values', () => {
  const src = w.appendProfileAttire(fixture(), { wrestlerId: 100, values });
  assert.throws(() => w.appendProfileAttire(src, { wrestlerId: 101, values }), /already exists/);
  assert.throws(() => w.appendProfileAttire(fixture(), { wrestlerId: 999, values }), /uniquely/);
  assert.throws(() => w.appendProfileAttire(fixture(), { wrestlerId: 100, values: { ...values, renderHash: 123 } }), /integer-safe/);
  assert.throws(() => w.appendProfileAttire(fixture(), { wrestlerId: 100, values: { ...values, unc3: undefined } }), /Explicit unc3/);
  assert.throws(() => w.appendProfileAttire(fixture(), { wrestlerId: 100, values: { ...values, invented: 1 } }), /supported/);
  const sharedParent = fixture();
  sharedParent.writeUInt32LE(32, 80); // second outer also points to child @112
  assert.throws(() => w.appendProfileAttire(sharedParent, { wrestlerId: 100, values }), /Shared profile child/);
});
