'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readSdbRecords } = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'sdb-read.js'));
const { transform: transformSdb26 } = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'sdb-2k26.js'));

const { createRosterEditorService } = require('./roster-editor-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const skeleton = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe');
const TABLES = [
  'Arena/ArenaData.jsfb',
  'Characters/CharacterMapping.jsfb',
  'Roster/CharProfileTable.jsfb',
  'Roster/CharProfilePro.jsfb',
  'Roster/FaceTextures.jsfb',
  'Stable/TeamsTable.jsfb'
];
const SUPPORT_FILES = ['Sdb/ENG.sdb'];

function tinySdb(id, label = 'Base Arena') {
  const text = Buffer.from(label, 'utf8');
  const poolOffset = 20;
  const result = Buffer.alloc(poolOffset + text.length + 1);
  result.writeUInt32LE(256, 0);
  result.writeUInt32LE(1, 4);
  result.writeUInt32LE(poolOffset, 8);
  result.writeUInt32LE(text.length, 12);
  result.writeUInt32LE(id >>> 0, 16);
  transformSdb26(text, poolOffset).copy(result, poolOffset);
  return result;
}

function tinyCostumesTable(rows) {
  const recordBytes = rows.reduce((sum, row) => sum + 12 + (row.attireNum === null ? 12 : 16), 0);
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
    const objectBytes = row.attireNum === null ? 12 : 16;
    const vtable = cursor;
    const table = vtable + 12;
    result.writeUInt16LE(12, vtable);
    result.writeUInt16LE(objectBytes, vtable + 2);
    result.writeUInt16LE(4, vtable + 4);
    result.writeUInt16LE(8, vtable + 6);
    result.writeUInt16LE(row.attireNum === null ? 0 : 10, vtable + 8);
    result.writeUInt16LE(row.unk1 === null ? 0 : (row.attireNum === null ? 10 : 12), vtable + 10);
    result.writeInt32LE(table - vtable, table);
    result.writeUInt32LE(row.linkId >>> 0, table + 4);
    result.writeUInt16LE(row.rosterId, table + 8);
    if (row.attireNum !== null) result.writeUInt16LE(row.attireNum, table + 10);
    if (row.unk1 !== null) result.writeUInt8(row.unk1, table + (row.attireNum === null ? 10 : 12));
    const slot = vector + 4 + index * 4;
    result.writeUInt32LE(table - slot, slot);
    cursor = table + objectBytes;
  });
  return result;
}

function tinyCharacterMappingTable() {
  const result = Buffer.alloc(168);
  result.writeUInt32LE(20, 0);
  result.write('Char', 4, 'ascii');
  result.writeUInt16LE(6, 12); result.writeUInt16LE(8, 14); result.writeUInt16LE(4, 16);
  result.writeInt32LE(8, 20); result.writeUInt32LE(12, 24);
  result.writeUInt32LE(1, 36); result.writeUInt32LE(40, 40);
  [4, 8, 12, 16, 24, 32, 40, 48, 56, 64, 72, 73, 80].forEach((offset, index) => result.writeUInt16LE(offset, 52 + index * 2));
  result.writeUInt16LE(30, 48); result.writeUInt16LE(88, 50); result.writeInt32LE(32, 80);
  result.writeUInt16LE(100, 84); result.writeUInt32LE(1234, 88); result.writeUInt8(3, 92);
  for (let index = 0; index < 7; index += 1) result.writeBigUInt64LE(BigInt(0x1000 + index), 96 + index * 8);
  result.writeUInt8(1, 152); result.writeUInt8(2, 153); result.writeBigUInt64LE(0x2000n, 160);
  return result;
}

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-editor-'));
  for (const relative of TABLES) {
    const target = path.join(dir, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(skeleton, relative), target);
  }
  for (const relative of SUPPORT_FILES) {
    const target = path.join(dir, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const arena = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'append_2k26_arena_entry.js'));
    const graph = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'jsfb-append-lib.js'));
    const arenaBuffer = fs.readFileSync(path.join(dir, 'Arena/ArenaData.jsfb'));
    const row = arena.findById(arenaBuffer, arena.locateRecords(arenaBuffer), 23);
    const nameField = graph.fieldByIndex(graph.tableAt(arenaBuffer, row.table), 0);
    const nameId = arenaBuffer.readUInt32LE(nameField.at) >>> 0;
    fs.writeFileSync(target, tinySdb(nameId));
  }
  return dir;
}

