'use strict';

// Evidence-gap closure for the JSFB section map (2026-11-12).
//
// The read-only audit of the section map found three `duplicate` claims with no
// test behind them and one section-wide claim ("verified same-width field
// copies") that no test exercised. This file closes exactly those gaps:
//
//   * MSC/Global/Soundtracks.jsfb          15 -> 16   (audio, duplicate)
//   * Cutscene/ListData/CutsceneFallbackData.jsfb 170 -> 171  (cutscenes, duplicate)
//   * Cutscene/ListData/StableEntranceListData.jsfb 20 -> 21  (teams, duplicate)
//   * one same-width field copy each for shows, belts and particles
//
// Rules honoured here:
//   - Inputs are the skeleton / tracked fixtures only; the game, a real save and
//     any user mods are never opened.
//   - Every output is written to a fresh os.tmpdir() directory and deleted, and
//     each test asserts that it is gone afterwards.
//   - The expected row counts are the section map's recorded claims. If a
//     fixture no longer matches, the test fails with an explicit "fixture no
//     longer holds the recorded row count" message instead of adapting.
//   - No in-game acceptance is claimed: this is structural verification only.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createJsfbEditorService } = require('./jsfb-editor-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const skeleton = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe');
const repo = path.join(__dirname, '..', '..', '..');

function service() {
  return createJsfbEditorService({ appRoot, bundledToolPath: () => '' });
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function scratch() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-evidence-gaps-'));
}

// ---------------------------------------------------------------------------
// 1-3. Generic duplicate writer on the three tables the map calls `duplicate`
//      without a recorded test.
// ---------------------------------------------------------------------------
const DUPLICATE_CASES = [
  {
    label: 'audio Soundtracks',
    file: path.join(skeleton, 'MSC', 'Global', 'Soundtracks.jsfb'),
    relative: 'MSC/Global/Soundtracks.jsfb',
    identifier: 'Soun',
    section: 'audio',
    before: 15
  },
  {
    label: 'cutscene fallback data',
    file: path.join(repo, 'animation', 'tools', 'fixtures', 'cutscene', 'CutsceneFallbackData.jsfb'),
    relative: 'Cutscene/ListData/CutsceneFallbackData.jsfb',
    identifier: 'Cuts',
    section: 'cutscenes',
    before: 170
  },
  {
    label: 'stable entrance list data',
    file: path.join(repo, 'animation', 'tools', 'fixtures', 'stable', 'StableEntranceListData.jsfb'),
    relative: 'Cutscene/ListData/StableEntranceListData.jsfb',
    identifier: 'Stab',
    section: 'teams',
    before: 20
  }
];

