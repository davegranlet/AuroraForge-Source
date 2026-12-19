#!/usr/bin/env node
'use strict';
// Aurora Forge — provenance + integrity validator for a third-party animation pack.
//
// This is a read-only analysis tool. It does not ingest, convert, bake or copy
// any pack content. It establishes:
//   * the pack's file inventory, hashes and duplicate content;
//   * whether the pack's own payload manifest matches the payload on disk;
//   * whether the two shipped payload copies are byte-identical;
//   * whether each .adefs agrees with its paired .clips (record ids, duration,
//     state naming, bone/track vocabulary);
//   * whether the five camera variants of each entrance are complete and
//     consistent;
//   * whether the pack's motion ids, prop ids, particle ids and entrance slot
//     ids collide with a stock reference tree;
//   * whether the pack's installer treats files as appends or replacements.
//
// Reuses Aurora's existing readers only:
//   animation/tools/adefs-file, adefs-payload, clips-layout, jsfb-append-lib,
//   entrance-list-inspect, sdb-read
//   addons/tribute-new-motions-mod-2k26-v1-2/src/motion_pack_validate.js
//   addons/unique-anim-manager-required-file/src/adefs_variant_report.js
// No format is re-derived here and no pack content is copied into this file.
//
// External inputs come from environment variables, never from baked-in paths:
//   AURORA_ADDONS_INPUT   root of the add-on input set (optional)
//   AURORA_2K26_EXTRACT   the ...\Root reference tree (optional)
//   AURORA_OODLE_DLL      oo2core dll for Oodle-compressed ADefs (optional)

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const adefsFile = require(path.join(ROOT, 'animation/tools/adefs-file'));
const { parsePayload } = require(path.join(ROOT, 'animation/tools/adefs-payload'));
const clipsLayout = require(path.join(ROOT, 'animation/tools/clips-layout'));
const fb = require(path.join(ROOT, 'animation/tools/jsfb-append-lib'));
const entranceListInspect = require(path.join(ROOT, 'animation/tools/entrance-list-inspect.js'));
const { findSdbRecord } = require(path.join(ROOT, 'animation/tools/sdb-read.js'));
const motionPackValidate = require(path.join(ROOT, 'addons/tribute-new-motions-mod-2k26-v1-2/src/motion_pack_validate.js'));
const adefsVariantReport = require(path.join(ROOT, 'addons/unique-anim-manager-required-file/src/adefs_variant_report.js'));

const SCHEMA = 'aurora-forge/gorilla-animation-pack-integrity/v1';
const CAMERA_PHASES = ['10', '11', '12', '13', '14'];
const NODE_CLIP = '2654933132';
const NODE_CLIP_ALT = '3196319741';
const NODE_END = '2027243719';
const STATE_NAME = '3746237326';
const BONE_NAME_RE = /^J_/;

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();

// FNV-1a 64 of the UTF-8 bytes, preserving case. The clips track identifiers
// use this hash over the bone name exactly as written in the ADefs argument
// table. clipNameId() is the lowercased variant used for clip record ids.
function fnv1a64AsIs(value) {
  let hash = 0xcbf29ce484222325n;
  for (const byte of Buffer.from(String(value), 'utf8')) {
    hash ^= BigInt(byte);
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return `0x${hash.toString(16).toUpperCase().padStart(16, '0')}`;
}

function walkFiles(root) {
  const out = [];
  const walk = (dir) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_e) { return; }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) out.push({ rel: path.relative(root, full).replaceAll('\\', '/'), full, size: fs.statSync(full).size });
    }
  };
  walk(root);
  return out;
}

function hashTree(root) {
  const files = walkFiles(root);
  for (const file of files) file.sha256 = sha256(fs.readFileSync(file.full));
  return files;
}

function extensionBreakdown(files) {
  const byExt = new Map();
  for (const file of files) {
    const ext = path.extname(file.rel).toLowerCase() || '(none)';
    const row = byExt.get(ext) || { extension: ext, files: 0, bytes: 0 };
    row.files += 1;
    row.bytes += file.size;
    byExt.set(ext, row);
  }
  return [...byExt.values()].sort((a, b) => b.files - a.files || a.extension.localeCompare(b.extension));
}

function duplicateGroups(files) {
  const byHash = new Map();
  for (const file of files) {
    const list = byHash.get(file.sha256) || [];
    list.push(file.rel);
    byHash.set(file.sha256, list);
  }
  return [...byHash.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([sha, list]) => ({ sha256: sha, count: list.length, paths: list.sort() }))
    .sort((a, b) => b.count - a.count || a.paths[0].localeCompare(b.paths[0]));
}

