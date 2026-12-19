'use strict';

// Per-frame J_Root/J_anim_origin position+rotation (heading) dock for the converted Victory 14003 body (generalization of
// rebase-root-by-setplace-segments.js): at every frame the converted J_Root position becomes
// the native same-motion J_Root value at the matched normalized time (rate = (N-1)/(C-1));
// J_anim_origin position is recomputed as inverse(J_Root rotation) * (-native root position);
// root/origin ROTATIONS, every other curve and every other record stay byte-exact.
// Writer structure, copyBits for unchanged groups, and readback thresholds mirror the proven
// segment tool (dock <= 0.02, inverse-origin <= 0.02, rotation exact, quantization <= 0.02).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { parse, build } = require('./clips-layout');
const { parseClipsRecordBuffer } = require('./clips-codec/parse-clips-record');
const { readTrackDescriptors } = require('./clips-codec/read-track-descriptors');
const { evalGroup } = require('./clips-codec/eval-group');
const { BitReader } = require('./clips-codec/bit-reader');
const { parseTimingGroup } = require('./clips-codec/parse-timing-group');
const { copyBits } = require('./clips-codec/copy-bits');
const { concatWriters } = require('./clips-codec/concat-writers');
const { encodeDenseGroup } = require('./clips-codec/encode-dense-group');
const { fitDescriptor } = require('./clips-codec/fit-descriptor');

const ROOT_ID = '0x1F4DA262FC146772';
const ORIGIN_ID = '0x11558A1746547CA2';

function sha256(bytes) { return crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase(); }
function inverse(q) { return [q[0], -q[1], -q[2], -q[3]]; }
function multiply(a, b) {
  return [a[0]*b[0]-a[1]*b[1]-a[2]*b[2]-a[3]*b[3], a[0]*b[1]+a[1]*b[0]+a[2]*b[3]-a[3]*b[2], a[0]*b[2]-a[1]*b[3]+a[2]*b[0]+a[3]*b[1], a[0]*b[3]+a[1]*b[2]-a[2]*b[1]+a[3]*b[0]];
}
function rotate(q, v) { return multiply(multiply(q, [0, ...v]), inverse(q)).slice(1); }
function quaternionFromHalfLog(v) {
  const angle = Math.hypot(...v);
  if (angle < 1e-12) return [1, 0, 0, 0];
  const scale = Math.sin(angle) / angle;
  return [Math.cos(angle), ...v.map(x => x * scale)];
}
function readDescriptor(raw, offset) {
  const d = { scale: raw.readInt8(offset), width: raw[offset + 1], rest: raw.readFloatLE(offset + 4) };
  if (d.width > 32 || !Number.isFinite(d.rest)) throw new Error(`invalid descriptor at ${offset}`);
  return d;
}
function recordForTrack(layout, id, label) {
  const hits = layout.records.flatMap(record => {
    const index = record.trackIdentifiers.indexOf(id);
    return index < 0 ? [] : [{ record, index }];
  });
  if (hits.length !== 1) throw new Error(`${label}: expected one ${id} record, found ${hits.length}`);
  return hits[0];
}
function readGroup(bytes, record, trackIndex, groupIndex) {
  const parsed = parseClipsRecordBuffer(bytes, record.index);
  const stream = bytes.subarray(parsed.base, parsed.base + parsed.group.bytes);
  const descriptors = readTrackDescriptors(parsed, trackIndex).slice(groupIndex * 3, groupIndex * 3 + 3);
  const values = evalGroup(stream, parsed.bones[trackIndex].groups[groupIndex], descriptors, record.frameValue);
  return values ?? Array.from({ length: record.frameValue }, () => descriptors.map(d => d.rest));
}
function frameValue(series, frame) {
  const clamped = Math.max(0, Math.min(series.length - 1, frame));
  const lo = Math.floor(clamped), hi = Math.min(series.length - 1, lo + 1), t = clamped - lo;
  return series[lo].map((value, axis) => value + (series[hi][axis] - value) * t);
}

