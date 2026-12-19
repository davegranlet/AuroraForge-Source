'use strict';

// Entry Studio had no field-level writer. This proves one field is written into the seeded work
// tree, read back from the saved file, that a backup is kept, and that a structural reference is
// refused with its reason.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createEntryStudioService } = require('./entry-studio-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const skeleton = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe');
const tool = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'jsfb-field-editor.js'));

function harness() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-entry-field-'));
  const tree = path.join(userDataDir, 'entry-studio', 'BakeMe');
  fs.mkdirSync(path.join(tree, 'Entrances'), { recursive: true });
  fs.copyFileSync(path.join(skeleton, 'Entrances/EntranceListData.jsfb'), path.join(tree, 'Entrances', 'EntranceListData.jsfb'));
  fs.copyFileSync(path.join(skeleton, 'Entrances/VictoryListData.jsfb'), path.join(tree, 'Entrances', 'VictoryListData.jsfb'));
  const service = createEntryStudioService({
    appRoot,
    userDataDir,
    bundledToolPath: (...parts) => path.join(appRoot, 'tools', ...parts)
  });
  return { userDataDir, tree, service };
}

const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('an entrance table field is written, read back, and a timestamped backup is kept', () => {
  const { userDataDir, tree, service } = harness();
  try {
    const listing = service.listTableFields({ key: 'entrance' });
    assert.ok(listing.count > 80000, 'the entrance table must be fully listed: ' + listing.count);
    const pick = listing.fields.find((row) => row.width === 4 && !row.structural);
    assert.ok(pick, 'a data field must exist');

    const file = path.join(tree, 'Entrances', 'EntranceListData.jsfb');
    const before = sha(file);
    const next = (pick.value + 3) >>> 0;
    const result = service.writeTableField({ key: 'entrance', table: pick.table, field: pick.field, value: next });

    assert.strictEqual(result.readBackMatches, true, 'the saved file must hold the new value');
    assert.strictEqual(result.readBack.value, next);
    assert.strictEqual(result.sourceSha256, before, 'the report carries the pre-edit hash');
    assert.notStrictEqual(sha(file), before, 'the working file must change');
    assert.ok(result.backup && fs.existsSync(result.backup), 'a timestamped backup must exist');
    const backupRows = tool.listFields(result.backup);
    const backup = backupRows.find((row) => row.table === pick.table && row.field === pick.field);
    assert.strictEqual(backup.value, pick.value, 'the backup must hold the original value');
  } finally {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('a structural reference is refused with its reason and the working file is untouched', () => {
  const { userDataDir, tree, service } = harness();
  try {
    const file = path.join(tree, 'Entrances', 'EntranceListData.jsfb');
    const before = sha(file);
    const listing = service.listTableFields({ key: 'entrance' });
    const structural = listing.fields.find((row) => row.structural);
    assert.ok(structural, 'the table must contain references');
    assert.throws(
      () => service.writeTableField({ key: 'entrance', table: structural.table, field: structural.field, value: 0 }),
      /structure/i
    );
    assert.strictEqual(sha(file), before, 'nothing changes when the write is refused');
  } finally {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});