function findPackRoot(candidate) {
  const direct = path.join(candidate, 'Data', 'payload_checks.json');
  if (fs.existsSync(direct)) return path.resolve(candidate);
  let entries = [];
  try { entries = fs.readdirSync(candidate, { withFileTypes: true }); } catch (_e) { return null; }
  const nested = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(candidate, entry.name))
    .filter((dir) => fs.existsSync(path.join(dir, 'Data', 'payload_checks.json')));
  return nested.length === 1 ? nested[0] : null;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function verifyManifest(payloadRoot, checksPath) {
  const result = { manifest: path.basename(checksPath), declared: 0, present: 0, missing: [], hashMismatch: [], unlisted: [], ok: false };
  if (!fs.existsSync(checksPath)) { result.missing.push('payload_checks.json'); return result; }
  const entries = readJson(checksPath);
  result.declared = entries.length;
  const listed = new Map();
  for (const entry of entries) {
    const rel = String(entry.path).replaceAll('/', path.sep);
    listed.set(rel.replaceAll('\\', '/'), entry.sha256);
    const full = path.join(payloadRoot, rel);
    if (!fs.existsSync(full)) { result.missing.push(entry.path); continue; }
    result.present += 1;
    const actual = sha256(fs.readFileSync(full));
    if (actual !== String(entry.sha256).toUpperCase()) result.hashMismatch.push({ path: entry.path, expected: entry.sha256, actual });
  }
  for (const file of walkFiles(payloadRoot)) {
    if (!listed.has(file.rel)) result.unlisted.push(file.rel);
  }
  result.ok = result.missing.length === 0 && result.hashMismatch.length === 0 && result.unlisted.length === 0;
  return result;
}

function comparePayloadCopies(primaryRoot, secondaryRoot) {
  const result = { primary: primaryRoot, secondary: secondaryRoot, primaryFiles: 0, secondaryFiles: 0, identical: 0, differing: [], onlyPrimary: [], onlySecondary: [], ok: false };
  if (!fs.existsSync(secondaryRoot)) { result.onlySecondary.push('(secondary tree missing)'); return result; }
  const primary = new Map(hashTree(primaryRoot).map((file) => [file.rel, file.sha256]));
  const secondary = new Map(hashTree(secondaryRoot).map((file) => [file.rel, file.sha256]));
  result.primaryFiles = primary.size;
  result.secondaryFiles = secondary.size;
  for (const [rel, sha] of primary) {
    if (!secondary.has(rel)) result.onlyPrimary.push(rel);
    else if (secondary.get(rel) === sha) result.identical += 1;
    else result.differing.push(rel);
  }
  for (const rel of secondary.keys()) if (!primary.has(rel)) result.onlySecondary.push(rel);
  result.ok = result.differing.length === 0 && result.onlyPrimary.length === 0 && result.onlySecondary.length === 0;
  return result;
}

