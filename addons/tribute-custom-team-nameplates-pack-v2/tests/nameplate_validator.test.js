'use strict';
// Offline tests for the team nameplate BK2 validator and placement planner.
//   node --test addons/tribute-custom-team-nameplates-pack-v2/tests/*.test.js
// Real-data tests are gated on AURORA_ADDONS_INPUT (pack) and
// AURORA_2K26_EXTRACT (the ...\Root directory).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { parse } = require('../src/bk2_header');
const {
  EXPECTED_PROFILE, fnv1a64, slugify, validateNameplate, planPlacement, nextTeamId, patchBinder, BINDER_HASH_OFFSET,
} = require('../src/nameplate_placement');

const ADDONS = process.env.AURORA_ADDONS_INPUT;
const EXTRACT = process.env.AURORA_2K26_EXTRACT;
const PACK = ADDONS ? path.join(ADDONS, 'TRIBUTE - Custom Team Nameplates Pack v2',
  'TRIBUTE - Custom Team Nameplates Pack v2') : null;
const STOCK = EXTRACT ? path.join(EXTRACT, 'UI', 'Assets', 'movies', 'superstar_nameplates') : null;
const BINDERS = EXTRACT ? path.join(EXTRACT, 'UI', 'Projects', 'ShowAssets', 'superstar_nameplates') : null;
const havePack = Boolean(PACK && EXTRACT && fs.existsSync(PACK) && fs.existsSync(STOCK));
const haveStock = Boolean(EXTRACT && fs.existsSync(STOCK) && fs.existsSync(BINDERS));

function buildBk2(options = {}) {
  const frames = options.frames ?? 3;
  const width = options.width ?? 1920;
  const height = options.height ?? 1080;
  const fpsNum = options.fpsNum ?? 25;
  const fpsDen = options.fpsDen ?? 1;
  const revision = options.revision ?? 'n';
  const videoFlags = options.videoFlags ?? 0x00140010;
  const audio = options.audio ?? [];
  const payloadPerFrame = options.payloadPerFrame ?? 16;

  // 3 audio tables x 4 bytes per track (max decoded size, rate+flags, id).
  const audioBytes = audio.length * 12;
  const headerBytes = 44 + 4 + audioBytes;
  const indexBytes = (frames + 1) * 4;
  const payloadStart = headerBytes + indexBytes;
  const total = payloadStart + frames * payloadPerFrame;
  const buffer = Buffer.alloc(total);
  buffer.write('KB2' + revision, 0, 'latin1');
  buffer.writeUInt32LE(total - 8, 4);
  buffer.writeUInt32LE(frames, 8);
  buffer.writeUInt32LE(payloadPerFrame, 12);
  buffer.writeUInt32LE(frames, 16);
  buffer.writeUInt32LE(width, 20);
  buffer.writeUInt32LE(height, 24);
  buffer.writeUInt32LE(fpsNum, 28);
  buffer.writeUInt32LE(fpsDen, 32);
  buffer.writeUInt32LE(videoFlags, 36);
  buffer.writeUInt32LE(audio.length, 40);
  let at = 48;
  audio.forEach((track, i) => { buffer.writeUInt32LE(track.maxDecodedBytes ?? 1024, at + 4 * i); });
  at += 4 * audio.length;
  audio.forEach((track, i) => {
    buffer.writeUInt16LE(track.sampleRate ?? 48000, at + 4 * i);
    buffer.writeUInt16LE(track.flags ?? 0x7000, at + 4 * i + 2);
  });
  at += 4 * audio.length;
  audio.forEach((track, i) => { buffer.writeUInt32LE(track.id ?? i, at + 4 * i); });
  const indexStart = 48 + audioBytes;
  for (let i = 0; i < frames; i += 1) {
    const offset = payloadStart + i * payloadPerFrame;
    buffer.writeUInt32LE(i === 0 ? offset | 1 : offset, indexStart + 4 * i);
  }
  buffer.writeUInt32LE(total, indexStart + 4 * frames);
  for (let i = 0; i < frames * payloadPerFrame; i += 1) buffer[payloadStart + i] = i & 0xff;
  return buffer;
}

