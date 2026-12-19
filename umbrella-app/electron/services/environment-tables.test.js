'use strict';

// Environment section writer status, measured against the tracked fixtures.
//
// The section map describes the PropsSet tables and PropsData_AssetMap as
// "field" (no duplicate writer) and PropsPositions as "dedicated+duplicate".
// This file records what the generic duplicate writer actually does on the
// tracked bytes, so the environment claims rest on a test instead of a note:
//
//   - six non-empty PropsSets append one row and re-read cleanly;
//   - the ten empty PropsSets expose no table-record vector to append to;
//   - PropsData_AssetMap and PropsPositions append one row;
//   - PropsSet_Gameplay_Casket is still refused as ambiguous.
//
// Measured 2026-11-11: the tracked PropsData_AssetMap.jsfb has 876 rows
// (876 -> 877 after the append). The "110 -> 111" figure in the task brief is
// the Belts/BeltsData/BeltsData_AssetMap.jsfb count, which belt-tables.test.js
// already covers; it is not a PropsData_AssetMap count. The test asserts the
// measured 876 -> 877 and the mismatch is reported separately.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createJsfbEditorService } = require('./jsfb-editor-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const bakeRoot = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe');
const propsSetSkeleton = path.join(bakeRoot, 'Environment', 'PropsSet');
const propsSetAudit = path.resolve(
  __dirname, '..', '..', '..',
  'animation', 'workflows', 'victory-6100-2k19',
  'outputs', 'active-load-order-audit-20261023',
  'left', 'Environment', 'PropsSet'
);
const propsSetFixtures = path.resolve(
  __dirname, '..', '..', '..',
  'animation', 'tools', 'fixtures', 'native', 'environment', 'PropsSet'
);
const assetMapFile = path.join(bakeRoot, 'Props', 'PropsData', 'PropsData_AssetMap.jsfb');
const propsPositionsFile = path.join(bakeRoot, 'Environment', 'EnvironmentSetup', 'PropsPositions.jsfb');

let tempSequence = 0;

function service() {
  return createJsfbEditorService({ appRoot, bundledToolPath: () => '' });
}

