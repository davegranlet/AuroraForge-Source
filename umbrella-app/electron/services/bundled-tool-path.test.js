'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

const { toolCandidates, resolveFirstExisting, loadBundledTool } = require('./bundled-tool-path');

test('the packaged location is tried before the repository layout', () => {
  const candidates = toolCandidates('cak-import-scan', '/app/electron/services');
  assert.strictEqual(candidates.length, 2);
  assert.ok(candidates[0].includes(path.join('app', 'tools', 'entry-studio', 'tools')), 'first candidate is the packaged tools folder');
  assert.ok(candidates[1].includes(path.join('animation', 'tools')), 'second candidate is the repository layout');
});

test('an installed build resolves the packaged copy even when the repo path is absent', () => {
  const packaged = path.join('/app', 'app', 'tools', 'entry-studio', 'tools', 'cak-import-scan.js');
  const repo = path.join('/animation', 'tools', 'cak-import-scan.js');
  const found = resolveFirstExisting([packaged, repo], (candidate) => candidate === packaged);
  assert.strictEqual(found, packaged);
});

test('a development tree still resolves when only the repo path exists', () => {
  const packaged = path.join('/app', 'app', 'tools', 'entry-studio', 'tools', 'cak-import-scan.js');
  const repo = path.join('/animation', 'tools', 'cak-import-scan.js');
  const found = resolveFirstExisting([packaged, repo], (candidate) => candidate === repo);
  assert.strictEqual(found, repo);
});

test('missing everywhere reports null instead of throwing', () => {
  assert.strictEqual(resolveFirstExisting(['/nope/a.js', '/nope/b.js'], () => false), null);
});

test('loadBundledTool returns null when nothing is installed', () => {
  assert.strictEqual(loadBundledTool('cak-import-scan', { existsSync: () => false }), null);
});

test('loadBundledTool loads from the first existing candidate', () => {
  const base = path.join('/app', 'electron', 'services');
  const candidates = toolCandidates('cak-import-scan', base);
  const loaded = loadBundledTool('cak-import-scan', {
    from: base,
    existsSync: (candidate) => candidate === candidates[0],
    resolve: (candidate) => ({ loadedFrom: candidate })
  });
  assert.strictEqual(loaded.loadedFrom, candidates[0]);
});

test('a broken module names the file it came from', () => {
  assert.throws(() => loadBundledTool('cak-import-scan', {
    existsSync: () => true,
    resolve: () => { throw new Error('boom'); }
  }), /cak-import-scan could not be loaded from .*boom/);
});