test('parses a synthetic Bink 2 container', () => {
  const result = parse(buildBk2({ frames: 4, payloadPerFrame: 32 }));
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.facts.frameCount, 4);
  assert.equal(result.facts.width, 1920);
  assert.equal(result.facts.fps, 25);
  assert.equal(result.facts.keyframes, 1);
  assert.equal(result.facts.headerBytes, result.facts.firstFrameAt);
});

test('rejects a non-Bink2 signature', () => {
  const buffer = Buffer.alloc(128);
  buffer.write('BIKi', 0, 'latin1');
  const result = parse(buffer);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.code === 'E_NOT_BINK2'));
});

test('rejects a truncated frame index', () => {
  const buffer = buildBk2({ frames: 4 });
  const result = parse(buffer.subarray(0, buffer.length - 12));
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.code === 'E_SIZE_FIELD' || error.code === 'E_TRUNCATED_INDEX'));
});

test('stock-like profile passes; pack-like profile warns outside strict mode', () => {
  const stockLike = buildBk2({
    frames: 6, revision: 'j', fpsNum: 30000, fpsDen: 1001, videoFlags: 0x00100012,
    audio: [{ sampleRate: 48000, flags: 0x7000 }],
  });
  const stockResult = validateNameplate(stockLike);
  assert.equal(stockResult.ok, true);
  assert.deepEqual(stockResult.warnings, []);

  const packLike = buildBk2({ frames: 6 });
  const lenient = validateNameplate(packLike);
  assert.equal(lenient.ok, true);
  const codes = lenient.warnings.map((warning) => warning.code);
  for (const code of ['E_FPS', 'E_REVISION', 'E_VIDEO_FLAGS', 'I_SILENT']) assert.ok(codes.includes(code), code);

  const strict = validateNameplate(packLike, { strict: true });
  assert.equal(strict.ok, false);
  for (const code of ['E_FPS', 'E_REVISION', 'E_VIDEO_FLAGS']) {
    assert.ok(strict.errors.some((error) => error.code === code), code);
  }
});

test('placement planner builds the video/binder pair and path hash', () => {
  const plan = planPlacement('Fatal Influence', 40097);
  assert.equal(plan.ok, true);
  assert.equal(plan.target.videoPath, 'UI/Assets/movies/superstar_nameplates/nameplate_40097_FATAL_INFLUENCE.bk2');
  assert.equal(plan.target.binderPath, 'UI/Projects/ShowAssets/superstar_nameplates/nameplate_40097_FATAL_INFLUENCE.jsfb');
  assert.equal(plan.binder.videoPathHash, '0x' + fnv1a64(plan.target.videoPath).toString(16).padStart(16, '0'));
  assert.equal(slugify('Dudley Boyz!'), 'DUDLEY_BOYZ');

  const missing = planPlacement('No Id', null);
  assert.equal(missing.ok, false);
  assert.ok(missing.errors.some((error) => error.code === 'E_TEAM_ID_REQUIRED'));

  // Legacy split id: binder 40097 points at the 10097 video.
  const legacy = planPlacement('Fatal Influence', 40097, { videoId: 10097 });
  assert.equal(legacy.target.videoPath, 'UI/Assets/movies/superstar_nameplates/nameplate_10097_FATAL_INFLUENCE.bk2');
  assert.equal(legacy.target.binderPath, 'UI/Projects/ShowAssets/superstar_nameplates/nameplate_40097_FATAL_INFLUENCE.jsfb');
  assert.ok(legacy.warnings.some((warning) => warning.code === 'I_VIDEO_ID_DIFFERS'));

  assert.equal(nextTeamId([40004, 40005, 40097, 40112]), 40113);
  assert.equal(nextTeamId([]), 40000);
});

