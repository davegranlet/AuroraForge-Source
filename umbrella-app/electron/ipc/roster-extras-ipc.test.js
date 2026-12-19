'use strict';

// Wiring test for the roster extras IPC module and preload bridge. The folder is
// supplied by the renderer, so each handler must validate it and the shared SDB
// setting must come from the same user-data config the main process uses.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ipc = require('./roster-extras-ipc');
const bridge = require('../preload/roster-extras-bridge');

const appRoot = path.join(__dirname, '..', '..', 'app');
const repositoryRoot = path.join(__dirname, '..', '..', '..');
const extractedRoot = path.join(repositoryRoot, 'animation', 'analysis', 'this-is-the-test-cak', 'extracted-root');
const skeletonRoot = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe');
const mappingWriter = require(path.join(repositoryRoot, 'animation', 'tools', 'append-2k26-character-mapping-entry.js'));
const profileWriter = require(path.join(repositoryRoot, 'animation', 'tools', 'append-2k26-profile-attire.js'));

function realTable(relative) {
  const extracted = path.join(extractedRoot, relative);
  if (fs.existsSync(extracted)) return extracted;
  return path.join(skeletonRoot, relative);
}

// Minimal valid CostumesTable: one default row with the measured four fields.
function oneRowCostumes(linkId, wrestlerId) {
  const result = Buffer.alloc(24 + 4 + 4 + 12 + 16);
  result.writeUInt32LE(16, 0);
  result.write('Cost', 4, 'ascii');
  result.writeUInt16LE(6, 8);
  result.writeUInt16LE(8, 10);
  result.writeUInt16LE(4, 12);
  result.writeInt32LE(8, 16);
  result.writeUInt32LE(4, 20);
  const vector = 24;
  result.writeUInt32LE(1, vector);
  const vtable = vector + 8;
  const table = vtable + 12;
  result.writeUInt16LE(12, vtable);
  result.writeUInt16LE(16, vtable + 2);
  [4, 8, 10, 12].forEach((value, index) => result.writeUInt16LE(value, vtable + 4 + index * 2));
  result.writeInt32LE(table - vtable, table);
  result.writeUInt32LE(linkId >>> 0, table + 4);
  result.writeUInt16LE(wrestlerId, table + 8);
  result.writeUInt16LE(0, table + 10);
  result.writeUInt8(1, table + 12);
  result.writeUInt32LE(table - (vector + 4), vector + 4);
  return result;
}

function register(userDataDir, projectRoot = '') {
  const channels = new Map();
  ipc.register((channel, handler) => {
    assert.strictEqual(channels.has(channel), false, `duplicate channel ${channel}`);
    channels.set(channel, handler);
  }, {
    app: { getPath: (name) => { assert.strictEqual(name, 'userData'); return userDataDir; } },
    dialog: {},
    fs,
    path,
    bundledToolPath: (...parts) => path.join(appRoot, 'tools', ...parts),
    modsDefaultPath: () => path.join(userDataDir, 'mods'),
    getRosterProjectRoot: () => projectRoot
  });
  return channels;
}

test('the preload bridge exposes every channel registered by the IPC module', () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-extras-ipc-'));
  const channels = register(userData);
  assert.strictEqual(bridge.name, 'rosterExtras');
  const expected = ['assignWrestlerSlot', 'duplicateAttire', 'removeAttire', 'deleteWrestlerSlot'];
  assert.deepStrictEqual(Object.keys(bridge.methods).sort(), expected.sort());
  for (const method of expected) {
    assert.ok(channels.has(bridge.methods[method]), `${method} channel is registered`);
    assert.match(bridge.methods[method], /^desktop:roster-extras-/);
  }
  assert.strictEqual(typeof ipc.register, 'function');
});

