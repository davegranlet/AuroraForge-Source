'use strict';

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createTeamEditorService } = require('./team-editor-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const repoRoot = path.join(__dirname, '..', '..', '..');
const { appendSdbStrings } = require(path.join(repoRoot, 'animation', 'tools', 'append_2k26_sdb_string.js'));
const { readSdbRecords } = require(path.join(repoRoot, 'animation', 'tools', 'sdb-read.js'));
const analysisFixture = path.join(__dirname, '..', '..', '..', 'animation', 'analysis', 'this-is-the-test-cak', 'extracted-root', 'Stable', 'TeamsTable.jsfb');
const skeletonFixture = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe', 'Stable', 'TeamsTable.jsfb');
const skeletonSdb = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe', 'Sdb', 'ENG.sdb');
const recentSdb = path.join(repoRoot, '.local', 'camera-aim-diagnostic-lead-review', 'extracted', 'Sdb', 'ENG.sdb');
const FIXTURE = fs.existsSync(analysisFixture) ? analysisFixture : skeletonFixture;
const FIXTURE_SHA256 = '7F758BD74673F565DB1D8872D471AAA21ED2DAC512A4A366AD20AA4939000944';

function service() {
  return createTeamEditorService({ appRoot });
}

function fixtureBuffer() {
  return fs.readFileSync(FIXTURE);
}

function fixtureHash() {
  return crypto.createHash('sha256').update(fixtureBuffer()).digest('hex').toUpperCase();
}

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'team-editor-'));
}

// Small real-format 2K26 SDB for deterministic rename tests. The ids are the
// fixture's own ENG.sdb ids for team 100, plus test-only target strings.
function makeSdb(dir, extraEntries) {
  const entries = [
    { id: 1703237007, text: 'MOTOR CITY MACHINE GUNS' },
    { id: 2777254005, text: 'MOTOR CITY\nMACHINE GUNS' },
    { id: 4294957700, text: 'AURORA TEST TEAM' },
    { id: 4294957701, text: 'AURORA TEST TEAM (ALT)' },
    { id: 4294957702, text: 'DUPLICATE TEST NAME' },
    { id: 4294957703, text: 'DUPLICATE TEST NAME' }
  ].concat(extraEntries || []);
  const file = path.join(dir, `ENG-${Math.random().toString(16).slice(2)}.sdb`);
  fs.writeFileSync(file, appendSdbStrings(Buffer.from([0, 1, 0, 0, 0, 0, 0, 0]), entries).buffer);
  return file;
}

// The pinned 2K26 skeleton fixture is a 50-row / 20,248-byte legacy-layout Team
// table (it round-trips with the game's 2K25 group-3 schema). The native v116
// 2K26 table is a separate 46-row / 17,168-byte file covered by the gated test
// below. Rename and delete are shape-driven and work on both.
test('the pinned 2K26 skeleton Team table matches the recorded hash', () => {
  assert.strictEqual(fixtureHash(), FIXTURE_SHA256);
  const result = service().inspect(FIXTURE);
  assert.strictEqual(result.identifier, 'Team');
  assert.strictEqual(result.count, 50);
  assert.strictEqual(result.bytes, 20248);
  assert.strictEqual(result.unreadableRows, 1);
  assert.strictEqual(result.readableTeams, 49);
  assert.strictEqual(result.limits.rename, true);
  assert.strictEqual(result.limits.deleteTeam, true);
  assert.strictEqual(result.limits.nameVisible, false);
  assert.strictEqual(result.limits.nameSource, 'Sdb/ENG.sdb (Team_Data.name_0 / name_1 u32 string ids)');
  assert.strictEqual(result.engSdb, null, 'no names are resolved until an ENG.sdb is supplied');
  const team100 = result.teams.find((team) => team.teamId === 100);
  assert.strictEqual(team100.namesReadable, true);
  assert.strictEqual(team100.name0, 1703237007);
  assert.strictEqual(team100.name1, 2777254005);
  assert.strictEqual(team100.name0Text, null);
  assert.strictEqual(team100.namesResolved, false);
});

test('inspect lists team ids and member character ids from the fixture', () => {
  const result = service().inspect(FIXTURE);
  const team65 = result.teams.find((team) => team.teamId === 65);
  assert.ok(team65, 'team 65 must be listed');
  assert.deepStrictEqual(team65.members, [123, 1129, 929, 930, 762]);

  const team100 = result.teams.find((team) => team.teamId === 100);
  assert.ok(team100, 'team 100 must be listed');
  assert.deepStrictEqual(team100.members, [1342, 1343]);

  const sentinel = result.teams.find((team) => team.teamId === 65535);
  assert.ok(sentinel, 'the sentinel row is still reported');
  assert.strictEqual(sentinel.sentinel, true);
  assert.strictEqual(sentinel.membersReadable, false);
});