for (const item of DUPLICATE_CASES) {
  test(`${item.label}: duplicate writer appends one row (${item.before} -> ${item.before + 1})`, () => {
    assert.ok(fs.existsSync(item.file), `missing fixture for ${item.relative}: ${item.file}`);
    const sourceSha = sha256(item.file);
    const dir = scratch();
    const output = path.join(dir, path.basename(item.file));
    try {
      const editor = service();
      const targets = editor.listDuplicateTargets(item.file);
      assert.equal(targets.sha256, sourceSha, 'listDuplicateTargets read a different source than disk');

      // The test is only meaningful while the map still routes this table to the
      // generic duplicate writer; a future downgrade must change this test too.
      const schema = editor.schemaFor(targets.identifier, item.relative);
      assert.equal(schema.section, item.section);
      assert.equal(schema.writer, 'duplicate', item.relative + ' is no longer declared duplicate in the section map');
      assert.equal(schema.status, 'writer');

      const vector = targets.vectors.reduce((best, entry) => (!best || entry.count > best.count ? entry : best), null);
      assert.ok(vector, item.relative + ' exposes no record vector');
      assert.equal(
        vector.count,
        item.before,
        item.relative + ' fixture no longer holds the recorded row count (' + item.before + ')'
      );
      assert.deepEqual(vector.identity, { field: 0, width: 4 }, item.relative + ' identity is not a 4-byte field 0');

      const last = vector.records[vector.records.length - 1];
      assert.ok(last && last.idField, item.relative + ' last row has no identity field');

      const result = editor.duplicateRecord(item.file, output, {
        vectorOffset: vector.vectorOffset,
        recordIndex: last.index,
        idField: 0,
        newId: 999999
      });

      assert.equal(result.countBefore, item.before);
      assert.equal(result.countAfter, item.before + 1);
      assert.equal(result.vector.offset, vector.vectorOffset);
      assert.equal(result.appended.index, item.before);
      assert.equal(result.appended.identity.value, 999999);
      assert.equal(result.verification.countDelta, 1);
      assert.equal(result.verification.existingRowsIdentical, item.before);
      assert.equal(result.verification.shapesPreserved, true);
      assert.ok(result.verification.referencesVerified > 0, 'expected the writer to re-resolve references');
      assert.equal(result.verification.tablesAfter, result.verification.tablesBefore + 1);

      assert.equal(sha256(item.file), sourceSha, item.relative + ' source changed while duplicating');
      assert.equal(fs.statSync(output).size, result.bytesAfter);
      assert.notEqual(sha256(output), sourceSha, 'output should differ from the source');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    assert.equal(fs.existsSync(output), false, 'temp output was not deleted');
  });
}

// ---------------------------------------------------------------------------
// 4. Same-width field copy for one table in each of shows / belts / particles.
//    The map claims this for all three sections; the audit found no such test.
// ---------------------------------------------------------------------------
const FIELD_CASES = [
  {
    label: 'shows (CreateShow/NameplateData)',
    file: path.join(skeleton, 'CreateShow', 'NameplateData.jsfb')
  },
  {
    label: 'belts (BeltsData_AssetMap)',
    file: path.join(skeleton, 'Belts', 'BeltsData', 'BeltsData_AssetMap.jsfb')
  },
  {
    label: 'particles (gamejptclconfig)',
    file: path.join(skeleton, 'Particle', 'gamejptclconfig.jsfb')
  }
];

for (const item of FIELD_CASES) {
  test(`${item.label}: same-width field copy changes only the addressed field`, () => {
    assert.ok(fs.existsSync(item.file), 'missing fixture: ' + item.file);
    const sourceSha = sha256(item.file);
    const sourceBytes = fs.readFileSync(item.file);
    const dir = scratch();
    const copy = path.join(dir, path.basename(item.file));
    const output = path.join(dir, 'edited-' + path.basename(item.file));
    try {
      // Work on a temp copy so even an accidental in-place write cannot reach
      // the fixture, and assert both hashes at the end.
      fs.copyFileSync(item.file, copy);
      const copySha = sha256(copy);
      assert.equal(copySha, sourceSha);

      const editor = service();
      const listing = editor.listFields(copy);
      const field = listing.fields.find(
        (entry) => entry.width === 4 && !entry.structural && typeof entry.value === 'number' && Number.isInteger(entry.value)
      );
      assert.ok(field, 'no addressable 4-byte field in ' + item.label);
      const next = (field.value + 1) >>> 0;
      assert.notEqual(next, field.value, 'field ' + field.field + ' cannot be incremented');

      const result = editor.writeFields(copy, output, [{ table: field.table, field: field.field, value: next }]);

      assert.equal(result.bytes, sourceBytes.length);
      assert.equal(fs.statSync(output).size, sourceBytes.length, 'a same-width copy must not change the file size');
      assert.deepEqual(result.touched, [
        { table: field.table, field: field.field, kind: 'u32', bytes: 4, to: next }
      ]);

      // Independent byte-level proof: rebuild the expected file from the input.
      // Anything outside [at, at + width) that differs fails here.
      const after = fs.readFileSync(output);
      const expected = Buffer.from(sourceBytes);
      expected.writeUInt32LE(next, field.at);
      assert.ok(after.equals(expected), 'a byte outside the addressed field changed');

      // Read the value back through the editor rather than trusting arithmetic.
      const reread = editor
        .listFields(output)
        .fields.find((entry) => entry.table === field.table && entry.field === field.field);
      assert.ok(reread, 'the addressed field is not readable in the output');
      assert.equal(reread.at, field.at, 'the field offset moved');
      assert.equal(reread.value, next);

      assert.equal(sha256(copy), copySha, 'the temp input copy changed');
      assert.equal(sha256(item.file), sourceSha, 'the fixture changed');
      assert.notEqual(sha256(output), sourceSha, 'output should differ from the source');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    assert.equal(fs.existsSync(copy), false, 'temp input copy was not deleted');
    assert.equal(fs.existsSync(output), false, 'temp output was not deleted');
  });
}
