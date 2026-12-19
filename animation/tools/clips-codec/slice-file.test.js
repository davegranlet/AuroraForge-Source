'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { build, parse } = require('../clips-layout');
const { encodeDenseGroup } = require('./encode-dense-group');
const { concatWriters } = require('./concat-writers');
const { BitWriter } = require('./bit-writer');
const { retimeClips } = require('./retime-clips-records');
const {
  alignRootSplice,
  crossfadeSplice,
  packSlice,
  parseSlice,
  rotationVectorToQuaternion,
  sliceRecord,
} = require('./slice-file');

const ADDONS_INPUT = process.env.AURORA_ADDONS_INPUT;
const REAL_FIXTURE = ADDONS_INPUT
  ? path.join(ADDONS_INPUT, 'TRIBUTE New Motions Mod 2K26 v1.2', 'TRIBUTE New Motions Mod 2K26 v1.2', 'BakeMe', 'Animation', 'CaeAdvanced', '1001472.clips')
  : null;

function sampleSlice() {
  return {
    trackIds: [0x1f4da262fc146772n, 0x11558a1746547ca2n],
    group38: [0x12345678, 0x9abcdef0],
    frames: [
      { bones: [[1, 2, 3, 0, 0, 0, 1], [4, 5, 6, 0, 0, 0, 1]], extras: [0.5, 0.25] },
      { bones: [[1.5, 2.5, 3.5, 0, 0, 0, 1], [4.5, 5.5, 6.5, 0, 0, 0, 1]], extras: [0.75, 0.125] },
      { bones: [[2, 3, 4, 0, 0, 0, 1], [5, 6, 7, 0, 0, 0, 1]], extras: [1, 0.5] },
    ],
  };
}

test('packSlice/parseSlice round-trips a synthetic slice', () => {
  const slice = sampleSlice();
  const parsed = parseSlice(packSlice(slice));
  assert.deepStrictEqual(parsed.trackIds, slice.trackIds);
  assert.deepStrictEqual(parsed.group38, slice.group38);
  assert.deepStrictEqual(parsed.frames, slice.frames);
  assert.equal(parsed.trailing.length, 0);
});

test('packSlice aligns the bone-frame block to 16 bytes and parseSlice validates it', () => {
  // 0x10 + 1*8 + 1*4 = 0x1C, so four padding bytes are required.
  const packed = packSlice({
    trackIds: [0x101n],
    group38: [0x202],
    frames: [{ bones: [[1, 2, 3, 0, 0, 0, 1]], extras: [0.5] }],
  });
  assert.equal(packed.readUInt32LE(0x1C), 0);
  assert.equal(packed.readUInt32LE(0x10 + 8 + 4), 0);
  const parsed = parseSlice(packed);
  assert.deepStrictEqual(parsed.frames, [{ bones: [[1, 2, 3, 0, 0, 0, 1]], extras: [0.5] }]);

  const corrupted = Buffer.from(packed);
  corrupted.writeUInt8(1, 0x1C);
  assert.throws(() => parseSlice(corrupted), /padding/i);
});

test('parseSlice rejects a bad magic and a truncated body', () => {
  const packed = packSlice(sampleSlice());
  const badMagic = Buffer.from(packed);
  badMagic.writeUInt32LE(0x12345678, 0);
  assert.throws(() => parseSlice(badMagic), /magic/i);
  assert.throws(() => parseSlice(packed.subarray(0, packed.length - 1)), /truncated/i);
  assert.throws(() => parseSlice(Buffer.alloc(0x10)), /truncated|magic/i);
});

test('parseSlice ignores the application trailing block', () => {
  const packed = packSlice(sampleSlice());
  const withTrailing = Buffer.concat([packed, Buffer.from([0, 0, 0, 0, 3, 0, 0, 0, 0x36, 0x30, 0x30])]);
  const parsed = parseSlice(withTrailing);
  assert.deepStrictEqual(parsed.frames, sampleSlice().frames);
  assert.equal(parsed.trailing.length, 11);

  const written = packSlice({ ...sampleSlice(), trailingBlock: true });
  assert.deepEqual(parseSlice(written).frames, sampleSlice().frames);
  assert.ok(written.length > packed.length);
  // The application pads to 16 bytes before the trailing block, which ends with
  // the ASCII decimal frameCount*trackCount.
  assert.equal(written.subarray(written.length - 1).toString('ascii'), '6');
});