test('inspect refuses non-Team JSFB tables and accepts a payload folder', () => {
  const characterMapping = path.join(__dirname, '..', '..', '..', 'animation', 'analysis', 'this-is-the-test-cak', 'extracted-root', 'Characters', 'CharacterMapping.jsfb');
  assert.throws(() => service().inspect(characterMapping), /expected identifier Team/);

  const folder = path.dirname(path.dirname(FIXTURE));
  const viaFolder = service().inspect(folder);
  assert.strictEqual(viaFolder.file, path.resolve(FIXTURE));
  assert.strictEqual(viaFolder.count, 50);
});

test('clone writes a new file, refuses duplicates/overwrites, and preserves the source', () => {
  const dir = tempDir();
  const output = path.join(dir, 'TeamsTable-clone.jsfb');
  const before = fixtureBuffer();
  const result = service().createTeam({ file: FIXTURE, output, templateTeamId: 100, newTeamId: 14002 });

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.createdRow, 50);
  assert.strictEqual(result.newTeamId, 14002);
  assert.deepStrictEqual(result.members, [1342, 1343]);
  assert.strictEqual(result.outputBytes, before.length + 48);
  assert.strictEqual(result.sourceSha256, FIXTURE_SHA256);
  assert.strictEqual(fixtureHash(), FIXTURE_SHA256, 'the fixture must not be modified');

  const after = fs.readFileSync(output);
  assert.strictEqual(crypto.createHash('sha256').update(after).digest('hex').toUpperCase(), result.outputSha256);

  // Independent structural checks: count, slot, and byte-identical moved tail.
  const { readHeader, followChain, readVector } = require(path.join(appRoot, '..', '..', 'animation', 'tools', 'jsfb-append-lib.js'));
  const header = readHeader(after, 'Team');
  const vector = readVector(after, followChain(after, header.root, [0]));
  assert.strictEqual(vector.count, 51);
  assert.strictEqual(after.readUInt32LE(24), 51);
  assert.strictEqual(after.readUInt32LE(228), 4);
  assert.strictEqual(after.readUInt16LE(232 + 6), 14002);
  assert.strictEqual(after.readUInt16LE(244 + 6) & 0xffff, 14002);
  assert.strictEqual(before.subarray(228).compare(after.subarray(276)), 0);

  const reopen = service().inspect(output);
  assert.strictEqual(reopen.count, 51);
  assert.deepStrictEqual(reopen.teams.find((team) => team.teamId === 14002).members, [1342, 1343]);
  assert.deepStrictEqual(reopen.teams.find((team) => team.teamId === 100).members, [1342, 1343]);

  assert.throws(
    () => service().createTeam({ file: output, output: path.join(dir, 'dup.jsfb'), templateTeamId: 100, newTeamId: 14002 }),
    /already exists; refusing a duplicate id/
  );
  assert.throws(
    () => service().createTeam({ file: FIXTURE, output: path.join(dir, 'missing.jsfb'), templateTeamId: 9999, newTeamId: 14003 }),
    /was not found/
  );
  assert.throws(
    () => service().createTeam({ file: FIXTURE, output, templateTeamId: 100, newTeamId: 14004 }),
    /Refusing to overwrite an existing file/
  );
  assert.throws(
    () => service().createTeam({ file: FIXTURE, output: path.join(dir, 'low.jsfb'), templateTeamId: 100, newTeamId: 13999 }),
    /between 14000 and 65534/
  );
  assert.throws(
    () => service().createTeam({ file: FIXTURE, output: path.join(dir, 'sentinel.jsfb'), templateTeamId: 65535, newTeamId: 14006 }),
    /sentinel slot/
  );
  assert.throws(
    () => service().createTeam({ file: FIXTURE, output: FIXTURE, templateTeamId: 100, newTeamId: 14005 }),
    /different output path/
  );
});

