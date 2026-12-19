'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createTeamEditorService } = require('./team-editor-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const repo = path.join(__dirname, '..', '..', '..');
const fixtures = path.join(repo, 'animation', 'tools', 'fixtures', 'stable');

function sha(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}
function tempRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-stable-'));
  for (const [rel, name] of [['Stable/StableAnnounceStrings.jsfb', 'StableAnnounceStrings.jsfb'], ['Cutscene/ListData/StableEntranceListData.jsfb', 'StableEntranceListData.jsfb']]) {
    const target = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(fixtures, name), target);
  }
  return dir;
}
function service() {
  return createTeamEditorService({ appRoot });
}

test('inspectStableTables reads both stable tables', () => {
  const root = tempRoot();
  try {
    const report = service().inspectStableTables({ root });
    assert.strictEqual(report.tables.announce.count, 276);
    assert.strictEqual(report.tables.entrance.count, 20);
    assert.ok(report.tables.announce.rows[0].fields.length > 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('writeStableField writes a verified copy and leaves the source unchanged', () => {
  const root = tempRoot();
  try {
    const svc = service();
    const report = svc.inspectStableTables({ root });
    const row = report.tables.announce.rows.find((item) => item.table != null && item.fields.length);
    const field = row.fields[0];
    const source = path.join(root, 'Stable', 'StableAnnounceStrings.jsfb');
    const before = sha(source);
    const output = path.join(root, 'announce-edited.jsfb');
    const result = svc.writeStableField({ root, tableFile: 'Stable/StableAnnounceStrings.jsfb', table: row.table, field: field.field, value: Number(field.value) + 1, output });
    assert.strictEqual(result.originalUnchanged, true);
    assert.strictEqual(result.readBackMatches, true);
    assert.strictEqual(result.bytesAfter, fs.statSync(source).size);
    assert.strictEqual(sha(source), before);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('duplicateStableRow adds one announce row through the generic writer', () => {
  const root = tempRoot();
  try {
    const svc = service();
    const report = svc.inspectStableTables({ root });
    const table = report.tables.announce;
    const source = path.join(root, 'Stable', 'StableAnnounceStrings.jsfb');
    const before = sha(source);
    const output = path.join(root, 'announce-duplicated.jsfb');
    const result = svc.duplicateStableRow({ root, tableFile: 'Stable/StableAnnounceStrings.jsfb', vectorOffset: table.vectorOffset, recordIndex: table.rows[table.rows.length - 1].index, newId: 999999, output });
    assert.strictEqual(result.countBefore, 276);
    assert.strictEqual(result.countAfter, 277);
    assert.strictEqual(result.originalUnchanged, true);
    assert.strictEqual(sha(source), before);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('stable writes refuse another table and the source path', () => {
  const root = tempRoot();
  try {
    const svc = service();
    assert.throws(() => svc.inspectStableTables({}), /Choose the folder/);
    assert.throws(() => svc.writeStableField({ root, tableFile: 'Stable/TeamsTable.jsfb', table: 1, field: 0, value: 1, output: path.join(root, 'x.jsfb') }), /StableAnnounceStrings or StableEntranceListData/);
    assert.throws(() => svc.duplicateStableRow({ root, tableFile: 'Stable/StableAnnounceStrings.jsfb', vectorOffset: 0, recordIndex: 0, newId: 1 }), /Choose where to save/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
