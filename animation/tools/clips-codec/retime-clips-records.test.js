'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse, build } = require('../clips-layout');
const { retimeClips, spliceClips, inspectRecordFrame, resample } = require('./retime-clips-records');

const FIXTURE = path.resolve(__dirname, '../../workflows/victory-6100-2k19/candidate-victory-f7fix/Animation/Victory/14003.clips');
const SELECTED = [1, 2, 3, 4, 8, 14];

test('retime preserves endpoints and linearly samples between them', () => {
  assert.deepEqual(resample([3, 7], 5), [3, 4, 5, 6, 7]);
  assert.deepEqual(resample([3, 7], 2), [3, 7]);
});

test('Victory companion retime aligns selected records and preserves every other record', { skip: !fs.existsSync(FIXTURE) }, () => {
  const input = fs.readFileSync(FIXTURE);
  const before = parse(input, { includeRaw: false });
  const result = retimeClips(input, 2421, SELECTED);
  const after = parse(result.output, { includeRaw: false });

  assert.equal(after.count, before.count);
  assert.deepEqual(result.reports.map(row => row.index), SELECTED);
  for (let index = 0; index < before.count; index++) {
    const oldRecord = before.records[index];
    const newRecord = after.records[index];
    assert.equal(newRecord.id, oldRecord.id, `record ${index} identity`);
    assert.deepEqual(newRecord.trackIdentifiers, oldRecord.trackIdentifiers, `record ${index} tracks`);
    assert.equal(newRecord.sections.find(section => section.name === 'group38').count,
      oldRecord.sections.find(section => section.name === 'group38').count, `record ${index} extras`);
    if (SELECTED.includes(index)) {
      assert.equal(newRecord.frameValue, 2421, `record ${index} timeline`);
      assert.ok(newRecord.length > oldRecord.length, `record ${index} packed stream grows with frame count`);
    } else {
      const oldBytes = input.subarray(oldRecord.offset, oldRecord.offset + oldRecord.length);
      const newBytes = result.output.subarray(newRecord.offset, newRecord.offset + newRecord.length);
      assert.ok(newBytes.equals(oldBytes), `unselected record ${index} remains byte-identical`);
    }
  }
  assert.equal(parse(build(after.records.map(record => result.output.subarray(record.offset, record.offset + record.length))), { includeRaw: false }).count, 17);
});

test('inclusive frame slicing retimes only the selected record and preserves all other records', { skip: !fs.existsSync(FIXTURE) }, () => {
  const input = fs.readFileSync(FIXTURE);
  const before = parse(input, { includeRaw: false });
  const selectedIndex = 1;
  const startFrame = 0;
  const endFrame = Math.min(7, before.records[selectedIndex].frameValue - 2);
  assert.ok(endFrame - startFrame + 1 >= 2, 'fixture record is long enough for a slice');
  const targetFrames = endFrame - startFrame + 1;
  const result = retimeClips(input, targetFrames, [selectedIndex], {
    frameRange: { startFrame, endFrame },
  });
  const after = parse(result.output, { includeRaw: false });

  assert.equal(after.count, before.count);
  assert.deepEqual(result.reports.map(row => row.index), [selectedIndex]);
  assert.equal(result.reports[0].sourceStartFrame, startFrame);
  assert.equal(result.reports[0].sourceEndFrame, endFrame);
  assert.equal(result.reports[0].sourceSliceFrames, targetFrames);
  assert.equal(after.records[selectedIndex].frameValue, targetFrames);
  assert.throws(() => retimeClips(input, targetFrames, [selectedIndex], {
    frameRange: { startFrame: -1, endFrame },
  }), /frame slice/i);
  assert.throws(() => retimeClips(input, targetFrames, [selectedIndex], {
    frameRange: { startFrame, endFrame: before.records[selectedIndex].frameValue },
  }), /frame slice/i);
  for (let index = 0; index < before.count; index++) {
    const oldRecord = before.records[index];
    const newRecord = after.records[index];
    assert.equal(newRecord.id, oldRecord.id);
    if (index === selectedIndex) {
      assert.notEqual(newRecord.sha256, oldRecord.sha256, 'selected source interval is written into a new record');
    } else {
      assert.ok(result.output.subarray(newRecord.offset, newRecord.offset + newRecord.length)
        .equals(input.subarray(oldRecord.offset, oldRecord.offset + oldRecord.length)), `record ${index} remains byte-identical`);
    }
  }
});

