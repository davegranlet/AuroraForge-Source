'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createEntryStudioService } = require('./entry-studio-service');

function entranceFixture(recordId = 852, duplicateSection = null) {
  const bytes = [];
  const w32 = (value) => bytes.push(value & 255, (value >>> 8) & 255, (value >>> 16) & 255, (value >>> 24) & 255);
  const w16 = (value) => bytes.push(value & 255, (value >>> 8) & 255);
  const at = () => bytes.length;
  w32(32); bytes.push(0x45, 0x6e, 0x74, 0x72);
  w16(22); w16(40);
  for (let i = 0; i < 9; i += 1) w16(4 + i * 4);
  w16(0);
  const root = at();
  w32(root - 8);
  const rootSlots = [];
  for (let i = 0; i < 9; i += 1) rootSlots.push(at()), w32(0);
  const wrappers = [];
  for (let i = 0; i < 9; i += 1) {
    const vtable = at(); w16(6); w16(8); w16(4);
    const table = at(); w32(table - vtable);
    const slot = at(); w32(0);
    const relative = table - (root + 4 + i * 4);
    bytes[rootSlots[i]] = relative & 255; bytes[rootSlots[i] + 1] = (relative >>> 8) & 255;
    bytes[rootSlots[i] + 2] = (relative >>> 16) & 255; bytes[rootSlots[i] + 3] = (relative >>> 24) & 255;
    wrappers.push({ table, slot });
  }
  for (let i = 0; i < 9; i += 1) {
    const field = 4 + i * 4;
    bytes[12 + i * 2] = field & 255; bytes[13 + i * 2] = (field >>> 8) & 255;
  }
  const recordSlots = [];
  for (let i = 0; i < 9; i += 1) {
    const vector = at(), relative = vector - (wrappers[i].table + 4), slot = wrappers[i].slot;
    bytes[slot] = relative & 255; bytes[slot + 1] = (relative >>> 8) & 255;
    bytes[slot + 2] = (relative >>> 16) & 255; bytes[slot + 3] = (relative >>> 24) & 255;
    if (i === 8 || i === duplicateSection) { w32(1); recordSlots.push(at()); w32(0); } else w32(0);
  }
  const vtable = at(); w16(24); w16(44); [6, 8, 5, 36, 12, 16, 20, 24, 28, 32].forEach(w16);
  const record = at(); w32(record - vtable);
  const writeAt16 = (position, value) => { bytes[position] = value & 255; bytes[position + 1] = (value >>> 8) & 255; };
  const writeAt32 = (position, value) => { bytes[position] = value & 255; bytes[position + 1] = (value >>> 8) & 255; bytes[position + 2] = (value >>> 16) & 255; bytes[position + 3] = (value >>> 24) & 255; };
  bytes[record + 5] = 1;
  writeAt16(record + 6, recordId); writeAt32(record + 8, 0);
  [247, 502, 1152, 26008, 504].forEach((value, i) => writeAt32(record + 12 + i * 4, value));
  writeAt16(record + 32, 0);
  for (let i = record + 33; i < record + 44; i += 1) bytes[i] = 0;
  for (const recordSlot of recordSlots) writeAt32(recordSlot, record - recordSlot);
  return Buffer.from(bytes);
}

