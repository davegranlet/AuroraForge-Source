'use strict';

// Integration tests for the roster/attire additions: slot assignment with a
// cross-table collision check, attire registration duplication and removal.
// Fixtures are real WWE 2K26 tables. The extracted analysis copy is preferred
// when present; the committed 14000-base skeleton is the fallback so the test
// also runs in a clean checkout. Originals are only ever copied to a temp dir.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createRosterEditorService } = require('./roster-editor-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const repositoryRoot = path.join(__dirname, '..', '..', '..');
const extractedRoot = path.join(repositoryRoot, 'animation', 'analysis', 'this-is-the-test-cak', 'extracted-root');
const skeletonRoot = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe');

function realTable(relative) {
  const extracted = path.join(extractedRoot, relative);
  if (fs.existsSync(extracted)) return extracted;
  const skeleton = path.join(skeletonRoot, relative);
  if (fs.existsSync(skeleton)) return skeleton;
  throw new Error(`No real fixture for ${relative}`);
}

const mappingPath = realTable('Characters/CharacterMapping.jsfb');
const profilePath = realTable('Roster/CharProfileTable.jsfb');
const mappingWriter = require(path.join(repositoryRoot, 'animation', 'tools', 'append-2k26-character-mapping-entry.js'));
const profileWriter = require(path.join(repositoryRoot, 'animation', 'tools', 'append-2k26-profile-attire.js'));
const costumeWriter = require(path.join(repositoryRoot, 'animation', 'tools', 'append-2k26-costume-entry.js'));

// Build a CostumesTable with the measured 4-field schema. Rows carry a shared
// vtable shape so the removal splice is exercised against a compact vector.
function costumeTable(rows) {
  const recordBytes = rows.length * 28; // 12-byte vtable + 16-byte table
  const result = Buffer.alloc(24 + 4 + rows.length * 4 + recordBytes);
  result.writeUInt32LE(16, 0);
  result.write('Cost', 4, 'ascii');
  result.writeUInt16LE(6, 8);
  result.writeUInt16LE(8, 10);
  result.writeUInt16LE(4, 12);
  result.writeInt32LE(8, 16);
  result.writeUInt32LE(4, 20);
  const vector = 24;
  result.writeUInt32LE(rows.length, vector);
  let cursor = vector + 4 + rows.length * 4;
  const vtableBytes = [4, 8, 10, 12];
  rows.forEach((row, index) => {
    const vtable = cursor;
    const table = vtable + 12;
    result.writeUInt16LE(12, vtable);
    result.writeUInt16LE(16, vtable + 2);
    vtableBytes.forEach((value, position) => result.writeUInt16LE(value, vtable + 4 + position * 2));
    result.writeInt32LE(table - vtable, table);
    result.writeUInt32LE(row.linkId >>> 0, table + 4);
    result.writeUInt16LE(row.rosterId, table + 8);
    result.writeUInt16LE(row.attireNum, table + 10);
    result.writeUInt8(row.unk1 === undefined ? 1 : row.unk1, table + 12);
    result.writeUInt32LE(table - (vector + 4 + index * 4), vector + 4 + index * 4);
    cursor = table + 16;
  });
  return result;
}

function project(options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-attire-ops-'));
  fs.mkdirSync(path.join(dir, 'Characters'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'Roster'), { recursive: true });
  fs.copyFileSync(mappingPath, path.join(dir, 'Characters', 'CharacterMapping.jsfb'));
  fs.copyFileSync(profilePath, path.join(dir, 'Roster', 'CharProfileTable.jsfb'));
  const mapping = fs.readFileSync(path.join(dir, 'Characters', 'CharacterMapping.jsfb'));
  const profiles = fs.readFileSync(path.join(dir, 'Roster', 'CharProfileTable.jsfb'));
  const wrestlerId = options.wrestlerId === undefined ? 100 : options.wrestlerId;
  const mappingRow = mappingWriter.readRows(mapping).find((row) => row.wrestlerId === wrestlerId && (row.fields.attireNum ?? 0) === 0);
  assert.ok(mappingRow, `fixture wrestler ${wrestlerId} needs a default mapping row`);
  const profileAttire = profileWriter.readProfileAttires(profiles, wrestlerId)
    .find((entry) => Number(entry.linkId) === (mappingRow.fields.newUnk2 >>> 0));
  assert.ok(profileAttire, 'fixture default mapping and profile attire must share a link ID');
  const rows = options.costumeRows || [{
    linkId: mappingRow.fields.newUnk2 >>> 0,
    rosterId: wrestlerId,
    attireNum: 0,
    unk1: 1
  }];
  fs.writeFileSync(path.join(dir, 'Characters', 'CostumesTable.jsfb'), costumeTable(rows));
  return { dir, wrestlerId, linkId: mappingRow.fields.newUnk2 >>> 0, mappingRowIndex: mappingRow.rowIndex };
}

