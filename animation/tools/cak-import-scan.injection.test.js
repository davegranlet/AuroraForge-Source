'use strict';

// The installed app has no cak-foundry/ tree beside the scanner. This reproduces that
// layout instead of trusting the development tree, which is why the bug survived a fix
// that only changed where the file was loaded from.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const toolsDir = __dirname;

function isolatedScanner() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-scan-layout-'));
  fs.copyFileSync(path.join(toolsDir, 'cak-import-scan.js'), path.join(dir, 'cak-import-scan.js'));
  fs.copyFileSync(path.join(toolsDir, 'cak-import-fixes.js'), path.join(dir, 'cak-import-fixes.js'));
  // nothing else: no ../../cak-foundry, exactly like app/tools/entry-studio/tools
  return require(path.join(dir, 'cak-import-scan.js'));
}

test('the scanner loads in a packaged layout even though its tree has no cak-foundry', () => {
  const scanner = isolatedScanner();
  assert.ok(scanner, 'the module loaded');
  assert.strictEqual(typeof scanner.scanImport, 'function');
});

test('without an injected reader the scanner reports the missing reader, not a load failure', () => {
  const scanner = isolatedScanner();
  assert.strictEqual(scanner.hasReader(), false);
  // A real archive-shaped file so the scan reaches the reader call instead of being
  // rejected earlier for size or magic.
  const gameDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-scan-game-'));
  const dir = path.join(gameDir, 'import');
  fs.mkdirSync(dir);
  const file = path.join(dir, 'probe.cak');
  const bytes = Buffer.alloc(4096);
  Buffer.from([0x46, 0x44, 0x49, 0x52, 0x09, 0x09, 0x00, 0x81]).copy(bytes, 0);
  fs.writeFileSync(file, bytes);
  const report = scanner.scanImport({ gameDir, importDir: dir, dryRun: true });
  const rejected = (report.rejected || []).map((entry) => String(entry.reason || '')).join(' ');
  assert.match(rejected, /CAK reader is not available/, 'the reason names the missing reader: ' + rejected);
});

test('an injected reader makes the packaged scanner usable', () => {
  const scanner = isolatedScanner();
  scanner.setReader({ openArchive: () => ({ files: [] }) });
  assert.strictEqual(scanner.hasReader(), true);
});

test('setReader refuses anything that is not a reader', () => {
  const scanner = isolatedScanner();
  assert.throws(() => scanner.setReader({}), /openArchive/);
  assert.throws(() => scanner.setReader(null), /openArchive/);
});

test('the development tree still resolves its own reader', () => {
  const scanner = require('./cak-import-scan');
  assert.strictEqual(scanner.hasReader(), true, 'the repository layout provides ../../cak-foundry');
});
