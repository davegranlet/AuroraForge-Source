'use strict';

// Retimes selected .clips records while preserving their endpoint poses and
// descriptor identities. Bone groups are decoded with the measured Group90
// reader; scalar extras follow the verified scalar-major layout.
const fs = require('node:fs');
const { parse, build } = require('../clips-layout');
const { BitReader } = require('./bit-reader');
const { BitWriter } = require('./bit-writer');
const { parseTimingGroup } = require('./parse-timing-group');
const { evalGroup } = require('./eval-group');
const { encodeDenseGroup } = require('./encode-dense-group');
const { concatWriters } = require('./concat-writers');
const { fitDescriptor } = require('./fit-descriptor');

function descriptor(payload, offset) {
  const value = { scale: payload.readInt8(offset), width: payload[offset + 1], rest: payload.readFloatLE(offset + 4) };
  if (value.width > 32 || !Number.isFinite(value.rest)) throw Error(`Invalid descriptor at ${offset}`);
  return value;
}

function resample(values, frames) {
  if (!Array.isArray(values) || !values.length || !Number.isInteger(frames) || frames < 2) throw Error('Invalid resample input');
  if (values.length === frames) return values.slice();
  const rate = (values.length - 1) / (frames - 1);
  return Array.from({ length: frames }, (_, frame) => {
    const source = frame * rate, lo = Math.floor(source), hi = Math.min(values.length - 1, lo + 1), t = source - lo;
    return values[lo] + (values[hi] - values[lo]) * t;
  });
}

function resampleRows(rows, descriptors, frames) {
  if (!Array.isArray(rows) || !rows.length || !Number.isInteger(frames) || frames < 2) throw Error('Invalid row resample input');
  if (rows.length === frames) return rows.map(row => row.slice());
  const rate = (rows.length - 1) / (frames - 1);
  return Array.from({ length: frames }, (_, frame) => {
    const source = frame * rate, lo = Math.floor(source), hi = Math.min(rows.length - 1, lo + 1), t = source - lo;
    return descriptors.map((descriptor, channel) => descriptor.width === 0
      ? descriptor.rest
      : rows[lo][channel] + (rows[hi][channel] - rows[lo][channel]) * t);
  });
}

function fittedDescriptor(values, original) {
  if (values.every(value => value === original.rest)) return { ...original };
  return fitDescriptor(values, original);
}

