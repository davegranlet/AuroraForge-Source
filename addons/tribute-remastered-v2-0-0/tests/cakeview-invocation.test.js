'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { buildBakeInvocation, BAKE_MODE, BAKE_MARKER } = require('../src/cakeview-invocation');
const { buildInstallRoot } = require('./helpers/synthetic');
const { tempDir } = require('./helpers/temp');

function expectedFolderArg(root, folder) {
  return path.win32.resolve(root, folder).split(path.sep).join('/');
}

test('builds the measured CakeView argument string and argv', () => {
  const dir = tempDir();
  try {
    const root = buildInstallRoot(path.join(dir, 'install'));
    const folder = 'BakeMe/UI';
    fs.mkdirSync(path.join(root, 'BakeMe', 'UI'), { recursive: true });
    fs.writeFileSync(path.join(root, 'CakeView.exe'), 'cakeview');
    const plan = buildBakeInvocation({
      root,
      exe: path.join(root, 'CakeView.exe'),
      folder,
      name: 'My Show',
    });
    assert.equal(plan.ok, true);
    assert.deepEqual(plan.errors, []);
    const folderArg = expectedFolderArg(root, folder);
    assert.equal(plan.arguments, `"${folderArg}" "My Show" ${BAKE_MODE} ${BAKE_MARKER}`);
    assert.equal(plan.arguments.endsWith('" 3 0x99'), true);
    assert.deepEqual(plan.argv, [folderArg, 'My Show', '3', '0x99']);
    assert.equal(plan.workingDirectory, path.resolve(root));
    assert.equal(plan.useShellExecute, false);
    assert.equal(plan.fileName, path.join(root, 'CakeView.exe'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('blank root, exe, folder or name is refused', () => {
  const plan = buildBakeInvocation({ root: '', exe: '', folder: '', name: '' });
  assert.equal(plan.ok, false);
  assert.equal(plan.argv.length, 0);
  assert.deepEqual(plan.errors, [
    'root is required.',
    'exe (CakeviewPath) is required.',
    'folder is required.',
    'name is required.',
  ]);
});

test('missing paths are refused by default and accepted with checkPaths:false', () => {
  const dir = tempDir();
  try {
    const root = path.join(dir, 'install');
    const strict = buildBakeInvocation({
      root,
      exe: path.join(dir, 'CakeView.exe'),
      folder: 'BakeMe/UI',
      name: 'Show',
    });
    assert.equal(strict.ok, false);
    assert.equal(strict.errors.length, 3);
    assert.ok(strict.errors[0].includes('root directory not found'));
    assert.ok(strict.errors[1].includes('CakeView executable not found'));
    assert.ok(strict.errors[2].includes('bake folder not found'));

    const hostLike = buildBakeInvocation({
      root,
      exe: path.join(dir, 'CakeView.exe'),
      folder: 'BakeMe/UI',
      name: 'Show',
      checkPaths: false,
    });
    assert.equal(hostLike.ok, true);
    assert.deepEqual(hostLike.errors, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a rooted folder outside the root is built but warned about', () => {
  const dir = tempDir();
  try {
    const root = buildInstallRoot(path.join(dir, 'install'));
    const outside = path.join(dir, 'outside');
    fs.mkdirSync(outside, { recursive: true });
    fs.writeFileSync(path.join(root, 'CakeView.exe'), 'cakeview');
    const plan = buildBakeInvocation({
      root,
      exe: path.join(root, 'CakeView.exe'),
      folder: outside,
      name: 'Show',
    });
    assert.equal(plan.ok, true);
    assert.equal(plan.warnings.length, 1);
    assert.ok(plan.warnings[0].includes('outside the install root'));
    assert.equal(plan.argv[0], outside.split(path.sep).join('/'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('names containing quotes are refused', () => {
  const dir = tempDir();
  try {
    const root = buildInstallRoot(path.join(dir, 'install'));
    fs.writeFileSync(path.join(root, 'CakeView.exe'), 'cakeview');
    const plan = buildBakeInvocation({
      root,
      exe: path.join(root, 'CakeView.exe'),
      folder: 'BakeMe',
      name: 'Bad "Name"',
    });
    assert.equal(plan.ok, false);
    assert.deepEqual(plan.errors, ['name must not contain quotes or line breaks.']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a relative exe is resolved against the install root', () => {
  const dir = tempDir();
  try {
    const root = buildInstallRoot(path.join(dir, 'install'));
    fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
    const exe = path.join(root, 'tools', 'CakeView.exe');
    fs.writeFileSync(exe, 'cakeview');
    const plan = buildBakeInvocation({ root, exe: 'tools/CakeView.exe', folder: 'BakeMe', name: 'Show' });
    assert.equal(plan.ok, true);
    assert.equal(plan.resolvedExe, exe);
    assert.equal(plan.fileName, 'tools/CakeView.exe');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
