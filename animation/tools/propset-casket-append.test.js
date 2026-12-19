'use strict';

// Tests for the CASKET props-set append writer.
//
// The writer exists because the generic duplicator refuses these bytes with
// "ambiguous reference at 20 (candidates: vector, string)". This file pins both
// halves of that claim down:
//   * the refusal is real and reproducible with the shared clone code;
//   * the row-vector reading that replaces it is defended by the whole tracked
//     Prop corpus (no Prop file carries a string, root field 0 is a row vector
//     everywhere), and every write is re-walked in full afterwards.
//
// Every test works on a TEMP copy; the tracked fixtures are hashed before and
// after and must not change.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const fb = require('./jsfb-append-lib');
const cloneAppend = require('./jsfb-clone-append');
const casket = require('./propset-casket-append');

const bakeRoot = path.join(__dirname, '..', '..', 'umbrella-app', 'app', 'skeletons', '14000-base', 'BakeMe');
const skeletonDir = path.join(bakeRoot, 'Environment', 'PropsSet');
const auditDir = path.join(
  __dirname, '..', 'workflows', 'victory-6100-2k19', 'outputs',
  'active-load-order-audit-20261023', 'left', 'Environment', 'PropsSet'
);
const fixtureDir = path.join(__dirname, 'fixtures', 'native', 'environment', 'PropsSet');

const GAMEPLAY_CASKET = fs.existsSync(path.join(fixtureDir, 'PropsSet_Gameplay_Casket.jsfb'))
  ? path.join(fixtureDir, 'PropsSet_Gameplay_Casket.jsfb')
  : path.join(auditDir, 'PropsSet_Gameplay_Casket.jsfb');
const PLAIN_CASKET = path.join(skeletonDir, 'PropsSet_Casket.jsfb');
const AMBULANCE = path.join(skeletonDir, 'PropsSet_Ambulance.jsfb');
const EMPTY_SET = path.join(skeletonDir, 'PropsSet_SteelCage.jsfb');

// sha256 of the tracked CASKET fixture recorded by props-match-reference-v116.js
const GAMEPLAY_CASKET_SHA = 'BA2AA08B1CC10F6CEE04647C26946B007934853780441D1795C5A695A95E5360';

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-casket-'));
}

function propsSetFixtures() {
  const files = [];
  const seen = new Set();
  for (const dir of [skeletonDir, fixtureDir]) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (!/^PropsSet_.*\.jsfb$/i.test(name) || seen.has(name)) continue;
      seen.add(name);
      files.push(path.join(dir, name));
    }
  }
  return files;
}

test('the declared Prop schema holds across the tracked props-set corpus', () => {
  const files = propsSetFixtures();
  assert.ok(files.length >= 15, 'expected at least 15 tracked PropsSet fixtures, found ' + files.length);
  let rowsTotal = 0;
  let emptySets = 0;
  let stringsTotal = 0;
  for (const file of files) {
    const buffer = fs.readFileSync(file);
    const inspected = casket.inspectPropSet(buffer);
    assert.strictEqual(inspected.header.ident, 'Prop', file + ' does not use the Prop identifier');
    assert.strictEqual(inspected.rootTable.vsize, 8, file + ' root vtable width changed');
    assert.strictEqual(inspected.rootTable.osize, 12, file + ' root object width changed');
    assert.strictEqual(inspected.rowField.field, 0, file + ' row vector is not root field 0');
    // Root field 1 is the u32 scalar tail field; it must never be a pointer, or
    // keeping it byte-identical across a tail shift would be unsafe.
    const tailField = fb.fieldByIndex(inspected.rootTable, 1);
    assert.ok(tailField && tailField.size === 4, file + ' root field 1 is missing or not 4 bytes');
    assert.strictEqual(
      cloneAppend.describeTarget(buffer, inspected.rootTable, tailField).kind,
      'scalar',
      file + ' root field 1 is not a scalar'
    );
    // Root field 0 is a row vector in every file: its elements are tables.
    for (const element of inspected.vector.elements) {
      assert.ok(fb.tableAt(buffer, element), file + ' row element ' + element + ' is not a table');
    }
    rowsTotal += inspected.vector.count;
    if (inspected.vector.count === 0) emptySets += 1;
    stringsTotal += inspected.graph.strings.length;
  }
  assert.ok(rowsTotal > 0, 'the corpus has no populated props set');
  assert.ok(emptySets > 0, 'the corpus has no empty props set to compare against');
  // The decisive corpus fact: no Prop table anywhere carries a string, so the
  // "string" candidate for root field 0 has no support in the schema.
  assert.strictEqual(stringsTotal, 0, 'a tracked Prop file now contains a string');
});

