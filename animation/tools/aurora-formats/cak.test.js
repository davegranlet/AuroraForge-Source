'use strict';

// The shared CAK entry point must dispatch by FDIR generation. It used to
// re-export the FDIR 9.3 backend's `openArchive` last, which shadowed the
// JavaScript reader and rejected every other generation, including FDIR 9.9 -
// the format WWE 2K26 and this repository's own writer produce.
//
// Fixtures are built here with the repo's own writer; no game data is read.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const cak = require('./cak');
const foundry = path.join(__dirname, '..', '..', '..', 'cak-foundry', 'electron');
const reader = require(path.join(foundry, 'cak-reader.js'));
const backend = require(path.join(foundry, 'cak-v93-backend.js'));

let tmpRoot;
test.before(() => { tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-cak-dispatch-')); });
test.after(() => { fs.rmSync(tmpRoot, { recursive: true, force: true }); });

function writeArchive(label) {
  const dir = path.join(tmpRoot, label);
  const bake = path.join(dir, 'bake');
  fs.mkdirSync(path.join(bake, 'Root', 'Character', 'Assets'), { recursive: true });
  fs.writeFileSync(path.join(bake, 'Root', 'Character', 'Assets', 'payload.bin'), Buffer.alloc(48, 3));
  const out = path.join(dir, 'written.cak');
  cak.buildCak(bake, out, { storeRaw: true });
  return out;
}

test('the dispatcher is not shadowed by the spread order', () => {
  assert.equal(cak.openArchiveReader, reader.openArchive, 'the reader must stay reachable');
  assert.equal(cak.openArchiveBackend, backend.openArchive, 'the 9.3 backend must stay reachable');
  assert.notEqual(cak.openArchive, backend.openArchive, 'openArchive must be the dispatcher, not the 9.3 backend');
});

test('a FDIR 9.9 archive written by the repo writer opens through the reader', () => {
  const archive = writeArchive('v99');
  assert.deepEqual(
    [...fs.readFileSync(archive).subarray(0, 8)],
    [0x46, 0x44, 0x49, 0x52, 9, 9, 0, 0x81],
    'the fixture must actually be FDIR 9.9',
  );
  const session = cak.openArchive(archive);
  assert.equal(session.archiveName, 'written.cak');
  assert.ok(Array.isArray(session.files) && session.files.length >= 2, 'the catalog must be read');
  assert.ok(session.key > 0, 'the archive key must be recovered');
});

test('the reader session supports the mod-set key extraction that used to fail', () => {
  // Mirrors addons/modtoolbox-v0-1-0/src/modsets.js, which calls openArchive
  // with no backend tool path and expects resolved, extractable file names.
  const session = cak.openArchive(writeArchive('modset'));
  const keys = session.files
    .filter((file) => file.nameResolved && (file.extractable || file.externalPayload))
    .map((file) => String(file.name).toLowerCase());
  assert.ok(keys.length > 0, 'a resolved CAK must yield at least one path key');
  assert.ok(keys.includes('character/assets/payload.bin'), keys.join(', '));
});

test('a supplied backend tool path does not divert a non-9.3 archive', () => {
  const archive = writeArchive('tool-ignored');
  const session = cak.openArchive(archive, { backendToolPath: path.join(tmpRoot, 'missing', 'FTribTool.dll') });
  assert.ok(session.files.length >= 2, 'a 9.9 archive must not be handed to the 9.3 backend');
});

test('an unreadable file fails closed with the reader message', () => {
  const broken = path.join(tmpRoot, 'tiny.cak');
  fs.writeFileSync(broken, Buffer.alloc(4));
  assert.throws(() => cak.openArchive(broken), /too small to contain a valid catalog/);
});

test('a non-archive extension is rejected instead of guessed', () => {
  const foreign = path.join(tmpRoot, 'archive.zip');
  fs.writeFileSync(foreign, Buffer.alloc(4096, 0x11));
  assert.throws(() => cak.openArchive(foreign), /one readable \.cak archive/);
});
