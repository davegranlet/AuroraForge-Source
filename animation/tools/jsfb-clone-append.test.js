'use strict';
// Additive match-type append: 156 -> 157 rows in all three parallel tables,
// every existing row byte-identical, new row carries the new id and names.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { appendClone, collectRefs } = require('./jsfb-clone-append');
const { tableAt, readVector, fieldByIndex } = require('./jsfb-append-lib');

const FIX = path.join(__dirname, 'fixtures', 'matchtype');
const FILES = [
  { rel: 'Rules/GameTypeData.jsfb', vec: 24, idField: true, patches: { 4: 111, 5: 222, 9: 111, 10: 222, 12: 222, 13: 222, 14: 222 } },
  { rel: 'Rules/TagRuleData.jsfb', vec: 24, idField: true, patches: {} },
  { rel: 'MatchCreator/MatchCreatorTables.jsfb', vec: 6396, idField: false, patches: {} },
];

function fieldValue(buf, f) {
  if (f.size === 1) return buf.readUInt8(f.at);
  if (f.size === 2) return buf.readUInt16LE(f.at);
  return buf.readUInt32LE(f.at);
}

test('appends one match-type row per table and preserves all existing rows', () => {
  for (const spec of FILES) {
    const src = fs.readFileSync(path.join(FIX, spec.rel));
    const vi = readVector(src, spec.vec);
    assert.equal(vi.count, 156, spec.rel + ' fixture should hold 156 rows');

    const out = appendClone(src, {
      vectorOffset: spec.vec,
      templateIndex: 19,
      newId: spec.idField ? 157 : undefined,
      patches: spec.patches,
    }).buffer;

    const vi2 = readVector(out, spec.vec);
    assert.equal(vi2.count, 157, spec.rel + ' should gain exactly one row');

    let identical = 0;
    for (let i = 0; i < 156; i++) {
      const a = tableAt(src, vi.tables[i]);
      const b = tableAt(out, vi2.tables[i]);
      assert.ok(a && b);
      assert.equal(a.fields.length, b.fields.length);
      let same = true;
      for (const f of a.fields) {
        const g = fieldByIndex(b, f.field);
        if (!g || g.size !== f.size || fieldValue(src, f) !== fieldValue(out, g)) { same = false; break; }
      }
      if (same) identical++;
    }
    assert.equal(identical, 156, spec.rel + ': every pre-existing row must be identical');

    if (spec.idField) {
      const last = tableAt(out, vi2.tables[156]);
      assert.equal(fieldValue(out, fieldByIndex(last, 0)), 157, spec.rel + ': new row id');
      if (spec.patches[4] !== undefined) assert.equal(fieldValue(out, fieldByIndex(last, 4)), spec.patches[4]);
      if (spec.patches[5] !== undefined) assert.equal(fieldValue(out, fieldByIndex(last, 5)), spec.patches[5]);
    }
  }
});

test('refuses an id that already exists', () => {
  const src = fs.readFileSync(path.join(FIX, 'Rules/GameTypeData.jsfb'));
  assert.throws(
    () => appendClone(src, { vectorOffset: 24, templateIndex: 19, newId: 18 }),
    /already exists/,
  );
});

// Reference collection must be structural, not value-based. EntranceListData is
// the file that exposed the old classifier: thousands of 4-byte scalars, several
// of which landed on bytes that parse as a table, and every one of them was
// recorded as a uoffset. If the reference is absent the test skips.
const ENTRANCE_STOCK = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Entrances/EntranceListData.jsfb';

test('structural refs: a scalar-heavy file yields no ambiguous references', { skip: !fs.existsSync(ENTRANCE_STOCK) }, () => {
  const src = fs.readFileSync(ENTRANCE_STOCK);
  const { refs, ambiguous } = collectRefs(src);
  assert.equal(ambiguous.length, 0, 'no field should be both a plausible scalar and a plausible pointer');
  // Every recorded uoffset must be forward and land on a real object.
  for (const r of refs) {
    if (r.kind !== 'uoffset') continue;
    assert.ok(r.target > r.pos, `uoffset at ${r.pos} points backwards`);
    assert.ok(r.target < src.length, `uoffset at ${r.pos} leaves the file`);
  }
});

test('structural append: one row appended, every existing row byte-identical', { skip: !fs.existsSync(ENTRANCE_STOCK) }, () => {
  const src = fs.readFileSync(ENTRANCE_STOCK);
  // Section 5: the vector every record of this table shares, found by shape.
  const root = src.readUInt32LE(0);
  const rootTable = tableAt(src, root);
  const wrapper = rootTable.fields[5].at + src.readUInt32LE(rootTable.fields[5].at);
  const wrapperTable = tableAt(src, wrapper);
  const field = wrapperTable.fields[0];
  const vectorOffset = field.at + src.readUInt32LE(field.at);
  const vi = readVector(src, vectorOffset);
  assert.equal(vi.count, 9, 'stock section 5 holds 9 rows');

  const out = appendClone(src, {
    vectorOffset,
    templateIndex: vi.count - 1,
    patches: { 0: 9 },
  }).buffer;

  const vi2 = readVector(out, vectorOffset);
  assert.equal(vi2.count, 10, 'exactly one row added');
  let identical = 0;
  for (let i = 0; i < vi.count; i++) {
    const a = tableAt(src, vi.tables[i]);
    const b = tableAt(out, vi2.tables[i]);
    assert.ok(a && b, `row ${i} still resolves`);
    let same = true;
    for (const f of a.fields) {
      const g = fieldByIndex(b, f.field);
      if (!g || g.size !== f.size || fieldValue(src, f) !== fieldValue(out, g)) { same = false; break; }
    }
    if (same) identical++;
  }
  assert.equal(identical, vi.count, 'every pre-existing row must be identical');
});
