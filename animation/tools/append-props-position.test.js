'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const fb = require('./jsfb-append-lib');
const {
  fnv1a64LowerAscii,
  propsSetHashFromName,
  parse,
  appendPropsSetForMatch
} = require('./append-props-position');

const positionsFixture = path.resolve(__dirname, '../../.local/tribute-attire-parity-probe-20261107/BakeMe/Environment/EnvironmentSetup/PropsPositions.jsfb');
const propsSetRoot = path.resolve(__dirname, '../../.local/tribute-attire-parity-probe-20261107/BakeMe/Environment/PropsSet');

function vectorTables(buffer, fieldIndex) {
  const root = fb.readHeader(buffer, 'Prop').root;
  return fb.readVector(buffer, fb.followChain(buffer, root, [fieldIndex]));
}

function rowBytes(buffer, vectorInfo) {
  return vectorInfo.tables.map((offset) => {
    const row = fb.tableAt(buffer, offset);
    return {
      objectBody: Buffer.from(buffer.subarray(row.table + 4, row.table + row.osize)),
      vtable: Buffer.from(buffer.subarray(row.vtable, row.vtable + row.vsize))
    };
  });
}

test('matches six PropsPositions hashes to their PropsSet virtual paths', () => {
  const samples = [
    ['PropsSet_Gameplay_LadderMatch_0.jsfb', '5E08DD42AFF15B15'],
    ['PropsSet_Gameplay_TableMatch_0.jsfb', '3477EEA8D2B041A9'],
    ['PropsSet_Gameplay_TLCMatch_0.jsfb', '20D28C1416F08DB0'],
    ['PropsSet_Gameplay_Casket.jsfb', 'B50FCF74B5854E9A'],
    ['PropsSet_Ambulance.jsfb', '35A340201EA51D76'],
    ['PropsSet_Gameplay_Dumpster.jsfb', '79BA4A0DB6F3371D']
  ];
  for (const [name, expected] of samples) {
    assert.equal(propsSetHashFromName(name).toString(16).toUpperCase().padStart(16, '0'), expected);
  }
  assert.equal(fnv1a64LowerAscii('Environment/PropsSet/PropsSet_Gameplay_LadderMatch_0.jsfb'), 0x5e08dd42aff15b15n);
});

test('inspects and appends one match-to-props-set link while preserving old row payloads and vtables', (t) => {
  if (!fs.existsSync(positionsFixture)) return t.skip('local Tribute PropsPositions fixture is unavailable');
  const input = fs.readFileSync(positionsFixture);
  const inputHash = crypto.createHash('sha256').update(input).digest('hex');
  const before = parse(input);
  const oldRows = Array.from({ length: 5 }, (_, index) => rowBytes(input, vectorTables(input, index)));
  assert.equal(before.identifier, 'Prop');
  assert.deepEqual(before.vectors.map((item) => item.count), [28, 5, 32, 5, 1]);
  assert.ok(before.matchRows.some((row) => row.matchId === 28 && row.propsSetHash === '0x5E08DD42AFF15B15'));

  const result = appendPropsSetForMatch(input, { matchId: 200, propsSetName: 'PropsSet_Gameplay_LadderMatch_0.jsfb' });
  const after = parse(result.buffer);
  assert.deepEqual(after.vectors.map((item) => item.count), [28, 5, 33, 5, 1]);
  assert.deepEqual(result.added, {
    rowIndex: 32,
    matchId: 200,
    propsSetHash: '0x5E08DD42AFF15B15',
    table: result.added.table,
    vtable: result.added.vtable,
    objectBytes: 16,
    vtableBytes: 8
  });
  for (let index = 0; index < 5; index += 1) {
    const current = rowBytes(result.buffer, vectorTables(result.buffer, index));
    assert.equal(current.length, oldRows[index].length + (index === 2 ? 1 : 0));
    for (let row = 0; row < oldRows[index].length; row += 1) {
      assert.deepEqual(current[row], oldRows[index][row], `pre-existing row ${row} in root vector ${index}`);
    }
  }
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(positionsFixture)).digest('hex'), inputHash, 'input bytes remain untouched');
  assert.throws(() => appendPropsSetForMatch(result.buffer, { matchId: 200, propsSetName: 'PropsSet_Gameplay_LadderMatch_0.jsfb' }), /already references/);
  assert.throws(() => appendPropsSetForMatch(input, { matchId: 256, propsSetName: 'PropsSet_Gameplay_LadderMatch_0.jsfb' }), /0 to 255/);
});

test('refuses malformed match IDs and non-PropsSet filenames', () => {
  assert.throws(() => propsSetHashFromName('../PropsPositions.jsfb'), /PropsSet_/);
  assert.throws(() => appendPropsSetForMatch(Buffer.from('nope'), { matchId: -1, propsSetName: 'PropsSet_Test.jsfb' }), /0 to 255/);
});

test('confirms selected PropsSet files use the Prop identifier', (t) => {
  const file = path.join(propsSetRoot, 'PropsSet_Gameplay_LadderMatch_0.jsfb');
  if (!fs.existsSync(file)) return t.skip('local Tribute PropsSet fixture is unavailable');
  const header = fs.readFileSync(file).subarray(0, 8);
  assert.equal(header.subarray(4, 8).toString('ascii'), 'Prop');
});
