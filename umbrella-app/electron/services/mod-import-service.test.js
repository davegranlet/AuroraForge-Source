'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createModImportService } = require('./mod-import-service');

function harness(t, overrides = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-modimport-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'mods');
  const out = path.join(root, 'out');
  fs.mkdirSync(source, { recursive: true });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(source, 'a.cak'), 'x');
  fs.writeFileSync(path.join(root, 'tool.js'), 'module.exports = {};');

  const calls = { importAny: 0, importBatch: 0, classifyAny: 0 };
  const tool = {
    importAny: (src, target, opts) => {
      calls.importAny += 1;
      calls.lastOptions = opts;
      return { output: target, bytes: 10, sha256: 'A'.repeat(64), entries: 2, verified: true, plan: { carried: 2, refused: 1, byClass: {} }, warnings: [] };
    },
    importBatch: (src, target, opts) => {
      calls.importBatch += 1;
      calls.lastBatchOptions = opts;
      return {
        total: 2,
        imported: 1,
        skipped: 1,
        failed: 0,
        results: [
          { source: path.join(src, 'a.cak'), status: 'imported', bytes: 10, sha256: 'B'.repeat(64), carried: 2, refused: 1, verified: true },
          { source: path.join(src, 'b.cak'), status: 'skipped', reason: 'output already exists' }
        ]
      };
    },
    classifyAny: () => {
      calls.classifyAny += 1;
      return {
        sourceType: 'folder',
        carried: 5,
        refused: 2,
        byClass: { motion: { count: 2, refused: 2 } },
        files: [
          { relative: 'a.clips', carry: false, class: 'motion', reason: 'no decoder' },
          { relative: 'b.dds', carry: true, class: 'texture', reason: '' }
        ]
      };
    }
  };

  const service = createModImportService({
    dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [source] }) },
    resolveToolPath: () => path.join(root, 'tool.js'),
    loadTool: () => tool,
    ...overrides
  });
  return { root, source, out, service, calls, tool };
}

test('a single import maps the tool result for the renderer', (t) => {
  const { service, source, out, calls } = harness(t);
  const result = service.run({ source: path.join(source, 'a.cak'), out: path.join(out, 'imported.cak') });
  assert.equal(result.ok, true);
  assert.equal(result.batch, false);
  assert.equal(result.entries, 2);
  assert.equal(result.carried, 2);
  assert.equal(result.verified, true);
  assert.equal(calls.importAny, 1);
});

test('a batch import reports per-file rows and passes the flags through', (t) => {
  const { service, source, out, calls } = harness(t);
  const result = service.run({ source, out, batch: true, force: true, recursive: true });
  assert.equal(result.batch, true);
  assert.equal(result.total, 2);
  assert.equal(result.imported, 1);
  assert.equal(result.skipped, 1);
  assert.deepEqual(result.results.map((r) => r.status), ['imported', 'skipped']);
  assert.equal(calls.importBatch, 1);
  assert.equal(calls.lastBatchOptions.force, true);
  assert.equal(calls.lastBatchOptions.recursive, true);
});

test('classify reports refusals without building anything', (t) => {
  const { service, source, out, calls } = harness(t);
  const result = service.classify({ source, out });
  assert.equal(result.ok, true);
  assert.equal(result.carried, 5);
  assert.equal(result.refused, 2);
  assert.equal(result.refusedFiles.length, 1);
  assert.equal(result.refusedFiles[0].class, 'motion');
  assert.equal(calls.classifyAny, 1);
  assert.equal(calls.importAny + calls.importBatch, 0, 'classify must not build anything');
});

test('missing source, missing output and a folder written inside itself are refused', (t) => {
  const { service, source, out } = harness(t);
  assert.throws(() => service.run({ out }), /Choose a CAK file or a folder first/);
  assert.throws(() => service.run({ source: path.join(source, 'nope.cak'), out }), /Source not found/);
  assert.throws(() => service.run({ source }), /Choose an output folder first/);
  assert.throws(() => service.run({ source, out: path.join(source, 'nested') }), /outside the source folder/);
});

test('a build without the tool fails with a clear message', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-modimport-missing-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'mods');
  fs.mkdirSync(source, { recursive: true });
  const service = createModImportService({
    dialog: {},
    resolveToolPath: () => path.join(root, 'missing.js'),
    loadTool: () => { throw new Error('should not load'); }
  });
  assert.throws(() => service.run({ source, out: path.join(root, 'out') }), /importer is missing from this build/);
});

test('the pickers return the chosen path and a cancellation', async (t) => {
  const { source, out } = harness(t);
  const chosen = createModImportService({
    dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [source] }) },
    resolveToolPath: () => 'x',
    loadTool: () => ({})
  });
  assert.deepEqual(await chosen.chooseCak(), { ok: true, path: source });

  const cancelled = createModImportService({
    dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) },
    resolveToolPath: () => 'x',
    loadTool: () => ({})
  });
  assert.deepEqual(await cancelled.chooseSourceFolder(), { ok: false });
  assert.deepEqual(await cancelled.chooseOutputFolder(), { ok: false });
  assert.ok(fs.existsSync(out));
});
