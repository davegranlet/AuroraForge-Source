'use strict';
// Offline tests for the render preview validator.
//   node --test addons/render-previews/tests/*.test.js
//
// Synthetic DDS files are built here; no image from the add-on set is copied.
// Real-file checks are gated on AURORA_ADDONS_INPUT / AURORA_2K26_EXTRACT.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  inspectPreviewFolder, inspectDds, typeAHash, refereeHash,
  typeAStemKind, refereeKind, readProfileRenderHashes, readRefereeHashes,
} = require('../src/render-preview-check');

const ADDONS = process.env.AURORA_ADDONS_INPUT;
const EXTRACT = process.env.AURORA_2K26_EXTRACT;
const REAL_INPUT = ADDONS ? path.join(ADDONS, 'Render Previews', 'Render Previews') : null;
const REAL_PROFILES = EXTRACT ? path.join(EXTRACT, 'Roster', 'CharProfileTable.jsfb') : null;
const REAL_REFEREES = EXTRACT ? path.join(EXTRACT, 'Roster', 'RefereeSelect.jsfb') : null;
const haveReal = Boolean(REAL_INPUT && REAL_PROFILES && REAL_REFEREES
  && fs.existsSync(REAL_INPUT) && fs.existsSync(REAL_PROFILES) && fs.existsSync(REAL_REFEREES));

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'renderpreview-')); }
function write(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
}

// Minimal legacy-FourCC DDS with an exact block payload.
function fakeDds({ width = 64, height = 64, fourCC = 'DXT5', mips = 1, block = 16, flags = 0xa1007 } = {}) {
  let payload = 0;
  let w = width;
  let h = height;
  for (let i = 0; i < mips; i += 1) {
    payload += Math.ceil(w / 4) * Math.ceil(h / 4) * block;
    w = Math.max(1, Math.floor(w / 2));
    h = Math.max(1, Math.floor(h / 2));
  }
  const buf = Buffer.alloc(128 + payload);
  buf.write('DDS ', 0, 'ascii');
  buf.writeUInt32LE(124, 4);
  buf.writeUInt32LE(flags, 8);
  buf.writeUInt32LE(height, 12);
  buf.writeUInt32LE(width, 16);
  buf.writeUInt32LE(payload, 20);
  buf.writeUInt32LE(1, 24);
  buf.writeUInt32LE(mips, 28);
  buf.writeUInt32LE(32, 76);
  buf.writeUInt32LE(0x4, 80);
  buf.write(fourCC, 84, 'ascii');
  buf.writeUInt32LE(0x1000, 104);
  return buf;
}

// Minimal DX10-header DDS (148-byte header) with an exact block payload.
function fakeDx10Dds({ width = 64, height = 64, dxgiFormat = 98, mips = 1, block = 16 } = {}) {
  let payload = 0;
  let w = width;
  let h = height;
  for (let i = 0; i < mips; i += 1) {
    payload += Math.ceil(w / 4) * Math.ceil(h / 4) * block;
    w = Math.max(1, Math.floor(w / 2));
    h = Math.max(1, Math.floor(h / 2));
  }
  const buf = Buffer.alloc(148 + payload);
  buf.write('DDS ', 0, 'ascii');
  buf.writeUInt32LE(124, 4);
  buf.writeUInt32LE(0xa1007, 8);
  buf.writeUInt32LE(height, 12);
  buf.writeUInt32LE(width, 16);
  buf.writeUInt32LE(payload, 20);
  buf.writeUInt32LE(1, 24);
  buf.writeUInt32LE(mips, 28);
  buf.writeUInt32LE(32, 76);
  buf.writeUInt32LE(0x4, 80);
  buf.write('DX10', 84, 'ascii');
  buf.writeUInt32LE(0x1000, 104);
  buf.writeUInt32LE(dxgiFormat, 128);
  buf.writeUInt32LE(3, 132);   // DDS_DIMENSION_TEXTURE2D
  buf.writeUInt32LE(0, 136);    // miscFlag
  buf.writeUInt32LE(1, 140);    // arraySize
  buf.writeUInt32LE(0, 144);    // miscFlags2
  return buf;
}

function validFolder() {
  const dir = tmp();
  write(path.join(dir, 'UI', 'Assets', 'Roster', 'TypeA', '10000_THE_ROCK.dds'), fakeDds());
  write(path.join(dir, 'UI', 'Assets', 'Textures', 'referee_select', 'male', 'referee_671_010.dds'), fakeDds());
  write(path.join(dir, 'UI', 'Assets', 'Textures', 'referee_select', 'female', 'referee_649_000.dds'), fakeDds());
  return dir;
}

test('hash known answers measured from stock binding tables', () => {
  assert.equal(typeAHash('10000_THE_ROCK'), '6806056707654369604');
  assert.equal(refereeHash('male', 671, '010'), '14932578266571733837');
  assert.equal(refereeHash('female', 649, '000'), '17133896722640991978');
});