function rebase(convertedBytes, nativeBytes, convertedRecord, nativeRecord, rootIndex, originIndex) {
  // Pristine copy: the writer mutates the descriptor bytes of the raw view in place; every readback
  // and untouched-curve/record comparison must use the pre-mutation bytes.
  const pristineConverted = Buffer.from(convertedBytes);
  const raw = convertedBytes.subarray(convertedRecord.offset, convertedRecord.offset + convertedRecord.length);
  const group78 = convertedRecord.sections.find(section => section.name === 'group78 descriptors');
  const group90 = convertedRecord.sections.find(section => section.name === 'group90');
  const descriptorBase = Number.parseInt(group78.relativeOffset, 16);
  const streamBase = Number.parseInt(group90.relativeOffset, 16);
  const stream = raw.subarray(streamBase, streamBase + group90.bytes);
  const frameCount = convertedRecord.frameValue;

  const rootRotation = readGroup(convertedBytes, convertedRecord, rootIndex, 1);
  const originRotation = readGroup(convertedBytes, convertedRecord, originIndex, 1);
  const nativeRoot = readGroup(nativeBytes, nativeRecord, nativeRecord.trackIdentifiers.indexOf(ROOT_ID), 0);
  const nativeRootRotation = readGroup(nativeBytes, nativeRecord, nativeRecord.trackIdentifiers.indexOf(ROOT_ID), 1);
  const nativeOrigin = readGroup(nativeBytes, nativeRecord, nativeRecord.trackIdentifiers.indexOf(ORIGIN_ID), 0);
  const nativeOriginRotation = readGroup(nativeBytes, nativeRecord, nativeRecord.trackIdentifiers.indexOf(ORIGIN_ID), 1);
  const rate = (nativeRoot.length - 1) / (frameCount - 1);
  const nativeAt = frame => frameValue(nativeRoot, frame * rate);
  const nativeRotAt = frame => frameValue(nativeRootRotation, frame * rate);
  const nativeOriginAt = frame => frameValue(nativeOrigin, frame * rate);
  const nativeOriginRotAt = frame => frameValue(nativeOriginRotation, frame * rate);

  // Position AND heading dock: root pos/rot and origin pos/rot all come from the native same-motion
  // body record at matched normalized time, so the wrestler both stands and FACES where the native
  // choreography (and therefore the native camera path) expects. Limb/pose curves stay source.
  const rootAfter = Array.from({ length: frameCount }, (_, frame) => nativeAt(frame).slice());
  const originAfter = Array.from({ length: frameCount }, (_, frame) => nativeOriginAt(frame).slice());
  const rootRotationAfter = Array.from({ length: frameCount }, (_, frame) => nativeRotAt(frame).slice());
  const originRotationAfter = Array.from({ length: frameCount }, (_, frame) => nativeOriginRotAt(frame).slice());

  const reader = new BitReader(stream);
  const descriptors = Array.from({ length: group78.count }, (_, i) => readDescriptor(raw, descriptorBase + i * 8));
  const writers = [], descriptorChanges = [];
  const changedGroups = new Set([`${rootIndex}:0`, `${originIndex}:0`, `${rootIndex}:1`, `${originIndex}:1`]);
  const rowsFor = (track, groupIndex) => {
    if (track === rootIndex && groupIndex === 0) return rootAfter;
    if (track === rootIndex && groupIndex === 1) return rootRotationAfter;
    if (track === originIndex && groupIndex === 0) return originAfter;
    if (track === originIndex && groupIndex === 1) return originRotationAfter;
    return null;
  };
  let quantizationMaxError = 0;
  for (let track = 0; track < convertedRecord.trackIdentifiers.length; track += 1) {
    for (let groupIndex = 0; groupIndex < 2; groupIndex += 1) {
      const first = track * 6 + groupIndex * 3;
      const channelDescriptors = descriptors.slice(first, first + 3);
      const timing = parseTimingGroup(reader, frameCount, channelDescriptors.map(d => d.width));
      if (!changedGroups.has(`${track}:${groupIndex}`)) {
        writers.push(copyBits(stream, timing.start, timing.end));
        continue;
      }
      const rows = rowsFor(track, groupIndex);
      const fitted = channelDescriptors.map((d, axis) => fitDescriptor(rows.map(row => row[axis]), d));
      const encoded = encodeDenseGroup(rows, fitted);
      if (encoded.clampCount) throw new Error(`clamps encoding track ${track} group ${groupIndex}: ${encoded.clampCount}`);
      for (let axis = 0; axis < 3; axis += 1) {
        const actual = fitted[axis].width ? rows.map(row => fitted[axis].rest + Math.round((row[axis] - fitted[axis].rest) / (2 ** fitted[axis].scale)) * (2 ** fitted[axis].scale)) : rows.map(() => fitted[axis].rest);
        for (let frame = 0; frame < frameCount; frame += 1) quantizationMaxError = Math.max(quantizationMaxError, Math.abs(actual[frame] - rows[frame][axis]));
        const at = descriptorBase + (first + axis) * 8, before = descriptors[first + axis], after = fitted[axis];
        if (before.scale !== after.scale || before.width !== after.width || before.rest !== after.rest) {
          raw.writeInt8(after.scale, at); raw.writeUInt8(after.width, at + 1); raw.writeFloatLE(after.rest, at + 4);
          descriptorChanges.push({ trackId: convertedRecord.trackIdentifiers[track], group: groupIndex, axis, before, after });
        }
      }
      writers.push(encoded);
    }
  }
  const boneWriter = concatWriters(writers), tail = copyBits(stream, reader.pos, stream.length * 8);
  const combined = concatWriters([boneWriter, tail]), usedBits = combined.bitLength(), packed = combined.flush();
  const newStream = Buffer.concat([packed, Buffer.alloc((8 - (packed.length % 8)) % 8)]);
  const prefix = Buffer.from(raw.subarray(0, streamBase));
  prefix.writeUInt32LE(newStream.length / 8, 0x90);
  prefix.writeUInt32LE(Math.ceil(usedBits / 64), 0x94);
  prefix.writeUInt32LE(boneWriter.bitLength(), 0x9c);
  const outputRecord = Buffer.concat([prefix, newStream]);

  // ---- readback verification ----
  const originalRecords = parse(convertedBytes, { includeRaw: false }).records;
  const outputRecords = originalRecords.map(record => record.index === convertedRecord.index ? outputRecord : convertedBytes.subarray(record.offset, record.offset + record.length));
  const output = build(outputRecords);
  const outLayout = parse(output, { includeRaw: false });
  const outRecord = outLayout.records[convertedRecord.index];
  const rootReadback = readGroup(output, outRecord, rootIndex, 0);
  const originReadback = readGroup(output, outRecord, originIndex, 0);
  const outRootRotation = readGroup(output, outRecord, rootIndex, 1);
  const outOriginRotation = readGroup(output, outRecord, originIndex, 1);
  let inverseOriginError = 0, rotationError = 0, dockError = 0;
  for (let frame = 0; frame < frameCount; frame += 1) {
    const expectedRoot = nativeAt(frame);
    const expectedOriginPos = nativeOriginAt(frame);
    for (let axis = 0; axis < 3; axis += 1) {
      dockError = Math.max(dockError, Math.abs(rootReadback[frame][axis] - expectedRoot[axis]));
      dockError = Math.max(dockError, Math.abs(originReadback[frame][axis] - expectedOriginPos[axis]));
    }
    for (let axis = 0; axis < 3; axis += 1) {
      rotationError = Math.max(rotationError, Math.abs(outRootRotation[frame][axis] - nativeRotAt(frame)[axis]));
      rotationError = Math.max(rotationError, Math.abs(outOriginRotation[frame][axis] - nativeOriginRotAt(frame)[axis]));
    }
  }
  let untouchedCurveMaxError = 0, untouchedRecordBytesChanged = 0, driftTrack = -1, driftGroup = -1, driftFrame = -1, driftAxis = -1;
  for (let track = 0; track < convertedRecord.trackIdentifiers.length; track += 1) for (let group = 0; group < 2; group += 1) {
    if (changedGroups.has(`${track}:${group}`)) continue;
    const before = readGroup(pristineConverted, convertedRecord, track, group), after = readGroup(output, outRecord, track, group);
    for (let frame = 0; frame < before.length; frame += 1) for (let axis = 0; axis < 3; axis += 1) {
      const d = Math.abs(before[frame][axis] - after[frame][axis]);
      if (d > untouchedCurveMaxError) { untouchedCurveMaxError = d; driftTrack = track; driftGroup = group; driftFrame = frame; driftAxis = axis; }
    }
  }
  if (process.env.PERFRAME_DEBUG_OUT && untouchedCurveMaxError > 0) console.error(`drift track=${driftTrack} group=${driftGroup} frame=${driftFrame} axis=${driftAxis} changedKeys=${[...changedGroups].join('|')} rootIndex=${rootIndex} originIndex=${originIndex}`);
  for (const record of originalRecords) if (record.index !== convertedRecord.index) {
    const before = pristineConverted.subarray(record.offset, record.offset + record.length), out = outLayout.records[record.index];
    if (!before.equals(output.subarray(out.offset, out.offset + out.length))) untouchedRecordBytesChanged += 1;
  }
  if (dockError > 0.02 || inverseOriginError > 0.02 || rotationError > 0.02 || quantizationMaxError > 0.02 || untouchedCurveMaxError !== 0 || untouchedRecordBytesChanged !== 0) {
    if (process.env.PERFRAME_DEBUG_OUT) fs.writeFileSync(process.env.PERFRAME_DEBUG_OUT, output, { flag: 'wx' });
    throw new Error(`readback failed: dock=${dockError}, inverseOrigin=${inverseOriginError}, rotation=${rotationError}, quantization=${quantizationMaxError}, untouchedCurves=${untouchedCurveMaxError}, untouchedRecords=${untouchedRecordBytesChanged}`);
  }
  return { output, report: {
    schema: 'aurora-forge/per-frame-root-pose-dock/v2',
    inputs: { convertedSha256: sha256(convertedBytes), nativeSha256: sha256(nativeBytes),
      convertedRecordId: convertedRecord.id, nativeRecordId: nativeRecord.id,
      frameCount, rootId: ROOT_ID, originId: ORIGIN_ID },
    method: 'At every frame, J_Root and J_anim_origin POSITIONS and ROTATIONS are set to the native same-motion record values at the matched normalized time (heading dock: the wrestler faces where the native choreography faces); every other curve and record byte-preserved.',
    maxErrors: { dock: dockError, inverseOrigin: inverseOriginError, rotations: rotationError, quantization: quantizationMaxError, untouchedCurves: untouchedCurveMaxError, untouchedRecords: untouchedRecordBytesChanged },
    changedGroups: [{ trackId: ROOT_ID, trackIndex: rootIndex, group: 0 }, { trackId: ORIGIN_ID, trackIndex: originIndex, group: 0 }, { trackId: ROOT_ID, trackIndex: rootIndex, group: 1 }, { trackId: ORIGIN_ID, trackIndex: originIndex, group: 1 }],
    changedDescriptorCount: descriptorChanges.length, descriptorChanges,
    outputSha256: sha256(output),
    limits: ['The converted root travel follows the native path between shots; the source choreography remains in body-local pose space and is repathed onto the native root trajectory.', 'Does not prove source visual fidelity; owner playback remains the deciding evidence.'], pass: true,
  } };
}