test('handlers use the main-process project root and reject a missing or invalid one', () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-extras-ipc-'));
  // No project selected in the roster editor yet.
  const unset = register(userData);
  const handler = unset.get(bridge.methods.duplicateAttire);
  assert.throws(() => handler(null, { folder: 'C:\\ignored' }), /Choose a project folder in the roster editor/);

  // Root points at something that no longer exists.
  const missing = register(userData, path.join(userData, 'missing'));
  assert.throws(() => missing.get(bridge.methods.duplicateAttire)(null, {}), /no longer exists/);

  // Root points at a file instead of a directory.
  const file = path.join(userData, 'not-a-folder.txt');
  fs.writeFileSync(file, 'x');
  const wrong = register(userData, file);
  assert.throws(() => wrong.get(bridge.methods.duplicateAttire)(null, {}), /regular directory/);
});

test('duplicating an attire through IPC writes the three tables and returns a receipt', () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-extras-ipc-'));
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-extras-project-'));
  fs.mkdirSync(path.join(project, 'Characters'), { recursive: true });
  fs.mkdirSync(path.join(project, 'Roster'), { recursive: true });
  fs.copyFileSync(realTable('Characters/CharacterMapping.jsfb'), path.join(project, 'Characters', 'CharacterMapping.jsfb'));
  fs.copyFileSync(realTable('Roster/CharProfileTable.jsfb'), path.join(project, 'Roster', 'CharProfileTable.jsfb'));
  const mapping = fs.readFileSync(path.join(project, 'Characters', 'CharacterMapping.jsfb'));
  const row = mappingWriter.readRows(mapping).find((item) => item.wrestlerId === 100 && (item.fields.attireNum ?? 0) === 0);
  assert.ok(row, 'real fixture has wrestler 100');
  const linkId = row.fields.newUnk2 >>> 0;
  fs.writeFileSync(path.join(project, 'Characters', 'CostumesTable.jsfb'), oneRowCostumes(linkId, 100));

  const channels = register(userData, project);
  const result = channels.get(bridge.methods.duplicateAttire)(null, {
    wrestlerId: 100,
    sourceAttireNum: 0,
    targetAttireNum: 3
  });

  assert.strictEqual(result.committed, true);
  assert.strictEqual(result.duplicate.attireNum, 3);
  assert.strictEqual(result.duplicate.sourceLinkId, linkId);
  assert.strictEqual(result.duplicate.reopened.costumes, true);
  assert.strictEqual(result.duplicate.reopened.mapping, true);
  assert.strictEqual(result.duplicate.reopened.profiles, true);
  assert.ok(fs.existsSync(result.backupDir));
  assert.strictEqual(mappingWriter.readRows(fs.readFileSync(path.join(project, 'Characters', 'CharacterMapping.jsfb'))).some((item) => (item.fields.newUnk2 >>> 0) === result.duplicate.linkId), true);
  assert.strictEqual(profileWriter.readProfileAttires(fs.readFileSync(path.join(project, 'Roster', 'CharProfileTable.jsfb')), 100).some((entry) => Number(entry.linkId) === result.duplicate.linkId), true);
  assert.strictEqual(fs.existsSync(path.join(project, 'Sdb', 'ENG.sdb')), false, 'duplicate does not need or create the shared SDB');
});

test('copy mode writes into a project copy and leaves the original untouched', () => {
  const crypto = require('node:crypto');
  const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-extras-ipc-'));
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-extras-copy-'));
  fs.mkdirSync(path.join(project, 'Characters'), { recursive: true });
  fs.mkdirSync(path.join(project, 'Roster'), { recursive: true });
  fs.copyFileSync(realTable('Characters/CharacterMapping.jsfb'), path.join(project, 'Characters', 'CharacterMapping.jsfb'));
  fs.copyFileSync(realTable('Roster/CharProfileTable.jsfb'), path.join(project, 'Roster', 'CharProfileTable.jsfb'));
  const mapping = fs.readFileSync(path.join(project, 'Characters', 'CharacterMapping.jsfb'));
  const row = mappingWriter.readRows(mapping).find((item) => item.wrestlerId === 100 && (item.fields.attireNum ?? 0) === 0);
  assert.ok(row, 'real fixture has wrestler 100');
  fs.writeFileSync(path.join(project, 'Characters', 'CostumesTable.jsfb'), oneRowCostumes(row.fields.newUnk2 >>> 0, 100));

  const original = hash(path.join(project, 'Characters', 'CharacterMapping.jsfb'));
  const channels = register(userData, project);
  const result = channels.get(bridge.methods.duplicateAttire)(null, {
    wrestlerId: 100,
    sourceAttireNum: 0,
    targetAttireNum: 4,
    copyProject: true
  });

  assert.ok(result.copyRoot && fs.existsSync(result.copyRoot), 'a project copy is created');
  assert.strictEqual(hash(path.join(project, 'Characters', 'CharacterMapping.jsfb')), original, 'the original project is untouched');
  assert.notStrictEqual(hash(path.join(result.copyRoot, 'Characters', 'CharacterMapping.jsfb')), original, 'the copy carries the edit');
  fs.rmSync(result.copyRoot, { recursive: true, force: true });
});

