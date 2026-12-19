'use strict';
// Structural duplicate-record writer: service-level proof on real tables plus a
// synthetic inline-struct fixture, refusal cases, and the IPC/preload surface.
//
// Every success assertion is backed by re-reading the written file through the
// service (listDuplicateTargets) and comparing the reported before/after values;
// nothing here claims that the game accepts the new row.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createJsfbEditorService } = require('../../umbrella-app/electron/services/jsfb-editor-service');
const { tableAt, readVector, readHeader, fieldByIndex } = require('./jsfb-append-lib');

const repoRoot = path.join(__dirname, '..', '..');
const appRoot = path.join(repoRoot, 'umbrella-app', 'app');
const fixtureRoot = path.join(__dirname, '..', 'analysis', 'this-is-the-test-cak', 'extracted-root');
const skeleton = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe');

function service() {
  return createJsfbEditorService({
    appRoot,
    bundledToolPath: (...parts) => path.join(appRoot, 'tools', ...parts)
  });
}

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'jsfb-dup-test-'));
}

function sha256(file) {
  return require('crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function readId(buffer, tableOffset, fieldId) {
  const table = tableAt(buffer, tableOffset);
  const field = table && fieldByIndex(table, fieldId);
  if (!field) return null;
  if (field.size === 1) return buffer.readUInt8(field.at);
  if (field.size === 2) return buffer.readUInt16LE(field.at);
  if (field.size === 4) return buffer.readUInt32LE(field.at);
  return null;
}

const FIXTURES = {
  characterMapping: path.join(fixtureRoot, 'Characters', 'CharacterMapping.jsfb'),
  charProfileTable: path.join(fixtureRoot, 'Roster', 'CharProfileTable.jsfb'),
  characterMoveSet: path.join(fixtureRoot, 'Roster', 'CharMoveSetDataTable.jsfb'),
  camMoveData: path.join(fixtureRoot, 'MoveData', 'CAMMoveData.jsfb'),
  teamsTable: path.join(skeleton, 'Stable', 'TeamsTable.jsfb'),
  musicList: path.join(skeleton, 'Audio', 'MusicList.jsfb'),
  arenaData: path.join(skeleton, 'Arena', 'ArenaData.jsfb'),
  nameplateData: path.join(skeleton, 'CreateShow', 'NameplateData.jsfb'),
  propsPositions: path.join(skeleton, 'Environment', 'EnvironmentSetup', 'PropsPositions.jsfb'),
  cutsceneNoRegistry: path.join(skeleton, 'Cutscene', 'CutsceneNoRegistry.jsfb'),
  movieDataTable: path.join(skeleton, 'Movies', 'MovieDataTable.jsfb'),
  hideControl: path.join(skeleton, 'Hide', 'HideCtrlData.hidelink.jsfb')
};

test('duplicate targets: the root vector and its records are discovered', () => {
  const targets = service().listDuplicateTargets(FIXTURES.characterMapping);
  assert.equal(targets.schema, 'aurora-forge-jsfb-duplicate-targets/v1');
  assert.equal(targets.identifier, 'Char');
  const rootVector = targets.vectors.find((vector) => vector.vectorOffset === 28);
  assert.ok(rootVector, 'root vector @28 is discovered');
  assert.equal(rootVector.count, 913);
  assert.equal(rootVector.ownerTable, 20);
  assert.equal(rootVector.identity.width, 2);
  assert.equal(rootVector.records[0].offset, 67068);
  assert.equal(rootVector.records[0].idField.value, readId(fs.readFileSync(FIXTURES.characterMapping), 67068, 0));
});

test('duplicates a CharacterMapping record into a new file and re-reads it', () => {
  const dir = tempDir();
  try {
    const input = FIXTURES.characterMapping;
    const inputHash = sha256(input);
    const output = path.join(dir, 'CharacterMapping-dup.jsfb');
    const result = service().duplicateRecord(input, output, { recordIndex: 912, newId: 2348 });

    assert.equal(result.kind, 'table');
    assert.equal(result.schema, 'aurora-forge-jsfb-duplicate/v1');
    assert.equal(result.bytesAfter, result.bytesBefore + result.bytesDelta);
    assert.ok(result.bytesDelta > 0);
    assert.notEqual(result.sha256Before, result.sha256After);
    assert.equal(result.sha256Before, inputHash, 'input hash is unchanged');
    assert.equal(sha256(input), inputHash, 'input file was not modified');
    assert.equal(sha256(output), result.sha256After, 'output hash matches the report');

    assert.equal(result.vector.offset, 28);
    assert.equal(result.countBefore, 913);
    assert.equal(result.countAfter, 914);
    assert.equal(result.appended.index, 913);
    assert.deepEqual(result.appended.identity, { field: 0, width: 2, value: 2348 });
    assert.deepEqual(result.sharedChildTargets, []);
    assert.equal(result.verification.countDelta, 1);
    assert.equal(result.verification.existingRowsIdentical, 913);
    assert.equal(result.verification.appendedRowPresent, true);
    assert.equal(result.verification.referencesVerified, 1828);
    assert.equal(result.verification.tablesAfter, result.verification.tablesBefore + 1);

    const reread = service().listDuplicateTargets(output);
    const vector = reread.vectors.find((entry) => entry.vectorOffset === 28);
    assert.equal(vector.count, 914, 're-read vector holds one more record');

    const buffer = fs.readFileSync(output);
    const vectorInfo = readVector(buffer, 28);
    assert.equal(readId(buffer, vectorInfo.tables[913], 0), 2348, 're-read last record carries the new identity');
    assert.ok(tableAt(buffer, readHeader(buffer).root), 're-read root table resolves');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('duplicates a CharProfileTable record and reports the shared child table', () => {
  const dir = tempDir();
  try {
    const output = path.join(dir, 'CharProfileTable-dup.jsfb');
    const result = service().duplicateRecord(FIXTURES.charProfileTable, output, { recordIndex: 1025, newId: 2348 });
    assert.equal(result.countBefore, 1026);
    assert.equal(result.countAfter, 1027);
    assert.equal(result.appended.identity.value, 2348);
    assert.equal(result.appended.objectBytes, 12);
    assert.equal(result.sharedChildTargets.length, 1, 'the outer row points at one shared child');
    assert.equal(result.sharedChildTargets[0].field, 1);
    assert.equal(result.sharedChildTargets[0].kind, 'table');
    assert.equal(result.verification.tablesAfter, result.verification.tablesBefore + 1);

    const reread = service().listDuplicateTargets(output);
    const vector = reread.vectors.find((entry) => entry.vectorOffset === 20);
    assert.equal(vector.count, 1027);
    const buffer = fs.readFileSync(output);
    const created = tableAt(buffer, readVector(buffer, 20).tables[1026]);
    assert.equal(readId(buffer, created.table, 0), 2348);
    const childField = fieldByIndex(created, 1);
    assert.ok(tableAt(buffer, childField.at + buffer.readUInt32LE(childField.at)), 'shared child resolves in the re-read file');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('duplicates a TeamsTable record and re-reads the new stable row', () => {
  const dir = tempDir();
  try {
    const output = path.join(dir, 'TeamsTable-dup.jsfb');
    const result = service().duplicateRecord(FIXTURES.teamsTable, output, { recordIndex: 49, newId: 7000 });
    assert.equal(result.countBefore, 50);
    assert.equal(result.countAfter, 51);
    assert.equal(result.appended.identity.width, 2);
    assert.equal(result.sharedChildTargets.length, 1);
    const reread = service().listDuplicateTargets(output);
    const vector = reread.vectors.find((entry) => entry.vectorOffset === 24);
    assert.equal(vector.count, 51);
    const buffer = fs.readFileSync(output);
    assert.equal(readId(buffer, readVector(buffer, 24).tables[50], 0), 7000);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('duplicates one record in each structurally verified field-only table', () => {
  const cases = [
    { file: FIXTURES.musicList, index: 736, id: 9000, width: 4 },
    { file: FIXTURES.arenaData, index: 199, id: 9000, width: 4 },
    { file: FIXTURES.nameplateData, index: 146, id: 9000, width: 4 },
    { file: FIXTURES.propsPositions, index: 26, id: 200, width: 1 }
  ];
  const dir = tempDir();
  try {
    for (const entry of cases) {
      const output = path.join(dir, path.basename(entry.file, '.jsfb') + '-dup.jsfb');
      const result = service().duplicateRecord(entry.file, output, { recordIndex: entry.index, newId: entry.id });
      assert.equal(result.appended.identity.width, entry.width, path.basename(entry.file) + ' identity width');
      assert.equal(result.countAfter, result.countBefore + 1);
      assert.equal(result.verification.existingRowsIdentical, result.countBefore);
      const reread = service().listDuplicateTargets(output);
      const vector = reread.vectors.find((candidate) => candidate.vectorOffset === result.vector.offset);
      assert.equal(vector.count, result.countAfter, path.basename(entry.file) + ' re-read count');
      const buffer = fs.readFileSync(output);
      const appended = readVector(buffer, result.vector.offset).tables[result.appended.index];
      assert.equal(readId(buffer, appended, 0), entry.id, path.basename(entry.file) + ' re-read identity');
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('accepts a record table offset instead of a record index', () => {
  const dir = tempDir();
  try {
    const output = path.join(dir, 'offset.jsfb');
    const result = service().duplicateRecord(FIXTURES.characterMapping, output, { recordOffset: 67068, newId: 2350 });
    assert.equal(result.template.index, 0);
    assert.equal(result.appended.identity.value, 2350);
    assert.equal(result.countAfter, 914);

    const output2 = path.join(dir, 'offset2.jsfb');
    const result2 = service().duplicateRecord(FIXTURES.characterMapping, output2, {
      vectorOffset: 28,
      tableOffset: 67068,
      newId: 2351
    });
    assert.equal(result2.vector.offset, 28);
    assert.equal(result2.verification.countDelta, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('refuses an identity that already exists in the same vector', () => {
  const dir = tempDir();
  try {
    const buffer = fs.readFileSync(FIXTURES.characterMapping);
    const existing = readId(buffer, 67068, 0);
    assert.throws(
      () => service().duplicateRecord(FIXTURES.characterMapping, path.join(dir, 'clash.jsfb'), { recordIndex: 912, newId: existing }),
      /already exists in this table/
    );
    assert.equal(fs.existsSync(path.join(dir, 'clash.jsfb')), false, 'no partial output is written');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('refuses to overwrite an output file and refuses the input path', () => {
  const dir = tempDir();
  try {
    const output = path.join(dir, 'existing.jsfb');
    fs.writeFileSync(output, 'do not replace');
    assert.throws(
      () => service().duplicateRecord(FIXTURES.characterMapping, output, { recordIndex: 0, newId: 3000 }),
      /refusing to overwrite/
    );
    assert.equal(fs.readFileSync(output, 'utf8'), 'do not replace');
    assert.throws(
      () => service().duplicateRecord(FIXTURES.characterMapping, FIXTURES.characterMapping, { recordIndex: 0, newId: 3000 }),
      /different from the input/
    );
    assert.throws(
      () => service().duplicateRecord(FIXTURES.characterMapping, path.join(dir, 'out.bin'), { recordIndex: 0, newId: 3000 }),
      /must end in \.jsfb/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('refuses tables whose reference shape is ambiguous', () => {
  const dir = tempDir();
  try {
    assert.throws(
      () => service().duplicateRecord(FIXTURES.cutsceneNoRegistry, path.join(dir, 'cutscene.jsfb'), { recordIndex: 0, newId: 9000 }),
      /ambiguous reference .*refusing this table shape/
    );
    assert.equal(fs.existsSync(path.join(dir, 'cutscene.jsfb')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('refuses a file without a root record vector instead of guessing one', () => {
  const dir = tempDir();
  try {
    assert.throws(
      () => service().duplicateRecord(FIXTURES.movieDataTable, path.join(dir, 'movie.jsfb'), { recordIndex: 0, newId: 9000 }),
      /without a usable root vector|no table-record vector/
    );
    assert.throws(
      () => service().duplicateRecord(FIXTURES.movieDataTable, path.join(dir, 'movie2.jsfb'), { recordOffset: 12, newId: 9000 }),
      /not an element of any table-record vector/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('refuses entitlement/hide-control data', () => {
  assert.throws(
    () => service().listDuplicateTargets(FIXTURES.hideControl),
    /outside this editor/
  );
});

// Minimal JSFB with a root table, an inline struct vector (8-byte entries with
// a name-id first word) and a child table placed after the array so the append
// has to repair a uoffset that crosses the insertion point.
function buildStructFixture() {
  const buffer = Buffer.alloc(64);
  buffer.writeUInt32LE(16, 0);
  buffer.write('Prop', 4, 'ascii');
  buffer.writeUInt16LE(8, 8);
  buffer.writeUInt16LE(12, 10);
  buffer.writeUInt16LE(4, 12);
  buffer.writeUInt16LE(8, 14);
  buffer.writeInt32LE(8, 16);
  buffer.writeUInt32LE(8, 20);
  buffer.writeUInt32LE(36, 24);
  buffer.writeUInt32LE(3, 28);
  buffer.writeUInt32LE(0xffffd000, 32);
  buffer.writeUInt32LE(100, 36);
  buffer.writeUInt32LE(0xffffd004, 40);
  buffer.writeUInt32LE(101, 44);
  buffer.writeUInt32LE(0xffffd008, 48);
  buffer.writeUInt32LE(102, 52);
  buffer.writeUInt16LE(4, 56);
  buffer.writeUInt16LE(4, 58);
  buffer.writeInt32LE(4, 60);
  return buffer;
}

test('duplicates an inline struct entry, repairs its uoffset and re-reads it', () => {
  const dir = tempDir();
  try {
    const input = path.join(dir, 'struct.jsfb');
    fs.writeFileSync(input, buildStructFixture());
    const output = path.join(dir, 'struct-dup.jsfb');
    const result = service().duplicateStructRecord(input, output, { valueOffset: 32, newValue: 200 });
    assert.equal(result.kind, 'struct');
    assert.equal(result.vector.structSize, 8);
    assert.equal(result.countBefore, 3);
    assert.equal(result.countAfter, 4);
    assert.equal(result.appended.index, 3);
    assert.equal(result.appended.fieldOffset, 0);
    assert.equal(result.appended.value, 200);
    assert.equal(result.verification.previousEntriesIdentical, 3);
    assert.equal(result.verification.referencesShifted, 3);
    assert.equal(result.bytesDelta, 8);

    const reread = fs.readFileSync(output);
    assert.equal(reread.readUInt32LE(28), 4, 'vector count is bumped');
    assert.equal(reread.readUInt32LE(56), 200, 'appended entry carries the new value');
    assert.equal(reread.readUInt32LE(60), 100, 'appended entry keeps the template data');
    assert.equal(reread.readUInt32LE(24) + 24, 68, 'root child reference moved with the insertion');
    assert.ok(tableAt(reread, 24 + reread.readUInt32LE(24)), 'child table still resolves');

    assert.throws(
      () => service().duplicateStructRecord(input, path.join(dir, 'struct-clash.jsfb'), { valueOffset: 36, newValue: 101 }),
      /already exists in this struct array/
    );
    assert.throws(
      () => service().duplicateStructRecord(input, path.join(dir, 'struct-size.jsfb'), { valueOffset: 32, newValue: 201, structSize: 12 }),
      /no inline struct array/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('IPC and preload surface: channels, save dialog and report', async () => {
  const dir = tempDir();
  try {
    const ipc = require('../../umbrella-app/electron/ipc/jsfb-structure-ipc');
    const bridge = require('../../umbrella-app/electron/preload/jsfb-structure-bridge');
    assert.equal(bridge.name, 'jsfbStructure');
    assert.deepEqual(bridge.methods, {
      targets: 'desktop:jsfb-structure-targets',
      duplicateRecord: 'desktop:jsfb-structure-duplicate-record',
      duplicateStruct: 'desktop:jsfb-structure-duplicate-struct'
    });

    const handlers = new Map();
    const output = path.join(dir, 'ipc-duplicate.jsfb');
    let cancelNext = false;
    ipc.register(
      (channel, handler) => handlers.set(channel, handler),
      {
        app: {},
        dialog: {
          showSaveDialog: async () => (cancelNext ? { canceled: true } : { canceled: false, filePath: output })
        },
        fs,
        path,
        bundledToolPath: (...parts) => path.join(appRoot, 'tools', ...parts),
        modsDefaultPath: () => dir
      }
    );
    for (const channel of Object.values(bridge.methods)) {
      assert.equal(typeof handlers.get(channel), 'function', channel + ' is registered');
    }

    const targets = await handlers.get(bridge.methods.targets)({}, { file: FIXTURES.characterMapping });
    assert.equal(targets.ok, true);
    assert.equal(targets.targets.vectors[0].vectorOffset, 28);

    const report = await handlers.get(bridge.methods.duplicateRecord)({}, {
      file: FIXTURES.characterMapping,
      recordIndex: 912,
      newId: 2349
    });
    assert.equal(report.ok, true);
    assert.equal(report.countAfter, 914);
    assert.equal(report.output, output);
    assert.ok(fs.existsSync(output));

    cancelNext = true;
    const canceled = await handlers.get(bridge.methods.duplicateRecord)({}, { file: FIXTURES.characterMapping, recordIndex: 0, newId: 1 });
    assert.equal(canceled.ok, false);
    assert.equal(canceled.canceled, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