test('stem grammars accept the observed shapes', () => {
  assert.equal(typeAStemKind('10000_THE_ROCK').kind, 'standard');
  assert.equal(typeAStemKind('105800-LILLY').kind, 'standard');
  assert.equal(typeAStemKind('PLACEHOLDER').kind, 'special');
  assert.equal(typeAStemKind('broken_dummy_a_man').kind, 'special');
  assert.equal(typeAStemKind('not_a_preview').kind, 'invalid');
  assert.deepEqual(refereeKind('referee_671_010'), { id: 671, kit: '010' });
  assert.equal(refereeKind('referee_671_1'), null);
});

test('accepts a valid preview folder', () => {
  const dir = validFolder();
  const result = inspectPreviewFolder(dir);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.errors.length, 0);
  assert.equal(result.files.typeA.length, 1);
  assert.equal(result.files.referee.length, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rejects a DDS with a bad magic', () => {
  const dir = tmp();
  const file = path.join(dir, 'UI', 'Assets', 'Roster', 'TypeA', '10000_THE_ROCK.dds');
  const buf = fakeDds();
  buf.write('NOPE', 0, 'ascii');
  write(file, buf);
  const result = inspectPreviewFolder(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.code === 'E004'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rejects a DDS whose payload does not match the header', () => {
  const dir = tmp();
  const file = path.join(dir, 'UI', 'Assets', 'Roster', 'TypeA', '10000_THE_ROCK.dds');
  const buf = fakeDds();
  write(file, buf.subarray(0, buf.length - 1));
  const result = inspectPreviewFolder(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.code === 'E004'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rejects a DDS outside the two preview roots', () => {
  const dir = tmp();
  write(path.join(dir, 'UI', 'Assets', 'Other', 'x.dds'), fakeDds());
  const result = inspectPreviewFolder(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.code === 'E001'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rejects an invalid TypeA stem and an invalid referee stem', () => {
  const dir = tmp();
  write(path.join(dir, 'UI', 'Assets', 'Roster', 'TypeA', 'not_a_preview.dds'), fakeDds());
  write(path.join(dir, 'UI', 'Assets', 'Textures', 'referee_select', 'male', 'referee_671_1.dds'), fakeDds());
  const result = inspectPreviewFolder(dir);
  assert.ok(result.errors.some((error) => error.code === 'E002'));
  assert.ok(result.errors.some((error) => error.code === 'E003'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rejects a referee preview outside male/ or female/', () => {
  const dir = tmp();
  write(path.join(dir, 'UI', 'Assets', 'Textures', 'referee_select', 'other', 'referee_671_010.dds'), fakeDds());
  const result = inspectPreviewFolder(dir);
  assert.ok(result.errors.some((error) => error.code === 'E003'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('warns (does not fail) on a DX10 header', () => {
  const dir = tmp();
  write(path.join(dir, 'UI', 'Assets', 'Roster', 'TypeA', '10000_THE_ROCK.dds'), fakeDx10Dds());
  const result = inspectPreviewFolder(dir);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.ok(result.warnings.some((warning) => warning.code === 'W003'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('warns (does not fail) on dimensions that are not a multiple of four', () => {
  const dir = tmp();
  write(path.join(dir, 'UI', 'Assets', 'Roster', 'TypeA', '10000_THE_ROCK.dds'), fakeDds({ width: 46, height: 64 }));
  const result = inspectPreviewFolder(dir);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.ok(result.warnings.some((warning) => warning.code === 'W002'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('inspectDds reports a payload mismatch without throwing', () => {
  const dir = tmp();
  const file = path.join(dir, 'x.dds');
  const buf = fakeDds({ width: 64, height: 64, mips: 2 });
  write(file, buf.subarray(0, 128 + 16)); // header claims 2 mips, payload is one
  const result = inspectDds(file);
  assert.equal(result.ok, false);
  assert.match(result.problem, /payload/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('real input folder passes and binds the measured previews', { skip: !haveReal }, () => {
  const result = inspectPreviewFolder(REAL_INPUT, { profiles: REAL_PROFILES, referees: REAL_REFEREES });
  assert.equal(result.ok, true, JSON.stringify(result.errors.slice(0, 5)));
  assert.equal(result.files.typeA.length + result.files.referee.length, 713);
  assert.equal(result.errors.length, 0);
  // Measured: 746 attire rows resolve to 641 TypeA stems; 37 referee rows
  // carry a preview hash and all 48 referee files are referenced.
  assert.equal(result.binding.typeA.boundFiles, 641);
  assert.equal(result.binding.referee.boundFiles, 48);
  assert.equal(result.binding.referee.unboundFiles, 0);
});

test('real binding tables expose the measured hash sets', { skip: !haveReal }, () => {
  const profileHashes = readProfileRenderHashes(REAL_PROFILES).map((row) => row.renderHash);
  assert.ok(profileHashes.includes('6806056707654369604'));
  const refereeHashes = readRefereeHashes(REAL_REFEREES).map((entry) => entry.hash);
  assert.ok(refereeHashes.includes('14932578266571733837'));
  assert.ok(refereeHashes.includes('17133896722640991978'));
});
