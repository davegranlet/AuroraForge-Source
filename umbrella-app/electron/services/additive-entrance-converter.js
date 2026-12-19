'use strict';

// Additive entrance converter for the 10 complete Tribute CAE payloads.
//
// It is deliberately explicit about its stock inputs: the caller supplies a
// read-only stock table/assembly/SDB bundle. Conversion happens in a fresh temp
// tree; source mods are only read. Unknown or incomplete mods are never
// converted. A CAK is baked into the caller-provided output root only.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const TOOLS = path.join(__dirname, '..', '..', 'app', 'tools', 'entry-studio', 'tools');
const { decode: decodeAdefs, encode: encodeAdefs } = require(path.join(TOOLS, 'adefs-file.js'));
const { renameIdentity, parsePayload } = require(path.join(TOOLS, 'adefs-payload.js'));
const { parse: parseClips, build: buildClips, clipNameId } = require(path.join(TOOLS, 'clips-layout.js'));
const { readSdbRecordsAuto } = require(path.join(TOOLS, 'sdb-read.js'));
const { appendSdbStrings } = require(path.join(TOOLS, 'append_2k26_sdb_string.js'));
const L = require(path.join(TOOLS, 'jsfb-append-lib.js'));
const { locateCutsceneVector } = require(path.join(TOOLS, 'clips-codec', 'locate-cutscene-vector.js'));
const { buildPairTabl } = require('./additive-pair-table');
const { appendCsa, appendRegistry } = require('./additive-native-tables');
const { buildCak } = require('../archive-repackager');
const { createStockCsaVariantReader } = require('./stock-csa-variant');
const sharedSdb = require('./shared-sdb-service');
const { openArchive } = require('../cak-reader');
const { deriveArchiveKeyV99 } = require('../cak-v99-key');