test('the generic duplicator still refuses the casket bytes as ambiguous', () => {
  const buffer = fs.readFileSync(GAMEPLAY_CASKET);
  const root = fb.tableAt(buffer, buffer.readUInt32LE(0));
  const rowField = fb.fieldByIndex(root, 0);
  const description = cloneAppend.describeTarget(buffer, root, rowField);
  assert.strictEqual(description.kind, 'ambiguous');
  assert.deepStrictEqual(description.candidates, ['vector', 'string']);
  assert.strictEqual(rowField.at, 20, 'the ambiguity moved; re-check this writer before trusting it');
  // The string reading is exactly one space: count 1 and slot byte 0 = 0x20.
  assert.deepStrictEqual(casket.stringCandidate(buffer, description.target), { length: 1, text: ' ' });
  // Reproduce the reported failure through the shared implementation.
  assert.throws(
    () => cloneAppend.appendClone(buffer, { vectorOffset: 28, templateIndex: 0, patches: { 0: 9300 } }),
    /ambiguous reference at 20 \(candidates: vector, string\)/,
    'the generic duplicator no longer refuses this file; the dedicated writer needs re-review'
  );
  // The same shape in the sibling props set is not ambiguous, which is the
  // cross-check that root field 0 is a vector and the string reading is a
  // byte collision, not the schema.
  const ambulance = fs.readFileSync(AMBULANCE);
  const ambulanceRoot = fb.tableAt(ambulance, ambulance.readUInt32LE(0));
  assert.strictEqual(cloneAppend.describeTarget(ambulance, ambulanceRoot, fb.fieldByIndex(ambulanceRoot, 0)).kind, 'vector');
  assert.strictEqual(casket.stringCandidate(ambulance, 28), null, 'the ambulance slot should not read as a string');
});

