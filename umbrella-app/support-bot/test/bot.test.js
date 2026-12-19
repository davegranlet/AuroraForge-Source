const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseCommand } = require('../src/commands');
const { createReportStore } = require('../src/report-store');

test('commands match exact names and reject accidental publishing prefixes', () => {
  assert.deepEqual(parseCommand('  !REPORT  '), { name: 'report', args: '' });
  assert.deepEqual(parseCommand('!reports'), { name: 'reports', args: '' });
  for (const text of ['!report-other', '!report unexpected', '!reports extra', '!announce-draft 2.0', '!announcement', 'hello']) {
    assert.equal(parseCommand(text), null, text);
  }
  assert.deepEqual(parseCommand('!announce 2.0 | One, Two | https://example.com'), {
    name: 'announce', args: '2.0 | One, Two | https://example.com'
  });
});

test('fixed aliases preserve multiline messages and return usage fields for missing arguments', () => {
  assert.deepEqual(parseCommand('!REPORT-FIXED abc Fixed in 2.0\nPlease retry.'), {
    name: 'fixed', reportId: 'abc', fixedMessage: 'Fixed in 2.0\nPlease retry.'
  });
  for (const text of ['!fixed', '!fixed abc', '!fixed   ']) {
    assert.deepEqual(parseCommand(text), { name: 'fixed', reportId: null, fixedMessage: '' });
  }
});

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auroraforge-report-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { dir, store: createReportStore(path.join(dir, 'reports')),
    indexPath: path.join(dir, 'reports', 'report-index.json') };
}

test('index survives reload, merges updates and keeps unrelated reports', (t) => {
  const { dir, store, indexPath } = fixture(t);
  assert.deepEqual(store.readReportIndex(), { version: 1, reports: [] });
  store.upsertReportIndex({ id: 'a', summary: 'Crash', reporterUserId: '123', status: 'owner_review_required' });
  store.upsertReportIndex({ id: 'b', summary: 'Access', status: 'owner_review_required' });
  store.upsertReportIndex({ id: 'a', status: 'fixed', fixedMessage: 'Fixed in 2.0', fixedBy: 'owner', fixedAt: '2026-10-02T12:00:00Z' });
  const records = createReportStore(path.join(dir, 'reports')).readReportIndex().reports;
  assert.equal(records.length, 2);
  assert.deepEqual(records[0], { id: 'a', summary: 'Crash', reporterUserId: '123', status: 'fixed', fixedMessage: 'Fixed in 2.0', fixedBy: 'owner', fixedAt: '2026-10-02T12:00:00Z' });
  assert.equal(records[1].status, 'owner_review_required');
  assert.equal(fs.existsSync(`${indexPath}.tmp`), false);
});

test('corrupt or invalid indexes are preserved instead of replaced on update', (t) => {
  const { store, indexPath } = fixture(t);
  store.ensureReportIndex();
  for (const contents of ['{broken', '{}', '{"version":2,"reports":[]}', '{"version":1,"reports":[null]}']) {
    fs.writeFileSync(indexPath, contents);
    assert.throws(() => store.upsertReportIndex({ id: 'new' }));
    assert.equal(fs.readFileSync(indexPath, 'utf8'), contents);
  }
});