const PHASES = [100, 110, 120, 130, 140];
// A phase payload is only valid at the exact production paths below. The old
// basename regex accepted a phase-shaped name from any directory (for example
// Particle/Superstar/1000100.jsfb), which let convert() silently drop the file.
const PHASE_PATH_PATTERNS = Object.freeze([
  { re: /^Animation\/CaeAdvanced\/(10|11|12|13|14)(\d{5})\.(adefs|clips)$/i, phaseGroup: 1, idGroup: 2, extGroup: 3, alt: false },
  { re: /^Cutscene\/CaeAdvanced\/(10|11|12|13|14)(\d{5})\.(jsfb)$/i, phaseGroup: 1, idGroup: 2, extGroup: 3, alt: false },
  { re: /^Animation\/CaeAdvanced\/ALT Ramp Cam\/120(\d{4})\.(adefs|clips)$/i, phaseGroup: null, idGroup: 1, extGroup: 2, alt: true }
]);
const BAKEME_PREFIX_RE = /^BakeMe\//i;
const ADDITIVE_START = 14006;
const TOOLING_STATUS = 'needs-tooling';
const YES_MODS = Object.freeze({
  'AJ Lee [2K15]': { sourceId: 645, name: 'AJ LEE' },
  "Batista [SvR'10]": { sourceId: 159, name: 'BATISTA' },
  "Brian Kendrick, THE [SvR'10]": { sourceId: 235, name: 'THE BRIAN KENDRICK' },
  "CM Punk [WWE'13]": { sourceId: 542, name: 'CM PUNK' },
  'Dashing Cody': { sourceId: 207, name: 'CODY RHODES' },
  "Jeff Hardy [SvR'10]": { sourceId: 116, name: 'JEFF HARDY' },
  "Kelly Kelly [SvR'11]": { sourceId: 315, name: 'KELLY KELLY' },
  'Kurt Angle [TNA]': { sourceId: 111, name: 'KURT ANGLE' },
  'Layla [Singles]': { sourceId: 637, name: 'LAYLA' },
  'Ryback [2K15]': { sourceId: 206, name: 'RYBACK' }
});
const PARTIAL_MODS = Object.freeze({
  'Candice Michelle [SvR\'07]': 'Stock prop 9295 may replace prop bytes; asset decision required.',
  "Chris Jericho [WWE'13]": 'Missing phases 130/140; hybrid/stock clone decision required.',
  "Gangrel [WWE'13]": 'Particle 330 is absent from stock; new particle registration required.',
  'Goldberg [2K14]': 'Missing phases 120/130; prop 2754 replacement decision required.',
  'Jeff Hardy FF': 'Only phase 110 supplied; missing 100/120/130/140.',
  'John Cena [2K15]': 'Missing phase 100; stock clone/hybrid decision required.',
  'Kenny Omega [AEWFF]': 'Only phase 110 supplied; missing 100/120/130/140.',
  'Legend Killer Randy Orton': 'Particle 565 is absent from stock; new particle registration required.',
  'Matt Hardy V1': 'Only phases 110/140 supplied; missing 100/120/130.',
  "Melina [SvR'07]": 'Missing phase 100; stock clone/hybrid decision required.',
  "Mr. Kennedy [SvR'07]": 'Audio/theme and prop 9348 replacement decisions required.',
  'Owen Hart [AEWFF]': 'Only phase 110 supplied and source id 332 has no stock row.',
  'Rated RKO': 'Particle 1398 is stock but the entrance id changes; explicit review required.',
  'Ricky Starks [AEWFF]': 'Only phase 110 supplied; missing 100/120/130/140.',
  "SES [SvR'11]": 'Missing phases 100/140; hybrid decision required.',
  "Torrie Wilson [SvR'07]": 'Prop 9277 replacement decision required.',
  'Y2J 2002': 'Entrance id 347 collides with Chris Jericho; two new ids required.'
});
const NO_MODS = Object.freeze({
  'Young Bucks [AEWFF]': 'Incomplete CAE payload (one .clips + .jsfb, no .adefs).',
  'Jeff Hardy Painted Chair': 'Prop-only subtree; needs a prop registration workflow.',
  'Lyra Valkyria 24 and Seth Rollins 22 Restored Entrance Motions': 'Whole-file CutsceneNoRegistry replacement (short by 75 rows).',
  'Restored Entrance Motions Mod 2K26': 'Whole-file CutsceneNoRegistry replacement (short by 80 rows).'
});

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}
function lane16(name) {
  let h = 0xcbf29ce484222325n;
  for (const b of Buffer.from(String(name).toLowerCase(), 'utf8')) { h ^= BigInt(b); h = BigInt.asUintN(64, h * 0x100000001b3n); }
  return BigInt.asUintN(64, ~h).toString(16).padStart(16, '0');
}
function ensureNewFile(file) {
  if (fs.existsSync(file)) throw new Error('Refusing to overwrite ' + file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
}
function writeNew(file, buffer) {
  ensureNewFile(file);
  fs.writeFileSync(file, buffer, { flag: 'wx' });
}
function walk(root) {
  const out = [];
  const queue = [root];
  while (queue.length) {
    const current = queue.shift();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      // A link could point at stock/game payload outside the reviewed folder.
      // Refuse instead of silently dropping it from the extra-file check.
      if (entry.isSymbolicLink()) throw new Error('Refusing to bake a linked file or folder: ' + full);
      if (entry.isDirectory()) queue.push(full);
      else if (entry.isFile()) out.push(path.relative(root, full).replace(/\\/g, '/'));
      else throw new Error('Refusing to bake an unsupported file-system entry: ' + full);
    }
  }
  return out.sort();
}
function normalizeRelative(relative) {
  return String(relative).replace(/\\/g, '/').replace(/^\.\//, '');
}
function parsePhasePath(relative) {
  const normalized = normalizeRelative(relative);
  for (const pattern of PHASE_PATH_PATTERNS) {
    const match = pattern.re.exec(normalized);
    if (!match) continue;
    return {
      phase: pattern.alt ? 120 : Number(match[pattern.phaseGroup]) * 10,
      id: Number(match[pattern.idGroup]),
      ext: match[pattern.extGroup].toLowerCase(),
      alt: Boolean(pattern.alt),
      relative: normalized
    };
  }
  return null;
}
function pairIdFor(phase, sourceId) {
  return phase * 10000 + sourceId;
}
function altPairPaths(sourceId) {
  if (!Number.isInteger(sourceId) || sourceId < 0) return null;
  const pairId = pairIdFor(120, sourceId);
  return {
    pairId,
    adefs: 'Animation/CaeAdvanced/ALT Ramp Cam/' + pairId + '.adefs',
    clips: 'Animation/CaeAdvanced/ALT Ramp Cam/' + pairId + '.clips'
  };
}
function altPairState(files, sourceId) {
  const paths = altPairPaths(sourceId);
  if (!paths) return { paths: null, hasAdefs: false, hasClips: false, complete: false, incomplete: false };
  const present = new Set(files.map((relative) => normalizeRelative(relative).toLowerCase()));
  const hasAdefs = present.has(paths.adefs.toLowerCase());
  const hasClips = present.has(paths.clips.toLowerCase());
  return { paths, hasAdefs, hasClips, complete: hasAdefs && hasClips, incomplete: hasAdefs !== hasClips };
}
function allowedPhasePaths(sourceId, files) {
  const allowed = new Set();
  if (!Number.isInteger(sourceId) || sourceId < 0) return allowed;
  for (const phase of PHASES) {
    const pairId = pairIdFor(phase, sourceId);
    allowed.add(('Animation/CaeAdvanced/' + pairId + '.adefs').toLowerCase());
    allowed.add(('Animation/CaeAdvanced/' + pairId + '.clips').toLowerCase());
    allowed.add(('Cutscene/CaeAdvanced/' + pairId + '.jsfb').toLowerCase());
  }
  // ALT Ramp Cam is an optional, complete pair. A lone .adefs or .clips is
  // never allow-listed: the bake only reads the pair and would drop the half.
  if (altPairState(files, sourceId).complete) {
    const paths = altPairPaths(sourceId);
    allowed.add(paths.adefs.toLowerCase());
    allowed.add(paths.clips.toLowerCase());
  }
  return allowed;
}
function bakedPhaseFile(relative) {
  const normalized = normalizeRelative(relative);
  if (!BAKEME_PREFIX_RE.test(normalized)) return false;
  return Boolean(parsePhasePath(normalized.replace(BAKEME_PREFIX_RE, '')));
}
function hasBakedPhaseWrapper(files) {
  return files.some((relative) => bakedPhaseFile(relative));
}
function sourceIdFromFiles(sourcePath, files) {
  const known = YES_MODS[path.basename(sourcePath)];
  if (known) return known.sourceId;
  const parsed = phaseData(files);
  return parsed.size === 1 ? [...parsed.keys()][0] : null;
}
function phaseData(files) {
  const data = new Map();
  for (const relativeRaw of files) {
    const parsed = parsePhasePath(relativeRaw);
    if (!parsed) continue;
    if (!data.has(parsed.id)) data.set(parsed.id, { phases: new Set(), adefs: new Set(), clips: new Set(), jsfb: new Set(), altAdefs: false, altClips: false });
    const row = data.get(parsed.id);
    if (parsed.alt) {
      // ALT Ramp Cam files are an optional companion payload, not main phase
      // 120. They must never satisfy the real phase-120 completeness check.
      if (parsed.ext === 'adefs') row.altAdefs = true;
      else if (parsed.ext === 'clips') row.altClips = true;
    } else {
      row.phases.add(parsed.phase);
      row[parsed.ext].add(parsed.phase);
    }
  }
  return data;
}
function extraFiles(files, sourceId) {
  const allowed = allowedPhasePaths(sourceId, files);
  return files.filter((relative) => !allowed.has(normalizeRelative(relative).toLowerCase()));
}
function completedPhases(row) {
  if (!row) return [];
  return PHASES.filter((phase) => row.adefs.has(phase) && row.clips.has(phase) && row.jsfb.has(phase));
}
function incompletePhaseDetail(row) {
  const detail = [];
  for (const phase of PHASES) {
    if (!row) { detail.push(phase + '(all)'); continue; }
    const missing = ['adefs', 'clips', 'jsfb'].filter((ext) => !row[ext].has(phase));
    if (missing.length) detail.push(phase + '(' + missing.join('/') + ')');
  }
  return detail;
}
function classifyMod(sourcePath) {
  const name = path.basename(sourcePath);
  if (!fs.existsSync(sourcePath) || !fs.statSync(sourcePath).isDirectory()) {
    return { schema: 'auroraforge/additive-plan/v1', folder: name, sourcePath, sourceId: null, knownName: null, status: 'must-ask', reason: 'Source folder does not exist or is not a directory.', phases: [], missingPhases: [], extras: [], planOnly: true, noWrites: true };
  }
  const files = walk(sourcePath);
  const parsed = phaseData(files);
  const known = YES_MODS[name];
  const sourceId = known ? known.sourceId : (parsed.size === 1 ? [...parsed.keys()][0] : null);
  const row = sourceId !== null ? parsed.get(sourceId) : null;
  const missing = sourceId !== null ? PHASES.filter((phase) => !completedPhases(row).includes(phase)) : PHASES.slice();
  const extras = extraFiles(files, sourceId);
  const altState = altPairState(files, sourceId);
  const hasBakedWrapper = hasBakedPhaseWrapper(files);
  const hasRegistry = files.some((relative) => /cutscene\/cutscenenoregistry\.jsfb$/i.test(relative));
  const hasSharedSdb = files.some((relative) => /(^|\/)sdb\/[^/]+\.sdb$/i.test(relative));
  let status = 'must-ask';
  let reason = '';
  if (NO_MODS[name]) { status = 'refuse'; reason = NO_MODS[name]; }
  else if (PARTIAL_MODS[name]) { status = 'must-ask'; reason = PARTIAL_MODS[name]; }
  else if (hasSharedSdb) { status = 'must-ask'; reason = 'Source supplies shared SDB data; never override an existing shared SDB silently.'; }
  else if (hasRegistry) { status = 'refuse'; reason = 'Whole-file registry replacement; row-level merge required.'; }
  else if (hasBakedWrapper) { status = 'must-ask'; reason = 'BakeMe/-wrapped CAE layout is not supported by the additive converter: immediate children must be Animation/CaeAdvanced and Cutscene/CaeAdvanced at the source root. Move the payload out of BakeMe/ or convert it with the BakeMe workflow.'; }
  else if (altState.incomplete) {
    const present = altState.hasAdefs ? altState.paths.adefs : altState.paths.clips;
    const missingAlt = altState.hasAdefs ? altState.paths.clips : altState.paths.adefs;
    status = 'must-ask';
    reason = 'Incomplete ALT Ramp Cam pair: ' + present + ' is present but ' + missingAlt + ' is missing. The additive converter requires both ALT Ramp Cam .adefs and .clips; a lone ALT file would be silently dropped.';
  }
  else if (extras.length) { status = 'must-ask'; reason = 'Complete five-phase CAE also contains non-phase payload that the additive converter would silently drop: ' + extras.join(', ') + '. It is not animation-only; remove or convert those payloads separately.'; }
  else if (row && missing.length === 0) { status = 'yes'; reason = 'Complete five-phase animation-only CAE payload; derived name and additive id are used.'; }
  else if (missing.length) { status = 'must-ask'; reason = 'Missing phase file(s): ' + incompletePhaseDetail(row).join(', ') + '.'; }
  else { status = 'must-ask'; reason = 'Not in the verified 10-YES set; explicit review required.'; }
  return {
    schema: 'auroraforge/additive-plan/v1',
    folder: name,
    sourcePath,
    sourceId,
    knownName: known ? known.name : null,
    status,
    reason,
    phases: row ? PHASES.map((phase) => ({ phase, adefs: row.adefs.has(phase), clips: row.clips.has(phase), jsfb: row.jsfb.has(phase) })) : [],
    missingPhases: missing,
    extras,
    planOnly: true,
    noWrites: true
  };
}

function vectorIds(file, tag, chain) {
  if (!fs.existsSync(file)) return [];
  const buf = fs.readFileSync(file);
  const { root } = L.readHeader(buf, tag);
  const vec = L.readVector(buf, L.followChain(buf, root, chain));
  return vec.tables.filter(Boolean).map((at) => {
    const table = L.tableAt(buf, at);
    const field = L.fieldByIndex(table, 0);
    return field ? (field.size === 8 ? Number(buf.readBigUInt64LE(field.at)) : field.size === 4 ? buf.readUInt32LE(field.at) : buf.readUInt16LE(field.at)) : null;
  }).filter((value) => value !== null);
}
function cdefRows(file) {
  const buf = fs.readFileSync(file);
  const { root } = L.readHeader(buf, 'Cont');
  const vec = L.readVector(buf, L.followChain(buf, root, [0]));
  return vec.tables.filter(Boolean).map((at) => {
    const table = L.tableAt(buf, at);
    const field = (index) => { const f = L.fieldByIndex(table, index); return f ? buf.readUInt32LE(f.at) : null; };
    return { pairId: field(0), size: field(1), one: field(2) };
  });
}
function csaMotionIds(file) {
  const buf = fs.readFileSync(file);
  const { root } = L.readHeader(buf, 'Cont');
  const vec = L.readVector(buf, L.followChain(buf, root, [0]));
  return vec.tables.filter(Boolean).map((at) => {
    const table = L.tableAt(buf, at);
    const field = L.fieldByIndex(table, 1);
    return field ? buf.readUInt32LE(field.at) : null;
  }).filter((value) => value !== null);
}
function registryIds(file) {
  const buf = fs.readFileSync(file);
  const loc = locateCutsceneVector(buf);
  const ids = [];
  for (let i = 0; i < loc.count; i += 1) {
    const slot = loc.slotsOffset + 4 * i;
    const rel = buf.readUInt32LE(slot);
    if (!rel) continue;
    const table = slot + rel;
    ids.push(buf.readUInt32LE(table + 8));
  }
  return ids;
}
function readSdb(file) {
  try { return readSdbRecordsAuto(fs.readFileSync(file)).records; }
  catch (error) { throw new Error('SDB could not be read: ' + error.message); }
}
function sdbNameId(records, text) {
  const wanted = String(text || '').trim().toUpperCase();
  const matches = records.filter((record) => String(record.text || '').trim().toUpperCase() === wanted);
  return matches.length ? matches[0].id >>> 0 : null;
}
function prepareSharedSdbBuffer(sourceBuffer, names) {
  return sharedSdb.prepareSharedSdbBuffer(sourceBuffer, names);
}
function labelFromAssembly(buffer) {
  const match = buffer.toString('latin1').match(/[0-9]+_ENT_SINGLE_[A-Za-z0-9_]+/);
  return match ? match[0] : null;
}

function metadataNames(sourcePath) {
  const candidates = [];
  const config = path.join(sourcePath, 'Config.ini');
  if (fs.existsSync(config) && fs.statSync(config).isFile()) {
    const text = fs.readFileSync(config, 'utf8');
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^\s*(name|modname|entrancename|title|displayname)\s*=\s*(.+?)\s*$/i);
      if (match && match[2] && !/[\\/]/.test(match[2])) candidates.push(match[2]);
    }
  }
  for (const relative of ['manifest.json', 'mod.json', 'metadata.json', 'BakeMe/manifest.json', 'BakeMe/metadata.json']) {
    const file = path.join(sourcePath, ...relative.split('/'));
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      for (const key of ['name', 'modName', 'displayName', 'title', 'entranceName']) {
        if (parsed && typeof parsed[key] === 'string' && parsed[key].trim()) candidates.push(parsed[key].trim());
      }
    } catch (_error) { /* an unreadable metadata file contributes no name */ }
  }
  return [...new Set(candidates.map((value) => String(value).trim()).filter(Boolean))];
}

