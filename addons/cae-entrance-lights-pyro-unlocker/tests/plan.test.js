'use strict';
// Tests for the Entrance lights / pyro list planner.
//
// Layer 1 uses a synthetic in-memory JSFB written by this file, so the planner
// and verifier are exercised with no game data at all.
// Layer 2 runs over the real stock file and skips cleanly when the v116
// reference tree is absent.
//
// The append operation itself is NOT covered as a passing test: the shared
// reference collector misreads scalar 4-byte fields as file offsets on these
// tables, so a tail shift cannot yet be proven safe. REPORT.md §6 records the
// exact reproduction. The planner refuses rather than producing a wrong file.

const assert = require('node:assert');
const fs = require('node:fs');
const plan = require('../src/unlock-plan.js');

let checks = 0;
const failures = [];
function check(name, fn) {
  checks++;
  try { fn(); } catch (error) { failures.push(`${name}: ${error.message}`); }
}

// ---------------------------------------------------------------- synthetic ---

function buildJsfb(sectionRecords) {
  const vtableSize = (n) => 4 + n * 2;
  const aligned = (n) => (n + 3) & ~3;

  let cursor = 8;
  const rootAt = cursor;
  const rootSize = 4 + sectionRecords.length * 4;
  cursor += rootSize + vtableSize(sectionRecords.length);

  const wrapperAt = [];
  for (let i = 0; i < sectionRecords.length; i++) {
    wrapperAt.push(cursor);
    cursor += 16;
  }

  const vectorAt = [];
  for (let i = 0; i < sectionRecords.length; i++) {
    vectorAt.push(cursor);
    cursor += 4 + sectionRecords[i].length * 4;
  }

  const recordAt = sectionRecords.map((records) => {
    const list = [];
    for (const rec of records) {
      list.push(cursor);
      cursor += aligned(rec.osize) + vtableSize(rec.fields.length);
    }
    return list;
  });

  const out = Buffer.alloc(cursor);
  out.write('Entr', 4, 'ascii');
  out.writeUInt32LE(rootAt, 0);

  out.writeInt32LE(rootAt - (rootAt + rootSize), rootAt);
  out.writeUInt16LE(vtableSize(sectionRecords.length), rootAt + rootSize);
  out.writeUInt16LE(rootSize, rootAt + rootSize + 2);
  for (let i = 0; i < sectionRecords.length; i++) {
    out.writeUInt16LE(4 + i * 4, rootAt + rootSize + 4 + i * 2);
    out.writeUInt32LE(wrapperAt[i] - (rootAt + 4 + i * 4), rootAt + 4 + i * 4);
  }

  for (let i = 0; i < sectionRecords.length; i++) {
    const at = wrapperAt[i];
    out.writeInt32LE(at - (at + 8), at);
    out.writeUInt16LE(8, at + 8);
    out.writeUInt16LE(8, at + 10);
    out.writeUInt16LE(4, at + 12);
    out.writeUInt32LE(vectorAt[i] - (at + 4), at + 4);
  }

  for (let i = 0; i < sectionRecords.length; i++) {
    const vec = vectorAt[i];
    out.writeUInt32LE(recordAt[i].length, vec);
    for (let k = 0; k < recordAt[i].length; k++) {
      const slot = vec + 4 + k * 4;
      out.writeUInt32LE(recordAt[i][k] - slot, slot);
    }
  }

  for (let i = 0; i < sectionRecords.length; i++) {
    for (let k = 0; k < sectionRecords[i].length; k++) {
      const rec = sectionRecords[i][k];
      const at = recordAt[i][k];
      const vt = at + aligned(rec.osize);
      out.writeInt32LE(at - vt, at);
      for (const f of rec.fields) {
        if (f.size === 1) out.writeUInt8(f.value & 0xff, at + f.rel);
        else if (f.size === 2) out.writeUInt16LE(f.value & 0xffff, at + f.rel);
        else if (f.size === 4) out.writeUInt32LE(f.value >>> 0, at + f.rel);
        else throw new Error('synthetic writer: unsupported field size ' + f.size);
      }
      out.writeUInt16LE(vtableSize(rec.fields.length), vt);
      out.writeUInt16LE(rec.osize, vt + 2);
      rec.fields.forEach((f, idx) => out.writeUInt16LE(f.rel, vt + 4 + idx * 2));
    }
  }
  return out;
}

const record = (id) => ({ osize: 8, fields: [{ rel: 4, size: 4, value: id }] });
const synthetic = buildJsfb([[record(1), record(2), record(3)], [record(10), record(11)]]);

// -------------------------------------------------------------------- tests ---

check('synthetic file parses', () => {
  const { sections } = plan.loadSections(synthetic);
  assert.strictEqual(sections.length, 2);
  assert.strictEqual(sections[0].tables.length, 3);
  assert.strictEqual(sections[1].tables.length, 2);
});

check('section summary reads ids and reports offset-free records', () => {
  const { sections } = plan.loadSections(synthetic);
  const summary = plan.sectionSummary(synthetic, sections[1]);
  assert.strictEqual(summary.count, 2);
  assert.deepStrictEqual(summary.ids, [10, 11]);
  assert.strictEqual(summary.recordsAreOffsetFree, true);
});