test('add member writes one new copy, rejects duplicates, and re-reads the change', () => {
  const dir = tempDir();
  const output = path.join(dir, 'TeamsTable-add.jsfb');
  const result = service().changeMembers({ file: FIXTURE, output, teamId: 65, add: 1499 });

  assert.strictEqual(result.ok, true);
  assert.deepStrictEqual(result.beforeMembers, [123, 1129, 929, 930, 762]);
  assert.deepStrictEqual(result.afterMembers, [123, 1129, 929, 930, 762, 1499]);
  assert.strictEqual(result.added, 1499);
  assert.strictEqual(result.removed, null);
  assert.ok(result.outputBytes > result.sourceBytes);
  assert.strictEqual(fixtureHash(), FIXTURE_SHA256, 'the fixture must not be modified');

  // Only the 4-byte member pointer may differ in the original prefix.
  const before = fixtureBuffer();
  const after = fs.readFileSync(output);
  assert.strictEqual(after.subarray(0, result.changedFieldAt).compare(before.subarray(0, result.changedFieldAt)), 0);
  assert.strictEqual(after.subarray(result.changedFieldAt + 4, before.length).compare(before.subarray(result.changedFieldAt + 4)), 0);

  const reopen = service().inspect(output);
  assert.deepStrictEqual(reopen.teams.find((team) => team.teamId === 65).members, [123, 1129, 929, 930, 762, 1499]);
  assert.deepStrictEqual(reopen.teams.find((team) => team.teamId === 100).members, [1342, 1343]);

  assert.throws(
    () => service().changeMembers({ file: FIXTURE, output: path.join(dir, 'dup.jsfb'), teamId: 65, add: 123 }),
    /already a member of team 65; refusing a duplicate/
  );
  assert.throws(
    () => service().changeMembers({ file: FIXTURE, output: path.join(dir, 'missing-member.jsfb'), teamId: 65, remove: 4242 }),
    /is not a member/
  );
  assert.throws(
    () => service().changeMembers({ file: FIXTURE, output, teamId: 65, add: 1500 }),
    /Refusing to overwrite an existing file/
  );
  assert.throws(
    () => service().changeMembers({ file: FIXTURE, output: path.join(dir, 'nope.jsfb'), teamId: 4242, add: 1500 }),
    /was not found/
  );
  assert.throws(
    () => service().changeMembers({ file: FIXTURE, output: path.join(dir, 'sentinel.jsfb'), teamId: 65535, add: 1500 }),
    /sentinel slot/
  );
});

test('remove member writes a new copy and re-reads every team', () => {
  const dir = tempDir();
  const output = path.join(dir, 'TeamsTable-remove.jsfb');
  const result = service().changeMembers({ file: FIXTURE, output, teamId: 65, remove: 123 });
  assert.deepStrictEqual(result.afterMembers, [1129, 929, 930, 762]);
  assert.strictEqual(result.removed, 123);

  const reopen = service().inspect(output);
  assert.deepStrictEqual(reopen.teams.find((team) => team.teamId === 65).members, [1129, 929, 930, 762]);
  const before = service().inspect(FIXTURE);
  for (const team of before.teams) {
    if (team.teamId === 65 || team.teamId === null) continue;
    const match = reopen.teams.find((entry) => entry.teamId === team.teamId);
    assert.deepStrictEqual(match.members, team.members, `team ${team.teamId} must keep its members`);
  }
});

test('clone then add a member gives the clone a private member list', () => {
  const dir = tempDir();
  const clone = path.join(dir, 'clone.jsfb');
  const edited = path.join(dir, 'clone-plus-member.jsfb');
  service().createTeam({ file: FIXTURE, output: clone, templateTeamId: 100, newTeamId: 14010 });
  const result = service().changeMembers({ file: clone, output: edited, teamId: 14010, add: 1499 });
  assert.deepStrictEqual(result.afterMembers, [1342, 1343, 1499]);

  const reopen = service().inspect(edited);
  assert.deepStrictEqual(reopen.teams.find((team) => team.teamId === 14010).members, [1342, 1343, 1499]);
  // The template still points at its original member vector.
  assert.deepStrictEqual(reopen.teams.find((team) => team.teamId === 100).members, [1342, 1343]);
});

test('output validation never leaves a partial file behind', () => {
  const dir = tempDir();
  const output = path.join(dir, 'bad.jsfb');
  assert.throws(
    () => service().changeMembers({ file: FIXTURE, output, teamId: 4242, add: 1500 }),
    /was not found/
  );
  assert.strictEqual(fs.existsSync(output), false);
});

// ------------------------------------------------------------- names / SDB ---

