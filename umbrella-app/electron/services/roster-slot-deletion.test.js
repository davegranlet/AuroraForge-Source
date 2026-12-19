'use strict';

// Integration tests for wrestler-slot deletion. The CharacterMapping and
// CharProfileTable fixtures are the real extracted 2K26 tables; FaceTextures
// and CharProfilePro come from the committed 14000-base skeleton, and
// CostumesTable is the same measured synthetic table the attire tests use.
// Originals are only ever read: every project is a temp copy and the fixture
// hashes are asserted unchanged at the end of each destructive test.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createRosterEditorService } = require('./roster-editor-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const repositoryRoot = path.join(__dirname, '..', '..', '..');
const extractedRoot = path.join(repositoryRoot, 'animation', 'analysis', 'this-is-the-test-cak', 'extracted-root');
const skeletonRoot = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe');

const toolsRoot = path.join(repositoryRoot, 'animation', 'tools');
const lib = require(path.join(toolsRoot, 'jsfb-append-lib.js'));
const mappingWriter = require(path.join(toolsRoot, 'append-2k26-character-mapping-entry.js'));
const profileWriter = require(path.join(toolsRoot, 'append-2k26-profile-attire.js'));
const costumeWriter = require(path.join(toolsRoot, 'append-2k26-costume-entry.js'));
const remover = require(path.join(toolsRoot, 'remove-2k26-attire-entry.js'));

function realTable(relative) {
  const extracted = path.join(extractedRoot, relative);
  if (fs.existsSync(extracted)) return extracted;
  const skeleton = path.join(skeletonRoot, relative);
  if (fs.existsSync(skeleton)) return skeleton;
  throw new Error(`No real fixture for ${relative}`);
}

const mappingPath = realTable('Characters/CharacterMapping.jsfb');
const profilePath = realTable('Roster/CharProfileTable.jsfb');
const facePath = realTable('Roster/FaceTextures.jsfb');
const profileProPath = realTable('Roster/CharProfilePro.jsfb');

