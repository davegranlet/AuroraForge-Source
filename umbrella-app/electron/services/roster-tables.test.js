'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createRosterTablesService } = require('./roster-tables-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const repo = path.join(__dirname, '..', '..', '..');
const fixtures = path.join(repo, 'animation', 'tools', 'fixtures', 'roster');

function sha(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}
function tempRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-roster-'));
  for (const name of ['LocationsData.jsfb', 'RefereeSelect.jsfb']) {
    const target = path.join(dir, 'Roster', name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(fixtures, name), target);
  }
  return dir;
}
function service() {
  return createRosterTablesService({ appRoot });
}

test('inspectRosterTables reads both tables and marks unsupported rows', () => {
  const root = tempRoot();
  try {
    const report = service().inspectRosterTables({ root });
    assert.strictEqual(report.tables['Roster/LocationsData.jsfb'].count, 800);
    assert.strictEqual(report.tables['Roster/RefereeSelect.jsfb'].count, 61);
    assert.strictEqual(report.tables['Roster/LocationsData.jsfb'].rows[0].supported, true);
    assert.strictEqual(report.tables['Roster/RefereeSelect.jsfb'].rows[59].supported, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('writeRosterField writes a verified copy and leaves the source unchanged', () => {
  const root = tempRoot();
  try {
    const svc = service();
    const report = svc.inspectRosterTables({ root });
    const table = report.tables['Roster/LocationsData.jsfb'];
    const row = table.rows.find((item) => item.table != null && item.fields.length);
    const field = row.fields[0];
    const source = path.join(root, 'Roster', 'LocationsData.jsfb');
    const before = sha(source);
    const output = path.join(root, 'locations-edited.jsfb');
    const result = svc.writeRosterField({ root, tableFile: 'Roster/LocationsData.jsfb', table: row.table, field: field.field, value: Number(field.value) + 1, output });
    assert.strictEqual(result.originalUnchanged, true);
    assert.strictEqual(result.readBackMatches, true);
    assert.strictEqual(result.bytesAfter, fs.statSync(source).size);
    assert.strictEqual(sha(source), before);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('duplicateRosterRow adds LocationsData and a supported RefereeSelect row', () => {
  const root = tempRoot();
  try {
    const svc = service();
    const report = svc.inspectRosterTables({ root });
    const locations = report.tables['Roster/LocationsData.jsfb'];
    const locationsSource = path.join(root, 'Roster', 'LocationsData.jsfb');
    const before = sha(locationsSource);
    const locationsOut = path.join(root, 'locations-duplicated.jsfb');
    const locationsResult = svc.duplicateRosterRow({ root, tableFile: 'Roster/LocationsData.jsfb', vectorOffset: locations.vectorOffset, recordIndex: locations.rows[locations.rows.length - 1].index, newId: 999999, output: locationsOut });
    assert.strictEqual(locationsResult.countBefore, 800);
    assert.strictEqual(locationsResult.countAfter, 801);
    assert.strictEqual(sha(locationsSource), before);

    const referees = report.tables['Roster/RefereeSelect.jsfb'];
    const refereeOut = path.join(root, 'referees-duplicated.jsfb');
    const refereeResult = svc.duplicateRosterRow({ root, tableFile: 'Roster/RefereeSelect.jsfb', vectorOffset: referees.vectorOffset, recordIndex: 0, newId: 999999, output: refereeOut });
    assert.strictEqual(refereeResult.countBefore, 61);
    assert.strictEqual(refereeResult.countAfter, 62);
    assert.strictEqual(refereeResult.originalUnchanged, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('an unsupported RefereeSelect row is refused with a clear message', () => {
  const root = tempRoot();
  try {
    const svc = service();
    const report = svc.inspectRosterTables({ root });
    const referees = report.tables['Roster/RefereeSelect.jsfb'];
    assert.throws(() => svc.duplicateRosterRow({ root, tableFile: 'Roster/RefereeSelect.jsfb', vectorOffset: referees.vectorOffset, recordIndex: 59, newId: 999999, output: path.join(root, 'bad.jsfb') }), /no identity field 0/);
    assert.throws(() => svc.inspectRosterTables({}), /Choose the mods folder/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
