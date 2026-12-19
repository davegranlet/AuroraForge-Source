'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createModsWorkspaceService } = require('./mods-workspace-service');
const { createModsVerifierService } = require('./mods-verifier-service');

function fixture(t, files, options = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-mods-verify-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const mods = path.join(base, 'ModsGoHere');
  fs.mkdirSync(mods, { recursive: true });
  for (const [relative, body] of Object.entries(files)) {
    const full = path.join(mods, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, bufferFor(body));
  }
  const workspace = createModsWorkspaceService({ userDataPath: path.join(base, 'userData'), documentsPath: path.join(base, 'Documents') });
  workspace.setRoot(mods);
  const verifier = createModsVerifierService({
    workspace,
    openArchive: options.openArchive || (() => ({ files: [{ name: 'a' }], key: undefined })),
    deriveKey: options.deriveKey
  });
  return { base, mods, verifier };
}

function bufferFor(body) {
  if (Buffer.isBuffer(body)) return body;
  if (body === 'cak') return Buffer.concat([Buffer.alloc(100, 7), Buffer.from('cak')]);
  return Buffer.from(String(body));
}

test('an empty mods folder is reported honestly instead of looking fine', (t) => {
  const { verifier } = fixture(t, {});
  const report = verifier.verify();
  assert.equal(report.ok, false);
  assert.equal(report.totals.caks, 0);
});

test('good CAKs are valid and their entry counts are reported', (t) => {
  const { verifier } = fixture(t, { 'aurora-mod.cak': 'cak' }, {
    openArchive: () => ({ files: [{ name: 'a' }, { name: 'b' }] })
  });
  const report = verifier.verify();
  assert.equal(report.ok, true);
  assert.equal(report.totals.valid, 1);
  assert.equal(report.items[0].entries, 2);
});

test('a CAK the reader rejects is invalid with the reason kept', (t) => {
  const { verifier } = fixture(t, { 'broken.cak': 'cak' }, {
    openArchive: () => { throw new Error('This CAK file is too small to contain a valid catalog.'); }
  });
  const report = verifier.verify();
  assert.equal(report.ok, false);
  assert.equal(report.totals.invalid, 1);
  assert.match(report.items[0].message, /too small/);
});

test('a truncated download is caught before the reader is even asked', (t) => {
  const { verifier } = fixture(t, { 'short.cak': Buffer.alloc(10) });
  const report = verifier.verify();
  assert.equal(report.totals.invalid, 1);
  assert.match(report.items[0].message, /incomplete/);
});

test('a CAK that opens but has no files is reported as empty', (t) => {
  const { verifier } = fixture(t, { 'empty.cak': 'cak' }, { openArchive: () => ({ files: [] }) });
  const report = verifier.verify();
  assert.equal(report.totals.empty, 1);
  assert.match(report.items[0].message, /placeholder/);
});

test('a renamed CAK is flagged because its encoded key no longer matches', (t) => {
  const { verifier } = fixture(t, { 'renamed.cak': 'cak' }, {
    openArchive: () => ({ files: [{ name: 'a' }], key: 0x11111111 }),
    deriveKey: () => 0x22222222
  });
  const report = verifier.verify();
  assert.equal(report.totals.renamed, 1);
  assert.equal(report.items[0].keyMatch, false);
});

test('two copies of the same mod name are reported as a conflict', (t) => {
  const { verifier } = fixture(t, {
    'aurora-mod.cak': 'cak',
    'old/aurora-mod.cak': 'cak'
  });
  const report = verifier.verify();
  assert.equal(report.totals.conflicts, 1);
  assert.equal(report.ok, false);
  assert.match(report.conflicts[0].message, /Only one can load/);
});

test('non-CAK files are listed separately, not treated as mods', (t) => {
  const { verifier } = fixture(t, { 'aurora-mod.cak': 'cak', 'notes.txt': 'hello' });
  const report = verifier.verify();
  assert.deepEqual(report.otherFiles, ['notes.txt']);
  assert.equal(report.totals.otherFiles, 1);
});

test('an unconfigured workspace is refused with a clear message', (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-mods-verify-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const workspace = createModsWorkspaceService({ userDataPath: path.join(base, 'userData'), documentsPath: path.join(base, 'Documents') });
  const verifier = createModsVerifierService({ workspace, openArchive: () => ({ files: [] }) });
  assert.throws(() => verifier.verify(), /Choose your mods folder/);
});