for (const [label, fixture] of [['PropsSet_Gameplay_Casket', GAMEPLAY_CASKET], ['PropsSet_Casket', PLAIN_CASKET]]) {
  test(label + ' appends one row on a temp copy and re-walks the whole graph', () => {
    const original = fs.readFileSync(fixture);
    const originalSha = sha256(original);
    if (fixture === GAMEPLAY_CASKET) assert.strictEqual(originalSha, GAMEPLAY_CASKET_SHA);

    const dir = tempDir();
    const tempSource = path.join(dir, 'source.jsfb');
    const tempOutput = path.join(dir, 'output.jsfb');
    try {
      fs.writeFileSync(tempSource, original);
      assert.strictEqual(sha256(fs.readFileSync(tempSource)), originalSha, 'temp copy must start byte-identical');

      const result = casket.appendPropRow(tempSource, { newId: 'auto' });
      const report = result.report;
      const verification = report.verification;

      assert.strictEqual(report.identifier, 'Prop');
      assert.strictEqual(report.countBefore, 1);
      assert.strictEqual(report.countAfter, 2);
      assert.strictEqual(report.bytesBefore, 156);
      assert.strictEqual(report.bytesDelta, 64);
      assert.strictEqual(report.bytesAfter, 220);
      assert.strictEqual(report.appended.identity, 9300, 'default identity is max+1');
      assert.strictEqual(report.appended.identityWidth, 4);

      // Count +1, existing row identical, references resolve, strings intact.
      assert.strictEqual(report.countAfter - report.countBefore, 1);
      assert.strictEqual(verification.existingRowsIdentical, 1);
      assert.strictEqual(verification.appendedRowPresent, true);
      assert.strictEqual(verification.appendedIdentityVerified, true);
      assert.strictEqual(verification.tailPreservedVerbatim, true);
      assert.strictEqual(verification.shiftsWithoutRepairWrites, true);
      assert.ok(verification.referencesResolved >= 10, 'too few references verified');
      assert.strictEqual(verification.vectorsVerified, 1);
      assert.strictEqual(verification.stringsBefore, 0);
      assert.strictEqual(verification.stringsAfter, 0);
      assert.strictEqual(verification.stringsIntact, true);
      assert.strictEqual(verification.tablesBefore, 5);
      assert.strictEqual(verification.tablesAfter, 6);
      assert.deepStrictEqual(verification.changedBytesBeforeInsert, [28, 32]);
      assert.deepStrictEqual(verification.reindexedSlot, [{ position: 32, before: 32, after: 96 }]);

      // Only expected bytes changed, and the shifted tail is a verbatim copy.
      const out = result.buffer;
      assert.strictEqual(out.length, original.length + 64);
      assert.ok(out.subarray(0, 28).equals(original.subarray(0, 28)), 'head changed before the count');
      assert.strictEqual(out.readUInt32LE(28), 2);
      assert.ok(out.subarray(36 + 64).equals(original.subarray(36)), 'shifted tail is not byte-identical');

      // Independent re-read: two rows, both resolvable, same graph as before.
      const before = casket.inspectPropSet(original);
      const templateBefore = before.rows[0];
      const reopened = casket.inspectPropSet(out);
      assert.strictEqual(reopened.vector.count, 2);
      assert.deepStrictEqual(reopened.rows.map((row) => row.identity.value), [9299, 9300]);
      assert.deepStrictEqual(reopened.vector.elements, [templateBefore.offset + 64, report.chunk.rowAt]);
      const newRow = reopened.rows[1];

      // The appended body is the template body plus exactly two kinds of edit:
      // the identity patch and the three re-based child pointers.
      const expectedBody = Buffer.from(original.subarray(templateBefore.offset, templateBefore.offset + templateBefore.resolved.osize));
      expectedBody.writeInt32LE(newRow.offset - newRow.resolved.vtable, 0); // the row's own vtable soff
      for (const pointer of report.template.pointers) {
        const mirror = fb.fieldByIndex(newRow.resolved, pointer.field);
        expectedBody.writeUInt32LE(pointer.targetAfter - mirror.at, mirror.at - newRow.offset);
      }
      expectedBody.writeUInt32LE(9300, newRow.idField.at - newRow.offset);
      assert.ok(
        out.subarray(newRow.offset, newRow.offset + newRow.resolved.osize).equals(expectedBody),
        'the appended row body is not the template plus the expected patches'
      );
      assert.strictEqual(newRow.identity.value, 9300);
      assert.strictEqual(out.readUInt32LE(newRow.idField.at), 9300);
      // Its vtable is a byte-identical copy of the template vtable.
      assert.ok(
        out.subarray(newRow.resolved.vtable, newRow.resolved.vtable + newRow.resolved.vsize)
          .equals(original.subarray(templateBefore.resolved.vtable, templateBefore.resolved.vtable + templateBefore.resolved.vsize)),
        'the appended vtable is not a copy of the template vtable'
      );
      // The unmodified ambiguity guard accepts the result: with two slots the
      // string reading disappears on its own.
      assert.deepStrictEqual(cloneAppend.collectRefs(out).ambiguous, []);

      // Write the file the way the CLI does and delete it again.
      casket.writeOutputFile(tempOutput, out);
      assert.strictEqual(sha256(fs.readFileSync(tempOutput)), sha256(out));
      assert.throws(
        () => casket.writeOutputFile(tempOutput, out),
        /already exists/,
        'the writer must not overwrite an existing output'
      );

      // The source is untouched, both the temp copy and the tracked fixture.
      assert.strictEqual(sha256(fs.readFileSync(tempSource)), originalSha, 'the temp source changed');
      assert.strictEqual(sha256(fs.readFileSync(fixture)), originalSha, 'the tracked fixture changed');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    assert.strictEqual(fs.existsSync(dir), false, 'temporary directory was not deleted');
  });
}

test('the writer is deterministic', () => {
  const buffer = fs.readFileSync(GAMEPLAY_CASKET);
  const first = casket.appendPropRow(buffer, {});
  const second = casket.appendPropRow(buffer, {});
  assert.strictEqual(first.report.sha256After, second.report.sha256After);
  assert.ok(first.buffer.equals(second.buffer));
  assert.notStrictEqual(first.report.sha256After, first.report.sha256Before);
});

test('the writer refuses unsafe inputs instead of guessing', () => {
  const buffer = fs.readFileSync(GAMEPLAY_CASKET);

  assert.throws(() => casket.appendPropRow(buffer, { newId: 9299 }), /identity 9299 already exists/);
  assert.throws(() => casket.appendPropRow(buffer, { newId: 0x100000000 }), /does not fit/);
  assert.throws(() => casket.appendPropRow(buffer, { newId: -1 }), /non-negative integer/);

  // Slot that no longer resolves to a table: the row-vector reading cannot be
  // established, so the writer must refuse rather than fall back to "string".
  const brokenSlot = Buffer.from(buffer);
  brokenSlot.writeUInt32LE(1, 32);
  assert.throws(() => casket.appendPropRow(brokenSlot, {}), /is not a table/);

  // Wrong identifier / wrong root shape.
  const wrongIdent = Buffer.from(buffer);
  wrongIdent.write('Arop', 4, 'ascii');
  assert.throws(() => casket.appendPropRow(wrongIdent, {}), /expected identifier Prop/);

  // An empty props set has no template row.
  assert.throws(() => casket.appendPropRow(EMPTY_SET, {}), /no row to clone/);

  // A skewed root table shape is refused before any byte is considered.
  const skewed = Buffer.from(buffer);
  skewed.writeUInt16LE(10, 8);
  assert.throws(() => casket.appendPropRow(skewed, {}), /root table shape|ambiguous|not a table/);
});
