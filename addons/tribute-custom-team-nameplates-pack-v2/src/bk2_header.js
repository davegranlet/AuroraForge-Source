'use strict';
// Aurora Forge — read-only Bink 2 (BK2) container header reader.
//
// This reads only the documented container fields; it does not decode video or
// audio, and it never writes a file. Layout follows the public Bink container
// description (wiki.multimedia.cx / FFmpeg bink demuxer):
//
//   0x00  char[4]  'KB2' + revision letter
//   0x04  u32      file size minus 8
//   0x08  u32      frame count
//   0x0C  u32      largest frame size
//   0x10  u32      frame count again
//   0x14  u32      width
//   0x18  u32      height
//   0x1C  u32      fps dividend
//   0x20  u32      fps divisor
//   0x24  u32      video flags
//   0x28  u32      audio track count
//   (Bink 2)       +4 unknown field
//   audio tracks   u32 max decoded size (per track), then {u16 rate,u16 flags},
//                  then u32 track id
//   frame index    (frameCount + 1) * u32 absolute offset; bit 0 = keyframe
//
// A frame's payload is (u32 audio length + samples) per track then video data.
// The last index entry is the file-end sentinel.

const SIGNATURE = 'KB2';
const MAX_FRAMES = 1000000;
const MAX_DIMENSION = 32768;
const MAX_AUDIO_TRACKS = 256;

function u16(buffer, offset) { return buffer.readUInt16LE(offset); }
function u32(buffer, offset) { return buffer.readUInt32LE(offset); }

function parse(buffer) {
  if (!Buffer.isBuffer(buffer)) throw new TypeError('bk2: expected a Buffer');
  const errors = [];
  const fail = (code, message) => errors.push({ code, message });

  if (buffer.length < 44) {
    return { ok: false, errors: [{ code: 'E_TRUNCATED_HEADER', message: `need 44 bytes, have ${buffer.length}` }] };
  }
  const signature = buffer.toString('latin1', 0, 4);
  if (signature.slice(0, 3) !== SIGNATURE) {
    return { ok: false, errors: [{ code: 'E_NOT_BINK2', message: `signature ${JSON.stringify(signature)}` }] };
  }
  const revision = signature[3];

  const sizeField = u32(buffer, 4);
  const declaredBytes = sizeField + 8;
  const frameCount = u32(buffer, 8);
  const largestFrame = u32(buffer, 12);
  const frameCountAgain = u32(buffer, 16);
  const width = u32(buffer, 20);
  const height = u32(buffer, 24);
  const fpsNum = u32(buffer, 28);
  const fpsDen = u32(buffer, 32);
  const videoFlags = u32(buffer, 36);
  const audioTrackCount = u32(buffer, 40);

  if (declaredBytes !== buffer.length) {
    fail('E_SIZE_FIELD', `size field ${declaredBytes} != actual ${buffer.length}`);
  }
  if (frameCount < 1 || frameCount > MAX_FRAMES) fail('E_FRAME_COUNT', `frame count ${frameCount}`);
  if (frameCountAgain !== frameCount) fail('E_FRAME_COUNT_MISMATCH', `${frameCount} != ${frameCountAgain}`);
  if (width < 1 || height < 1 || width > MAX_DIMENSION || height > MAX_DIMENSION) {
    fail('E_DIMENSIONS', `${width}x${height}`);
  }
  if (fpsNum < 1 || fpsDen < 1) fail('E_FPS', `${fpsNum}/${fpsDen}`);
  if (audioTrackCount > MAX_AUDIO_TRACKS) fail('E_AUDIO_TRACKS', `count ${audioTrackCount}`);

  let offset = 44 + 4; // Bink 2 always has the extra unknown field.
  const audio = [];
  if (audioTrackCount > 0) {
    const maxDecodedAt = offset;
    offset += 4 * audioTrackCount;
    for (let i = 0; i < audioTrackCount; i += 1) {
      const at = offset + 4 * i;
      if (at + 4 > buffer.length) { fail('E_TRUNCATED_AUDIO', `track ${i}`); break; }
      const rate = u16(buffer, at);
      const flags = u16(buffer, at + 2);
      audio.push({
        index: i,
        maxDecodedBytes: u32(buffer, maxDecodedAt + 4 * i),
        sampleRate: rate,
        flags,
        channels: flags & 0x2000 ? 2 : 1,
        codec: flags & 0x1000 ? 'dct' : 'rdft',
        bits16: (flags & 0x4000) !== 0,
      });
    }
    offset += 4 * audioTrackCount;
    // Track id table (opaque) is part of the header.
    offset += 4 * audioTrackCount;
  }

  const indexStart = offset;
  const indexEntries = frameCount + 1;
  const indexBytes = indexEntries * 4;
  if (indexStart + indexBytes > buffer.length) {
    fail('E_TRUNCATED_INDEX', `index ${indexBytes} B at ${indexStart} exceeds ${buffer.length}`);
    return { ok: false, errors, facts: { signature, revision, frameCount, width, height } };
  }
  const offsets = new Array(indexEntries);
  for (let i = 0; i < indexEntries; i += 1) offsets[i] = u32(buffer, indexStart + 4 * i);

  const positions = [];
  let keyframes = 0;
  for (let i = 0; i < frameCount; i += 1) {
    const raw = offsets[i];
    const position = raw & ~1;
    if (raw & 1) keyframes += 1;
    positions.push(position);
    if (i > 0 && position <= positions[i - 1]) {
      fail('E_FRAME_ORDER', `frame ${i} offset ${position} <= ${positions[i - 1]}`);
      break;
    }
  }
  const headerEnd = indexStart + indexBytes;
  const firstFrameAt = positions[0];
  const sentinel = offsets[frameCount] & ~1;

  if (firstFrameAt !== headerEnd) {
    fail('E_FIRST_FRAME', `first frame ${firstFrameAt} != header end ${headerEnd}`);
  }
  if (sentinel !== buffer.length) {
    fail('E_SENTINEL', `sentinel ${sentinel} != file length ${buffer.length}`);
  }
  if (largestFrame > buffer.length) fail('E_LARGEST_FRAME', `${largestFrame} > ${buffer.length}`);

  const duration = frameCount / (fpsNum / fpsDen);
  return {
    ok: errors.length === 0,
    errors,
    facts: {
      signature,
      revision,
      declaredBytes,
      frameCount,
      frameCountAgain,
      largestFrame,
      width,
      height,
      fpsNum,
      fpsDen,
      fps: fpsNum / fpsDen,
      durationSeconds: Number(duration.toFixed(3)),
      videoFlags,
      videoFlagsHex: '0x' + videoFlags.toString(16).padStart(8, '0'),
      hasAlphaFlag: (videoFlags & 0x00100000) !== 0,
      audioTrackCount,
      audio,
      headerBytes: headerEnd,
      firstFrameAt,
      sentinel,
      keyframes,
      averageFrameBytes: Math.round((buffer.length - headerEnd) / frameCount),
    },
  };
}

module.exports = { parse, SIGNATURE, MAX_FRAMES, MAX_DIMENSION, MAX_AUDIO_TRACKS };
