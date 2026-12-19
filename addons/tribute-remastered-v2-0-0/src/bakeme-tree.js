'use strict';

// Read-only auditor for the TRIBUTE 26 Remastered install layout.
//
// Contract source: addons/tribute-remastered-v2-0-0/SPEC.md sections 1-3
// (W21, 2026-11-10). Behaviour is implemented from the specification, not
// from the reference binaries.
//
// This module never writes. It contains no mkdir/write/rename/delete call:
// every operation is a read, a stat or a directory listing.
//
// Measured facts implemented here:
//  * RosterService.MapCoreToRoot: a process directory named TCore whose parent
//    contains Tribute.exe maps to that parent; a reparse point on the path,
//    its parent or Tribute.exe aborts the mapping (SPEC 1.1).
//  * RosterService.SetRoot requires a BakeMe tree; the native check names
//    BakeMe/Roster/CharProfileTable.jsfb and BakeMe/Roster/LocationsData.jsfb
//    (SPEC 3.1). The complete native list was not recovered (SPEC section 8),
//    so the default required set is the measured subset and can be extended
//    through options.requiredFiles.
//  * BACKUP_DATA/VANILLA holds seven pristine files (SPEC 3.2) that the
//    "restore vanilla" operation copies back over BakeMe.
//  * Config.ini schema read by TributeSettings (SPEC 3.3).

const fs = require('node:fs');
const path = require('node:path');

const MISSING_DATA_MESSAGE = 'BakeMe was not found beside the program.';
const LANGUAGES = Object.freeze(['ENG', 'ARA', 'FRA', 'GER', 'ITA', 'SPA']);

// SPEC 3.1. The full TR_CheckBakeMeFiles list is native-only and was not
// recovered; do not silently treat this subset as complete.
const MEASURED_REQUIRED_FILES = Object.freeze([
  'BakeMe/Roster/CharProfileTable.jsfb',
  'BakeMe/Roster/LocationsData.jsfb',
]);

// SPEC 3.1: measured top-level BakeMe areas.
const BAKEME_AREAS = Object.freeze([
  'Animation', 'AnimSystem', 'Audio', 'Arena', 'Belts', 'Characters',
  'CreateShow', 'Cutscene', 'Environment', 'Gameplay', 'GMMode', 'Logo',
  'MatchCreator', 'MoveData', 'Movies', 'MSC', 'Particle', 'Props', 'Roster',
  'Rules', 'Sdb', 'SharedGameplay', 'Stable', 'UI',
]);

// SPEC 3.2: the seven pristine restore sources, relative to BACKUP_DATA.
const VANILLA_FILES = Object.freeze([
  'VANILLA/Characters/CharacterMapping.jsfb',
  'VANILLA/Characters/CostumesTable.jsfb',
  'VANILLA/Roster/CharProfileTable.jsfb',
  'VANILLA/Roster/RefereeSelect.jsfb',
  'VANILLA/Roster/CharMoveSetDataTable.jsfb',
  'VANILLA/Roster/LocationsData.jsfb',
  'VANILLA/MoveData/CAMMoveData.jsfb',
]);

function isFile(absPath) {
  try {
    return fs.statSync(absPath).isFile();
  } catch {
    return false;
  }
}

function isDirectory(absPath) {
  try {
    return fs.statSync(absPath).isDirectory();
  } catch {
    return false;
  }
}

// File.GetAttributes(path) & FileAttributes.ReparsePoint. Node cannot read the
// raw reparse tag without a native helper; lstat reports symlinks and Windows
// junctions, and readlink succeeds on both. Either signal means reparse point.
function isReparsePoint(absPath) {
  try {
    if (fs.lstatSync(absPath).isSymbolicLink()) return true;
  } catch {
    return false;
  }
  try {
    fs.readlinkSync(absPath);
    return true;
  } catch {
    return false;
  }
}

function trimSeparators(absPath) {
  const rooted = path.parse(absPath).root;
  const trimmed = absPath.replace(/[\\/]+$/, '');
  return trimmed.length >= rooted.length ? trimmed : rooted;
}

// Mirrors RosterService.MapCoreToRoot(processDir). Returns the resolved root
// plus the mapping decision so callers can report why a candidate was or was
// not accepted. Never throws.
function resolveRoot(candidate) {
  const input = typeof candidate === 'string' ? candidate : '';
  if (input.trim() === '') {
    return { input, root: input, mapped: false, reason: 'empty' };
  }
  let full;
  try {
    full = path.resolve(input);
  } catch {
    return { input, root: input, mapped: false, reason: 'invalid-path' };
  }
  full = trimSeparators(full);
  const name = path.basename(full);
  if (!name) {
    return { input, root: full, mapped: false, reason: 'no-directory-name' };
  }
  if (name.toLowerCase() !== 'tcore') {
    return { input, root: full, mapped: false, reason: 'not-tcore' };
  }
  const parent = path.dirname(full);
  if (!parent) {
    return { input, root: full, mapped: false, reason: 'no-parent' };
  }
  const launcher = path.join(parent, 'Tribute.exe');
  if (!isFile(launcher)) {
    return { input, root: full, mapped: false, reason: 'no-launcher' };
  }
  if (isReparsePoint(full) || isReparsePoint(parent) || isReparsePoint(launcher)) {
    return { input, root: full, mapped: false, reason: 'reparse-point' };
  }
  return { input, root: parent, mapped: true, reason: 'tcore-parent' };
}