function listMotionBases(animationDir) {
  return fs.readdirSync(animationDir)
    .filter((name) => name.endsWith('.adefs'))
    .map((name) => name.slice(0, -'.adefs'.length))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function decodeAdefsFile(file, options) {
  const raw = fs.readFileSync(file);
  const decoded = adefsFile.decode(raw, { oodlePath: options.oodle, workRoot: options.work });
  const model = parsePayload(decoded.payload);
  let wrapperCrossCheck = 'skipped';
  if (options.oodle && fs.existsSync(options.oodle)) {
    try {
      const independent = adefsVariantReport.decodeEnvelope(raw, { oodle: options.oodle, work: options.work });
      wrapperCrossCheck = sha256(independent.payload) === sha256(decoded.payload) ? 'match' : 'mismatch';
    } catch (_e) {
      wrapperCrossCheck = 'failed';
    }
  }
  return { raw, decoded, model, wrapperCrossCheck };
}

function analyzeMotion(base, adefsPath, clipsPath, options) {
  const row = {
    base,
    adefs: path.basename(adefsPath),
    clips: path.basename(clipsPath),
    sha256: { adefs: sha256(fs.readFileSync(adefsPath)), clips: sha256(fs.readFileSync(clipsPath)) },
    codec: null,
    payloadBytes: 0,
    wrapperCrossCheck: 'skipped',
    states: 0,
    stateNames: [],
    endFrames: [],
    clipNames: [],
    records: 0,
    uniqueRecordIds: 0,
    missingClipRefs: [],
    durationOverflow: [],
    shorterClips: [],
    bodyClipMismatch: [],
    duplicateClipRefs: [],
    unreferencedRecords: [],
    trackIds: 0,
    resolvedTracks: 0,
    unresolvedTracks: 0,
    adefsNames: 0,
    adefsBoneNames: 0,
    adefsBonesMissingFromClips: [],
    problems: [],
  };
  let doc;
  try {
    const decoded = decodeAdefsFile(adefsPath, options);
    doc = decoded.model;
    row.codec = decoded.decoded.codec;
    row.payloadBytes = decoded.decoded.payload.length;
    row.wrapperCrossCheck = decoded.wrapperCrossCheck;
  } catch (error) {
    row.problems.push(`ADefs decode/parse failed: ${error.message}`);
    return row;
  }
  let clipDoc;
  try {
    clipDoc = clipsLayout.parse(fs.readFileSync(clipsPath));
  } catch (error) {
    row.problems.push(`.clips parse failed: ${error.message}`);
    return row;
  }
  const recordById = new Map(clipDoc.records.map((record) => [record.id, record]));
  row.records = clipDoc.records.length;
  row.uniqueRecordIds = recordById.size;
  const endFrames = new Set();
  const clipNames = new Set();
  const clipNamesById = new Map();
  const referenced = new Set();
  const adefsNames = new Set();
  const seenOverflow = new Set();
  const seenShorter = new Set();
  for (const definition of doc.definitions) {
    for (const state of definition.states) {
      row.states += 1;
      const name = state.fields[STATE_NAME];
      if (typeof name === 'string') row.stateNames.push(name);
      const end = state.node[NODE_END];
      if (typeof end === 'number') endFrames.add(end);
      for (const key of [NODE_CLIP, NODE_CLIP_ALT]) {
        const clipName = state.node[key];
        if (typeof clipName !== 'string' || !clipName) continue;
        clipNames.add(clipName);
        const id = clipsLayout.clipNameId(clipName);
        if (!clipNamesById.has(id)) clipNamesById.set(id, []);
        if (!clipNamesById.get(id).includes(clipName)) clipNamesById.get(id).push(clipName);
        const record = recordById.get(id);
        if (!record) {
          row.missingClipRefs.push(clipName);
          continue;
        }
        referenced.add(id);
        if (typeof end === 'number') {
          const key = `${name}|${clipName}`;
          if (record.frameValue > end + 1 && !seenOverflow.has(key)) {
            seenOverflow.add(key);
            row.durationOverflow.push({ state: name, clip: clipName, end, clipFrames: record.frameValue });
          } else if (record.frameValue < end && !seenShorter.has(key)) {
            seenShorter.add(key);
            row.shorterClips.push({ state: name, clip: clipName, end, clipFrames: record.frameValue });
          }
          if (/_[m]$/.test(clipName) && record.frameValue !== end + 1) {
            row.bodyClipMismatch.push({ state: name, clip: clipName, end, clipFrames: record.frameValue });
          }
        }
      }
    }
  }
  for (const item of doc.strings || []) {
    if (typeof item.value === 'string' && item.value) adefsNames.add(item.value);
  }
  row.endFrames = [...endFrames].sort((a, b) => a - b);
  row.clipNames = [...clipNames].sort();
  row.duplicateClipRefs = [...clipNamesById.entries()]
    .filter(([id, names]) => names.length > 1)
    .map(([id, names]) => ({ id, names }))
    .sort((a, b) => a.id.localeCompare(b.id));
  row.unreferencedRecords = [...recordById.keys()]
    .filter((id) => !referenced.has(id))
    .map((id) => ({ id, frameValue: recordById.get(id).frameValue }))
    .sort((a, b) => a.id.localeCompare(b.id));
  row.adefsNames = adefsNames.size;
  const adefsNameHashes = new Map();
  for (const name of adefsNames) adefsNameHashes.set(fnv1a64AsIs(name), name);
  const trackIds = new Set();
  for (const record of clipDoc.records) for (const id of record.trackIdentifiers) trackIds.add(id);
  row.trackIds = trackIds.size;
  row.resolvedTracks = [...trackIds].filter((id) => adefsNameHashes.has(id)).length;
  row.unresolvedTracks = row.trackIds - row.resolvedTracks;
  const boneNames = [...adefsNames].filter((name) => BONE_NAME_RE.test(name));
  row.adefsBoneNames = boneNames.length;
  row.adefsBonesMissingFromClips = boneNames
    .filter((name) => !trackIds.has(fnv1a64AsIs(name)))
    .sort();
  return row;
}

function groupVariants(bases) {
  const groups = new Map();
  for (const base of bases) {
    const match = /^([0-9]{2})([0-9]{4,6})$/.exec(base);
    if (!match) { groups.set(base, [base]); continue; }
    const entranceId = String(Number(match[2]));
    const list = groups.get(entranceId) || [];
    list.push(base);
    groups.set(entranceId, list);
  }
  return groups;
}

function readJsfb(file) {
  const buffer = fs.readFileSync(file);
  const header = fb.readHeader(buffer);
  const root = fb.tableAt(buffer, header.root);
  return { buffer, header, root };
}

function collectJsfbIds(file) {
  const { buffer, header, root } = readJsfb(file);
  if (!root) throw new Error(`no root table in ${path.basename(file)}`);
  const scalars = [];
  for (const field of root.fields) {
    if (field.size >= 4) scalars.push({ field: field.field, value: buffer.readUInt32LE(field.at) });
  }
  const rowScalars = [];
  for (const field of root.fields) {
    if (field.size < 4) continue;
    const target = field.at + buffer.readUInt32LE(field.at);
    if (target <= field.at || target >= buffer.length) continue;
    const count = buffer.readUInt32LE(target);
    if (count === 0 || count > 100000 || target + 4 + count * 4 > buffer.length) continue;
    const vector = fb.readVector(buffer, target);
    for (let index = 0; index < vector.tables.length; index++) {
      const table = vector.tables[index];
      if (!table) continue;
      const row = fb.tableAt(buffer, table);
      if (!row) continue;
      for (const rowField of row.fields) {
        if (rowField.size >= 4) rowScalars.push({ vectorField: field.field, row: index, field: rowField.field, value: buffer.readUInt32LE(rowField.at) });
      }
    }
  }
  return { ident: header.ident, scalars, rowScalars };
}

function propRecordIds(file) {
  const { buffer, header, root } = readJsfb(file);
  if (!root) throw new Error(`no root table in ${path.basename(file)}`);
  const ids = new Set();
  for (const field of root.fields) {
    if (field.size < 4) continue;
    const target = field.at + buffer.readUInt32LE(field.at);
    if (target <= field.at || target >= buffer.length) continue;
    const count = buffer.readUInt32LE(target);
    if (count === 0 || count > 100000 || target + 4 + count * 4 > buffer.length) continue;
    const vector = fb.readVector(buffer, target);
    for (const table of vector.tables) {
      if (!table) continue;
      const row = fb.tableAt(buffer, table);
      if (!row) continue;
      const idField = fb.fieldByIndex(row, 0);
      if (idField && idField.size >= 4) ids.add(buffer.readUInt32LE(idField.at));
    }
  }
  return [...ids].sort((a, b) => a - b);
}

function checkReferenceCollisions(options) {
  const result = { reference: options.reference, checked: false, motionCollisions: [], particleCollisions: [], propDirCollisions: [], propAssetMapCollisions: [], entranceSlotCollisions: [], entranceRegistryCollisions: [], notes: [] };
  if (!options.reference || !fs.existsSync(options.reference)) {
    result.notes.push('reference tree unavailable; collision checks skipped');
    return result;
  }
  result.checked = true;
  const ref = options.reference;
  for (const base of options.bases) {
    const candidates = [
      path.join(ref, 'Animation', 'CaeAdvanced', `${base}.adefs`),
      path.join(ref, 'Animation', 'CaeAdvanced', `${base}.clips`),
      path.join(ref, 'Cutscene', 'CaeAdvanced', `${base}.jsfb`),
    ];
    for (const file of candidates) {
      if (fs.existsSync(file)) result.motionCollisions.push({ base, file: path.relative(ref, file), sha256: sha256(fs.readFileSync(file)) });
    }
  }
  for (const id of options.particleIds) {
    const file = path.join(ref, 'Particle', 'Superstar', `${id}.jsfb`);
    if (fs.existsSync(file)) result.particleCollisions.push({ id, file: path.relative(ref, file) });
  }
  for (const id of options.propIds) {
    const dir = path.join(ref, 'Props', `${id}_`);
    const matches = fs.existsSync(path.join(ref, 'Props'))
      ? fs.readdirSync(path.join(ref, 'Props'), { withFileTypes: true }).filter((entry) => entry.isDirectory() && entry.name.startsWith(`${id}_`)).map((entry) => entry.name)
      : [];
    if (matches.length) result.propDirCollisions.push({ id, dirs: matches });
    const assetMap = path.join(ref, 'Props', 'PropsData', 'PropsData_AssetMap.jsfb');
    if (fs.existsSync(assetMap)) {
      const buffer = fs.readFileSync(assetMap);
      const pattern = Buffer.alloc(4);
      pattern.writeUInt32LE(id, 0);
      const hits = [];
      let index = buffer.indexOf(pattern);
      while (index >= 0 && hits.length < 8) { hits.push(index); index = buffer.indexOf(pattern, index + 1); }
      if (hits.length) result.propAssetMapCollisions.push({ id, file: path.relative(ref, assetMap), offsets: hits });
    }
  }
  const entranceList = path.join(ref, 'Entrances', 'EntranceListData.jsfb');
  const registry = path.join(ref, 'Cutscene', 'CutsceneNoRegistry.jsfb');
  const engSdb = path.join(ref, 'Sdb', 'ENG.sdb');
  if (fs.existsSync(entranceList)) {
    const buffer = fs.readFileSync(entranceList);
    for (const id of options.entranceIds) {
      const hits = entranceListInspect.find(buffer, id);
      if (hits.length) {
        const first = hits[0];
        const nameField = first.fields.find((field) => field.field === 2);
        const nameId = nameField ? nameField.u32 : null;
        let name = null;
        if (nameId !== null && fs.existsSync(engSdb)) {
          const record = findSdbRecord(fs.readFileSync(engSdb), nameId);
          if (record) name = record.text;
        }
        result.entranceSlotCollisions.push({ id, sections: [...new Set(hits.map((hit) => hit.section))].sort(), nameId, stockName: name });
      }
    }
  } else {
    result.notes.push('stock EntranceListData.jsfb unavailable; entrance slot check skipped');
  }
  if (fs.existsSync(registry)) {
    const buffer = fs.readFileSync(registry);
    const header = fb.readHeader(buffer);
    const root = fb.tableAt(buffer, header.root);
    if (!root) result.notes.push('stock CutsceneNoRegistry.jsfb root unavailable');
    else {
      for (const field of root.fields) {
        if (field.size < 4) continue;
        const target = field.at + buffer.readUInt32LE(field.at);
        if (target <= field.at || target >= buffer.length) continue;
        const count = buffer.readUInt32LE(target);
        if (count === 0 || count > 100000 || target + 4 + count * 4 > buffer.length) continue;
        const vector = fb.readVector(buffer, target);
        for (let index = 0; index < vector.tables.length; index++) {
          const table = vector.tables[index];
          if (!table) continue;
          const row = fb.tableAt(buffer, table);
          if (!row) continue;
          const idField = fb.fieldByIndex(row, 0);
          if (!idField || idField.size < 2) continue;
          const u16 = buffer.readUInt16LE(idField.at);
          const u32 = idField.size >= 4 ? buffer.readUInt32LE(idField.at) : null;
          for (const id of options.entranceIds) {
            if (u16 === id || u32 === id) result.entranceRegistryCollisions.push({ id, vectorField: field.field, row: index });
          }
        }
      }
    }
  } else {
    result.notes.push('stock CutsceneNoRegistry.jsfb unavailable; installer slot check skipped');
  }
  return result;
}

function validatePack(packRoot, options = {}) {
  const result = {
    schema: SCHEMA,
    pack: path.resolve(packRoot),
    ok: false,
    errors: [],
    warnings: [],
    info: [],
    inventory: {},
    manifest: {},
    copies: {},
    entrances: {},
    props: {},
    motions: [],
    variants: [],
    collisions: {},
    baseline: {},
  };
  const error = (code, message) => result.errors.push({ code, message });
  const warn = (code, message) => result.warnings.push({ code, message });

  const payloadRoot = path.join(packRoot, 'Data', 'Payload', 'BakeMe');
  const manualRoot = path.join(packRoot, 'Manual Install', 'BakeMe');
  const animationDir = path.join(payloadRoot, 'Animation', 'CaeAdvanced');
  const cutsceneDir = path.join(payloadRoot, 'Cutscene', 'CaeAdvanced');
  const checksPath = path.join(packRoot, 'Data', 'payload_checks.json');
  const entrancesPath = path.join(packRoot, 'Data', 'entrances.json');
  const propIdsPath = path.join(packRoot, 'Data', 'prop_ids.json');
  const propRecordsPath = path.join(packRoot, 'Data', 'prop_records.jsfb');

  if (!fs.existsSync(payloadRoot)) error('E001', `payload tree missing: ${payloadRoot}`);
  if (!fs.existsSync(animationDir)) error('E002', `Animation/CaeAdvanced missing: ${animationDir}`);

  // Inventory + hashes (read-only).
  const files = hashTree(packRoot);
  result.inventory = {
    files: files.length,
    bytes: files.reduce((total, file) => total + file.size, 0),
    uniqueHashes: new Set(files.map((file) => file.sha256)).size,
    byExtension: extensionBreakdown(files),
    duplicateGroups: duplicateGroups(files),
  };
  result.info.push(`${files.length} files, ${result.inventory.uniqueHashes} unique hashes`);

  // Pack-authored manifest.
  result.manifest = verifyManifest(payloadRoot, checksPath);
  if (!result.manifest.ok) {
    if (result.manifest.missing.length) error('E003', `manifest missing files: ${result.manifest.missing.join(', ')}`);
    if (result.manifest.hashMismatch.length) error('E004', `manifest hash mismatches: ${result.manifest.hashMismatch.map((row) => row.path).join(', ')}`);
    if (result.manifest.unlisted.length) error('E005', `payload files not in manifest: ${result.manifest.unlisted.join(', ')}`);
  }

  // The two shipped copies must be byte-identical.
  result.copies = comparePayloadCopies(payloadRoot, manualRoot);
  if (!result.copies.ok) {
    if (result.copies.differing.length) error('E006', `payload copies differ: ${result.copies.differing.join(', ')}`);
    if (result.copies.onlyPrimary.length) error('E007', `only in Data/Payload: ${result.copies.onlyPrimary.join(', ')}`);
    if (result.copies.onlySecondary.length) error('E008', `only in Manual Install: ${result.copies.onlySecondary.join(', ')}`);
  } else {
    result.info.push(`two payload copies are byte-identical (${result.copies.identical} files)`);
  }

  // Entrance declarations.
  const entrances = fs.existsSync(entrancesPath) ? readJson(entrancesPath) : [];
  const entranceIds = entrances.map((row) => Number(row.id));
  const declaredMotionIds = new Set();
  for (const row of entrances) for (const phase of CAMERA_PHASES) declaredMotionIds.add(Number(phase + String(row.id).padStart(5, '0')));
  // The pack writes 7-digit motion ids: phase + five-digit zero-padded entrance id.
  const bases = fs.existsSync(animationDir) ? listMotionBases(animationDir) : [];
  const baseSet = new Set(bases);
  result.entrances = {
    declared: entrances.length,
    ids: entranceIds,
    motionBases: bases.length,
    declaredMotionIds: [...declaredMotionIds].sort(),
    missingMotionBases: [...declaredMotionIds].filter((id) => !baseSet.has(String(id))),
    undeclaredMotionBases: bases.filter((base) => !declaredMotionIds.has(Number(base))),
  };
  if (result.entrances.missingMotionBases.length) error('E009', `declared entrances without motion files: ${result.entrances.missingMotionBases.join(', ')}`);
  if (result.entrances.undeclaredMotionBases.length) error('E010', `motion files not declared in entrances.json: ${result.entrances.undeclaredMotionBases.join(', ')}`);

  // Prop declarations.
  const propIds = fs.existsSync(propIdsPath) ? readJson(propIdsPath).map(Number) : [];
  const propsDir = path.join(payloadRoot, 'Props');
  const propDirs = fs.existsSync(propsDir) ? fs.readdirSync(propsDir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name) : [];
  const propDirIds = [...new Set(propDirs.map((name) => Number(/^([0-9]+)_/.exec(name)?.[1] || -1)).filter((id) => id >= 0))].sort((a, b) => a - b);
  const propRecordFileList = fs.existsSync(propRecordsPath) ? propRecordIds(propRecordsPath) : [];
  result.props = {
    declared: propIds.sort((a, b) => a - b),
    directories: propDirIds,
    propRecords: propRecordFileList,
    missingDirectories: propIds.filter((id) => !propDirIds.includes(id)),
    missingPropRecords: propIds.filter((id) => !propRecordFileList.includes(id)),
    extraDirectories: propDirIds.filter((id) => !propIds.includes(id)),
    extraPropRecords: propRecordFileList.filter((id) => !propIds.includes(id)),
  };
  if (result.props.missingDirectories.length) error('E011', `prop ids without asset directories: ${result.props.missingDirectories.join(', ')}`);
  if (result.props.missingPropRecords.length) error('E012', `prop ids without prop_records rows: ${result.props.missingPropRecords.join(', ')}`);
  if (result.props.extraDirectories.length) warn('W001', `prop directories not in prop_ids.json: ${result.props.extraDirectories.join(', ')}`);
  if (result.props.extraPropRecords.length) warn('W002', `prop_records rows not in prop_ids.json: ${result.props.extraPropRecords.join(', ')}`);

  // Per-motion ADefs/CLIPS agreement.
  const oodle = options.oodle;
  const work = options.work || path.join(ROOT, '.local', 'addons-analysis', 'gorilla-modding-animations-pack-2', 'work');
  for (const base of bases) {
    const row = analyzeMotion(base, path.join(animationDir, `${base}.adefs`), path.join(animationDir, `${base}.clips`), { oodle, work });
    result.motions.push(row);
    if (row.problems.length) error('E013', `${base}: ${row.problems.join('; ')}`);
    if (row.missingClipRefs.length) error('E014', `${base}: clip names not in paired .clips: ${[...new Set(row.missingClipRefs)].join(', ')}`);
    if (row.durationOverflow.length) warn('W003', `${base}: ${row.durationOverflow.length} clip(s) longer than the state end frame`);
    if (row.bodyClipMismatch.length) warn('W015', `${base}: ${row.bodyClipMismatch.length} body clip(s) do not match the state end frame + 1`);
    if (row.duplicateClipRefs.length) warn('W016', `${base}: ${row.duplicateClipRefs.length} clip name(s) hash to the same record id`);
    if (row.unreferencedRecords.length) warn('W004', `${base}: ${row.unreferencedRecords.length} clip record(s) not referenced by the ADefs`);
    if (row.adefsBonesMissingFromClips.length) warn('W005', `${base}: ${row.adefsBonesMissingFromClips.length} ADefs bone name(s) absent from the clips track set`);
    const entranceId = Number(base.slice(2));
    for (const name of row.stateNames) {
      if (typeof name === 'string' && !name.startsWith(`${entranceId}_`)) warn('W006', `${base}: state ${name} does not carry entrance id ${entranceId}`);
    }
  }

  // Camera variant completeness + cross-variant consistency.
  const groups = groupVariants(bases);
  const clipIdOwner = new Map();
  for (const base of bases) {
    const clipPath = path.join(animationDir, `${base}.clips`);
    if (!fs.existsSync(clipPath)) continue;
    const clipDoc = clipsLayout.parse(fs.readFileSync(clipPath));
    for (const record of clipDoc.records) {
      const owner = clipIdOwner.get(record.id);
      if (owner && owner.base !== base && owner.sha256 !== record.sha256) warn('W007', `clip id ${record.id} differs between ${owner.base} and ${base}`);
      clipIdOwner.set(record.id, { base, sha256: record.sha256 });
    }
  }
  for (const [entranceId, members] of groups) {
    const phases = members.map((base) => base.slice(0, 2)).sort();
    const complete = CAMERA_PHASES.every((phase) => phases.includes(phase));
    if (!complete) warn('W008', `entrance ${entranceId}: camera phases incomplete (${phases.join(', ')})`);
    const rows = result.motions.filter((row) => members.includes(row.base));
    const trackUnions = rows.map((row) => row.trackIds);
    const resolved = rows.map((row) => row.resolvedTracks);
    result.variants.push({ entranceId, members, phases, complete, trackIds: trackUnions, resolvedTracks: resolved });
  }

  // Cutscene JSFB registration: motion id + prop references.
  const cutsceneFiles = fs.existsSync(cutsceneDir) ? fs.readdirSync(cutsceneDir).filter((name) => name.endsWith('.jsfb')).map((name) => name.slice(0, -5)) : [];
  const cutsceneReport = [];
  for (const base of bases) {
    const file = path.join(cutsceneDir, `${base}.jsfb`);
    if (!fs.existsSync(file)) { error('E015', `${base}: no Cutscene/CaeAdvanced/${base}.jsfb`); continue; }
    try {
      const ids = collectJsfbIds(file);
      const motionId = ids.scalars.find((entry) => entry.value === Number(base));
      const propRefs = [...new Set(ids.rowScalars.map((entry) => entry.value).filter((value) => propIds.includes(value)))];
      const unknownProps = [...new Set(ids.rowScalars.map((entry) => entry.value).filter((value) => value >= 9000 && value <= 9999 && !propIds.includes(value)))];
      if (!motionId) warn('W009', `${base}: cutscene jsfb does not carry motion id ${base} in its root scalars`);
      if (unknownProps.length) warn('W010', `${base}: cutscene jsfb references unknown prop ids ${unknownProps.join(', ')}`);
      cutsceneReport.push({ base, ident: ids.ident, motionId: motionId ? motionId.value : null, propRefs, unknownProps });
    } catch (error_) {
      error('E016', `${base}: cutscene jsfb parse failed (${error_.message})`);
    }
  }
  result.cutscene = { files: cutsceneFiles.length, report: cutsceneReport };

  // Stock reference collisions.
  const particleIds = [...new Set(walkFiles(path.join(payloadRoot, 'Particle')).map((file) => path.basename(file.rel, '.jsfb')))];
  result.collisions = checkReferenceCollisions({
    reference: options.reference,
    bases,
    entranceIds,
    propIds,
    particleIds,
  });
  if (result.collisions.motionCollisions.length) error('E017', `motion id collisions with stock: ${result.collisions.motionCollisions.map((row) => row.base).join(', ')}`);
  if (result.collisions.propDirCollisions.length) error('E018', `prop id collisions with stock: ${result.collisions.propDirCollisions.map((row) => row.id).join(', ')}`);
  if (result.collisions.propAssetMapCollisions.length) error('E019', `prop id collisions in stock asset map: ${result.collisions.propAssetMapCollisions.map((row) => row.id).join(', ')}`);
  if (result.collisions.particleCollisions.length) error('E020', `particle id collisions with stock: ${result.collisions.particleCollisions.map((row) => row.id).join(', ')}`);
  if (result.collisions.entranceSlotCollisions.length) warn('W011', `entrance slot ids already present in stock EntranceListData.jsfb: ${result.collisions.entranceSlotCollisions.map((row) => `${row.id}=${row.stockName}`).join(', ')}`);
  if (result.collisions.entranceRegistryCollisions.length) warn('W012', `entrance slot ids present in stock CutsceneNoRegistry.jsfb: ${result.collisions.entranceRegistryCollisions.map((row) => row.id).join(', ')}`);

  // Baseline: the existing motion pack validator, reused read-only.
  try {
    result.baseline = motionPackValidate.validatePack(payloadRoot, { reference: options.reference, oodle, work });
    if (!result.baseline.ok) warn('W013', `baseline motion pack validator reported ${result.baseline.errors.length} error(s)`);
    const falsePositive = result.baseline.warnings.filter((warning) => warning.code === 'W004');
    if (falsePositive.length === groups.size && groups.size > 0) {
      result.info.push('baseline W004 camera-variant warnings are a known grouping false positive for 7-digit ids; this validator groups by entrance id instead');
    }
  } catch (error_) {
    result.baseline = { ok: false, error: error_.message };
    warn('W014', `baseline motion pack validator failed: ${error_.message}`);
  }

  result.ok = result.errors.length === 0;
  return result;
}

function main(argv) {
  const [cmd, dir] = argv;
  const opt = (name) => { const index = argv.indexOf('--' + name); return index >= 0 ? argv[index + 1] : undefined; };
  if (cmd !== 'validate' || !dir) {
    throw new Error('usage: pack_integrity_validate.js validate <pack-root> [--reference <extract Root>] [--oodle <dll>] [--work <dir>] [--json <out>]');
  }
  const packRoot = findPackRoot(dir);
  if (!packRoot) throw new Error(`no Data/payload_checks.json found under ${dir}`);
  const result = validatePack(packRoot, {
    reference: opt('reference') || process.env.AURORA_2K26_EXTRACT,
    oodle: opt('oodle') || process.env.AURORA_OODLE_DLL,
    work: opt('work'),
  });
  const json = opt('json');
  if (json) {
    fs.mkdirSync(path.dirname(path.resolve(json)), { recursive: true });
    fs.writeFileSync(json, JSON.stringify(result, null, 2) + '\n', 'utf8');
  }
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  return result.ok ? 0 : 1;
}

module.exports = {
  SCHEMA,
  CAMERA_PHASES,
  validatePack,
  findPackRoot,
  verifyManifest,
  comparePayloadCopies,
  hashTree,
  duplicateGroups,
  extensionBreakdown,
  groupVariants,
  analyzeMotion,
  collectJsfbIds,
  propRecordIds,
  checkReferenceCollisions,
  fnv1a64AsIs,
};

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (error) { console.error(String(error && error.message ? error.message : error)); process.exitCode = 2; }
}