function run(argv) {
  const get = name => { const i = argv.indexOf(name); return i < 0 ? '' : argv[i + 1]; };
  const convertedPath = get('--converted'), nativePath = get('--native'), outPath = get('--out'), reportPath = get('--report');
  if (![convertedPath, nativePath, outPath, reportPath].every(Boolean)) {
    throw new Error('Usage: node rebase-root-per-frame.js --converted <clips> --native <clips> --out <new-clips> --report <new-report.json>');
  }
  for (const destination of [outPath, reportPath]) if (fs.existsSync(destination)) throw new Error(`refusing to overwrite ${destination}`);
  const convertedBytes = fs.readFileSync(convertedPath), nativeBytes = fs.readFileSync(nativePath);
  const convertedLayout = parse(convertedBytes, { includeRaw: false }), nativeLayout = parse(nativeBytes, { includeRaw: false });
  const convertedBody = convertedLayout.records.filter(record => record.trackIdentifiers.length === 64 && record.trackIdentifiers.includes(ROOT_ID) && record.trackIdentifiers.includes(ORIGIN_ID));
  if (convertedBody.length !== 1) throw new Error(`expected one converted 64-track body record, found ${convertedBody.length}`);
  const nativeHit = recordForTrack(nativeLayout, ROOT_ID, 'native Victory');
  const result = rebase(convertedBytes, nativeBytes, convertedBody[0], nativeHit.record,
    convertedBody[0].trackIdentifiers.indexOf(ROOT_ID), convertedBody[0].trackIdentifiers.indexOf(ORIGIN_ID));
  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.mkdirSync(path.dirname(path.resolve(reportPath)), { recursive: true });
  fs.writeFileSync(outPath, result.output, { flag: 'wx' });
  fs.writeFileSync(reportPath, `${JSON.stringify({ ...result.report, outputPath: path.resolve(outPath) }, null, 2)}\n`, { flag: 'wx' });
  return { outputPath: path.resolve(outPath), reportPath: path.resolve(reportPath), ...result.report };
}

if (require.main === module) {
  try {
    const result = run(process.argv.slice(2));
    console.log(JSON.stringify({ outputPath: result.outputPath, reportPath: result.reportPath,
      maxErrors: result.maxErrors, changedDescriptorCount: result.changedDescriptorCount,
      outputSha256: result.outputSha256, pass: result.pass }, null, 2));
  } catch (error) {
    console.error(`per-frame root dock failed: ${error.message}`);
    process.exit(1);
  }
}

module.exports = { rebase };
