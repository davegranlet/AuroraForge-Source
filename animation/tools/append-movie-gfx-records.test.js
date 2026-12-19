'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const fb = require('./jsfb-append-lib');
const {
  appendMovieGfxRecords,
  getNextAvailableIds,
  parseGraph,
  readSuperstarTemplate,
  upsertMovieSuperstarTemplate,
  CATEGORY_TEMPLATE_MEDIA_IDS
} = require('./append-movie-gfx-records');

const fixturePath = path.resolve(__dirname, '../../umbrella-app/app/skeletons/14000-base/BakeMe/Movies/MovieDataTable.jsfb');

function records() {
  return [
    { mediaId: 14001, category: 1, nameId: 51001, bk2Hash: '0123456789abcdef' },
    { mediaId: 14002, category: 2, nameId: 51001, bk2Hash: '1123456789abcdef' },
    { mediaId: 14003, category: 3, nameId: 51001, bk2Hash: '2123456789abcdef' },
    { mediaId: 14004, category: 4, nameId: 51001, bk2Hash: '3123456789abcdef' },
    { mediaId: 14005, category: 5, nameId: 51001, bk2Hash: '4123456789abcdef' }
  ];
}

function snapshotVectorTables(buffer, vector) {
  return vector.tables.map((offset) => {
    const table = fb.tableAt(buffer, offset);
    assert.ok(table, `expected a table at ${offset}`);
    return {
      vtable: Buffer.from(buffer.subarray(table.vtable, table.vtable + table.vsize)),
      object: Buffer.from(buffer.subarray(table.table, table.table + table.osize))
    };
  });
}

function wrestlerIdAt(buffer, offset) {
  const table = fb.tableAt(buffer, offset);
  const field = table && fb.fieldByIndex(table, 0);
  return field && field.size >= 2 ? buffer.readUInt16LE(field.at) : null;
}

function unknownGfxFields(buffer, offset) {
  const table = fb.tableAt(buffer, offset);
  const byte = fb.fieldByIndex(table, 2);
  const field5 = fb.fieldByIndex(table, 5);
  const field6 = fb.fieldByIndex(table, 6);
  return {
    field2: byte && byte.size >= 1 ? buffer.readUInt8(byte.at) : 0,
    field5: field5 && field5.size >= 8 ? buffer.readBigUInt64LE(field5.at) : 0n,
    field6: field6 && field6.size >= 8 ? buffer.readBigUInt64LE(field6.at) : 0n
  };
}

test('appends the five Tribute GFX categories and preserves all pre-existing MovieDataTable rows byte-for-byte', (t) => {
  if (!fs.existsSync(fixturePath)) return t.skip('repository MovieDataTable fixture is unavailable');
  const input = fs.readFileSync(fixturePath);
  const before = parseGraph(input);
  const beforeRows = before.vectors.map((vector) => snapshotVectorTables(input, vector));
  const result = appendMovieGfxRecords(input, records());
  const after = parseGraph(result.buffer);

  assert.deepEqual(result.beforeCounts, { gfx: 3975, superstar: 604, arena: 118 });
  assert.deepEqual(result.afterCounts, { gfx: 3980, superstar: 604, arena: 118 });
  assert.deepEqual(after.vectors.map((vector) => vector.count), [3980, 604, 118]);
  assert.deepEqual(result.appended.map((row) => row.category), [1, 2, 4, 3, 5]);

  for (const [index, added] of result.appended.entries()) {
    const seedId = CATEGORY_TEMPLATE_MEDIA_IDS[added.category];
    const seedOffset = before.vectors[0].tables.find((offset) => {
      const table = fb.tableAt(input, offset);
      const field = table && fb.fieldByIndex(table, 0);
      return field && field.size >= 4 && input.readUInt32LE(field.at) === seedId;
    }) || before.vectors[0].tables[0];
    const addedOffset = after.vectors[0].tables[before.vectors[0].count + index];
    assert.deepEqual(unknownGfxFields(result.buffer, addedOffset), unknownGfxFields(input, seedOffset), `category ${added.category} inherits seed row ${seedId} or row zero`);
  }

  for (let vectorIndex = 0; vectorIndex < before.vectors.length; vectorIndex += 1) {
    const afterRows = snapshotVectorTables(result.buffer, after.vectors[vectorIndex]);
    for (let row = 0; row < beforeRows[vectorIndex].length; row += 1) {
      assert.deepEqual(afterRows[row].vtable, beforeRows[vectorIndex][row].vtable, `vector ${vectorIndex} row ${row} vtable`);
      assert.deepEqual(afterRows[row].object, beforeRows[vectorIndex][row].object, `vector ${vectorIndex} row ${row} object`);
    }
  }
});

test('rejects incomplete category descriptors and malformed IDs or hashes before producing output', (t) => {
  if (!fs.existsSync(fixturePath)) return t.skip('repository MovieDataTable fixture is unavailable');
  const input = fs.readFileSync(fixturePath);
  assert.throws(() => appendMovieGfxRecords(input, records().slice(0, 4)), /Exactly five category entries/);
  const duplicate = records(); duplicate[4].category = 1;
  assert.throws(() => appendMovieGfxRecords(input, duplicate), /each category/);
  const badId = records(); badId[0].mediaId = -1;
  assert.throws(() => appendMovieGfxRecords(input, badId), /mediaId must be a uint32/);
  const badHash = records(); badHash[0].bk2Hash = 'not-hex';
  assert.throws(() => appendMovieGfxRecords(input, badHash), /bk2Hash must be hexadecimal/);
  const duplicateId = records(); duplicateId[0].mediaId = 51;
  assert.throws(() => appendMovieGfxRecords(input, duplicateId), /already registered/);
  const reusedId = records(); reusedId[4].mediaId = reusedId[0].mediaId;
  assert.throws(() => appendMovieGfxRecords(input, reusedId), /already registered/);
});