test('rotationVectorToQuaternion matches the measured axis-angle conversion', () => {
  assert.deepStrictEqual(rotationVectorToQuaternion(0, 0, 0), { qx: 0, qy: 0, qz: 0, qw: 1 });
  const quarter = rotationVectorToQuaternion(1, 0, 0);
  assert.ok(Math.abs(quarter.qx - Math.sin(1)) < 1e-12);
  assert.ok(Math.abs(quarter.qw - Math.cos(1)) < 1e-12);
  const small = rotationVectorToQuaternion(0.003, 0, 0);
  assert.ok(Math.abs(small.qx - 0.003 * (1 - (0.003 * 0.003) / 6)) < 1e-12);
  assert.ok(Math.abs(small.qw - Math.cos(0.003)) < 1e-12);
});

function makeDenseRecord({ id, trackIds, frameCount, positions, rotations, group38 = [], extraChannels = [] }) {
  if (group38.length !== extraChannels.length) throw new Error('group38 and extraChannels must have the same length');
  const extraCount = group38.length;
  const descriptorCount = trackIds.length * 6 + extraCount;
  const header = Buffer.alloc(0xA0);
  header.writeBigUInt64LE(BigInt(id), 0);
  header.writeFloatLE(60, 0x0C);
  header.writeUInt32LE(trackIds.length, 0x20);
  header.writeUInt32LE(trackIds.length, 0x24);
  header.writeUInt32LE(group38.length, 0x38);
  header.writeUInt32LE(group38.length, 0x3C);
  header.writeUInt32LE(0, 0x60);
  header.writeUInt32LE(0, 0x64);
  header.writeUInt32LE(descriptorCount, 0x78);
  header.writeUInt32LE(descriptorCount, 0x7C);
  header.writeUInt32LE(frameCount, 0x44);
  const ids = Buffer.alloc(trackIds.length * 8);
  trackIds.forEach((trackId, index) => ids.writeBigUInt64LE(BigInt(trackId), index * 8));
  const group38Bytes = Buffer.alloc(group38.length * 4);
  group38.forEach((value, index) => group38Bytes.writeUInt32LE(value, index * 4));
  const descriptors = Buffer.alloc(descriptorCount * 8);
  for (let index = 0; index < descriptorCount; index += 1) {
    descriptors.writeInt8(0, index * 8);
    descriptors.writeUInt8(8, index * 8 + 1);
    descriptors.writeFloatLE(0, index * 8 + 4);
  }
  const descriptor = [{ scale: 0, width: 8, rest: 0 }, { scale: 0, width: 8, rest: 0 }, { scale: 0, width: 8, rest: 0 }];
  const writers = [];
  for (let track = 0; track < trackIds.length; track += 1) {
    writers.push(encodeDenseGroup(positions.map(row => row[track]), descriptor));
    writers.push(encodeDenseGroup(rotations.map(row => row[track]), descriptor));
  }
  const boneWriter = concatWriters(writers);
  const boneBits = boneWriter.bitLength();
  const extraWriters = extraChannels.map(channel => {
    const writer = new BitWriter();
    for (let frame = 0; frame < frameCount; frame += 1) writer.write(Math.round(channel[frame]), 8);
    return writer;
  });
  const combined = concatWriters([boneWriter, ...extraWriters]);
  const packed = combined.flush();
  const group90 = Buffer.concat([packed, Buffer.alloc((8 - (packed.length % 8)) % 8)]);
  header.writeUInt32LE(group90.length / 8, 0x90);
  header.writeUInt32LE(Math.ceil(combined.bitLength() / 64), 0x94);
  header.writeUInt32LE(boneBits, 0x9C);
  return Buffer.concat([header, ids, group38Bytes, descriptors, group90]);
}

