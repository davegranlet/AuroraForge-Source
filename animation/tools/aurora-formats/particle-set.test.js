'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readParticleSet, SCHEMA } = require('./particle-set');

let temp = '';

test.before(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-particle-set-'));
});

test.after(() => {
  fs.rmSync(temp, { recursive: true, force: true });
});

test('reports the established particle-set shape', () => {
  const base = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
  const file = path.join(base, 'Environment', 'ParticleSet', 'ParticleSet_322.jsfb');
  if (!fs.existsSync(file)) {
    console.log('particle-set samples not present; skipping local evidence check');
    return;
  }
  const report = readParticleSet(file);
  assert.strictEqual(report.schema, SCHEMA);
  assert.strictEqual(report.valid, true);
  assert.deepStrictEqual(report.errors, []);
  assert.strictEqual(report.identifier, 'Part');
  assert.strictEqual(report.root.fieldCount, 3);
  assert.deepStrictEqual(report.root.fields.map((field) => field.kind), ['scalar', 'vector', 'scalar']);
  assert.strictEqual(report.root.fields[1].vectorCount, 1);
  assert.strictEqual(report.tables.length, 4);
  assert.deepStrictEqual(report.tables.map((table) => table.fieldCount), [3, 3, 8, 3]);
});

test('rejects files that do not match the particle-set invariants', () => {
  const file = path.join(temp, 'not-a-particle-set.jsfb');
  fs.writeFileSync(file, Buffer.from('not a table'));
  const report = readParticleSet(file);
  assert.strictEqual(report.valid, false);
  assert.ok(report.errors.length > 0);
  assert.throws(() => readParticleSet(path.join(temp, 'missing.jsfb')), /ENOENT/);
});

test('reports the second native sample identically', () => {
  const base = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
  const file = path.join(base, 'Environment', 'ParticleSet', 'ParticleSet_950.jsfb');
  if (!fs.existsSync(file)) {
    console.log('particle-set sample not present; skipping');
    return;
  }
  const report = readParticleSet(file);
  assert.strictEqual(report.valid, true);
  assert.strictEqual(report.bytes, 144);
  assert.strictEqual(report.tables.length, 4);
});