// Mirrors TributeSettings.Read: trim each line, skip blank lines and '#', ';'
// or '//' comments, read [section] headers, then key=value on the first '='.
// Sections and keys are Ordinal (case-sensitive); a duplicate key last wins.
function parseConfigIni(text) {
  const sections = Object.create(null);
  let current = '';
  for (const rawLine of String(text).replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    const first = line[0];
    if (first === '#' || first === ';' || line.startsWith('//')) continue;
    if (first === '[') {
      // A section is only materialised when it receives a key, matching the
      // host's Dictionary, which stays empty for a header with no entries.
      const close = line.indexOf(']');
      current = close > 1 ? line.slice(1, close) : '';
      continue;
    }
    const eq = line.indexOf('=');
    if (eq > 0) {
      if (!Object.prototype.hasOwnProperty.call(sections, current)) {
        sections[current] = Object.create(null);
      }
      const key = line.slice(0, eq).trim();
      const value = line.slice(eq + 1).trim();
      sections[current][key] = value;
    }
  }
  return sections;
}

// Mirrors TributeSettings.Normalize: trim, exact Ordinal match against the six
// supported languages, otherwise ENG.
function normalizeLanguage(value) {
  const trimmed = String(value ?? '').trim();
  return LANGUAGES.includes(trimmed) ? trimmed : 'ENG';
}

function parseLabelColor(value) {
  const trimmed = String(value ?? '').trim();
  if (!/^-?\d+$/.test(trimmed)) return 0;
  const n = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(n) ? n : 0;
}

function sectionValue(sections, section, key) {
  const table = sections[section];
  if (!table || !Object.prototype.hasOwnProperty.call(table, key)) return '';
  return table[key];
}

// Reads <root>/Config.ini. Returns null when the file is absent (the shipped
// tree has no Config.ini; it is created at runtime, SPEC 1.2). The AppData
// migration source and the cakeview.path fallback are deliberately not read:
// they are machine-local, and this auditor is offline and env-var only.
function readConfig(root) {
  const configPath = path.join(root, 'Config.ini');
  const present = isFile(configPath);
  const result = {
    present,
    path: configPath,
    sections: Object.create(null),
    language: 'ENG',
    normalizedLanguage: 'ENG',
    gamePath: '',
    savePath: '',
    cakeviewPath: '',
    bannerPath: '',
    labelColor: 0,
    colors: Object.create(null),
  };
  if (!present) return result;
  let text;
  try {
    text = fs.readFileSync(configPath, 'utf8');
  } catch {
    return result;
  }
  const sections = parseConfigIni(text);
  result.sections = sections;
  result.language = sectionValue(sections, 'SDB', 'Language');
  result.normalizedLanguage = normalizeLanguage(result.language);
  result.gamePath = sectionValue(sections, 'PATHS', 'GamePath');
  result.savePath = sectionValue(sections, 'PATHS', 'SavePath');
  result.cakeviewPath = sectionValue(sections, 'PATHS', 'CakeviewPath');
  result.bannerPath = sectionValue(sections, 'CUSTOM', 'CustomBannerImagePath');
  result.labelColor = parseLabelColor(sectionValue(sections, 'LABELS', 'LabelColor'));
  const colors = sections.COLORS;
  if (colors) {
    for (const key of Object.keys(colors)) result.colors[key] = colors[key];
  }
  return result;
}