test('inspect resolves team names only from the supplied ENG.sdb', () => {
  const dir = tempDir();
  const sdb = makeSdb(dir);
  const result = service().inspect(FIXTURE, { engSdb: sdb });
  assert.strictEqual(result.engSdb.encoding, '2k26-offset-keyed');
  assert.strictEqual(result.engSdb.records, 6);
  const team100 = result.teams.find((team) => team.teamId === 100);
  assert.strictEqual(team100.name0Text, 'MOTOR CITY MACHINE GUNS');
  assert.strictEqual(team100.name1Text, 'MOTOR CITY\nMACHINE GUNS');
  assert.strictEqual(team100.namesResolved, true);

  const sentinel = result.teams.find((team) => team.teamId === 65535);
  assert.strictEqual(sentinel.sentinel, true);
  assert.strictEqual(sentinel.name0Text, null, 'the dummy sentinel name id is not in this test SDB');
});

test('the real skeleton ENG.sdb resolves every readable team name (legacy pool fallback)', () => {
  assert.ok(fs.existsSync(skeletonSdb), 'the 2K26 skeleton ENG.sdb must be present');
  const result = service().inspect(FIXTURE, { engSdb: skeletonSdb });
  assert.ok(['2k26-offset-keyed', 'legacy-rolling-xor'].includes(result.engSdb.encoding), 'detected encoding: ' + result.engSdb.encoding);
  assert.strictEqual(result.engSdb.records, readSdbRecords(fs.readFileSync(skeletonSdb)).length);
  for (const team of result.teams) {
    if (!team.readable || team.sentinel) continue;
    assert.ok(team.name0Text, `team ${team.teamId} name_0 must resolve in the real ENG.sdb`);
    assert.ok(team.name1Text, `team ${team.teamId} name_1 must resolve in the real ENG.sdb`);
  }
  assert.strictEqual(result.teams.find((team) => team.teamId === 100).name0Text, 'MOTOR CITY MACHINE GUNS');
  assert.strictEqual(result.teams.find((team) => team.teamId === 65).name0Text, 'LATINO WORLD ORDER');
});

test('rename repoints name_0 and name_1 and changes only those eight bytes', () => {
  const dir = tempDir();
  const sdb = makeSdb(dir);
  const output = path.join(dir, 'TeamsTable-renamed.jsfb');
  const before = fixtureBuffer();
  const result = service().renameTeam({
    file: FIXTURE,
    teamId: 100,
    engSdb: sdb,
    name: 'AURORA TEST TEAM',
    expectedTeamId: 100,
    expectedRowIndex: 49,
    expectedName0: 1703237007,
    expectedName1: 2777254005,
    output
  });

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.teamId, 100);
  assert.strictEqual(result.beforeName0Text, 'MOTOR CITY MACHINE GUNS');
  assert.strictEqual(result.beforeName1Text, 'MOTOR CITY\nMACHINE GUNS');
  assert.strictEqual(result.nameText, 'AURORA TEST TEAM');
  assert.strictEqual(result.nameId, 4294957700);
  assert.strictEqual(result.name1Text, 'AURORA TEST TEAM');
  assert.strictEqual(result.name1Id, 4294957700);
  assert.deepStrictEqual(result.sharedNameTeamIds, []);
  assert.strictEqual(result.outputBytes, before.length);
  assert.strictEqual(result.sourceBytes, before.length);
  assert.strictEqual(fixtureHash(), FIXTURE_SHA256, 'the fixture must not be modified');
  assert.strictEqual(result.changedFieldsAt.length, 2);
  assert.strictEqual(result.changedFieldsAt[1] - result.changedFieldsAt[0], 4);

  const after = fs.readFileSync(output);
  const allowed = new Set();
  for (const at of result.changedFieldsAt) for (let i = 0; i < 4; i += 1) allowed.add(at + i);
  const diffs = [];
  for (let i = 0; i < before.length; i += 1) if (before[i] !== after[i]) diffs.push(i);
  assert.strictEqual(diffs.length, 8, 'exactly the two u32 name ids change');
  for (const offset of diffs) assert.ok(allowed.has(offset), `unexpected changed byte ${offset}`);
  assert.strictEqual(after.readUInt32LE(result.changedFieldsAt[0]), 4294957700);
  assert.strictEqual(after.readUInt32LE(result.changedFieldsAt[1]), 4294957700);

  const reopen = service().inspect(output, { engSdb: sdb });
  assert.strictEqual(reopen.count, 50);
  assert.strictEqual(reopen.teams.find((team) => team.teamId === 100).name0Text, 'AURORA TEST TEAM');
  assert.deepStrictEqual(reopen.teams.find((team) => team.teamId === 100).members, [1342, 1343]);
  const beforeInspect = service().inspect(FIXTURE);
  for (const team of beforeInspect.teams) {
    if (team.teamId === 100 || team.teamId === null) continue;
    const match = reopen.teams.find((entry) => entry.teamId === team.teamId);
    assert.deepStrictEqual(match.members, team.members, `team ${team.teamId} members must not change`);
  }
});

