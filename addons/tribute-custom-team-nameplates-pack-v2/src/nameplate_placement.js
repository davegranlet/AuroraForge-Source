'use strict';
// Aurora Forge — team nameplate placement planner and BK2 compatibility gate.
//
// Container facts come from ./bk2_header. This module adds the placement
// contract observed in the shipped 2K26 data:
//
//   video   UI/Assets/movies/superstar_nameplates/nameplate_<id>_<NAME>.bk2
//   binder  UI/Projects/ShowAssets/superstar_nameplates/nameplate_<id>_<NAME>.jsfb
//
// The binder is a ~1.4 KB "Scre" show asset whose u64 at 0x380 is
// FNV-1a64(lowercased full path of the video). Audit of the 142 stock binders:
// 133 resolve to a video in superstar_nameplates (127 share the basename, 6 use
// a legacy id/name), 9 reference something outside that folder. The hash is
// authoritative; the basename is only a convention.
//
// <id> is a superstar id (10xxx) or a team id (40000+). For teams the id is
// carried by Stable/TeamsTable.jsfb; current stock ids include 40005, 40006,
// 40010, 40049, 40088, 40092, 40102, 40103, 40104 and 40112.
//
// Nothing here encodes video. Users supply their own Bink-encoded .bk2.

const { parse } = require('./bk2_header');

const VIDEO_DIR = 'UI/Assets/movies/superstar_nameplates';
const BINDER_DIR = 'UI/Projects/ShowAssets/superstar_nameplates';
const BINDER_HASH_OFFSET = 0x380;
const TEAM_ID_MIN = 40000;
const TEAM_ID_MAX = 49999;

// Stock profile measured over all 144 shipped team nameplate videos:
//   144x 1920 wide; 143x 30000/1001 fps; 143x revision 'j' (1x 'i');
//   143x video flags 0x00100012; audio track counts 0, 1 or 32 all occur.
const EXPECTED_PROFILE = Object.freeze({
  width: 1920,
  height: 1080,
  fpsNum: 30000,
  fpsDen: 1001,
  revisions: Object.freeze(['i', 'j']),
  videoFlags: 0x00100012,
  // audio is not part of the gate: silent and multi-track stock files both exist
});

function fnv1a64(text) {
  let hash = 0xcbf29ce484222325n;
  for (const byte of Buffer.from(String(text).toLowerCase(), 'utf8')) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash;
}

function slugify(name) {
  const slug = String(name).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!slug) throw new Error('nameplate name has no usable characters');
  return slug;
}

function validateNameplate(buffer, options = {}) {
  const profile = options.profile || EXPECTED_PROFILE;
  const strict = Boolean(options.strict);
  const parsed = parse(buffer);
  const warnings = [];
  const errors = [...(parsed.errors || [])];
  if (!parsed.facts) return { ok: false, errors, warnings, facts: null };
  const facts = parsed.facts;
  const mismatch = (code, message) => {
    if (strict) errors.push({ code, message });
    else warnings.push({ code, message });
  };

  if (facts.width !== profile.width || facts.height !== profile.height) {
    mismatch('E_DIMENSIONS', `expected ${profile.width}x${profile.height}, got ${facts.width}x${facts.height}`);
  }
  if (facts.fpsNum !== profile.fpsNum || facts.fpsDen !== profile.fpsDen) {
    mismatch('E_FPS', `expected ${profile.fpsNum}/${profile.fpsDen}, got ${facts.fpsNum}/${facts.fpsDen}`);
  }
  if (!profile.revisions.includes(facts.revision)) {
    mismatch('E_REVISION', `revision '${facts.revision}' not in stock set [${profile.revisions.join(',')}]`);
  }
  if (facts.videoFlags !== profile.videoFlags) {
    mismatch('E_VIDEO_FLAGS', `video flags ${facts.videoFlagsHex} != stock 0x${profile.videoFlags.toString(16).padStart(8, '0')}`);
  }
  if (facts.audioTrackCount === 0) {
    warnings.push({ code: 'I_SILENT', message: 'no audio tracks; 36 of 144 stock nameplates are also silent' });
  }
  return { ok: errors.length === 0, errors, warnings, facts };
}

