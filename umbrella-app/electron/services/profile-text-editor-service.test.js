'use strict';

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createProfileTextEditorService } = require('./profile-text-editor-service');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-profile-editor-'));
try {
  const source = path.join(temp, 'arena.arenaprofile');
  const output = path.join(temp, 'arena-edited.arenaprofile');
  fs.writeFileSync(source, 'ProfileStart,1,SMALL VENUE,12345678901234567890,true,false;');
  const service = createProfileTextEditorService({ modulePath: path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'aurora-formats', 'profile-text.js') });
  const before = service.inspect(source);
  assert.strictEqual(before.format, 'arenaprofile');
  assert.strictEqual(before.records[0].fields[2], '12345678901234567890');
  assert.strictEqual(before.placement, null);
  const after = service.saveCopy(source, output, [{ recordIndex: 0, fieldIndex: 1, value: 'LARGE VENUE' }]);
  assert.strictEqual(after.records[0].fields[1], 'LARGE VENUE');
  assert.strictEqual(before.records[0].fields[2], after.records[0].fields[2]);
  assert.throws(() => service.saveCopy(source, source, []), /separate copy/);

  const realArenaProfiles = [
    'D:/release-tests/tools/extracted/Hidden Arenas Unlocked/Hidden Arenas Unlocked/HELLS COLOSSEUM.arenaprofile',
    'D:/release-tests/tools/extracted/Hidden Arenas Unlocked/Hidden Arenas Unlocked/HERO HQ.arenaprofile',
    'D:/release-tests/tools/extracted/Hidden Arenas Unlocked/Hidden Arenas Unlocked/ORDER OF ANARCHY.arenaprofile',
    'D:/release-tests/tools/extracted/Hidden Arenas Unlocked/Hidden Arenas Unlocked/ORDER OF MALICE.arenaprofile',
    'D:/release-tests/tools/extracted/Hidden Arenas Unlocked/Hidden Arenas Unlocked/ORDER OF SHADOWS 2.arenaprofile',
    'D:/release-tests/tools/extracted/Hidden Arenas Unlocked/Hidden Arenas Unlocked/ORDER OF SHADOWS.arenaprofile',
    'D:/release-tests/tools/extracted/Hidden Arenas Unlocked/Hidden Arenas Unlocked/ORDER OF TRADITION.arenaprofile'
  ].filter((file) => fs.existsSync(file));
  for (const [index, realSource] of realArenaProfiles.entries()) {
    const realBytes = fs.readFileSync(realSource);
    const realHash = crypto.createHash('sha256').update(realBytes).digest('hex');
    const inspected = service.inspect(realSource);
    assert.strictEqual(inspected.format, 'arenaprofile');
    assert.ok(inspected.records.some((record) => !record.blank && record.fields.length > 1));
    const realRecord = inspected.records.find((record) => !record.blank && record.fields.length > 1);
    const originalFields = realRecord.fields.slice();
    const testLabel = `AURORA-OFFLINE-VERIFY-${index}`;
    const realOutput = path.join(temp, `real-arena-profile-${index}.arenaprofile`);
    const roundTrip = service.saveCopy(realSource, realOutput, [{ recordIndex: realRecord.index, fieldIndex: 1, value: testLabel }]);
    assert.strictEqual(roundTrip.records[realRecord.index].fields[1], testLabel);
    const expectedRecords = inspected.records.map((record) => {
      if (record.blank) return { index: record.index, blank: true };
      const fields = record.fields.slice();
      if (record.index === realRecord.index) fields[1] = testLabel;
      return { index: record.index, recordType: record.recordType, fields, terminated: record.terminated };
    });
    assert.deepStrictEqual(roundTrip.records, expectedRecords, 'only the selected text field changes across the entire profile');
    assert.strictEqual(roundTrip.records[realRecord.index].fields.filter((_value, fieldIndex) => fieldIndex !== 1).join('\0'), originalFields.filter((_value, fieldIndex) => fieldIndex !== 1).join('\0'));
    assert.strictEqual(crypto.createHash('sha256').update(fs.readFileSync(realSource)).digest('hex'), realHash, 'real source profile remains unchanged');
  }

  const props = path.join(temp, 'props.propsprofile');
  fs.writeFileSync(props, 'PROP,4,0,0,105,0,0,60,15010;\r\nPROP,5,-12.5,3.25,104,0,0,30,15010;\r\n');
  const propsInspection = service.inspect(props);
  assert.strictEqual(propsInspection.format, 'propsprofile');
  assert.strictEqual(propsInspection.placement.recordCount, 2);
  assert.strictEqual(propsInspection.placement.placedCount, 2);
  assert.deepStrictEqual(propsInspection.placement.bounds, { min: [-12.5, 0, 104], max: [0, 3.25, 105] });
  assert.strictEqual(propsInspection.placement.props[1].x, -12.5);
  assert.strictEqual(propsInspection.placement.props[1].state, 15010);
  const propsOutput = path.join(temp, 'props-edited.propsprofile');
  const propsEdited = service.saveCopy(props, propsOutput, [{ recordIndex: 1, fieldIndex: 2, value: '9.5' }]);
  assert.strictEqual(propsEdited.placement.bounds.max[1], 9.5);
  assert.strictEqual(propsEdited.placement.props[0].y, 0);
  const propsLayout = path.join(temp, 'props-layout.propsprofile');
  const layout = service.saveCopy(props, propsLayout, {
    deleteRecordIndexes: [0],
    appendRecords: [{ fields: ['6', '15', '0', '105', '0', '0', '0', '15010'] }]
  });
  assert.strictEqual(layout.placement.recordCount, 2);
  assert.strictEqual(layout.placement.props[0].propId, 5);
  assert.strictEqual(layout.placement.props[0].x, -12.5);
  assert.strictEqual(layout.placement.props[1].propId, 6);
  assert.strictEqual(fs.readFileSync(props, 'utf8').split(/\r?\n/).filter(Boolean).length, 2, 'source profile remains unchanged');
  assert.throws(() => service.saveCopy(props, path.join(temp, 'invalid.propsprofile'), {
    appendRecords: [{ fields: ['7', 'not-a-number', '0', '0', '0', '0', '0', '0'] }]
  }), /eight numeric fields/);
  console.log(`Profile text editor service test passed (${realArenaProfiles.length} local .arenaprofile fixture(s) checked).`);
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