function sha(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

// The tracked skeleton is authoritative. Four PropsSet fixtures exist only in
// the tracked load-order audit tree; those are named in the tests that use them.
function propsSetFile(name) {
  const fixture = path.join(propsSetFixtures, 'PropsSet_' + name + '.jsfb');
  if (fs.existsSync(fixture)) return fixture;
  const skeleton = path.join(propsSetSkeleton, 'PropsSet_' + name + '.jsfb');
  if (fs.existsSync(skeleton)) return skeleton;
  const audit = path.join(propsSetAudit, 'PropsSet_' + name + '.jsfb');
  assert.ok(fs.existsSync(audit), 'missing tracked PropsSet fixture for ' + name);
  return audit;
}

function tempOutput(label) {
  tempSequence += 1;
  return path.join(
    os.tmpdir(),
    'aurora-env-' + process.pid + '-' + tempSequence + '-' + label.replace(/[^A-Za-z0-9_.-]/g, '_') + '.jsfb'
  );
}

function largestVector(targets) {
  return targets.vectors.reduce((best, entry) => (!best || entry.count > best.count ? entry : best), null);
}

function largestVectorCount(targets) {
  return targets.vectors.reduce((best, entry) => Math.max(best, entry.count), 0);
}

// Pick the next identity in the same width as the table's identity field. Every
// fixture used here has 4-byte identities except PropsPositions (1 byte).
function nextFreeId(vector) {
  const width = vector.identity ? vector.identity.width : 4;
  const cap = width === 1 ? 0xff : width === 2 ? 0xffff : 0xffffffff;
  const used = new Set(
    vector.records
      .filter((record) => record.idField && typeof record.idField.value === 'number')
      .map((record) => record.idField.value)
  );
  let candidate = used.size ? Math.max(...used) + 1 : 1;
  while (used.has(candidate)) candidate += 1;
  assert.ok(candidate <= cap, 'no in-range identity is free in this vector');
  return candidate;
}

const DUPLICATE_CASES = [
  { name: 'Ambulance', before: 1, after: 2 },
  { name: 'Gameplay_Dumpster', before: 1, after: 2 },
  { name: 'Gameplay_LadderMatch_0', before: 2, after: 3 },
  { name: 'Gameplay_TableMatch_0', before: 2, after: 3 },
  { name: 'Gameplay_TLCMatch_0', before: 2, after: 3 },
  { name: 'Wargames', before: 7, after: 8 }
];

for (const item of DUPLICATE_CASES) {
  test('PropsSet_' + item.name + ' accepts the generic duplicate writer (' + item.before + ' -> ' + item.after + ')', () => {
    const file = propsSetFile(item.name);
    const before = sha(file);
    const output = tempOutput('propset-' + item.name);
    try {
      const editor = service();
      const targets = editor.listDuplicateTargets(file);
      const vector = largestVector(targets);
      assert.ok(vector, 'no table-record vector was found');
      assert.strictEqual(vector.count, item.before, 'unexpected source row count');
      assert.ok(vector.identity, 'the record vector has no identity width');
      const last = vector.records[vector.records.length - 1];
      assert.ok(last.idField, 'the last row has no identity field');

      const newId = nextFreeId(vector);
      const result = editor.duplicateRecord(file, output, {
        vectorOffset: vector.vectorOffset,
        recordIndex: last.index,
        idField: 0,
        newId
      });

      assert.strictEqual(result.identifier, targets.identifier);
      assert.strictEqual(result.countBefore, item.before);
      assert.strictEqual(result.countAfter, item.after);
      assert.strictEqual(result.verification.countDelta, 1);
      assert.strictEqual(result.verification.existingRowsIdentical, item.before);
      assert.strictEqual(result.verification.appendedRowPresent, true);
      assert.strictEqual(result.verification.appendedIdentityVerified, true);
      assert.strictEqual(result.verification.shapesPreserved, true);
      assert.strictEqual(result.appended.identity.value, newId);
      assert.ok(result.verification.referencesVerified > 0, 'no references were verified');
      assert.strictEqual(fs.existsSync(output), true, 'the duplicate output was not written');
      assert.strictEqual(sha(file), before, 'the source fixture must be unchanged');
    } finally {
      if (fs.existsSync(output)) fs.unlinkSync(output);
    }
  });
}

// The ten match PropSets with no rows. A 32-byte table still has a vector slot,
// but it is empty, so there is nothing for the generic writer to append.
const EMPTY_PROP_SETS = [
  'BloodlineRules',
  'EliminationChamber',
  'ExtremeRules',
  'FallsCountAnywhere',
  'HIAC',
  'Inferno',
  'IQuit',
  'LastManStanding',
  'SteelCage',
  'Underground'
];

for (const name of EMPTY_PROP_SETS) {
  test('PropsSet_' + name + ' is empty and has no row to append', () => {
    const file = propsSetFile(name);
    const before = sha(file);
    const output = tempOutput('empty-' + name);
    try {
      const editor = service();
      const targets = editor.listDuplicateTargets(file);
      assert.strictEqual(targets.vectorCount, 0, 'an empty PropsSet exposed a table-record vector');
      assert.strictEqual(largestVectorCount(targets), 0, 'the largest vector is not zero-row');
      assert.strictEqual(editor.inspectFile(file).recordCount, 0, 'the file exposes records');
      assert.throws(
        () => editor.duplicateRecord(file, output, { recordIndex: 0, idField: 0, newId: 1 }),
        /no table-record vector to duplicate into/,
        'the generic writer must refuse an empty PropsSet'
      );
      assert.strictEqual(fs.existsSync(output), false, 'a refused writer must not create an output file');
      assert.strictEqual(sha(file), before, 'the source fixture must be unchanged');
    } finally {
      if (fs.existsSync(output)) fs.unlinkSync(output);
    }
  });
}

test('PropsData_AssetMap accepts the generic duplicate writer (876 -> 877)', () => {
  const before = sha(assetMapFile);
  const output = tempOutput('propsdata-assetmap');
  try {
    const editor = service();
    const targets = editor.listDuplicateTargets(assetMapFile);
    assert.strictEqual(targets.vectorCount, 1);
    const vector = largestVector(targets);
    assert.strictEqual(vector.count, 876);
    assert.deepStrictEqual(vector.identity, { field: 0, width: 4 });
    const last = vector.records[vector.records.length - 1];
    assert.ok(last.idField, 'the last asset-map row has no identity field');

    const newId = nextFreeId(vector);
    const result = editor.duplicateRecord(assetMapFile, output, {
      vectorOffset: vector.vectorOffset,
      recordIndex: last.index,
      idField: 0,
      newId
    });

    assert.strictEqual(result.countBefore, 876);
    assert.strictEqual(result.countAfter, 877);
    assert.strictEqual(result.verification.countDelta, 1);
    assert.strictEqual(result.verification.existingRowsIdentical, 876);
    assert.strictEqual(result.verification.shapesPreserved, true);
    assert.strictEqual(sha(assetMapFile), before, 'the source fixture must be unchanged');
  } finally {
    if (fs.existsSync(output)) fs.unlinkSync(output);
  }
});

test('PropsPositions accepts the generic duplicate writer (27 -> 28)', () => {
  const before = sha(propsPositionsFile);
  const output = tempOutput('props-positions');
  try {
    const editor = service();
    const targets = editor.listDuplicateTargets(propsPositionsFile);
    const matches = targets.vectors.filter((entry) => entry.count === 27);
    assert.strictEqual(matches.length, 1, 'the 27-row placement vector was not unique');
    const vector = matches[0];
    assert.deepStrictEqual(vector.identity, { field: 0, width: 1 });
    const last = vector.records[vector.records.length - 1];
    assert.ok(last.idField, 'the last placement row has no identity field');

    const newId = nextFreeId(vector);
    const result = editor.duplicateRecord(propsPositionsFile, output, {
      vectorOffset: vector.vectorOffset,
      recordIndex: last.index,
      idField: 0,
      newId
    });

    assert.strictEqual(result.countBefore, 27);
    assert.strictEqual(result.countAfter, 28);
    assert.strictEqual(result.verification.countDelta, 1);
    assert.strictEqual(result.verification.existingRowsIdentical, 27);
    assert.strictEqual(result.verification.shapesPreserved, true);
    assert.strictEqual(sha(propsPositionsFile), before, 'the source fixture must be unchanged');
  } finally {
    if (fs.existsSync(output)) fs.unlinkSync(output);
  }
});

// Recorded limitation, not a supported capability. The Casket table still has a
// 4-byte word that can be read as either a nested vector or a string, so the
// generic writer refuses it before writing anything.
test('PropsSet_Gameplay_Casket is refused by the generic writer as ambiguous', () => {
  const file = propsSetFile('Gameplay_Casket');
  const before = sha(file);
  const output = tempOutput('propset-casket');
  try {
    const editor = service();
    const targets = editor.listDuplicateTargets(file);
    const vector = largestVector(targets);
    assert.ok(vector, 'no table-record vector was found');
    assert.strictEqual(vector.count, 1);
    const last = vector.records[vector.records.length - 1];
    assert.ok(last.idField, 'the last row has no identity field');

    assert.throws(
      () => editor.duplicateRecord(file, output, {
        vectorOffset: vector.vectorOffset,
        recordIndex: last.index,
        idField: 0,
        newId: nextFreeId(vector)
      }),
      /ambiguous reference/,
      'the Casket table must still be refused, not silently treated as supported'
    );
    assert.strictEqual(fs.existsSync(output), false, 'a refused writer must not create an output file');
    assert.strictEqual(sha(file), before, 'the source fixture must be unchanged');
  } finally {
    if (fs.existsSync(output)) fs.unlinkSync(output);
  }
});
