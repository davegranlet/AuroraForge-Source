'use strict';

const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createClipsEditorService } = require('./clips-editor-service');
const layout = require('../../../animation/tools/clips-layout');
const REAL_CLIPS_FIXTURE = path.resolve(__dirname, 'fixtures', 'clips', 'sample.clips');

function payload(id, trackIds, fps, frameValue) {
  const bytes = Buffer.alloc(0xA0 + trackIds.length * 8);
  bytes.writeBigUInt64LE(BigInt(id), 0);
  bytes.writeFloatLE(fps, 0x0C);
  bytes.writeUInt32LE(trackIds.length, 0x20);
  bytes.writeUInt32LE(frameValue, 0x44);
  trackIds.forEach((trackId, index) => bytes.writeBigUInt64LE(BigInt(trackId), 0xA0 + index * 8));
  return bytes;
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-clips-editor-'));
try {
  const source = path.join(temp, 'source.clips');
  const record0 = payload(0x1111111111111111n, [0xAABBCCDDEEFF0011n], 30, 90);
  const record1 = payload(0x2222222222222222n, [0x1234567890ABCDEFn, 0xFFFFFFFFFFFFFFFFn], 60, 120);
  fs.writeFileSync(source, layout.build([record0, record1]));
  const original = fs.readFileSync(source);
  const service = createClipsEditorService({
    appRoot: path.join(__dirname, '..', '..', 'app'),
    bundledToolPath: (...parts) => path.join(__dirname, '..', '..', 'app', 'tools', ...parts)
  });

  const inspection = service.inspectFile(source);
  assert.strictEqual(inspection.records.length, 2);
  assert.strictEqual(inspection.records[1].id, '0x2222222222222222');
  assert.strictEqual(inspection.records[1].trackCount, 2);

  assert.deepStrictEqual(service.search(source, '1').matches.map((item) => item.index), [1]);
  assert.deepStrictEqual(service.search(source, '0x1234567890abcdef').matches.map((item) => item.index), [1]);
  assert.deepStrictEqual(service.search(source, BigInt('0x2222222222222222').toString()).matches.map((item) => item.index), [1]);

  const exported = path.join(temp, 'record-1.clip');
  service.exportRecord(source, 1, exported);
  assert(fs.readFileSync(exported).equals(record1));

  const replacement = path.join(temp, 'replacement.clip');
  fs.writeFileSync(replacement, payload(0x2222222222222222n, [0x1234567890ABCDEFn, 0xFFFFFFFFFFFFFFFFn], 24, 48));
  const output = path.join(temp, 'edited.clips');
  const result = service.replaceRecord(source, 1, replacement, output);
  assert.deepStrictEqual(result.proof.changedRecordIndexes, [1]);
  assert.strictEqual(result.proof.nonTargetRecordsByteIdentical, true);
  assert(fs.readFileSync(source).equals(original));
  const parsedOutput = layout.parseFile(output, { includeRaw: false });
  assert.strictEqual(parsedOutput.records[0].sha256, inspection.records[0].sha256);
  assert.strictEqual(parsedOutput.records[1].fps, 24);

  assert.throws(() => service.replaceRecord(source, 0, replacement, path.join(temp, 'bad.clips')), /does not match target ID/);
  assert.throws(() => service.exportRecord(source, 0, exported), /refusing to overwrite/);
  console.log('CLIPS editor service test passed.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}

test('CLIPS editor service slices and verifies a separate copy', { skip: !fs.existsSync(REAL_CLIPS_FIXTURE) }, () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-clips-slice-test-'));
  try {
    const before = layout.parseFile(REAL_CLIPS_FIXTURE, { includeRaw: false });
    const recordIndex = 1;
    const startFrame = 0;
    const endFrame = Math.min(7, before.records[recordIndex].frameValue - 2);
    const output = path.join(directory, 'slice.clips');
    const service = createClipsEditorService({
      appRoot: path.join(__dirname, '..', '..', 'app'),
      bundledToolPath: (...parts) => path.join(__dirname, '..', '..', 'app', 'tools', ...parts)
    });
    assert.throws(() => service.retimeRecord(REAL_CLIPS_FIXTURE, recordIndex, 10,
      path.join(directory, 'bad-slice.clips'), { startFrame: -1, endFrame }), /Source frame slice/);
    assert.equal(fs.existsSync(path.join(directory, 'bad-slice.clips')), false);
    const result = service.retimeRecord(REAL_CLIPS_FIXTURE, recordIndex, endFrame - startFrame + 1, output, { startFrame, endFrame });
    assert.equal(result.proof.sourceStartFrame, startFrame);
    assert.equal(result.proof.sourceEndFrame, endFrame);
    assert.equal(result.proof.sourceSliceFrames, endFrame - startFrame + 1);
    assert.equal(result.proof.outputFrames, endFrame - startFrame + 1);
    assert.deepEqual(result.proof.changedRecordIndexes, [recordIndex]);
    assert.equal(result.proof.nonTargetRecordsByteIdentical, true);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('CLIPS editor service inspects one frame of raw channels without writing the source', { skip: !fs.existsSync(REAL_CLIPS_FIXTURE) }, () => {
  const beforeBytes = fs.readFileSync(REAL_CLIPS_FIXTURE);
  const before = layout.parse(beforeBytes, { includeRaw: false });
  const recordIndex = 1;
  const frameIndex = Math.min(3, before.records[recordIndex].frameValue - 1);
  const service = createClipsEditorService({
    appRoot: path.join(__dirname, '..', '..', 'app'),
    bundledToolPath: (...parts) => path.join(__dirname, '..', '..', 'app', 'tools', ...parts)
  });
  const report = service.inspectFrame(REAL_CLIPS_FIXTURE, recordIndex, frameIndex);

  assert.equal(report.input, REAL_CLIPS_FIXTURE);
  assert.equal(report.recordIndex, recordIndex);
  assert.equal(report.id, before.records[recordIndex].id);
  assert.equal(report.frameIndex, frameIndex);
  assert.deepEqual(report.tracks.map(track => track.id), before.records[recordIndex].trackIdentifiers);
  assert.ok(report.tracks.every(track => track.channels.length === 6));
  assert.equal(report.extraChannels.length, before.records[recordIndex].sections.find(section => section.name === 'group38').count);
  assert.deepEqual(fs.readFileSync(REAL_CLIPS_FIXTURE), beforeBytes, 'inspection does not modify the source file');
  assert.throws(() => service.inspectFrame(REAL_CLIPS_FIXTURE, recordIndex, before.records[recordIndex].frameValue), /Frame index/);
});

test('CLIPS editor exports a one-record slice and splices it into a verified copy', { skip: !fs.existsSync(REAL_CLIPS_FIXTURE) }, () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-clips-splice-test-'));
  try {
    const beforeBytes = fs.readFileSync(REAL_CLIPS_FIXTURE);
    const before = layout.parse(beforeBytes, { includeRaw: false });
    const recordIndex = 1;
    const startFrame = 0;
    const endFrame = Math.min(7, before.records[recordIndex].frameValue - 2);
    const service = createClipsEditorService({
      appRoot: path.join(__dirname, '..', '..', 'app'),
      bundledToolPath: (...parts) => path.join(__dirname, '..', '..', 'app', 'tools', ...parts)
    });
    const slicePath = path.join(directory, 'record-slice.clips');
    const exported = service.exportSlice(REAL_CLIPS_FIXTURE, recordIndex, startFrame, endFrame, slicePath);
    const slice = layout.parseFile(slicePath, { includeRaw: false });
    assert.equal(exported.proof.oneRecordSlice, true);
    assert.equal(slice.records.length, 1);
    assert.equal(slice.records[0].id, before.records[recordIndex].id);
    assert.equal(slice.records[0].frameValue, endFrame - startFrame + 1);
    assert.deepStrictEqual(fs.readFileSync(REAL_CLIPS_FIXTURE), beforeBytes, 'slice export leaves source unchanged');

    const secondSlicePath = path.join(directory, 'record-slice-2.clips');
    fs.copyFileSync(slicePath, secondSlicePath);
    const output = path.join(directory, 'spliced.clips');
    const insertionFrame = Math.min(3, before.records[recordIndex].frameValue);
    const spliced = service.spliceRecord(REAL_CLIPS_FIXTURE, recordIndex, [slicePath, secondSlicePath], insertionFrame, output);
    assert.deepEqual(spliced.proof.changedRecordIndexes, [recordIndex]);
    assert.equal(spliced.proof.nonTargetRecordsByteIdentical, true);
    assert.equal(spliced.proof.slices.length, 2);
    assert.equal(spliced.proof.insertedFrames, slice.records[0].frameValue * 2);
    assert.equal(spliced.proof.outputFrames, before.records[recordIndex].frameValue + slice.records[0].frameValue * 2);
    assert.deepStrictEqual(fs.readFileSync(REAL_CLIPS_FIXTURE), beforeBytes, 'splice leaves target source unchanged');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