function service(root, sharedRoot = root) {
  return createRosterEditorService({
    appRoot,
    bundledToolPath: (...parts) => path.join(appRoot, 'tools', ...parts),
    sharedSdbService: {
      getEngSdbPath: () => path.join(sharedRoot, 'Sdb', 'ENG.sdb'),
      getState: () => ({ exists: fs.existsSync(path.join(sharedRoot, 'Sdb', 'ENG.sdb')), engSdb: path.join(sharedRoot, 'Sdb', 'ENG.sdb'), modsGoHere: sharedRoot })
    }
  });
}

test('roster editor reports the supported tables in a project', () => {
  const root = fixture();
  const status = service(root).status(root);
  assert.strictEqual(status.tables.charmapping.count > 0, true);
  assert.strictEqual(status.tables.arena.count, 200);
  assert.strictEqual(status.tables.charmapping.rosterSlots.length, status.tables.charmapping.count);
  assert.strictEqual(status.tables.charmapping.rosterSlots.length >= status.tables.charmapping.ids.length, true);
  assert.strictEqual(status.tables.charprofiletable.count > 0, true);
  assert.strictEqual(status.tables.charprofilepro.count > 0, true);
  assert.strictEqual(status.tables.facetextures.count > 0, true);
  assert.strictEqual(status.tables.teams.count > 0, true);
});

test('roster editor lists measured CostumesTable fields by wrestler without inventing missing optional values', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-attire-inventory-'));
  fs.mkdirSync(path.join(root, 'Roster'), { recursive: true });
  fs.copyFileSync(path.join(skeleton, 'Roster/CharProfileTable.jsfb'), path.join(root, 'Roster/CharProfileTable.jsfb'));
  fs.mkdirSync(path.join(root, 'Characters'), { recursive: true });
  fs.writeFileSync(path.join(root, 'Characters/CostumesTable.jsfb'), tinyCostumesTable([
    { linkId: 0x12345678, rosterId: 123, attireNum: null, unk1: 1 },
    { linkId: 0x90abcdef, rosterId: 123, attireNum: 4, unk1: null },
    { linkId: 0x0badcafe, rosterId: 124, attireNum: 2, unk1: 1 }
  ]));

  const result = service(root).status(root).attires;
  assert.strictEqual(result.exists, true);
  assert.strictEqual(result.count, 3);
  assert.strictEqual(result.unreadableRows, 0);
  assert.deepStrictEqual(result.entries.filter((row) => row.rosterId === 123).map((row) => ({
    row: row.row, linkId: row.linkId, rosterId: row.rosterId, attireNum: row.attireNum, unk1: row.unk1
  })), [
    { row: 0, linkId: 0x12345678, rosterId: 123, attireNum: null, unk1: 1 },
    { row: 1, linkId: 0x90abcdef, rosterId: 123, attireNum: 4, unk1: null }
  ]);
});

test('roster editor exposes and saves a selected CharacterMapping row with an external backup', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-charmap-edit-'));
  const file = path.join(root, 'Characters', 'CharacterMapping.jsfb');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, tinyCharacterMappingTable());
  const svc = service(root);
  const loaded = svc.status(root).tables.charmapping.entries;
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].wrestlerId, 100);
  assert.equal(loaded[0].fields.attireNum, 3);
  const result = svc.applyCharacterMappingEdit(root, {
    rowIndex: 0,
    expectedWrestlerId: 100,
    values: { wrestlerId: '100', attireNum: '7', characterFolderHash: '0xABCDEF0123456789' }
  });
  assert.ok(fs.existsSync(result.operation.backup));
  const writer = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'append-2k26-character-mapping-entry.js'));
  const after = writer.readRows(fs.readFileSync(file));
  assert.equal(after[0].fields.attireNum, 7);
  assert.equal(after[0].fields.characterFolderHash, '12379813738877118345');
  assert.equal(result.operation.profileTableChanged, false);
  const created = svc.applyCharacterMappingNew(root, {
    templateRowIndex: 0,
    newId: 101,
    values: after[0].fields
  });
  assert.ok(fs.existsSync(created.operation.backup));
  assert.equal(svc.status(root).tables.charmapping.entries.length, 2);
  assert.equal(svc.status(root).tables.charmapping.entries[1].wrestlerId, 101);
  assert.equal(created.operation.profileTableChanged, false);
});

