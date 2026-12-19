#!/usr/bin/env node
'use strict';
// Aurora Forge — motion pack import validator.
//
// Validates a community motion pack (BakeMe/Animation/<set>/<id>.{adefs,clips}
// plus BakeMe/Cutscene/... registration JSFBs) before it is ingested:
//
//   * every .adefs decodes and parses with the existing sequential v1 parser;
//   * every clip name in every state resolves to a record id in the paired
//     .clips (FNV-1a64 of the lowercased name, clips-layout.clipNameId);
//   * .clips record ids are unique inside the file;
//   * motion ids are unique across the pack and absent from a reference tree
//     (append-only rule);
//   * every motion id has its registration JSFB and the camera/stage variant
//     group is complete;
//   * state names carry the motion's base id.
//
// Read-only. Reuses animation/tools/adefs-file, adefs-payload, clips-layout
// and diff-jsfb-tables; it does not parse or rewrite either format itself.

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const adefsFile = require(path.join(ROOT, 'animation', 'tools', 'adefs-file'));
const { parsePayload } = require(path.join(ROOT, 'animation', 'tools', 'adefs-payload'));
const clipsLayout = require(path.join(ROOT, 'animation', 'tools', 'clips-layout'));

const SCHEMA = 'aurora-forge/motion-pack-validate/v1';
const CAMERA_PREFIXES = ['10', '11', '12', '13', '14'];
const NODE_CLIP = 2654933132;
const NODE_CLIP_ALT = 3196319741;
const NODE_END = 2027243719;
const STATE_NAME = 3746237326;

function listFiles(dir, suffix) {
  const out = [];
  const walk = (current) => {
    let entries = [];
    try { entries = fs.readdirSync(current, { withFileTypes: true }); } catch (_e) { return; }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && full.toLowerCase().endsWith(suffix)) out.push(full);
    }
  };
  walk(dir);
  return out;
}

function groupMotionIds(bases) {
  const groups = new Map();
  for (const base of bases) {
    const match = /^([0-9]{2})([0-9]{4,6})$/.exec(base);
    if (!match) { groups.set(base, [base]); continue; }
    const key = String(Number(match[2]));
    const list = groups.get(key) || [];
    list.push(base);
    groups.set(key, list);
  }
  return groups;
}

