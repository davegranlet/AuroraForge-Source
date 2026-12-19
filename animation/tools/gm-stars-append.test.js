'use strict';
// Tests for the GMMode/stars.jsfb append writer.
//
// The fixture is the real 2K26 audit copy. Every write goes to a fresh temp
// folder that is deleted afterwards; the fixture hash is asserted before and
// after so a test bug can never edit the corpus.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { analyze, appendRow, profileTable, measureBlock } = require('./gm-stars-append');
const { appendClone } = require('./jsfb-clone-append');
const { readVector, tableAt, fieldByIndex } = require('./jsfb-append-lib');
const { describeTarget } = require('./jsfb-clone-append');

const repoRoot = path.join(__dirname, '..', '..');
const auditLeft = path.join(
  repoRoot, 'animation', 'workflows', 'victory-6100-2k19', 'outputs',
  'active-load-order-audit-20261023', 'left',
);
const fixtureDir = path.join(__dirname, 'fixtures', 'native', 'modes');
const STARS = path.join(fixtureDir, 'stars.jsfb');
const MATCH_TYPE = path.join(fixtureDir, 'MatchTypeData.jsfb');
const PARAMS = path.join(fixtureDir, 'Params.jsfb');
const STARS_SKELETON = path.join(fixtureDir, 'stars-skeleton.jsfb');

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'gm-stars-append-'));
}

test('analyze: the record vector, shapes and the single ambiguous field', () => {
  const buf = fs.readFileSync(STARS);
  const result = analyze(buf);
  assert.equal(result.ident, 'StAl');
  assert.equal(result.bytes, 71636);
  assert.equal(result.vector.offset, 24);
  assert.equal(result.vector.count, 583);
  assert.equal(result.vector.insertAt, 2360);
  assert.deepEqual(result.shapes, { '50/60': 243, '50/56': 170, '50/52': 137, '50/48': 33 });
  assert.deepEqual(result.idField, { field: 0, widthBytes: 2, rel: 10 });
  assert.equal(result.ids.count, 583);
  assert.equal(result.ids.min, 100);
  assert.equal(result.ids.max, 1524);

  assert.equal(result.ambiguous.length, 1, 'exactly one ambiguous field in the file');
  const [entry] = result.ambiguous;
  assert.equal(entry.pos, 11436);
  assert.equal(entry.target, 11504);
  assert.deepEqual(entry.candidates, ['vector', 'string']);
  assert.equal(entry.ownerRowIndex, 502);
  assert.equal(entry.ownerRowId, 1260);
  assert.equal(entry.field, 3);
  assert.equal(entry.straddlesInsertionPoint, false, 'the ambiguity is after the insertion point');
  assert.equal(entry.resolution, 'string');
  assert.equal(entry.stringReading, 'LJ');
  // the "vector" reading exists only because the two payload bytes 0x4a4c read
  // as the uoffset 19020 and land exactly on the next string's length prefix.
  assert.equal(entry.vectorReading.count, 2);
  assert.equal(entry.vectorReading.slots[0].target, 30528);
  assert.equal(entry.vectorReading.slots[1].rel, 0);
  // and the field is a string in every other row of its shape.
  assert.deepEqual(entry.fieldCensus, {
    rows: 137,
    kinds: { string: 136, 'ambiguous(vector|string)': 1 },
  });
});

test('the generic duplicator still refuses this file (guard not disabled)', () => {
  const buf = fs.readFileSync(STARS);
  assert.throws(
    () => appendClone(buf, { vectorOffset: 24, templateIndex: 0, newId: 2000 }),
    /ambiguous reference at 11436 \(candidates: vector, string\)/,
  );
});