test('Entry Studio lists stock and custom entrance templates with searchable display data', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-entry-list-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const appRoot = path.join(root, 'project', 'umbrella-app', 'electron');
  const toolsDir = path.resolve(appRoot, '..', '..', 'animation', 'tools');
  const userDataDir = path.join(root, 'user-data');
  const tree = path.join(userDataDir, 'entry-studio', 'BakeMe');
  const sharedSdb = path.join(root, 'shared-project', 'ModsGoHere', 'Sdb', 'ENG.sdb');
  fs.mkdirSync(path.dirname(sharedSdb), { recursive: true });
  fs.writeFileSync(sharedSdb, 'shared SDB fixture');
  fs.mkdirSync(toolsDir, { recursive: true });
  fs.writeFileSync(path.join(toolsDir, 'locate-entrance-vectors.js'), `module.exports = { locateEntranceVectors: () => Array.from({ length: 9 }, (_, i) => i === 8 ? [
    { id: 852, nameString: 1001, type: 1, field4: 852, field5: 853, field6: 854, field7: 855, field8: 2236, field9: 30001 },
    { id: 14000, nameString: 1002, type: 1, field4: 14000, field5: 0, field6: 0, field7: 0, field8: 0, field9: 30001 }
  ] : []) };`);
  fs.writeFileSync(path.join(toolsDir, 'sdb-read.js'), `module.exports = { readSdbRecords: (buf) => buf.toString() === 'shared SDB fixture' ? [{ id: 1001, text: 'Stock Template' }, { id: 1002, text: 'Aurora Template' }] : [{ id: 1001, text: 'Private Tree Copy' }] };`);

  let initialized = 0;
  const service = createEntryStudioService({
    appRoot,
    userDataDir,
    sharedSdbService: {
      getEngSdbPath: () => sharedSdb,
      getState: () => ({ configured: true, modsGoHere: path.dirname(path.dirname(sharedSdb)), engSdb: sharedSdb, exists: true })
    },
    bundledToolPath: (...parts) => path.join(root, ...parts),
    ensureTree: () => {
      initialized += 1;
      fs.mkdirSync(path.join(tree, 'Entrances'), { recursive: true });
      fs.mkdirSync(path.join(tree, 'Sdb'), { recursive: true });
      fs.writeFileSync(path.join(tree, 'Entrances', 'EntranceListData.jsfb'), 'fixture');
      fs.writeFileSync(path.join(tree, 'Sdb', 'ENG.sdb'), 'fixture');
      return tree;
    }
  });
  const result = service.listEntries();

  assert.equal(initialized, 1, 'listing templates initializes the working copy on first open');
  assert.deepEqual(result.entries.map(({ id, name }) => ({ id, name })), [
    { id: 852, name: 'Stock Template' },
    { id: 14000, name: 'Aurora Template' }
  ]);
  assert.equal(result.entries[0].field8, 2236);
  assert.equal(result.entries[0].field9, 30001);
});

test('Entry Studio saves a selected template as a new row and preserves a backup', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-entry-save-as-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repoRoot = path.resolve(__dirname, '..', '..', '..');
  const appRoot = path.join(repoRoot, 'umbrella-app', 'electron');
  const userDataDir = path.join(root, 'user-data');
  const tree = path.join(userDataDir, 'entry-studio', 'BakeMe');
  const ePath = path.join(tree, 'Entrances', 'EntranceListData.jsfb');
  const original = entranceFixture();
  const service = createEntryStudioService({
    appRoot,
    userDataDir,
    sharedSdbService: { getEngSdbPath: () => path.join(root, 'ModsGoHere', 'Sdb', 'ENG.sdb'), getState: () => ({ exists: false }) },
    bundledToolPath: (...parts) => path.join(root, ...parts),
    ensureTree: () => { fs.mkdirSync(path.dirname(ePath), { recursive: true }); if (!fs.existsSync(ePath)) fs.writeFileSync(ePath, original); return tree; }
  });

  const result = service.createEntry({ sourceEntryId: 852 });
  const find = require(path.join(repoRoot, 'animation', 'tools', 'find-2k25-entrance-entry.js')).findEntranceEntry;
  const tableAfter = fs.readFileSync(ePath);
  const source = find(tableAfter, 852);
  const savedAs = find(tableAfter, result.created.entryId);

  assert.equal(result.created.entryId, 14000);
  assert.equal(result.created.clonedFrom, 852);
  assert.ok(fs.existsSync(result.created.backup));
  assert.deepEqual(fs.readFileSync(result.created.backup), original);
  assert.ok(source && savedAs);
  for (const field of ['type', 'nameString', 'field4', 'field5', 'field6', 'field7', 'field8', 'field9']) {
    assert.equal(savedAs.record[field], source.record[field], `cloned row preserves ${field}`);
  }
});