function retimeRecord(container, record, targetFrames, frameRange) {
  const startFrame = frameRange ? frameRange.startFrame : 0;
  const endFrame = frameRange ? frameRange.endFrame : record.frameValue - 1;
  if (!Number.isInteger(startFrame) || !Number.isInteger(endFrame) || startFrame < 0 || endFrame >= record.frameValue || endFrame - startFrame + 1 < 2) {
    throw Error(`Record ${record.index}: frame slice must contain at least two frames within 0..${record.frameValue - 1}`);
  }
  const sourceFrames = endFrame - startFrame + 1;
  const sliceFrames = values => values.slice(startFrame, endFrame + 1);
  const raw = container.subarray(record.offset, record.offset + record.length);
  const group78 = record.sections.find(section => section.name === 'group78 descriptors');
  const group90 = record.sections.find(section => section.name === 'group90');
  const group38 = record.sections.find(section => section.name === 'group38');
  const descriptorBase = Number.parseInt(group78.relativeOffset, 16);
  const streamBase = Number.parseInt(group90.relativeOffset, 16);
  const stream = raw.subarray(streamBase, streamBase + group90.bytes);
  const boneDescriptorCount = record.trackIdentifiers.length * 6;
  const extraCount = group78.count - boneDescriptorCount;
  if (extraCount < 0 || group38.count !== extraCount) throw Error(`Record ${record.index}: unsupported extra descriptor/key layout`);

  const descriptors = Array.from({ length: group78.count }, (_, i) => descriptor(raw, descriptorBase + i * 8));
  const reader = new BitReader(stream), groups = [], boneWriters = [], changedDescriptors = [];
  for (let track = 0; track < record.trackIdentifiers.length; track++) {
    const row = [];
    for (let groupIndex = 0; groupIndex < 2; groupIndex++) {
      const first = track * 6 + groupIndex * 3;
      const descs = descriptors.slice(first, first + 3);
      const timing = parseTimingGroup(reader, record.frameValue, descs.map(d => d.width));
      if (reader.pos > stream.length * 8) throw Error(`Record ${record.index}: bone group exceeds Group90`);
      const decoded = timing.skipped ? null : evalGroup(stream, timing, descs, record.frameValue);
      const rows = resampleRows(
        sliceFrames(decoded || Array.from({ length: record.frameValue }, () => descs.map(d => d.rest))), descs, targetFrames,
      );
      const fitted = descs.map((d, channel) => fittedDescriptor(rows.map(sample => sample[channel]), d));
      const encoded = encodeDenseGroup(rows, fitted);
      if (encoded.clampCount) throw Error(`Record ${record.index} track ${track} group ${groupIndex}: ${encoded.clampCount} clamps (${JSON.stringify(fitted.map((d, channel) => ({ d, lo: Math.min(...rows.map(row => row[channel])), hi: Math.max(...rows.map(row => row[channel])) })))})`);
      for (let channel = 0; channel < 3; channel++) {
        if (fitted[channel].scale !== descs[channel].scale || fitted[channel].width !== descs[channel].width || fitted[channel].rest !== descs[channel].rest) {
          changedDescriptors.push({ index: first + channel, descriptor: fitted[channel] });
        }
      }
      row.push(encoded);
    }
    groups.push(row);
  }
  const bonePrefixBits = reader.pos;
  if (bonePrefixBits !== raw.readUInt32LE(0x9c)) throw Error(`Record ${record.index}: measured bone prefix ${bonePrefixBits} disagrees with header ${raw.readUInt32LE(0x9c)}`);

  const extraWriters = [];
  if (extraCount) {
    if (reader.pos + descriptors.slice(boneDescriptorCount).reduce((sum, d) => sum + d.width * record.frameValue, 0) > stream.length * 8) {
      throw Error(`Record ${record.index}: extra channels exceed Group90`);
    }
    for (let index = boneDescriptorCount; index < descriptors.length; index++) {
      const d = descriptors[index];
      const values = d.width
        ? Array.from({ length: record.frameValue }, () => d.rest + reader.read(d.width) * (2 ** d.scale))
        : Array.from({ length: record.frameValue }, () => d.rest);
      const series = resample(sliceFrames(values), targetFrames);
      const fitted = fittedDescriptor(series, d);
      if (fitted.width > 32) throw Error(`Record ${record.index}: extra descriptor ${index} is too wide`);
      const writer = new BitWriter();
      if (fitted.width) {
        const max = (2 ** fitted.width) - 1, step = 2 ** fitted.scale;
        for (const value of series) {
          const q = Math.round((value - fitted.rest) / step);
          if (q < 0 || q > max) throw Error(`Record ${record.index}: extra descriptor ${index} quantization overflow`);
          writer.write(q, fitted.width);
        }
      }
      extraWriters.push(writer);
      if (fitted.scale !== d.scale || fitted.width !== d.width || fitted.rest !== d.rest) changedDescriptors.push({ index, descriptor: fitted });
    }
  }

  const expectedDataEnd = bonePrefixBits + descriptors.slice(boneDescriptorCount).reduce((sum, d) => sum + d.width * record.frameValue, 0);
  if (reader.pos !== expectedDataEnd) throw Error(`Record ${record.index}: extra bit extent mismatch (${reader.pos} != ${expectedDataEnd})`);
  const padding = stream.length * 8 - expectedDataEnd;
  if (padding < 0 || padding > 63) throw Error(`Record ${record.index}: invalid Group90 tail padding ${padding}`);
  for (let bit = expectedDataEnd; bit < stream.length * 8; bit++) {
    if ((stream[bit >> 3] >> (bit & 7)) & 1) throw Error(`Record ${record.index}: nonzero Group90 padding`);
  }

  const orderedBoneWriters = groups.flatMap(row => row);
  const boneWriter = concatWriters(orderedBoneWriters);
  const extraWriter = concatWriters(extraWriters);
  const combined = concatWriters([boneWriter, extraWriter]);
  const usedBits = combined.bitLength(), packed = combined.flush();
  const newStream = Buffer.concat([packed, Buffer.alloc((8 - (packed.length % 8)) % 8)]);
  const prefix = Buffer.from(raw.subarray(0, streamBase));
  for (const change of changedDescriptors) {
    const at = descriptorBase + change.index * 8, d = change.descriptor;
    prefix.writeInt8(d.scale, at); prefix.writeUInt8(d.width, at + 1); prefix.writeFloatLE(d.rest, at + 4);
  }
  prefix.writeUInt32LE(targetFrames, 0x44);
  prefix.writeUInt32LE(newStream.length / 8, 0x90);
  prefix.writeUInt32LE(Math.ceil(usedBits / 64), 0x94);
  prefix.writeUInt32LE(boneWriter.bitLength(), 0x9c);
  return {
    payload: Buffer.concat([prefix, newStream]),
    report: {
      index: record.index, id: record.id, fromFrames: record.frameValue, sourceStartFrame: startFrame,
      sourceEndFrame: endFrame, sourceSliceFrames: sourceFrames, toFrames: targetFrames,
      tracks: record.trackIdentifiers.length, extraChannels: extraCount,
      sourceBoneBits: bonePrefixBits, outputBoneBits: boneWriter.bitLength(),
      sourceTotalBits: expectedDataEnd, outputTotalBits: usedBits,
      sourcePaddingBits: padding, outputPaddingBits: newStream.length * 8 - usedBits,
      changedDescriptors: changedDescriptors.length,
    },
  };
}

