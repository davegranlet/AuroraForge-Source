'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { appendCostumeEntry, readRows } = require('./append-2k26-costume-entry');

function emptyFixture() {
  const b = Buffer.alloc(28);
  b.writeUInt32LE(16, 0); b.write('Cost', 4);
  b.writeUInt16LE(6, 8); b.writeUInt16LE(8, 10); b.writeUInt16LE(4, 12);
  b.writeInt32LE(8, 16); b.writeUInt32LE(4, 20); b.writeUInt32LE(0, 24);
  return b;
}

test('Costume append creates explicit scalar fields and preserves records through repeated append', () => {
  const src = emptyFixture(), snapshot = Buffer.from(src);
  const one = appendCostumeEntry(src, { linkId: 0xffffffff, wrestlerId: 14000, attireNum: 1 });
  assert.deepEqual(src, snapshot);
  assert.deepEqual(readRows(one), [{ rowIndex: 0, linkId: 0xffffffff, wrestlerId: 14000, attireNum: 1, unk1: 1 }]);
  const two = appendCostumeEntry(one, { linkId: 1234, wrestlerId: 14000, attireNum: 2 });
  assert.deepEqual(readRows(two).slice(0, 1), readRows(one));
  assert.equal(readRows(two)[1].attireNum, 2);
});

test('Costume append refuses collisions, invalid scalars, and incorrect identifier', () => {
  const options = { linkId: 1234, wrestlerId: 14000, attireNum: 1 };
  const src = appendCostumeEntry(emptyFixture(), options);
  assert.throws(() => appendCostumeEntry(src, { ...options, attireNum: 2 }), /link ID/);
  assert.throws(() => appendCostumeEntry(src, { ...options, linkId: 1235 }), /slot already/);
  for (const [key, value] of [['linkId', -1], ['linkId', 2 ** 32], ['wrestlerId', 65536], ['attireNum', 0], ['attireNum', 26], ['attireNum', 1.5], ['linkId', '1234']]) {
    assert.throws(() => appendCostumeEntry(src, { ...options, [key]: value }));
  }
  const invalid = emptyFixture(); invalid.write('Char', 4);
  assert.throws(() => appendCostumeEntry(invalid, options), /identifier/);
});
