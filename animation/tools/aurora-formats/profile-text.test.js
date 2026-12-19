'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const profileText = require('./profile-text');

const PROPS = 'PROP,4,0,0,105,0,0,60,15010;\r\nPROP,4,-50,0,105,0,0,30,15010;\r\n';
const ARENA = 'ProfileStart,1,NXT,AAA 2026,15145747769536157814,true,NONE;';

test('parses and byte-identically encodes CRLF propsprofile text', () => {
  const doc = profileText.parse(PROPS);
  assert.strictEqual(doc.format, 'propsprofile');
  assert.strictEqual(doc.records.length, 2);
  assert.strictEqual(doc.records[0].fields.length, 8);
  assert.strictEqual(profileText.encode(doc), PROPS);
});

test('detects format, BOM, and field edit without losing the original EOL', () => {
  const source = `\uFEFF${PROPS}`;
  const doc = profileText.parse(source);
  assert.strictEqual(doc.bom, true);
  assert.strictEqual(doc.eol, '\r\n');
  profileText.setField(doc, 0, 1, '99');
  const encoded = profileText.encode(doc);
  assert.ok(encoded.startsWith('\uFEFF'));
  assert.ok(encoded.includes('PROP,4,99,0,105,0,0,60,15010;'));
  assert.ok(encoded.endsWith('\r\n'));
});

test('parses arena profiles and reports field counts', () => {
  const doc = profileText.parse(ARENA);
  const result = profileText.summary(doc);
  assert.strictEqual(result.format, 'arenaprofile');
  assert.strictEqual(result.records, 1);
  assert.strictEqual(result.fields, 6);
  assert.strictEqual(result.validation.ok, true);
});

test('rejects wrong record types and short props rows', () => {
  assert.throws(() => profileText.parse('ProfileStart,1,NXT;', { format: 'propsprofile' }), /expected PROP/);
  assert.throws(() => profileText.parse('PROP,1,2,3;'), /minimum is 8/);
});

test('round-trips through a temporary file without overwriting the input', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-profile-'));
  const input = path.join(dir, 'input.arenaprofile');
  const output = path.join(dir, 'output.arenaprofile');
  fs.writeFileSync(input, ARENA, 'utf8');
  const doc = profileText.parseFile(input);
  profileText.setField(doc, 0, 2, 'RAW');
  profileText.encodeFile(doc, output);
  const check = profileText.parseFile(output);
  assert.strictEqual(check.records[0].fields[2], 'RAW');
  assert.strictEqual(profileText.encode(check), fs.readFileSync(output, 'utf8'));
  assert.throws(() => profileText.encodeFile(check, output), /EEXIST/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('reads prop placements and reports bounds, duplicates, and bad fields', () => {
  const doc = profileText.parse(PROPS);
  const placement = profileText.readPlacement(doc);
  assert.strictEqual(placement.schema, 'aurora-forge-props-placement/v1');
  assert.deepStrictEqual(placement.fields, ['propId', 'x', 'y', 'z', 'rx', 'ry', 'rz', 'state']);
  assert.strictEqual(placement.recordCount, 2);
  assert.strictEqual(placement.placedCount, 2);
  assert.strictEqual(placement.rejectedCount, 0);
  assert.deepStrictEqual(placement.bounds, { min: [-50, 0, 105], max: [0, 0, 105] });
  assert.strictEqual(placement.props[0].propId, 4);
  assert.strictEqual(placement.props[0].state, 15010);
  assert.deepStrictEqual(placement.props[0].issues, []);
  assert.strictEqual(placement.duplicatePropIds.length, 1);
  assert.deepStrictEqual(placement.duplicatePropIds[0], { propId: '4', count: 2 });
  assert.deepStrictEqual(placement.stateCounts, [{ state: '15010', count: 2 }]);
});

test('rejects non-numeric and missing placement fields instead of guessing', () => {
  // Validation is disabled here so the placement reader can be exercised on a
  // malformed row; normal parsing refuses a short propsprofile row outright.
  const doc = profileText.parse('PROP,7,1,2,3,4,5,6,8;\nPROP,7,x,2,3,4,5,6,8;\nPROP,7,1,2,3;\nPROP,,1,2,3,4,5,6,8;', { validate: false });
  const placement = profileText.readPlacement(doc);
  assert.strictEqual(placement.recordCount, 4);
  assert.strictEqual(placement.placedCount, 1);
  assert.strictEqual(placement.rejectedCount, 3);
  assert.deepStrictEqual(placement.props[1].issues, ['field 1 (x) is not a number: "x"']);
  assert.deepStrictEqual(placement.props[2].issues, ['missing field 4 (rx)', 'missing field 5 (ry)', 'missing field 6 (rz)', 'missing field 7 (state)']);
  assert.deepStrictEqual(placement.props[3].issues, ['field 0 (propId) is not a number: ""']);
  assert.deepStrictEqual(placement.bounds, { min: [1, 2, 3], max: [1, 2, 3] });
});

test('returns no placement for arena profiles', () => {
  const doc = profileText.parse(ARENA);
  assert.strictEqual(doc.format, 'arenaprofile');
  const placement = profileText.readPlacement(doc);
  assert.strictEqual(placement.format, 'arenaprofile');
  assert.strictEqual(placement.recordCount, 1);
  assert.strictEqual(placement.placedCount, 0);
  assert.strictEqual(placement.rejectedCount, 1);
  assert.deepStrictEqual(placement.bounds, { min: [null, null, null], max: [null, null, null] });
  assert.strictEqual(placement.props[0].issues.length, 6);
});

test('numericOrNull accepts only finite decimal numbers', () => {
  assert.strictEqual(profileText.numericOrNull('0'), 0);
  assert.strictEqual(profileText.numericOrNull('-12.5'), -12.5);
  assert.strictEqual(profileText.numericOrNull('1e3'), 1000);
  assert.strictEqual(profileText.numericOrNull(' 7 '), 7);
  assert.strictEqual(profileText.numericOrNull('12,5'), null);
  assert.strictEqual(profileText.numericOrNull('0x10'), null);
  assert.strictEqual(profileText.numericOrNull(''), null);
  assert.strictEqual(profileText.numericOrNull(null), null);
  assert.strictEqual(profileText.numericOrNull('NaN'), null);
  assert.strictEqual(profileText.numericOrNull('Infinity'), null);
});
