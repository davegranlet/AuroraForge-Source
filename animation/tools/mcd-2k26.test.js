'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { inspectMcd, compareMcd } = require('./mcd-2k26');

const STOCK = path.join(__dirname, 'fixtures', 'mcd', '123_Attire.stock.mcd');
const MOD = path.join(__dirname, 'fixtures', 'mcd', '123_Attire.mod.mcd');

test('reads the MCD container header and MDL chunk count', () => {
  const r = inspectMcd(MOD);
  assert.equal(r.magic, 'MCD!');
  assert.equal(r.version, 4);
  assert.equal(r.mdlChunks, 2);
  assert.ok(r.bytes > 2_000_000);
});

test('compares two attires and reports the structural delta', () => {
  const r = compareMcd(STOCK, MOD);
  assert.equal(r.a.bones, r.b.bones);
  assert.ok(Array.isArray(r.partsRemoved));
  // The name extraction is heuristic; the test asserts the shape, not exact names.
  assert.equal(typeof r.a.bytes, 'number');
  assert.notEqual(r.a.bytes, r.b.bytes);
});

test('rejects a file that is not an MCD container', () => {
  const assert2 = require('assert');
  assert2.throws(() => inspectMcd(path.join(__dirname, 'fixtures', 'props', 'props.json')), /not an MCD/);
});
