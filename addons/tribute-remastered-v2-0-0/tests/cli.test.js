'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { buildInstallRoot, buildPluginFolder, writeFile } = require('./helpers/synthetic');
const { tempDir } = require('./helpers/temp');

const CLI = path.resolve(__dirname, '..', 'src', 'cli.js');

function run(args) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
}

function stdoutJson(result) {
  return JSON.parse(result.stdout);
}

test('cli audit prints the JSON report and exits 0 for a valid tree', () => {
  const dir = tempDir();
  try {
    const root = buildInstallRoot(path.join(dir, 'install'));
    buildPluginFolder(path.join(root, 'Plugins', 'Good'));
    const result = run(['audit', '--root', root]);
    assert.equal(result.status, 0, result.stderr);
    const report = stdoutJson(result);
    assert.equal(report.ok, true);
    assert.equal(report.bakeme.present, true);
    assert.equal(report.plugins.valid, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('cli audit exits 1 and reports problems for an empty root', () => {
  const dir = tempDir();
  try {
    const result = run(['audit', '--root', dir]);
    assert.equal(result.status, 1);
    const report = stdoutJson(result);
    assert.equal(report.ok, false);
    assert.ok(report.problems.length > 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('cli validate-plugin exits 0 for valid and 1 for invalid', () => {
  const dir = tempDir();
  try {
    const root = buildInstallRoot(path.join(dir, 'install'));
    const good = path.join(root, 'Plugins', 'Good');
    buildPluginFolder(good);
    const goodResult = run(['validate-plugin', '--folder', good]);
    assert.equal(goodResult.status, 0, goodResult.stderr);
    assert.equal(stdoutJson(goodResult).status, 'valid');

    const bad = path.join(root, 'Plugins', 'Bad');
    buildPluginFolder(bad, {
      manifest: { name: 'Bad', api: 2, assembly: 'Bad.dll', entry: 'Bad.Entry' },
    });
    const badResult = run(['validate-plugin', '--folder', bad]);
    assert.equal(badResult.status, 1);
    assert.equal(stdoutJson(badResult).status, 'invalid');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('cli bake-plan builds the plan from an explicit exe', () => {
  const dir = tempDir();
  try {
    const root = buildInstallRoot(path.join(dir, 'install'));
    const exe = path.join(dir, 'CakeView.exe');
    fs.writeFileSync(exe, 'cakeview');
    const result = run(['bake-plan', '--root', root, '--folder', 'BakeMe', '--name', 'My Show', '--exe', exe]);
    assert.equal(result.status, 0, result.stderr);
    const plan = stdoutJson(result);
    assert.equal(plan.ok, true);
    assert.equal(plan.arguments.endsWith('" 3 0x99'), true);
    assert.deepEqual(plan.argv.slice(2), ['3', '0x99']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('cli bake-plan uses Config.ini CakeviewPath and refuses when blank', () => {
  const dir = tempDir();
  try {
    const root = buildInstallRoot(path.join(dir, 'install'));
    const exe = path.join(dir, 'ConfigCakeView.exe');
    fs.writeFileSync(exe, 'cakeview');
    writeFile(root, 'Config.ini', '[PATHS]\nCakeviewPath=\n');
    const blank = run(['bake-plan', '--root', root, '--folder', 'BakeMe', '--name', 'Show']);
    assert.equal(blank.status, 1);
    assert.ok(stdoutJson(blank).errors[0].includes('CakeviewPath is blank'));

    writeFile(root, 'Config.ini', `[PATHS]\nCakeviewPath=${exe}\n`);
    const fromConfig = run(['bake-plan', '--root', root, '--folder', 'BakeMe', '--name', 'Show']);
    assert.equal(fromConfig.status, 0, fromConfig.stderr);
    assert.equal(stdoutJson(fromConfig).ok, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('cli without a command prints usage and exits 2', () => {
  const result = run([]);
  assert.equal(result.status, 2);
  assert.ok(result.stdout.includes('usage:'));
});
