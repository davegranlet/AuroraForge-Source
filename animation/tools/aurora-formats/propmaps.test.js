'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const propmaps = require('./propmaps');

function syntheticFixture() {
  // Independently constructed minimal FlatBuffer:
  // root.f0 -> vector[1] -> record with f0 scalar, f2 string, f3 byte,
  // and f4 u64. It contains no third-party bytes or assets.
  const out = Buffer.alloc(104);
  out.writeUInt32LE(16, 0);
  out.write('Asse', 4, 'ascii');
  out.writeUInt16LE(6, 8);
  out.writeUInt16LE(8, 10);
  out.writeUInt16LE(4, 12);
  out.writeInt32LE(8, 16);
  out.writeUInt32LE(4, 20);
  out.writeUInt32LE(1, 24);
  out.writeUInt32LE(36, 28);
  out.writeUInt16LE(14, 32);
  out.writeUInt16LE(24, 34);
  out.writeUInt16LE(8, 36);
  out.writeUInt16LE(0, 38);
  out.writeUInt16LE(12, 40);
  out.writeUInt16LE(7, 42);
  out.writeUInt16LE(16, 44);
  out.writeInt32LE(32, 64);
  out.writeUInt8(2, 71);
  out.writeUInt32LE(14000, 72);
  out.writeUInt32LE(12, 76);
  out.writeBigUInt64LE(0x0123456789ABCDEFn, 80);
  out.writeUInt32LE(9, 88);
  out.write('Synthetic', 92, 'utf8');
  out.writeUInt8(0, 101);
  return out;
}

test('inspects the structure and applies evidence-backed reference schema field names', () => {
  const result = propmaps.inspect(syntheticFixture());
  assert.strictEqual(result.mode, 'read-only');
  assert.strictEqual(result.identifier, 'Asse');
  assert.strictEqual(result.count, 1);
  assert.deepStrictEqual(result.records[0].presentFieldIndexes, [0, 2, 3, 4]);
  assert.deepStrictEqual(result.records[0].fields.map((field) => [field.index, field.schemaName]), [
    [0, 'prop_id'], [2, 'prop_name'], [3, 'state'], [4, 'mdl'],
  ]);
  assert.deepStrictEqual(result.records[0].strings, [{ field: 2, target: 88, length: 9, value: 'Synthetic' }]);
  assert.strictEqual(result.records[0].fields.find((field) => field.index === 0).unsigned32, 14000);
  assert.strictEqual(result.records[0].fields.find((field) => field.index === 4).unsigned64, '0x0123456789ABCDEF');
  assert.match(result.fieldSemantics.reference, /Tribute 26 reference executable/);
  assert.match(result.fieldSemantics.unknown, /unk_14 and unk_15/);
});

test('rejects a wrong identifier and a truncated vector', () => {
  const wrong = syntheticFixture();
  wrong.write('NOPE', 4, 'ascii');
  assert.match(propmaps.validate(wrong).error, /expected identifier Asse/);
  const truncated = syntheticFixture().subarray(0, 30);
  assert.strictEqual(propmaps.validate(truncated).ok, false);
});

test('rebuilds the Asse FlatBuffer with all confirmed scalar widths and preserves opaque values', () => {
  const values = [
    14000, 3, 'Aurora test prop β', 7,
    '0x0123456789ABCDEF', '0xFEDCBA9876543210', '0x0000000100000002',
    '0x0000000300000004', '0x0000000500000006', '0x0000000700000008',
    56000, '0x000000090000000A', '0x0000000B0000000C', 19,
    '0xFFFFFFFF0000000D'
  ];
  const fields = values.map((value, index) => ({
    index,
    schemaName: propmaps.RECORD_FIELD_NAMES[index],
    schemaType: propmaps.RECORD_FIELD_TYPES[index],
    value
  }));
  const built = propmaps.encode([{ index: 0, fields }]);
  const reopened = propmaps.inspect(built);
  assert.strictEqual(reopened.identifier, 'Asse');
  assert.strictEqual(reopened.count, 1);
  assert.deepStrictEqual(reopened.records[0].fields.map((field) => field.value), values);

  const withNullSlot = propmaps.encode([{ index: 0, fields }, { index: 1, nullRecord: true, fields: [] }]);
  const nullReopened = propmaps.inspect(withNullSlot);
  assert.strictEqual(nullReopened.count, 2);
  assert.strictEqual(nullReopened.records[1].nullRecord, true);
});

test('reads and rebuilds both locally supplied propmaps when present', (t) => {
  const files = [
    'D:/release-tests/tools/extracted/Jeff Hardy Painted Chair/Jeff Hardy Painted Chair/Arena Props/JeffSteelChair.propmaps',
    'D:/release-tests/tools/extracted/Restored Entrance Props Mod 2K26 V2/Restored Entrance Props Mod 2K26 V2/Arena Props/SB_glasses.propmaps',
  ];
  if (!files.every((file) => fs.existsSync(file))) return t.skip('local user-supplied fixtures are not present');
  const first = propmaps.inspectFile(files[0]);
  const second = propmaps.inspectFile(files[1]);
  assert.strictEqual(first.count, 1);
  assert.strictEqual(second.count, 1);
  assert.deepStrictEqual(first.records[0].strings.map((entry) => entry.value), ['JeffSteelChair']);
  assert.deepStrictEqual(second.records[0].strings.map((entry) => entry.value), ['Sasha_Banks_Glasses']);
  for (const input of [first, second]) {
    const output = propmaps.inspect(propmaps.encode(input.records));
    assert.strictEqual(output.count, input.count);
    assert.deepStrictEqual(output.records.map((record) => record.nullRecord ? null : record.fields.map((field) => [field.index, field.value])),
      input.records.map((record) => record.nullRecord ? null : record.fields.map((field) => [field.index, field.value])));
  }
});