test('roster editor replaces the selected CharacterMapping wrestler ID only, with an external backup', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-charmap-replace-'));
  const file = path.join(root, 'Characters', 'CharacterMapping.jsfb');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, tinyCharacterMappingTable());
  const svc = service(root);
  const writer = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'append-2k26-character-mapping-entry.js'));
  const graph = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'jsfb-append-lib.js'));
  const crypto = require('crypto');
  svc.applyCharacterMappingNew(root, { templateRowIndex: 0, newId: 101, values: {} });
  const before = fs.readFileSync(file);
  const beforeRows = writer.readRows(before);
  assert.strictEqual(beforeRows.length, 2);

  const result = svc.applyCharacterMappingEdit(root, {
    operation: 'replace-wrestler-id',
    rowIndex: 1,
    expectedWrestlerId: 101,
    newWrestlerId: 15000
  });

  assert.strictEqual(result.operation.action, 'charmapping-replace-id');
  assert.strictEqual(result.operation.rowIndex, 1);
  assert.strictEqual(result.operation.previousWrestlerId, 101);
  assert.strictEqual(result.operation.wrestlerId, 15000);
  assert.strictEqual(result.operation.otherFieldsUnchanged, true);
  assert.strictEqual(result.operation.otherRowsUnchanged, true);
  assert.strictEqual(result.operation.profileTableChanged, false);
  assert.strictEqual(result.operation.movesetTableChanged, false);
  assert.strictEqual(result.operation.faceTableChanged, false);
  assert.strictEqual(result.operation.attireTableChanged, false);
  assert.strictEqual(result.operation.sdbChanged, false);
  assert.ok(fs.existsSync(result.operation.backup), 'an external backup exists');
  assert.deepStrictEqual(fs.readFileSync(result.operation.backup), before, 'the backup is the pre-write file');
  assert.strictEqual(result.operation.beforeSha256, crypto.createHash('sha256').update(before).digest('hex').toUpperCase());
  assert.strictEqual(result.operation.bytesBefore, before.length);
  assert.notStrictEqual(result.operation.beforeSha256, result.operation.afterSha256);

  const after = fs.readFileSync(file);
  assert.strictEqual(result.operation.afterSha256, crypto.createHash('sha256').update(after).digest('hex').toUpperCase());
  assert.strictEqual(result.operation.bytesAfter, after.length);
  const afterRows = writer.readRows(after);
  assert.strictEqual(afterRows.length, 2);
  assert.strictEqual(afterRows[0].wrestlerId, 100);
  assert.strictEqual(afterRows[1].wrestlerId, 15000);
  for (const key of Object.keys(beforeRows[1].fields)) {
    if (key === 'wrestlerId') continue;
    assert.strictEqual(afterRows[1].fields[key], beforeRows[1].fields[key], `field ${key} changed`);
  }
  const beforeVector = writer.locateRecords(before);
  const afterVector = writer.locateRecords(after);
  const beforeRow = graph.tableAt(before, beforeVector.tables[0]);
  const afterRow = graph.tableAt(after, afterVector.tables[0]);
  assert.ok(before.subarray(beforeRow.table, beforeRow.table + beforeRow.osize)
    .equals(after.subarray(afterRow.table, afterRow.table + afterRow.osize)), 'unrelated row 0 changed');
  assert.strictEqual(svc.status(root).tables.charmapping.entries[1].wrestlerId, 15000);
});

