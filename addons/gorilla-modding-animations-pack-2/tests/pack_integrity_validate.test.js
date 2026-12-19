'use strict';
// Offline tests for the third-party animation pack integrity validator.
//   node --test addons/gorilla-modding-animations-pack-2/tests/*.test.js
// The real-pack test is gated on AURORA_ADDONS_INPUT, AURORA_2K26_EXTRACT
// (...\Root) and AURORA_OODLE_DLL. No machine path is baked into this file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const {
  findPackRoot, verifyManifest, comparePayloadCopies, groupVariants,
  propRecordIds, fnv1a64AsIs, extensionBreakdown, duplicateGroups,
} = require('../src/pack_integrity_validate');

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

// Minimal FlatBuffer-shaped prop_records container: root vector of rows whose
// field 0 is the prop id. Built here so the test needs no third-party fixture.
function buildPropRecordsJsfb(ids) {
  const size = 44 + ids.length * 8 + 8;
  const buffer = Buffer.alloc(size);
  buffer.writeUInt32LE(16, 0);            // root table offset
  buffer.write('Asse', 4, 'ascii');       // identifier
  buffer.writeUInt16LE(6, 8);             // root vtable size
  buffer.writeUInt16LE(8, 10);            // root object size
  buffer.writeUInt16LE(4, 12);            // root field 0 rel
  buffer.writeInt32LE(8, 16);             // root soff -> vtable 8
  buffer.writeUInt32LE(4, 20);            // root field 0 uoffset -> vector 24
  buffer.writeUInt32LE(ids.length, 24);   // vector count
  buffer.writeUInt16LE(6, 36);            // row vtable size
  buffer.writeUInt16LE(8, 38);            // row object size
  buffer.writeUInt16LE(4, 40);            // row field 0 rel
  ids.forEach((id, index) => {
    const slot = 28 + index * 4;
    const table = 44 + index * 8;
    buffer.writeUInt32LE(table - slot, slot);
    buffer.writeInt32LE(table - 36, table);
    buffer.writeUInt32LE(id, table + 4);
  });
  return buffer;
}

