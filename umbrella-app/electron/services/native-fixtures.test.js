'use strict';

// Native-fixture coverage for the three payloads the audit listed as missing
// tracked fixtures: Belts/_Jtables/BeltDataTable.jsfb,
// Particle/gamejptclconfig.jsfb and Characters/CostumesTable.jsfb.
//
// The fixtures are byte copies of the read-only v116 extraction
// (`D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root\...`);
// sizes, SHA-256 and row counts are recorded in
// `animation/tools/fixtures/native/PROVENANCE.md` and re-asserted here.
//
// Every writer runs against the tracked fixture read-only and writes to a temp
// directory that is deleted afterwards. No fixture, section map or ledger is
// modified by this file.
//
// Recorded expectation mismatch (reported, not silently adjusted):
//   * `gamejptclconfig.jsfb` was described as "168 rows / ~23.7 KB". Only the
//     26,304-byte v116 `Root/` copy has 168 rows. The 23,728-byte variant (the
//     bundled skeleton / bakedfile01 payload) has 152 rows, so the size and the
//     row count in that note belong to two different files. This test pins the
//     168-row copy.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createJsfbEditorService } = require('./jsfb-editor-service');
const costumeAppender = require('../../../animation/tools/append-2k26-costume-entry');

const repoRoot = path.join(__dirname, '..', '..', '..');
const fixtureRoot = path.join(repoRoot, 'animation', 'tools', 'fixtures', 'native');
const appRoot = path.join(__dirname, '..', '..', 'app');

const BELT = {
  name: 'Belts/_Jtables/BeltDataTable.jsfb',
  file: path.join(fixtureRoot, 'belts', 'BeltDataTable.jsfb'),
  bytes: 22536,
  sha256: '5933F78A20D145B4EC3F56FA4FB3BAE5F2188E9D5D4C19BBA2AC791A7B5A4CC8',
  identifier: 'Belt',
  rows: 112
};
const PARTICLE = {
  name: 'Particle/gamejptclconfig.jsfb',
  file: path.join(fixtureRoot, 'particle', 'gamejptclconfig.jsfb'),
  bytes: 26304,
  sha256: '6B1940D50574B42D24D62648514267F8823B7CA450E3D67C0A1800153B5C7942',
  identifier: 'Part',
  rows: 168,
  // The same file also carries a second, smaller row vector (42 rows).
  secondaryRows: 42
};
const COSTUME = {
  name: 'Characters/CostumesTable.jsfb',
  file: path.join(fixtureRoot, 'roster', 'CostumesTable.jsfb'),
  bytes: 33992,
  sha256: 'AEBCE9A45099EBD6C38EC6C87CA5CEB0BC239867D5881E1EEA773FB4D998DBEC',
  identifier: 'Cost',
  rows: 1983
};