test('roster editor refuses duplicate and stale CharacterMapping ID replacements without writing', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-charmap-replace-refuse-'));
  const file = path.join(root, 'Characters', 'CharacterMapping.jsfb');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, tinyCharacterMappingTable());
  const svc = service(root);
  svc.applyCharacterMappingNew(root, { templateRowIndex: 0, newId: 101, values: {} });
  const before = fs.readFileSync(file);

  assert.throws(() => svc.applyCharacterMappingReplaceId(root, {
    rowIndex: 1, expectedWrestlerId: 101, newWrestlerId: 100
  }), /already exists in row 0; row 1 was not changed/);
  assert.deepStrictEqual(fs.readFileSync(file), before, 'duplicate refusal writes nothing');

  assert.throws(() => svc.applyCharacterMappingReplaceId(root, {
    rowIndex: 1, expectedWrestlerId: 100, newWrestlerId: 15001
  }), /now holds wrestler ID 101, not 100/);
  assert.deepStrictEqual(fs.readFileSync(file), before, 'stale refusal writes nothing');

  assert.throws(() => svc.applyCharacterMappingReplaceId(root, { rowIndex: 1, newWrestlerId: 15001 }), /currently shown/);
  assert.deepStrictEqual(fs.readFileSync(file), before);
  assert.strictEqual(svc.status(root).tables.charmapping.entries.length, 2);
});

test('roster editor creates a new arena ID and linked English SDB name with backups', () => {
  const root = fixture();
  const sharedRoot = fixture();
  const localSdbBefore = fs.readFileSync(path.join(root, 'Sdb/ENG.sdb'));
  const svc = service(root, sharedRoot);
  const before = svc.status(root).tables.arena;
  assert.throws(() => svc.apply(root, 'arena', { templateId: 23, newId: 199 }), /new arena name is also added/);
  const result = svc.applyArenaSlot(root, { templateId: 23, newId: 200, name: 'Aurora Test Arena' });
  assert.strictEqual(result.arenaId, 200);
  assert.strictEqual(result.name, 'Aurora Test Arena');
  assert.strictEqual(result.operations.length, 2);
  for (const operation of result.operations) {
    assert.ok(fs.existsSync(operation.backup));
    assert.notStrictEqual(operation.beforeSha256, operation.afterSha256);
  }
  const after = svc.status(root).tables.arena;
  assert.strictEqual(after.count, before.count + 1);
  assert.strictEqual(after.ids.includes(200), true);
  const arenaFile = fs.readFileSync(path.join(root, 'Arena/ArenaData.jsfb'));
  const arena = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'append_2k26_arena_entry.js'));
  const vector = arena.locateRecords(arenaFile);
  const created = arena.findById(arenaFile, vector, 200);
  const graph = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'jsfb-append-lib.js'));
  const field0 = graph.fieldByIndex(graph.tableAt(arenaFile, created.table), 0);
  const linkedNameId = arenaFile.readUInt32LE(field0.at) >>> 0;
  assert.strictEqual(linkedNameId, result.nameId);
  assert.ok(readSdbRecords(fs.readFileSync(path.join(sharedRoot, 'Sdb/ENG.sdb'))).some((row) => row.id === linkedNameId && row.text === 'Aurora Test Arena'));
  assert.deepEqual(fs.readFileSync(path.join(root, 'Sdb/ENG.sdb')), localSdbBefore, 'the selected mod folder copy is left untouched');
  assert.throws(() => svc.applyArenaSlot(root, { templateId: 23, newId: 200, name: 'Duplicate slot' }), /already exists/);
});

