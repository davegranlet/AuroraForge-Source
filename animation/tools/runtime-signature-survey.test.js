'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { survey, loadManifest, verifyAnchor, sha256File, readSections, toFileOffset, SCHEMA, DEFAULT_MANIFEST } = require('./runtime-signature-survey');

let temp = '';

test.before(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-signatures-'));
});

test.after(() => {
  fs.rmSync(temp, { recursive: true, force: true });
});

// Minimal PE32+ image: MZ, PE header at 0x40, one section mapping RVA 0x1000
// onto file offset 0x200.
function buildImage() {
  const image = Buffer.alloc(0x400);
  image.write('MZ', 0, 'latin1');
  image.writeUInt32LE(0x40, 0x3c);
  image.write('PE\0\0', 0x40, 'latin1');
  image.writeUInt16LE(0x8664, 0x44);
  image.writeUInt16LE(1, 0x46);
  image.writeUInt16LE(0xf0, 0x54);
  image.writeUInt16LE(0x20b, 0x58);
  const sectionAt = 0x40 + 24 + 0xf0;
  image.write('.text', sectionAt, 'latin1');
  image.writeUInt32LE(0x200, sectionAt + 8);
  image.writeUInt32LE(0x1000, sectionAt + 12);
  image.writeUInt32LE(0x200, sectionAt + 16);
  image.writeUInt32LE(0x200, sectionAt + 20);
  image.write('ANCHOR-OK', 0x220, 'latin1');
  return image;
}

function fixture(name, image) {
  const file = path.join(temp, name);
  fs.writeFileSync(file, image);
  return file;
}

function writeManifest(name, manifest) {
  const file = path.join(temp, name);
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
  return file;
}

test('reads PE sections and maps RVAs to file offsets', () => {
  const image = buildImage();
  const file = fixture('sections.exe', image);
  const { sections, pe32Plus } = readSections(file);
  assert.strictEqual(pe32Plus, true);
  assert.deepStrictEqual(sections.map((section) => section.name), ['.text']);
  assert.strictEqual(toFileOffset(sections, 0x1000), 0x200);
  assert.strictEqual(toFileOffset(sections, 0x1020), 0x220);
  assert.strictEqual(toFileOffset(sections, 0x10), null);
  const notPe = fixture('not-pe.bin', Buffer.from('nope'));
  assert.throws(() => readSections(notPe), /missing MZ header/);
});

test('verifies rvaBytes and string anchors and reports exact failures', () => {
  const image = buildImage();
  const file = fixture('anchors.exe', image);
  const { sections } = readSections(file);
  const good = verifyAnchor(file, sections, image.length, { kind: 'rvaBytes', rva: '0x1020', hex: Buffer.from('ANCHOR-OK').toString('hex') });
  assert.strictEqual(good.ok, true);
  assert.strictEqual(good.rva, 0x1020);
  assert.strictEqual(good.offset, 0x220);
  const bad = verifyAnchor(file, sections, image.length, { kind: 'rvaBytes', rva: '0x1020', hex: '00' });
  assert.strictEqual(bad.ok, false);
  assert.match(bad.reason, /holds/);
  const outside = verifyAnchor(file, sections, image.length, { kind: 'rvaBytes', rva: '0x10', hex: '00' });
  assert.strictEqual(outside.ok, false);
  assert.match(outside.reason, /not inside any section/);
  const string = verifyAnchor(file, sections, image.length, { kind: 'string', value: 'ANCHOR-OK', expectOccurrences: 1 });
  assert.strictEqual(string.ok, true);
  assert.strictEqual(string.occurrences, 1);
  const missing = verifyAnchor(file, sections, image.length, { kind: 'string', value: 'NOT-THERE', expectOccurrences: 1 });
  assert.strictEqual(missing.ok, false);
  assert.match(missing.reason, /occurs 0 times/);
  assert.strictEqual(verifyAnchor(file, sections, image.length, { kind: 'nope' }).ok, false);
});

