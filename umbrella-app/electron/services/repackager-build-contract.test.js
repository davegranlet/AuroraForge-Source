'use strict';

// Regression guard for B1: the generated-copy sync must never overwrite the
// reviewed archive-repackager with a stale or unpinned canonical copy.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');

const APP = path.join(__dirname, '..', '..');
const FIXED_REPACKAGER = path.join(APP, 'electron', 'archive-repackager.js');
const REQUIRED = [
  'Rename over an existing CAK without unlinking first',
  'fs.renameSync(temporary, output)'
];
const FORBIDDEN = 'fs.unlinkSync(output)';

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function fixture(t, sourceText, receiptHash) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-repackager-sync-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const foundry = path.join(root, 'cak-foundry', 'electron');
  const umbrella = path.join(root, 'umbrella-app', 'electron');
  const scripts = path.join(root, 'umbrella-app', 'scripts');
  const data = path.join(root, 'umbrella-app', 'app', 'data');

  fs.mkdirSync(path.join(root, 'animation', 'tools'), { recursive: true });
  fs.mkdirSync(foundry, { recursive: true });
  fs.mkdirSync(umbrella, { recursive: true });
  fs.mkdirSync(scripts, { recursive: true });
  fs.mkdirSync(data, { recursive: true });

  for (const name of ['cak-reader.js', 'cak-v93-backend.js', 'cak-v99-key.js']) {
    fs.writeFileSync(path.join(foundry, name), '// fixture\n');
  }
  fs.writeFileSync(path.join(foundry, 'archive-repackager.js'), sourceText);
  fs.copyFileSync(FIXED_REPACKAGER, path.join(umbrella, 'archive-repackager.js'));

  for (const name of ['sync-current-tools.js', 'scanner-source-contract.js']) {
    fs.copyFileSync(path.join(APP, 'scripts', name), path.join(scripts, name));
  }

  fs.writeFileSync(path.join(data, 'current-tool-sources.json'), JSON.stringify({
    schemaVersion: 1,
    records: [{
      source: 'cak-foundry/electron/archive-repackager.js',
      destination: 'umbrella-app/electron/archive-repackager.js',
      sha256: receiptHash
    }]
  }, null, 2));

  return { root, destination: path.join(umbrella, 'archive-repackager.js') };
}

function runSync(root) {
  return spawnSync(process.execPath, [path.join(root, 'umbrella-app', 'scripts', 'sync-current-tools.js')], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true
  });
}

test('stale canonical repackager is refused and the fixed copy is preserved', (t) => {
  const { root, destination } = fixture(t, [...REQUIRED, FORBIDDEN, ''].join('\n'), '0'.repeat(64));
  const before = fs.readFileSync(destination);
  const run = runSync(root);
  assert.notEqual(run.status, 0, 'the stale canonical must fail the sync');
  assert.match(String(run.stderr || run.stdout), /forbidden unlink-before-rename/);
  assert.deepEqual(fs.readFileSync(destination), before, 'the fixed repackager was overwritten');
});

test('marker-complete canonical repackager with an unpinned hash is refused', (t) => {
  const source = [...REQUIRED, '// clean\n'].join('\n');
  const { root, destination } = fixture(t, source, '0'.repeat(64));
  const before = fs.readFileSync(destination);
  const run = runSync(root);
  assert.notEqual(run.status, 0, 'the unpinned canonical must fail the sync');
  assert.match(String(run.stderr || run.stdout), /hash does not match the pinned receipt/);
  assert.deepEqual(fs.readFileSync(destination), before, 'the fixed repackager was overwritten');
});

test('receipt and canonical repackager hashes match the reviewed file', () => {
  const receipt = JSON.parse(fs.readFileSync(path.join(APP, 'app', 'data', 'current-tool-sources.json'), 'utf8'));
  const entry = (receipt.records || []).find((row) => String(row.destination || '').replace(/\\/g, '/').endsWith('umbrella-app/electron/archive-repackager.js'));
  assert.ok(entry, 'the receipt has no archive-repackager entry');
  assert.equal(String(entry.sha256).toLowerCase(), sha256(fs.readFileSync(FIXED_REPACKAGER)));
});