test('rename accepts an explicit name id and a separate name_1 id', () => {
  const dir = tempDir();
  const sdb = makeSdb(dir);
  const output = path.join(dir, 'TeamsTable-renamed-ids.jsfb');
  const result = service().renameTeam({
    file: FIXTURE,
    teamId: 100,
    engSdb: sdb,
    nameId: 4294957701,
    name1Id: 4294957700,
    output
  });
  assert.strictEqual(result.nameId, 4294957701);
  assert.strictEqual(result.nameText, 'AURORA TEST TEAM (ALT)');
  assert.strictEqual(result.name1Id, 4294957700);
  assert.strictEqual(result.name1Text, 'AURORA TEST TEAM');
  const reopen = service().inspect(output, { engSdb: sdb });
  const team = reopen.teams.find((entry) => entry.teamId === 100);
  assert.strictEqual(team.name0, 4294957701);
  assert.strictEqual(team.name1, 4294957700);
});

test('rename picks the lowest id when several ENG.sdb records share the text', () => {
  const dir = tempDir();
  const sdb = makeSdb(dir);
  const result = service().renameTeam({ file: FIXTURE, teamId: 100, engSdb: sdb, name: 'DUPLICATE TEST NAME', output: path.join(dir, 'dup-name.jsfb') });
  assert.strictEqual(result.nameId, 4294957702);
  assert.deepStrictEqual(result.matchedNameIds, [4294957702, 4294957703]);
});

test('rename refuses ambiguous or unproven ids and leaves no output file', () => {
  const dir = tempDir();
  const sdb = makeSdb(dir);
  const output = path.join(dir, 'never.jsfb');
  const base = { file: FIXTURE, teamId: 100, engSdb: sdb, output };

  assert.throws(() => service().renameTeam({ ...base, name: 'NOT IN THIS SDB' }), /is not an existing string|never adds names to ENG\.sdb/);
  assert.throws(() => service().renameTeam({ ...base, nameId: 4294959999 }), /does not exist/);
  assert.throws(() => service().renameTeam({ ...base, name: 'AURORA TEST TEAM', expectedName0: 123 }), /The table changed since it was inspected/);
  assert.throws(() => service().renameTeam({ ...base, name: 'AURORA TEST TEAM', expectedName1: 123 }), /The table changed since it was inspected/);
  assert.throws(() => service().renameTeam({ ...base, name: 'AURORA TEST TEAM', expectedTeamId: 99 }), /expected team id 99/);
  assert.throws(() => service().renameTeam({ ...base, name: 'AURORA TEST TEAM', expectedRowIndex: 3 }), /expected row 4/);
  assert.throws(() => service().renameTeam({ ...base, name: 'MOTOR CITY MACHINE GUNS' }), /already uses the name/);
  assert.throws(() => service().renameTeam({ file: FIXTURE, teamId: 65535, engSdb: sdb, name: 'AURORA TEST TEAM', output }), /sentinel slot/);
  assert.throws(() => service().renameTeam({ ...base, name: 'AURORA TEST TEAM', engSdb: path.join(dir, 'missing.sdb') }), /ENG\.sdb not found/);
  assert.throws(() => service().renameTeam({ file: FIXTURE, teamId: 100, name: 'AURORA TEST TEAM', output }), /Choose the matching Sdb\/ENG\.sdb/);
  assert.strictEqual(fs.existsSync(output), false, 'a refused rename must not leave a file');
});