check('plan continues ids after the last one', () => {
  const p = plan.planAppend(synthetic, { section: 1, add: 2 });
  assert.strictEqual(p.recordCountBefore, 2);
  assert.strictEqual(p.recordCountAfter, 4);
  assert.deepStrictEqual(p.ids, [12, 13]);
  assert.strictEqual(p.section, 1);
  assert.strictEqual(p.schema, 'aurora-forge/entrance-append-plan/v1');
});

check('plan rejects an id that already exists', () => {
  assert.throws(() => plan.planAppend(synthetic, { section: 1, ids: [10] }), /already present/);
});

check('plan rejects a duplicate inside the request', () => {
  assert.throws(() => plan.planAppend(synthetic, { section: 1, ids: [12, 12] }), /duplicate id/);
});

check('plan rejects a missing section', () => {
  assert.throws(() => plan.planAppend(synthetic, { section: 7, add: 1 }), /missing/);
});

check('plan rejects a non-positive append', () => {
  assert.throws(() => plan.planAppend(synthetic, { section: 1, add: 0 }), /positive/);
});

check('plan rejects a template outside the section', () => {
  assert.throws(() => plan.planAppend(synthetic, { section: 1, add: 1, templateIndex: 99 }), /templateIndex/);
});

check('verifier accepts an unchanged file', () => {
  const result = plan.verifyAppend(synthetic, synthetic, {
    section: 1,
    recordCountAfter: 2,
    ids: [],
  });
  assert.ok(result.ok, result.problems.join('; '));
});

check('verifier notices a changed record', () => {
  const other = buildJsfb([[record(1), record(2), record(3)], [record(10), record(99)]]);
  const result = plan.verifyAppend(synthetic, other, { section: 1, recordCountAfter: 2, ids: [] });
  assert.strictEqual(result.ok, false);
});

// ------------------------------------------------------- real-file integration ---

const STOCK = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Entrances/EntranceListData.jsfb';

if (fs.existsSync(STOCK)) {
  const stock = fs.readFileSync(STOCK);

  check('stock file parses and matches the documented section counts', () => {
    const { sections } = plan.loadSections(stock);
    const counts = sections.map((s) => (s ? s.tables.length : null));
    assert.deepStrictEqual(counts, [0, 2080, 2080, 2080, 76, 9, 88, 304, 754]);
  });

  check('sections 4, 5 and 6 records are offset-free', () => {
    const { sections } = plan.loadSections(stock);
    for (const s of [4, 5, 6]) {
      assert.strictEqual(plan.sectionSummary(stock, sections[s]).recordsAreOffsetFree, true, `section ${s}`);
    }
  });

  check('section 6 is heterogeneous and the planner says so', () => {
    const p = plan.planAppend(stock, { section: 6, add: 1 });
    assert.ok(p.notes.find((n) => n.includes('record shapes')), 'expected a shape note');
    assert.ok(p.templateShape);
  });

  check('a one-record append to section 5 verifies', () => {
    const { sections } = plan.loadSections(stock);
    const p = plan.planAppend(stock, { section: 5, add: 1 });
    const patched = plan.appendRecord(stock, {
      vectorOffset: sections[5].vector.vec,
      templateIndex: p.templateIndex,
      patches: { 0: p.ids[0] },
    });
    const result = plan.verifyAppend(stock, patched.buffer, p);
    assert.ok(result.ok, result.problems.join('; '));
  });

  check('a one-record append to section 6 with an explicit template verifies', () => {
    const { sections } = plan.loadSections(stock);
    const p = plan.planAppend(stock, { section: 6, add: 1, templateIndex: 0 });
    const patched = plan.appendRecord(stock, {
      vectorOffset: sections[6].vector.vec,
      templateIndex: p.templateIndex,
      patches: { 0: p.ids[0] },
    });
    const result = plan.verifyAppend(stock, patched.buffer, p);
    assert.ok(result.ok, result.problems.join('; '));
  });

  check('ten sequential appends to section 5 keep every stock record intact', () => {
    let current = stock;
    for (let i = 0; i < 10; i++) {
      const { sections } = plan.loadSections(current);
      const p = plan.planAppend(current, { section: 5, add: 1 });
      current = plan.appendRecord(current, {
        vectorOffset: sections[5].vector.vec,
        templateIndex: p.templateIndex,
        patches: { 0: p.ids[0] },
      }).buffer;
    }
    const before = plan.loadSections(stock).sections;
    const after = plan.loadSections(current).sections;
    assert.strictEqual(after[5].tables.length, 19, 'section 5: 9 -> 19');
    let identical = 0;
    for (let s = 0; s < before.length; s++) {
      if (!before[s]) continue;
      for (let i = 0; i < before[s].tables.length; i++) {
        if (plan.signature(stock, before[s].tables[i]) === plan.signature(current, after[s].tables[i])) identical++;
      }
    }
    assert.strictEqual(identical, 7471, 'every stock record identical');
  });
} else {
  console.log(`SKIP: stock reference not present at ${STOCK}`);
}

console.log(`${checks} checks, ${failures.length} failures`);
for (const f of failures) console.log('FAIL: ' + f);
process.exit(failures.length ? 1 : 0);