function planPlacement(name, teamId, options = {}) {
  const errors = [];
  const warnings = [];
  const slug = slugify(name);
  if (!Number.isInteger(teamId)) {
    errors.push({ code: 'E_TEAM_ID_REQUIRED', message: 'a team id is required to bind a team nameplate' });
    return { ok: false, errors, warnings, slug, target: null, binder: null };
  }
  if (teamId < TEAM_ID_MIN || teamId > TEAM_ID_MAX) {
    warnings.push({ code: 'W_TEAM_ID_RANGE', message: `team id ${teamId} is outside the observed 40000-49999 team range` });
  }
  // The binder is named after the team id, but the video id may differ for
  // legacy assets (e.g. binder 40097 -> video 10097). The hash is authoritative.
  const videoId = Number.isInteger(options.videoId) ? options.videoId : teamId;
  if (videoId !== teamId) {
    warnings.push({ code: 'I_VIDEO_ID_DIFFERS', message: `binder ${teamId} points at video id ${videoId}` });
  }
  const videoBasename = `nameplate_${videoId}_${slug}`;
  const binderBasename = `nameplate_${teamId}_${slug}`;
  const videoPath = `${VIDEO_DIR}/${videoBasename}.bk2`;
  const binderPath = `${BINDER_DIR}/${binderBasename}.jsfb`;
  const binderHash = fnv1a64(videoPath);
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    slug,
    target: { id: teamId, videoId, basename: videoBasename, binderBasename, videoPath, binderPath },
    binder: {
      path: binderPath,
      hashOffset: BINDER_HASH_OFFSET,
      videoPathHash: '0x' + binderHash.toString(16).padStart(16, '0'),
      template: options.template
        ? { required: true, note: 'clone the game\'s own binder stub; see patchBinder' }
        : undefined,
    },
    note: 'The CAK lookup hashes the full lowercased path; never rename after baking.',
  };
}

// Suggest the next free team id for a new team. The caller must also create the
// team in Stable/TeamsTable.jsfb; a nameplate id alone is not a team.
function nextTeamId(existingIds) {
  const used = [...existingIds].filter((id) => Number.isInteger(id) && id >= TEAM_ID_MIN && id <= TEAM_ID_MAX);
  const next = used.length ? Math.max(...used) + 1 : TEAM_ID_MIN;
  if (next > TEAM_ID_MAX) throw new Error('no free team id in the 40000-49999 range');
  return next;
}

// Patch a cloned stock binder template with the video path hash. The template
// is supplied by the caller from their own game data; no binder ships here.
function patchBinder(template, videoPath) {
  if (!Buffer.isBuffer(template)) throw new TypeError('binder template must be a Buffer');
  if (template.length < BINDER_HASH_OFFSET + 8) {
    throw new Error(`binder template is too short for the 0x${BINDER_HASH_OFFSET.toString(16)} hash slot`);
  }
  // FlatBuffer: u32 root offset at 0, then the 4-byte file identifier 'Scre'.
  if (template.toString('latin1', 4, 8) !== 'Scre') {
    throw new Error('binder template is not a Scre show asset');
  }
  const out = Buffer.from(template);
  out.writeBigUInt64LE(fnv1a64(videoPath), BINDER_HASH_OFFSET);
  return out;
}

module.exports = {
  EXPECTED_PROFILE,
  VIDEO_DIR,
  BINDER_DIR,
  BINDER_HASH_OFFSET,
  TEAM_ID_MIN,
  TEAM_ID_MAX,
  fnv1a64,
  slugify,
  validateNameplate,
  planPlacement,
  nextTeamId,
  patchBinder,
};