test('roster editor renames only the selected arena name link and preserves old SDB text', () => {
  const root = fixture();
  const sharedRoot = fixture();
  const svc = service(root, sharedRoot);
  const arena = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'append_2k26_arena_entry.js'));
  const graph = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'jsfb-append-lib.js'));
  const arenaPath = path.join(root, 'Arena/ArenaData.jsfb');
  const sdbPath = path.join(sharedRoot, 'Sdb/ENG.sdb');
  const arenaBefore = fs.readFileSync(arenaPath);
  const sdbBefore = fs.readFileSync(sdbPath);
  const vectorBefore = arena.locateRecords(arenaBefore);
  const rowBefore = arena.findById(arenaBefore, vectorBefore, 23);
  const field0Before = graph.fieldByIndex(graph.tableAt(arenaBefore, rowBefore.table), 0);
  const oldNameId = arenaBefore.readUInt32LE(field0Before.at) >>> 0;
  const result = svc.applyArenaRename(root, { arenaId: 23, name: 'Renamed Test Arena' });

  assert.strictEqual(result.arenaId, 23);
  assert.strictEqual(result.previousNameId, oldNameId);
  assert.notStrictEqual(result.nameId, oldNameId);
  assert.strictEqual(result.operations.length, 2);
  for (const operation of result.operations) {
    assert.ok(fs.existsSync(operation.backup));
    assert.notStrictEqual(operation.beforeSha256, operation.afterSha256);
  }

  const arenaAfter = fs.readFileSync(arenaPath);
  const vectorAfter = arena.locateRecords(arenaAfter);
  const rowAfter = arena.findById(arenaAfter, vectorAfter, 23);
  const field0After = graph.fieldByIndex(graph.tableAt(arenaAfter, rowAfter.table), 0);
  assert.strictEqual(field0After.at, field0Before.at);
  assert.strictEqual(arenaAfter.readUInt32LE(field0After.at) >>> 0, result.nameId);
  assert.ok(arenaBefore.subarray(0, field0Before.at).equals(arenaAfter.subarray(0, field0After.at)));
  assert.ok(arenaBefore.subarray(field0Before.at + 4).equals(arenaAfter.subarray(field0After.at + 4)));
  const names = readSdbRecords(fs.readFileSync(sdbPath));
  assert.ok(names.some((row) => row.id === oldNameId && row.text === 'Base Arena'));
  assert.ok(names.some((row) => row.id === result.nameId && row.text === 'Renamed Test Arena'));
  assert.strictEqual(readSdbRecords(sdbBefore).length + 1, names.length);
  assert.throws(() => svc.applyArenaRename(root, { arenaId: 65535, name: 'Missing Arena' }), /was not found/);
});

test('roster editor creates a wrestler slot with profile and face rows', () => {
  const root = fixture();
  const svc = service(root);
  const before = svc.status(root);
  const result = svc.applyWrestlerSlot(root, {
    newId: 15000,
    templateId: 100,
    profileTable: true,
    profilePro: true,
    faceTexture: true
  });
  assert.strictEqual(result.operations.length, 4);
  for (const operation of result.operations) {
    assert.ok(fs.existsSync(operation.backup));
    assert.notStrictEqual(operation.beforeSha256, operation.afterSha256);
  }
  const after = svc.status(root);
  assert.strictEqual(after.tables.charmapping.count, before.tables.charmapping.count + 1);
  assert.strictEqual(after.tables.charprofiletable.count, before.tables.charprofiletable.count + 1);
  assert.strictEqual(after.tables.charprofilepro.count, before.tables.charprofilepro.count + 1);
  assert.strictEqual(after.tables.facetextures.count, before.tables.facetextures.count + 1);
});

test('slot template choices refuse missing entrance/victory data before writing',()=>{
  const root=fixture(),svc=service(root),before=fs.readFileSync(path.join(root,'Characters/CharacterMapping.jsfb'));
  assert.throws(()=>svc.applyWrestlerSlot(root,{newId:15001,templateId:100,profileTable:true,entranceTemplateId:101,victoryTemplateId:101}),/entrance template table is missing/);
  assert.deepStrictEqual(fs.readFileSync(path.join(root,'Characters/CharacterMapping.jsfb')),before);
});

test('roster editor applies character profile tables as one batch', () => {
  const root = fixture();
  const result = service(root).applyCharacterDetails(root, {
    newCharId: 15010,
    templateCharId: 65529,
    profileTable: true,
    profilePro: true
  });
  assert.strictEqual(result.operations.length, 2);
  assert.deepStrictEqual(result.operations.map((operation) => operation.action), ['charprofiletable', 'charprofilepro']);
});

