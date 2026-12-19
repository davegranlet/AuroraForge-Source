'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const sdb = require('./shared-sdb-service');

const SDB = path.join(__dirname, '..', '..', 'app', 'skeletons', '14000-base', 'BakeMe', 'Sdb', 'ENG.sdb');
const SCHEMAS = 'C:\\nt100-codebasemain\\.local\\addons-analysis\\meta2-release-build\\schemas';

function temp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-sdb-service-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('shared SDB service creates, dedupes, edits and preserves every stock record', (t) => {
  const root = temp(t);
  const source = fs.readFileSync(SDB);
  const before = sdb.load(source);
  assert.ok(before.records.length > 1000);
  const created = sdb.appendName(source, 'AF- SERVICE TEST');
  assert.equal(created.appended, true);
  assert.ok(created.id > 0);
  const reopened = sdb.load(created.buffer);
  assert.equal(reopened.records.find((record) => record.id === created.id).text, 'AF- SERVICE TEST');
  for (const record of before.records) {
    assert.equal(reopened.records.find((item) => item.id === record.id).text, record.text, 'stock record changed: ' + record.id);
  }
  const duplicate = sdb.appendName(created.buffer, 'AF- SERVICE TEST');
  assert.equal(duplicate.id, created.id);
  assert.equal(duplicate.deduped, true);
  assert.equal(duplicate.appended, false);
  assert.deepEqual(duplicate.buffer, created.buffer);

  const target = before.records[10];
  const edited = sdb.upsert(created.buffer, { id: target.id, text: 'EDITED SERVICE TEXT' });
  assert.equal(edited.id, target.id);
  const afterEdit = sdb.load(edited.buffer);
  assert.equal(afterEdit.records.find((record) => record.id === target.id).text, 'EDITED SERVICE TEXT');
  for (const record of before.records) {
    if (record.id === target.id) continue;
    assert.equal(afterEdit.records.find((item) => item.id === record.id).text, record.text, 'edited stock record changed: ' + record.id);
  }
  const output = path.join(root, 'ENG.sdb');
  const written = sdb.writeVerified(edited.buffer, output);
  assert.ok(written.sha256);
  assert.equal(sdb.load(output).records.find((record) => record.id === created.id).text, 'AF- SERVICE TEST');
});

test('shared SDB allocation detects exhaustion and provider conflicts', () => {
  const loaded = sdb.load(SDB);
  const id = sdb.allocateId(loaded.records);
  assert.ok(id > 0 && id <= 0xffffffff);
  assert.equal(loaded.records.some((record) => record.id === id), false);
  assert.throws(() => sdb.allocateId([{ id: 0xffffffff, text: 'used' }], { start: 0xffffffff, max: 0xffffffff }), /exhausted/i);
  assert.throws(() => sdb.assertSingleProvider(['a/ENG.sdb', 'b/ENG.sdb']), /Conflicting shared SDB providers/);
  assert.equal(sdb.assertSingleProvider(['one/ENG.sdb', 'one/ENG.sdb']), 'one/ENG.sdb');
});

test('the 2K26 schema library has the expected 610 schemas and 190 group-4 tables', { skip: !fs.existsSync(SCHEMAS) }, () => {
  const all = [];
  for (const entry of fs.readdirSync(SCHEMAS, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(SCHEMAS, entry.name);
    for (const file of fs.readdirSync(dir)) if (file.endsWith('.fbs')) all.push(path.join(entry.name, file));
  }
  const group4 = all.filter((file) => file.startsWith('group-4' + path.sep));
  assert.equal(all.length, 610);
  assert.equal(group4.length, 190);
  assert.ok(all.some((file) => path.basename(file) === 'Part_ParticleSet_WWE2K25.fbs'), '2K25 particle fallback exists');
  for (const needle of ['Entr_EntranceListData_WWE2K26.fbs', 'Asse_PropsData_AssetMap_WWE2K26.fbs', 'Cont_CdefDatabase_WWE2K26.fbs']) {
    assert.ok(all.some((file) => path.basename(file) === needle), 'missing 2K26 schema: ' + needle);
  }
});