test('rename refuses duplicate team ids in the table', () => {
  const dir = tempDir();
  const sdb = makeSdb(dir);
  const clone = path.join(dir, 'clone.jsfb');
  service().createTeam({ file: FIXTURE, output: clone, templateTeamId: 100, newTeamId: 14040 });
  const buffer = fs.readFileSync(clone);
  const { readHeader, followChain, readVector, tableAt, fieldByIndex } = require(path.join(repoRoot, 'animation', 'tools', 'jsfb-append-lib.js'));
  const header = readHeader(buffer, 'Team');
  const vector = readVector(buffer, followChain(buffer, header.root, [0]));
  const record = tableAt(buffer, vector.tables[vector.count - 1]);
  buffer.writeUInt16LE(65, fieldByIndex(record, 0).at);
  const detailField = fieldByIndex(record, 1);
  const detail = tableAt(buffer, detailField.at + buffer.readUInt32LE(detailField.at));
  buffer.writeUInt16LE(65, fieldByIndex(detail, 0).at);
  const duplicate = path.join(dir, 'duplicate.jsfb');
  fs.writeFileSync(duplicate, buffer);

  assert.throws(
    () => service().renameTeam({ file: duplicate, teamId: 65, engSdb: sdb, name: 'AURORA TEST TEAM', output: path.join(dir, 'nope.jsfb') }),
    /appears in 2 rows/
  );
});

test('rename refuses to overwrite and never writes the source', () => {
  const dir = tempDir();
  const sdb = makeSdb(dir);
  const output = path.join(dir, 'renamed-taken.jsfb');
  fs.writeFileSync(output, 'occupied');
  assert.throws(
    () => service().renameTeam({ file: FIXTURE, teamId: 100, engSdb: sdb, name: 'AURORA TEST TEAM', output }),
    /Refusing to overwrite an existing file/
  );
  assert.strictEqual(fs.readFileSync(output, 'utf8'), 'occupied');
  assert.throws(
    () => service().renameTeam({ file: FIXTURE, teamId: 100, engSdb: sdb, name: 'AURORA TEST TEAM', output: FIXTURE }),
    /different output path/
  );
});

// ------------------------------------------------------------------- delete ---

test('delete removes exactly one top-level slot and keeps every surviving team', () => {
  const dir = tempDir();
  const output = path.join(dir, 'TeamsTable-deleted.jsfb');
  const before = fixtureBuffer();
  const beforeInspect = service().inspect(FIXTURE);
  const result = service().deleteTeam({ file: FIXTURE, teamId: 1, expectedTeamId: 1, expectedRowIndex: 3, output });

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.teamId, 1);
  assert.strictEqual(result.removedRow, 3);
  assert.strictEqual(result.beforeCount, 50);
  assert.strictEqual(result.afterCount, 49);
  assert.deepStrictEqual(result.removedMembers, [1032, 1221, 1220, 1219]);
  assert.strictEqual(result.outputBytes, result.sourceBytes, 'this transform compacts the slot array in place');
  assert.strictEqual(fixtureHash(), FIXTURE_SHA256, 'the fixture must not be modified');

  const after = fs.readFileSync(output);
  const { readHeader, followChain, readVector } = require(path.join(repoRoot, 'animation', 'tools', 'jsfb-append-lib.js'));
  const header = readHeader(after, 'Team');
  const vector = readVector(after, followChain(after, header.root, [0]));
  assert.strictEqual(vector.count, 49);
  assert.strictEqual(after.readUInt32LE(24), 49);

  // Every payload byte after the old vector is byte-identical: no record,
  // detail, vtable or child vector moved.
  const oldVectorEnd = 24 + 4 + 50 * 4;
  assert.strictEqual(before.subarray(oldVectorEnd).compare(after.subarray(oldVectorEnd)), 0);
  assert.strictEqual(before.subarray(0, 24).compare(after.subarray(0, 24)), 0);

  // Each surviving slot points at exactly the record the same team used before.
  for (let newIndex = 0; newIndex < vector.count; newIndex += 1) {
    const oldIndex = newIndex < 3 ? newIndex : newIndex + 1;
    const oldSlot = 24 + 4 + oldIndex * 4;
    const newSlot = 24 + 4 + newIndex * 4;
    const oldTarget = before.readUInt32LE(oldSlot) ? oldSlot + before.readUInt32LE(oldSlot) : null;
    const newTarget = after.readUInt32LE(newSlot) ? newSlot + after.readUInt32LE(newSlot) : null;
    assert.strictEqual(newTarget, oldTarget, `slot ${newIndex} must resolve to the old record`);
  }

  const reopen = service().inspect(output);
  assert.strictEqual(reopen.count, 49);
  assert.strictEqual(reopen.readableTeams, beforeInspect.readableTeams - 1);
  assert.ok(!reopen.teams.some((team) => team.teamId === 1), 'team 1 must be gone');
  const surviving = beforeInspect.teams.filter((team) => team.teamId !== 1);
  assert.strictEqual(reopen.teams.length, surviving.length);
  for (let index = 0; index < surviving.length; index += 1) {
    assert.strictEqual(reopen.teams[index].teamId, surviving[index].teamId, `row ${index} id must be unchanged`);
    assert.deepStrictEqual(reopen.teams[index].members, surviving[index].members, `row ${index} members must be unchanged`);
  }
});

