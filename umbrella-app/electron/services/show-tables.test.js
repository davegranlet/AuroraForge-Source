'use strict';

// Proves the CreateShow / crowd-sign ("shows") section writers end to end,
// rather than trusting the section map's writer labels:
//
//   * every table the map declares `duplicate` really does append exactly one
//     row at an unused identity, keeps every existing row byte-identical,
//     preserves the reachable table shapes, and leaves the source untouched;
//   * the one table the map declares `no-vector` really has no record vector,
//     so it is read/field-only and its "failure" to accept a row append is the
//     expected shape, not a broken writer.
//
// MusicMenuAssetData and TemplateMenuAssetData are not in the 14000-base
// skeleton, so they resolve to the tracked fixture copies under
// animation/tools/fixtures/shows (falling back to the workflow left extract
// only if a fixture is missing). All output goes to os.tmpdir() and is
// removed again.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createJsfbEditorService } = require('./jsfb-editor-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const skeleton = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe');
const fixturesShows = path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'fixtures', 'shows');
const workflowLeft = path.join(
  __dirname,
  '..',
  '..',
  '..',
  'animation',
  'workflows',
  'victory-6100-2k19',
  'outputs',
  'active-load-order-audit-20261023',
  'left'
);
const toolsDir = path.join(__dirname, '..', '..', '..', 'animation', 'tools');
const lib = require(path.join(toolsDir, 'jsfb-append-lib.js'));

// Expected counts are the section map's shipped claim. A mismatch is reported
// as a stale expectation, never silently accepted.
const DUPLICATE_CASES = [
  { relative: 'CreateShow/CopyrightData.jsfb', before: 166 },
  { relative: 'CreateShow/EtcDesignData.jsfb', before: 147 },
  { relative: 'CreateShow/EtcDesignMenuAssetData.jsfb', before: 143 },
  { relative: 'CreateShow/MatchupMenuAssetData.jsfb', before: 152 },
  { relative: 'CreateShow/MatchUpScreenAsset.jsfb', before: 149 },
  { relative: 'CreateShow/MusicMenuAssetData.jsfb', before: 32 },
  { relative: 'CreateShow/NameplateAnimeData.jsfb', before: 260 },
  { relative: 'CreateShow/NameplateData.jsfb', before: 147 },
  { relative: 'CreateShow/ReplayData.jsfb', before: 135 },
  { relative: 'CreateShow/ReplayMenuAssetData.jsfb', before: 138 },
  { relative: 'CreateShow/TransitionMenuAssetData.jsfb', before: 182 },
  { relative: 'Logo/CrowdSigns.jsfb', before: 1801 }
];

const NO_VECTOR_CASE = { relative: 'CreateShow/TemplateMenuAssetData.jsfb', bytes: 688 };