test('frame inspector reports decoded raw track and extra-channel samples without changing source', { skip: !fs.existsSync(FIXTURE) }, () => {
  const input = fs.readFileSync(FIXTURE);
  const before = parse(input, { includeRaw: false });
  const recordIndex = 1;
  const frameIndex = Math.min(3, before.records[recordIndex].frameValue - 1);
  const result = inspectRecordFrame(input, recordIndex, frameIndex);

  assert.equal(result.recordIndex, recordIndex);
  assert.equal(result.id, before.records[recordIndex].id);
  assert.equal(result.fps, before.records[recordIndex].fps);
  assert.equal(result.frameCount, before.records[recordIndex].frameValue);
  assert.equal(result.frameIndex, frameIndex);
  assert.equal(result.sha256, before.sha256);
  assert.deepEqual(result.tracks.map(track => track.id), before.records[recordIndex].trackIdentifiers);
  assert.ok(result.tracks.every(track => track.channels.length === 6
    && track.channels.every(channel => Number.isFinite(channel.value)
      && Number.isInteger(channel.descriptor.width)
      && Number.isFinite(channel.descriptor.rest))));
  assert.equal(result.extraChannels.length, before.records[recordIndex].sections.find(section => section.name === 'group38').count);
  assert.ok(result.extraChannels.every(channel => Number.isFinite(channel.value)));
  assert.throws(() => inspectRecordFrame(input, recordIndex, before.records[recordIndex].frameValue), /Frame index/);
  assert.deepEqual(fs.readFileSync(FIXTURE), input);
});

test('splices a matching one-record slice into a clip and preserves non-target records', { skip: !fs.existsSync(FIXTURE) }, () => {
  const input = fs.readFileSync(FIXTURE);
  const before = parse(input, { includeRaw: false });
  const targetIndex = 1;
  const endFrame = Math.min(7, before.records[targetIndex].frameValue - 2);
  const sliceResult = retimeClips(input, endFrame + 1, [targetIndex], {
    frameRange: { startFrame: 0, endFrame },
  });
  const slicedLayout = parse(sliceResult.output, { includeRaw: false });
  const slicedRecord = slicedLayout.records[targetIndex];
  const sliceContainer = build([sliceResult.output.subarray(slicedRecord.offset, slicedRecord.offset + slicedRecord.length)]);
  const insertionFrame = Math.min(3, before.records[targetIndex].frameValue);
  const result = spliceClips(input, targetIndex, sliceContainer, 0, insertionFrame);
  const after = parse(result.output, { includeRaw: false });

  assert.equal(after.count, before.count);
  assert.equal(result.report.insertionFrame, insertionFrame);
  assert.equal(result.report.targetFrames, before.records[targetIndex].frameValue);
  assert.equal(result.report.sliceFrames, endFrame + 1);
  assert.equal(after.records[targetIndex].frameValue, before.records[targetIndex].frameValue + endFrame + 1);
  for (let index = 0; index < before.count; index++) {
    const oldRecord = before.records[index];
    const newRecord = after.records[index];
    assert.equal(newRecord.id, oldRecord.id);
    if (index === targetIndex) {
      assert.notEqual(newRecord.sha256, oldRecord.sha256);
    } else {
      assert.ok(result.output.subarray(newRecord.offset, newRecord.offset + newRecord.length)
        .equals(input.subarray(oldRecord.offset, oldRecord.offset + oldRecord.length)), `record ${index} remains byte-identical`);
    }
  }
  assert.throws(() => spliceClips(input, targetIndex, sliceContainer, 0, -1), /Insertion frame/);
});

test('retime rejects duplicate or out-of-range records', () => {
  const small = build([Buffer.alloc(0xA0)]);
  assert.throws(() => retimeClips(small, 2421, [0, 0]), /invalid|duplicated/i);
  assert.throws(() => retimeClips(small, 2421, [1]), /invalid|duplicated/i);
});