test('Entry Studio Save As finds a section-8 template even when its ID also appears in an earlier section', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-entry-save-as-duplicate-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repoRoot = path.resolve(__dirname, '..', '..', '..');
  const appRoot = path.join(repoRoot, 'umbrella-app', 'electron');
  const userDataDir = path.join(root, 'user-data');
  const tree = path.join(userDataDir, 'entry-studio', 'BakeMe');
  const ePath = path.join(tree, 'Entrances', 'EntranceListData.jsfb');
  const original = entranceFixture(852, 1);
  const service = createEntryStudioService({
    appRoot,
    userDataDir,
    sharedSdbService: { getEngSdbPath: () => path.join(root, 'ModsGoHere', 'Sdb', 'ENG.sdb'), getState: () => ({ exists: false }) },
    bundledToolPath: (...parts) => path.join(root, ...parts),
    ensureTree: () => { fs.mkdirSync(path.dirname(ePath), { recursive: true }); if (!fs.existsSync(ePath)) fs.writeFileSync(ePath, original); return tree; }
  });

  const result = service.createEntry({ sourceEntryId: 852 });
  const locate = require(path.join(repoRoot, 'animation', 'tools', 'locate-entrance-vectors.js')).locateEntranceVectors;
  const vectors = locate(fs.readFileSync(ePath));

  assert.equal(result.created.entryId, 14000);
  assert.equal(vectors[1].filter((row) => row.id === 852).length, 1, 'earlier section retains its duplicate ID');
  assert.equal(vectors[8].filter((row) => row.id === 852).length, 1, 'source template remains in section 8');
  assert.equal(vectors[8].filter((row) => row.id === 14000).length, 1, 'new row is appended to section 8');
  assert.ok(fs.existsSync(result.created.backup));
  assert.deepEqual(fs.readFileSync(result.created.backup), original);
});

// ---------------------------------------------------------------------------
// Advanced entrance profile (light_show, unknown fields) â€” real-data fixture.
// The repository skeleton is copied to a temp tree and only the copy is edited.
// ---------------------------------------------------------------------------
function advancedFixtureRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-entry-advanced-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repoRoot = path.resolve(__dirname, '..', '..', '..');
  const userDataDir = path.join(root, 'user-data');
  const tree = path.join(userDataDir, 'entry-studio', 'BakeMe');
  const ePath = path.join(tree, 'Entrances', 'EntranceListData.jsfb');
  fs.mkdirSync(path.dirname(ePath), { recursive: true });
  fs.copyFileSync(
    path.join(repoRoot, 'umbrella-app', 'app', 'skeletons', '14000-base', 'BakeMe', 'Entrances', 'EntranceListData.jsfb'),
    ePath
  );
  return { root, repoRoot, userDataDir, tree, ePath };
}

function advancedService(context, options = {}) {
  return createEntryStudioService({
    appRoot: path.join(context.repoRoot, 'umbrella-app', 'electron'),
    userDataDir: context.userDataDir,
    sharedSdbService: {
      getEngSdbPath: () => path.join(context.root, 'ModsGoHere', 'Sdb', 'ENG.sdb'),
      getState: () => ({ exists: false })
    },
    bundledToolPath: (...parts) => path.join(context.root, ...parts),
    ensureTree: options.ensureTree || (() => context.tree)
  });
}

function differingOffsets(before, after) {
  const offsets = [];
  if (before.length !== after.length) return offsets;
  for (let index = 0; index < before.length; index += 1) if (before[index] !== after[index]) offsets.push(index);
  return offsets;
}

test('Entry Studio reads the measured advanced profile of a section-8 template row', (t) => {
  const context = advancedFixtureRoot(t);
  const service = advancedService(context);

  const profile = service.getAdvancedProfile(82);

  assert.equal(profile.entryId, 82);
  assert.equal(profile.section, 8);
  assert.equal(profile.row.wrestlerId, 82);
  assert.equal(profile.row.entranceNameSdb, 4205006808);
  assert.equal(profile.row.entranceId, 936);
  assert.equal(profile.row.titleEntranceId, 936);
  assert.equal(profile.row.doubleChampionEntranceId, 1152);
  assert.equal(profile.row.mitbEntranceId, 26011);
  assert.equal(profile.row.musicIndexId, 2383);
  assert.equal(profile.row.movieWrestlerId, 348);
  assert.equal(typeof profile.row.hideId, 'string', 'hide_id is reported as a lossless string');
  assert.match(profile.row.hideId, /^\d+$/);

  assert.equal(profile.entranceType.field, 2);
  assert.equal(profile.entranceType.present, false, 'this row stores no entrance_type byte');
  assert.equal(profile.entranceType.value, null);

  assert.equal(profile.lightShow.present, true);
  assert.equal(profile.lightShow.postprocessId.present, true);
  assert.equal(profile.lightShow.postprocessId.value, 9002);
  assert.equal(profile.lightShow.groups.length, 4);
  const firstLight = profile.lightShow.groups[0].lights[0];
  assert.deepEqual(
    { r: firstLight.r.value, g: firstLight.g.value, b: firstLight.b.value },
    { r: 200, g: 31, b: 0 }
  );
  // Group 1 light 2 stores green/blue but no red byte.
  const secondLight = profile.lightShow.groups[0].lights[1];
  assert.equal(secondLight.r.present, false);
  assert.equal(secondLight.g.value, 66);
  assert.equal(secondLight.b.value, 0);

  const unknowns = profile.unknownFields.map(({ field, label, present, value, semantics }) => ({ field, label, present, value, semantics }));
  assert.deepEqual(unknowns, [
    { field: 10, label: 'unk_0', present: false, value: null, semantics: 'unknown' },
    { field: 12, label: 'unk_1', present: true, value: 105, semantics: 'unknown' },
    { field: 13, label: 'unk_2', present: true, value: 107, semantics: 'unknown' }
  ]);
});