test('surveys capabilities as resolved, blocked, or unresolved', () => {
  const image = buildImage();
  const file = fixture('survey.exe', image);
  const manifest = {
    schema: SCHEMA,
    game: 'selftest',
    imageBase: '0x140000000',
    builds: [{ name: 'selftest', sha256: sha256File(file) }],
    capabilities: [
      { id: 'good', area: 'test', anchors: [{ kind: 'rvaBytes', rva: '0x1020', hex: Buffer.from('ANCHOR-OK').toString('hex') }] },
      { id: 'bad', area: 'test', anchors: [{ kind: 'rvaBytes', rva: '0x1020', hex: '00' }] },
      { id: 'empty', area: 'test', anchors: [] }
    ]
  };
  const report = survey(file, writeManifest('survey.json', manifest));
  assert.strictEqual(report.schema, 'aurora-forge/runtime-signature-survey/v1');
  assert.strictEqual(report.build.known, true);
  assert.strictEqual(report.build.name, 'selftest');
  assert.strictEqual(report.summary.resolved, 1);
  assert.strictEqual(report.summary.blocked, 1);
  assert.strictEqual(report.summary.unresolved, 1);
  assert.strictEqual(report.verdict, 'fail-closed');
  const bad = report.capabilities.find((entry) => entry.id === 'bad');
  assert.strictEqual(bad.failedAnchors.length, 1);
  assert.ok(report.notes.some((note) => /only means its anchors are present/.test(note)));
});

test('reports an unknown build and refuses a malformed manifest', () => {
  const image = buildImage();
  const file = fixture('unknown.exe', image);
  const manifest = {
    schema: SCHEMA,
    builds: [{ name: 'other', sha256: '00'.repeat(32) }],
    capabilities: [{ id: 'x', anchors: [] }]
  };
  const report = survey(file, writeManifest('unknown.json', manifest));
  assert.strictEqual(report.build.known, false);
  assert.strictEqual(report.verdict, 'unknown-build');

  const broken = { schema: 'wrong', builds: [], capabilities: [] };
  assert.throws(() => loadManifest(writeManifest('broken.json', broken)), /invalid signature manifest/);
  const duplicate = {
    schema: SCHEMA,
    builds: [{ name: 'a', sha256: 'x' }],
    capabilities: [{ id: 'same', anchors: [] }, { id: 'same', anchors: [] }]
  };
  assert.throws(() => loadManifest(writeManifest('duplicate.json', duplicate)), /duplicate capability id/);
});

test('the shipped manifest is valid and declares its capabilities', () => {
  assert.ok(fs.existsSync(DEFAULT_MANIFEST), 'default manifest is missing');
  const { manifest } = loadManifest(DEFAULT_MANIFEST);
  assert.strictEqual(manifest.game, 'WWE 2K26');
  assert.ok(manifest.builds.length >= 1);
  const ids = manifest.capabilities.map((capability) => capability.id);
  for (const expected of ['archive-mount', 'archive-signature', 'archive-phase', 'qol-skip-intro-load-function']) {
    assert.ok(ids.includes(expected), `missing capability ${expected}`);
  }
  // Every unresolved capability must record why, so the next person is not guessing.
  for (const capability of manifest.capabilities) {
    if (!capability.anchors.length) assert.ok(capability.evidence && capability.evidence.length > 20, `${capability.id} needs an evidence note`);
  }
});

test('surveys the installed build when it is present', () => {
  const exe = 'C:/SteamLibrary/steamapps/common/WWE 2K26/WWE2K26_x64.exe';
  if (!fs.existsSync(exe)) {
    console.log('installed game executable not present; skipping local evidence check');
    return;
  }
  const report = survey(exe, DEFAULT_MANIFEST);
  assert.strictEqual(report.build.known, true, `unrecognized build ${report.sha256}`);
  assert.strictEqual(report.summary.blocked, 0, `blocked: ${JSON.stringify(report.capabilities.filter((entry) => entry.status === 'blocked').map((entry) => [entry.id, entry.failedAnchors]))}`);
  assert.ok(report.summary.resolved >= 6);
  assert.strictEqual(report.verdict, 'ok');
});
