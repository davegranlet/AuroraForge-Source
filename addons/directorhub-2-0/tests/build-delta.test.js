'use strict';
// Offline tests. The synthetic PE is built here; real-file checks use
// AURORA_ADDONS_INPUT and skip cleanly when it is unset.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { readPeFacts, stringSet, proseStrings, setDelta, deltaFor } = require('../src/build-delta');

// Minimal PE32+ image: one .text section, no imports, no exports.
function syntheticPe() {
  const buf = Buffer.alloc(0x400);
  buf[0] = 0x4d; buf[1] = 0x5a;
  buf.writeUInt32LE(0x80, 0x3c);
  buf.writeUInt32LE(0x00004550, 0x80);
  const coff = 0x84;
  buf.writeUInt16LE(0x8664, coff); // machine x64
  buf.writeUInt16LE(1, coff + 2); // one section
  buf.writeUInt32LE(0x6a000000, coff + 4);
  buf.writeUInt16LE(0xf0, coff + 16); // size of optional header
  buf.writeUInt16LE(0x2022, coff + 18);
  const opt = coff + 20;
  buf.writeUInt16LE(0x20b, opt);
  buf.writeUInt32LE(0x1000, opt + 16); // entry RVA
  buf.writeBigUInt64LE(0x180000000n, opt + 24);
  buf.writeUInt16LE(2, opt + 68); // subsystem windows gui
  buf.writeUInt32LE(16, opt + 108); // number of directories
  const sec = opt + 0xf0;
  buf.write('.text\0\0\0', sec, 'latin1');
  buf.writeUInt32LE(0x200, sec + 8); // vsize
  buf.writeUInt32LE(0x1000, sec + 12); // va
  buf.writeUInt32LE(0x200, sec + 16); // raw size
  buf.writeUInt32LE(0x200, sec + 20); // raw ptr
  buf.writeUInt32LE(0x60000020, sec + 36);
  buf.write('hello world from a test image', 0x200, 'latin1');
  return buf;
}

test('readPeFacts reads machine, entry point and section table', () => {
  const f = readPeFacts(syntheticPe());
  assert.equal(f.machine, 0x8664);
  assert.equal(f.pe32plus, true);
  assert.equal(f.entryRva, 0x1000);
  assert.equal(f.entrySection, '.text');
  assert.equal(f.sections.length, 1);
  assert.equal(f.exports.count, 0);
  assert.deepEqual(f.imports, {});
});

test('readPeFacts refuses a non-PE buffer', () => {
  assert.throws(() => readPeFacts(Buffer.from('not a pe at all')), /not a PE/);
});

test('stringSet finds printable runs at or above the minimum length', () => {
  const set = stringSet(syntheticPe(), 8);
  assert.ok(set.has('hello world from a test image'));
  assert.ok(!set.has('hello'));
});

test('proseStrings keeps sentences and drops machine noise', () => {
  const buf = Buffer.concat([Buffer.from('mode=0x1 u f'), Buffer.from([0]), Buffer.from('the scene could not be ended'), Buffer.from([0]), Buffer.from('ABCDEFGHIJKLMNOP')]);
  const prose = proseStrings(buf, 8);
  assert.ok(prose.includes('the scene could not be ended'));
  assert.ok(!prose.includes('ABCDEFGHIJKLMNOP'));
});

test('setDelta reports uniqueness, overlap and jaccard', () => {
  const d = setDelta(new Set(['a', 'b', 'c']), new Set(['b', 'c', 'd', 'e']));
  assert.deepEqual(d.onlyA, ['a']);
  assert.deepEqual(d.onlyB, ['d', 'e']);
  assert.equal(d.common, 2);
  assert.equal(d.union, 5);
  assert.ok(Math.abs(d.jaccard - 0.4) < 1e-9);
});

test('deltaFor compares two synthetic images without inventing differences', () => {
  const out = deltaFor(syntheticPe(), syntheticPe());
  assert.equal(out.verdict.sameSectionLayout, true);
  assert.equal(out.verdict.sameImportDlls, true);
  assert.equal(out.verdict.stringJaccard, 1);
  assert.equal(out.verdict.sameProgramDifferentBuild, true);
  assert.equal(out.sections[0].delta, 0);
  assert.equal(out.sections[0].identicalBytes, true);
});

const root = process.env.AURORA_ADDONS_INPUT;
const dlp = root && path.join(root, 'DirectorHub-2.0', 'Cakehook Users', 'Plugins', 'DirectorHub.dlp');
const asi = root && path.join(root, 'DirectorHub-2.0', 'Simple Cakehook Users', 'scripts', 'DirectorHub.asi');
const has = root && fs.existsSync(dlp) && fs.existsSync(asi);

test('real pair: the .dlp and .asi are one program with a small build delta', { skip: has ? false : 'AURORA_ADDONS_INPUT not set or inputs absent' }, () => {
  const out = deltaFor(fs.readFileSync(dlp), fs.readFileSync(asi));
  assert.equal(out.verdict.sameSectionLayout, true);
  assert.equal(out.verdict.sameImportDlls, true, 'both link the same DLL set');
  assert.ok(out.verdict.stringJaccard > 0.95, `jaccard ${out.verdict.stringJaccard}`);
  assert.ok(out.b.bytes > out.a.bytes, '.asi is the larger build');
  assert.equal(out.a.hasFptable, true);
  assert.equal(out.b.hasFptable, true);
});

test('real input: the bundled proxy exports the ASI-loader marker', { skip: has ? false : 'AURORA_ADDONS_INPUT not set or inputs absent' }, () => {
  const proxyPath = path.join(root, 'DirectorHub-2.0', 'Simple Cakehook Users', 'dinput8.dll');
  const facts = readPeFacts(fs.readFileSync(proxyPath));
  assert.ok(facts.exports.names.length > 500, `exports ${facts.exports.names.length}`);
  assert.ok(facts.exports.names.includes('IsUltimateASILoader'));
  assert.ok(!facts.exports.names.some((n) => /CKGuiLink|ModMenuApi/i.test(n)), 'not the CakeHook rendezvous host');
  assert.ok(facts.imports['KERNEL32.DLL'] && facts.imports['KERNEL32.DLL'].includes('LoadLibraryW'));
});