function decodeRecordForSplice(container, record, frameIndex = null) {
  const raw = container.subarray(record.offset, record.offset + record.length);
  const group78 = record.sections.find(section => section.name === 'group78 descriptors');
  const group90 = record.sections.find(section => section.name === 'group90');
  const group38 = record.sections.find(section => section.name === 'group38');
  const descriptorBase = Number.parseInt(group78.relativeOffset, 16);
  const streamBase = Number.parseInt(group90.relativeOffset, 16);
  const stream = raw.subarray(streamBase, streamBase + group90.bytes);
  const boneDescriptorCount = record.trackIdentifiers.length * 6;
  const extraCount = group78.count - boneDescriptorCount;
  if (extraCount < 0 || group38.count !== extraCount) throw Error(`Record ${record.index}: unsupported extra descriptor/key layout`);
  const sampleOnly = frameIndex !== null;
  if (sampleOnly && (!Number.isInteger(frameIndex) || frameIndex < 0 || frameIndex >= record.frameValue)) {
    throw Error(`Record ${record.index}: frame index must be within 0..${record.frameValue - 1}`);
  }
  const descriptors = Array.from({ length: group78.count }, (_, i) => descriptor(raw, descriptorBase + i * 8));
  const reader = new BitReader(stream);
  const boneRows = sampleOnly ? null : Array.from({ length: record.frameValue }, () => Array(boneDescriptorCount).fill(0));
  const boneSample = sampleOnly ? Array(boneDescriptorCount).fill(0) : null;

  for (let track = 0; track < record.trackIdentifiers.length; track++) {
    for (let groupIndex = 0; groupIndex < 2; groupIndex++) {
      const first = track * 6 + groupIndex * 3;
      const descs = descriptors.slice(first, first + 3);
      const timing = parseTimingGroup(reader, record.frameValue, descs.map(d => d.width));
      if (reader.pos > stream.length * 8) throw Error(`Record ${record.index}: bone group exceeds Group90`);
      const decoded = timing.skipped ? null : evalGroup(stream, timing, descs, record.frameValue);
      const rows = decoded || Array.from({ length: record.frameValue }, () => descs.map(d => d.rest));
      if (sampleOnly) {
        for (let channel = 0; channel < 3; channel++) boneSample[first + channel] = rows[frameIndex][channel];
      } else {
        for (let frame = 0; frame < record.frameValue; frame++) {
          for (let channel = 0; channel < 3; channel++) boneRows[frame][first + channel] = rows[frame][channel];
        }
      }
    }
  }

  const bonePrefixBits = reader.pos;
  if (bonePrefixBits !== raw.readUInt32LE(0x9c)) throw Error(`Record ${record.index}: decoded bone prefix disagrees with the header`);
  const extraRows = sampleOnly ? null : Array.from({ length: record.frameValue }, () => Array(extraCount).fill(0));
  const extraSample = sampleOnly ? Array(extraCount).fill(0) : null;
  if (reader.pos + descriptors.slice(boneDescriptorCount).reduce((sum, d) => sum + d.width * record.frameValue, 0) > stream.length * 8) {
    throw Error(`Record ${record.index}: extra channels exceed Group90`);
  }
  for (let channel = 0; channel < extraCount; channel++) {
    const d = descriptors[boneDescriptorCount + channel];
    for (let frame = 0; frame < record.frameValue; frame++) {
      const value = d.width ? d.rest + reader.read(d.width) * (2 ** d.scale) : d.rest;
      if (sampleOnly) {
        if (frame === frameIndex) extraSample[channel] = value;
      } else {
        extraRows[frame][channel] = value;
      }
    }
  }

  const expectedDataEnd = bonePrefixBits + descriptors.slice(boneDescriptorCount).reduce((sum, d) => sum + d.width * record.frameValue, 0);
  if (reader.pos !== expectedDataEnd) throw Error(`Record ${record.index}: extra bit extent mismatch (${reader.pos} != ${expectedDataEnd})`);
  const padding = stream.length * 8 - expectedDataEnd;
  if (padding < 0 || padding > 63) throw Error(`Record ${record.index}: invalid Group90 tail padding ${padding}`);
  for (let bit = expectedDataEnd; bit < stream.length * 8; bit++) {
    if ((stream[bit >> 3] >> (bit & 7)) & 1) throw Error(`Record ${record.index}: nonzero Group90 padding`);
  }
  return { raw, descriptors, boneRows, extraRows, boneSample, extraSample, bonePrefixBits, descriptorBase, streamBase };
}

