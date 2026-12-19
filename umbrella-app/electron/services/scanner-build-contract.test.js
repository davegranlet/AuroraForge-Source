'use strict';

// Regression guard for the build path that previously overwrote the fixed
// generated scanner with a stale canonical file.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const {
  SCANNER_REQUIRED_MARKERS,
  validateScannerSource,
  scannerPaths,
  assertScannerCopiesMatch,
  assertStagedScanner
} = require('../../scripts/scanner-source-contract');

const APP = path.join(__dirname, '..', '..');

test('canonical and generated scanners are byte-identical and carry the P0 fixes', () => {
  const result = assertScannerCopiesMatch(path.join(APP, '..'));
  assert.equal(result.canonicalHash, result.generatedHash);
  const paths = scannerPaths(path.join(APP, '..'));
  const canonical = fs.readFileSync(paths.canonical, 'utf8');
  for (const marker of SCANNER_REQUIRED_MARKERS) assert.ok(canonical.includes(marker), 'canonical missing ' + marker);
  const generated = fs.readFileSync(paths.generated, 'utf8');
  for (const marker of SCANNER_REQUIRED_MARKERS) assert.ok(generated.includes(marker), 'generated missing ' + marker);
});

test('a stale canonical scanner is rejected before it can overwrite the generated copy', () => {
  assert.throws(() => validateScannerSource('function setReader() {}', 'stale canonical'), /missing required fixed scanner markers/);
  assert.equal(validateScannerSource(SCANNER_REQUIRED_MARKERS.join('\n'), 'synthetic complete'), true);
});

test('a stale canonical scanner makes the real sync fail and preserves the fixed generated copy', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-sync-stale-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const canonical = path.join(root, 'animation', 'tools', 'cak-import-scan.js');
  const generated = path.join(root, 'umbrella-app', 'app', 'tools', 'entry-studio', 'tools', 'cak-import-scan.js');
  const scripts = path.join(root, 'umbrella-app', 'scripts');
  fs.mkdirSync(path.dirname(canonical), { recursive: true });
  fs.mkdirSync(path.dirname(generated), { recursive: true });
  fs.mkdirSync(scripts, { recursive: true });
  fs.writeFileSync(canonical, 'function setReader() {}\n', 'utf8');
  const fixed = fs.readFileSync(path.join(APP, 'app', 'tools', 'entry-studio', 'tools', 'cak-import-scan.js'));
  fs.writeFileSync(generated, fixed);
  for (const name of ['sync-current-tools.js', 'scanner-source-contract.js']) {
    fs.copyFileSync(path.join(APP, 'scripts', name), path.join(scripts, name));
  }
  const run = spawnSync(process.execPath, [path.join(scripts, 'sync-current-tools.js')], { cwd: root, encoding: 'utf8', windowsHide: true });
  assert.notEqual(run.status, 0, 'the stale canonical must fail the real sync');
  assert.match(String(run.stderr || run.stdout), /missing required fixed scanner markers/);
  assert.deepEqual(fs.readFileSync(generated), fixed, 'the fixed generated copy was not overwritten');
});

test('a stale staged scanner fails the staging contract', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-staging-stale-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const staged = path.join(root, 'build', 'runtime-staging', 'app', 'tools', 'entry-studio', 'tools', 'cak-import-scan.js');
  fs.mkdirSync(path.dirname(staged), { recursive: true });
  fs.writeFileSync(staged, 'function setReader() {}\n', 'utf8');
  assert.throws(() => assertStagedScanner(path.join(APP, '..'), path.join(root, 'build', 'runtime-staging')), /missing required fixed scanner markers/);
  assert.equal(fs.readFileSync(staged, 'utf8'), 'function setReader() {}\n', 'the staged stale file is not accepted or silently fixed');
});

