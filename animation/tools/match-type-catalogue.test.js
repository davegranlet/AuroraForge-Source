'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { catalogue } = require('./match-type-catalogue');

const FIXTURE = path.join(__dirname, 'fixtures', 'matchtype');
const SDB = path.join(__dirname, '..', '..', 'umbrella-app', 'app', 'skeletons', '14000-base', 'BakeMe', 'Sdb', 'ENG.sdb');
const SKELETON = path.join(__dirname, '..', '..', 'umbrella-app', 'app', 'skeletons', '14000-base', 'BakeMe');

function report() {
  return catalogue({ root: FIXTURE, sdbPath: SDB });
}

test('reads all 156 parallel match-type rows and the documented SDB codec', () => {
  const result = report();
  assert.strictEqual(result.schema, 'auroraforge-match-type-catalogue/v1');
  assert.strictEqual(result.matchTypes.length, 156);
  assert.strictEqual(result.tables.gameType.rows, 156);
  assert.strictEqual(result.tables.tagRule.rows, 156);
  assert.strictEqual(result.tables.matchCreator.rows, 156);
  assert.strictEqual(result.sdbEncoding, 'legacy-rolling-xor');
  assert.strictEqual(result.sdbRecords, 96290);
});

test('resolves real in-game match types and rules from ENG.sdb', () => {
  const byId = new Map(report().matchTypes.filter((row) => row.id !== null).map((row) => [row.id, row]));
  assert.strictEqual(byId.get(1).composition, 'ONE ON ONE');
  assert.strictEqual(byId.get(1).rule, 'NORMAL');
  assert.strictEqual(byId.get(2).composition, 'TWO ON TWO');
  assert.strictEqual(byId.get(2).rule, 'TAG TEAM');
  assert.strictEqual(byId.get(3).rule, 'TORNADO TAG');
  const named = report().matchTypes.filter((row) => row.composition || row.rule);
  assert.ok(named.length >= 150, 'expected at least 150 named rows, got ' + named.length);
});

test('every row carries its per-table option fields', () => {
  for (const row of report().matchTypes) {
    assert.ok(Array.isArray(row.rows.gameType.fields));
    assert.ok(row.rows.gameType.fields.length > 0, 'row ' + row.index + ' has no gameType fields');
    assert.ok(row.rows.tagRule && row.rows.matchCreator);
  }
});

test('the catalogue is deterministic', () => {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(report())), JSON.parse(JSON.stringify(report())));
});

test('a root without the rules tables fails with the missing path', () => {
  assert.throws(() => catalogue({ root: SKELETON, sdbPath: SDB }), /Missing match-type table/);
});
