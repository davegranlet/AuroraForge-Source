'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createAudioTablesService } = require('./audio-tables-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const skeleton = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe');
const TABLES = ['Audio/MusicList.jsfb', 'Audio/Generated/BnkPckData.jsfb', 'MSC/Global/Soundtracks.jsfb'];

function sha(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}
function tempRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-audio-'));
  for (const rel of TABLES) {
    const target = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(skeleton, ...rel.split('/')), target);
  }
  return dir;
}
function service() {
  return createAudioTablesService({ appRoot });
}

test('inspectAudioTables reads all three audio tables', () => {
  const root = tempRoot();
  try {
    const report = service().inspectAudioTables({ root });
    assert.strictEqual(report.tables['Audio/MusicList.jsfb'].count, 737);
    assert.strictEqual(report.tables['Audio/Generated/BnkPckData.jsfb'].count, 62);
    assert.strictEqual(report.tables['MSC/Global/Soundtracks.jsfb'].count, 15);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('writeAudioField writes a verified copy and leaves the source unchanged', () => {
  const root = tempRoot();
  try {
    const svc = service();
    const report = svc.inspectAudioTables({ root });
    const table = report.tables['Audio/Generated/BnkPckData.jsfb'];
    const row = table.rows.find((item) => item.table != null && item.fields.length);
    const field = row.fields[0];
    const source = path.join(root, 'Audio', 'Generated', 'BnkPckData.jsfb');
    const before = sha(source);
    const output = path.join(root, 'bnk-edited.jsfb');
    const result = svc.writeAudioField({ root, tableFile: 'Audio/Generated/BnkPckData.jsfb', table: row.table, field: field.field, value: Number(field.value) + 1, output });
    assert.strictEqual(result.originalUnchanged, true);
    assert.strictEqual(result.readBackMatches, true);
    assert.strictEqual(result.bytesAfter, fs.statSync(source).size);
    assert.strictEqual(sha(source), before);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('duplicateAudioRow adds a BnkPckData row through the generic writer', () => {
  const root = tempRoot();
  try {
    const svc = service();
    const report = svc.inspectAudioTables({ root });
    const table = report.tables['Audio/Generated/BnkPckData.jsfb'];
    const source = path.join(root, 'Audio', 'Generated', 'BnkPckData.jsfb');
    const before = sha(source);
    const output = path.join(root, 'bnk-duplicated.jsfb');
    const result = svc.duplicateAudioRow({ root, tableFile: 'Audio/Generated/BnkPckData.jsfb', vectorOffset: table.vectorOffset, recordIndex: table.rows[table.rows.length - 1].index, newId: 999999, output });
    assert.strictEqual(result.countBefore, 62);
    assert.strictEqual(result.countAfter, 63);
    assert.strictEqual(result.originalUnchanged, true);
    assert.strictEqual(sha(source), before);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('audio writes refuse a non-audio table and the source path', () => {
  const root = tempRoot();
  try {
    const svc = service();
    assert.throws(() => svc.inspectAudioTables({}), /Choose the mods folder/);
    assert.throws(() => svc.writeAudioField({ root, tableFile: 'Stable/TeamsTable.jsfb', table: 1, field: 0, value: 1, output: path.join(root, 'x.jsfb') }), /Choose one of the audio tables/);
    assert.throws(() => svc.duplicateAudioRow({ root, tableFile: 'Audio/MusicList.jsfb', vectorOffset: 0, recordIndex: 0, newId: 1 }), /Choose where to save/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
