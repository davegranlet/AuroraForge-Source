'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function createClipsEditorService(options) {
  const appRoot = path.resolve(options.appRoot);
  const bundledToolPath = options.bundledToolPath;

  function firstExisting(candidates) {
    return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || candidates[0];
  }

  function toolsDir() {
    return firstExisting([
      path.join(appRoot, '..', '..', 'animation', 'tools'),
      bundledToolPath('entry-studio', 'tools'),
      bundledToolPath('sl', 'animation', 'tools')
    ]);
  }

  let toolCache = null;
  let layoutCache = null;
  function clipsTool() {
    if (!toolCache) toolCache = require(path.join(toolsDir(), 'clips-tool.js'));
    return toolCache;
  }
  function clipsLayout() {
    if (!layoutCache) layoutCache = require(path.join(toolsDir(), 'clips-layout.js'));
    return layoutCache;
  }

  function regularFile(file, label, extensions) {
    const resolved = path.resolve(String(file || ''));
    const stat = fs.lstatSync(resolved);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`${label} must be a regular file`);
    if (extensions && !extensions.includes(path.extname(resolved).toLowerCase())) {
      throw new Error(`${label} must use ${extensions.join(' or ')}`);
    }
    return resolved;
  }

  function writeNewVerified(target, bytes, verify) {
    const directory = path.dirname(target);
    if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) throw new Error('Output folder does not exist');
    const temporary = path.join(directory, `.${path.basename(target)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
    try {
      fs.writeFileSync(temporary, bytes, { flag: 'wx' });
      const verified = verify(temporary);
      // A same-directory hard link atomically creates the destination and
      // refuses to overwrite a file created by another process.
      fs.linkSync(temporary, target);
      fs.unlinkSync(temporary);
      return verified;
    } finally {
      if (fs.existsSync(temporary)) fs.rmSync(temporary, { force: true });
    }
  }

  function compactRecord(record) {
    return {
      index: record.index,
      id: String(record.id),
      bytes: record.length,
      fps: record.fps,
      frameValue: record.frameValue,
      trackCount: record.trackIdentifiers.length,
      group78Count: record.sections.find((section) => section.name === 'group78 descriptors').count,
      group90Count: record.group90Profile.count,
      sha256: record.sha256
    };
  }

  function inspectFile(file) {
    const input = regularFile(file, 'CLIPS input', ['.clips']);
    return clipsTool().list(input);
  }

  function normalizeUint64(value) {
    const text = String(value || '').trim();
    if (!/^(?:0x[0-9a-f]{1,16}|[0-9]{1,20})$/i.test(text)) return null;
    const parsed = BigInt(text);
    if (parsed < 0n || parsed > 0xffffffffffffffffn) return null;
    return `0x${parsed.toString(16).toUpperCase().padStart(16, '0')}`;
  }

  function search(file, query) {
    const input = regularFile(file, 'CLIPS input', ['.clips']);
    const text = String(query || '').trim();
    if (!text) throw new Error('Enter a record index or unsigned 64-bit record/bone ID');
    const normalizedId = normalizeUint64(text);
    const numericIndex = /^\d+$/.test(text) && Number(text) <= Number.MAX_SAFE_INTEGER ? Number(text) : null;
    const report = clipsLayout().parseFile(input, { includeRaw: false });
    const matches = [];
    for (const record of report.records) {
      const reasons = [];
      if (numericIndex === record.index) reasons.push('record-index');
      if (normalizedId && record.id === normalizedId) reasons.push('record-id');
      if (normalizedId && record.trackIdentifiers.includes(normalizedId)) reasons.push('track-id');
      if (reasons.length) matches.push({ ...compactRecord(record), matchedOn: reasons });
    }
    return {
      schema: 'aurora-forge-clips-search/v1',
      input,
      query: text,
      normalizedId,
      matches
    };
  }

  function exportRecord(file, recordIndex, output) {
    const input = regularFile(file, 'CLIPS input', ['.clips']);
    const index = Number(recordIndex);
    if (!Number.isSafeInteger(index) || index < 0) throw new Error('Record index must be a non-negative integer');
    const target = path.resolve(String(output || ''));
    if (target === input) throw new Error('Record export must not overwrite the input container');
    return clipsTool().extract(input, index, target);
  }

  function replaceRecord(file, recordIndex, replacementFile, output) {
    const input = regularFile(file, 'CLIPS input', ['.clips']);
    const replacement = regularFile(replacementFile, 'Replacement record', ['.clip']);
    const index = Number(recordIndex);
    if (!Number.isSafeInteger(index) || index < 0) throw new Error('Record index must be a non-negative integer');
    const target = path.resolve(String(output || ''));
    if (target === input || target === replacement) throw new Error('Replacement output must be a separate new file');

    const before = clipsLayout().parseFile(input, { includeRaw: false });
    const result = clipsTool().inject(input, index, replacement, target);
    const after = clipsLayout().parseFile(target, { includeRaw: false });
    if (before.records.length !== after.records.length) throw new Error('Replacement changed the record count');
    const changed = [];
    for (let recordIndex = 0; recordIndex < before.records.length; recordIndex += 1) {
      const left = before.records[recordIndex];
      const right = after.records[recordIndex];
      if (left.id !== right.id) throw new Error(`Replacement changed record ${recordIndex} identity`);
      if (left.sha256 !== right.sha256) changed.push(recordIndex);
    }
    if (changed.length !== 1 || changed[0] !== index) {
      throw new Error(`Replacement changed unexpected records: ${changed.join(', ') || 'none'}`);
    }
    return {
      ...result,
      proof: {
        sourceRecords: before.records.length,
        outputRecords: after.records.length,
        changedRecordIndexes: changed,
        nonTargetRecordsByteIdentical: true,
        sourceSha256: before.sha256,
        outputSha256: after.sha256
      }
    };
  }

  function retimeRecord(file, recordIndex, targetFrames, output, requestedRange = {}) {
    requestedRange = requestedRange || {};
    const input = regularFile(file, 'CLIPS input', ['.clips']);
    const index = Number(recordIndex);
    const frames = Number(targetFrames);
    if (!Number.isSafeInteger(index) || index < 0) throw new Error('Record index must be a non-negative integer');
    if (!Number.isSafeInteger(frames) || frames < 2 || frames > 100000) throw new Error('Target frame count must be between 2 and 100,000');
    const target = path.resolve(String(output || ''));
    if (target === input || path.extname(target).toLowerCase() !== '.clips') throw new Error('Retime output must be a separate .clips file');
    if (fs.existsSync(target)) throw new Error('Retime output already exists; choose a new filename');

    const layout = clipsLayout();
    const beforeBuffer = fs.readFileSync(input);
    const before = layout.parse(beforeBuffer, { includeRaw: false });
    const sourceRecord = before.records[index];
    if (!sourceRecord) throw new Error('Selected record does not exist');
    const frameRange = {
      startFrame: requestedRange.startFrame == null ? 0 : Number(requestedRange.startFrame),
      endFrame: requestedRange.endFrame == null ? sourceRecord.frameValue - 1 : Number(requestedRange.endFrame),
    };
    if (!Number.isSafeInteger(frameRange.startFrame) || !Number.isSafeInteger(frameRange.endFrame)
      || frameRange.startFrame < 0 || frameRange.endFrame >= sourceRecord.frameValue
      || frameRange.endFrame - frameRange.startFrame + 1 < 2) {
      throw new Error(`Source frame slice must contain at least two frames within 0..${sourceRecord.frameValue - 1}`);
    }
    if (frameRange.startFrame === 0 && frameRange.endFrame === sourceRecord.frameValue - 1 && sourceRecord.frameValue === frames) {
      throw new Error('Selected record already has that frame count and the full source range is selected');
    }

    const retimer = require(path.join(toolsDir(), 'clips-codec', 'retime-clips-records.js'));
    const result = retimer.retimeClips(beforeBuffer, frames, [index], { frameRange });
    const after = layout.parse(result.output, { includeRaw: false });
    if (after.records.length !== before.records.length) throw new Error('Retime changed the record count');
    const changed = [];
    for (let at = 0; at < before.records.length; at += 1) {
      const left = before.records[at];
      const right = after.records[at];
      if (left.id !== right.id) throw new Error(`Retime changed record ${at} identity`);
      if (left.trackIdentifiers.join(',') !== right.trackIdentifiers.join(',')) throw new Error(`Retime changed record ${at} track IDs`);
      if (left.sha256 !== right.sha256) changed.push(at);
      if (at !== index) {
        const oldBytes = beforeBuffer.subarray(left.offset, left.offset + left.length);
        const newBytes = result.output.subarray(right.offset, right.offset + right.length);
        if (!oldBytes.equals(newBytes)) throw new Error(`Retime changed non-selected record ${at}`);
      }
    }
    if (changed.length !== 1 || changed[0] !== index) throw new Error(`Retime changed unexpected records: ${changed.join(', ') || 'none'}`);
    if (after.records[index].frameValue !== frames) throw new Error('Saved retimed record has an unexpected frame count');

    const saved = writeNewVerified(target, result.output, (temporary) => {
      const reopened = layout.parseFile(temporary, { includeRaw: false });
      if (reopened.sha256 !== after.sha256) throw new Error('Saved output bytes differ from the verified retime result');
      return reopened;
    });
    return {
      output: target,
      bytes: result.output.length,
      report: result.reports[0],
      proof: {
        selectedRecordIndex: index,
        sourceFrames: sourceRecord.frameValue,
        sourceStartFrame: frameRange.startFrame,
        sourceEndFrame: frameRange.endFrame,
        sourceSliceFrames: frameRange.endFrame - frameRange.startFrame + 1,
        outputFrames: saved.records[index].frameValue,
        changedRecordIndexes: changed,
        nonTargetRecordsByteIdentical: true,
        sourceSha256: before.sha256,
        outputSha256: saved.sha256,
      },
    };
  }

  function inspectFrame(file, recordIndex, frameIndex) {
    const input = regularFile(file, 'CLIPS input', ['.clips']);
    const index = Number(recordIndex);
    const frame = Number(frameIndex);
    if (!Number.isSafeInteger(index) || index < 0) throw new Error('Record index must be a non-negative integer');
    if (!Number.isSafeInteger(frame) || frame < 0) throw new Error('Frame index must be a non-negative integer');
    const buffer = fs.readFileSync(input);
    const retimer = require(path.join(toolsDir(), 'clips-codec', 'retime-clips-records.js'));
    return { input, ...retimer.inspectRecordFrame(buffer, index, frame) };
  }

  function exportSlice(file, recordIndex, startFrame, endFrame, output) {
    const input = regularFile(file, 'CLIPS input', ['.clips']);
    const index = Number(recordIndex);
    const start = Number(startFrame);
    const end = Number(endFrame);
    if (!Number.isSafeInteger(index) || index < 0) throw new Error('Record index must be a non-negative integer');
    const target = path.resolve(String(output || ''));
    if (target === input || path.extname(target).toLowerCase() !== '.clips') throw new Error('Slice output must be a separate .clips file');
    if (fs.existsSync(target)) throw new Error('Slice output already exists; choose a new filename');
    const layout = clipsLayout();
    const beforeBuffer = fs.readFileSync(input);
    const before = layout.parse(beforeBuffer, { includeRaw: false });
    const sourceRecord = before.records[index];
    if (!sourceRecord) throw new Error('Selected record does not exist');
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end >= sourceRecord.frameValue || end - start + 1 < 2) {
      throw new Error(`Source frame slice must contain at least two frames within 0..${sourceRecord.frameValue - 1}`);
    }
    const frames = end - start + 1;
    const retimer = require(path.join(toolsDir(), 'clips-codec', 'retime-clips-records.js'));
    const retimed = retimer.retimeClips(beforeBuffer, frames, [index], { frameRange: { startFrame: start, endFrame: end } });
    const retimedLayout = layout.parse(retimed.output, { includeRaw: false });
    const sliced = retimedLayout.records[index];
    const singleRecord = layout.build([retimed.output.subarray(sliced.offset, sliced.offset + sliced.length)]);
    const saved = writeNewVerified(target, singleRecord, (temporary) => {
      const reopened = layout.parseFile(temporary, { includeRaw: false });
      if (reopened.records.length !== 1 || reopened.records[0].id !== sourceRecord.id || reopened.records[0].frameValue !== frames) {
        throw new Error('Saved slice verification failed');
      }
      if (!fs.readFileSync(input).equals(beforeBuffer)) throw new Error('Source CLIPS container changed while exporting a slice');
      return reopened;
    });
    return {
      output: target,
      bytes: singleRecord.length,
      proof: {
        sourceRecordIndex: index,
        recordId: sourceRecord.id,
        sourceFrames: sourceRecord.frameValue,
        startFrame: start,
        endFrame: end,
        sliceFrames: frames,
        oneRecordSlice: true,
        sourceSha256: before.sha256,
        sliceSha256: saved.sha256,
        sourceUntouched: true,
      },
    };
  }

  function spliceRecord(file, recordIndex, sliceFiles, insertionFrame, output) {
    const input = regularFile(file, 'Target CLIPS container', ['.clips']);
    const sliceInputs = (Array.isArray(sliceFiles) ? sliceFiles : [sliceFiles])
      .map((sliceFile) => regularFile(sliceFile, 'CLIPS slice', ['.clips']));
    if (sliceInputs.length === 0 || sliceInputs.length > 128) throw new Error('Choose between 1 and 128 CLIPS slices');
    const index = Number(recordIndex);
    const insertAt = Number(insertionFrame);
    if (!Number.isSafeInteger(index) || index < 0) throw new Error('Record index must be a non-negative integer');
    const target = path.resolve(String(output || ''));
    if (target === input || sliceInputs.includes(target) || path.extname(target).toLowerCase() !== '.clips') {
      throw new Error('Splice output must be a separate .clips file');
    }
    if (fs.existsSync(target)) throw new Error('Splice output already exists; choose a new filename');
    const layout = clipsLayout();
    const beforeBuffer = fs.readFileSync(input);
    const before = layout.parse(beforeBuffer, { includeRaw: false });
    if (!before.records[index]) throw new Error('Selected target record does not exist');
    const retimer = require(path.join(toolsDir(), 'clips-codec', 'retime-clips-records.js'));
    let outputBuffer = beforeBuffer;
    let nextInsertionFrame = insertAt;
    const sliceProofs = [];
    const sliceBuffers = [];
    const reports = [];
    for (const sliceInput of sliceInputs) {
      const sliceBuffer = fs.readFileSync(sliceInput);
      const sliced = layout.parse(sliceBuffer, { includeRaw: false });
      if (sliced.records.length !== 1) throw new Error('Choose one-record Aurora .clips slices exported by this editor');
      const result = retimer.spliceClips(outputBuffer, index, sliceBuffer, 0, nextInsertionFrame);
      outputBuffer = result.output;
      reports.push(result.report);
      sliceBuffers.push(sliceBuffer);
      sliceProofs.push({ path: sliceInput, bytes: sliceBuffer.length, sha256: sliced.sha256, frames: sliced.records[0].frameValue });
      nextInsertionFrame += sliced.records[0].frameValue;
    }
    const after = layout.parse(outputBuffer, { includeRaw: false });
    const changed = [];
    for (let at = 0; at < before.records.length; at += 1) {
      const left = before.records[at];
      const right = after.records[at];
      if (left.id !== right.id) throw new Error(`Splice changed record ${at} identity`);
      if (left.sha256 !== right.sha256) changed.push(at);
      if (at !== index && !beforeBuffer.subarray(left.offset, left.offset + left.length)
        .equals(outputBuffer.subarray(right.offset, right.offset + right.length))) {
        throw new Error(`Splice changed non-target record ${at}`);
      }
    }
    if (changed.length !== 1 || changed[0] !== index) throw new Error('Splice did not change exactly the selected record');
    const saved = writeNewVerified(target, outputBuffer, (temporary) => {
      const reopened = layout.parseFile(temporary, { includeRaw: false });
      if (reopened.sha256 !== after.sha256) throw new Error('Saved splice output differs from verified bytes');
      if (!fs.readFileSync(input).equals(beforeBuffer)
        || sliceInputs.some((sliceInput, sliceIndex) => !fs.readFileSync(sliceInput).equals(sliceBuffers[sliceIndex]))) {
        throw new Error('Target or slice source changed while splicing');
      }
      return reopened;
    });
    return {
      output: target,
      bytes: outputBuffer.length,
      reports,
      proof: {
        selectedRecordIndex: index,
        changedRecordIndexes: changed,
        targetFrames: before.records[index].frameValue,
        slices: sliceProofs,
        insertedFrames: sliceProofs.reduce((sum, item) => sum + item.frames, 0),
        outputFrames: saved.records[index].frameValue,
        insertionFrame: insertAt,
        nonTargetRecordsByteIdentical: true,
        sourceSha256: before.sha256,
        outputSha256: saved.sha256,
      },
    };
  }

  // Every 64-bit Group90 field of a record, one row per entry, so the screen can address
  // any of them instead of only counting them.
  function inspectGroup90(file, recordIndex, offset, limit) {
    const input = regularFile(file, 'CLIPS input', ['.clips']);
    const index = Number(recordIndex);
    if (!Number.isSafeInteger(index) || index < 0) throw new Error('Record index must be a non-negative integer');
    return { input, ...clipsTool().group90Entries(input, index, offset, limit) };
  }

  function writeGroup90(payload) {
    const request = payload || {};
    const input = regularFile(request.file, 'CLIPS input', ['.clips']);
    const index = Number(request.recordIndex);
    const entry = Number(request.entryIndex);
    if (!Number.isSafeInteger(index) || index < 0) throw new Error('Record index must be a non-negative integer');
    if (!Number.isSafeInteger(entry) || entry < 0) throw new Error('Group90 entry index must be a non-negative integer');
    const raw = String(request.value === undefined ? '' : request.value).trim();
    if (!/^(0x[0-9a-f]{1,16}|[0-9]{1,20})$/i.test(raw)) throw new Error('Enter a uint64 as decimal or 0x-prefixed hexadecimal.');
    const target = path.resolve(String(request.output || ''));
    if (!request.output || path.extname(target).toLowerCase() !== '.clips') throw new Error('Group90 output must be a .clips file');
    if (target === input) throw new Error('Choose a separate output file; the source is never overwritten');
    if (fs.existsSync(target)) throw new Error('Output already exists; choose a new filename');
    const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
    const before = sha(input);
    const result = clipsTool().patchGroup90(input, index, entry, raw, target);
    const readBack = clipsTool().group90Entries(target, index, entry, 1);
    const row = readBack.rows[0] || null;
    const wanted = (BigInt(raw) & ((1n << 64n) - 1n)).toString();
    const readBackMatches = Boolean(row && row.index === entry && row.decimal === wanted);
    return {
      ok: true,
      input,
      output: target,
      recordIndex: index,
      entryIndex: entry,
      before: result.patch.before,
      after: result.patch.after,
      readBack: row,
      readBackMatches,
      originalUnchanged: sha(input) === before,
      bytes: result.bytes,
      limits: result.limits
    };
  }

  return { inspectFile, search, exportRecord, replaceRecord, retimeRecord, inspectFrame, inspectGroup90, writeGroup90, exportSlice, spliceRecord };
}

module.exports = { createClipsEditorService };
