'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const propmaps = require('../../../animation/tools/aurora-formats/propmaps');
const { createPropmapsEditorService } = require('./propmaps-editor-service');
const matchCreator = require('../../../animation/tools/aurora-formats/matchcreator-weapon-wheel');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-propmaps-editor-'));
const sampleValues = [14000, 3, 'Test Prop', 7, '0x0123456789ABCDEF', '0x0000000000000002',
  '0x0000000000000003', '0x0000000000000004', '0x0000000000000005', '0x0000000000000006',
  49000, '0x0000000000000007', '0x0000000000000008', 9, '0x000000000000000A'];

function makeRecord(values, index = 0) {
  return {
    index,
    fields: values.map((value, fieldIndex) => ({
      index: fieldIndex,
      schemaName: propmaps.RECORD_FIELD_NAMES[fieldIndex],
      schemaType: propmaps.RECORD_FIELD_TYPES[fieldIndex],
      value
    }))
  };
}

try {
  const source = path.join(temp, 'source.propmaps');
  const sourceBytes = propmaps.encode([makeRecord(sampleValues)]);
  fs.writeFileSync(source, sourceBytes);
  const sourceHash = require('node:crypto').createHash('sha256').update(fs.readFileSync(source)).digest('hex');
  const bundledTools = path.join(__dirname, '..', '..', 'app', 'tools', 'entry-studio', 'tools');
  const service = createPropmapsEditorService({
    modulePath: path.join(bundledTools, 'aurora-formats', 'propmaps.js'),
    matchCreatorModulePath: path.join(bundledTools, 'aurora-formats', 'matchcreator-weapon-wheel.js'),
  });
  const inspected = service.inspect(source);
  assert.strictEqual(inspected.identifier, 'Asse');
  assert.strictEqual(inspected.records[0].fields[0].value, 14000);

  const output = path.join(temp, 'edited.propmaps');
  const saved = service.saveCopy(source, output, {
    edits: [{ recordIndex: 0, fieldIndex: 0, value: '14001' }, { recordIndex: 0, fieldIndex: 2, value: 'Changed Prop' }],
    appendRecords: [{ fields: makeRecord(sampleValues.map((value, i) => i === 0 ? '14002' : value), 1).fields }]
  });
  assert.strictEqual(saved.count, 2);
  assert.strictEqual(saved.records[0].fields.find((field) => field.index === 0).value, 14001);
  assert.strictEqual(saved.records[0].fields.find((field) => field.index === 2).value, 'Changed Prop');
  assert.strictEqual(saved.records[0].fields.find((field) => field.index === 14).value, '0x000000000000000A');
  assert.strictEqual(saved.records[1].fields.find((field) => field.index === 0).value, 14002);
  assert.strictEqual(require('node:crypto').createHash('sha256').update(fs.readFileSync(source)).digest('hex'), sourceHash, 'source bytes remain untouched');
  const removed = service.saveCopy(source, path.join(temp, 'removed.propmaps'), { deleteRecordIndexes: [0] });
  assert.strictEqual(removed.count, 0);
  const importSource = path.join(temp, 'arena-props-import.propmaps');
  fs.writeFileSync(importSource, propmaps.encode([
    makeRecord(sampleValues.map((value, i) => i === 0 ? 14000 : i === 2 ? 'Duplicate must not replace' : i === 12 ? '0x0000000000000000' : value), 0),
    makeRecord(sampleValues.map((value, i) => i === 0 ? 14003 : i === 2 ? 'Imported Prop' : i === 12 ? '0x0000000000000000' : value), 1)
  ]));
  const mergedPath = path.join(temp, 'arena-props-merged.propmaps');
  const merged = service.importArenaProps(source, importSource, mergedPath);
  assert.strictEqual(merged.importedRecordCount, 2);
  assert.strictEqual(merged.appendedCount, 1);
  assert.strictEqual(merged.duplicateCount, 1);
  assert.strictEqual(merged.map.count, 2);
  assert.strictEqual(merged.map.records[0].fields.find((field) => field.index === 2).value, 'Test Prop', 'duplicate IDs retain the existing target record');
  assert.strictEqual(merged.map.records[1].fields.find((field) => field.index === 0).value, 14003);
  assert.throws(() => service.importArenaProps(source, source, path.join(temp, 'same-input.propmaps')), /two different/);
  assert.throws(() => service.importArenaProps(source, importSource, source), /new separate copy/);
  assert.throws(() => service.saveCopy(source, source, {}), /separate copy/);
  assert.throws(() => service.saveCopy(source, path.join(temp, 'collision.propmaps'), {
    appendRecords: [{ fields: makeRecord(sampleValues).fields }]
  }), /already exists in the output map/);
  assert.throws(() => service.saveCopy(source, path.join(temp, 'bad.propmaps'), {
    appendRecords: [{ fields: makeRecord(sampleValues.map((value, i) => i === 0 ? '14000' : value)).fields }]
  }), /already exists in the output map/);
  assert.throws(() => service.saveCopy(source, path.join(temp, 'invalid.propmaps'), {
    edits: [{ recordIndex: 0, fieldIndex: 0, value: '-1' }]
  }), /unsigned 32-bit integer/);

  const weaponImport = path.join(temp, 'weapon-import.propmaps');
  fs.writeFileSync(weaponImport, propmaps.encode([
    makeRecord(sampleValues.map((value, i) => i === 0 ? 14000 : i === 10 ? 777001 : i === 12 ? '0x0000000000000001' : value), 0),
    makeRecord(sampleValues.map((value, i) => i === 0 ? 14004 : i === 10 ? 777002 : i === 12 ? '0x0000000000000001' : value), 1),
  ]));
  const matchCreatorSource = path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'fixtures', 'matchtype', 'MatchCreator', 'MatchCreatorTables.jsfb');
  const matchCreatorSourceHash = require('node:crypto').createHash('sha256').update(fs.readFileSync(matchCreatorSource)).digest('hex');
  const matchCreatorOutput = path.join(temp, 'mod', 'MatchCreator', 'MatchCreatorTables.jsfb');
  assert.deepEqual(service.previewArenaPropsImport(source, weaponImport), {
    importedRecordCount: 2,
    appendedCount: 1,
    duplicateCount: 1,
    weaponWheelUpdateCount: 2,
  });
  assert.throws(() => service.importArenaProps(source, weaponImport, path.join(temp, 'missing-creator.propmaps')), /Choose the shared MatchCreatorTables/);
  assert.equal(fs.existsSync(path.join(temp, 'missing-creator.propmaps')), false, 'failure to provide the shared table writes no prop-map output');
  const weaponResult = service.importArenaProps(source, weaponImport, path.join(temp, 'weapon-merged.propmaps'), {
    matchCreatorFile: matchCreatorSource,
    matchCreatorOutputFile: matchCreatorOutput,
  });
  assert.equal(weaponResult.appendedCount, 1);
  assert.equal(weaponResult.duplicateCount, 1);
  assert.equal(weaponResult.weaponWheel.updatedCount, 0);
  assert.equal(weaponResult.weaponWheel.appendedCount, 2);
  const wheel = matchCreator.inspectWeaponWheel(matchCreatorOutput);
  assert.equal(wheel.rowCount, 39);
  assert.deepEqual(wheel.rows.slice(-2).map((row) => [row.propId, row.sdbNameId]), [[14000, 777001], [14004, 777002]]);
  assert.equal(fs.existsSync(path.join(temp, 'weapon-merged.propmaps')), true);
  assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(matchCreatorSource)).digest('hex'), matchCreatorSourceHash, 'shared source table remains byte-identical');

  const referenceFiles = [
    'D:/release-tests/tools/extracted/Jeff Hardy Painted Chair/Jeff Hardy Painted Chair/Arena Props/JeffSteelChair.propmaps',
    'D:/release-tests/tools/extracted/Restored Entrance Props Mod 2K26 V2/Restored Entrance Props Mod 2K26 V2/Arena Props/SB_glasses.propmaps'
  ].filter((file) => fs.existsSync(file));
  for (const [index, reference] of referenceFiles.entries()) {
    const originalHash = require('node:crypto').createHash('sha256').update(fs.readFileSync(reference)).digest('hex');
    const original = service.inspect(reference);
    const name = original.records[0].fields.find((field) => field.index === 2);
    assert(name && typeof name.value === 'string', 'reference fixture exposes a readable prop name');
    const copyPath = path.join(temp, `reference-${index}.propmaps`);
    const copy = service.saveCopy(reference, copyPath, { edits: [{ recordIndex: 0, fieldIndex: 2, value: `${name.value}-Aurora` }] });
    assert.strictEqual(copy.count, original.count);
    assert.strictEqual(copy.records[0].fields.find((field) => field.index === 2).value, `${name.value}-Aurora`);
    assert.deepStrictEqual(copy.records.slice(1).map((record) => record.fields.map((field) => [field.index, field.value])),
      original.records.slice(1).map((record) => record.fields.map((field) => [field.index, field.value])));
    assert.strictEqual(require('node:crypto').createHash('sha256').update(fs.readFileSync(reference)).digest('hex'), originalHash, 'reference source remains byte-identical');
  }
  console.log('Prop-map editor service test passed.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