test('Entry Studio writes light channels, keeps a byte-identical backup and reopens the change', (t) => {
  const context = advancedFixtureRoot(t);
  const service = advancedService(context);
  const original = fs.readFileSync(context.ePath);
  const neighbourBefore = service.getAdvancedProfile(355);

  const result = service.writeAdvancedProfile({
    entryId: 82,
    lights: [
      { group: 1, light: 1, r: 7, g: 8, b: 9 },
      { group: 3, light: 5, b: 200 }
    ]
  });

  assert.equal(result.entryId, 82);
  assert.equal(result.section, 8);
  assert.deepEqual(result.changed, [
    { group: 1, light: 1, channel: 'r', from: 200, to: 7 },
    { group: 1, light: 1, channel: 'g', from: 31, to: 8 },
    { group: 1, light: 1, channel: 'b', from: 0, to: 9 },
    { group: 3, light: 5, channel: 'b', from: 143, to: 200 }
  ]);

  assert.ok(fs.existsSync(result.backup), 'a backup is written before the edit');
  assert.deepEqual(fs.readFileSync(result.backup), original, 'the backup is byte-identical to the pre-edit file');

  const after = fs.readFileSync(context.ePath);
  assert.equal(after.length, original.length, 'in-place edit does not change the file length');
  assert.equal(differingOffsets(original, after).length, 4, 'exactly the four requested channel bytes changed');

  // Reopen from disk through a fresh read, not from the in-memory result.
  const reopened = service.getAdvancedProfile(82);
  assert.deepEqual(
    { r: reopened.lightShow.groups[0].lights[0].r.value, g: reopened.lightShow.groups[0].lights[0].g.value, b: reopened.lightShow.groups[0].lights[0].b.value },
    { r: 7, g: 8, b: 9 }
  );
  assert.equal(reopened.lightShow.groups[2].lights[4].b.value, 200);
  assert.equal(reopened.lightShow.postprocessId.value, 9002, 'postprocess_id is untouched');

  // Unrelated rows are untouched.
  assert.deepEqual(service.getAdvancedProfile(355), neighbourBefore, 'another template row is unchanged');
  // Unrequested channels of the same light are untouched.
  assert.equal(reopened.lightShow.groups[2].lights[4].r.value, 30);
  assert.equal(reopened.lightShow.groups[2].lights[4].g.value, 93);
});