function service() {
  return createJsfbEditorService({ appRoot, bundledToolPath: () => '' });
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

function fixtureSha(entry) {
  return sha256(fs.readFileSync(entry.file));
}

function tempOutput(label) {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-native-' + label + '-')), 'output.jsfb');
}

// Same convention as environment-tables.test.js: next identity above the
// highest one already in the vector, in the vector's identity width.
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

test('the tracked native fixtures match their recorded bytes and row counts', () => {
  const editor = service();
  for (const entry of [BELT, PARTICLE, COSTUME]) {
    assert.strictEqual(fs.existsSync(entry.file), true, 'missing fixture ' + entry.name);
    const buffer = fs.readFileSync(entry.file);
    assert.strictEqual(buffer.length, entry.bytes, entry.name + ' size changed');
    assert.strictEqual(sha256(buffer), entry.sha256, entry.name + ' SHA-256 changed');

    const targets = editor.listDuplicateTargets(entry.file);
    assert.strictEqual(targets.identifier, entry.identifier, entry.name + ' identifier changed');
    const counts = targets.vectors.map((vector) => vector.count);
    assert.ok(counts.includes(entry.rows), entry.name + ' does not expose a ' + entry.rows + '-row vector (saw ' + counts.join(', ') + ')');
    const vector = targets.vectors.find((candidate) => candidate.count === entry.rows);
    assert.deepStrictEqual(vector.identity, { field: 0, width: 4 }, entry.name + ' identity shape changed');
    if (entry.secondaryRows) {
      assert.ok(counts.includes(entry.secondaryRows), entry.name + ' lost its ' + entry.secondaryRows + '-row vector');
    }
  }
});

for (const entry of [BELT, PARTICLE]) {
  test('native ' + entry.name + ' accepts the generic duplicate writer (' + entry.rows + ' -> ' + (entry.rows + 1) + ')', () => {
    const before = fixtureSha(entry);
    assert.strictEqual(before, entry.sha256, 'fixture must be the recorded copy before this test');
    const output = tempOutput(entry.identifier.toLowerCase());
    try {
      const editor = service();
      const targets = editor.listDuplicateTargets(entry.file);
      const vector = targets.vectors.find((candidate) => candidate.count === entry.rows);
      assert.ok(vector, 'the ' + entry.rows + '-row vector was not found');
      const last = vector.records[vector.records.length - 1];
      assert.ok(last.idField, entry.name + ' has no identity field on its last row');
      const newId = nextFreeId(vector);

      const result = editor.duplicateRecord(entry.file, output, {
        vectorOffset: vector.vectorOffset,
        recordIndex: last.index,
        idField: 0,
        newId
      });

      assert.strictEqual(result.identifier, entry.identifier);
      assert.strictEqual(result.countBefore, entry.rows);
      assert.strictEqual(result.countAfter, entry.rows + 1);
      assert.strictEqual(result.appended.identity.value, newId);
      // Independent re-read of the written file with the same generic walker.
      assert.strictEqual(result.verification.countDelta, 1);
      assert.strictEqual(result.verification.existingRowsIdentical, entry.rows);
      assert.strictEqual(result.verification.appendedRowPresent, true);
      assert.strictEqual(result.verification.appendedIdentityVerified, true);
      assert.strictEqual(result.verification.shapesPreserved, true);
      assert.ok(result.verification.referencesVerified > 0, 'no references were verified');

      assert.strictEqual(fs.existsSync(output), true, 'the duplicate output was not written');
      const written = editor.listDuplicateTargets(output);
      const countsAfter = written.vectors.map((candidate) => candidate.count);
      assert.ok(countsAfter.includes(entry.rows + 1), 'the output lost the appended row');
      if (entry.secondaryRows) {
        assert.ok(countsAfter.includes(entry.secondaryRows), 'the untouched secondary vector changed');
      }
      assert.strictEqual(fixtureSha(entry), entry.sha256, entry.name + ' fixture must be unchanged');
    } finally {
      fs.rmSync(path.dirname(output), { recursive: true, force: true });
    }
    assert.strictEqual(fs.existsSync(path.dirname(output)), false, 'temporary output was not deleted');
  });
}

test('native ' + COSTUME.name + ' appends one row with the dedicated appender (' + COSTUME.rows + ' -> ' + (COSTUME.rows + 1) + ')', () => {
  const before = fixtureSha(COSTUME);
  assert.strictEqual(before, COSTUME.sha256, 'fixture must be the recorded copy before this test');
  const source = fs.readFileSync(COSTUME.file);
  const rowsBefore = costumeAppender.readRows(source);
  assert.strictEqual(rowsBefore.length, COSTUME.rows);
  assert.strictEqual(costumeAppender.locate(source).vector.count, COSTUME.rows);

  const maxLinkId = Math.max(...rowsBefore.map((row) => row.linkId));
  const linkId = maxLinkId + 1;
  const usedPairs = new Set(rowsBefore.map((row) => row.wrestlerId + ':' + row.attireNum));
  // The appender only accepts attire slots 1..25; pick a wrestler that exists in
  // the table and a free slot for it.
  const wrestlerId = rowsBefore[rowsBefore.length - 1].wrestlerId;
  let attireNum = 1;
  while (attireNum <= 25 && usedPairs.has(wrestlerId + ':' + attireNum)) attireNum += 1;
  assert.ok(attireNum <= 25, 'no free attire slot for wrestler ' + wrestlerId);

  const output = tempOutput('cost');
  try {
    const appended = costumeAppender.appendCostumeEntry(source, { linkId, wrestlerId, attireNum });
    fs.writeFileSync(output, appended);

    const rowsAfter = costumeAppender.readRows(fs.readFileSync(output));
    assert.strictEqual(rowsAfter.length, COSTUME.rows + 1);
    let identical = 0;
    for (let index = 0; index < rowsBefore.length; index += 1) {
      assert.deepStrictEqual(rowsAfter[index], rowsBefore[index], 'existing costume row ' + index + ' changed');
      identical += 1;
    }
    assert.strictEqual(identical, COSTUME.rows);
    assert.deepStrictEqual(rowsAfter[rowsAfter.length - 1], {
      rowIndex: COSTUME.rows,
      linkId,
      wrestlerId,
      attireNum,
      unk1: 1
    });

    // The dedicated append path is verified structurally by the appender itself
    // (it re-reads and calls verifyRefs). Re-walk the written file with the
    // generic walker as an independent second opinion.
    const written = service().listDuplicateTargets(output);
    assert.strictEqual(written.identifier, COSTUME.identifier);
    assert.ok(written.vectors.some((vector) => vector.count === COSTUME.rows + 1), 'the output did not re-read with one more row');
    assert.strictEqual(appended.length, source.length + 32, 'the append should add exactly one 32-byte scalar row + vtable chunk');
    assert.strictEqual(fixtureSha(COSTUME), COSTUME.sha256, COSTUME.name + ' fixture must be unchanged');
  } finally {
    fs.rmSync(path.dirname(output), { recursive: true, force: true });
  }
  assert.strictEqual(fs.existsSync(path.dirname(output)), false, 'temporary output was not deleted');
  assert.strictEqual(sha256(fs.readFileSync(COSTUME.file)), COSTUME.sha256, 'the tracked fixture changed');
});
