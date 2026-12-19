'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const gamesave = require('../../../animation/tools/aurora-formats/gamesave.js');
const snaps = require('../src/gamesave-snapshot');

const KEY = Buffer.alloc(32, 7);
const NONCE = Buffer.alloc(12, 9);

function tempDir(label) {
  return fs.mkdtempSync(path.join(process.env.AURORA_TEST_TEMP || os.tmpdir(), `aurora-${label}-`));
}

function sampleSave(slotId = 3) {
  return gamesave.encode({
    displayName: 'slot 03',
    header: { slotId, typeId: 26, uniqueId: 0x1234 },
    members: [
      { id: 2, body: Buffer.from([0, 1, 2, 3]) },
      { id: 1, body: Buffer.from(JSON.stringify({ shows: [{ id: 3 }] })) },
    ],
  }, { key: KEY, compress: (buffer) => zlib.deflateSync(buffer), nonce: NONCE });
}

function writeSave(dir, name, bytes) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, bytes);
  return file;
}

test('snapshot copies the save and writes a hash manifest', () => {
  const root = tempDir('snapshot');
  try {
    const source = writeSave(path.join(root, 'saves'), 'universe.save', sampleSave(3));
    const destDir = path.join(root, 'snaps');
    const now = new Date(2026, 10, 10, 12, 30, 45);
    const result = snaps.snapshot({ source, destDir, name: 'My Universe', now });
    assert.equal(result.slotId, 3);
    assert.equal(fs.existsSync(result.file), true);
    assert.equal(path.basename(result.file), 'slot3_20261110_123045_My Universe.save');
    const manifest = JSON.parse(fs.readFileSync(result.manifest, 'utf8'));
    assert.equal(manifest.schema, snaps.SNAPSHOT_SCHEMA);
    assert.equal(manifest.slotId, 3);
    assert.equal(manifest.files[0].sha256.length, 64);
    assert.deepEqual(fs.readFileSync(result.file), fs.readFileSync(source));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('verifySnapshot accepts an untampered snapshot', () => {
  const root = tempDir('verify');
  try {
    const source = writeSave(path.join(root, 'saves'), 'universe.save', sampleSave(1));
    const destDir = path.join(root, 'snaps');
    const result = snaps.snapshot({ source, destDir, name: 'clean', now: new Date(2026, 0, 1) });
    const check = snaps.verifySnapshot({ snapshotDir: destDir, manifestFile: path.basename(result.manifest) });
    assert.equal(check.ok, true);
    assert.equal(check.files[0].slotId, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('verifySnapshot rejects a tampered payload', () => {
  const root = tempDir('tamper');
  try {
    const source = writeSave(path.join(root, 'saves'), 'universe.save', sampleSave(2));
    const destDir = path.join(root, 'snaps');
    const result = snaps.snapshot({ source, destDir, name: 'tamper', now: new Date(2026, 0, 1) });
    const bytes = fs.readFileSync(result.file);
    bytes[bytes.length - 1] ^= 0xff;
    fs.writeFileSync(result.file, bytes);
    assert.throws(() => snaps.verifySnapshot({ snapshotDir: destDir, manifestFile: path.basename(result.manifest) }),
      /hash check/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('restoreSnapshot verifies first and copies back only inside the allowed root', () => {
  const root = tempDir('restore');
  try {
    const source = writeSave(path.join(root, 'saves'), 'universe.save', sampleSave(4));
    const destDir = path.join(root, 'snaps');
    const result = snaps.snapshot({ source, destDir, name: 'restore', now: new Date(2026, 0, 1) });
    const targetRoot = path.join(root, 'restore-target');
    fs.mkdirSync(targetRoot, { recursive: true });
    const restored = snaps.restoreSnapshot({
      snapshotDir: destDir,
      manifestFile: path.basename(result.manifest),
      targetFile: path.join(targetRoot, 'universe.save'),
      allowedRoot: targetRoot,
    });
    assert.equal(restored.restored, true);
    assert.equal(restored.slotId, 4);
    assert.deepEqual(fs.readFileSync(restored.target), fs.readFileSync(source));

    assert.throws(() => snaps.restoreSnapshot({
      snapshotDir: destDir,
      manifestFile: path.basename(result.manifest),
      targetFile: path.join(root, 'outside.save'),
      allowedRoot: targetRoot,
    }), /outside/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('restoreSnapshot refuses a snapshot whose slot id no longer matches', () => {
  const root = tempDir('slot-mismatch');
  try {
    const source = writeSave(path.join(root, 'saves'), 'universe.save', sampleSave(5));
    const destDir = path.join(root, 'snaps');
    const result = snaps.snapshot({ source, destDir, name: 'slot', now: new Date(2026, 0, 1) });
    const manifest = JSON.parse(fs.readFileSync(result.manifest, 'utf8'));
    manifest.slotId = 9;
    fs.writeFileSync(result.manifest, JSON.stringify(manifest, null, 2));
    assert.throws(() => snaps.verifySnapshot({ snapshotDir: destDir, manifestFile: path.basename(result.manifest) }),
      /slot id mismatch/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('snapshot names are sanitised and traversal-safe', () => {
  const root = tempDir('names');
  try {
    const source = writeSave(path.join(root, 'saves'), 'universe.save', sampleSave(6));
    const destDir = path.join(root, 'snaps');
    const result = snaps.snapshot({ source, destDir, name: '../evil name?', now: new Date(2026, 0, 1) });
    assert.equal(path.basename(result.file).startsWith('slot6_'), true);
    assert.equal(result.file.includes('..'), false);
    assert.throws(() => snaps.verifySnapshot({ snapshotDir: destDir, manifestFile: '../escape.json' }),
      /invalid snapshot file name/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
