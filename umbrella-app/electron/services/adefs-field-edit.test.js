'use strict';

// Field-level ADefs editing: every value the file carries is listed and editable through the
// same proven serializer. These tests use small self-contained zlib files so they always run;
// the stock Oodle file is proven separately by the recorded probe.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const appRoot = path.join(__dirname, '..', '..');
const repoRoot = path.join(appRoot, '..');
const toolPath = path.join(appRoot, 'app', 'tools', 'entry-studio', 'tools', 'adefs-file.js');
if (!fs.existsSync(toolPath)) {
  throw new Error('The app ADEFS tool copy is missing. Run `node scripts/sync-current-tools.js` in umbrella-app first.');
}
const tool = require(toolPath);
const payloadModule = require(path.join(appRoot, 'app', 'tools', 'entry-studio', 'tools', 'adefs-payload.js'));
const type6Payload = fs.readFileSync(path.join(repoRoot, 'animation', 'tools', 'fixtures', 'adefs', 'stock-type6-payload.bin'));

function fullModel() {
  return {
    schema: 'aurora-adefs-payload/v1',
    version: 1,
    arguments: [
      { guid: '11', type: 1, value: false },
      { guid: '12', type: 2, value: 7 },
      { guid: '13', type: 3, value: 1.5 },
      { guid: '14', type: 4, value: 'text' },
      { guid: '15', type: 5, value: '18446744073709551615' }
    ],
    definitions: [{
      states: [{
        fields: { 3746237326: '6100_test', 2798691563: false },
        syncGlobal: '0',
        dtt: [{ 2330168062: 4, 205488698: true, 1167662337: 'x' }],
        nodeType: 1,
        nodeFlag: false,
        node: { 3746237326: '1', 3196319741: 'body', 2654933132: '', 170801908: false, 2027243719: 100, 3367119876: 0, 429398639: 0.5, 1285033423: 0 },
        events: [{
          guid: '2', value1: 389, flag: false, value2: 1, value3: '0',
          triggers: [{ hash: '3', value: 12.5 }],
          argumentIndices: [1]
        }]
      }]
    }]
  };
}

function writeFixture(dir) {
  const input = path.join(dir, 'input.adefs');
  const payload = payloadModule.serializePayload(fullModel());
  fs.writeFileSync(input, tool.encode(payload, 'zlib'));
  return input;
}

test('the shipped tool and the canonical tool are the same file', () => {
  const canonical = fs.readFileSync(path.join(repoRoot, 'animation', 'tools', 'adefs-file.js'));
  const shipped = fs.readFileSync(toolPath);
  assert.ok(canonical.equals(shipped), 'animation/tools/adefs-file.js and the app copy must stay identical');
});

test('describeFields lists every editable surface with a resolvable path', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-adefs-fields-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const input = writeFixture(dir);

  const listing = tool.describeFields(input);
  assert.equal(listing.writable, true);
  assert.equal(listing.codec, 'zlib');
  assert.equal(listing.argumentCount, 5);
  assert.equal(listing.stateCount, 1);
  assert.equal(listing.eventCount, 1);

  const paths = new Set(listing.fields.map((entry) => entry.path));
  for (const expected of [
    'arguments[0].guid',
    'arguments[4].value',
    'definitions[0].states[0].fields.2798691563',
    'definitions[0].states[0].syncGlobal',
    'definitions[0].states[0].dtt[0].1167662337',
    'definitions[0].states[0].nodeType',
    'definitions[0].states[0].nodeFlag',
    'definitions[0].states[0].node.2027243719',
    'definitions[0].states[0].events[0].guid',
    'definitions[0].states[0].events[0].value3',
    'definitions[0].states[0].events[0].triggers[0].hash',
    'definitions[0].states[0].events[0].triggers[0].value',
    'definitions[0].states[0].events[0].argumentIndices[0]'
  ]) {
    assert.ok(paths.has(expected), 'missing listed path ' + expected);
  }

  // Every editable path must resolve to one concrete existing value; derived offsets are
  // listed as read-only so the screen can say which values cannot be written.
  const model = payloadModule.parsePayload(tool.decode(fs.readFileSync(input)).payload);
  const readOnly = listing.fields.filter((entry) => entry.readOnly);
  assert.ok(readOnly.length >= 2, 'argument byte offsets are listed read-only');
  assert.ok(readOnly.every((entry) => /Recomputed byte offset/.test(entry.reason)));
  for (const entry of listing.fields) {
    if (entry.readOnly) {
      assert.throws(() => tool.resolveFieldTarget(model, entry.path), /unsupported ADefs field/);
      continue;
    }
    const target = tool.resolveFieldTarget(model, entry.path);
    assert.equal(typeof target.current, entry.kind, entry.path + ' kind mismatch');
    assert.equal(target.current, entry.value, entry.path + ' value mismatch');
  }
});