function resolveTable(relative) {
  const candidates = [
    path.join(skeleton, relative),
    path.join(fixturesShows, path.basename(relative)),
    path.join(workflowLeft, relative)
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error(
      'missing shows table fixture for ' + relative + '. Looked for:\n  ' + candidates.join('\n  ')
    );
  }
  return found;
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function service() {
  return createJsfbEditorService({ appRoot, bundledToolPath: () => '' });
}

// The duplicate listing truncates at 1000 rows, so the next free identity has
// to be derived from the whole vector. CrowdSigns has 1801 rows and its highest
// identity sits past row 1000, which is exactly the case this guards.
function nextFreeIdentity(file, vectorOffset) {
  const buffer = fs.readFileSync(file);
  const vector = lib.readVector(buffer, vectorOffset);
  assert.ok(vector && vector.count > 0, 'expected a readable record vector at ' + vectorOffset);
  let max = -1;
  for (const tableOffset of vector.tables) {
    if (tableOffset === null) continue;
    const row = lib.tableAt(buffer, tableOffset);
    const field = row ? lib.fieldByIndex(row, 0) : null;
    if (!field) continue;
    const value =
      field.size === 1
        ? buffer.readUInt8(field.at)
        : field.size === 2
          ? buffer.readUInt16LE(field.at)
          : buffer.readUInt32LE(field.at);
    if (value > max) max = value;
  }
  assert.ok(max >= 0, 'the vector exposes no identity field to extend');
  return max + 1;
}

for (const item of DUPLICATE_CASES) {
  test('shows writer duplicates ' + item.relative + ' (' + item.before + ' -> ' + (item.before + 1) + ')', () => {
    const file = resolveTable(item.relative);
    const sourceSha = sha256(file);
    const editor = service();
    const targets = editor.listDuplicateTargets(file);

    assert.strictEqual(targets.sha256, sourceSha, 'listDuplicateTargets read a different source than disk');
    assert.ok(targets.vectors.length > 0, item.relative + ' exposes no record vector to duplicate into');

    const schema = editor.schemaFor(targets.identifier, item.relative);
    assert.strictEqual(schema.section, 'shows');
    assert.strictEqual(schema.writer, 'duplicate', item.relative + ' is no longer declared duplicate in the section map');
    assert.strictEqual(schema.status, 'writer');

    const vector = targets.vectors.reduce((best, entry) => (!best || entry.count > best.count ? entry : best), null);
    assert.strictEqual(
      vector.count,
      item.before,
      item.relative + ' largest vector holds ' + vector.count + ' rows, not the expected ' + item.before
    );
    assert.deepStrictEqual(vector.identity, { field: 0, width: 4 }, item.relative + ' identity is not a 4-byte field 0');

    const newId = nextFreeIdentity(file, vector.vectorOffset);
    assert.ok(newId <= 0xffffffff, item.relative + ' next free identity ' + newId + ' does not fit the 4-byte field');

    const output = path.join(os.tmpdir(), 'aurora-shows-' + process.pid + '-' + path.basename(item.relative));
    if (fs.existsSync(output)) fs.unlinkSync(output);
    try {
      const result = editor.duplicateRecord(file, output, {
        vectorOffset: vector.vectorOffset,
        recordIndex: item.before - 1, // the last row, addressable even when the listing truncates
        idField: 0,
        newId
      });

      assert.strictEqual(result.countBefore, item.before);
      assert.strictEqual(result.countAfter, item.before + 1);
      assert.strictEqual(result.verification.countDelta, 1);
      assert.strictEqual(result.verification.existingRowsIdentical, item.before);
      assert.strictEqual(result.verification.shapesPreserved, true);
      assert.ok(result.verification.referencesVerified > 0, 'expected re-based references to be verified');
      assert.strictEqual(result.verification.tablesAfter, result.verification.tablesBefore + 1);

      assert.strictEqual(result.appended.index, item.before);
      assert.strictEqual(result.appended.identity.value, newId);
      assert.strictEqual(result.appended.objectBytes, result.template.objectBytes);
      assert.strictEqual(result.appended.vtableBytes, result.template.vtableBytes);

      assert.strictEqual(result.sha256Before, sourceSha);
      assert.notStrictEqual(result.sha256After, sourceSha);
      assert.strictEqual(result.bytesAfter, result.bytesBefore + result.bytesDelta);

      assert.ok(fs.existsSync(output), 'expected the duplicated table to be written');
      assert.notStrictEqual(sha256(output), sourceSha);
      assert.strictEqual(sha256(file), sourceSha, item.relative + ' source changed while duplicating');
    } finally {
      if (fs.existsSync(output)) fs.unlinkSync(output);
    }
    assert.strictEqual(fs.existsSync(output), false, 'temp output was not cleaned up');
  });
}

test('shows no-vector table ' + NO_VECTOR_CASE.relative + ' is read/field-only', () => {
  const file = resolveTable(NO_VECTOR_CASE.relative);
  const sourceSha = sha256(file);
  assert.strictEqual(fs.statSync(file).size, NO_VECTOR_CASE.bytes);

  const editor = service();
  const targets = editor.listDuplicateTargets(file);
  assert.strictEqual(targets.vectorCount, 0, 'this table unexpectedly gained a record vector; if that is intended, move it out of the no-vector list');
  assert.deepStrictEqual(targets.vectors, []);
  assert.strictEqual(targets.bytes, NO_VECTOR_CASE.bytes);

  const schema = editor.schemaFor(targets.identifier, NO_VECTOR_CASE.relative);
  assert.strictEqual(schema.section, 'shows');
  assert.strictEqual(schema.writer, 'no-vector');
  assert.strictEqual(schema.status, 'inspect');

  // The table is still fully addressable for same-width field edits...
  const fields = editor.listFields(file);
  assert.ok(fields.count >= 1, 'expected at least one addressable field');
  for (const field of fields.fields) {
    assert.strictEqual(typeof field.table, 'number');
    assert.strictEqual(typeof field.field, 'number');
    assert.strictEqual(typeof field.at, 'number');
    assert.ok([1, 2, 4].includes(field.width), 'unexpected field width ' + field.width);
  }

  // ...but there is no row vector to append to, and the refusal writes nothing.
  const output = path.join(os.tmpdir(), 'aurora-shows-novector-' + process.pid + '.jsfb');
  if (fs.existsSync(output)) fs.unlinkSync(output);
  assert.throws(
    () => editor.duplicateRecord(file, output, { idField: 0, newId: 1 }),
    /no table-record vector/
  );
  assert.strictEqual(fs.existsSync(output), false, 'a refused duplicate must not create an output');
  assert.strictEqual(sha256(file), sourceSha);
});
