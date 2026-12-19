'use strict';

// Aurora Forge — CLI tests (clean-room). Spawns the real CLI against
// synthetic trees in the system temp directory.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const fx = require('./helpers/make-fixture.js');

const CLI = path.join(__dirname, '..', 'src', 'cli.js');

function run(args) {
  const result = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
  let json = null;
  try {
    json = JSON.parse(result.stdout);
  } catch {
    json = null;
  }
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, json };
}

test('selftest exercises validate, backup and restore', () => {
  const result = run(['selftest']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.json.ok, true);
  assert.equal(result.json.checks.backupVerified, true);
  assert.equal(result.json.checks.restoreVerified, true);
  assert.equal(result.json.checks.contentPreserved, true);
});

test('validate exits 0 on a complete root and 1 on an incomplete one', () => {
  const good = fx.tmpDir('bakeme-cli-validate-good-');
  const goodRoot = fx.makeHostRoot(good).root;
  const okResult = run(['validate', goodRoot]);
  assert.equal(okResult.status, 0, okResult.stderr);
  assert.equal(okResult.json.ok, true);
  assert.equal(okResult.json.tag, 'tribute-26-v1-7-4');

  const bad = fx.tmpDir('bakeme-cli-validate-bad-');
  const badResult = run(['validate', bad]);
  assert.equal(badResult.status, 1);
  assert.equal(badResult.json.ok, false);
  assert.ok(badResult.json.error === undefined);
  assert.ok(badResult.json.errors.length >= 3);
});

test('backup numbers sequentially and restore round-trips', () => {
  const dir = fx.tmpDir('bakeme-cli-backup-');
  const { root, bakeMe } = fx.makeHostRoot(dir);
  const first = run(['backup', root]);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.json.backupNumber, 1);
  const second = run(['backup', root]);
  assert.equal(second.status, 0, second.stderr);
  assert.equal(second.json.backupNumber, 2);

  fx.writeFile(path.join(bakeMe, 'Roster', 'RefereeSelect.jsfb'), 'damaged');
  const restored = run(['restore', root, '--backup', '1']);
  assert.equal(restored.status, 0, restored.stderr);
  assert.equal(restored.json.ok, true);
  assert.equal(restored.json.restored, first.json.files);
  assert.equal(fs.readFileSync(path.join(bakeMe, 'Roster', 'RefereeSelect.jsfb')).toString('utf8') !== 'damaged', true);
});

test('restore reports invalid numbers and missing backups with exit 1', () => {
  const dir = fx.tmpDir('bakeme-cli-restore-bad-');
  const { root } = fx.makeHostRoot(dir);
  const invalid = run(['restore', root, '--backup', '0']);
  assert.equal(invalid.status, 1);
  assert.equal(invalid.json.ok, false);
  assert.equal(invalid.json.error.code, 'INVALID_BACKUP_NUMBER');
  const missing = run(['restore', root, '--backup', '5']);
  assert.equal(missing.status, 1);
  assert.equal(missing.json.error.code, 'BACKUP_NOT_FOUND');
});

test('apply fails closed on a missing target and honours --allow-new', () => {
  const dir = fx.tmpDir('bakeme-cli-apply-');
  const target = fx.makeTargetTree(path.join(dir, 'game')).root;
  fs.unlinkSync(path.join(target, 'Roster', 'RefereeSelect.jsfb'));
  const overlay = fx.makeOverlay(path.join(dir, 'overlay'));

  const strict = run(['apply', target, '--bake-me', overlay.root]);
  assert.equal(strict.status, 1);
  assert.equal(strict.json.ok, false);
  assert.deepEqual(strict.json.missing, ['Roster/RefereeSelect.jsfb']);
  assert.equal(fs.existsSync(path.join(target, 'Roster', 'RefereeSelect.jsfb')), false);

  const relaxed = run(['apply', target, '--bake-me', overlay.root, '--allow-new']);
  assert.equal(relaxed.status, 0, relaxed.stderr);
  assert.equal(relaxed.json.ok, true);
  assert.ok(fs.existsSync(path.join(target, 'Roster', 'RefereeSelect.jsfb')));
});

test('config get and set round-trip through the CLI', () => {
  const dir = fx.tmpDir('bakeme-cli-config-');
  const { root } = fx.makeHostRoot(dir);
  const get = run(['config', 'get', root, '--section', 'PATHS', '--key', 'GamePath']);
  assert.equal(get.status, 0, get.stderr);
  assert.equal(get.json.ok, true);
  assert.ok(get.json.value.length > 0);

  const set = run(['config', 'set', root, '--section', 'PATHS', '--key', 'GamePath', '--value', 'F:/New']);
  assert.equal(set.status, 0, set.stderr);
  assert.equal(set.json.ok, true);

  const reread = run(['config', 'get', root, '--section', 'PATHS', '--key', 'GamePath']);
  assert.equal(reread.json.value, 'F:/New');

  const unknown = run(['config', 'set', root, '--section', 'PATHS', '--key', 'Nope', '--value', '1']);
  assert.equal(unknown.status, 1);
  assert.equal(unknown.json.error.code, 'UNKNOWN_KEY');
});

test('usage errors exit with code 2', () => {
  assert.equal(run([]).status, 2);
  assert.equal(run(['nonsense']).status, 2);
  assert.equal(run(['validate']).status, 2);
  assert.equal(run(['apply', 'x']).status, 2);
  assert.equal(run(['restore', 'x']).status, 2);
});