test('appendRow clones one row into a temp copy and verifies every invariant', () => {
  const dir = tempDir();
  const inputHash = sha256(fs.readFileSync(STARS));
  try {
    const input = path.join(dir, 'stars.jsfb');
    fs.copyFileSync(STARS, input);
    const source = fs.readFileSync(input);
    const { buffer, report } = appendRow(source, { newId: 2000 });
    const output = path.join(dir, 'stars-out.jsfb');
    fs.writeFileSync(output, buffer);

    assert.equal(report.schema, 'aurora-forge-gm-stars-append/v1');
    assert.equal(report.identity.widthBytes, 2);
    assert.equal(report.identity.newId, 2000);
    assert.equal(report.bytesAfter, report.bytesBefore + report.chunk.delta);
    assert.equal(report.chunk.offset, 2364);
    assert.equal(report.chunk.delta, 172);
    assert.equal(report.chunk.vtableAt, 2480);

    // (a) count +1
    assert.equal(report.checks.countBefore, 583);
    assert.equal(report.checks.countAfter, 584);
    assert.equal(readVector(buffer, 24).count, 584);
    assert.equal(report.checks.slotsRebased, 583);
    // (b) every pre-existing row identical
    assert.equal(report.checks.preExistingRowsIdentical, 583);
    assert.equal(report.checks.preExistingFieldsCompared, 9038);
    // (c) references resolve, table count +1
    assert.equal(report.checks.referencesResolved, 2459);
    assert.equal(report.checks.tablesBefore, 584);
    assert.equal(report.checks.tablesAfter, 585);
    // (d) strings unchanged, one copy added by the clone
    assert.equal(report.checks.stringsBefore, 1268);
    assert.equal(report.checks.stringsShifted, 1268);
    assert.equal(report.checks.stringsInCloneBlock, 1);
    assert.deepEqual(report.checks.cloneStringValues, ['The Rock']);
    // (e) byte accounting
    assert.equal(report.checks.byteExactReconstruction, true);
    assert.equal(report.checks.tailByteIdentical, 71636 - 2360);
    // clone content
    assert.equal(report.checks.cloneShape, '50/60');
    assert.equal(report.checks.cloneIdentity, 2000);
    assert.equal(report.checks.cloneFieldsIdenticalToTemplate, true);
    assert.equal(report.checks.cloneBlockBytes, 116);
    assert.equal(report.checks.cloneReferencedObjectsInsideBlock, 7);
    // ambiguity resolved as a string, before and after
    assert.deepEqual(report.checks.ambiguousFieldsReRead, [{
      posBefore: 11436,
      posAfter: 11608,
      targetBefore: 11504,
      targetAfter: 11676,
      resolution: 'string',
      reReadKind: 'ambiguous',
      reReadString: 'LJ',
    }]);

    // independent re-read of the written file
    const written = fs.readFileSync(output);
    assert.equal(sha256(written), report.sha256After);
    const rows = readVector(written, 24);
    assert.equal(rows.count, 584);
    const ids = rows.tables.map((offset) => {
      const table = tableAt(written, offset);
      const f0 = fieldByIndex(table, 0);
      return f0.size === 2 ? written.readUInt16LE(f0.at) : written.readUInt8(f0.at);
    });
    assert.equal(new Set(ids).size, 584);
    assert.ok(ids.includes(2000));
    // the clone re-reads its shared string through the copied block
    const clone = tableAt(written, 2364);
    const cloneName = describeTarget(written, clone, fieldByIndex(clone, 3));
    assert.equal(cloneName.kind, 'string');
    assert.equal(written.subarray(cloneName.target + 4, cloneName.target + 12).toString('latin1'), 'The Rock');
    // the ambiguous row still reads "LJ"
    const owner = rows.tables[502];
    const ownerTable = tableAt(written, owner);
    const ownerField = describeTarget(written, ownerTable, fieldByIndex(ownerTable, 3));
    const ownerLength = written.readUInt32LE(ownerField.target);
    assert.equal(written.subarray(ownerField.target + 4, ownerField.target + 4 + ownerLength).toString('latin1'), 'LJ');

    // the app's own reader agrees
    const appRoot = path.join(repoRoot, 'umbrella-app', 'app');
    const { createJsfbEditorService } = require('../../umbrella-app/electron/services/jsfb-editor-service');
    const service = createJsfbEditorService({
      appRoot,
      bundledToolPath: (...parts) => path.join(appRoot, 'tools', ...parts),
    });
    const targets = service.listDuplicateTargets(output);
    assert.equal(targets.identifier, 'StAl');
    const rootVector = targets.vectors.find((vector) => vector.vectorOffset === 24);
    assert.equal(rootVector.count, 584);
    assert.deepEqual(rootVector.identity, { field: 0, width: 2 });

    // the fixture itself is untouched
    assert.equal(sha256(fs.readFileSync(STARS)), inputHash);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(fs.existsSync(dir), false, 'temp folder deleted');
});

test('every template row of the file produces a valid clone', () => {
  const buf = fs.readFileSync(STARS);
  const analysis = analyze(buf);
  // Row tables whose vtable lives inside their own reachable block are the
  // fragile case, so they are always covered; the rest are sampled.
  const embedded = [];
  for (let i = 0; i < analysis.rows.length; i++) {
    const row = analysis.rows[i];
    const sameShape = analysis.rows.filter((other) => other.table.vsize === row.table.vsize && other.table.osize === row.table.osize);
    if (measureBlock(buf, row.offset, sameShape).vtableInside) embedded.push(i);
  }
  assert.equal(embedded.length, 5, 'five rows carry their vtable inside the copied block');
  const indices = new Set(embedded);
  for (let i = 0; i < analysis.rows.length; i += 3) indices.add(i);

  // all four shapes must be reachable as templates, including the row with a
  // nested child vector.
  const seen = new Set();
  for (const i of indices) {
    const { report } = appendRow(buf, { templateIndex: i, newId: 3000 + i });
    seen.add(report.checks.cloneShape);
    assert.equal(report.checks.countAfter, 584);
    assert.equal(report.checks.preExistingRowsIdentical, 583);
    if (embedded.includes(i)) assert.equal(report.templateRow.vtableInsideBlock, true);
  }
  assert.deepEqual([...seen].sort(), ['50/48', '50/52', '50/56', '50/60']);

  // the 2K26 skeleton (601 rows) uses the same layout and must also clone
  const skeleton = STARS_SKELETON;
  const skeletonResult = appendRow(fs.readFileSync(skeleton), { newId: 2000 });
  assert.equal(skeletonResult.report.checks.countBefore, 601);
  assert.equal(skeletonResult.report.checks.countAfter, 602);
  assert.equal(skeletonResult.report.checks.tablesAfter, skeletonResult.report.checks.tablesBefore + 1);
});

test('refusals: duplicate id, out-of-range id, bad template, wrong identifier', () => {
  const buf = fs.readFileSync(STARS);
  assert.throws(() => appendRow(buf, { newId: 100 }), /id 100 already exists/);
  assert.throws(() => appendRow(buf, { newId: 70000 }), /integer in 0\.\.65535/);
  assert.throws(() => appendRow(buf, { templateIndex: 583 }), /template row index out of range/);
  assert.throws(() => appendRow(buf, { templateIndex: -1 }), /template row index out of range/);

  const copy = Buffer.from(buf);
  copy.write('StA2', 4, 'ascii');
  assert.throws(() => analyze(copy), /expected identifier StAl, saw StA2/);
});

test('CLI refuses to write over its input and leaves it byte-identical', () => {
  const dir = tempDir();
  const inputHash = sha256(fs.readFileSync(STARS));
  try {
    const input = path.join(dir, 'stars.jsfb');
    fs.copyFileSync(STARS, input);
    const result = spawnSync(process.execPath, [path.join(__dirname, 'gm-stars-append.js'), input, input, '--id', '2000'], {
      encoding: 'utf8',
    });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /refusing to overwrite the input file in place/);
    assert.equal(sha256(fs.readFileSync(input)), inputHash);

    const output = path.join(dir, 'stars-out.jsfb');
    const ok = spawnSync(process.execPath, [path.join(__dirname, 'gm-stars-append.js'), input, output, '--id', '2000'], {
      encoding: 'utf8',
    });
    assert.equal(ok.status, 0, ok.stderr);
    const report = JSON.parse(ok.stdout);
    assert.equal(report.checks.countAfter, 584);
    assert.equal(report.checks.cloneIdentity, 2000);
    assert.equal(sha256(fs.readFileSync(output)), report.sha256After);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('identity profile: MatchTypeData shares the path, Params has no 12-row root vector', () => {
  const matchType = profileTable(fs.readFileSync(MATCH_TYPE));
  assert.equal(matchType.ident, 'Matc');
  assert.equal(matchType.rootVectors.length, 1);
  const mt = matchType.rootVectors[0];
  assert.equal(mt.rootField, 0);
  assert.equal(mt.offset, 24);
  assert.equal(mt.count, 36);
  assert.equal(mt.insertAt, 172);
  assert.deepEqual(mt.identityWidths, { 1: 35 }, 'identity is 1 byte; one of the 36 rows omits field 0');
  assert.equal(mt.ids.max, 36);
  assert.ok(!mt.ids.sample.includes(255));

  const params = profileTable(fs.readFileSync(PARAMS));
  assert.equal(params.ident, 'StAl');
  assert.deepEqual(
    params.rootVectors.map((vector) => vector.count),
    [3, 4, 6, 6, 3, 5, 9, 1, 5],
    'no root-level vector has 12 rows',
  );
  // The only 12-row vectors in Params are nested float tables, not record
  // vectors, and they are 4-byte float values rather than identities.
  const paramsBuffer = fs.readFileSync(PARAMS);
  assert.equal(readVector(paramsBuffer, 4612).count, 12);
  assert.equal(readVector(paramsBuffer, 4228).count, 12);
  const nestedIds = [4612, 4228].map((offset) => readVector(paramsBuffer, offset).tables
    .map((table) => paramsBuffer.readFloatLE(fieldByIndex(tableAt(paramsBuffer, table), 0).at)));
  for (const values of nestedIds) {
    assert.ok(values.every((value) => Number.isFinite(value) && Math.abs(value) > 1));
  }
});