function inspectRecordFrame(buffer, recordIndex, frameIndex) {
  if (!Buffer.isBuffer(buffer)) throw Error('Expected a .clips container buffer');
  const layout = parse(buffer, { includeRaw: false });
  if (!Number.isInteger(recordIndex) || !layout.records[recordIndex]) throw Error('Selected record index is invalid');
  const record = layout.records[recordIndex];
  if (!Number.isInteger(frameIndex) || frameIndex < 0 || frameIndex >= record.frameValue) {
    throw Error(`Frame index must be within 0..${record.frameValue - 1}`);
  }
  const decoded = decodeRecordForSplice(buffer, record, frameIndex);
  const boneDescriptorCount = record.trackIdentifiers.length * 6;
  return {
    recordIndex,
    id: record.id,
    fps: record.fps,
    frameCount: record.frameValue,
    frameIndex,
    sha256: layout.sha256,
    tracks: record.trackIdentifiers.map((id, trackIndex) => ({
      index: trackIndex,
      id,
      channels: Array.from({ length: 6 }, (_, channelIndex) => {
        const descriptorIndex = trackIndex * 6 + channelIndex;
        return {
          index: channelIndex,
          value: decoded.boneSample[descriptorIndex],
          descriptor: { ...decoded.descriptors[descriptorIndex] },
        };
      }),
    })),
    extraChannels: decoded.extraSample.map((value, index) => ({
      index,
      value,
      descriptor: { ...decoded.descriptors[boneDescriptorCount + index] },
    })),
  };
}