function validatePack(packRoot, options = {}) {
  const result = {
    schema: SCHEMA, pack: path.resolve(packRoot), ok: false, errors: [], warnings: [], info: [],
    motions: [], clips: {}, registration: {}, ids: {},
  };
  const error = (code, message) => result.errors.push({ code, message });
  const warn = (code, message) => result.warnings.push({ code, message });

  const animationRoot = path.join(packRoot, 'Animation');
  const cutsceneRoot = path.join(packRoot, 'Cutscene');
  if (!fs.existsSync(animationRoot)) error('E001', `no Animation folder under ${packRoot}`);

  const adefs = listFiles(animationRoot, '.adefs');
  const allClips = listFiles(animationRoot, '.clips');
  const adefsByBase = new Map(adefs.map((file) => [path.basename(file, '.adefs'), file]));
  const clipsByBase = new Map(allClips.map((file) => [path.basename(file, '.clips'), file]));
  result.info.push(`${adefs.length} .adefs, ${allClips.length} .clips`);

  const clipIdOwner = new Map();
  let missingClipRefs = 0;
  for (const [base, adefsPath] of adefsByBase) {
    const row = { base, adefs: path.basename(adefsPath), states: 0, clipRefs: 0,
      missingClipNames: [], endFrames: [], clipFrames: [], problems: [] };
    const clipsPath = clipsByBase.get(base);
    if (!clipsPath) {
      error('E002', `${base}: no paired .clips`);
      result.motions.push(row);
      continue;
    }
    let doc;
    try {
      const decoded = adefsFile.decode(fs.readFileSync(adefsPath), {
        workRoot: options.work || path.join(process.cwd(), '.local', 'addons-analysis', 'tribute-new-motions-mod-2k26-v1-2', 'work'),
        oodlePath: options.oodle,
      });
      doc = parsePayload(decoded.payload);
    } catch (e) {
      error('E003', `${base}: ADefs decode/parse failed (${e.message})`);
      result.motions.push(row);
      continue;
    }
    let clipDoc;
    try {
      clipDoc = clipsLayout.parse(fs.readFileSync(clipsPath));
    } catch (e) {
      error('E004', `${base}: .clips parse failed (${e.message})`);
      result.motions.push(row);
      continue;
    }
    const ids = new Set();
    for (const record of clipDoc.records) {
      if (ids.has(record.id)) error('E005', `${base}: duplicate .clips id ${record.id}`);
      ids.add(record.id);
      const owner = clipIdOwner.get(record.id);
      if (owner && owner.base !== base) {
        if (owner.sha !== record.sha256) warn('W001', `clip id ${record.id} differs between ${owner.base} and ${base}`);
        else result.info.push(`clip id ${record.id} is identical in ${owner.base} and ${base}`);
      }
      clipIdOwner.set(record.id, { base, sha: record.sha256 });
    }
    const expectedName = String(Number(base.slice(2)));
    for (const definition of doc.definitions) {
      for (const state of definition.states) {
        row.states += 1;
        const name = state.fields[STATE_NAME];
        if (typeof name === 'string' && name && !name.startsWith(`${expectedName}_`)) {
          warn('W002', `${base}: state ${name} does not carry base id ${expectedName}`);
        }
        const nameList = [...new Set([state.node[NODE_CLIP], state.node[NODE_CLIP_ALT]].filter(Boolean))];
        for (const clipName of nameList) {
          row.clipRefs += 1;
          const id = clipsLayout.clipNameId(clipName);
          if (!ids.has(id)) {
            row.missingClipNames.push(clipName);
            missingClipRefs += 1;
          } else {
            const record = clipDoc.records.find((candidate) => candidate.id === id);
            if (record) row.clipFrames.push(record.frameValue);
          }
        }
        if (typeof state.node[NODE_END] === 'number') row.endFrames.push(state.node[NODE_END]);
      }
    }
    if (row.missingClipNames.length) {
      warn('W003', `${base}: clip names not in paired .clips: ${[...new Set(row.missingClipNames)].join(', ')}`);
    }
    // Frame relation is informational: states can mix body and shorter facial
    // clips, so equality is not an invariant. Report the observed pairs.
    row.frameSummary = { endFrames: [...new Set(row.endFrames)].slice(0, 8),
      clipFrames: [...new Set(row.clipFrames)].slice(0, 8) };
    result.motions.push(row);
  }

  // Id grouping + registration
  const bases = [...adefsByBase.keys()];
  const groups = groupMotionIds(bases);
  const cutsceneFiles = fs.existsSync(cutsceneRoot) ? listFiles(cutsceneRoot, '.jsfb') : [];
  const cutsceneBases = new Set(cutsceneFiles.map((f) => path.basename(f, '.jsfb')));
  let missingRegistration = 0;
  for (const [motion, members] of groups) {
    const complete = CAMERA_PREFIXES.every((prefix) => members.includes(prefix + motion));
    if (!complete) warn('W004', `motion ${motion}: camera variants incomplete (${members.join(', ')})`);
    result.info.push(`motion ${motion}: ${members.length} variants`);
  }
  for (const base of bases) {
    if (!cutsceneBases.has(base)) { missingRegistration += 1; error('E006', `${base}: no Cutscene/CaeAdvanced/${base}.jsfb`); }
  }
  result.registration = { adefsIds: bases.length, cutsceneJsbfs: cutsceneFiles.length,
    missingForMotions: missingRegistration };

  // Append-only check against a reference tree
  if (options.reference) {
    const refRoot = path.join(options.reference, 'Animation', 'CaeAdvanced');
    if (!fs.existsSync(refRoot)) error('E007', `reference Animation/CaeAdvanced missing: ${refRoot}`);
    else {
      const stockBases = new Set(fs.readdirSync(refRoot).filter((f) => f.endsWith('.adefs')).map((f) => path.basename(f, '.adefs')));
      const collisions = bases.filter((base) => stockBases.has(base));
      result.ids = { referenceAdeps: stockBases.size, collisions };
      for (const base of collisions) error('E008', `${base}: id already exists in the reference tree (not append-only)`);
    }
  }

  result.clips = { files: allClips.length, uniqueIds: clipIdOwner.size, missingClipRefs };
  result.ok = result.errors.length === 0;
  return result;
}

function main(argv) {
  const [cmd, dir] = argv;
  const opt = (name) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : undefined; };
  if (cmd !== 'validate' || !dir) throw new Error('usage: motion_pack_validate.js validate <BakeMe folder> [--reference <extract root>] [--oodle <oo2core dll>] [--work <dir>]');
  const result = validatePack(dir, { reference: opt('reference'), oodle: opt('oodle'), work: opt('work') });
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  return result.ok ? 0 : 1;
}

module.exports = { validatePack, groupMotionIds, SCHEMA, CAMERA_PREFIXES };

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (error) { console.error(String(error && error.message ? error.message : error)); process.exitCode = 2; }
}