test('findPackRoot descends into the single nested pack folder', () => {
  const dir = tempDir('gorilla-root-');
  try {
    const inner = path.join(dir, 'outer', 'inner');
    fs.mkdirSync(path.join(inner, 'Data'), { recursive: true });
    fs.writeFileSync(path.join(inner, 'Data', 'payload_checks.json'), '[]');
    assert.equal(findPackRoot(path.join(dir, 'outer')), inner);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('verifyManifest accepts lower/upper-case hashes and detects tampering', () => {
  const dir = tempDir('gorilla-manifest-');
  try {
    const payload = path.join(dir, 'Payload');
    const file = path.join(payload, 'Animation', 'CaeAdvanced', '1000856.adefs');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'hello');
    const checks = path.join(dir, 'payload_checks.json');
    fs.writeFileSync(checks, JSON.stringify([{ path: 'Animation/CaeAdvanced/1000856.adefs', sha256: sha256('hello') }]));
    const ok = verifyManifest(payload, checks);
    assert.equal(ok.ok, true);
    assert.equal(ok.present, 1);
    assert.equal(ok.hashMismatch.length, 0);

    fs.writeFileSync(file, 'changed');
    const bad = verifyManifest(payload, checks);
    assert.equal(bad.ok, false);
    assert.equal(bad.hashMismatch.length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('comparePayloadCopies detects identical and differing trees', () => {
  const dir = tempDir('gorilla-copies-');
  try {
    const a = path.join(dir, 'a');
    const b = path.join(dir, 'b');
    fs.mkdirSync(a, { recursive: true });
    fs.mkdirSync(b, { recursive: true });
    fs.writeFileSync(path.join(a, 'x.bin'), 'same');
    fs.writeFileSync(path.join(b, 'x.bin'), 'same');
    const ok = comparePayloadCopies(a, b);
    assert.equal(ok.ok, true);
    assert.equal(ok.identical, 1);

    fs.writeFileSync(path.join(b, 'x.bin'), 'diff');
    const bad = comparePayloadCopies(a, b);
    assert.equal(bad.ok, false);
    assert.equal(bad.differing.length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('groupVariants groups 7-digit motion ids by entrance id', () => {
  const groups = groupVariants(['1000856', '1100856', '1200856', '1300856', '1400856', '1000864']);
  assert.deepEqual(groups.get('856'), ['1000856', '1100856', '1200856', '1300856', '1400856']);
  assert.deepEqual(groups.get('864'), ['1000864']);
});

test('propRecordIds reads field 0 from a synthetic prop_records jsfb', () => {
  const dir = tempDir('gorilla-props-');
  try {
    const file = path.join(dir, 'prop_records.jsfb');
    fs.writeFileSync(file, buildPropRecordsJsfb([9475, 9496]));
    assert.deepEqual(propRecordIds(file), [9475, 9496]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('fnv1a64AsIs matches the measured track-identifier hash', () => {
  assert.equal(fnv1a64AsIs('J_Clavicle_L'), '0x9F54B8D9D4C46FBA');
});

test('extensionBreakdown and duplicateGroups summarize a synthetic inventory', () => {
  const files = [
    { rel: 'a.adefs', size: 10, sha256: 'AA' },
    { rel: 'b.clips', size: 20, sha256: 'BB' },
    { rel: 'c.clips', size: 20, sha256: 'BB' },
  ];
  const breakdown = extensionBreakdown(files);
  assert.equal(breakdown.find((row) => row.extension === '.clips').files, 2);
  const duplicates = duplicateGroups(files);
  assert.equal(duplicates.length, 1);
  assert.equal(duplicates[0].count, 2);
});

const ADDONS = process.env.AURORA_ADDONS_INPUT;
const EXTRACT = process.env.AURORA_2K26_EXTRACT;
const OODLE = process.env.AURORA_OODLE_DLL;
const PACK = ADDONS ? path.join(ADDONS, 'Gorilla Modding - Animations Pack 2') : null;
const packRoot = PACK ? findPackRoot(PACK) : null;
const haveReal = Boolean(packRoot && EXTRACT && OODLE && fs.existsSync(EXTRACT) && fs.existsSync(OODLE));

test('real pack: integrity, append-only ids, variants and anomalies', { skip: !haveReal }, () => {
  const result = require('../src/pack_integrity_validate').validatePack(packRoot, { reference: EXTRACT, oodle: OODLE });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.inventory.files, 349);
  assert.equal(result.manifest.ok, true);
  assert.equal(result.manifest.declared, 168);
  assert.equal(result.copies.ok, true);
  assert.equal(result.copies.identical, 168);
  assert.equal(result.entrances.declared, 5);
  assert.equal(result.entrances.motionBases, 25);
  assert.equal(result.entrances.missingMotionBases.length, 0);
  assert.equal(result.props.declared.length, 8);
  assert.equal(result.props.missingDirectories.length, 0);
  assert.equal(result.props.missingPropRecords.length, 0);
  assert.equal(result.cutscene.files, 25);
  assert.equal(result.cutscene.report.length, 25);
  assert.ok(result.cutscene.report.every((row) => row.motionId === Number(row.base)));
  assert.ok(result.cutscene.report.every((row) => row.unknownProps.length === 0));
  assert.equal(result.variants.length, 5);
  assert.ok(result.variants.every((row) => row.complete));
  assert.deepEqual(result.collisions.motionCollisions, []);
  assert.deepEqual(result.collisions.propDirCollisions, []);
  assert.deepEqual(result.collisions.propAssetMapCollisions, []);
  assert.deepEqual(result.collisions.particleCollisions, []);
  assert.deepEqual(result.collisions.entranceRegistryCollisions, []);
  assert.equal(result.collisions.entranceSlotCollisions.length, 5);
  assert.equal(result.baseline.ok, true);
  // Every body clip agrees with its state end frame + 1.
  assert.ok(result.motions.every((row) => row.bodyClipMismatch.length === 0));
  // The pack's observed anomalies are reported, not hidden.
  assert.ok(result.motions.some((row) => row.duplicateClipRefs.length > 0));
  assert.ok(result.motions.some((row) => row.unreferencedRecords.length > 0));
  assert.ok(result.motions.some((row) => row.durationOverflow.length > 0));
  assert.ok(result.warnings.some((row) => row.code === 'W011'));
});