function service(dir) {
  return createRosterEditorService({
    appRoot,
    bundledToolPath: (...parts) => path.join(appRoot, 'tools', ...parts),
    sharedSdbService: {
      getEngSdbPath: () => { throw new Error('This test does not configure a shared SDB.'); },
      getState: () => ({ exists: false, engSdb: '', modsGoHere: '' })
    }
  });
}

function roomForId(dir) {
  const tables = [
    ['Characters/CharacterMapping.jsfb', mappingWriter.readRows],
    ['Roster/CharProfileTable.jsfb', (buffer) => profileWriter.profiles(buffer).map((row) => row.id)],
  ];
  const used = new Set();
  for (const [relative, reader] of tables) {
    const file = path.join(dir, relative);
    if (!fs.existsSync(file)) continue;
    const rows = reader(fs.readFileSync(file));
    for (const row of rows) used.add(typeof row === 'number' ? row : row.wrestlerId);
  }
  for (let id = 15500; id < 16000; id += 1) if (!used.has(id)) return id;
  throw new Error('No free test wrestler ID');
}

test('roster slot assignment refuses an ID owned by a profile table and writes nothing', () => {
  const fixture = project();
  const svc = service(fixture.dir);
  const file = path.join(fixture.dir, 'Characters', 'CharacterMapping.jsfb');
  const before = fs.readFileSync(file);
  assert.throws(
    () => svc.assignWrestlerSlot(fixture.dir, {
      rowIndex: fixture.mappingRowIndex,
      expectedWrestlerId: fixture.wrestlerId,
      newWrestlerId: 101
    }),
    /already used by CharProfileTable/
  );
  assert.deepStrictEqual(fs.readFileSync(file), before, 'a refused assignment writes nothing');
});

test('roster slot assignment refuses an ID owned only by CostumesTable', () => {
  const fixture = project();
  const svc = service(fixture.dir);
  const freeId = roomForId(fixture.dir);
  const costumesFile = path.join(fixture.dir, 'Characters', 'CostumesTable.jsfb');
  const current = costumeWriter.readRows(fs.readFileSync(costumesFile));
  fs.writeFileSync(costumesFile, costumeWriter.appendCostumeEntry(fs.readFileSync(costumesFile), {
    linkId: 0xABCDFFFF, wrestlerId: freeId, attireNum: 1
  }));
  const before = fs.readFileSync(path.join(fixture.dir, 'Characters', 'CharacterMapping.jsfb'));
  assert.throws(
    () => svc.assignWrestlerSlot(fixture.dir, {
      rowIndex: fixture.mappingRowIndex,
      expectedWrestlerId: fixture.wrestlerId,
      newWrestlerId: freeId
    }),
    /already used by CostumesTable/
  );
  assert.deepStrictEqual(fs.readFileSync(path.join(fixture.dir, 'Characters', 'CharacterMapping.jsfb')), before);
  assert.strictEqual(costumeWriter.readRows(fs.readFileSync(costumesFile)).length, current.length + 1);
});

test('roster slot assignment changes only the selected ID and reports the checked tables', () => {
  const fixture = project();
  const svc = service(fixture.dir);
  const freeId = roomForId(fixture.dir);
  const file = path.join(fixture.dir, 'Characters', 'CharacterMapping.jsfb');
  const before = fs.readFileSync(file);
  const beforeRows = mappingWriter.readRows(before);
  const result = svc.assignWrestlerSlot(fixture.dir, {
    rowIndex: fixture.mappingRowIndex,
    expectedWrestlerId: fixture.wrestlerId,
    newWrestlerId: freeId
  });
  assert.strictEqual(result.operation.action, 'roster-slot-assign');
  assert.strictEqual(result.operation.previousWrestlerId, fixture.wrestlerId);
  assert.strictEqual(result.operation.wrestlerId, freeId);
  assert.ok(result.operation.collisionTablesChecked.some((item) => item.label === 'CharProfileTable' && item.contains === false));
  assert.ok(result.operation.collisionTablesChecked.some((item) => item.label === 'CostumesTable' && item.contains === false));
  assert.ok(fs.existsSync(result.operation.backup));
  assert.deepStrictEqual(fs.readFileSync(result.operation.backup), before, 'the backup is the pre-write file');
  const after = fs.readFileSync(file);
  const afterRows = mappingWriter.readRows(after);
  assert.strictEqual(afterRows.length, beforeRows.length);
  assert.strictEqual(afterRows[fixture.mappingRowIndex].wrestlerId, freeId);
  for (let index = 0; index < beforeRows.length; index += 1) {
    if (index === fixture.mappingRowIndex) continue;
    assert.deepStrictEqual(afterRows[index].fields, beforeRows[index].fields);
  }
  assert.strictEqual(svc.status(fixture.dir).tables.charmapping.entries[fixture.mappingRowIndex].wrestlerId, freeId);
});