test('roster editor appends a team row and preserves a backup', () => {
  const root = fixture();
  const svc = service(root);
  const before = svc.status(root).tables.teams.count;
  const result = svc.apply(root, 'teams', { templateTeamId: 100, newTeamId: 15020 });
  assert.strictEqual(result.operation.bytesAfter > result.operation.bytesBefore, true);
  assert.ok(fs.existsSync(result.operation.backup));
  assert.strictEqual(svc.status(root).tables.teams.count, before + 1);
});

test('roster editor refuses duplicate IDs', () => {
  const root = fixture();
  assert.throws(() => service(root).apply(root, 'teams', { templateTeamId: 100, newTeamId: 100 }), /already exists/);
});

// --- Readable slot names (shared ENG.sdb + CharProfileTable field 7) ---

const lib = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'jsfb-append-lib.js'));
const profileLinks = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'profile-template-links-2k26.js'));
const { appendSdbStrings } = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'append_2k26_sdb_string.js'));

function cryptoHash(buffer) {
  return require('node:crypto').createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

function profileNameRows(buffer) {
  const { root } = lib.readHeader(buffer, 'Char');
  const vector = lib.readVector(buffer, lib.followChain(buffer, root, [0]));
  const rows = [];
  for (let index = 0; index < vector.count; index += 1) {
    const table = vector.tables[index];
    if (table === null) continue;
    const outer = lib.tableAt(buffer, table);
    if (!outer) continue;
    const idField = lib.fieldByIndex(outer, 0);
    const childField = lib.fieldByIndex(outer, 1);
    if (!idField || idField.size < 2 || !childField || childField.size < 4) continue;
    const child = lib.tableAt(buffer, childField.at + buffer.readUInt32LE(childField.at));
    if (!child) continue;
    const nameField = lib.fieldByIndex(child, 7);
    if (!nameField || nameField.size < 4) continue;
    rows.push({ wrestlerId: buffer.readUInt16LE(idField.at), nameId: buffer.readUInt32LE(nameField.at) >>> 0 });
  }
  return rows;
}

// Seed a synthetic shared English SDB with one string per measured profile
// name id so the template layout's field 7 can be proven by the service guard.
function seedProfileNames(root, sharedRoot) {
  const sdbPath = path.join(sharedRoot, 'Sdb', 'ENG.sdb');
  const existing = readSdbRecords(fs.readFileSync(sdbPath));
  const existingIds = new Set(existing.map((record) => record.id >>> 0));
  const ids = Array.from(new Set(profileNameRows(fs.readFileSync(path.join(root, 'Roster', 'CharProfileTable.jsfb'))).map((row) => row.nameId)));
  const entries = ids.filter((id) => !existingIds.has(id)).map((id) => ({ id, text: 'PROFILE NAME ' + id }));
  const after = appendSdbStrings(fs.readFileSync(sdbPath), entries).buffer;
  fs.writeFileSync(sdbPath, after);
  return { sdbPath, records: readSdbRecords(after) };
}

test('roster editor writes a readable wrestler name and reopens it from the profile row and shared SDB', () => {
  const root = fixture();
  const sharedRoot = fixture();
  const { sdbPath, records: seededRecords } = seedProfileNames(root, sharedRoot);
  const svc = service(root, sharedRoot);
  const mappingBefore = fs.readFileSync(path.join(root, 'Characters', 'CharacterMapping.jsfb'));
  const profileBefore = fs.readFileSync(path.join(root, 'Roster', 'CharProfileTable.jsfb'));
  const sdbBefore = fs.readFileSync(sdbPath);
  const beforeRows = profileNameRows(profileBefore);
  const templateNameId = beforeRows.find((row) => row.wrestlerId === 100).nameId;

  const result = svc.applyWrestlerSlot(root, { newId: 15000, templateId: 100, profileTable: true, name: 'AURORA TEST' });

  assert.strictEqual(result.name, 'AURORA TEST');
  assert.strictEqual(Number.isInteger(result.nameId), true);
  assert.strictEqual(seededRecords.some((record) => record.id === result.nameId), false, 'a fresh name id is allocated');
  assert.notStrictEqual(result.nameId, templateNameId);
  assert.strictEqual(result.nameReused, false);
  assert.strictEqual(result.profileNameLinked, true);
  assert.strictEqual(result.profileNameField, 7);
  const nameOperation = result.operations.find((operation) => operation.action === 'wrestler-slot-name');
  assert.ok(nameOperation, 'the shared SDB write is reported');
  assert.strictEqual(nameOperation.relativePath, 'Sdb/ENG.sdb');
  assert.ok(fs.existsSync(nameOperation.backup), 'the SDB is backed up before writing');
  assert.deepStrictEqual(fs.readFileSync(nameOperation.backup), sdbBefore, 'the SDB backup is the pre-write file');
  assert.strictEqual(nameOperation.beforeSha256, cryptoHash(sdbBefore));
  assert.ok(fs.existsSync(result.operations.find((operation) => operation.action === 'charprofiletable').backup));

  // The shared SDB reopened with the new string and every old string intact.
  const afterRecords = readSdbRecords(fs.readFileSync(sdbPath));
  assert.ok(afterRecords.some((row) => row.id === result.nameId && row.text === 'AURORA TEST'));
  assert.strictEqual(afterRecords.length, seededRecords.length + 1);
  for (const record of seededRecords) {
    assert.ok(afterRecords.some((row) => row.id === record.id && row.text === record.text), `SDB record ${record.id} changed`);
  }

  // The cloned profile row points at the new name id; every other profile row keeps its name id.
  const profileAfter = fs.readFileSync(path.join(root, 'Roster', 'CharProfileTable.jsfb'));
  const afterRows = profileNameRows(profileAfter);
  assert.strictEqual(afterRows.length, beforeRows.length + 1);
  assert.strictEqual(afterRows.find((row) => row.wrestlerId === 15000).nameId, result.nameId);
  for (const row of beforeRows) {
    assert.strictEqual(afterRows.find((item) => item.wrestlerId === row.wrestlerId).nameId, row.nameId, `profile ${row.wrestlerId} changed its name id`);
  }
  assert.strictEqual(profileLinks.inspectProfileIdentity(profileAfter, 15000).nameId, result.nameId);
  assert.strictEqual(profileLinks.inspectProfileIdentity(profileAfter, 100).nameId, templateNameId);

  // CharacterMapping gained one row and kept every prior row unchanged.
  const mappingAfter = fs.readFileSync(path.join(root, 'Characters', 'CharacterMapping.jsfb'));
  const mappingWriter = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'append-2k26-character-mapping-entry.js'));
  const mappingBeforeRows = mappingWriter.readRows(mappingBefore);
  const mappingAfterRows = mappingWriter.readRows(mappingAfter);
  assert.strictEqual(mappingAfterRows.length, mappingBeforeRows.length + 1);
  assert.deepStrictEqual(mappingAfterRows.slice(0, -1), mappingBeforeRows);
  assert.strictEqual(mappingAfterRows.at(-1).wrestlerId, 15000);

  // The list shows the readable names and falls back to the ID when unresolved.
  const status = svc.status(root);
  assert.strictEqual(status.tables.charmapping.rosterNameSource, 'Roster/CharProfileTable.jsfb field 7 -> shared Sdb/ENG.sdb');
  assert.deepStrictEqual(status.tables.charmapping.rosterNames['100'], { nameId: templateNameId, name: 'PROFILE NAME ' + templateNameId });
  assert.deepStrictEqual(status.tables.charmapping.rosterNames['15000'], { nameId: result.nameId, name: 'AURORA TEST' });
  assert.strictEqual(status.tables.charmapping.entries.find((row) => row.wrestlerId === 15000).name, 'AURORA TEST');
  assert.ok(status.tables.charmapping.rosterNameCount >= 2);
});