function normalizeAdditiveName(value) {
  let text = String(value || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s*[-–]\s*(?:restored motions?|restored|singles|alt(?:ernate)?|variant|replacement)\b.*$/i, ' ')
    .replace(/\s+\b(?:mod|version|ver\.?)\s*\d{2,4}\s*$/i, ' ')
    .replace(/\s+\b(?:mod|version|ver\.?)\s+\d+[kK]\d+\s*$/i, ' ')
    .replace(/\s+\brestored\s*$/i, ' ')
    .toUpperCase()
    .replace(/,/g, ' ')
    .replace(/[^A-Z0-9 '&-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  if (/^(MOD|MODS|NEW|NEW MOD|PACK|DATA|ENTRANCE|ENTRANCES|MOTIONS|RESTORED)$/.test(text)) return null;
  if (text.length < 2) return null;
  return text;
}

function deriveAdditiveName(sourcePath) {
  const fromMetadata = metadataNames(sourcePath);
  if (fromMetadata.length > 1) {
    const normalized = [...new Set(fromMetadata.map(normalizeAdditiveName).filter(Boolean))];
    if (normalized.length > 1) return { name: null, source: 'metadata', reason: 'Conflicting metadata names: ' + fromMetadata.join(' | ') };
    if (normalized.length === 1) return { name: normalized[0], source: 'metadata', reason: '' };
  }
  if (fromMetadata.length === 1) {
    const normalized = normalizeAdditiveName(fromMetadata[0]);
    if (normalized) return { name: normalized, source: 'metadata', reason: '' };
    return { name: null, source: 'metadata', reason: 'Metadata name is empty or ambiguous: ' + fromMetadata[0] };
  }
  const normalized = normalizeAdditiveName(path.basename(sourcePath));
  if (!normalized) return { name: null, source: 'folder', reason: 'The folder name is empty or ambiguous.' };
  return { name: normalized, source: 'folder', reason: '' };
}

function rebaseAssembly(source, oldId, newId) {
  const buf = fs.readFileSync(source);
  const out = Buffer.from(buf);
  let scalarHits = 0;
  let stringHits = 0;
  for (const phase of PHASES) {
    const from = phase * 10000 + oldId;
    const to = phase * 10000 + newId;
    for (let at = 0; at + 4 <= out.length; at += 4) {
      if (out.readUInt32LE(at) === from) { out.writeUInt32LE(to, at); scalarHits += 1; }
    }
    const fromText = from + '.xcdef';
    const toText = to + '.xcdef';
    if (fromText.length !== toText.length) throw new Error('Assembly path length changed.');
    let index = 0;
    while ((index = out.indexOf(Buffer.from(fromText, 'latin1'), index)) >= 0) {
      out.write(toText, index, 'latin1'); stringHits += 1; index += fromText.length;
    }
  }
  if (scalarHits !== 5 || stringHits !== 5) throw new Error('Expected 5 scalar and 5 string assembly hits, got ' + scalarHits + '/' + stringHits + '.');
  return out;
}
function resolveClipName(adefsStrings, recordId, phase) {
  const exact = adefsStrings.find((name) => clipNameId(name) === recordId);
  if (exact) return exact;
  const candidates = [];
  for (const name of adefsStrings) {
    candidates.push(name + '_facial');
    const match = /^(\d+)_a_(\d+)_wm$/i.exec(name);
    if (match) candidates.push(match[1] + '_a_' + match[2] + '_WM_facial');
  }
  for (const candidate of [...new Set(candidates)]) if (clipNameId(candidate) === recordId) return candidate;
  throw new Error('Phase ' + phase + ': no ADefs string resolves clip record ' + recordId + '.');
}

function createAdditiveEntranceConverter(options = {}) {
  const stock = options.stock || {};
  const workRoot = path.resolve(String(options.workRoot || ''));
  const oodlePath = options.oodlePath;
  const helperPath = options.helperPath || path.join(__dirname, '..', '..', 'app', 'tools', 'cak-helper', 'AuroraCakHelper.exe');
  const texturesTdb = options.texturesTdb;
  const catalogPath = options.catalogPath || '';
  const log = typeof options.log === 'function' ? options.log : () => {};
  const reserved = new Set((options.reservedIds || []).map(Number));
  const idRegistry = options.idRegistry || null;
  // App production uses a single accumulated shared-data provider CAK. The
  // converter can still embed the SDB/tables for compatibility/tests.
  const includeSharedSdb = options.includeSharedSdb !== false;
  const includeSharedTables = options.includeSharedTables !== false;
  const resolveStockTable = typeof options.resolveStockTable === 'function'
    ? options.resolveStockTable
    : (key) => stock[key];
  let catalogIds = null;
  let csaVariantReader = null;

  function stockCsaVariant(motion) {
    if (!csaVariantReader) {
      const csaDatabase = resolveStockTable('csaDatabase');
      if (!csaDatabase || !fs.existsSync(csaDatabase)) throw new Error('Stock CsaDatabase.jsfb is not available.');
      csaVariantReader = createStockCsaVariantReader(csaDatabase);
    }
    return csaVariantReader(motion);
  }

  function resolveTooling() {
    const helper = options.helperPath || path.join(__dirname, '..', '..', 'app', 'tools', 'cak-helper', 'AuroraCakHelper.exe');
    const candidates = [options.oodlePath, options.gameRoot && path.join(options.gameRoot, 'oo2core_9_win64.dll'), options.codecDir && path.join(options.codecDir, 'oo2core_9_win64.dll')].filter(Boolean);
    const oodle = candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0] || '';
    const missing = [];
    if (!helper || !fs.existsSync(helper)) missing.push('AuroraCakHelper.exe');
    if (!oodle || !fs.existsSync(oodle)) missing.push('oo2core_9_win64.dll');
    return { ok: missing.length === 0, helperPath: helper, oodlePath: oodle, missing };
  }

  function loadCatalogIds() {
    if (catalogIds) return catalogIds;
    catalogIds = new Set();
    if (!catalogPath || !fs.existsSync(catalogPath)) return catalogIds;
    const text = fs.readFileSync(catalogPath, 'utf8');
    const addPath = (value) => {
      const pathField = String(value || '').replace(/\\/g, '/');
      const match = pathField.match(/(?:^|\/)([0-9]{2})([0-9]{5})\.(adefs|clips|jsfb)$/i) || pathField.match(/(?:^|\/)CutsceneAssembly\/(\d{5})\.jsfb$/i);
      if (match) catalogIds.add(Number(match[2] || match[1]));
    };
    if (text.trimStart().startsWith('{')) {
      // The bundled catalog is a hash -> virtual-path JSON object. Accept it
      // directly so production does not need an external CSV export.
      const parsed = JSON.parse(text);
      for (const value of Object.values(parsed || {})) addPath(value);
      return catalogIds;
    }
    for (const line of text.split(/\r?\n/)) addPath(line.split(',')[1] || '');
    return catalogIds;
  }

  function requireStock() {
    for (const key of ['entranceListData', 'csaDatabase', 'cdefDatabase', 'cutsceneNoRegistry']) {
      const file = resolveStockTable(key);
      if (!file || !fs.existsSync(file)) throw new Error('Stock input is missing: ' + key);
    }
    if (!workRoot) throw new Error('A work root is required.');
    const tooling = resolveTooling();
    if (!tooling.ok) {
      const error = new Error('Needs tooling: ' + tooling.missing.join(', '));
      error.code = 'TOOLING';
      throw error;
    }
    if (!texturesTdb || !fs.existsSync(texturesTdb)) {
      const error = new Error('Needs tooling: the 16-byte _textures.tdb is missing.');
      error.code = 'TOOLING';
      throw error;
    }
  }

  function stockAssembly(id) {
    if (typeof options.assemblyFor === 'function') return options.assemblyFor(id);
    if (stock.assembliesDir) return path.join(stock.assembliesDir, id + '.jsfb');
    if (stock.assemblies && stock.assemblies[id]) return stock.assemblies[id];
    return '';
  }

  function catalogContains(id) {
    return loadCatalogIds().has(Number(id));
  }

  function isIdFree(id, tables, ignoreReserved = false, registrySnapshot = null) {
    if (!Number.isInteger(id) || id < ADDITIVE_START) return false;
    if (!ignoreReserved && reserved.has(id)) return false;
    if (registrySnapshot ? registrySnapshot.has(id) : (idRegistry && idRegistry.isUsed(id))) return false;
    if (tables.entrance.has(id) || tables.csa.has(id) || tables.registry.has(id)) return false;
    if (tables.cdef.has(id)) return false;
    for (const phase of PHASES) if (tables.cdef.has(phase * 10000 + id)) return false;
    if (tables.character.has(id)) return false;
    if (stockAssembly(id) && fs.existsSync(stockAssembly(id))) return false;
    if (catalogContains(id)) return false;
    return true;
  }

  function loadTables() {
    const entranceListData = resolveStockTable('entranceListData');
    const csaDatabase = resolveStockTable('csaDatabase');
    const cdefDatabase = resolveStockTable('cdefDatabase');
    const cutsceneNoRegistry = resolveStockTable('cutsceneNoRegistry');
    const characterMapping = resolveStockTable('characterMapping');
    return {
      entrance: new Set(vectorIds(entranceListData, 'Entr', [1, 0]).concat(vectorIds(entranceListData, 'Entr', [2, 0]), vectorIds(entranceListData, 'Entr', [3, 0]))),
      csa: new Set(csaMotionIds(csaDatabase)),
      registry: new Set(registryIds(cutsceneNoRegistry)),
      cdef: new Set(cdefRows(cdefDatabase).map((row) => Number(row.pairId)).filter(Number.isInteger)),
      character: new Set(characterMapping && fs.existsSync(characterMapping) ? vectorIds(characterMapping, 'Char', [0]) : [])
    };
  }

  function allocateId(extraReserved = []) {
    requireStock();
    const tables = loadTables();
    for (const id of extraReserved) {
      const value = Number(id);
      if (idRegistry && !idRegistry.reserve(value, 'explicit-reserved')) {
        throw new Error('Additive entrance id ' + value + ' is already used and cannot be reserved again.');
      }
      reserved.add(value);
    }
    for (let id = ADDITIVE_START; id < 15000; id += 1) {
      if (reserved.has(id)) continue;
      if (idRegistry) {
        // Allocate is the atomic claim: it re-reads the registry and live state
        // under a lock, so two converter instances cannot both return 14000.
        const claimed = idRegistry.allocate();
        // The registry already owns `claimed`; check only the stock/table/catalog
        // state here, not the registry set that now contains it.
        if (isIdFree(claimed, tables, true, new Set())) {
          reserved.add(claimed);
          return claimed;
        }
        // The live table scan rejected the registry's next id. Burn it so this
        // pass cannot loop on the same value, then try the next free one.
        reserved.add(claimed);
        continue;
      }
      if (isIdFree(id, tables)) { reserved.add(id); return id; }
    }
    throw new Error('No free additive entrance id in the 14000 band.');
  }

  function prepareSharedSdb(names, outPath) {
    const userSdbPath = options.userSdb || stock.sdb;
    if (!userSdbPath || !fs.existsSync(userSdbPath)) throw new Error('The user shared SDB (Sdb/ENG.sdb) is required.');
    const prepared = prepareSharedSdbBuffer(fs.readFileSync(userSdbPath), names);
    if (outPath) { ensureNewFile(outPath); fs.writeFileSync(outPath, prepared.buffer, { flag: 'wx' }); }
    return {
      outPath: outPath || null,
      nameIds: prepared.nameIds,
      stats: prepared.stats,
      beforeCount: prepared.beforeCount,
      afterCount: prepared.afterCount,
      sha256: sha256(prepared.buffer),
      buffer: prepared.buffer
    };
  }

  function stockVariantPlan(plan) {
    if (!plan || plan.status !== 'yes') return plan;
    try {
      const csa = stockCsaVariant(plan.sourceId);
      plan.stockCsa = csa;
      plan.stockVariant = csa ? csa.variant : null;
      plan.stockGroup = csa ? csa.group : null;
      if (!csa) {
        plan.status = 'must-ask';
        plan.reason = 'Stock CsaDatabase row for source id ' + plan.sourceId + ' is missing; the entrance variant cannot be verified (fail closed).';
      } else if (String(csa.variant) !== 'Single') {
        plan.status = 'must-ask';
        plan.reason = 'Complete five-phase CAE, but stock source entrance ' + plan.sourceId + ' is a ' + csa.variant + ' entrance (Csa variant=' + csa.variant + ', group=' + csa.group + '). The reviewed additive converter creates single-entrance rows and hardcodes variant Single; tag registration is not implemented.';
      }
    } catch (error) {
      plan.status = 'must-ask';
      plan.reason = 'Stock Csa variant could not be read for source id ' + plan.sourceId + ' (' + error.message + '); failing closed.';
    }
    return plan;
  }

  function classifyModWithStock(sourcePath) {
    return stockVariantPlan(classifyMod(sourcePath));
  }

  function planMod(sourcePath, nameStringOverride) {
    const plan = classifyMod(sourcePath);
    const derived = deriveAdditiveName(sourcePath);
    plan.derivedName = derived.name;
    plan.derivedNameSource = derived.source;
    plan.afName = derived.name ? 'AF- ' + derived.name : null;
    if (plan.status === 'yes' && !derived.name) {
      plan.status = 'must-ask';
      plan.reason = derived.reason || 'No unambiguous AF- display name can be derived.';
      return plan;
    }
    if (Array.isArray(options.conflictingSdbProviders) && options.conflictingSdbProviders.length) {
      plan.status = 'must-ask';
      plan.reason = 'Another mod/CAK provides SDB data (' + options.conflictingSdbProviders.join(', ') + '); the shared SDB cannot be overridden silently.';
    }
    if (plan.status === 'yes') {
      stockVariantPlan(plan);
      if (plan.status !== 'yes') return plan;
      const tooling = resolveTooling();
      if (!tooling.ok) {
        plan.status = TOOLING_STATUS;
        plan.reason = 'Needs tooling: ' + tooling.missing.join(', ') + '. Supply the paths and retry; this is not a mod defect.';
        plan.tooling = tooling;
        return plan;
      }
    }
    if (plan.status !== 'yes') return plan;
    const nameString = Number.isInteger(nameStringOverride) ? nameStringOverride >>> 0 : null;
    plan.nameString = nameString;
    plan.sdbString = plan.afName;
    plan.action = 'convert-additive';
    if (nameString === null) plan.needsSharedSdb = true;
    return plan;
  }

  function convert(sourcePath, request = {}) {
    // Independent path-scoped guard: never trust only the classifier. Any file
    // outside the exact source-id phase allow-list would be dropped by the bake,
    // so refuse before stock loading, staging or CAK creation.
    const sourceFiles = walk(sourcePath);
    if (hasBakedPhaseWrapper(sourceFiles)) throw new Error('Refusing ' + path.basename(sourcePath) + ': BakeMe/-wrapped CAE layout is not supported by the additive converter.');
    const guardSourceId = sourceIdFromFiles(sourcePath, sourceFiles);
    const guardAlt = altPairState(sourceFiles, guardSourceId);
    if (guardAlt.incomplete) {
      const present = guardAlt.hasAdefs ? guardAlt.paths.adefs : guardAlt.paths.clips;
      const missingAlt = guardAlt.hasAdefs ? guardAlt.paths.clips : guardAlt.paths.adefs;
      throw new Error('Refusing ' + path.basename(sourcePath) + ': incomplete ALT Ramp Cam pair (' + present + ' present, ' + missingAlt + ' missing). The additive converter requires both ALT Ramp Cam .adefs and .clips.');
    }
    if (guardAlt.complete) {
      const guardParsed = phaseData(sourceFiles);
      const guardRow = guardSourceId !== null ? guardParsed.get(guardSourceId) : null;
      if (!completedPhases(guardRow).includes(120)) {
        throw new Error('Refusing ' + path.basename(sourcePath) + ': ALT Ramp Cam pair is present but the real phase 120 payload is incomplete (' + incompletePhaseDetail(guardRow).filter((detail) => detail.startsWith('120(')).join(', ') + '). ALT files cannot replace the real Animation/Cutscene phase-120 payload.');
      }
    }
    const droppedExtras = extraFiles(sourceFiles, guardSourceId);
    if (droppedExtras.length) throw new Error('Refusing ' + path.basename(sourcePath) + ': non-phase or misplaced payload would be dropped (' + droppedExtras.join(', ') + ').');
    requireStock();
    const plan = planMod(sourcePath);
    if (plan.status !== 'yes') throw new Error('Refusing ' + plan.folder + ': ' + plan.reason);
    const oldId = plan.sourceId;
    const explicitId = Number(request.newId || 0);
    const newId = explicitId || allocateId();
    if (explicitId && idRegistry && request.idAllocated !== true) {
      if (!idRegistry.reserve(explicitId, 'explicit-convert')) {
        throw new Error('Entrance id ' + explicitId + ' is already used and cannot be allocated again.');
      }
    }
    const tables = loadTables();
    // The registry (when present) already granted this id. Re-check stock tables,
    // catalog and assembly only; the registry set now contains newId by design.
    if (!isIdFree(newId, tables, true, new Set())) throw new Error('Entrance id ' + newId + ' is not verified free.');
    const nameString = Number(request.nameString);
    if (!Number.isInteger(nameString)) throw new Error('A prepared shared-SDB name id is required.');
    if (!request.sharedSdbPath || !fs.existsSync(request.sharedSdbPath)) throw new Error('The prepared shared Sdb/ENG.sdb is required.');
    const assemblySource = stockAssembly(oldId);
    if (!assemblySource || !fs.existsSync(assemblySource)) throw new Error('Stock assembly for entrance ' + oldId + ' is missing.');
    const activeTooling = resolveTooling();
    const activeOodle = activeTooling.oodlePath;
    const activeHelper = activeTooling.helperPath;
    const safe = plan.folder.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'mod';
    const root = path.join(workRoot, safe + '_' + newId);
    const staging = path.join(root, 'staging');
    if (fs.existsSync(root)) throw new Error('Refusing to overwrite ' + root);
    fs.mkdirSync(staging, { recursive: true });
    fs.copyFileSync(texturesTdb, path.join(staging, '_textures.tdb'));
    if (includeSharedSdb) {
      fs.mkdirSync(path.join(staging, 'Sdb'), { recursive: true });
      fs.copyFileSync(request.sharedSdbPath, path.join(staging, 'Sdb', 'ENG.sdb'));
    }
    const report = { schema: 'auroraforge/additive-convert/v1', folder: plan.folder, sourcePath, oldId, newId, nameString, sourceFiles: sourceFiles.length, includesSharedSdb: includeSharedSdb, includesSharedTables: request.includeSharedTables === undefined ? includeSharedTables : request.includeSharedTables !== false, phases: [], warnings: [] };

    for (const phase of PHASES) {
      const pairId = phase * 10000 + oldId;
      const newPairId = phase * 10000 + newId;
      const adefsPath = path.join(sourcePath, 'Animation', 'CaeAdvanced', pairId + '.adefs');
      const clipsPath = path.join(sourcePath, 'Animation', 'CaeAdvanced', pairId + '.clips');
      const jsfbPath = path.join(sourcePath, 'Cutscene', 'CaeAdvanced', pairId + '.jsfb');
      if (![adefsPath, clipsPath, jsfbPath].every((file) => fs.existsSync(file))) throw new Error('Phase ' + phase + ' is incomplete.');
      const oldAdefs = fs.readFileSync(adefsPath);
      const decoded = decodeAdefs(oldAdefs, { workRoot: path.join(root, '_adefs'), oodlePath: activeOodle, helperPath: activeHelper });
      const renamed = renameIdentity(decoded.payload, String(oldId), String(newId));
      const newAdefs = encodeAdefs(renamed.output, decoded.codec, { workRoot: path.join(root, '_adefs'), oodlePath: activeOodle, helperPath: activeHelper });
      const check = decodeAdefs(newAdefs, { workRoot: path.join(root, '_adefs'), oodlePath: activeOodle, helperPath: activeHelper });
      const strings = [...new Set(parsePayload(check.payload).strings.map((entry) => entry.value))];
      if (strings.some((value) => new RegExp('(^|\\D)' + oldId + '(?=\\D|$)').test(value))) throw new Error('Stale old id survived in phase ' + phase + ' ADefs.');
      writeNew(path.join(staging, 'Animation', 'CaeAdvanced', newPairId + '.adefs'), newAdefs);

      const oldClips = fs.readFileSync(clipsPath);
      const layout = parseClips(oldClips, { includeRaw: false });
      const adefsStrings = [...new Set(parsePayload(decoded.payload).strings.map((entry) => entry.value))];
      const payloads = [];
      const records = [];
      for (const record of layout.records) {
        const oldName = resolveClipName(adefsStrings, record.id, phase);
        const newName = oldName.replace(new RegExp('^' + oldId + '(?=_|$)'), String(newId));
        const payload = Buffer.from(oldClips.subarray(record.offset, record.offset + record.length));
        payload.writeBigUInt64LE(BigInt(clipNameId(newName)), 0);
        payloads.push(payload);
        records.push({ oldName, newName, tracks: record.trackIdentifiers.length, frames: record.frameValue, bytes: record.length });
      }
      const newClips = buildClips(payloads);
      const reparsed = parseClips(newClips, { includeRaw: false });
      if (reparsed.records.length !== layout.records.length) throw new Error('Clip count changed in phase ' + phase + '.');
      for (let index = 0; index < records.length; index += 1) {
        if (reparsed.records[index].id !== clipNameId(records[index].newName)) throw new Error('Clip id did not rebuild in phase ' + phase + '.');
      }
      writeNew(path.join(staging, 'Animation', 'CaeAdvanced', newPairId + '.clips'), newClips);

      const pair = buildPairTabl(fs.readFileSync(jsfbPath), { motionId: newId, fromToken: String(oldId), pairPhase: phase });
      writeNew(path.join(staging, 'Cutscene', 'CaeAdvanced', newPairId + '.jsfb'), pair.buf);
      report.phases.push({ phase, oldPairId: pairId, newPairId, adefsBytes: newAdefs.length, clipsBytes: newClips.length, records: records.length, pairBytes: pair.buf.length });
    }

    const altDir = path.join(sourcePath, 'Animation', 'CaeAdvanced', 'ALT Ramp Cam');
    const altAdefs = path.join(altDir, (120 * 10000 + oldId) + '.adefs');
    const altClips = path.join(altDir, (120 * 10000 + oldId) + '.clips');
    if (fs.existsSync(altAdefs) && fs.existsSync(altClips)) {
      const decoded = decodeAdefs(fs.readFileSync(altAdefs), { workRoot: path.join(root, '_adefs'), oodlePath: activeOodle, helperPath: activeHelper });
      const renamed = renameIdentity(decoded.payload, String(oldId), String(newId));
      writeNew(path.join(staging, 'Animation', 'CaeAdvanced', 'ALT Ramp Cam', (120 * 10000 + newId) + '.adefs'), encodeAdefs(renamed.output, decoded.codec, { workRoot: path.join(root, '_adefs'), oodlePath: activeOodle, helperPath: activeHelper }));
      const oldClips = fs.readFileSync(altClips);
      const layout = parseClips(oldClips, { includeRaw: false });
      const adefsStrings = [...new Set(parsePayload(decoded.payload).strings.map((entry) => entry.value))];
      const payloads = layout.records.map((record) => {
        const oldName = resolveClipName(adefsStrings, record.id, '120-alt');
        const newName = oldName.replace(new RegExp('^' + oldId + '(?=_|$)'), String(newId));
        const payload = Buffer.from(oldClips.subarray(record.offset, record.offset + record.length));
        payload.writeBigUInt64LE(BigInt(clipNameId(newName)), 0);
        return payload;
      });
      writeNew(path.join(staging, 'Animation', 'CaeAdvanced', 'ALT Ramp Cam', (120 * 10000 + newId) + '.clips'), buildClips(payloads));
      report.altRampCam = { pairId: 120 * 10000 + newId, records: payloads.length };
    }

    const emitSharedTables = request.includeSharedTables === undefined ? includeSharedTables : request.includeSharedTables !== false;
    const sharedTablesRoot = emitSharedTables
      ? staging
      : path.resolve(String(request.sharedTablesDir || options.sharedTablesDir || ''));
    if (!emitSharedTables && !sharedTablesRoot) throw new Error('A shared tables output folder is required when shared tables are not embedded.');
    const writeSharedTable = (file, buffer) => {
      if (emitSharedTables) { writeNew(file, buffer); return; }
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const temporary = file + '.tmp-' + process.pid + '-' + Date.now();
      fs.writeFileSync(temporary, buffer, { flag: 'wx' });
      const displaced = file + '.aurora-displaced-' + process.pid + '-' + Date.now();
      const hadTarget = fs.existsSync(file);
      try {
        if (hadTarget) fs.renameSync(file, displaced);
        fs.renameSync(temporary, file);
      } catch (error) {
        try { if (!fs.existsSync(file) && hadTarget && fs.existsSync(displaced)) fs.renameSync(displaced, file); }
        catch (_restoreError) { /* preserve the original failure */ }
        try { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); } catch (_cleanup) { /* leave evidence */ }
        throw error;
      }
      try { if (hadTarget && fs.existsSync(displaced)) fs.unlinkSync(displaced); } catch (_cleanup) { /* leave evidence */ }
    };
    const entranceListData = resolveStockTable('entranceListData');
    const csaDatabase = resolveStockTable('csaDatabase');
    const cdefDatabase = resolveStockTable('cdefDatabase');
    const cutsceneNoRegistry = resolveStockTable('cutsceneNoRegistry');

    // EntranceListData sections 1-3.
    const entranceOut = path.join(sharedTablesRoot, 'Entrances', 'EntranceListData.jsfb');
    let current = entranceListData;
    for (const section of [1, 2, 3]) {
      const next = path.join(root, 'EntranceListData.s' + section + '.jsfb');
      const result = spawnSync(process.execPath, [path.join(__dirname, 'additive-entrance-row.js'), current, next, String(section), String(newId), String(oldId), String(nameString)], { encoding: 'utf8' });
      if (result.status !== 0) throw new Error((result.stderr || result.stdout || 'EntranceListData append failed').trim());
      current = next;
    }
    writeSharedTable(entranceOut, fs.readFileSync(current));

    // CsaDatabase native row.
    writeSharedTable(path.join(sharedTablesRoot, 'Cutscene', 'CsaDatabase.jsfb'), (() => {
      const out = path.join(root, 'CsaDatabase.new.jsfb');
      appendCsa(csaDatabase, out, oldId, newId, 'cutscene/cutsceneassembly/' + newId + '.jsfb');
      return fs.readFileSync(out);
    })());

    // CdefDatabase pairs: copy sizes from the source stock pairs.
    const sourceCdef = cdefRows(cdefDatabase);
    const entries = PHASES.map((phase) => {
      const pairId = phase * 10000 + oldId;
      const row = sourceCdef.find((item) => Number(item.pairId) === pairId);
      if (!row) throw new Error('Stock Cdef pair ' + pairId + ' is missing.');
      return { pairId: phase * 10000 + newId, size: row.size };
    });
    const entriesPath = path.join(root, 'cdef-entries.json');
    fs.writeFileSync(entriesPath, JSON.stringify(entries, null, 2) + '\n');
    const cdefOut = path.join(root, 'CdefDatabase.new.jsfb');
    const cdefResult = spawnSync(process.execPath, [path.join(TOOLS, 'append_2k26_cdef_entry.js'), cdefDatabase, cdefOut, '--entries', entriesPath], { encoding: 'utf8' });
    if (cdefResult.status !== 0) throw new Error((cdefResult.stderr || cdefResult.stdout || 'Cdef append failed').trim());
    writeSharedTable(path.join(sharedTablesRoot, 'Cutscene', 'CdefDatabase.jsfb'), fs.readFileSync(cdefOut));

    // Registry row with a unique f7 key.
    const assemblyStock = fs.readFileSync(assemblySource);
    const label = labelFromAssembly(assemblyStock);
    const identityLabel = label ? String(newId) + label.slice(String(oldId).length) : String(newId) + '_ENT_SINGLE_Additive';
    writeSharedTable(path.join(sharedTablesRoot, 'Cutscene', 'CutsceneNoRegistry.jsfb'), (() => {
      const out = path.join(root, 'CutsceneNoRegistry.new.jsfb');
      appendRegistry(cutsceneNoRegistry, out, oldId, newId, nameString, identityLabel);
      return fs.readFileSync(out);
    })());

    // Assembly.
    writeNew(path.join(staging, 'Cutscene', 'CutsceneAssembly', newId + '.jsfb'), rebaseAssembly(assemblySource, oldId, newId));

    // Bake and verify.
    const cakPath = path.join(root, plan.folder.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') + '_' + newId + '.cak');
    ensureNewFile(cakPath);
    const build = buildCak(staging, cakPath, { oodlePath: activeOodle, helperPath: activeHelper, allowSharedSdb: true });
    const session = openArchive(cakPath, {});
    const entriesOut = session.files.map((file) => ({ name: file.name, expandedSize: file.expandedSize, storedSize: file.storedSize, hash: file.hash }));
    const suspicious = entriesOut.filter((entry) => new RegExp('(^|/)1[0-4]0*' + oldId + '\\.|(^|/)' + oldId + '\\.jsfb$', 'i').test(entry.name));
    const key = deriveArchiveKeyV99(path.basename(cakPath));
    const result = {
      ...report,
      output: cakPath,
      staging,
      bytes: fs.statSync(cakPath).size,
      sha256: sha256(fs.readFileSync(cakPath)),
      archiveName: session.archiveName,
      archiveKey: session.key,
      derivedKey: key,
      keyMatchesBasename: session.key === key,
      lane16: lane16(path.basename(cakPath)),
      fileCount: entriesOut.length,
      entries: entriesOut,
      suspiciousOldPaths: suspicious,
      build: { verified: build.verified, payloadVerified: build.payloadVerified, textureDatabase: build.textureDatabase, warnings: build.warnings || [] }
    };
    fs.writeFileSync(path.join(root, 'report.json'), JSON.stringify(result, null, 2) + '\n');
    log('additive: ' + plan.folder + ' -> ' + newId + ' (' + result.fileCount + ' entries)');
    return result;
  }

  return { classifyMod: classifyModWithStock, planMod, allocateId, prepareSharedSdb, convert, preflightTooling: resolveTooling, isIdFree: (id) => isIdFree(Number(id), loadTables()), stockCsaVariant, YES_MODS, PARTIAL_MODS, NO_MODS, ADDITIVE_START, TOOLING_STATUS };
}

module.exports = { createAdditiveEntranceConverter, classifyMod, deriveAdditiveName, normalizeAdditiveName, prepareSharedSdbBuffer, lane16, YES_MODS, PARTIAL_MODS, NO_MODS, ADDITIVE_START, TOOLING_STATUS };