test('skips categories with media ID zero and appends only selected GFX rows', (t) => {
  if (!fs.existsSync(fixturePath)) return t.skip('repository MovieDataTable fixture is unavailable');
  const input = fs.readFileSync(fixturePath);
  const selected = records();
  selected[1].mediaId = 0;
  selected[1].bk2Hash = '0';
  const result = appendMovieGfxRecords(input, selected);
  const after = parseGraph(result.buffer);

  assert.deepEqual(result.beforeCounts, { gfx: 3975, superstar: 604, arena: 118 });
  assert.deepEqual(result.afterCounts, { gfx: 3979, superstar: 604, arena: 118 });
  assert.deepEqual(result.appended.map((entry) => entry.category), [1, 4, 3, 5]);
  assert.deepEqual(after.vectors.map((vector) => vector.count), [3979, 604, 118]);
  assert.throws(() => appendMovieGfxRecords(input, selected.map((entry) => ({ ...entry, mediaId: 0 }))), /At least one GFX media ID/);
});

test('matches Tribute auto-assign baseline and six-ID sequence', (t) => {
  if (!fs.existsSync(fixturePath)) return t.skip('repository MovieDataTable fixture is unavailable');
  const input = fs.readFileSync(fixturePath);
  const ids = getNextAvailableIds(input);
  assert.equal(ids.length, 6);
  assert.deepEqual(ids, [20117, 20118, 20119, 20120, 20121, 20122]);
});

test('appends an optional Superstar GFX template and repairs MovieDataTable references', (t) => {
  if (!fs.existsSync(fixturePath)) return t.skip('repository MovieDataTable fixture is unavailable');
  const input = fs.readFileSync(fixturePath);
  const before = parseGraph(input);
  const result = upsertMovieSuperstarTemplate(input, {
    wrestlerId: 60000,
    titantronId: 20117,
    bannerId: 20118,
    stageId: 20120,
    apronId: 20119,
    barricadeId: 20121
  });
  const after = parseGraph(result.buffer);
  assert.equal(result.operation, 'appended');
  assert.deepEqual(result.beforeCounts, { gfx: 3975, superstar: 604, arena: 118 });
  assert.deepEqual(result.afterCounts, { gfx: 3975, superstar: 605, arena: 118 });
  assert.deepEqual(after.vectors.map((vector) => vector.count), [3975, 605, 118]);
  assert.deepEqual(readSuperstarTemplate(result.buffer, after.vectors[1].tables.at(-1)), {
    wrestlerId: 60000,
    titantronId: 20117,
    bannerId: 20118,
    stageId: 20120,
    apronId: 20119,
    barricadeId: 20121
  });
  for (const [vectorIndex, vector] of before.vectors.entries()) {
    const afterVector = after.vectors[vectorIndex];
    for (let rowIndex = 0; rowIndex < vector.count; rowIndex += 1) {
      assert.deepEqual(
        snapshotVectorTables(result.buffer, { tables: [afterVector.tables[rowIndex]] })[0],
        snapshotVectorTables(input, { tables: [vector.tables[rowIndex]] })[0],
        `pre-existing MovieDataTable vector ${vectorIndex}, row ${rowIndex}`
      );
    }
  }
});

test('updates an existing Superstar template without changing its row count', (t) => {
  if (!fs.existsSync(fixturePath)) return t.skip('repository MovieDataTable fixture is unavailable');
  const input = fs.readFileSync(fixturePath);
  const before = parseGraph(input);
  const template = {
    wrestlerId: 10226,
    titantronId: 21001,
    bannerId: 21002,
    stageId: 21004,
    apronId: 21003,
    barricadeId: 21005
  };
  const result = upsertMovieSuperstarTemplate(input, template);
  const after = parseGraph(result.buffer);
  assert.equal(result.operation, 'updated');
  assert.equal(after.vectors[1].count, before.vectors[1].count);
  const match = after.vectors[1].tables.find((offset) => wrestlerIdAt(result.buffer, offset) === template.wrestlerId);
  assert.deepEqual(readSuperstarTemplate(result.buffer, match), template);
  for (const [vectorIndex, vector] of before.vectors.entries()) {
    for (let rowIndex = 0; rowIndex < vector.count; rowIndex += 1) {
      const prior = snapshotVectorTables(input, { tables: [vector.tables[rowIndex]] })[0];
      const next = snapshotVectorTables(result.buffer, { tables: [after.vectors[vectorIndex].tables[rowIndex]] })[0];
      const isTarget = vectorIndex === 1 && wrestlerIdAt(input, vector.tables[rowIndex]) === template.wrestlerId;
      if (isTarget) {
        assert.deepEqual(next.vtable, prior.vtable);
        assert.notDeepEqual(next.object, prior.object);
      } else {
        assert.deepEqual(next, prior);
      }
    }
  }
});