test('roster editor refuses a slot name that already belongs to another wrestler and writes nothing', () => {
  const root = fixture();
  const sharedRoot = fixture();
  seedProfileNames(root, sharedRoot);
  const svc = service(root, sharedRoot);
  svc.applyWrestlerSlot(root, { newId: 15000, templateId: 100, profileTable: true, name: 'AURORA TEST' });
  const files = [
    path.join(root, 'Characters', 'CharacterMapping.jsfb'),
    path.join(root, 'Roster', 'CharProfileTable.jsfb'),
    path.join(sharedRoot, 'Sdb', 'ENG.sdb')
  ];
  const snapshot = files.map((file) => fs.readFileSync(file));

  assert.throws(
    () => svc.applyWrestlerSlot(root, { newId: 15001, templateId: 100, profileTable: true, name: 'AURORA TEST' }),
    /already belongs to wrestler 15000/
  );
  files.forEach((file, index) => assert.deepStrictEqual(fs.readFileSync(file), snapshot[index], `${path.basename(file)} was not written`));
  assert.strictEqual(svc.status(root).tables.charmapping.rosterSlots.includes(15001), false);
});

test('roster editor reuses an existing unowned name string instead of duplicating it', () => {
  const root = fixture();
  const sharedRoot = fixture();
  seedProfileNames(root, sharedRoot);
  const sdbPath = path.join(sharedRoot, 'Sdb', 'ENG.sdb');
  const freeId = 4000000000;
  fs.writeFileSync(sdbPath, appendSdbStrings(fs.readFileSync(sdbPath), [{ id: freeId, text: 'FREE NAME' }]).buffer);
  const svc = service(root, sharedRoot);
  const sdbBefore = fs.readFileSync(sdbPath);

  const result = svc.applyWrestlerSlot(root, { newId: 15002, templateId: 100, profileTable: true, name: 'FREE NAME' });

  assert.strictEqual(result.nameId, freeId);
  assert.strictEqual(result.nameReused, true);
  assert.strictEqual(result.operations.some((operation) => operation.action === 'wrestler-slot-name'), false);
  assert.deepStrictEqual(fs.readFileSync(sdbPath), sdbBefore, 'a reused name leaves the SDB bytes unchanged');
  assert.strictEqual(profileLinks.inspectProfileIdentity(fs.readFileSync(path.join(root, 'Roster', 'CharProfileTable.jsfb')), 15002).nameId, freeId);
});

