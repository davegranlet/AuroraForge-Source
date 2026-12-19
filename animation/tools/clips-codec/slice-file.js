'use strict';
// .cspc clip-slice container: pack/parse for the measured Clips Editor slice
// interchange format. Cleanroom implementation written from the format spec;
// no code is copied from the original application.
//
// Layout (all little-endian):
//   0x00  u32 magic 'CPSC'
//   0x04  u32 track count
//   0x08  u32 frame count
//   0x0C  u32 group38 count
//   0x10  u64 * trackCount          track ids
//   ...   u32 * group38Count         group38 values
//   ...   zero padding to 16-byte alignment
//   ...   28 * trackCount * frameCount   bone frames (x, y, z, qx, qy, qz, qw)
//   ...   4 * group38Count * frameCount  extra-channel frames (channel-major)
//
// The application's writer appends a trailing block after the extra frames (a
// u32, a u32 length and an ASCII decimal string equal to frameCount*trackCount).
// Its reader ignores everything after the extra frames, and the first u32's
// purpose is unmeasured, so `packSlice` does not write it by default. Pass
// `trailingBlock: true` to append an equivalent block with a zero first u32.
const fs = require('node:fs');
const { parse } = require('../clips-layout');
const { decodeRecordForSplice } = require('./retime-clips-records');

const MAGIC = 0x43505343; // 'CPSC'
const BONE_FLOATS = 7; // x, y, z, qx, qy, qz, qw
const BONE_BYTES = BONE_FLOATS * 4; // 28
const MAX_COUNT = 1000000;

const align16 = value => (value + 0x0f) & ~0x0f;

const u64Value = (value, label) => {
  try {
    const parsed = typeof value === 'bigint' ? value : BigInt(value);
    if (parsed < 0n || parsed > 0xffffffffffffffffn) throw new Error('out of range');
    return parsed;
  } catch (error) {
    throw new Error(`${label} must be a uint64 (${error.message})`);
  }
};

const u32Value = (value, label) => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 0xffffffff) throw new Error(`${label} must be a uint32`);
  return parsed;
};