function digest(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

const FIXTURES = Object.fromEntries([
  ['Characters/CharacterMapping.jsfb', mappingPath],
  ['Roster/CharProfileTable.jsfb', profilePath],
  ['Roster/FaceTextures.jsfb', facePath],
  ['Roster/CharProfilePro.jsfb', profileProPath]
].map(([relative, file]) => [relative, digest(fs.readFileSync(file))]));

function assertFixturesUnchanged() {
  for (const [relative, expected] of Object.entries(FIXTURES)) {
    assert.strictEqual(digest(fs.readFileSync(realTable(relative))), expected, `repository fixture ${relative} must stay byte-identical`);
  }
}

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
  rows.forEach((row, index) => {
    const vtable = cursor;
    const table = vtable + 12;
    result.writeUInt16LE(12, vtable);
    result.writeUInt16LE(16, vtable + 2);
    [4, 8, 10, 12].forEach((value, position) => result.writeUInt16LE(value, vtable + 4 + position * 2));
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-slot-delete-'));
  fs.mkdirSync(path.join(dir, 'Characters'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'Roster'), { recursive: true });
  fs.copyFileSync(mappingPath, path.join(dir, 'Characters', 'CharacterMapping.jsfb'));
  fs.copyFileSync(profilePath, path.join(dir, 'Roster', 'CharProfileTable.jsfb'));
  fs.copyFileSync(facePath, path.join(dir, 'Roster', 'FaceTextures.jsfb'));
  fs.copyFileSync(profileProPath, path.join(dir, 'Roster', 'CharProfilePro.jsfb'));
  const mapping = fs.readFileSync(path.join(dir, 'Characters', 'CharacterMapping.jsfb'));
  const wrestlerId = options.wrestlerId === undefined ? 100 : options.wrestlerId;
  const rows = mappingWriter.readRows(mapping);
  const target = rows.find((row) => row.wrestlerId === wrestlerId && (row.fields.attireNum ?? 0) === 0);
  assert.ok(target, `fixture wrestler ${wrestlerId} needs a default mapping row`);
  const other = rows.find((row) => row.wrestlerId === 103 && (row.fields.attireNum ?? 0) === 0);
  assert.ok(other, 'fixture wrestler 103 needs a default mapping row');
  const costumes = options.costumes || [
    { linkId: target.fields.newUnk2 >>> 0, rosterId: wrestlerId, attireNum: 0 },
    { linkId: other.fields.newUnk2 >>> 0, rosterId: 103, attireNum: 0 }
  ];
  fs.writeFileSync(path.join(dir, 'Characters', 'CostumesTable.jsfb'), costumeTable(costumes));
  return { dir, wrestlerId, linkId: target.fields.newUnk2 >>> 0 };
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

function projectHashes(dir) {
  const files = [
    'Characters/CharacterMapping.jsfb',
    'Characters/CostumesTable.jsfb',
    'Roster/CharProfileTable.jsfb',
    'Roster/FaceTextures.jsfb',
    'Roster/CharProfilePro.jsfb'
  ];
  return Object.fromEntries(files.map((relative) => [relative, digest(fs.readFileSync(path.join(dir, relative)))]));
}

function readRows(dir, relative) {
  return fs.readFileSync(path.join(dir, relative));
}

test('deleting a single-attire slot removes every provably linked row and reopens from disk', () => {
  const fixture = project({ wrestlerId: 100 });
  const svc = service(fixture.dir);
  const before = {
    mapping: mappingWriter.readRows(readRows(fixture.dir, 'Characters/CharacterMapping.jsfb')),
    profiles: remover.readProfileSlotRows(readRows(fixture.dir, 'Roster/CharProfileTable.jsfb')),
    costumes: costumeWriter.readRows(readRows(fixture.dir, 'Characters/CostumesTable.jsfb')),
    faces: remover.readFaceTextureSlotRows(readRows(fixture.dir, 'Roster/FaceTextures.jsfb')),
    pro: remover.readProfileProSlotRows(readRows(fixture.dir, 'Roster/CharProfilePro.jsfb'))
  };

  const result = svc.deleteWrestlerSlot(fixture.dir, { wrestlerId: 100, expectedWrestlerId: 100 });
  assert.strictEqual(result.committed, true);
  assert.strictEqual(result.deletion.wrestlerId, 100);
  assert.strictEqual(result.deletion.removeAll, false);
  assert.deepStrictEqual(result.deletion.attires, [{ attireNum: 0, linkId: fixture.linkId }]);
  assert.deepStrictEqual(result.deletion.removed, {
    charmapping: true, charprofiletable: true, costumes: true, facetextures: true, charprofilepro: true, sdbChanged: false
  });
  assert.ok(fs.existsSync(result.backupDir), 'the transaction backup directory exists');
  const journal = JSON.parse(fs.readFileSync(result.journalFile, 'utf8'));
  assert.strictEqual(journal.state, 'committed');
  assert.strictEqual(journal.operation.operation, 'delete-wrestler-slot');
  for (const entry of journal.entries) {
    assert.strictEqual(digest(fs.readFileSync(entry.backup)), entry.before, `${entry.key} backup must match the pre-write file`);
  }
  assert.strictEqual(result.tables.charmapping.rowsRemoved, 1);
  assert.strictEqual(result.tables.charprofiletable.rowsRemoved, 1);
  assert.strictEqual(result.tables.costumes.rowsRemoved, 1);
  assert.strictEqual(result.tables.facetextures.rowsRemoved, 1);
  assert.strictEqual(result.tables.charprofilepro.rowsRemoved, 1);

  const mapping = mappingWriter.readRows(readRows(fixture.dir, 'Characters/CharacterMapping.jsfb'));
  assert.strictEqual(mapping.some((row) => row.wrestlerId === 100), false);
  assert.strictEqual(mapping.length, before.mapping.length - 1);
  assert.strictEqual(mapping.some((row) => row.wrestlerId === 103), true, 'another wrestler is retained');

  const profiles = remover.readProfileSlotRows(readRows(fixture.dir, 'Roster/CharProfileTable.jsfb'));
  assert.strictEqual(profiles.some((row) => row.wrestlerId === 100), false);
  assert.strictEqual(profiles.length, before.profiles.length - 1);

  const costumes = costumeWriter.readRows(readRows(fixture.dir, 'Characters/CostumesTable.jsfb'));
  assert.strictEqual(costumes.some((row) => row.wrestlerId === 100), false);
  assert.strictEqual(costumes.some((row) => row.wrestlerId === 103), true);
  assert.strictEqual(costumes.length, before.costumes.length - 1);

  const faces = remover.readFaceTextureSlotRows(readRows(fixture.dir, 'Roster/FaceTextures.jsfb'));
  assert.strictEqual(faces.some((row) => row.wrestlerId === 100), false);
  assert.strictEqual(faces.length, before.faces.length - 1);

  const pro = remover.readProfileProSlotRows(readRows(fixture.dir, 'Roster/CharProfilePro.jsfb'));
  assert.strictEqual(pro.some((row) => row.field0 === 100 || row.mirroredId === 100), false);
  assert.strictEqual(pro.length, before.pro.length - 1);

  assert.strictEqual(fs.existsSync(path.join(fixture.dir, 'Sdb', 'ENG.sdb')), false, 'the shared SDB is neither created nor required');
  assertFixturesUnchanged();
});

test('a multi-attire slot is refused unless every attire is included, then removeAll deletes the whole slot', () => {
  const fixture = project({ wrestlerId: 101 });
  const svc = service(fixture.dir);
  const hashesBefore = projectHashes(fixture.dir);

  assert.throws(
    () => svc.deleteWrestlerSlot(fixture.dir, { wrestlerId: 101, expectedWrestlerId: 101 }),
    /still has 2 attires/
  );
  assert.deepStrictEqual(projectHashes(fixture.dir), hashesBefore, 'a refused multi-attire delete writes nothing');

  assert.throws(
    () => svc.deleteWrestlerSlot(fixture.dir, { wrestlerId: 101, expectedWrestlerId: 101, removeAll: 'true' }),
    /still has 2 attires/,
    'only a boolean true enables removeAll'
  );
  assert.deepStrictEqual(projectHashes(fixture.dir), hashesBefore);

  const result = svc.deleteWrestlerSlot(fixture.dir, { wrestlerId: 101, expectedWrestlerId: 101, removeAll: true });
  assert.strictEqual(result.committed, true);
  assert.strictEqual(result.deletion.attires.length, 2);
  assert.strictEqual(result.tables.charmapping.rowsRemoved, 2);
  assert.strictEqual(mappingWriter.readRows(readRows(fixture.dir, 'Characters/CharacterMapping.jsfb')).some((row) => row.wrestlerId === 101), false);
  assert.strictEqual(remover.readProfileSlotRows(readRows(fixture.dir, 'Roster/CharProfileTable.jsfb')).some((row) => row.wrestlerId === 101), false);
  assert.strictEqual(remover.readFaceTextureSlotRows(readRows(fixture.dir, 'Roster/FaceTextures.jsfb')).some((row) => row.wrestlerId === 101), false);
  assert.strictEqual(remover.readProfileProSlotRows(readRows(fixture.dir, 'Roster/CharProfilePro.jsfb')).some((row) => row.mirroredId === 101), false);
  assertFixturesUnchanged();
});

test('a mismatched, missing or protected expected ID refuses before any write', () => {
  const fixture = project({ wrestlerId: 100 });
  const svc = service(fixture.dir);
  const hashesBefore = projectHashes(fixture.dir);

  assert.throws(
    () => svc.deleteWrestlerSlot(fixture.dir, { wrestlerId: 100, expectedWrestlerId: 101 }),
    /does not match the requested slot/
  );
  assert.throws(
    () => svc.deleteWrestlerSlot(fixture.dir, { wrestlerId: 100 }),
    /requires the exact wrestler ID/
  );
  assert.throws(
    () => svc.deleteWrestlerSlot(fixture.dir, { wrestlerId: 99, expectedWrestlerId: 99 }),
    /protected\/default slot/
  );
  assert.throws(
    () => svc.deleteWrestlerSlot(fixture.dir, { wrestlerId: 65535, expectedWrestlerId: 65535 }),
    /0xFFFF unassigned\/default sentinel/
  );
  assert.throws(
    () => svc.deleteWrestlerSlot(fixture.dir, { wrestlerId: 104, expectedWrestlerId: 104 }),
    /no CharacterMapping row/
  );
  assert.deepStrictEqual(projectHashes(fixture.dir), hashesBefore, 'every refusal leaves all five tables byte-identical');
  assertFixturesUnchanged();
});

test('a profile-attire link that does not match the mapping rows refuses the whole delete', () => {
  const fixture = project({ wrestlerId: 100 });
  const svc = service(fixture.dir);
  const profileFile = path.join(fixture.dir, 'Roster', 'CharProfileTable.jsfb');
  const buffer = fs.readFileSync(profileFile);
  const selected = profileWriter.profiles(buffer).find((row) => row.id === 100);
  assert.ok(selected, 'fixture wrestler 100 has a profile');
  const attireAt = selected.attireVector.tables[0];
  const attires = lib.tableAt(buffer, attireAt);
  const linkField = lib.fieldByIndex(attires, 5);
  assert.ok(linkField && linkField.size >= 4);
  const tampered = Buffer.from(buffer);
  tampered.writeUInt32LE((buffer.readUInt32LE(linkField.at) + 1) >>> 0, linkField.at);
  fs.writeFileSync(profileFile, tampered);
  const hashesBefore = projectHashes(fixture.dir);

  assert.throws(
    () => svc.deleteWrestlerSlot(fixture.dir, { wrestlerId: 100, expectedWrestlerId: 100 }),
    /do not match its CharacterMapping links/
  );
  assert.deepStrictEqual(projectHashes(fixture.dir), hashesBefore, 'a link mismatch writes nothing to any table');
  assertFixturesUnchanged();
});

test('an unprovable CostumesTable row for the same wrestler refuses the whole delete', () => {
  const fixture = project({ wrestlerId: 100 });
  const svc = service(fixture.dir);
  const costumesFile = path.join(fixture.dir, 'Characters', 'CostumesTable.jsfb');
  fs.writeFileSync(costumesFile, costumeWriter.appendCostumeEntry(fs.readFileSync(costumesFile), {
    linkId: 0xDEADBEEF, wrestlerId: 100, attireNum: 3
  }));
  const hashesBefore = projectHashes(fixture.dir);

  assert.throws(
    () => svc.deleteWrestlerSlot(fixture.dir, { wrestlerId: 100, expectedWrestlerId: 100 }),
    /cannot be proven to belong/
  );
  assert.deepStrictEqual(projectHashes(fixture.dir), hashesBefore);
  assertFixturesUnchanged();
});

test('an existing CostumesTable with no row for the wrestler is left untouched', () => {
  const fixture = project({ wrestlerId: 100 });
  const svc = service(fixture.dir);
  const costumesFile = path.join(fixture.dir, 'Characters', 'CostumesTable.jsfb');
  const mapping = mappingWriter.readRows(readRows(fixture.dir, 'Characters/CharacterMapping.jsfb'));
  const other = mapping.find((row) => row.wrestlerId === 103 && (row.fields.attireNum ?? 0) === 0);
  fs.writeFileSync(costumesFile, costumeTable([{ linkId: other.fields.newUnk2 >>> 0, rosterId: 103, attireNum: 0 }]));
  const costumesBefore = digest(fs.readFileSync(costumesFile));

  const result = svc.deleteWrestlerSlot(fixture.dir, { wrestlerId: 100, expectedWrestlerId: 100 });
  assert.strictEqual(result.committed, true);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(result.tables, 'costumes'), false, 'the costume table is not part of the transaction');
  assert.strictEqual(digest(fs.readFileSync(costumesFile)), costumesBefore, 'an unrelated CostumesTable stays byte-identical');
  assertFixturesUnchanged();
});

test('a missing linked profile table refuses before the mapping row is touched', () => {
  const fixture = project({ wrestlerId: 100 });
  const svc = service(fixture.dir);
  fs.rmSync(path.join(fixture.dir, 'Roster', 'CharProfileTable.jsfb'));
  const mappingBefore = digest(readRows(fixture.dir, 'Characters/CharacterMapping.jsfb'));
  assert.throws(
    () => svc.deleteWrestlerSlot(fixture.dir, { wrestlerId: 100, expectedWrestlerId: 100 }),
    /CharProfileTable\.jsfb is missing/
  );
  assert.strictEqual(digest(readRows(fixture.dir, 'Characters/CharacterMapping.jsfb')), mappingBefore);
  assertFixturesUnchanged();
});