test('Entry Studio refuses out-of-range, absent and duplicate light writes without touching the file', (t) => {
  const context = advancedFixtureRoot(t);
  const service = advancedService(context);
  const original = fs.readFileSync(context.ePath);

  assert.throws(
    () => service.writeAdvancedProfile({ entryId: 82, lights: [{ group: 1, light: 1, r: 300 }] }),
    /between 0 and 255/
  );
  assert.throws(
    () => service.writeAdvancedProfile({ entryId: 82, lights: [{ group: 1, light: 1, g: -1 }] }),
    /between 0 and 255/
  );
  assert.throws(
    () => service.writeAdvancedProfile({ entryId: 82, lights: [{ group: 1, light: 1, b: 1.5 }] }),
    /between 0 and 255/
  );
  assert.throws(
    () => service.writeAdvancedProfile({ entryId: 82, lights: [{ group: 1, light: 1, r: '12' }] }),
    /between 0 and 255/
  );
  assert.throws(
    () => service.writeAdvancedProfile({ entryId: 82, lights: [{ group: 5, light: 1, r: 10 }] }),
    /light group 5 is out of range/
  );
  assert.throws(
    () => service.writeAdvancedProfile({ entryId: 82, lights: [{ group: 1, light: 7, r: 10 }] }),
    /light 7 is out of range/
  );
  assert.throws(
    () => service.writeAdvancedProfile({ entryId: 82, lights: [{ group: 1, light: 2, r: 10 }] }),
    /stores no r channel/
  );
  assert.throws(
    () => service.writeAdvancedProfile({ entryId: 82, lights: [{ group: 1, light: 1 }] }),
    /needs at least one of r, g, b/
  );
  assert.throws(
    () => service.writeAdvancedProfile({ entryId: 82, lights: [{ group: 1, light: 1, r: 1 }, { group: 1, light: 1, r: 2 }] }),
    /requested more than once/
  );
  assert.throws(
    () => service.writeAdvancedProfile({ entryId: 9999, lights: [{ group: 1, light: 1, r: 10 }] }),
    /not present in EntranceListData section 8/
  );
  assert.throws(
    () => service.writeAdvancedProfile({ entryId: 82, lights: [] }),
    /provide at least one light channel/
  );
  assert.throws(
    () => service.getAdvancedProfile(9999),
    /not present in EntranceListData section 8/
  );

  assert.deepEqual(fs.readFileSync(context.ePath), original, 'refusals leave the working file byte-identical');
});

test('Entry Studio reports a clear error when no project or working copy is configured', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-entry-noproject-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repoRoot = path.resolve(__dirname, '..', '..', '..');
  const userDataDir = path.join(root, 'user-data');
  const service = createEntryStudioService({
    appRoot: path.join(repoRoot, 'umbrella-app', 'electron'),
    userDataDir,
    sharedSdbService: { getEngSdbPath: () => path.join(root, 'ModsGoHere', 'Sdb', 'ENG.sdb'), getState: () => ({ exists: false }) },
    bundledToolPath: (...parts) => path.join(root, ...parts),
    ensureTree: () => { throw new Error('ensureTree should not run without a configured extraction folder'); }
  });

  assert.throws(() => service.getAdvancedProfile(82), /no project configured/);
  assert.throws(
    () => service.writeAdvancedProfile({ entryId: 82, lights: [{ group: 1, light: 1, r: 10 }] }),
    /no project configured/
  );
  assert.equal(fs.existsSync(path.join(userDataDir, 'entry-studio', 'BakeMe')), false, 'nothing is created for an unconfigured project');
});

test('Entry Studio writeEntry accepts advanced lighting without changing its return shape', (t) => {
  const context = advancedFixtureRoot(t);
  const service = advancedService(context);

  const before = service.getEntry(82);
  assert.ok(before.advanced, 'getEntry exposes the measured advanced profile');
  assert.equal(before.advanced.lightShow.groups[0].lights[0].r.value, 200);
  assert.deepEqual(Object.keys(before).sort(), ['advanced', 'descriptor', 'entrance', 'entryId', 'name', 'victory']);
  assert.deepEqual(Object.keys(before.entrance).sort(), ['field4', 'field5', 'field6', 'field7', 'field8', 'field9', 'hideId', 'id', 'index', 'nameString', 'section', 'type']);

  const result = service.writeEntry({
    entryId: 82,
    fields: {},
    advanced: { lights: [{ group: 2, light: 3, r: 11, g: 22, b: 33 }] }
  });

  assert.deepEqual(Object.keys(result).sort(), ['converted', 'state', 'written']);
  assert.equal(result.converted, null);
  assert.equal(result.written, null, 'a lighting-only save does not run the template-field writer');
  assert.equal(result.state.advanced.lightShow.groups[1].lights[2].r.value, 11);
  assert.equal(result.state.advanced.lightShow.groups[1].lights[2].g.value, 22);
  assert.equal(result.state.advanced.lightShow.groups[1].lights[2].b.value, 33);
  assert.equal(service.getAdvancedProfile(82).lightShow.groups[1].lights[2].b.value, 33, 'the change is on disk');
});

