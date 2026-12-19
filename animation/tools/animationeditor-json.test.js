'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parsePayload, serializePayload } = require('./adefs-payload');
const { encode: zlibEncode, decode: zlibDecode } = require('./adefs-container');
const adefsFile = require('./adefs-file');
const aj = require('./animationeditor-json');

const REPO = path.join(__dirname, '..', '..');
const REAL_DIR = path.join(REPO, '.local', 'consolidation-2026-10-16', 'sources', 'codex-animation', 'outputs', 'dolph-ziggler-1-2k19', 'adefs-editor');
const REAL_PAYLOAD = path.join(REAL_DIR, 'native-1000273.payload.bin');
const REAL_EXPORT = path.join(REAL_DIR, 'native-1000273', '273_0_0_0_0.json');
const REAL_ADEFS = path.join(REAL_DIR, 'native-1000273.input.adefs');
const HELPER = process.env.AURORA_ADEFS_HELPER || path.join(REPO, 'umbrella-app', 'app', 'tools', 'cak-helper', 'AuroraCakHelper.exe');
const OODLE = process.env.AURORA_ADEFS_OODLE || path.join(REPO, 'cak-foundry', 'app', 'tools', 'cak-v93', 'oo2core_9_win64.dll');

function syntheticModel() {
  return {
    schema: 'aurora-adefs-payload/v1',
    version: 1,
    arguments: [
      { guid: '18446744073709551614', type: 1, value: true },
      { guid: '2', type: 2, value: -2147483647 },
      { guid: '3', type: 3, value: 0.125 },
      { guid: '4', type: 4, value: 'native event' },
      { guid: '5', type: 5, value: '18446744073709551613' },
    ],
    definitions: [{
      states: [{
        fields: { 3746237326: '14003_state', 2798691563: true },
        syncGlobal: '18446744073709551612',
        dtt: [{ 2330168062: 12, 1699119341: 4, 205488698: false, 1167662337: 'descriptor' }],
        nodeType: 1,
        nodeFlag: false,
        node: {
          3746237326: '18446744073709551611', 3196319741: 'clip_name', 2654933132: 'aux_name',
          170801908: true, 2027243719: 2420, 3367119876: 1.25, 429398639: -2.5, 1285033423: 0,
        },
        events: [{
          guid: '18446744073709551610', value1: 389, flag: false, value2: 1,
          value3: '18446744073709551609',
          triggers: [{ hash: '18446744073709551608', value: 12.5 }],
          argumentIndices: [0, 1, 2, 3, 4],
        }],
      }],
    }],
  };
}

function wrap(model) {
  return zlibEncode(serializePayload(model));
}

function single(model, index = 0) {
  return { schema: model.schema, version: model.version, arguments: model.arguments, definitions: [model.definitions[index]] };
}

test('export -> inject -> re-export is byte-identical for a synthetic graph', () => {
  const model = parsePayload(serializePayload(syntheticModel()));
  const buffer = wrap(model);
  const before = adefsFile.decode(buffer).payload;
  const jsonA = aj.writeDefFull(single(model));
  const injected = aj.injectDefFull(buffer, jsonA);
  assert.equal(injected.replaced, true, 'the existing definition should be replaced');
  const after = adefsFile.decode(injected.output).payload;
  assert.ok(after.equals(before), 'payload bytes changed');
  const reparsed = parsePayload(after);
  const jsonB = aj.writeDefFull(single(reparsed, injected.definitionIndex));
  assert.equal(jsonB, jsonA, 're-exported JSON differs');
});

test('a multi-state definition round-trips byte-identically', () => {
  const model = parsePayload(serializePayload(syntheticModel()));
  const first = model.definitions[0].states[0];
  const second = {
    fields: { 3746237326: '14003_second', 2798691563: false },
    syncGlobal: '18446744073709551612',
    dtt: [{ 2330168062: 7, 1699119341: 1, 205488698: true, 1167662337: 'second' }],
    nodeType: 1,
    nodeFlag: true,
    node: { 3746237326: '18446744073709551611', 3196319741: 'clip_two', 2654933132: 'aux_two', 170801908: false, 2027243719: 120, 3367119876: 0.5, 429398639: 1.5, 1285033423: 2.5 },
    events: [],
  };
  for (const key of ['fields', 'node']) Object.defineProperty(second[key], '__fieldOrder', { value: [...first[key].__fieldOrder], enumerable: false });
  Object.defineProperty(second.dtt[0], '__fieldOrder', { value: [...first.dtt[0].__fieldOrder], enumerable: false });
  model.definitions[0].states.push(second);
  const buffer = zlibEncode(serializePayload(model));
  const before = adefsFile.decode(buffer).payload;
  const jsonA = aj.writeDefFull(single(model));
  const injected = aj.injectDefFull(buffer, jsonA);
  assert.ok(adefsFile.decode(injected.output).payload.equals(before), 'multi-state payload changed');
  const reparsed = parsePayload(adefsFile.decode(injected.output).payload);
  const jsonB = aj.writeDefFull({ schema: reparsed.schema, version: reparsed.version, arguments: reparsed.arguments, definitions: [reparsed.definitions[injected.definitionIndex]] });
  assert.equal(jsonB, jsonA, 'multi-state re-export differs');
});