function spliceClips(targetBuffer, targetIndex, sliceBuffer, sliceIndex, insertionFrame) {
  const targetLayout = parse(targetBuffer, { includeRaw: false });
  const sliceLayout = parse(sliceBuffer, { includeRaw: false });
  if (!Number.isInteger(targetIndex) || !targetLayout.records[targetIndex]) throw Error('Target record index is invalid');
  if (!Number.isInteger(sliceIndex) || !sliceLayout.records[sliceIndex]) throw Error('Slice record index is invalid');
  const target = targetLayout.records[targetIndex];
  const slice = sliceLayout.records[sliceIndex];
  if (target.id !== slice.id) throw Error('Slice record ID does not match the selected target clip');
  if (target.frameValue < 1 || slice.frameValue < 1) throw Error('Target and slice must each contain at least one frame');
  if (!Number.isInteger(insertionFrame) || insertionFrame < 0 || insertionFrame > target.frameValue) {
    throw Error(`Insertion frame must be between 0 and ${target.frameValue}`);
  }
  if (target.fps !== slice.fps) throw Error('Target and slice FPS values must match');
  if (target.trackIdentifiers.length !== slice.trackIdentifiers.length
    || target.trackIdentifiers.some((id, i) => id !== slice.trackIdentifiers[i])) {
    throw Error('Target and slice track IDs or order do not match');
  }
  for (const sectionName of ['group38', 'group60']) {
    const left = target.sections.find(section => section.name === sectionName);
    const right = slice.sections.find(section => section.name === sectionName);
    if (left.count !== right.count || left.bytes !== right.bytes) throw Error(`Target and slice ${sectionName} layouts do not match`);
    const leftStart = target.offset + Number.parseInt(left.relativeOffset, 16);
    const rightStart = slice.offset + Number.parseInt(right.relativeOffset, 16);
    if (!targetBuffer.subarray(leftStart, leftStart + left.bytes).equals(sliceBuffer.subarray(rightStart, rightStart + right.bytes))) {
      throw Error(`Target and slice ${sectionName} data do not match`);
    }
  }
  const target78 = target.sections.find(section => section.name === 'group78 descriptors');
  const slice78 = slice.sections.find(section => section.name === 'group78 descriptors');
  if (target78.count !== slice78.count) throw Error('Target and slice descriptor counts do not match');
  const newFrameCount = target.frameValue + slice.frameValue;
  if (!Number.isSafeInteger(newFrameCount) || newFrameCount > 100000) throw Error('Spliced clip would exceed 100,000 frames');

  const targetData = decodeRecordForSplice(targetBuffer, target);
  const sliceData = decodeRecordForSplice(sliceBuffer, slice);
  const boneRows = targetData.boneRows.slice(0, insertionFrame)
    .concat(sliceData.boneRows, targetData.boneRows.slice(insertionFrame));
  const extraRows = targetData.extraRows.slice(0, insertionFrame)
    .concat(sliceData.extraRows, targetData.extraRows.slice(insertionFrame));
  const prefix = Buffer.from(targetData.raw.subarray(0, targetData.streamBase));
  const changedDescriptors = [];
  const boneWriters = [];
  for (let track = 0; track < target.trackIdentifiers.length; track++) {
    for (let groupIndex = 0; groupIndex < 2; groupIndex++) {
      const first = track * 6 + groupIndex * 3;
      const descs = targetData.descriptors.slice(first, first + 3);
      const rows = boneRows.map(row => row.slice(first, first + 3));
      const fitted = descs.map((_d, channel) => fittedDescriptor(rows.map(row => row[channel]), descs[channel]));
      const encoded = encodeDenseGroup(rows, fitted);
      if (encoded.clampCount) throw Error(`Track ${track} group ${groupIndex}: ${encoded.clampCount} clamps while splicing`);
      for (let channel = 0; channel < 3; channel++) {
        const index = first + channel;
        const old = descs[channel], next = fitted[channel];
        if (next.scale !== old.scale || next.width !== old.width || next.rest !== old.rest) {
          changedDescriptors.push(index);
          const at = targetData.descriptorBase + index * 8;
          prefix.writeInt8(next.scale, at);
          prefix.writeUInt8(next.width, at + 1);
          prefix.writeFloatLE(next.rest, at + 4);
        }
      }
      boneWriters.push(encoded);
    }
  }

  const extraWriters = [];
  const boneDescriptorCount = target.trackIdentifiers.length * 6;
  for (let channel = 0; channel < extraRows[0].length; channel++) {
    const index = boneDescriptorCount + channel;
    const old = targetData.descriptors[index];
    const values = extraRows.map(row => row[channel]);
    const next = fittedDescriptor(values, old);
    if (next.width > 32) throw Error(`Extra descriptor ${index} is too wide after splicing`);
    const writer = new BitWriter();
    if (next.width) {
      const max = (2 ** next.width) - 1, step = 2 ** next.scale;
      for (const value of values) {
        const q = Math.round((value - next.rest) / step);
        if (q < 0 || q > max) throw Error(`Extra descriptor ${index} quantization overflow`);
        writer.write(q, next.width);
      }
    }
    extraWriters.push(writer);
    if (next.scale !== old.scale || next.width !== old.width || next.rest !== old.rest) {
      changedDescriptors.push(index);
      const at = targetData.descriptorBase + index * 8;
      prefix.writeInt8(next.scale, at);
      prefix.writeUInt8(next.width, at + 1);
      prefix.writeFloatLE(next.rest, at + 4);
    }
  }

  const boneWriter = concatWriters(boneWriters);
  const combined = concatWriters([boneWriter, ...extraWriters]);
  const usedBits = combined.bitLength();
  const packed = combined.flush();
  const newStream = Buffer.concat([packed, Buffer.alloc((8 - (packed.length % 8)) % 8)]);
  prefix.writeUInt32LE(newFrameCount, 0x44);
  prefix.writeUInt32LE(newStream.length / 8, 0x90);
  prefix.writeUInt32LE(Math.ceil(usedBits / 64), 0x94);
  prefix.writeUInt32LE(boneWriter.bitLength(), 0x9c);
  const payload = Buffer.concat([prefix, newStream]);
  const records = targetLayout.records.map(record => targetBuffer.subarray(record.offset, record.offset + record.length));
  records[targetIndex] = payload;
  const output = build(records);
  const verified = parse(output, { includeRaw: false });
  if (verified.count !== targetLayout.count || verified.records[targetIndex].id !== target.id
    || verified.records[targetIndex].frameValue !== newFrameCount) throw Error('Spliced container verification failed');
  return {
    output,
    report: {
      targetIndex,
      sliceIndex,
      id: target.id,
      insertionFrame,
      targetFrames: target.frameValue,
      sliceFrames: slice.frameValue,
      outputFrames: newFrameCount,
      changedDescriptors,
      count: verified.count,
    },
  };
}

