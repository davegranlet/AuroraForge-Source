'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { transform } = require('./sdb-2k26');
const { readSdbRecords } = require('./sdb-read');
const { stageSdbName } = require('./convert-2k19-animation-to-2k25-entry');

function tinySdb(id, text) {
  const plain = Buffer.from(text, 'utf8');
  const offset = 20;
  const result = Buffer.alloc(offset + plain.length);
  result.writeUInt32LE(256, 0);
  result.writeUInt32LE(1, 4);
  result.writeUInt32LE(offset, 8);
  result.writeUInt32LE(plain.length, 12);
  result.writeUInt32LE(id >>> 0, 16);
  transform(plain, offset).copy(result, offset);
  return result;
}

test('Entry registration writes its name to the configured shared 2K26 SDB', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-entry-shared-sdb-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const tree = path.join(root, 'private-work-tree');
  const localSdb = path.join(tree, 'Sdb', 'ENG.sdb');
  const sharedSdb = path.join(root, 'project', 'ModsGoHere', 'Sdb', 'ENG.sdb');
  fs.mkdirSync(path.dirname(localSdb), { recursive: true });
  fs.mkdirSync(path.dirname(sharedSdb), { recursive: true });
  fs.writeFileSync(localSdb, tinySdb(1, 'Private tree copy'));
  fs.writeFileSync(sharedSdb, tinySdb(100, 'Shared base name'));
  const localBefore = fs.readFileSync(localSdb);

  const result = stageSdbName(tree, 'Aurora Entry', sharedSdb);

  assert.equal(result.id, 101);
  assert.equal(result.created, true);
  assert.deepEqual(fs.readFileSync(localSdb), localBefore);
  assert.ok(readSdbRecords(fs.readFileSync(sharedSdb)).some((record) => record.id === result.id && record.text === 'Aurora Entry'));
});

test('2K26 SDB writes refuse a tree-local fallback without changing it', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-entry-private-sdb-refused-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const tree = path.join(root, 'private-work-tree');
  const localSdb = path.join(tree, 'Sdb', 'ENG.sdb');
  fs.mkdirSync(path.dirname(localSdb), { recursive: true });
  fs.writeFileSync(localSdb, tinySdb(1, 'Private tree copy'));
  const before = fs.readFileSync(localSdb);

  assert.throws(() => stageSdbName(tree, 'Must not be written', undefined), /explicit shared ModsGoHere\/Sdb\/ENG\.sdb/);
  assert.deepEqual(fs.readFileSync(localSdb), before);
});

test('2K26 SDB writes refuse an explicitly selected non-ModsGoHere copy', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-entry-nonshared-sdb-refused-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const tree = path.join(root, 'private-work-tree');
  const localSdb = path.join(tree, 'Sdb', 'ENG.sdb');
  const nonsharedSdb = path.join(root, 'OtherMod', 'Sdb', 'ENG.sdb');
  fs.mkdirSync(path.dirname(localSdb), { recursive: true });
  fs.mkdirSync(path.dirname(nonsharedSdb), { recursive: true });
  fs.writeFileSync(localSdb, tinySdb(1, 'Private tree copy'));
  fs.writeFileSync(nonsharedSdb, tinySdb(100, 'Another private copy'));
  const before = fs.readFileSync(nonsharedSdb);

  assert.throws(() => stageSdbName(tree, 'Must not be written', nonsharedSdb), /explicit shared ModsGoHere\/Sdb\/ENG\.sdb/);
  assert.deepEqual(fs.readFileSync(nonsharedSdb), before);
});