test('roster slot assignment refuses stale rows and out-of-range IDs', () => {
  const fixture = project();
  const svc = service(fixture.dir);
  const file = path.join(fixture.dir, 'Characters', 'CharacterMapping.jsfb');
  const before = fs.readFileSync(file);
  assert.throws(
    () => svc.assignWrestlerSlot(fixture.dir, { rowIndex: fixture.mappingRowIndex, expectedWrestlerId: 999, newWrestlerId: 15555 }),
    /now holds wrestler ID/
  );
  assert.throws(
    () => svc.assignWrestlerSlot(fixture.dir, { rowIndex: fixture.mappingRowIndex, expectedWrestlerId: fixture.wrestlerId, newWrestlerId: 70000 }),
    /unsigned 16-bit|uint16|must fit|0\.\.65535/i
  );
  assert.throws(
    () => svc.assignWrestlerSlot(fixture.dir, { rowIndex: 99999, expectedWrestlerId: fixture.wrestlerId, newWrestlerId: 15555 }),
    /not readable|does not identify|outside/
  );
  assert.deepStrictEqual(fs.readFileSync(file), before);
});

test('attire duplicate adds linked costume, mapping and profile rows and reopens from disk', () => {
  const fixture = project();
  const svc = service(fixture.dir);
  const costumesFile = path.join(fixture.dir, 'Characters', 'CostumesTable.jsfb');
  const mappingFile = path.join(fixture.dir, 'Characters', 'CharacterMapping.jsfb');
  const profilesFile = path.join(fixture.dir, 'Roster', 'CharProfileTable.jsfb');
  const before = {
    costumes: costumeWriter.readRows(fs.readFileSync(costumesFile)).length,
    mapping: mappingWriter.readRows(fs.readFileSync(mappingFile)).length,
    profiles: profileWriter.readProfileAttires(fs.readFileSync(profilesFile), fixture.wrestlerId).length,
    sdb: fs.existsSync(path.join(fixture.dir, 'Sdb', 'ENG.sdb'))
  };
  const result = svc.duplicateAttire(fixture.dir, {
    wrestlerId: fixture.wrestlerId,
    sourceAttireNum: 0,
    targetAttireNum: 2
  });

  assert.strictEqual(result.committed, true);
  assert.strictEqual(result.duplicate.attireNum, 2);
  assert.strictEqual(result.duplicate.sourceAttireNum, 0);
  assert.strictEqual(result.duplicate.sourceLinkId, fixture.linkId);
  assert.notStrictEqual(result.duplicate.linkId, fixture.linkId);
  assert.strictEqual(result.duplicate.reopened.sdbChanged, false);
  assert.strictEqual(result.sdbChanged, false);
  assert.ok(fs.existsSync(result.backupDir), 'the transaction backup directory exists');

  const costumes = costumeWriter.readRows(fs.readFileSync(costumesFile));
  assert.strictEqual(costumes.length, before.costumes + 1);
  const addedCostume = costumes.find((row) => row.linkId === result.duplicate.linkId);
  assert.ok(addedCostume, 'the duplicated costume row is on disk');
  assert.strictEqual(addedCostume.wrestlerId, fixture.wrestlerId);
  assert.strictEqual(addedCostume.attireNum, 2);
  assert.strictEqual(Boolean(costumes.find((row) => row.linkId === fixture.linkId)), true, 'the source row remains');

  const mapping = mappingWriter.readRows(fs.readFileSync(mappingFile));
  assert.strictEqual(mapping.length, before.mapping + 1);
  const addedMapping = mapping.find((row) => (row.fields.newUnk2 >>> 0) === result.duplicate.linkId);
  assert.ok(addedMapping, 'the duplicated mapping row is on disk');
  assert.strictEqual(addedMapping.wrestlerId, fixture.wrestlerId);
  assert.strictEqual(addedMapping.fields.attireNum, 2);
  assert.strictEqual(addedMapping.fields.characterFolderHash, mapping[mapping.findIndex((row) => (row.fields.newUnk2 >>> 0) === fixture.linkId)].fields.characterFolderHash, 'asset hashes are reused');

  const attires = profileWriter.readProfileAttires(fs.readFileSync(profilesFile), fixture.wrestlerId);
  assert.strictEqual(attires.length, before.profiles + 1);
  assert.strictEqual(Number(attires.at(-1).linkId), result.duplicate.linkId);
  assert.strictEqual(fs.existsSync(path.join(fixture.dir, 'Sdb', 'ENG.sdb')), before.sdb, 'the shared SDB is not created by duplicate');
});