function countFilesRecursive(absPath) {
  let count = 0;
  let entries;
  try {
    entries = fs.readdirSync(absPath, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    const child = path.join(absPath, entry.name);
    if (entry.isDirectory()) {
      count += countFilesRecursive(child);
    } else if (entry.isFile()) {
      count += 1;
    }
  }
  return count;
}

function bytesIdentical(a, b) {
  let ba;
  let bb;
  try {
    ba = fs.readFileSync(a);
    bb = fs.readFileSync(b);
  } catch {
    return null;
  }
  return ba.equals(bb);
}

function auditVanilla(root) {
  const files = [];
  for (const rel of VANILLA_FILES) {
    const parts = rel.split('/');
    const vanillaPath = path.join(root, 'BACKUP_DATA', ...parts);
    const bakeMeRel = parts.slice(1).join('/');
    const bakeMePath = path.join(root, 'BakeMe', ...parts.slice(1));
    const present = isFile(vanillaPath);
    const entry = {
      path: `BACKUP_DATA/${rel}`,
      present,
      size: present ? fs.statSync(vanillaPath).size : 0,
      bakeMePath: `BakeMe/${bakeMeRel}`,
      bakeMePresent: isFile(bakeMePath),
      identicalToBakeMe: null,
    };
    if (present && entry.bakeMePresent) {
      entry.identicalToBakeMe = bytesIdentical(vanillaPath, bakeMePath);
    }
    files.push(entry);
  }
  const missing = files.filter((f) => !f.present).map((f) => f.path);
  const modified = files.filter((f) => f.identicalToBakeMe === false).map((f) => f.path);
  return {
    present: isDirectory(path.join(root, 'BACKUP_DATA', 'VANILLA')),
    dir: 'BACKUP_DATA/VANILLA',
    files,
    missing,
    modified,
    modifiedCount: modified.length,
  };
}

// Validates the optional <root>/Plugins tree (SPEC 2.1). Imported lazily so
// this module stays usable without the manifest validator.
function auditPlugins(root, options) {
  const pluginsRoot = path.join(root, 'Plugins');
  const present = isDirectory(pluginsRoot);
  const summary = { present, folderCount: 0, problems: [], plugins: [], valid: 0, skipped: 0, invalid: 0 };
  if (options.validatePlugins === false || !present) return summary;
  let catalog;
  try {
    // eslint-disable-next-line global-require
    const mod = require('./tribute-plugin-manifest');
    catalog = mod.validatePluginCatalog(pluginsRoot, {
      checkEntry: options.checkEntry !== false,
      hostAssemblyPaths: options.hostAssemblyPaths,
    });
  } catch (err) {
    summary.problems.push(`Plugins folder could not be read. ${err.message}`);
    return summary;
  }
  summary.folderCount = catalog.folders.length;
  summary.problems = catalog.problems.slice();
  summary.valid = catalog.valid;
  summary.skipped = catalog.skipped;
  summary.invalid = catalog.invalid;
  summary.plugins = catalog.folders.map((f) => ({
    folder: f.folderName,
    status: f.status,
    problem: f.problem,
    entryCheck: f.entryCheck,
  }));
  return summary;
}

// Build the structured JSON report. Never writes.
function auditBakemeTree(rootInput, options = {}) {
  const resolved = resolveRoot(rootInput);
  const root = resolved.root;
  const requiredFiles = Array.isArray(options.requiredFiles) && options.requiredFiles.length > 0
    ? options.requiredFiles
    : MEASURED_REQUIRED_FILES;
  const bakemeDir = path.join(root, 'BakeMe');
  const bakemePresent = isDirectory(bakemeDir);
  const missingRequired = [];
  for (const rel of requiredFiles) {
    if (!isFile(path.join(root, ...rel.split('/')))) missingRequired.push(rel);
  }
  const areas = {};
  for (const area of BAKEME_AREAS) {
    areas[area] = isDirectory(path.join(bakemeDir, area));
  }
  const vanilla = auditVanilla(root);
  const config = readConfig(root);
  const plugins = auditPlugins(root, options);

  const problems = [];
  if (!bakemePresent) problems.push(MISSING_DATA_MESSAGE);
  for (const rel of missingRequired) problems.push(`Missing ${rel} under ${root}`);
  for (const rel of vanilla.missing) problems.push(`Missing BACKUP_DATA/${rel}`);
  for (const rel of plugins.problems) problems.push(rel);

  const overlayOk = bakemePresent && missingRequired.length === 0 && vanilla.missing.length === 0;
  return {
    tool: 'tribute-remastered-v2-0-0/bakeme-tree',
    ok: overlayOk && problems.length === 0,
    overlayOk,
    missingDataMessage: MISSING_DATA_MESSAGE,
    root: {
      input: resolved.input,
      resolved: root,
      mapped: resolved.mapped,
      reason: resolved.reason,
    },
    bakeme: {
      present: bakemePresent,
      path: bakemeDir,
      fileCount: bakemePresent ? countFilesRecursive(bakemeDir) : 0,
      areas,
      requiredFiles: requiredFiles.slice(),
      requiredSource: Array.isArray(options.requiredFiles) && options.requiredFiles.length > 0
        ? 'option'
        : 'measured-subset',
      missingRequired,
    },
    vanilla,
    config,
    plugins,
    problems,
  };
}

module.exports = {
  MISSING_DATA_MESSAGE,
  LANGUAGES,
  MEASURED_REQUIRED_FILES,
  BAKEME_AREAS,
  VANILLA_FILES,
  isReparsePoint,
  resolveRoot,
  parseConfigIni,
  normalizeLanguage,
  readConfig,
  auditVanilla,
  auditBakemeTree,
};