function retimeClips(buffer, targetFrames, selectedIndexes, options = {}) {
  options = options || {};
  if (!Buffer.isBuffer(buffer) || !Number.isInteger(targetFrames) || targetFrames < 2 || !Array.isArray(selectedIndexes) || !selectedIndexes.length) {
    throw Error('Expected a .clips buffer, target frame count, and non-empty record index list');
  }
  const layout = parse(buffer, { includeRaw: false });
  const selected = new Set(selectedIndexes);
  if (selected.size !== selectedIndexes.length || [...selected].some(i => !Number.isInteger(i) || !layout.records[i])) throw Error('Selected record indexes are invalid or duplicated');
  const outputRecords = [], reports = [];
  for (const record of layout.records) {
    const sourcePayload = buffer.subarray(record.offset, record.offset + record.length);
    if (!selected.has(record.index)) { outputRecords.push(sourcePayload); continue; }
    const result = retimeRecord(buffer, record, targetFrames, options.frameRange);
    outputRecords.push(result.payload); reports.push(result.report);
  }
  return { output: build(outputRecords), reports, count: layout.count };
}

if (require.main === module) {
  try {
    const [input, output, framesText, indexesText] = process.argv.slice(2);
    if (!input || !output || !framesText || !indexesText || !/^\d+$/.test(framesText)) throw Error('Usage: node retime-clips-records.js input.clips output.clips targetFrames commaSeparatedRecordIndexes');
    if (fs.existsSync(output)) throw Error(`Refusing to overwrite ${output}`);
    const indexes = indexesText.split(',').map(Number);
    const result = retimeClips(fs.readFileSync(input), Number(framesText), indexes);
    fs.mkdirSync(require('node:path').dirname(require('node:path').resolve(output)), { recursive: true });
    fs.writeFileSync(output, result.output, { flag: 'wx' });
    console.log(JSON.stringify({ output: require('node:path').resolve(output), bytes: result.output.length, records: result.count, retimed: result.reports }, null, 2));
  } catch (error) {
    console.error(`clips record retime failed: ${error.message}`); process.exitCode = 1;
  }
}

module.exports = { retimeClips, retimeRecord, decodeRecordForSplice, spliceClips, inspectRecordFrame, resample, resampleRows, fittedDescriptor };