function syntheticContainer() {
  const trackIds = [0x101n, 0x202n];
  const frameCount = 4;
  const positions = Array.from({ length: frameCount }, (_, frame) => trackIds.map((_, track) => [
    frame * 10 + track + 1,
    frame * 10 + track + 2,
    frame * 10 + track + 3,
  ]));
  const rotations = Array.from({ length: frameCount }, () => [
    [1, 2, 3],
    [0, 0, 0],
  ]);
  const group38 = [0x12345678, 0x9abcdef0];
  const extraChannels = [
    [10, 11, 12, 13],
    [20, 21, 22, 23],
  ];
  const recordA = makeDenseRecord({ id: 0xaaa, trackIds, frameCount, positions, rotations, group38, extraChannels });
  const recordB = makeDenseRecord({ id: 0xbbb, trackIds, frameCount, positions, rotations, group38: [], extraChannels: [] });
  return { container: build([recordA, recordB]), recordA, recordB, trackIds, positions, rotations, group38, extraChannels };
}

test('sliceRecord exports an inclusive frame range with quaternion bone frames', () => {
  const { container, trackIds, positions, rotations, group38, extraChannels } = syntheticContainer();
  const slice = sliceRecord(container, 0, 1, 2);
  const parsed = parseSlice(slice);
  assert.deepStrictEqual(parsed.trackIds, trackIds);
  assert.deepStrictEqual(parsed.group38, group38);
  assert.equal(parsed.frames.length, 2);
  for (let frame = 1; frame <= 2; frame += 1) {
    for (let track = 0; track < trackIds.length; track += 1) {
      const bone = parsed.frames[frame - 1].bones[track];
      assert.deepStrictEqual(bone.slice(0, 3), positions[frame][track]);
      const expected = rotationVectorToQuaternion(...rotations[frame][track]);
      // The slice stores float32 values, so compare at float32 precision.
      assert.ok(Math.abs(bone[3] - expected.qx) < 1e-6);
      assert.ok(Math.abs(bone[4] - expected.qy) < 1e-6);
      assert.ok(Math.abs(bone[5] - expected.qz) < 1e-6);
      assert.ok(Math.abs(bone[6] - expected.qw) < 1e-6);
    }
    assert.deepStrictEqual(parsed.frames[frame - 1].extras, extraChannels.map(channel => channel[frame]));
  }
  assert.throws(() => sliceRecord(container, 0, 2, 1), /frame range/i);
  assert.throws(() => sliceRecord(container, 0, 0, 4), /frame range/i);
});

test('retimeClips keeps unselected records byte-identical and re-parses', () => {
  const { container } = syntheticContainer();
  const before = parse(container, { includeRaw: false });
  const result = retimeClips(container, 3, [1]);
  const after = parse(result.output, { includeRaw: false });
  assert.equal(after.count, before.count);
  assert.equal(after.records[1].frameValue, 3);
  assert.ok(result.output.subarray(after.records[0].offset, after.records[0].offset + after.records[0].length)
    .equals(container.subarray(before.records[0].offset, before.records[0].offset + before.records[0].length)));
  assert.notEqual(after.records[1].sha256, before.records[1].sha256);
});

test('align-root and crossfade splice stubs fail closed', () => {
  assert.throws(() => alignRootSplice(), /not implemented/i);
  assert.throws(() => crossfadeSplice(), /not implemented/i);
});

test('real TRIBUTE New Motions .clips slices and round-trips', { skip: !REAL_FIXTURE || !fs.existsSync(REAL_FIXTURE) }, () => {
  const container = fs.readFileSync(REAL_FIXTURE);
  const layout = parse(container, { includeRaw: false });
  const record = layout.records.find(item => item.frameValue > 8 && item.trackIdentifiers.length > 0);
  assert.ok(record, 'fixture has a record with at least nine frames');
  const endFrame = Math.min(7, record.frameValue - 1);
  const slice = sliceRecord(container, record.index, 0, endFrame);
  const parsed = parseSlice(slice);
  assert.equal(parsed.trackIds.length, record.trackIdentifiers.length);
  assert.deepStrictEqual(parsed.trackIds, record.trackIdentifiers.map(id => BigInt(id)));
  assert.equal(parsed.group38.length, record.sections.find(section => section.name === 'group38').count);
  assert.equal(parsed.frames.length, endFrame + 1);
  assert.ok(parsed.frames.every(frame => frame.bones.every(bone => bone.every(Number.isFinite))));
  assert.ok(parsed.frames.every(frame => frame.extras.every(Number.isFinite)));
  // A second pack/parse pass is stable.
  assert.deepEqual(parseSlice(packSlice(parsed)).frames, parsed.frames);
});