test('patchBinder writes the video path hash into a Scre template', () => {
  const template = Buffer.alloc(1464);
  template.writeUInt32LE(24, 0); // FlatBuffer root offset
  template.write('Scre', 4, 'latin1');
  const videoPath = 'UI/Assets/movies/superstar_nameplates/nameplate_40097_FATAL_INFLUENCE.bk2';
  const patched = patchBinder(template, videoPath);
  assert.equal(patched.readBigUInt64LE(BINDER_HASH_OFFSET), fnv1a64(videoPath));
  assert.ok(patched.subarray(0, BINDER_HASH_OFFSET).equals(template.subarray(0, BINDER_HASH_OFFSET)),
    'only the hash slot may change');
  assert.throws(() => patchBinder(Buffer.from('nope'), videoPath), /binder template/i);
});

test('the real pack: eight valid containers, one bitrate outlier', { skip: !havePack }, () => {
  const names = fs.readdirSync(PACK).filter((name) => name.toLowerCase().endsWith('.bk2')).sort();
  assert.equal(names.length, 8);
  const facts = {};
  for (const name of names) {
    const result = validateNameplate(fs.readFileSync(path.join(PACK, name)));
    assert.equal(result.ok, true, `${name}: ${JSON.stringify(result.errors)}`);
    assert.equal(result.facts.width, 1920, name);
    assert.equal(result.facts.height, 1080, name);
    assert.equal(result.facts.fps, 25, name);
    assert.equal(result.facts.revision, 'n', name);
    assert.equal(result.facts.audioTrackCount, 0, name);
    assert.equal(result.facts.videoFlagsHex, '0x00140010', name);
    for (const code of ['E_FPS', 'E_REVISION', 'E_VIDEO_FLAGS', 'I_SILENT']) {
      assert.ok(result.warnings.some((warning) => warning.code === code), `${name}: ${code}`);
    }
    facts[name] = result.facts;
  }
  const dx = facts['DX_nameplate.bk2'];
  const hardy = facts['HardyBoyzTeamNameplate.bk2'];
  assert.equal(dx.frameCount, 151);
  assert.equal(dx.frameCount, hardy.frameCount);
  assert.equal(dx.width, hardy.width);
  assert.equal(dx.height, hardy.height);
  assert.equal(dx.fps, hardy.fps);
  assert.ok(dx.averageFrameBytes < hardy.averageFrameBytes / 2, 'DX is a bitrate/content outlier, not a format outlier');
});

test('the stock team nameplates match the recorded profile and binder hash', { skip: !haveStock }, () => {
  const samples = [
    'nameplate_40004_THE_USOS.bk2', 'nameplate_40005_KABUKI_WARRIORS.bk2',
    'nameplate_40049_JUDGMENT_DAY.bk2', 'nameplate_40079_BELLA_TWINS.bk2',
    'nameplate_10097_FATAL_INFLUENCE.bk2',
  ];
  for (const name of samples) {
    const result = validateNameplate(fs.readFileSync(path.join(STOCK, name)), { strict: true });
    assert.equal(result.ok, true, `${name}: ${JSON.stringify(result.errors)}`);
    assert.equal(result.facts.width, EXPECTED_PROFILE.width);
    assert.equal(result.facts.height, EXPECTED_PROFILE.height);
    assert.equal(result.facts.fpsNum, EXPECTED_PROFILE.fpsNum);
    assert.equal(result.facts.fpsDen, EXPECTED_PROFILE.fpsDen);
    assert.ok(EXPECTED_PROFILE.revisions.includes(result.facts.revision));
  }
  const pairs = [
    ['nameplate_40004_THE_USOS', 40004], ['nameplate_40005_KABUKI_WARRIORS', 40005],
    ['nameplate_40049_JUDGMENT_DAY', 40049], ['nameplate_40079_BELLA_TWINS', 40079],
    // Legacy split: binder 40097 carries the hash of the 10097 video.
    ['nameplate_40097_FATAL_INFLUENCE', 10097],
  ];
  for (const [binderName, videoId] of pairs) {
    const binder = fs.readFileSync(path.join(BINDERS, binderName + '.jsfb'));
    const slug = binderName.replace(/^nameplate_\d+_/, '');
    const videoPath = `UI/Assets/movies/superstar_nameplates/nameplate_${videoId}_${slug}.bk2`;
    assert.equal(binder.readBigUInt64LE(BINDER_HASH_OFFSET), fnv1a64(videoPath), binderName);
  }
});
