'use strict';

// Fixtures are synthetic CAKs generated here, never game data:
//  * a hand-assembled minimal catalog (full byte control for the reject classes)
//  * one archive produced by the repo's own writer (cak-foundry buildCak), which
//    proves the scanner accepts what the shipped writer emits.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { encodePairs, encodeStringTable, buildCak } = require('./aurora-formats/cak');
const {
  scanImport, inspectArchive, ImportScanError, MAGIC,
  MANIFEST_IMPORTED, REPORT_NAME, MAX_CAKS,
} = require('./cak-import-scan');

const TOOL = path.join(__dirname, 'cak-import-scan.js');
let tmpRoot;

test.before(() => { tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-cak-import-')); });
test.after(() => { fs.rmSync(tmpRoot, { recursive: true, force: true }); });

let counter = 0;
function scratch(label = 'case') {
  counter += 1;
  const dir = path.join(tmpRoot, `${String(counter).padStart(3, '0')}-${label}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// --- synthetic CAK builder (minimal protected FDIR 9.9 catalog) -------------
function buildSyntheticCak(spec = {}) {
  const key = (spec.key === undefined ? 0x12345678 : spec.key) >>> 0;
  const fileSpecs = spec.files === undefined ? [{ leaf: 'Test', size: 4 }] : spec.files;
  const fileCount = fileSpecs.length;
  const folderCount = 1;

  const folderHashOffset = 92;
  const fileHashOffset = folderHashOffset + folderCount * 12;
  const fileTableOffset = fileHashOffset + fileCount * 12;
  const fileTableSize = fileCount * 34; // no chunk tables
  const folderTableOffset = fileTableOffset + fileTableSize;
  const folderTableSize = 20 + fileCount * 4; // one folder, no children
  const stringTableOffset = folderTableOffset + folderTableSize;

  const records = [Buffer.from([0, 0])];
  let cursor = 2;
  const folderNameOffset = cursor;
  const folderRecord = Buffer.concat([Buffer.from([4]), Buffer.from('Root', 'utf8'), Buffer.from([0])]);
  records.push(folderRecord); cursor += folderRecord.length;
  const leafOffsets = fileSpecs.map((file) => {
    const name = Buffer.from(String(file.leaf === undefined ? 'Test' : file.leaf), 'utf8');
    const record = Buffer.concat([Buffer.from([name.length]), name, Buffer.from([0])]);
    records.push(record);
    const at = cursor;
    cursor += record.length;
    return at;
  });
  const plainStrings = Buffer.concat(records);
  const payloadStart = stringTableOffset + plainStrings.length;

  const payloads = [];
  let payloadOffset = payloadStart;
  const fileRecords = fileSpecs.map((file, index) => {
    const size = file.size === undefined ? 4 : file.size;
    const storedSize = spec.storedSize !== undefined ? spec.storedSize : size;
    const record = Buffer.alloc(34);
    record.writeUInt32LE(leafOffsets[index], 0);
    record.writeUInt32LE(0, 4); // folder 0
    record.writeUInt32LE(storedSize, 8);
    record.write('BIN\0', 12, 4, 'ascii');
    record.writeBigUInt64LE(spec.fileOffset === undefined ? BigInt(payloadOffset) : BigInt(spec.fileOffset), 16);
    record.writeUInt32LE(size, 24);
    record.writeUInt16LE(0, 28);
    record[30] = 0; record[31] = 0; record[32] = 0; record[33] = 0;
    if (spec.fileOffset === undefined && spec.storedSize === undefined) {
      payloads.push(Buffer.alloc(size, 0x41));
      payloadOffset += size;
    }
    return record;
  });

  const folderRecordTable = Buffer.alloc(folderTableSize);
  folderRecordTable.writeUInt32LE(folderNameOffset, 8);
  folderRecordTable.writeUInt32LE(0, 12);
  folderRecordTable.writeUInt32LE(fileCount, 16);
  fileRecords.forEach((_, index) => folderRecordTable.writeInt32LE(index, 20 + index * 4));

  const words = [
    fileCount, folderCount, fileCount, folderCount * 12, 0, folderHashOffset,
    fileCount * 12, 0, fileHashOffset, fileTableSize, 0, fileTableOffset,
    folderTableSize, 0, folderTableOffset, plainStrings.length, 0, stringTableOffset,
    0, 0, payloadStart,
  ];
  const header = Buffer.alloc(84);
  words.forEach((word, index) => header.writeUInt32LE(word >>> 0, index * 4));

  return Buffer.concat([
    Buffer.from('FDIR'), Buffer.from([9, 9, 0, 0x81]),
    encodePairs(header, key),
    encodePairs(Buffer.alloc(folderCount * 12), key),
    encodePairs(Buffer.alloc(fileCount * 12), key),
    encodePairs(Buffer.concat(fileRecords), key),
    encodePairs(folderRecordTable, key),
    encodePairs(encodeStringTable(plainStrings), key),
    ...payloads,
  ]);
}

function writeFixture(dir, name, buffer) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, buffer);
  return file;
}

function makeGame(label) {
  const gameDir = scratch(label);
  fs.mkdirSync(path.join(gameDir, 'import'), { recursive: true });
  fs.mkdirSync(path.join(gameDir, 'mods'), { recursive: true });
  return gameDir;
}

function listTree(dir) {
  const out = [];
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      const relative = path.relative(dir, full).replace(/\\/g, '/');
      if (entry.isDirectory()) { out.push(`${relative}/`); walk(full); } else out.push(relative);
    }
  };
  walk(dir);
  return out.sort();
}

// --- validation contract ----------------------------------------------------
test('a minimal synthetic CAK is accepted with file/folder counts and a key', () => {
  const dir = scratch('valid');
  const file = writeFixture(dir, 'minimal.cak', buildSyntheticCak());
  const entry = inspectArchive(file);
  assert.equal(entry.ok, true, entry.reason);
  assert.equal(entry.code, 'accepted');
  assert.equal(entry.files, 1);
  assert.equal(entry.folders, 1);
  assert.equal(entry.key, 0x12345678);
  assert.equal(entry.keyHex, '0x12345678');
  assert.equal(entry.bytes, fs.statSync(file).size);
  assert.deepEqual(MAGIC, Buffer.from([0x46, 0x44, 0x49, 0x52, 0x09, 0x09, 0x00, 0x81]));
});

test('an archive produced by the repo writer is accepted', () => {
  const dir = scratch('writer');
  const bake = path.join(dir, 'bake');
  fs.mkdirSync(path.join(bake, 'Root', 'Character', 'Assets'), { recursive: true });
  fs.writeFileSync(path.join(bake, 'Root', 'Character', 'Assets', 'payload.bin'), Buffer.alloc(48, 3));
  const out = path.join(dir, 'written.cak');
  buildCak(bake, out, { storeRaw: true });
  const entry = inspectArchive(out);
  assert.equal(entry.ok, true, entry.reason);
  assert.ok(entry.files >= 2, 'the writer adds a texture database entry');
  assert.ok(entry.folders >= 2);
  assert.ok(entry.key > 0);
});

// --- rejection classes ------------------------------------------------------
test('rejection: too-small, bad-magic, unsupported-version', () => {
  const dir = scratch('prefix');
  const truncated = writeFixture(dir, 'truncated.cak', Buffer.alloc(50));
  assert.equal(inspectArchive(truncated).scanCode, 'too-small');

  const foreign = writeFixture(dir, 'renamed-zip.cak', Buffer.concat([Buffer.from('PK\u0003\u0004', 'binary'), Buffer.alloc(300, 0x11)]));
  assert.equal(inspectArchive(foreign).scanCode, 'bad-magic');

  const oldVersion = Buffer.from(buildSyntheticCak());
  oldVersion[4] = 8; oldVersion[5] = 3;
  const stale = writeFixture(dir, 'fdir-8-3.cak', oldVersion);
  const staleEntry = inspectArchive(stale);
  assert.equal(staleEntry.scanCode, 'unsupported-version');
  assert.match(staleEntry.reason, /FDIR 8\.3/);
});

test('rejection: catalog-unreadable when no key reproduces the header', () => {
  const dir = scratch('corrupt-header');
  const corrupt = Buffer.from(buildSyntheticCak());
  corrupt[24] ^= 0x5a; // a word inside the encrypted 84-byte catalog header
  assert.equal(inspectArchive(writeFixture(dir, 'corrupt.cak', corrupt)).scanCode, 'catalog-unreadable');
});

test('rejection: catalog-structure when a record points inside the header', () => {
  const dir = scratch('unsafe-offset');
  const unsafe = writeFixture(dir, 'unsafe.cak', buildSyntheticCak({ fileOffset: 8 }));
  const entry = inspectArchive(unsafe);
  assert.equal(entry.scanCode, 'catalog-structure');
  assert.match(entry.reason, /unsafe offset or size/);
});

test('rejection: no-local-payload when every entry lives outside the archive', () => {
  const dir = scratch('external');
  const external = writeFixture(dir, 'external.cak', buildSyntheticCak({ storedSize: 100000 }));
  const entry = inspectArchive(external);
  assert.equal(entry.scanCode, 'no-local-payload');
});

test('rejection: empty-archive when the catalog lists no files', () => {
  const dir = scratch('empty');
  const empty = writeFixture(dir, 'empty.cak', buildSyntheticCak({ files: [] }));
  const entry = inspectArchive(empty);
  assert.equal(entry.scanCode, 'empty-archive');
  assert.equal(entry.files, 0);
});

test('rejection: not-a-regular-file for a directory named *.cak', () => {
  const dir = scratch('directory');
  const folder = path.join(dir, 'folder.cak');
  fs.mkdirSync(folder);
  assert.equal(inspectArchive(folder).scanCode, 'not-a-regular-file');
});

// --- scan, manifest and report ---------------------------------------------
test('scanImport accepts valid archives, rejects the rest, and writes a BOM-free manifest', () => {
  const gameDir = makeGame('scan');
  const importDir = path.join(gameDir, 'import');
  writeFixture(importDir, 'good-one.cak', buildSyntheticCak({ key: 0xabcdefff }));
  writeFixture(importDir, 'good-two.cak', buildSyntheticCak({ key: 0x01020304 }));
  writeFixture(importDir, 'broken.cak', Buffer.alloc(60));
  writeFixture(importDir, 'notes.txt', Buffer.from('not an archive'));
  const before = listTree(gameDir);

  const report = scanImport({ gameDir, processCheck: () => ({ running: false }) });
  assert.equal(report.counts.candidates, 3);
  assert.equal(report.counts.accepted, 2);
  assert.equal(report.counts.rejected, 1);
  assert.deepEqual(report.accepted.map((item) => item.file), ['good-one.cak', 'good-two.cak']);
  assert.equal(report.rejected[0].scanCode, 'too-small');
  assert.ok(report.rejected[0].reason.length > 10);
  assert.equal(report.ignored.length, 1);
  assert.equal(report.ignored[0].scanCode, 'not-a-cak');

  const manifestPath = path.join(gameDir, 'mods', MANIFEST_IMPORTED);
  const raw = fs.readFileSync(manifestPath);
  assert.notEqual(raw[0], 0xef, 'the manifest must not start with a UTF-8 BOM');
  const manifest = JSON.parse(raw.toString('utf8'));
  assert.deepEqual(Object.keys(manifest), ['version', 'cakOrder', 'packageOrder']);
  assert.equal(manifest.version, 1);
  assert.deepEqual(manifest.cakOrder, ['good-one.cak', 'good-two.cak']);
  assert.deepEqual(manifest.packageOrder, []);
  assert.ok(raw.toString('utf8').endsWith('\n'));

  const reportPath = path.join(gameDir, 'mods', REPORT_NAME);
  const onDisk = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  assert.equal(onDisk.schema, 'aurora-forge/cak-import-scan/v1');
  assert.equal(onDisk.accepted.length, 2);
  assert.equal(onDisk.rejected.length, 1);
  assert.equal(onDisk.manifest.requiresStaging, true);
  assert.equal(onDisk.dryRun, false);

  // nothing outside mods\ changed and no payload was touched
  const after = listTree(gameDir);
  assert.deepEqual(after.filter((item) => item.startsWith('import/')), before.filter((item) => item.startsWith('import/')));
  const added = after.filter((item) => !before.includes(item));
  assert.deepEqual(added.sort(), [`mods/${MANIFEST_IMPORTED}`, `mods/${REPORT_NAME}`].sort());
});

test('merge keeps existing order, dedupes case-insensitively, and is idempotent', () => {
  const gameDir = makeGame('merge');
  const importDir = path.join(gameDir, 'import');
  const manifestPath = path.join(gameDir, 'mods', MANIFEST_IMPORTED);
  fs.writeFileSync(manifestPath, JSON.stringify({
    version: 1,
    cakOrder: ['CustomMusic.cak', 'Existing.cak'],
    packageOrder: ['Custom_Music.pck'],
  }, null, 2));

  writeFixture(importDir, 'existing.CAK', buildSyntheticCak());
  writeFixture(importDir, 'newmod.cak', buildSyntheticCak({ key: 0x0f0f0f0f }));

  const first = scanImport({ gameDir, processCheck: () => ({ running: false }) });
  assert.deepEqual(first.manifest.cakOrder, ['CustomMusic.cak', 'Existing.cak', 'newmod.cak']);
  assert.deepEqual(first.manifest.packageOrder, ['Custom_Music.pck']);
  assert.deepEqual(first.accepted.map((item) => item.file), ['newmod.cak']);
  const duplicate = first.rejected.find((item) => item.file === 'existing.CAK');
  assert.ok(duplicate, 'the case-insensitive duplicate must be reported');
  assert.equal(duplicate.scanCode, 'already-listed');

  const second = scanImport({ gameDir, processCheck: () => ({ running: false }) });
  assert.deepEqual(second.manifest.cakOrder, ['CustomMusic.cak', 'Existing.cak', 'newmod.cak']);
  assert.equal(second.manifest.changed, false);
  assert.equal(second.counts.accepted, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(manifestPath, 'utf8')).cakOrder, ['CustomMusic.cak', 'Existing.cak', 'newmod.cak']);
});

test('scanImport reports limit-exceeded instead of exceeding the loader CAK cap', () => {
  const gameDir = makeGame('limit');
  const full = Array.from({ length: MAX_CAKS }, (_, index) => `filler-${String(index).padStart(2, '0')}.cak`);
  fs.writeFileSync(path.join(gameDir, 'mods', MANIFEST_IMPORTED), JSON.stringify({ version: 1, cakOrder: full, packageOrder: [] }));
  writeFixture(path.join(gameDir, 'import'), 'overflow.cak', buildSyntheticCak());

  const report = scanImport({ gameDir, processCheck: () => ({ running: false }) });
  assert.equal(report.counts.accepted, 0);
  assert.equal(report.rejected[0].scanCode, 'limit-exceeded');
  assert.equal(JSON.parse(fs.readFileSync(path.join(gameDir, 'mods', MANIFEST_IMPORTED), 'utf8')).cakOrder.length, MAX_CAKS);
});

test('scanImport refuses an invalid existing manifest and writes nothing', () => {
  const gameDir = makeGame('bad-manifest');
  const manifestPath = path.join(gameDir, 'mods', MANIFEST_IMPORTED);
  const broken = '{"version":2,"cakOrder":["a.zip"],"packageOrder":[]}';
  fs.writeFileSync(manifestPath, broken);
  writeFixture(path.join(gameDir, 'import'), 'fine.cak', buildSyntheticCak());

  assert.throws(
    () => scanImport({ gameDir, processCheck: () => ({ running: false }) }),
    (error) => error instanceof ImportScanError && error.code === 'manifest-invalid',
  );
  assert.equal(fs.readFileSync(manifestPath, 'utf8'), broken, 'the existing manifest must be left untouched');
  assert.equal(fs.existsSync(path.join(gameDir, 'mods', REPORT_NAME)), false);
});

// --- guards -----------------------------------------------------------------
test('scanImport refuses while the game process is running', () => {
  const gameDir = makeGame('running');
  writeFixture(path.join(gameDir, 'import'), 'good.cak', buildSyntheticCak());
  assert.throws(
    () => scanImport({ gameDir, processCheck: () => ({ running: true }) }),
    (error) => error instanceof ImportScanError && error.code === 'game-running',
  );
  assert.equal(fs.readdirSync(path.join(gameDir, 'mods')).length, 0);
  assert.equal(fs.existsSync(path.join(gameDir, 'mods', MANIFEST_IMPORTED)), false);
});

test('scanImport refuses to write into a live install without --confirm-staging', () => {
  const gameDir = makeGame('protected');
  fs.writeFileSync(path.join(gameDir, 'DataCtrlLink.log'), '');
  writeFixture(path.join(gameDir, 'import'), 'good.cak', buildSyntheticCak());
  assert.throws(
    () => scanImport({ gameDir, processCheck: () => ({ running: false }) }),
    (error) => error instanceof ImportScanError && error.code === 'protected-install',
  );
  assert.equal(fs.existsSync(path.join(gameDir, 'mods', MANIFEST_IMPORTED)), false);

  const dry = scanImport({ gameDir, dryRun: true });
  assert.equal(dry.written.manifest, false);
  assert.equal(fs.existsSync(path.join(gameDir, 'mods', MANIFEST_IMPORTED)), false);

  const confirmed = scanImport({ gameDir, confirmStaging: true, processCheck: () => ({ running: false }) });
  assert.equal(confirmed.written.manifest, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(gameDir, 'mods', MANIFEST_IMPORTED), 'utf8')).cakOrder, ['good.cak']);
});

test('scanImport refuses a missing import folder', () => {
  const gameDir = scratch('no-import');
  fs.mkdirSync(path.join(gameDir, 'mods'));
  assert.throws(
    () => scanImport({ gameDir, dryRun: true }),
    (error) => error instanceof ImportScanError && error.code === 'import-missing',
  );
});

test('dry run reports the same merge but writes no files', () => {
  const gameDir = makeGame('dry');
  writeFixture(path.join(gameDir, 'import'), 'good.cak', buildSyntheticCak());
  const report = scanImport({ gameDir, dryRun: true });
  assert.equal(report.counts.accepted, 1);
  assert.deepEqual(report.manifest.cakOrder, ['good.cak']);
  assert.equal(listTree(path.join(gameDir, 'mods')).length, 0);
});

// --- classifier hand-off ----------------------------------------------------
test('every rejection carries code, plain, fixable and fix when fixable', () => {
  const gameDir = makeGame('classified');
  const importDir = path.join(gameDir, 'import');
  writeFixture(importDir, 'good.cak', buildSyntheticCak());
  writeFixture(importDir, 'short.cak', Buffer.alloc(40));
  writeFixture(importDir, 'zip.cak', Buffer.concat([Buffer.from('PK\u0003\u0004', 'binary'), Buffer.alloc(200, 9)]));
  writeFixture(importDir, 'notes.txt', Buffer.from('hello'));

  const report = scanImport({ gameDir, dryRun: true });
  assert.equal(report.classifier, 'animation/tools/cak-import-fixes.js');
  assert.equal(report.rejected.length, 2);
  for (const item of report.rejected) {
    assert.equal(typeof item.code, 'string');
    assert.ok(item.code.length > 0);
    assert.equal(typeof item.plain, 'string');
    assert.ok(item.plain.length > 10, `${item.file} must carry a plain-language explanation`);
    assert.equal(typeof item.fixable, 'boolean');
    if (item.fixable) assert.ok(item.fix && item.fix.summary, `${item.file} claims fixable without a fix`);
    else assert.equal(item.fix, null);
  }
  assert.equal(report.rejected.find((item) => item.file === 'short.cak').code, 'truncated');
  assert.equal(report.rejected.find((item) => item.file === 'zip.cak').code, 'not-a-cak');
  assert.equal(report.ignored[0].code, 'not-a-cak');
  assert.ok(report.ignored[0].plain.length > 10);
});

test('an older CAK generation is classified with the re-wrap fix', () => {
  const gameDir = makeGame('older');
  const older = Buffer.from(buildSyntheticCak());
  older[4] = 8; older[5] = 3;
  writeFixture(path.join(gameDir, 'import'), 'from-2k25.cak', older);
  const report = scanImport({ gameDir, dryRun: true });
  const entry = report.rejected[0];
  assert.equal(entry.scanCode, 'unsupported-version');
  assert.equal(entry.code, 'older-generation');
  assert.equal(entry.fixable, true);
  assert.match(entry.fix.summary, /Re-wrap/i);
});

test('a version newer than 9.9 is contradicted by physical evidence, not guessed', () => {
  const gameDir = makeGame('newer');
  const newer = Buffer.from(buildSyntheticCak());
  newer[4] = 9; newer[5] = 10;
  writeFixture(path.join(gameDir, 'import'), 'future.cak', newer);
  const report = scanImport({ gameDir, dryRun: true });
  const entry = report.rejected[0];
  assert.equal(entry.scanCode, 'unsupported-version');
  assert.equal(entry.code, 'newer-generation');
  assert.match(entry.plain, /9\.10/);
});

test('a sibling source folder turns an unreadable catalog into a fixable rebuild', () => {
  const gameDir = makeGame('source-folder');
  const importDir = path.join(gameDir, 'import');
  const corrupt = Buffer.from(buildSyntheticCak());
  corrupt[24] ^= 0x5a;
  writeFixture(importDir, 'MyMod.cak', corrupt);
  fs.mkdirSync(path.join(importDir, 'MyMod', 'Root', 'Character'), { recursive: true });
  fs.writeFileSync(path.join(importDir, 'MyMod', 'Root', 'Character', 'a.bin'), Buffer.alloc(8, 1));

  const report = scanImport({ gameDir, dryRun: true });
  const entry = report.rejected[0];
  assert.equal(entry.scanCode, 'catalog-unreadable');
  assert.equal(entry.code, 'wrong-key');
  assert.equal(entry.fixable, true);
  assert.match(entry.fix.summary, /MyMod\.cak/);
  assert.match(entry.fix.steps.join(' '), /basename derives the archive key|Do not copy or rename/);
});

test('the drop-duplicate fix appears only for a proven byte-identical duplicate', () => {
  const identicalGame = makeGame('duplicate-identical');
  const identicalBytes = buildSyntheticCak({ key: 0x22223333 });
  fs.writeFileSync(path.join(identicalGame, 'mods', 'same.cak'), identicalBytes);
  fs.writeFileSync(path.join(identicalGame, 'mods', MANIFEST_IMPORTED), JSON.stringify({ version: 1, cakOrder: ['same.cak'], packageOrder: [] }));
  writeFixture(path.join(identicalGame, 'import'), 'same.cak', identicalBytes);
  const identical = scanImport({ gameDir: identicalGame, dryRun: true }).rejected[0];
  assert.equal(identical.scanCode, 'already-listed');
  assert.equal(identical.code, 'duplicate-name');
  assert.equal(identical.fixable, true);
  assert.match(identical.fix.summary, /duplicate|one copy/i);

  const differentGame = makeGame('duplicate-different');
  fs.writeFileSync(path.join(differentGame, 'mods', 'same.cak'), buildSyntheticCak({ key: 0x44445555 }));
  fs.writeFileSync(path.join(differentGame, 'mods', MANIFEST_IMPORTED), JSON.stringify({ version: 1, cakOrder: ['same.cak'], packageOrder: [] }));
  writeFixture(path.join(differentGame, 'import'), 'same.cak', buildSyntheticCak({ key: 0x66667777 }));
  const different = scanImport({ gameDir: differentGame, dryRun: true }).rejected[0];
  assert.equal(different.scanCode, 'already-listed');
  assert.equal(different.code, 'duplicate-name');
  assert.equal(different.fixable, false, 'a matching name alone must not enable the drop-duplicate fix');
});


test('CLI --dry-run --json prints the result and writes nothing', () => {
  const gameDir = makeGame('cli');
  writeFixture(path.join(gameDir, 'import'), 'good.cak', buildSyntheticCak());
  writeFixture(path.join(gameDir, 'import'), 'truncated.cak', Buffer.alloc(40));
  const stdout = execFileSync(process.execPath, [TOOL, gameDir, '--dry-run', '--json'], { encoding: 'utf8', windowsHide: true });
  const parsed = JSON.parse(stdout);
  assert.equal(parsed.dryRun, true);
  assert.equal(parsed.counts.accepted, 1);
  assert.equal(parsed.counts.rejected, 1);
  assert.equal(parsed.rejected[0].scanCode, 'too-small');
  assert.equal(listTree(path.join(gameDir, 'mods')).length, 0);
});

test('CLI refuses without a game directory', () => {
  assert.throws(
    () => execFileSync(process.execPath, [TOOL], { encoding: 'utf8', stdio: 'pipe', windowsHide: true }),
    (error) => error.status === 2,
  );
});
