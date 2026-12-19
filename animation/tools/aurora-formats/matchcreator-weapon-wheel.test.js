'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { inspectWeaponWheel, updateWeaponWheel } = require('./matchcreator-weapon-wheel');

const fixture = path.join(__dirname, '..', 'fixtures', 'matchtype', 'MatchCreator', 'MatchCreatorTables.jsfb');
const source = fs.readFileSync(fixture);
const sourceHash = crypto.createHash('sha256').update(source).digest('hex');
const before = inspectWeaponWheel(source);
assert.equal(before.rowCount, 37);

const existing = before.rows[0];
const flat = require('../jsfb-append-lib');
const root = source.readUInt32LE(0);
const wheelTable = flat.followChain(source, root, [3]);
const wheel = flat.tableAt(source, wheelTable);
const data = flat.fieldByIndex(wheel, 0);
const vector = flat.readVector(source, data.at + source.readUInt32LE(data.at));
const firstRow = flat.tableAt(source, vector.tables[0]);
const expectedExistingOnly = Buffer.from(source);
expectedExistingOnly.writeUInt32LE(existing.propId, flat.fieldByIndex(firstRow, 0).at);
expectedExistingOnly.writeUInt32LE(123456, flat.fieldByIndex(firstRow, 1).at);
assert.deepEqual(updateWeaponWheel(source, [{ propId: existing.propId, sdbNameId: 123456 }]).buffer, expectedExistingOnly,
  'updating an existing entry changes only its prop id/name scalar fields');
const result = updateWeaponWheel(source, [
  { propId: existing.propId, sdbNameId: 123456 },
  { propId: 14000, sdbNameId: 654321 },
]);
assert.equal(result.updatedCount, 1);
assert.equal(result.appendedCount, 1);
assert.equal(result.rowCount, 38);

const after = inspectWeaponWheel(result.buffer);
assert.equal(after.rows[0].propId, existing.propId);
assert.equal(after.rows[0].sdbNameId, 123456);
assert.equal(after.rows[0].unknownByteCount, existing.unknownByteCount);
assert.equal(after.rows[0].unknownU64, existing.unknownU64);
assert.deepEqual(after.rows.slice(1, before.rowCount), before.rows.slice(1));
assert.deepEqual(after.rows.at(-1), {
  index: 37,
  propId: 14000,
  sdbNameId: 654321,
  unknownByteCount: 0,
  unknownU64: '0x0000000000000000',
});
assert.equal(crypto.createHash('sha256').update(fs.readFileSync(fixture)).digest('hex'), sourceHash, 'source fixture remains byte-identical');

const repeated = updateWeaponWheel(result.buffer, [{ propId: 14000, sdbNameId: 654322 }]);
assert.equal(repeated.rowCount, 38, 'reimport updates an existing row instead of duplicating it');
assert.equal(repeated.updatedCount, 1);
assert.equal(repeated.appendedCount, 0);
assert.equal(inspectWeaponWheel(repeated.buffer).rows.at(-1).sdbNameId, 654322);

assert.throws(() => updateWeaponWheel(source, [{ propId: 0, sdbNameId: 1 }]), /nonzero prop and SDB IDs/);
assert.throws(() => updateWeaponWheel(source, [{ propId: 1, sdbNameId: -1 }]), /unsigned 32-bit integer/);
assert.throws(() => updateWeaponWheel(Buffer.from('not a MatchCreatorTables file'), []), /expected identifier Matc/);

console.log('MatchCreator weapon-wheel format test passed.');