test('editFields replaces values of every type and reopens them exactly', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-adefs-edit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const input = writeFixture(dir);
  const output = path.join(dir, 'edited.adefs');
  const sourceBefore = fs.readFileSync(input);

  const edits = [
    { path: 'arguments[0].value', value: true },
    { path: 'arguments[1].value', value: 99 },
    { path: 'arguments[2].value', value: 2.25 },
    { path: 'arguments[3].value', value: 'changed' },
    { path: 'arguments[4].value', value: '9223372036854775807' },
    { path: 'definitions[0].states[0].fields.3746237326', value: '6100_renamed' },
    { path: 'definitions[0].states[0].fields.2798691563', value: true },
    { path: 'definitions[0].states[0].syncGlobal', value: '18446744073709551615' },
    { path: 'definitions[0].states[0].dtt[0].2330168062', value: 9 },
    { path: 'definitions[0].states[0].nodeFlag', value: true },
    { path: 'definitions[0].states[0].node.2027243719', value: 7200 },
    { path: 'definitions[0].states[0].node.3367119876', value: 2.5 },
    { path: 'definitions[0].states[0].events[0].value1', value: 390 },
    { path: 'definitions[0].states[0].events[0].flag', value: true },
    { path: 'definitions[0].states[0].events[0].triggers[0].value', value: 13.5 },
    { path: 'definitions[0].states[0].events[0].argumentIndices[0]', value: 2 }
  ];

  const report = tool.editFields(input, edits, output);
  assert.equal(report.changed, edits.length);
  assert.equal(report.codec, 'zlib');
  assert.ok(fs.readFileSync(input).equals(sourceBefore), 'the source file must not change');
  assert.ok(fs.existsSync(output));

  const reopened = tool.describeFields(output);
  const values = new Map(reopened.fields.map((entry) => [entry.path, entry.value]));
  for (const edit of edits) {
    assert.deepEqual(values.get(edit.path), edit.value, 'value not applied: ' + edit.path);
  }
  assert.equal(values.get('arguments[0].value'), true, 'edited bool argument preserved');
  assert.equal(values.get('definitions[0].states[0].node.3196319741'), 'body', 'untouched string preserved');

  // The same numeric edit is accepted as text from the page's input box.
  const asText = path.join(dir, 'from-text.adefs');
  const textReport = tool.editFields(input, [{ path: 'definitions[0].states[0].node.2027243719', value: '4321' }], asText);
  assert.equal(textReport.changed, 1);
  const textValues = new Map(tool.describeFields(asText).fields.map((entry) => [entry.path, entry.value]));
  assert.equal(textValues.get('definitions[0].states[0].node.2027243719'), 4321);
});

test('editFields refuses additions, retypes, bad indices, derived offsets and no-op writes', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-adefs-refuse-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const input = writeFixture(dir);

  const cases = [
    [{ path: 'definitions[0].states[0].node.999999', value: 1 }, /does not contain the field 999999/],
    [{ path: 'definitions[0].states[0].node.2027243719', value: true }, /takes a number/],
    [{ path: 'definitions[0].states[0].nodeFlag', value: 'true' }, /takes true or false/],
    [{ path: 'definitions[9].states[0].node.2027243719', value: 1 }, /out of range/],
    [{ path: 'arguments[0].start', value: 1 }, /unsupported ADefs field start/],
    [{ path: 'arguments[0].end', value: 1 }, /unsupported ADefs field end/],
    [{ path: 'definitions[0].states[0].fields.999', value: false }, /does not contain the field 999/],
    [{ path: 'definitions[0].states[0].node', value: 1 }, /names a group of values/],
    [{ path: 'definitions[0].states[0].nodeType', value: 2 }, /supports node type 1 only/],
    [{ path: 'notAField', value: 1 }, /unsupported ADefs field notAField/]
  ];
  let index = 0;
  for (const [edit, expected] of cases) {
    const output = path.join(dir, `refused-${index += 1}.adefs`);
    assert.throws(() => tool.editFields(input, [edit], output), expected, edit.path);
    assert.equal(fs.existsSync(output), false, 'no file may be written for ' + edit.path);
  }

  assert.throws(
    () => tool.editFields(input, [{ path: 'definitions[0].states[0].nodeType', value: 1 }], path.join(dir, 'noop.adefs')),
    /No field value actually changed/
  );
  const first = path.join(dir, 'first.adefs');
  tool.editFields(input, [{ path: 'definitions[0].states[0].node.2027243719', value: 101 }], first);
  assert.throws(
    () => tool.editFields(input, [{ path: 'definitions[0].states[0].node.2027243719', value: 102 }], first),
    /Refusing to overwrite ADefs output/
  );
  assert.throws(
    () => tool.editFields(input, [{ path: 'definitions[0].states[0].node.2027243719', value: 103 }], input),
    /Refusing to overwrite ADefs input/
  );
  assert.throws(() => tool.editFields(input, [], path.join(dir, 'empty.adefs')), /No field changes were supplied/);
});

test('a type-6 file is listed for reference and refused for writing', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-adefs-type6-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'type6.adefs');
  fs.writeFileSync(input, tool.encode(type6Payload, 'zlib'));

  const listing = tool.describeFields(input);
  assert.equal(listing.type6Width4, true);
  assert.equal(listing.writable, false);
  assert.match(listing.reason, /type-6 argument layout/);
  assert.ok(listing.fields.length > 0, 'values are still listed for reference');
  const target = listing.fields.find((entry) => entry.kind === 'number' && !entry.readOnly);
  const model = tool.parseAny(tool.decode(fs.readFileSync(input)).payload).parsed;
  assert.equal(tool.resolveFieldTarget(model, target.path).current, target.value);

  const output = path.join(dir, 'refused.adefs');
  assert.throws(
    () => tool.editFields(input, [{ path: target.path, value: 12345 }], output),
    /type-6 argument layout, which cannot be written yet/
  );
  assert.equal(fs.existsSync(output), false);
});