function stagingService(root) {
  return createEntryStudioService({
    appRoot: path.join(root, 'umbrella-app', 'electron'),
    userDataDir: path.join(root, 'user-data'),
    sharedSdbService: {
      getEngSdbPath: () => path.join(root, 'ModsGoHere', 'Sdb', 'ENG.sdb'),
      getState: () => ({ exists: false })
    },
    bundledToolPath: (...parts) => path.join(root, ...parts)
  });
}

function stagingRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-entry-stage-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const mods = path.join(root, 'game', 'mods');
  const sound = path.join(root, 'game', 'sound');
  fs.mkdirSync(mods, { recursive: true });
  fs.mkdirSync(sound, { recursive: true });
  return { root, mods, sound };
}

test('Entry Studio staging preserves every other enabled mod in the manifest', (t) => {
  const { root, mods, sound } = stagingRoot(t);
  const ownerCaks = ['CustomMusic.cak', '2ndtest-cv.cak', '3rdtest-cv.cak'];
  for (const name of ownerCaks) fs.writeFileSync(path.join(mods, name), 'owner cak ' + name);
  fs.writeFileSync(path.join(sound, 'Custom_Music.pck'), 'package');
  const ownerManifest = { version: 1, cakOrder: ownerCaks, packageOrder: ['Custom_Music.pck'] };
  fs.writeFileSync(path.join(mods, 'manifest.json'), JSON.stringify(ownerManifest, null, 2) + '\n', 'utf8');

  const cak = path.join(root, 'aurora-entry.cak');
  fs.writeFileSync(cak, 'entry cak');
  const result = stagingService(root).stage({ mods, cak });

  assert.deepEqual(result.manifest.cakOrder, [...ownerCaks, 'aurora-entry.cak'],
    'the staged entry is appended and nothing is removed');
  assert.deepEqual(result.manifest.packageOrder, ['Custom_Music.pck']);
  assert.equal(result.preserved.caks, 3);
  assert.equal(result.preserved.packages, 1);
  assert.equal(result.replaced, false);
  assert.deepEqual(result.droppedMissing, []);

  const written = JSON.parse(fs.readFileSync(path.join(mods, 'manifest.json'), 'utf8'));
  assert.deepEqual(written.cakOrder, [...ownerCaks, 'aurora-entry.cak']);
  assert.deepEqual([...fs.readFileSync(path.join(mods, 'manifest.json')).subarray(0, 3)], [0x7b, 0x0a, 0x20],
    'manifest is written without a BOM');
  assert.ok(fs.existsSync(path.join(mods, 'aurora-entry.cak')));
  assert.equal(fs.readFileSync(result.manifestBackup, 'utf8').trim(),
    JSON.stringify(ownerManifest, null, 2).trim(), 'the previous manifest is recoverable');
});

test('Entry Studio staging keeps an already-enabled CAK in its existing position', (t) => {
  const { root, mods } = stagingRoot(t);
  for (const name of ['CustomMusic.cak', 'aurora-entry.cak', '3rdtest-cv.cak']) {
    fs.writeFileSync(path.join(mods, name), name);
  }
  fs.writeFileSync(path.join(mods, 'manifest.json'),
    JSON.stringify({ version: 1, cakOrder: ['CustomMusic.cak', 'aurora-entry.cak', '3rdtest-cv.cak'], packageOrder: [] }), 'utf8');

  const cak = path.join(root, 'aurora-entry.cak');
  fs.writeFileSync(cak, 'rebuilt entry');
  const result = stagingService(root).stage({ mods, cak });

  assert.deepEqual(result.manifest.cakOrder, ['CustomMusic.cak', 'aurora-entry.cak', '3rdtest-cv.cak'],
    'position is preserved and the CAK is not duplicated');
  assert.equal(result.replaced, true);
  assert.ok(result.cakBackup, 'the replaced CAK is backed up');
  assert.equal(fs.readFileSync(result.cakBackup, 'utf8'), 'aurora-entry.cak');
  assert.equal(fs.readFileSync(path.join(mods, 'aurora-entry.cak'), 'utf8'), 'rebuilt entry');
});