test('deleting a wrestler slot through IPC uses the main-process root and returns a receipt', () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-extras-ipc-'));
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-extras-delete-'));
  fs.mkdirSync(path.join(project, 'Characters'), { recursive: true });
  fs.mkdirSync(path.join(project, 'Roster'), { recursive: true });
  fs.copyFileSync(realTable('Characters/CharacterMapping.jsfb'), path.join(project, 'Characters', 'CharacterMapping.jsfb'));
  fs.copyFileSync(realTable('Roster/CharProfileTable.jsfb'), path.join(project, 'Roster', 'CharProfileTable.jsfb'));

  const channels = register(userData, project);
  const handler = channels.get(bridge.methods.deleteWrestlerSlot);
  assert.throws(() => handler(null, { wrestlerId: 100, expectedWrestlerId: 101 }), /does not match/);
  const result = handler(null, { wrestlerId: 100, expectedWrestlerId: 100 });
  assert.strictEqual(result.committed, true);
  assert.strictEqual(result.deletion.wrestlerId, 100);
  assert.strictEqual(result.deletion.removed.charmapping, true);
  assert.strictEqual(result.deletion.removed.charprofiletable, true);
  assert.ok(fs.existsSync(result.backupDir));
  assert.strictEqual(mappingWriter.readRows(fs.readFileSync(path.join(project, 'Characters', 'CharacterMapping.jsfb'))).some((item) => item.wrestlerId === 100), false);
  assert.strictEqual(profileWriter.profiles(fs.readFileSync(path.join(project, 'Roster', 'CharProfileTable.jsfb'))).some((row) => row.id === 100), false);
});

test('deleting a wrestler slot in copy mode leaves the original project untouched', () => {
  const crypto = require('node:crypto');
  const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-extras-ipc-'));
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-extras-delete-copy-'));
  fs.mkdirSync(path.join(project, 'Characters'), { recursive: true });
  fs.mkdirSync(path.join(project, 'Roster'), { recursive: true });
  fs.copyFileSync(realTable('Characters/CharacterMapping.jsfb'), path.join(project, 'Characters', 'CharacterMapping.jsfb'));
  fs.copyFileSync(realTable('Roster/CharProfileTable.jsfb'), path.join(project, 'Roster', 'CharProfileTable.jsfb'));

  const original = hash(path.join(project, 'Characters', 'CharacterMapping.jsfb'));
  const channels = register(userData, project);
  const result = channels.get(bridge.methods.deleteWrestlerSlot)(null, {
    wrestlerId: 100,
    expectedWrestlerId: 100,
    copyProject: true
  });

  assert.ok(result.copyRoot && fs.existsSync(result.copyRoot), 'a project copy is created');
  assert.strictEqual(hash(path.join(project, 'Characters', 'CharacterMapping.jsfb')), original, 'the original project is untouched');
  assert.strictEqual(mappingWriter.readRows(fs.readFileSync(path.join(result.copyRoot, 'Characters', 'CharacterMapping.jsfb'))).some((item) => item.wrestlerId === 100), false, 'the copy carries the delete');
  fs.rmSync(result.copyRoot, { recursive: true, force: true });
});