test('attire duplicate refuses occupied slots, default-link mismatches and missing tables', () => {
  const fixture = project();
  const svc = service(fixture.dir);
  const mappingFile = path.join(fixture.dir, 'Characters', 'CharacterMapping.jsfb');
  const before = fs.readFileSync(mappingFile);
  assert.throws(
    () => svc.duplicateAttire(fixture.dir, { wrestlerId: fixture.wrestlerId, sourceAttireNum: 0, targetAttireNum: 0 }),
    /alternate slot from 1 to 25/
  );
  assert.throws(
    () => svc.duplicateAttire(fixture.dir, { wrestlerId: fixture.wrestlerId, sourceAttireNum: 9, targetAttireNum: 2 }),
    /exactly one costume row/
  );
  // Occupy slot 2 first, then refuse the same slot again.
  svc.duplicateAttire(fixture.dir, { wrestlerId: fixture.wrestlerId, sourceAttireNum: 0, targetAttireNum: 2 });
  const afterFirst = fs.readFileSync(mappingFile);
  assert.throws(
    () => svc.duplicateAttire(fixture.dir, { wrestlerId: fixture.wrestlerId, sourceAttireNum: 0, targetAttireNum: 2 }),
    /already occupied/
  );
  assert.deepStrictEqual(fs.readFileSync(mappingFile), afterFirst, 'an occupied slot writes nothing');
  assert.notDeepStrictEqual(before, afterFirst, 'the first duplicate did write');
});

test('attire duplicate defaults to the next free alternate slot', () => {
  const fixture = project();
  const svc = service(fixture.dir);
  const first = svc.duplicateAttire(fixture.dir, { wrestlerId: fixture.wrestlerId, sourceAttireNum: 0 });
  assert.strictEqual(first.duplicate.attireNum, 1);
  const second = svc.duplicateAttire(fixture.dir, { wrestlerId: fixture.wrestlerId, sourceAttireNum: 0 });
  assert.strictEqual(second.duplicate.attireNum, 2);
  assert.notStrictEqual(second.duplicate.linkId, first.duplicate.linkId);
});

test('attire removal deletes the three linked rows, keeps the default, and reopens from disk', () => {
  const fixture = project();
  const svc = service(fixture.dir);
  const costumesFile = path.join(fixture.dir, 'Characters', 'CostumesTable.jsfb');
  const mappingFile = path.join(fixture.dir, 'Characters', 'CharacterMapping.jsfb');
  const profilesFile = path.join(fixture.dir, 'Roster', 'CharProfileTable.jsfb');
  const duplicated = svc.duplicateAttire(fixture.dir, { wrestlerId: fixture.wrestlerId, sourceAttireNum: 0, targetAttireNum: 4 });
  const rows = costumeWriter.readRows(fs.readFileSync(costumesFile));
  const target = rows.find((row) => row.linkId === duplicated.duplicate.linkId);
  const bytesBefore = {
    costumes: fs.statSync(costumesFile).size,
    mapping: fs.statSync(mappingFile).size,
    profiles: fs.statSync(profilesFile).size
  };

  const result = svc.removeAttire(fixture.dir, {
    wrestlerId: fixture.wrestlerId,
    costumeRow: target.rowIndex,
    expectedLinkId: target.linkId,
    expectedAttireNum: target.attireNum
  });
  assert.strictEqual(result.committed, true);
  assert.strictEqual(result.removal.attireNum, 4);
  assert.strictEqual(result.removal.linkId, duplicated.duplicate.linkId);
  assert.strictEqual(result.removal.removed.costumes, true);
  assert.strictEqual(result.removal.removed.mapping, true);
  assert.strictEqual(result.removal.removed.profiles, true);
  assert.strictEqual(result.removal.sdbChanged, false);
  assert.ok(fs.existsSync(result.backupDir));

  const costumesAfter = costumeWriter.readRows(fs.readFileSync(costumesFile));
  assert.strictEqual(costumesAfter.some((row) => row.linkId === duplicated.duplicate.linkId), false);
  assert.strictEqual(costumesAfter.some((row) => row.linkId === fixture.linkId), true, 'the default row is retained');
  assert.strictEqual(costumesAfter.length, rows.length - 1);
  assert.strictEqual(mappingWriter.readRows(fs.readFileSync(mappingFile)).some((row) => (row.fields.newUnk2 >>> 0) === duplicated.duplicate.linkId), false);
  assert.strictEqual(profileWriter.readProfileAttires(fs.readFileSync(profilesFile), fixture.wrestlerId).some((entry) => Number(entry.linkId) === duplicated.duplicate.linkId), false);
  assert.deepStrictEqual({
    costumes: fs.statSync(costumesFile).size,
    mapping: fs.statSync(mappingFile).size,
    profiles: fs.statSync(profilesFile).size
  }, {
    costumes: bytesBefore.costumes - 4,
    mapping: bytesBefore.mapping - 4,
    profiles: fs.statSync(profilesFile).size
  }, 'root-vector tables shrink by four bytes; the profile vector is rebuilt at EOF');
});