test('delete handles the last row and a row after the unreadable slot', () => {
  const dir = tempDir();
  const last = service().deleteTeam({ file: FIXTURE, teamId: 100, output: path.join(dir, 'last.jsfb') });
  assert.strictEqual(last.removedRow, 49);
  assert.strictEqual(last.afterCount, 49);
  const lastReopen = service().inspect(last.output);
  assert.ok(!lastReopen.teams.some((team) => team.teamId === 100));
  assert.strictEqual(lastReopen.teams[48].teamId, 99);

  const middle = service().deleteTeam({ file: FIXTURE, teamId: 12, output: path.join(dir, 'middle.jsfb') });
  assert.strictEqual(middle.afterCount, 49);
  const middleReopen = service().inspect(middle.output);
  assert.ok(!middleReopen.teams.some((team) => team.teamId === 12));
  assert.strictEqual(middleReopen.unreadableRows, 1, 'the unrelated unreadable slot is preserved');
  assert.deepStrictEqual(middleReopen.teams.find((team) => team.teamId === 18).members, service().inspect(FIXTURE).teams.find((team) => team.teamId === 18).members);
});

test('delete refuses sentinel, unknown, mismatched and duplicate ids and leaves no file', () => {
  const dir = tempDir();
  const output = path.join(dir, 'never.jsfb');
  assert.throws(() => service().deleteTeam({ file: FIXTURE, teamId: 65535, output }), /sentinel slot/);
  assert.throws(() => service().deleteTeam({ file: FIXTURE, teamId: 65436, output }), /sentinel slot/);
  assert.throws(() => service().deleteTeam({ file: FIXTURE, teamId: 4242, output }), /was not found/);
  assert.throws(() => service().deleteTeam({ file: FIXTURE, teamId: 65, expectedTeamId: 66, output }), /expected team id 66/);
  assert.throws(() => service().deleteTeam({ file: FIXTURE, teamId: 65, expectedRowIndex: 9, output }), /expected row 10/);
  assert.strictEqual(fs.existsSync(output), false);

  const clone = path.join(dir, 'clone.jsfb');
  service().createTeam({ file: FIXTURE, output: clone, templateTeamId: 100, newTeamId: 14041 });
  const buffer = fs.readFileSync(clone);
  const { readHeader, followChain, readVector, tableAt, fieldByIndex } = require(path.join(repoRoot, 'animation', 'tools', 'jsfb-append-lib.js'));
  const header = readHeader(buffer, 'Team');
  const vector = readVector(buffer, followChain(buffer, header.root, [0]));
  const record = tableAt(buffer, vector.tables[vector.count - 1]);
  buffer.writeUInt16LE(100, fieldByIndex(record, 0).at);
  const detailField = fieldByIndex(record, 1);
  const detail = tableAt(buffer, detailField.at + buffer.readUInt32LE(detailField.at));
  buffer.writeUInt16LE(100, fieldByIndex(detail, 0).at);
  const duplicate = path.join(dir, 'duplicate.jsfb');
  fs.writeFileSync(duplicate, buffer);
  assert.throws(
    () => service().deleteTeam({ file: duplicate, teamId: 100, output: path.join(dir, 'dup.jsfb') }),
    /appears in 2 rows/
  );
});

test('delete refuses to overwrite and keeps an existing file byte-identical', () => {
  const dir = tempDir();
  const output = path.join(dir, 'occupied.jsfb');
  fs.writeFileSync(output, 'occupied');
  assert.throws(
    () => service().deleteTeam({ file: FIXTURE, teamId: 65, output }),
    /Refusing to overwrite an existing file/
  );
  assert.strictEqual(fs.readFileSync(output, 'utf8'), 'occupied');
  assert.throws(
    () => service().deleteTeam({ file: FIXTURE, teamId: 65, output: FIXTURE }),
    /different output path/
  );
});

