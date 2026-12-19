'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { buildDeterministicCakIndex } = require('./cak-index-builder');

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-index-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const mods = path.join(root, 'mods');
  fs.mkdirSync(mods, { recursive: true });
  fs.writeFileSync(path.join(mods, 'A.cak'), 'a');
  fs.writeFileSync(path.join(mods, 'B.cak'), 'b');
  const scan = {
    found: true,
    errors: [],
    report: {
      sdbCollisions: [],
      collisions: [],
      hideProviders: [],
      musicProviders: [],
      filesByArchive: {
        'A.cak': ['Z/last.jsfb', 'A/first.jsfb', 'A/first.jsfb'],
        'B.cak': ['B/only.jsfb']
      }
    }
  };
  return { mods, scan };
}

test('deterministic index is byte-identical for identical input and includes imported entries', (t) => {
  const { mods, scan } = setup(t);
  const first = buildDeterministicCakIndex({ modsRoot: mods, collisionResult: scan, cakOrder: ['A.cak', 'B.cak'] });
  const index1 = fs.readFileSync(first.indexTarget);
  const catalog1 = fs.readFileSync(first.catalogTarget);
  const second = buildDeterministicCakIndex({ modsRoot: mods, collisionResult: scan, cakOrder: ['A.cak', 'B.cak'] });
  assert.deepEqual(fs.readFileSync(second.indexTarget), index1, 'index bytes are deterministic');
  assert.deepEqual(fs.readFileSync(second.catalogTarget), catalog1, 'catalog bytes are deterministic');
  assert.equal(first.indexSha256, second.indexSha256);

  const index = index1.toString('utf8');
  assert.match(index, /^cak A\.cak$/m);
  assert.match(index, /^cak B\.cak$/m);
  assert.match(index, /^file A\/first\.jsfb$/m);
  const catalog = JSON.parse(catalog1.toString('utf8'));
  assert.equal(catalog.caks.find((entry) => entry.cak === 'A.cak').enabled, true);
  assert.deepEqual(catalog.caks.find((entry) => entry.cak === 'A.cak').files, ['A/first.jsfb', 'Z/last.jsfb']);
  assert.equal(Object.prototype.hasOwnProperty.call(catalog, 'generated'), false, 'no timestamp makes output deterministic');
});

test('missing physical archives and missing enabled entries are explicit', (t) => {
  const { mods, scan } = setup(t);
  fs.writeFileSync(path.join(mods, 'C.cak'), 'c');
  assert.throws(() => buildDeterministicCakIndex({ modsRoot: mods, collisionResult: scan, cakOrder: ['A.cak'] }), /missing C\.cak/);
  fs.unlinkSync(path.join(mods, 'C.cak'));
  const result = buildDeterministicCakIndex({ modsRoot: mods, collisionResult: scan, cakOrder: ['A.cak', 'gone.cak'] });
  assert.deepEqual(result.missingEnabled, ['gone.cak']);
  assert.doesNotMatch(fs.readFileSync(result.indexTarget, 'utf8'), /gone\.cak/);
});

test('a disabled physical CAK is catalogued but not indexed', (t) => {
  const { mods, scan } = setup(t);
  const result = buildDeterministicCakIndex({ modsRoot: mods, collisionResult: scan, cakOrder: ['A.cak'] });
  const index = fs.readFileSync(result.indexTarget, 'utf8');
  assert.match(index, /^cak A\.cak$/m);
  assert.doesNotMatch(index, /^cak B\.cak$/m);
  const catalog = JSON.parse(fs.readFileSync(result.catalogTarget, 'utf8'));
  assert.equal(catalog.caks.find((entry) => entry.cak === 'B.cak').enabled, false);
});