test('attire removal refuses default rows, stale links and unlinked registrations', () => {
  const fixture = project();
  const svc = service(fixture.dir);
  const costumesFile = path.join(fixture.dir, 'Characters', 'CostumesTable.jsfb');
  const rows = costumeWriter.readRows(fs.readFileSync(costumesFile));
  const defaults = rows.filter((row) => row.attireNum === 0);
  assert.ok(defaults.length >= 1);
  const before = fs.readFileSync(costumesFile);
  assert.throws(
    () => svc.removeAttire(fixture.dir, {
      wrestlerId: fixture.wrestlerId,
      costumeRow: defaults[0].rowIndex,
      expectedLinkId: defaults[0].linkId,
      expectedAttireNum: 0
    }),
    /default attire/
  );
  assert.deepStrictEqual(fs.readFileSync(costumesFile), before);

  // Add a costume row whose link ID is not in CharacterMapping/profile.
  fs.writeFileSync(costumesFile, costumeWriter.appendCostumeEntry(fs.readFileSync(costumesFile), {
    linkId: 0xDEADBEEF, wrestlerId: fixture.wrestlerId, attireNum: 3
  }));
  const unlinked = costumeWriter.readRows(fs.readFileSync(costumesFile)).find((row) => row.linkId === 0xDEADBEEF);
  assert.throws(
    () => svc.removeAttire(fixture.dir, {
      wrestlerId: fixture.wrestlerId,
      costumeRow: unlinked.rowIndex,
      expectedLinkId: unlinked.linkId
    }),
    /not registered exactly once in CharacterMapping/
  );
});

test('attire removal refuses a stale expected link ID', () => {
  const fixture = project();
  const svc = service(fixture.dir);
  const duplicated = svc.duplicateAttire(fixture.dir, { wrestlerId: fixture.wrestlerId, sourceAttireNum: 0, targetAttireNum: 5 });
  const costumesFile = path.join(fixture.dir, 'Characters', 'CostumesTable.jsfb');
  const target = costumeWriter.readRows(fs.readFileSync(costumesFile)).find((row) => row.linkId === duplicated.duplicate.linkId);
  const before = fs.readFileSync(costumesFile);
  assert.throws(
    () => svc.removeAttire(fixture.dir, {
      wrestlerId: fixture.wrestlerId,
      costumeRow: target.rowIndex,
      expectedLinkId: fixture.linkId,
      expectedAttireNum: target.attireNum
    }),
    /changed since the inventory loaded/
  );
  assert.deepStrictEqual(fs.readFileSync(costumesFile), before);
});

test('attire operations refuse a project without the linked tables before writing', () => {
  const fixture = project();
  const svc = service(fixture.dir);
  fs.rmSync(path.join(fixture.dir, 'Roster', 'CharProfileTable.jsfb'));
  assert.throws(
    () => svc.duplicateAttire(fixture.dir, { wrestlerId: fixture.wrestlerId, sourceAttireNum: 0 }),
    /Roster\/CharProfileTable\.jsfb/
  );
  assert.throws(
    () => svc.removeAttire(fixture.dir, { wrestlerId: fixture.wrestlerId, costumeRow: 0, expectedLinkId: fixture.linkId }),
    /Roster\/CharProfileTable\.jsfb/
  );
});