test('64-bit ids survive the interchange without Number precision loss', () => {
  const model = parsePayload(serializePayload(syntheticModel()));
  const json = aj.writeDefFull(single(model));
  assert.ok(json.includes('18446744073709551610'), 'event guid was rounded');
  assert.ok(json.includes('18446744073709551611'), 'node id was rounded');
  assert.ok(json.includes('18446744073709551612'), 'sync global was rounded');
  assert.ok(json.includes('18446744073709551614'), 'argument guid was rounded');
  const injected = aj.injectDefFull(wrap(model), json);
  const reparsed = parsePayload(adefsFile.decode(injected.output).payload);
  assert.equal(reparsed.definitions[0].states[0].events[0].guid, '18446744073709551610');
  assert.equal(reparsed.arguments[0].guid, '18446744073709551614');
  assert.equal(reparsed.arguments[4].value, '18446744073709551613');
});

test('injecting an equivalent definition replaces it in place and is idempotent', () => {
  const model = parsePayload(serializePayload(syntheticModel()));
  const buffer = wrap(model);
  const json = aj.writeDefFull(single(model));
  const first = aj.injectDefFull(buffer, json);
  const second = aj.injectDefFull(first.output, json);
  assert.equal(first.replaced, true);
  assert.equal(second.replaced, true);
  assert.equal(second.definitions, first.definitions);
  assert.ok(adefsFile.decode(second.output).payload.equals(adefsFile.decode(first.output).payload));
});

test('DEF_EVENT export/inject preserves the event and resolves arguments', () => {
  const model = parsePayload(serializePayload(syntheticModel()));
  const event = model.definitions[0].states[0].events[0];
  const json = aj.writeDefEvent(event, model.arguments);
  assert.ok(json.includes('"editor format": "DEF_EVENT"'));
  const injected = aj.injectDefEvent(wrap(model), json);
  const reparsed = parsePayload(adefsFile.decode(injected.output).payload);
  const events = reparsed.definitions[0].states[0].events;
  assert.equal(events.length, 2);
  assert.deepEqual(events[1].argumentIndices, [0, 1, 2, 3, 4]);
  assert.equal(events[1].guid, event.guid);
  assert.equal(events[1].triggers[0].value, 12.5);
});

test('rejects malformed documents and unsupported layouts', () => {
  const model = parsePayload(serializePayload(syntheticModel()));
  const buffer = wrap(model);
  assert.throws(() => aj.writeDefFull({ schema: 'aurora-adefs-payload/v1', version: 1, arguments: [], definitions: [] }), /exactly one definition/);
  assert.throws(() => aj.injectDefFull(buffer, '{}'), /Invalid definition format/);
  assert.throws(() => aj.injectDefFull(buffer, '{"editor format":"DEF_FULL","version":2.0,"states":[],"groups":[]}'), /Invalid definition format/);
  assert.throws(() => aj.injectDefEvent(buffer, '{"editor format":"DEF_EVENT","version":1.0}'), /Invalid event format|Invalid event/);
  assert.throws(() => aj.injectDefFull(buffer, '{"editor format":"DEF_FULL","version":1.0,"states":[{"node":{"type":2,"val0":false,"kv":{},"children":[]}}],"groups":[]}'), /node\.type 2/);
  assert.throws(() => aj.parseJson('{'), /JSON parse error/);
});

test('real AnimationEditor export matches the app document and round-trips byte-identically', (t) => {
  if (!fs.existsSync(REAL_PAYLOAD) || !fs.existsSync(REAL_EXPORT)) return t.skip('real 273 fixture is not present');
  const model = parsePayload(fs.readFileSync(REAL_PAYLOAD));
  const jsonA = aj.writeDefFull(single(model, 0));
  // Semantic comparison against the real app export (BigInt-normalised).
  const normalize = value => {
    if (typeof value === 'bigint') return Number(value);
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === 'object') {
      const out = {};
      for (const key of Object.keys(value)) out[key] = normalize(value[key]);
      return out;
    }
    return value;
  };
  const ours = normalize(aj.parseJson(jsonA).states);
  const real = normalize(aj.parseJson(fs.readFileSync(REAL_EXPORT, 'utf8')).states);
  assert.deepEqual(ours, real);
  // Payload identity through inject.
  const buffer = zlibEncode(fs.readFileSync(REAL_PAYLOAD));
  const injected = aj.injectDefFull(buffer, jsonA);
  assert.ok(adefsFile.decode(injected.output).payload.equals(fs.readFileSync(REAL_PAYLOAD)));
  // Re-export identity for every definition.
  let current = buffer;
  for (let i = 0; i < model.definitions.length; i++) {
    const currentModel = parsePayload(adefsFile.decode(current).payload);
    const doc = aj.writeDefFull(single(currentModel, i));
    const result = aj.injectDefFull(current, doc);
    const reparsed = parsePayload(adefsFile.decode(result.output).payload);
    assert.equal(aj.writeDefFull(single(reparsed, result.definitionIndex)), doc, `definition ${i} re-export differs`);
    current = result.output;
  }
  assert.ok(adefsFile.decode(current).payload.equals(fs.readFileSync(REAL_PAYLOAD)));
});

test('real oodle .adefs round-trips through the shared codec path', (t) => {
  if (!fs.existsSync(REAL_ADEFS) || !fs.existsSync(HELPER) || !fs.existsSync(OODLE)) return t.skip('real oodle fixture or codec helper is not present');
  const options = { workRoot: path.join(require('node:os').tmpdir(), 'aurora-w25-adefs'), oodlePath: OODLE, helperPath: HELPER };
  const raw = fs.readFileSync(REAL_ADEFS);
  const decoded = adefsFile.decode(raw, options);
  assert.equal(decoded.codec, 'oodle');
  const model = parsePayload(decoded.payload);
  const json = aj.writeDefFull(single(model, 0));
  const injected = aj.injectDefFull(raw, json, options);
  assert.equal(injected.codec, 'oodle');
  assert.ok(adefsFile.decode(injected.output, options).payload.equals(decoded.payload));
});