test('roster editor refuses a readable slot name without the new profile row or the shared SDB', () => {
  const root = fixture();
  const mappingBefore = fs.readFileSync(path.join(root, 'Characters', 'CharacterMapping.jsfb'));
  const svc = service(root);
  assert.throws(
    () => svc.applyWrestlerSlot(root, { newId: 15003, templateId: 100, profileTable: false, name: 'NO PROFILE' }),
    /needs the new CharProfileTable row/
  );
  assert.deepStrictEqual(fs.readFileSync(path.join(root, 'Characters', 'CharacterMapping.jsfb')), mappingBefore);

  const unconfigured = createRosterEditorService({
    appRoot,
    bundledToolPath: (...parts) => path.join(appRoot, 'tools', ...parts),
    sharedSdbService: {
      getEngSdbPath: () => { throw new Error('Choose the shared ModsGoHere folder before editing English names.'); },
      getState: () => ({ exists: false, engSdb: '', modsGoHere: '' })
    }
  });
  assert.throws(
    () => unconfigured.applyWrestlerSlot(root, { newId: 15003, templateId: 100, profileTable: true, name: 'NO SDB' }),
    /Choose the shared ModsGoHere folder/
  );
  assert.deepStrictEqual(fs.readFileSync(path.join(root, 'Characters', 'CharacterMapping.jsfb')), mappingBefore);
  // Without a name the same project still clones the slot.
  const withoutName = unconfigured.applyWrestlerSlot(root, { newId: 15004, templateId: 100, profileTable: true });
  assert.strictEqual(withoutName.profileNameLinked, false);
  assert.strictEqual(withoutName.nameId, null);
});

test('roster editor lists slots without a configured SDB and reports the name error', () => {
  const root = fixture();
  const emptyShared = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-no-sdb-'));
  const svc = service(root, emptyShared);
  const status = svc.status(root);
  assert.ok(status.tables.charmapping.rosterSlots.length > 0);
  assert.deepStrictEqual(status.tables.charmapping.rosterNames, {});
  assert.match(status.tables.charmapping.rosterNameError, /shared ENG\.sdb is not configured/);
  assert.strictEqual(status.tables.charmapping.entries.every((row) => row.name === null), true);
});

