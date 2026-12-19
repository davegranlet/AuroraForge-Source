'use strict';

// Offline tests for the required-files validator.
//   node --test addons/custom-music-and-ring-announcer-required-files-v2/tests/*.test.js
//
// No machine path is baked in. The real-file test is gated on
// AURORA_ADDONS_INPUT (add-on input root) and AURORA_2K26_GAME (installed game
// root); it is skipped when either is unset.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { buildMusicPck } = require('../../../animation/tools/build-music-pck.js');
const {
  analyzeXml,
  validatePack,
  validateGame,
  MUSIC_BANK_ID
} = require('../src/required-files-validator');

const TEST_CATEGORY = [{
  key: 'test',
  xml: 'custom_data_Test.xml',
  packages: ['Custom_Test.pck'],
  base: 1080000000,
  rows: 3,
  slotBase: 3000,
  label: 'testId'
}];

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'required-files-'));
}

function tinyWem() {
  // 44-byte RIFF/WAVE header with the Wwise Opus fmt tag (0x3041).
  const buffer = Buffer.alloc(44);
  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(0x3041, 20);
  buffer.writeUInt16LE(2, 22);
  buffer.writeUInt32LE(48000, 24);
  buffer.writeUInt32LE(192000, 28);
  buffer.writeUInt16LE(4, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(0, 40);
  return buffer;
}

function writePack(dir, ids, name) {
  const soundDir = path.join(dir, 'sound');
  fs.mkdirSync(soundDir, { recursive: true });
  const wem = path.join(dir, 'sample.wem');
  fs.writeFileSync(wem, tinyWem());
  const built = buildMusicPck({ entries: ids.map((id) => ({ id, path: wem })) });
  const target = path.join(soundDir, name);
  fs.writeFileSync(target, built.buffer);
  return target;
}

function writeXml(dir, ids, name) {
  const lines = ['<sounds>'];
  for (const id of ids) lines.push(`  <sound id="${id}" name="row ${id}" />`);
  lines.push('</sounds>');
  const target = path.join(dir, name);
  fs.writeFileSync(target, `${lines.join('\n')}\n`);
  return target;
}

function syntheticStockMusicPck(bankId) {
  const language = Buffer.from('010000000c000000000000007300660078000000', 'hex');
  const bankTable = Buffer.alloc(24);
  bankTable.writeUInt32LE(1, 0);
  bankTable.writeUInt32LE(bankId, 4);
  bankTable.writeUInt32LE(4096, 8);
  bankTable.writeUInt32LE(4096, 12);
  bankTable.writeUInt32LE(1, 16);
  bankTable.writeUInt32LE(0, 20);
  const soundTable = Buffer.alloc(4);
  const externalTable = Buffer.alloc(4);
  // The AKPK header_size convention excludes the external table (the loader and
  // the reference packages both use 24 + languages + banks + sounds).
  const headerSize = 24 + language.length + bankTable.length + soundTable.length;
  const header = Buffer.alloc(28);
  header.write('AKPK', 0, 'latin1');
  header.writeUInt32LE(headerSize, 4);
  header.writeUInt32LE(1, 8);
  header.writeUInt32LE(language.length, 12);
  header.writeUInt32LE(bankTable.length, 16);
  header.writeUInt32LE(soundTable.length, 20);
  header.writeUInt32LE(externalTable.length, 24);
  const prefixLength = 28 + language.length + bankTable.length + soundTable.length + externalTable.length;
  const padding = Buffer.alloc(4096 - prefixLength);
  return Buffer.concat([header, language, bankTable, soundTable, externalTable, padding, Buffer.alloc(4096)]);
}

function writeGame(dir, { bankId = MUSIC_BANK_ID, packageIds = [1080000000, 1080000001, 1080000002], packageName = 'Custom_Music.pck', packageOrder } = {}) {
  fs.mkdirSync(path.join(dir, 'mods'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'sound'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'sound', 'music.pck'), syntheticStockMusicPck(bankId));
  writePack(dir, packageIds, packageName);
  const order = packageOrder === undefined ? [packageName] : packageOrder;
  fs.writeFileSync(path.join(dir, 'mods', 'manifest.json'), JSON.stringify({ version: 1, cakOrder: [], packageOrder: order }, null, 2));
}

test('analyzeXml accepts a well-formed <sounds> list', () => {
  const report = analyzeXml('<sounds>\n  <sound id="1080000000" name="a" />\n  <sound id="1080000001" name="b" />\n</sounds>\n', 'x.xml');
  assert.equal(report.root, '<sounds>');
  assert.equal(report.count, 2);
  assert.equal(report.minId, 1080000000);
  assert.equal(report.maxId, 1080000001);
  assert.deepEqual(report.errors, []);
});

test('analyzeXml rejects a wrong root, duplicate ids and missing rows', () => {
  const wrongRoot = analyzeXml('<other />', 'x.xml');
  assert.ok(wrongRoot.errors.some((message) => message.includes('<sounds>')));

  const duplicates = analyzeXml('<sounds><sound id="1" name="a" /><sound id="1" name="b" /></sounds>', 'x.xml');
  assert.ok(duplicates.errors.some((message) => message.includes('duplicate')));

  const empty = analyzeXml('<sounds></sounds>', 'x.xml');
  assert.ok(empty.errors.some((message) => message.includes('no <sound> rows')));
});

test('validatePack accepts a matching XML/package pair', () => {
  const dir = tmp();
  try {
    const ids = [1080000000, 1080000001, 1080000002];
    writeXml(dir, ids, 'custom_data_Test.xml');
    writePack(dir, ids, 'Custom_Test.pck');
    const report = validatePack(dir, { categories: TEST_CATEGORY });
    assert.equal(report.valid, true, JSON.stringify(report.findings, null, 2));
    assert.equal(report.categories[0].packages[0].soundCount, 3);
    assert.equal(report.categories[0].packages[0].firstWem.magic, 'RIFF');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('validatePack rejects an XML/package id mismatch', () => {
  const dir = tmp();
  try {
    writeXml(dir, [1080000000, 1080000001, 1080000002], 'custom_data_Test.xml');
    writePack(dir, [1080000001, 1080000002, 1080000003], 'Custom_Test.pck');
    const report = validatePack(dir, { categories: TEST_CATEGORY });
    assert.equal(report.valid, false);
    assert.ok(report.findings.some((item) => item.code === 'xml-package-id-mismatch' || item.code === 'package-id-range'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('validatePack reports a missing package', () => {
  const dir = tmp();
  try {
    writeXml(dir, [1080000000, 1080000001, 1080000002], 'custom_data_Test.xml');
    const report = validatePack(dir, { categories: TEST_CATEGORY });
    assert.equal(report.valid, false);
    assert.ok(report.findings.some((item) => item.code === 'package-missing'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('validateGame accepts a stock bank id and a listed Custom package', () => {
  const dir = tmp();
  try {
    writeGame(dir);
    const report = validateGame(dir);
    assert.equal(report.valid, true, JSON.stringify(report.findings, null, 2));
    assert.equal(report.stockMusicPck.hasMusicBankId, true);
    assert.equal(report.musicCoverage.soundCount, 3);
    assert.equal(report.musicCoverage.minId, 1080000000);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('validateGame rejects a wrong stock bank id', () => {
  const dir = tmp();
  try {
    writeGame(dir, { bankId: 0x12345678 });
    const report = validateGame(dir);
    assert.equal(report.valid, false);
    assert.ok(report.findings.some((item) => item.code === 'stock-music-bank-id-missing'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('validateGame rejects a manifest entry that is not Custom*.pck', () => {
  const dir = tmp();
  try {
    writeGame(dir, { packageOrder: ['music.pck'] });
    const report = validateGame(dir);
    assert.equal(report.valid, false);
    assert.ok(report.findings.some((item) => item.code === 'manifest-entry-not-custom-pck'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('validateGame rejects a missing listed package', () => {
  const dir = tmp();
  try {
    writeGame(dir, { packageOrder: ['Custom_Absent.pck'] });
    const report = validateGame(dir);
    assert.equal(report.valid, false);
    assert.ok(report.findings.some((item) => item.code === 'manifest-package-missing'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const ADDONS = process.env.AURORA_ADDONS_INPUT;
const GAME = process.env.AURORA_2K26_GAME;
const PACK = ADDONS ? path.join(ADDONS, 'Custom Music And Ring Announcer - Required Files V2') : null;
const haveReal = Boolean(PACK && GAME && fs.existsSync(PACK) && fs.existsSync(GAME));

test('real required-files pack and installed game satisfy the contract', { skip: haveReal ? false : 'AURORA_ADDONS_INPUT / AURORA_2K26_GAME not set' }, () => {
  const pack = validatePack(PACK);
  assert.equal(pack.valid, true, JSON.stringify(pack.findings, null, 2));
  assert.equal(pack.categories.length, 7);
  assert.equal(pack.categories.reduce((sum, category) => sum + category.rows, 0), 46200);

  const game = validateGame(GAME);
  assert.equal(game.valid, true, JSON.stringify(game.findings, null, 2));
  assert.equal(game.stockMusicPck.hasMusicBankId, true);
});