test('Entry Studio staging refuses a corrupt manifest and changes nothing', (t) => {
  const { root, mods } = stagingRoot(t);
  fs.writeFileSync(path.join(mods, 'CustomMusic.cak'), 'owner');
  fs.writeFileSync(path.join(mods, 'manifest.json'), '{ this is not json', 'utf8');
  const cak = path.join(root, 'aurora-entry.cak');
  fs.writeFileSync(cak, 'entry');

  assert.throws(() => stagingService(root).stage({ mods, cak }), /not valid JSON/);
  assert.equal(fs.existsSync(path.join(mods, 'aurora-entry.cak')), false, 'the CAK is not copied');
  assert.equal(fs.readFileSync(path.join(mods, 'manifest.json'), 'utf8'), '{ this is not json',
    'the unreadable manifest is left untouched for the owner to repair');
});

test('Entry Studio staging reports manifest entries whose files are gone', (t) => {
  const { root, mods } = stagingRoot(t);
  fs.writeFileSync(path.join(mods, 'CustomMusic.cak'), 'owner');
  fs.writeFileSync(path.join(mods, 'manifest.json'),
    JSON.stringify({ version: 1, cakOrder: ['CustomMusic.cak', 'deleted-mod.cak'], packageOrder: [] }), 'utf8');
  const cak = path.join(root, 'aurora-entry.cak');
  fs.writeFileSync(cak, 'entry');

  const result = stagingService(root).stage({ mods, cak });

  assert.deepEqual(result.droppedMissing, ['deleted-mod.cak']);
  assert.deepEqual(result.manifest.cakOrder, ['CustomMusic.cak', 'aurora-entry.cak']);
});

test('Entry Studio staging creates a manifest when the mods folder had none', (t) => {
  const { root, mods, sound } = stagingRoot(t);
  fs.writeFileSync(path.join(mods, 'CustomMusic.cak'), 'owner');
  fs.writeFileSync(path.join(sound, 'Custom_Music.pck'), 'package');
  const cak = path.join(root, 'aurora-entry.cak');
  fs.writeFileSync(cak, 'entry');

  const result = stagingService(root).stage({ mods, cak });

  assert.equal(result.manifestBackup, '', 'there was nothing to back up');
  assert.deepEqual(result.manifest.cakOrder.slice().sort(), ['CustomMusic.cak', 'aurora-entry.cak']);
  assert.deepEqual(result.manifest.packageOrder, ['Custom_Music.pck']);
});

test('Entry Studio writes edited template fields to the row and reopens them', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-entry-field-edit-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repoRoot = path.resolve(__dirname, '..', '..', '..');
  const tree = path.join(root, 'user-data', 'entry-studio', 'BakeMe');
  const ePath = path.join(tree, 'Entrances', 'EntranceListData.jsfb');
  fs.mkdirSync(path.dirname(ePath), { recursive: true });
  fs.writeFileSync(ePath, entranceFixture());
  const service = createEntryStudioService({
    appRoot: path.join(repoRoot, 'umbrella-app', 'electron'),
    userDataDir: path.join(root, 'user-data'),
    sharedSdbService: { getEngSdbPath: () => path.join(root, 'ModsGoHere', 'Sdb', 'ENG.sdb'), getState: () => ({ exists: false }) },
    bundledToolPath: (...parts) => path.join(root, ...parts),
    ensureTree: () => tree
  });

  const before = service.getEntry(852);
  assert.ok(before.entrance, 'the fixture row is readable');

  // Only edit fields this row actually carries; the writer refuses a missing field.
  const fields = { motion: 900, field5: 901, field6: 902, field7: 903, field8: 2237, field9: 30002 };
  if (before.entrance.type !== null && before.entrance.type !== undefined) fields.type = 3;

  service.writeEntry({ entryId: 852, fields });

  const after = service.getEntry(852);
  assert.equal(after.entrance.field4, 900, 'motion is written to field4');
  assert.equal(after.entrance.field5, 901, 'title entrance is written to field5');
  assert.equal(after.entrance.field6, 902, 'double-champion entrance is written to field6');
  assert.equal(after.entrance.field7, 903, 'MITB entrance is written to field7');
  assert.equal(after.entrance.field8, 2237, 'music id is written to field8');
  assert.equal(after.entrance.field9, 30002, 'GFX/movie id is written to field9');
  if (fields.type !== undefined) assert.equal(after.entrance.type, 3, 'type is written');
  assert.equal(after.entrance.nameString, before.entrance.nameString,
    'an untouched name id is preserved');
  assert.equal(after.entrance.hideId, before.entrance.hideId,
    'an untouched hide id is preserved');
});
