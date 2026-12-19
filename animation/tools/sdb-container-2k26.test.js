'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { decodeContainer, isContainer } = require('./sdb-container-2k26');
const { indexRecords } = require('./sdb-2k26');
const { openArchive } = require('../../umbrella-app/electron/cak-reader');

const GAME_CAK = 'C:\\SteamLibrary\\steamapps\\common\\WWE 2K26\\bakedfile03.cak';
const KNOWN_RAW = path.join(__dirname, '..', '..', 'inventory', 'matchtype-work', 'ENG.sdb');
const CREATE_CHAMPIONSHIP_ID = 1496815575;
const CREATE_CHAMPIONSHIP_TEXT = 'CREATE A CHAMPIONSHIP';
const HAS_GAME = fs.existsSync(GAME_CAK);

let archive;
function archiveSession() {
  if (!archive) archive = openArchive(GAME_CAK, {});
  return archive;
}

function readStored(entry) {
  const fd = fs.openSync(GAME_CAK, 'r');
  try {
    const stored = Buffer.alloc(entry.storedSize);
    fs.readSync(fd, stored, 0, entry.storedSize, Number(entry.offset));
    return stored;
  } finally { fs.closeSync(fd); }
}

function engEntry() {
  const session = archiveSession();
  const entry = session.files.find((file) => file.name === 'Sdb/ENG.sdb');
  assert.ok(entry, 'bakedfile03.cak must list Sdb/ENG.sdb');
  return { session, entry, stored: readStored(entry) };
}

let cached;
function eng() {
  if (!cached) cached = engEntry();
  return cached;
}

test('isContainer separates raw SDB files from packed CAK payloads', () => {
  const raw = fs.readFileSync(KNOWN_RAW);
  assert.equal(isContainer(raw), false, 'a raw 2K26 SDB must not be reported as a container');
  if (HAS_GAME) {
    const { stored } = eng();
    assert.equal(isContainer(stored), true, 'the stored CAK payload must be reported as a container');
  }
  assert.equal(isContainer(Buffer.alloc(0)), false);
  assert.equal(isContainer('not a buffer'), false);
});

test('Sdb/ENG.sdb flags prove the v9.9 EncryptedPlus container', { skip: !HAS_GAME && 'WWE 2K26 bakedfile03.cak is not installed' }, () => {
  const { entry } = eng();
  assert.deepEqual(entry.flags.slice(0, 2), [0, 17], 'flag byte 0x11 = Encrypted | EncryptedPlus');
  assert.equal(entry.compressed, false);
  assert.equal(entry.storedSize, entry.expandedSize);
  assert.equal(entry.chunks[entry.chunks.length - 1].end, entry.storedSize);
});

test('decodeContainer recovers the live game SDB and resolves a known string', { skip: !HAS_GAME && 'WWE 2K26 bakedfile03.cak is not installed' }, () => {
  const { session, entry, stored } = eng();
  const original = Buffer.from(stored);
  const raw = decodeContainer(stored, { archiveKey: session.key, chunks: entry.chunks, storedSize: entry.storedSize, offset: Number(entry.offset) });
  assert.ok(stored.equals(original), 'the packed input buffer must not be mutated');
  assert.equal(raw.length, stored.length);
  assert.equal(raw.readUInt32LE(0), 256);
  const table = indexRecords(raw);
  assert.equal(table.version, 256);
  assert.equal(table.count, 113992);
  const record = table.get(CREATE_CHAMPIONSHIP_ID);
  assert.ok(record, `string id ${CREATE_CHAMPIONSHIP_ID} must exist`);
  assert.equal(record.text, CREATE_CHAMPIONSHIP_TEXT);
});

test('archive-key-only fallback matches the offset-derived decode', { skip: !HAS_GAME && 'WWE 2K26 bakedfile03.cak is not installed' }, () => {
  const { session, entry, stored } = eng();
  const withOffset = decodeContainer(stored, { archiveKey: session.key, chunks: entry.chunks, storedSize: entry.storedSize, offset: Number(entry.offset) });
  const keyOnly = decodeContainer(stored, { archiveKey: session.key, chunks: entry.chunks });
  assert.ok(keyOnly.equals(withOffset), 'both key paths must produce identical bytes');
  assert.equal(indexRecords(keyOnly).count, 113992);
});

test('every Sdb entry in bakedfile03.cak decodes to a valid 2K26 SDB', { skip: !HAS_GAME && 'WWE 2K26 bakedfile03.cak is not installed' }, () => {
  const session = archiveSession();
  const entries = session.files.filter((file) => /\.sdb$/i.test(file.name) && file.flags[0] === 0 && file.flags[1] === 17);
  assert.ok(entries.length >= 12, `expected at least 12 SDB containers, saw ${entries.length}`);
  for (const entry of entries) {
    const stored = readStored(entry);
    const raw = decodeContainer(stored, { archiveKey: session.key, chunks: entry.chunks, storedSize: entry.storedSize, offset: Number(entry.offset) });
    const table = indexRecords(raw);
    assert.equal(table.version, 256, `${entry.name} version`);
    assert.ok(table.count > 0, `${entry.name} record count`);
  }
});

test('decodeContainer refuses corrupted, truncated and mismatched input', { skip: !HAS_GAME && 'WWE 2K26 bakedfile03.cak is not installed' }, () => {
  const { session, entry, stored } = eng();
  const base = { archiveKey: session.key, chunks: entry.chunks, storedSize: entry.storedSize, offset: Number(entry.offset) };

  const badCount = Buffer.from(stored);
  badCount[4] ^= 0xff;
  assert.throws(() => decodeContainer(badCount, base), /Decoded SDB/);

  const badIndex = Buffer.from(stored);
  badIndex[8] ^= 0xff;
  assert.throws(() => decodeContainer(badIndex, base), /index table|string pool/);

  assert.throws(() => decodeContainer(stored.subarray(0, 100), base), /truncated/);

  const badKey = { ...base, archiveKey: 0xdeadbeef };
  assert.throws(() => decodeContainer(stored, badKey), /Decoded SDB|recover/);

  const badChunks = { ...base, chunks: [{ end: entry.storedSize - 4 }] };
  assert.throws(() => decodeContainer(stored, badChunks), /does not match the chunk table end/);

  assert.throws(() => decodeContainer('not a buffer', base), /must be a Buffer/);
});

test('decodeContainer is idempotent on an already-raw SDB', () => {
  const raw = fs.readFileSync(KNOWN_RAW);
  const again = decodeContainer(raw, {});
  assert.ok(again.equals(raw));
  assert.notStrictEqual(again, raw, 'a copy is returned, not the caller buffer');
  assert.equal(indexRecords(again).count, 113838);
});
