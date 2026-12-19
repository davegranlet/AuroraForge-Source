'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const audio = require('./audio');

test('builds a WEM and reads its RIFF metadata', () => {
  const buffer = audio.buildWem([Buffer.from([1, 2, 3, 4])], 960, { sampleRate: 48000, channels: 2 });
  const result = audio.inspectWem(buffer);
  assert.strictEqual(result.magic, undefined);
  assert.strictEqual(result.sampleRate, 48000);
  assert.strictEqual(result.channels, 2);
  assert.strictEqual(result.totalSamples, 960);
});

test('builds and validates an AKPK package from a WEM', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-audio-'));
  const wemPath = path.join(dir, 'test.wem');
  const pckPath = path.join(dir, 'test.pck');
  const wemBuffer = audio.buildWem([Buffer.from([1, 2, 3, 4])], 960, { sampleRate: 48000, channels: 2 });
  fs.writeFileSync(wemPath, wemBuffer);
  const built = audio.buildPck({ entries: [{ path: wemPath, id: 1080000001 }] });
  fs.writeFileSync(pckPath, built.buffer);
  const result = audio.inspectPck(fs.readFileSync(pckPath));
  assert.strictEqual(result.valid, true);
  assert.strictEqual(result.magic, 'AKPK');
  assert.strictEqual(built.manifest.entries.length, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

function buildSyntheticAkpk(options) {
  const entries = options.entries || [];
  const entrySize = options.entrySize || 20;
  const languages = options.languages || [{ name: 'sfx', id: 0 }];
  const languageSection = Buffer.alloc(4 + languages.length * 8 + options.languageStringBytes || 0);
  // Language section: count | (stringOffset, languageId) per language | UTF-16 strings.
  const strings = Buffer.concat(languages.map((entry) => Buffer.from(entry.name + '\0', 'utf16le')));
  const stringBase = 4 + languages.length * 8;
  const languageBuffer = Buffer.alloc(stringBase + strings.length);
  languageBuffer.writeUInt32LE(languages.length, 0);
  languages.forEach((entry, index) => {
    let offset = stringBase;
    for (let i = 0; i < index; i += 1) offset += Buffer.from(languages[i].name + '\0', 'utf16le').length;
    languageBuffer.writeUInt32LE(offset, 4 + index * 8);
    languageBuffer.writeUInt32LE(entry.id, 4 + index * 8 + 4);
  });
  strings.copy(languageBuffer, stringBase);

  const bankSize = 4;
  const soundsSize = 4 + entries.length * entrySize;
  const externalsSize = 4;
  const header = Buffer.alloc(28);
  header.write('AKPK', 0, 'latin1');
  header.writeUInt32LE(24 + languageBuffer.length + bankSize + soundsSize, 4);
  header.writeUInt32LE(1, 8);
  header.writeUInt32LE(languageBuffer.length, 12);
  header.writeUInt32LE(bankSize, 16);
  header.writeUInt32LE(soundsSize, 20);
  header.writeUInt32LE(externalsSize, 24);
  const bankTable = Buffer.alloc(bankSize);
  const soundTable = Buffer.alloc(soundsSize);
  soundTable.writeUInt32LE(entries.length, 0);
  entries.forEach((entry, index) => {
    const at = 4 + index * entrySize;
    soundTable.writeUInt32LE(entry.id, at);
    soundTable.writeUInt32LE(entry.blockSize || 4096, at + 4);
    soundTable.writeUInt32LE(entry.size % 0x100000000, at + 8);
    if (entrySize === 24) soundTable.writeUInt32LE(Math.floor(entry.size / 0x100000000), at + 12);
    soundTable.writeUInt32LE(entry.startBlock, at + (entrySize === 24 ? 16 : 12));
    soundTable.writeUInt32LE(entry.languageId || 0, at + (entrySize === 24 ? 20 : 16));
  });
  const externalTable = Buffer.alloc(externalsSize);
  const headerLength = 28 + languageBuffer.length + bankSize + soundsSize + externalsSize;
  const payloads = entries.map((entry) => Buffer.alloc(entry.bytes === undefined ? entry.size : entry.bytes, entry.fill === undefined ? 0x5a : entry.fill));
  const padding = (offset) => (offset % 4096 ? 4096 - (offset % 4096) : 0);
  const chunks = [header, languageBuffer, bankTable, soundTable, externalTable];
  let cursor = headerLength;
  cursor += padding(cursor);
  chunks.push(Buffer.alloc(cursor - headerLength));
  payloads.forEach((payload) => {
    chunks.push(payload);
    cursor += payload.length;
    const pad = padding(cursor);
    chunks.push(Buffer.alloc(pad));
    cursor += pad;
  });
  return { buffer: Buffer.concat(chunks), headerLength, cursor };
}

test('inventories a built package without changing it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-audio-'));
  const wemPath = path.join(dir, 'test.wem');
  const pckPath = path.join(dir, 'test.pck');
  fs.writeFileSync(wemPath, audio.buildWem([Buffer.from([1, 2, 3, 4])], 960, { sampleRate: 48000, channels: 2 }));
  const built = audio.buildPck({ entries: [{ path: wemPath, id: 1080000000 }, { path: wemPath, id: 1080000001 }] });
  fs.writeFileSync(pckPath, built.buffer);
  const inventory = audio.inspectPckPackage(built.buffer, { file: pckPath });
  assert.strictEqual(inventory.valid, true);
  assert.deepStrictEqual(inventory.errors, []);
  assert.strictEqual(inventory.header.languagesSize, 20);
  assert.strictEqual(inventory.header.soundsSize, 4 + 2 * 20);
  assert.deepStrictEqual(inventory.languages, [{ index: 0, stringOffset: 12, languageId: 0, name: 'sfx' }]);
  assert.strictEqual(inventory.sounds.length, 2);
  assert.strictEqual(inventory.totals.sounds, 2);
  assert.strictEqual(inventory.totals.banks, 0);
  inventory.sounds.forEach((entry, index) => {
    const manifest = built.manifest.entries[index];
    assert.strictEqual(entry.id, manifest.file_id);
    assert.strictEqual(entry.offset, manifest.offset);
    assert.strictEqual(entry.size, manifest.size);
    assert.strictEqual(entry.blockSize, 4096);
  });
  const fromFile = audio.inspectPckFile(pckPath);
  assert.strictEqual(fromFile.valid, true);
  assert.strictEqual(fromFile.file, pckPath);
  assert.strictEqual(fromFile.bytes, built.buffer.length);
  assert.deepStrictEqual(fromFile.header, inventory.header);
  assert.deepStrictEqual(fromFile.sounds, inventory.sounds);
  assert.deepStrictEqual(fromFile.totals, inventory.totals);
  assert.strictEqual(audio.validateAkpk(built.buffer), null);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('reads a package from disk using only its header region', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-audio-'));
  const pckPath = path.join(dir, 'sparse.pck');
  // A small header region in front of a very large payload area proves the
  // streaming inspector never loads the payload bytes.
  const built = buildSyntheticAkpk({ entries: [{ id: 42, size: 4096, startBlock: 2 }, { id: 43, size: 8192, startBlock: 3 }] });
  const fd = fs.openSync(pckPath, 'w');
  fs.writeSync(fd, built.buffer.subarray(0, built.headerLength), 0, built.headerLength, 0);
  fs.writeSync(fd, Buffer.alloc(1), 0, 1, built.cursor + 512 * 1024 * 1024);
  fs.closeSync(fd);
  const inventory = audio.inspectPckFile(pckPath);
  assert.strictEqual(inventory.valid, true);
  assert.strictEqual(inventory.headerBytes, built.headerLength);
  assert.strictEqual(inventory.bytes, built.cursor + 512 * 1024 * 1024 + 1);
  assert.deepStrictEqual(inventory.sounds.map((entry) => entry.id), [42, 43]);
  assert.deepStrictEqual(inventory.languages, [{ index: 0, stringOffset: 12, languageId: 0, name: 'sfx' }]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('parses 24-byte entries and a multi-language list', () => {
  // The declared size is a 64-bit value while the fixture bytes stay small:
  // totalBytes describes the real package length, as the file inspector does.
  const largeSize = 5 * 0x100000000 + 11;
  const built = buildSyntheticAkpk({
    entrySize: 24,
    languages: [{ name: 'english(us)', id: 1 }, { name: 'sfx', id: 0 }],
    entries: [{ id: 7, size: largeSize, bytes: 4096, startBlock: 4, languageId: 1 }]
  });
  const inventory = audio.inspectPckPackage(built.buffer, { totalBytes: 6 * 0x100000000 });
  assert.strictEqual(inventory.valid, true);
  assert.strictEqual(inventory.languageCount, 2);
  assert.deepStrictEqual(inventory.languages.map((entry) => entry.name), ['english(us)', 'sfx']);
  assert.strictEqual(inventory.sounds.length, 1);
  assert.strictEqual(inventory.sounds[0].size, largeSize);
  assert.strictEqual(inventory.sounds[0].offset, 4 * 4096);
  assert.strictEqual(inventory.sounds[0].languageId, 1);
  assert.strictEqual(inventory.totals.payloadBytes, largeSize);
  assert.strictEqual(inventory.totals.entryCount, 1);
  // The legacy length-bound validator still applies to a whole in-memory package.
  assert.strictEqual(audio.validateAkpk(built.buffer), 'sound entry points outside package');
});

test('reports invalid packages instead of guessing', () => {
  const empty = audio.inspectPckPackage(Buffer.alloc(0));
  assert.strictEqual(empty.valid, false);
  assert.ok(empty.errors.includes('invalid AKPK package'));

  const notAkpk = audio.inspectPckPackage(Buffer.from('NOPE' + Buffer.alloc(40)));
  assert.strictEqual(notAkpk.valid, false);
  assert.ok(notAkpk.errors.includes('invalid AKPK package'));

  const built = buildSyntheticAkpk({ entries: [{ id: 9, size: 4096, startBlock: 99 }] });
  const truncated = Buffer.concat([built.buffer.subarray(0, built.headerLength), Buffer.alloc(16)]);
  const inventory = audio.inspectPckPackage(truncated);
  assert.strictEqual(inventory.valid, false);
  assert.ok(inventory.errors.some((error) => /points outside the package/.test(error)));

  const shortHeader = buildSyntheticAkpk({ entries: [] });
  shortHeader.buffer.writeUInt32LE(1, 12);
  const badHeader = audio.inspectPckPackage(shortHeader.buffer);
  assert.strictEqual(badHeader.valid, false);
  assert.ok(badHeader.errors.some((error) => /does not match the section sizes/.test(error)));
});