test('a post-write validation failure removes the new output file', () => {
  const dir = tempDir();
  const output = path.join(dir, 'cleanup.jsfb');
  const realRead = fs.readFileSync;
  fs.readFileSync = function patchedRead(file) {
    const buffer = realRead.apply(fs, arguments);
    if (path.resolve(String(file)) === path.resolve(output)) return Buffer.alloc(buffer.length);
    return buffer;
  };
  try {
    assert.throws(
      () => service().deleteTeam({ file: FIXTURE, teamId: 65, output }),
      /validation failed|expected identifier|file too short/
    );
  } finally {
    fs.readFileSync = realRead;
  }
  assert.strictEqual(fs.existsSync(output), false, 'the failed output must be deleted');
});

test('delete then clone still produces coherent teams', () => {
  const dir = tempDir();
  const deleted = path.join(dir, 'deleted.jsfb');
  service().deleteTeam({ file: FIXTURE, teamId: 12, output: deleted });
  const cloned = path.join(dir, 'deleted-clone.jsfb');
  const result = service().createTeam({ file: deleted, output: cloned, templateTeamId: 100, newTeamId: 14042 });
  assert.strictEqual(result.createdRow, 49);
  const reopen = service().inspect(cloned);
  assert.strictEqual(reopen.count, 50);
  assert.deepStrictEqual(reopen.teams.find((team) => team.teamId === 14042).members, [1342, 1343]);
});

test('the real 2K26 SDB resolves renamed ids through both measured pool encodings', () => {
  const candidates = [skeletonSdb, recentSdb].filter((file) => fs.existsSync(file));
  assert.ok(candidates.length > 0, 'one real ENG.sdb fixture must be available');
  const dir = tempDir();
  for (const sdb of candidates) {
    const output = path.join(dir, `renamed-${path.basename(path.dirname(path.dirname(sdb)))}-${Math.random().toString(16).slice(2)}.jsfb`);
    const result = service().renameTeam({ file: FIXTURE, teamId: 100, engSdb: sdb, name: 'THE BLOODLINE', output });
    assert.strictEqual(result.beforeName0Text, 'MOTOR CITY MACHINE GUNS');
    assert.strictEqual(result.nameText, 'THE BLOODLINE');
    assert.ok(result.sharedNameTeamIds.includes(1), 'team 1 already uses THE BLOODLINE');
    const reopen = service().inspect(output, { engSdb: sdb });
    assert.strictEqual(reopen.teams.find((team) => team.teamId === 100).name0Text, 'THE BLOODLINE');
  }
});

// The native v116 2K26 table is 46 rows / 17,168 bytes with 28-byte detail
// tables (six fields) instead of the 50-row / 20,248-byte legacy-layout
// fixture. Rename and delete are shape-driven, so the same operations must
// work there too. Gated on the local extraction + the newer 2K26 SDB.
test('the native 2K26 v116 table supports rename and delete', (t) => {
  const v116 = process.env.AURORA_2K26_TEAMS_TABLE ||
    path.join('D:', 'games', '2k26-extracts-2', 'aurora-full-extract-v116-20260903-221507', 'Root', 'Stable', 'TeamsTable.jsfb');
  if (!fs.existsSync(v116) || !fs.existsSync(recentSdb)) {
    t.skip('the v116 extraction and the newer 2K26 ENG.sdb are not present');
    return;
  }
  const dir = tempDir();
  const inspection = service().inspect(v116, { engSdb: recentSdb });
  assert.strictEqual(inspection.count, 46);
  assert.strictEqual(inspection.bytes, 17168);
  assert.strictEqual(inspection.teams.find((team) => team.teamId === 7).name0Text, 'THE STREET PROFITS');

  const deleted = service().deleteTeam({ file: v116, teamId: 6, output: path.join(dir, 'v116-deleted.jsfb') });
  assert.strictEqual(deleted.beforeCount, 46);
  assert.strictEqual(deleted.afterCount, 45);
  const afterDelete = service().inspect(deleted.output);
  assert.ok(!afterDelete.teams.some((team) => team.teamId === 6));
  assert.deepStrictEqual(afterDelete.teams.find((team) => team.teamId === 7).members, [744, 740, 1039]);

  const renamed = service().renameTeam({ file: v116, teamId: 7, engSdb: recentSdb, name: 'THE BLOODLINE', output: path.join(dir, 'v116-renamed.jsfb') });
  assert.strictEqual(renamed.beforeName0Text, 'THE STREET PROFITS');
  const afterRename = service().inspect(renamed.output, { engSdb: recentSdb });
  assert.strictEqual(afterRename.teams.find((team) => team.teamId === 7).name0Text, 'THE BLOODLINE');
  assert.deepStrictEqual(afterRename.teams.find((team) => team.teamId === 7).members, [744, 740, 1039]);
});
