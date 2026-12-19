'use strict';
// Offline tests for the ADefs variant report.
//   node --test addons/unique-anim-manager-required-file/tests/*.test.js
// The real-file test is gated on AURORA_ADDONS_INPUT, AURORA_2K26_EXTRACT and
// AURORA_OODLE_DLL; no machine path is baked in.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const { analyze, decodeEnvelope, nameStrings } = require('../src/adefs_variant_report');

const ADDONS = process.env.AURORA_ADDONS_INPUT;
const EXTRACT = process.env.AURORA_2K26_EXTRACT;
const OODLE = process.env.AURORA_OODLE_DLL;
const REAL = ADDONS ? path.join(ADDONS, 'Unique Anim Manager Required file', 'AnimSystem', 'wwe', 'wwe.adefs') : null;
const STOCK = EXTRACT ? path.join(EXTRACT, 'AnimSystem', 'wwe', 'wwe.adefs') : null;
const haveReal = Boolean(REAL && STOCK && OODLE && fs.existsSync(REAL) && fs.existsSync(STOCK) && fs.existsSync(OODLE));

function wrapper(payload) {
  const compressed = zlib.deflateSync(payload);
  const out = Buffer.alloc(24 + compressed.length);
  out.write('_rev', 0, 'ascii'); out.writeUInt32LE(6, 4);
  out.write('czis', 8, 'ascii'); out.writeUInt32LE(compressed.length, 12);
  out.write('uzis', 16, 'ascii'); out.writeUInt32LE(payload.length, 20);
  compressed.copy(out, 24);
  return out;
}

function projectPayload(extra) {
  return Buffer.concat([
    Buffer.from('epyt', 'latin1'), Buffer.from([0, 0, 0, 0]),
    Buffer.from('jorp', 'latin1'), Buffer.from([1, 0, 0, 0]),
    Buffer.from('Project\0Names\0Play_sfx_OLD\0', 'latin1'),
    extra || Buffer.alloc(0),
    Buffer.from('12000000', 'latin1'),
  ]);
}

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'adefs-variant-')); }

test('decodes a zlib ADefs wrapper and identifies the project variant', () => {
  const dir = tmp();
  const file = path.join(dir, 'wwe.adefs');
  fs.writeFileSync(file, wrapper(projectPayload()));
  const report = analyze(file);
  assert.equal(report.wrapper.codec, 'zlib');
  assert.equal(report.payload.hasProjectTag, true);
  assert.equal(report.payload.hasSequentialTags, false);
  assert.ok(report.payload.tagCensus.jorp >= 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('reports new name strings and inserted bytes against a reference', () => {
  const dir = tmp();
  const a = path.join(dir, 'a.adefs');
  const b = path.join(dir, 'b.adefs');
  fs.writeFileSync(a, wrapper(projectPayload()));
  fs.writeFileSync(b, wrapper(projectPayload(Buffer.from('X'.repeat(24) + '\0Play_sfx_NEW\0', 'latin1'))));
  const report = analyze(b, { reference: a });
  assert.equal(report.diff.payloadBytesDelta, Buffer.from('X'.repeat(24) + '\0Play_sfx_NEW\0', 'latin1').length);
  assert.ok(report.diff.newNameStrings.includes('Play_sfx_NEW'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('refuses a file that is not an ADefs wrapper', () => {
  const dir = tmp();
  const file = path.join(dir, 'not.adefs');
  fs.writeFileSync(file, 'NOPE');
  assert.throws(() => decodeEnvelope(fs.readFileSync(file)), /not an ADefs/);
  fs.rmSync(dir, { recursive: true, force: true });
});


test('nameStrings ignores binary runs', () => {
  const names = nameStrings(Buffer.from('\x00Play_sfx_test\x00\xff\xfeaaaaaaaaaaaaaaaaaaaa', 'latin1'));
  assert.ok(names.has('Play_sfx_test'));
});

test('the real file is a modified project-variant ADefs', { skip: !haveReal }, () => {
  const report = analyze(REAL, { reference: STOCK, oodle: OODLE });
  assert.equal(report.wrapper.codec, 'oodle');
  assert.equal(report.wrapper.expandedBytes, 131500331);
  assert.equal(report.reference.payloadBytes, 131497953);
  assert.equal(report.diff.payloadBytesDelta, 2378);
  for (const name of ['Play_sfx_SF6_shoryuken', 'Play_sfx_SF6_parry',
    'Play_sfx_SF6_spiral_arrow', 'Play_sfx_SF6_psycho_crusher',
    'Play_sfx_SF6_electric_thunder']) {
    assert.ok(report.diff.newNameStrings.includes(name), name);
  }
});