test('the sync, staging and verify scripts enforce the scanner contract', () => {
  const sync = fs.readFileSync(path.join(APP, 'scripts', 'sync-current-tools.js'), 'utf8');
  const verify = fs.readFileSync(path.join(APP, 'scripts', 'verify-package.js'), 'utf8');
  const staging = fs.readFileSync(path.join(APP, 'scripts', 'prepare-runtime-staging.js'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8'));
  assert.match(sync, /validateScannerSource/);
  assert.match(sync, /pinned receipt|pinned in the current-tool receipt/, 'sync pins the scanner by receipt hash, not only markers');
  assert.match(verify, /assertScannerCopiesMatch/);
  assert.match(staging, /assertStagedScanner\(path\.join\(root, '\.\.'\), staging\)/, 'staging validates against the repo root, not the app root');
  assert.doesNotMatch(staging, /WARN: current-tool sync failed/);
  for (const name of ['dist:win', 'release:win', 'dist:linux', 'release:linux', 'build:linux', 'build:free-2-series']) {
    assert.match(pkg.scripts[name], /npm run verify/, name + ' must verify before staging');
  }
});

// A marker-complete stale canonical used to pass the old three-marker check and
// overwrite the fixed generated scanner. This exercises the real production
// entry point (prepare-runtime-staging.js) in a temp repo, not just the helper.
test('a marker-complete stale canonical fails the real prepare-runtime-staging and preserves the fixed copy', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-prod-staging-stale-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const scripts = path.join(root, 'umbrella-app', 'scripts');
  const generatedDir = path.join(root, 'umbrella-app', 'app', 'tools', 'entry-studio', 'tools');
  const dataDir = path.join(root, 'umbrella-app', 'app', 'data');
  const canonicalDir = path.join(root, 'animation', 'tools');
  const foundryDir = path.join(root, 'cak-foundry', 'electron');
  for (const dir of [scripts, generatedDir, dataDir, canonicalDir, foundryDir]) fs.mkdirSync(dir, { recursive: true });
  for (const name of ['prepare-runtime-staging.js', 'sync-current-tools.js', 'scanner-source-contract.js']) {
    fs.copyFileSync(path.join(APP, 'scripts', name), path.join(scripts, name));
  }
  const fixed = fs.readFileSync(path.join(APP, 'app', 'tools', 'entry-studio', 'tools', 'cak-import-scan.js'));
  const generated = path.join(generatedDir, 'cak-import-scan.js');
  fs.writeFileSync(generated, fixed);
  const fixedHash = crypto.createHash('sha256').update(fixed).digest('hex');
  const receiptPath = path.join(dataDir, 'current-tool-sources.json');
  const receipt = {
    schemaVersion: 1,
    records: [{ source: 'animation/tools/cak-import-scan.js', destination: 'umbrella-app/app/tools/entry-studio/tools/cak-import-scan.js', sha256: fixedHash }]
  };
  const receiptBytes = Buffer.from(JSON.stringify(receipt, null, 2) + '\n', 'utf8');
  fs.writeFileSync(receiptPath, receiptBytes);
  // All three required markers are present; only the content/hash is stale.
  const stale = [
    'function findCakCandidates() { return []; }',
    'function setStockPathGuard() {}',
    'const stockPathHits = [];',
    '// marker-complete but stale canonical'
  ].join('\n') + '\n';
  fs.writeFileSync(path.join(canonicalDir, 'cak-import-scan.js'), stale, 'utf8');
  for (const name of ['cak-reader.js', 'cak-v93-backend.js', 'archive-repackager.js', 'cak-v99-key.js']) {
    fs.writeFileSync(path.join(foundryDir, name), 'module.exports = {};\n', 'utf8');
  }
  const run = spawnSync(process.execPath, [path.join(scripts, 'prepare-runtime-staging.js')], {
    cwd: root, encoding: 'utf8', windowsHide: true
  });
  assert.notEqual(run.status, 0, 'the real production staging must fail on a stale canonical');
  assert.match(String(run.stderr || run.stdout), /hash does not match the pinned receipt|does not match the fixed cak-import-scan\.js hash/);
  assert.deepEqual(fs.readFileSync(generated), fixed, 'the fixed generated scanner survived the failed build');
  assert.deepEqual(fs.readFileSync(receiptPath), receiptBytes, 'a failed sync did not rewrite the pinned receipt');
  assert.equal(fs.existsSync(path.join(root, 'umbrella-app', 'build', 'runtime-staging')), false, 'no staged tree was left behind');
});
