'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { parseAndResolve } = require('../src/meta-fbs-parse');
const codec = require('../src/meta-jsfb-codec');
const schemaDb = require('../src/meta-schema-db');
const {
  findInputDb,
  realJsfbPath,
  buildSyntheticJsfb,
  SYNTHETIC_SCHEMA_FBS,
} = require('./helpers');

const syntheticSchema = parseAndResolve(SYNTHETIC_SCHEMA_FBS);

test('codec: synthetic buffer reads the expected values', () => {
  const buf = buildSyntheticJsfb(1);
  const model = codec.readJsfb(buf, syntheticSchema);
  assert.equal(model.ident, 'Test');
  assert.equal(model.root.$type, 'Outer');
  assert.equal(model.root.$fields.id.$value, 7);
  assert.equal(model.root.$fields.name.$value.$value, 'hello');
  assert.equal(model.root.$fields.inner.$value.$type, 'Inner');
  assert.equal(model.root.$fields.inner.$value.$fields.value.$value, 42);
  const items = model.root.$fields.items.$value;
  assert.equal(items.$count, 2);
  assert.equal(items.$items[0].$fields.value.$value, 42);
  assert.equal(items.$items[1].$fields.value.$value, 43);
  const payload = model.root.$fields.payload;
  assert.equal(payload.$value.$type, 1);
  assert.equal(payload.$value.$node.$type, 'Inner');
});

test('codec: synthetic union resolves a table member', () => {
  const buf = buildSyntheticJsfb(2);
  const model = codec.readJsfb(buf, syntheticSchema);
  const payload = model.root.$fields.payload;
  assert.equal(payload.$value.$type, 2);
  assert.equal(payload.$value.$node.$type, 'Other');
  assert.equal(payload.$value.$node.$fields.tag.$value, 9);
});

test('codec: parse -> emit is byte-identical on the synthetic buffer', () => {
  for (const payloadType of [1, 2]) {
    const buf = buildSyntheticJsfb(payloadType);
    const model = codec.readJsfb(buf, syntheticSchema);
    const out = codec.writeJsfb(model, syntheticSchema);
    assert.equal(out.length, buf.length, `payload ${payloadType}: length`);
    assert.equal(out.equals(buf), true, `payload ${payloadType}: bytes`);
  }
});

test('codec: negative soff (table before vtable) is resolved', () => {
  const buf = buildSyntheticJsfb(1);
  const model = codec.readJsfb(buf, syntheticSchema);
  assert.equal(model.root.$offset - model.root.$vtable, -112);
  const inner = model.root.$fields.inner.$value;
  assert.equal(inner.$offset - inner.$vtable, -24);
  const other = codec.readJsfb(buildSyntheticJsfb(2), syntheticSchema).root.$fields.payload.$value.$node;
  assert.equal(other.$offset - other.$vtable, -8);
});

test('codec: in-place scalar edit changes exactly one byte', () => {
  const buf = buildSyntheticJsfb(1);
  const model = codec.readJsfb(buf, syntheticSchema);
  codec.setPath(model, 'root.id', 99);
  const out = codec.writeJsfb(model, syntheticSchema);
  assert.equal(out.length, buf.length);
  let diffs = 0;
  for (let i = 0; i < buf.length; i += 1) if (buf[i] !== out[i]) diffs += 1;
  assert.equal(diffs, 1, 'only the edited scalar byte changes');
  assert.equal(out.readUInt32LE(12), 99);
});

test('codec: same-length string edit changes only the string bytes', () => {
  const buf = buildSyntheticJsfb(1);
  const model = codec.readJsfb(buf, syntheticSchema);
  codec.setPath(model, 'root.name', 'abcde');
  const out = codec.writeJsfb(model, syntheticSchema);
  assert.equal(out.toString('ascii', 212, 217), 'abcde');
  let diffs = 0;
  for (let i = 0; i < buf.length; i += 1) if (buf[i] !== out[i]) diffs += 1;
  assert.equal(diffs, 5, 'only the five string bytes change');
});

test('codec: string length change is rejected for in-place edit', () => {
  const model = codec.readJsfb(buildSyntheticJsfb(1), syntheticSchema);
  assert.throws(() => codec.setPath(model, 'root.name', 'toolong'), /requires a rebuild/);
});

// Real-file round-trip. Requires both env vars: the schema DB comes from the
// add-on input root, the .jsfb files from the 2K26 extraction Root.
const REAL_CASES = [
  ['EntranceListData_WWE2K26', 'Entrances/EntranceListData.jsfb'],
  ['VictoryListData_WWE2K26', 'Entrances/VictoryListData.jsfb'],
  ['BookingAssetData_WWE2K26', 'GMMode/Booking/BookingAssetData.jsfb'],
  ['CommonCommissionerGoals_WWE2K26', 'GMMode/CommissionerGoalData/CommonCommissionerGoals.jsfb'],
  ['CutsceneAssembly_WWE2K26', 'Cutscene/CutsceneAssembly/9996.jsfb'],
  ['ArenaData_WWE2K26', 'Arena/ArenaData.jsfb'],
  ['MusicList_WWE2K26', 'Audio/MusicList.jsfb'],
  ['CharProfileTable_WWE2K26', 'Roster/CharProfileTable.jsfb'],
  ['CostumesTable_WWE2K26', 'Characters/CostumesTable.jsfb'],
  ['TeamsTable_WWE2K26', 'Stable/TeamsTable.jsfb'],
  ['LocationsData_WWE2K26', 'Roster/LocationsData.jsfb'],
  ['MatchTypeData_WWE2K26', 'SharedGameplay/MatchTypeData.jsfb'],
  ['GameTypeData_WWE2K26', 'Rules/GameTypeData.jsfb'],
  ['TagRuleData_WWE2K26', 'Rules/TagRuleData.jsfb'],
  ['PowerCardModelData_WWE2K26', 'GMMode/PowerCards/PowerCardModelData.jsfb'],
  ['DramasModelData_WWE2K26', 'GMMode/Dramas/DramasModelData.jsfb'],
];

const realEnabled = Boolean(findInputDb()) && Boolean(realJsfbPath(''));

test('codec: real .jsfb parse -> emit is byte-identical (env-gated)', { skip: !realEnabled }, (t) => {
  const db = schemaDb.parseSchemaDb(schemaDb.loadSchemaDb(findInputDb()));
  let totalBytes = 0;
  for (const [schemaName, relative] of REAL_CASES) {
    const filePath = realJsfbPath(relative);
    if (!fs.existsSync(filePath)) {
      t.diagnostic(`skip missing ${relative}`);
      continue;
    }
    const entry = db.schemas.find((s) => s.name === schemaName && s.group === 4);
    assert.ok(entry, `schema ${schemaName} present in the DB`);
    const buf = fs.readFileSync(filePath);
    const schema = parseAndResolve(entry.fbs.toString('utf8'));
    const model = codec.readJsfb(buf, schema, { validate: true });
    const out = codec.writeJsfb(model, schema);
    assert.equal(out.length, buf.length, `${relative}: length`);
    assert.equal(out.equals(buf), true, `${relative}: bytes`);
    totalBytes += buf.length;
  }
  assert.ok(totalBytes > 1_000_000, `expected >1MB of real files, saw ${totalBytes}`);
});