const floatValue = (value, label) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} must be a finite float`);
  return value;
};

// The application converts a decoded rotation vector (axis-angle) to a
// quaternion. The threshold and the small-angle Taylor branch were measured
// from the application's constants: 0.003, 1.0 and 6.0.
function rotationVectorToQuaternion(rx, ry, rz) {
  const angle = Math.sqrt(rx * rx + ry * ry + rz * rz);
  const scale = angle > 0.003 ? Math.sin(angle) / angle : 1 - (angle * angle) / 6;
  return { qx: rx * scale, qy: ry * scale, qz: rz * scale, qw: Math.cos(angle) };
}

function normalizeSlice(input) {
  if (!input || typeof input !== 'object') throw new Error('slice input must be an object');
  const { trackIds, group38 = [], frames = [], trailingBlock = false } = input;
  if (!Array.isArray(trackIds)) throw new Error('trackIds must be an array');
  if (!Array.isArray(group38)) throw new Error('group38 must be an array');
  if (!Array.isArray(frames)) throw new Error('frames must be an array');
  const trackCount = trackIds.length;
  const group38Count = group38.length;
  const frameCount = frames.length;
  if (trackCount > MAX_COUNT || group38Count > MAX_COUNT || frameCount > MAX_COUNT) throw new Error('slice counts exceed safe bounds');
  const ids = trackIds.map((id, index) => u64Value(id, `trackIds[${index}]`));
  const keys = group38.map((value, index) => u32Value(value, `group38[${index}]`));
  const normalizedFrames = frames.map((frame, frameIndex) => {
    if (!frame || !Array.isArray(frame.bones) || frame.bones.length !== trackCount) {
      throw new Error(`frames[${frameIndex}].bones must contain ${trackCount} bone frames`);
    }
    if (!Array.isArray(frame.extras) || frame.extras.length !== group38Count) {
      throw new Error(`frames[${frameIndex}].extras must contain ${group38Count} values`);
    }
    const bones = frame.bones.map((bone, trackIndex) => {
      if (!Array.isArray(bone) || bone.length !== BONE_FLOATS) {
        throw new Error(`frames[${frameIndex}].bones[${trackIndex}] must contain ${BONE_FLOATS} floats`);
      }
      return bone.map((value, channel) => floatValue(value, `frames[${frameIndex}].bones[${trackIndex}][${channel}]`));
    });
    const extras = frame.extras.map((value, channel) => floatValue(value, `frames[${frameIndex}].extras[${channel}]`));
    return { bones, extras };
  });
  return { trackIds: ids, group38: keys, frames: normalizedFrames, trailingBlock: trailingBlock === true };
}

function packSlice(input) {
  const { trackIds, group38, frames, trailingBlock } = normalizeSlice(input);
  const trackCount = trackIds.length;
  const group38Count = group38.length;
  const frameCount = frames.length;
  const headerBytes = 0x10 + trackCount * 8 + group38Count * 4;
  const boneOffset = align16(headerBytes);
  const boneBytes = trackCount * frameCount * BONE_BYTES;
  const extraOffset = boneOffset + boneBytes;
  const extraBytes = group38Count * frameCount * 4;
  const dataEnd = extraOffset + extraBytes;
  const trailing = trailingBlock ? String(frameCount * trackCount) : null;
  const trailingOffset = align16(dataEnd);
  const total = trailing ? trailingOffset + 8 + trailing.length : dataEnd;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(MAGIC, 0);
  out.writeUInt32LE(trackCount, 4);
  out.writeUInt32LE(frameCount, 8);
  out.writeUInt32LE(group38Count, 0x0C);
  let cursor = 0x10;
  for (const id of trackIds) { out.writeBigUInt64LE(id, cursor); cursor += 8; }
  for (const value of group38) { out.writeUInt32LE(value, cursor); cursor += 4; }
  // Buffer.alloc zero-fills the alignment padding between cursor and boneOffset.
  cursor = boneOffset;
  for (const frame of frames) {
    for (const bone of frame.bones) {
      for (const value of bone) { out.writeFloatLE(value, cursor); cursor += 4; }
    }
  }
  cursor = extraOffset;
  for (let channel = 0; channel < group38Count; channel += 1) {
    for (const frame of frames) {
      out.writeFloatLE(frame.extras[channel], cursor);
      cursor += 4;
    }
  }
  if (trailing) {
    // The first u32 is unmeasured in the application's writer; write zero.
    out.writeUInt32LE(0, trailingOffset);
    out.writeUInt32LE(trailing.length, trailingOffset + 4);
    out.write(trailing, trailingOffset + 8, 'ascii');
  }
  return out;
}

function parseSlice(buffer) {
  if (!Buffer.isBuffer(buffer)) throw new Error('slice must be a Buffer');
  if (buffer.length < 0x10) throw new Error('slice is shorter than the fixed header');
  const magic = buffer.readUInt32LE(0);
  if (magic !== MAGIC) throw new Error(`invalid slice magic 0x${magic.toString(16).toUpperCase()}`);
  const trackCount = buffer.readUInt32LE(4);
  const frameCount = buffer.readUInt32LE(8);
  const group38Count = buffer.readUInt32LE(0x0C);
  if (trackCount > MAX_COUNT || frameCount > MAX_COUNT || group38Count > MAX_COUNT) throw new Error('slice counts exceed safe bounds');
  const headerBytes = 0x10 + trackCount * 8 + group38Count * 4;
  const boneOffset = align16(headerBytes);
  const boneBytes = trackCount * frameCount * BONE_BYTES;
  const extraOffset = boneOffset + boneBytes;
  const extraBytes = group38Count * frameCount * 4;
  const dataEnd = extraOffset + extraBytes;
  if (dataEnd > buffer.length) throw new Error('slice is truncated');
  const trackIds = [];
  let cursor = 0x10;
  for (let index = 0; index < trackCount; index += 1) { trackIds.push(buffer.readBigUInt64LE(cursor)); cursor += 8; }
  const group38 = [];
  for (let index = 0; index < group38Count; index += 1) { group38.push(buffer.readUInt32LE(cursor)); cursor += 4; }
  for (let index = cursor; index < boneOffset; index += 1) {
    if (buffer[index] !== 0) throw new Error('slice alignment padding is nonzero');
  }
  const frames = Array.from({ length: frameCount }, () => ({
    bones: Array.from({ length: trackCount }, () => Array(BONE_FLOATS).fill(0)),
    extras: Array(group38Count).fill(0),
  }));
  cursor = boneOffset;
  for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
    for (let trackIndex = 0; trackIndex < trackCount; trackIndex += 1) {
      const bone = frames[frameIndex].bones[trackIndex];
      for (let channel = 0; channel < BONE_FLOATS; channel += 1) {
        bone[channel] = buffer.readFloatLE(cursor);
        cursor += 4;
      }
    }
  }
  cursor = extraOffset;
  for (let channel = 0; channel < group38Count; channel += 1) {
    for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
      frames[frameIndex].extras[channel] = buffer.readFloatLE(cursor);
      cursor += 4;
    }
  }
  return { trackIds, group38, frames, trailing: buffer.subarray(dataEnd) };
}

// Exports a .cspc slice for an inclusive frame range of one .clips record.
// Bone values are decoded with the canonical record decoder and the rotation
// vector is converted to the quaternion form the slice format stores.
function sliceRecord(container, recordIndex, startFrame, endFrame) {
  if (!Buffer.isBuffer(container)) throw new Error('Expected a .clips container buffer');
  const layout = parse(container, { includeRaw: false });
  const record = layout.records[recordIndex];
  if (!record) throw new Error(`record index ${recordIndex} is outside 0..${layout.records.length - 1}`);
  if (!Number.isInteger(startFrame) || !Number.isInteger(endFrame)
    || startFrame < 0 || endFrame < startFrame || endFrame >= record.frameValue) {
    throw new Error(`frame range must satisfy 0 <= start <= end < ${record.frameValue}`);
  }
  const decoded = decodeRecordForSplice(container, record);
  const trackCount = record.trackIdentifiers.length;
  const group38Section = record.sections.find(section => section.name === 'group38');
  const group38Base = record.offset + Number.parseInt(group38Section.relativeOffset, 16);
  const group38 = Array.from({ length: group38Section.count }, (_, index) => container.readUInt32LE(group38Base + index * 4));
  const frames = [];
  for (let frameIndex = startFrame; frameIndex <= endFrame; frameIndex += 1) {
    const bones = [];
    for (let trackIndex = 0; trackIndex < trackCount; trackIndex += 1) {
      const base = trackIndex * 6;
      const quaternion = rotationVectorToQuaternion(
        decoded.boneRows[frameIndex][base + 3],
        decoded.boneRows[frameIndex][base + 4],
        decoded.boneRows[frameIndex][base + 5],
      );
      bones.push([
        decoded.boneRows[frameIndex][base],
        decoded.boneRows[frameIndex][base + 1],
        decoded.boneRows[frameIndex][base + 2],
        quaternion.qx,
        quaternion.qy,
        quaternion.qz,
        quaternion.qw,
      ]);
    }
    frames.push({ bones, extras: decoded.extraRows[frameIndex].slice() });
  }
  return packSlice({
    trackIds: record.trackIdentifiers.map(id => BigInt(id)),
    group38,
    frames,
  });
}

function parseSliceFile(input) {
  return parseSlice(fs.readFileSync(input));
}

// Align-root and crossfade splice modes are deliberately not implemented: the
// spec marks their math as unproven (SPEC §6.3, unknowns #2 and #3). These
// stubs fail closed so no caller can mistake them for a working operation.
function alignRootSplice() {
  throw new Error('align-root splice is not implemented: the spec marks its math as unproven (SPEC §6.3, unknown #2)');
}

function crossfadeSplice() {
  throw new Error('crossfade splice is not implemented: the spec marks its math as unproven (SPEC §6.3, unknown #3)');
}

module.exports = {
  MAGIC,
  alignRootSplice,
  crossfadeSplice,
  packSlice,
  parseSlice,
  parseSliceFile,
  rotationVectorToQuaternion,
  sliceRecord,
};
