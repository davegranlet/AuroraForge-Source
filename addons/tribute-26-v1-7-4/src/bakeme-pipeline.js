'use strict';

// Aurora Forge — TRIBUTE 26 BakeMe application pipeline (clean-room).
//
// Implements the capability slice identified in SPEC.md §7.1: the file-level
// BakeMe validate / backup / apply / restore pipeline plus the measured
// `Config.ini` contract (SPEC §3.1). There is no plugin host here; the
// reference product is a WinForms data editor and this module is the offline
// file pipeline Aurora owns in its place.
//
// Safety contract:
//   * every write is confined to an explicitly supplied target tree;
//   * the overlay must live outside the target tree (no self-copy, no escape);
//   * `Hide\HideCtrlData.hidelink.jsfb` is never staged, backed up or restored;
//   * symlinks are never followed;
//   * backups are numbered 01..99, never overwritten, and refused when full;
//   * apply fails closed: one missing target means nothing is written;
//   * restore takes a pre-restore snapshot before it touches BakeMe\.
//
// JSFB structure is checked with the existing `aurora-formats/jsfb` reader;
// this module does not contain a second JSFB parser.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const REPO = path.resolve(__dirname, '..', '..', '..');
const jsfb = require(path.join(REPO, 'animation', 'tools', 'aurora-formats', 'jsfb.js'));
const archive = require('./bakeme-archive.js');

const SCHEMA = 'aurora-forge-bakeme-pipeline/v1';
const MAX_BACKUPS = 99;
const PROTECTED_REL = 'hide/hidectrldata.hidelink.jsfb';
const BACKUP_RE = /^BACKUP_(\d{2})\.dat$/;
const CONFIG_NAME = 'Config.ini';

// Measured Config.ini contract (SPEC §3.1). Unknown keys and sections are
// preserved on write; they are rejected by `setConfigValue` unless
// `allowUnknown` is set, so a typo cannot silently invent configuration.
const MEASURED_KEYS = {
  PATHS: ['GamePath', 'SavePath', 'CakeviewPath'],
  SDB: ['Language', 'BannerImageID'],
  CUSTOM: ['CustomBannerImagePath'],
  LABELS: ['LabelColor'],
};

class PipelineError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details || null;
  }
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();
}

// True when `target` is strictly inside `root` (never equal, never outside).
function isInside(root, target) {
  const rel = path.relative(root, target);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function isProtectedRel(rel) {
  return rel.toLowerCase() === PROTECTED_REL;
}

function requireDirectory(file, code, label) {
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    throw new PipelineError(code, `${label} not found: ${file}`);
  }
  if (!stat.isDirectory()) throw new PipelineError(code, `${label} is not a directory: ${file}`);
  return file;
}

function resolveRoot(root) {
  if (typeof root !== 'string' || root.trim() === '') {
    throw new PipelineError('USAGE', 'a root directory is required');
  }
  const resolved = path.resolve(root);
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch {
    throw new PipelineError('ROOT_NOT_FOUND', `root not found: ${resolved}`);
  }
  if (!stat.isDirectory()) throw new PipelineError('ROOT_NOT_A_DIR', `root is not a directory: ${resolved}`);
  return {
    root: resolved,
    bakeMe: path.join(resolved, 'BakeMe'),
    vanilla: path.join(resolved, 'BACKUP_DATA', 'VANILLA'),
    config: path.join(resolved, CONFIG_NAME),
  };
}

// Recursively enumerate a tree. Symlinks and other non-regular entries are
// reported separately and never followed.
function enumerateTree(dir) {
  const files = [];
  const directories = [];
  const links = [];
  const walk = (abs, rel) => {
    let entries;
    try {
      entries = fs.readdirSync(abs, { withFileTypes: true });
    } catch (error) {
      throw new PipelineError('READ_DIR_FAILED', `cannot read directory ${abs}: ${error.message}`);
    }
    for (const entry of entries) {
      const childAbs = path.join(abs, entry.name);
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) {
        links.push(childRel);
        continue;
      }
      if (entry.isDirectory()) {
        directories.push(childRel);
        walk(childAbs, childRel);
      } else if (entry.isFile()) {
        files.push({ abs: childAbs, rel: childRel });
      } else {
        links.push(childRel);
      }
    }
  };
  walk(dir, '');
  files.sort((a, b) => a.rel.localeCompare(b.rel));
  directories.sort((a, b) => a.localeCompare(b));
  links.sort((a, b) => a.localeCompare(b));
  return { files, directories, links };
}

function assertNoLinks(tree, label) {
  if (tree.links.length > 0) {
    throw new PipelineError(
      'SYMLINK_NOT_ALLOWED',
      `${label} contains ${tree.links.length} link(s) or special file(s); refusing to follow them (first: ${tree.links[0]})`,
    );
  }
}

function assertNoProtected(tree, label) {
  const hit = tree.files.find((file) => isProtectedRel(file.rel));
  if (hit) {
    throw new PipelineError(
      'PROTECTED_FILE_PRESENT',
      `${label} contains the protected entitlement file ${hit.rel}; Aurora never touches it`,
    );
  }
}

function listBackupNumbers(root) {
  const numbers = new Set();
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const match = entry.name.match(BACKUP_RE);
    if (match) numbers.add(Number(match[1]));
  }
  return numbers;
}

function backupPath(root, number) {
  return path.join(root, `BACKUP_${String(number).padStart(2, '0')}.dat`);
}

function validateBackupNumber(value) {
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_BACKUPS) {
    throw new PipelineError('INVALID_BACKUP_NUMBER', `Invalid backup number: ${value} (must be 1-${MAX_BACKUPS})`);
  }
  return parsed;
}

function checkJsfb(file) {
  let buffer;
  try {
    buffer = fs.readFileSync(file.abs);
  } catch (error) {
    return { rel: file.rel, ok: false, error: `cannot read: ${error.message}` };
  }
  const result = jsfb.validate(buffer);
  if (result.ok) {
    return { rel: file.rel, ok: true, identifier: result.identifier, bytes: buffer.length };
  }
  return { rel: file.rel, ok: false, error: result.error };
}

// --- Config.ini ---------------------------------------------------------

// Line-oriented INI parse that keeps every raw line (comments, blank lines,
// unknown sections, unknown keys, duplicate keys) so the writer can preserve
// them byte-for-byte.
function parseIni(text) {
  const bom = text.charCodeAt(0) === 0xfeff;
  if (bom) text = text.slice(1);
  const lines = [];
  const re = /([^\r\n]*)(\r\n|\n|\r|$)/g;
  let match;
  while ((match = re.exec(text)) !== null) {
    if (match[0] === '') break;
    lines.push({ text: match[1], eol: match[2] || '' });
    if (re.lastIndex >= text.length) break;
  }
  const entries = [];
  const sections = {};
  let section = '';
  for (const line of lines) {
    const trimmed = line.text.trim();
    if (trimmed === '' || trimmed.startsWith(';') || trimmed.startsWith('#')) {
      entries.push({ kind: 'blank', line });
      continue;
    }
    const header = trimmed.match(/^\[([^\]]+)\]$/);
    if (header) {
      section = header[1].trim();
      entries.push({ kind: 'section', section, line });
      if (!sections[section]) sections[section] = {};
      continue;
    }
    const keyValue = trimmed.match(/^([^=]+)=(.*)$/);
    if (keyValue) {
      const key = keyValue[1].trim();
      const value = keyValue[2].trim();
      entries.push({ kind: 'key', section, key, value, line });
      if (!sections[section]) sections[section] = {};
      sections[section][key] = value;
      continue;
    }
    entries.push({ kind: 'bare', line });
  }
  return { bom, lines, entries, sections };
}

function renderIni(parsed) {
  return parsed.lines.map((line) => line.text + line.eol).join('');
}

function readConfig(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    throw new PipelineError('CONFIG_NOT_FOUND', `cannot read ${CONFIG_NAME}: ${error.message}`);
  }
  const parsed = parseIni(text);
  return {
    ok: true,
    file,
    bom: parsed.bom,
    sections: parsed.sections,
    entries: parsed.entries,
    measured: measuredView(parsed.sections),
  };
}

function measuredView(sections) {
  const view = {};
  for (const [section, keys] of Object.entries(MEASURED_KEYS)) {
    view[section] = {};
    for (const key of keys) {
      view[section][key] = sections[section] && Object.prototype.hasOwnProperty.call(sections[section], key)
        ? sections[section][key]
        : null;
    }
  }
  return view;
}

function writeConfigAtomic(file, parsed) {
  const dir = path.dirname(file);
  const temporary = path.join(dir, `.${path.basename(file)}.tmp-${process.pid}-${Date.now()}`);
  const text = renderIni(parsed);
  const payload = Buffer.from((parsed.bom ? '\ufeff' : '') + text, 'utf8');
  fs.writeFileSync(temporary, payload);
  try {
    fs.renameSync(temporary, file);
  } catch (error) {
    try {
      fs.unlinkSync(temporary);
    } catch {
      /* best effort */
    }
    throw new PipelineError('CONFIG_WRITE_FAILED', `cannot write ${file}: ${error.message}`);
  }
}

function validateConfigValue(section, key, value) {
  if (section === 'LABELS' && key === 'LabelColor') {
    if (!/^[0-9a-fA-F]{8}$/.test(value)) {
      throw new PipelineError('INVALID_LABEL_COLOR', `LabelColor must be exactly 8 hex digits, got ${JSON.stringify(value)}`);
    }
  }
}

// Set one measured key, preserving everything else. Creates the file when it
// does not exist. Returns the before/after values.
function setConfigValue(file, section, key, value, options = {}) {
  if (typeof section !== 'string' || section.trim() === '') throw new PipelineError('USAGE', 'section is required');
  if (typeof key !== 'string' || key.trim() === '') throw new PipelineError('USAGE', 'key is required');
  if (typeof value !== 'string') throw new PipelineError('USAGE', 'value must be a string');
  section = section.trim();
  key = key.trim();
  const allowUnknown = Boolean(options.allowUnknown);
  if (!allowUnknown) {
    const allowed = MEASURED_KEYS[section];
    if (!allowed) throw new PipelineError('UNKNOWN_SECTION', `unknown section [${section}]; measured sections are ${Object.keys(MEASURED_KEYS).join(', ')}`);
    if (!allowed.includes(key)) throw new PipelineError('UNKNOWN_KEY', `unknown key ${key} in [${section}]; measured keys are ${allowed.join(', ')}`);
  }
  validateConfigValue(section, key, value);

  let parsed;
  let before = null;
  if (fs.existsSync(file)) {
    parsed = parseIni(fs.readFileSync(file, 'utf8'));
  } else {
    parsed = parseIni('');
    parsed.bom = false;
  }

  let changed = false;
  let inserted = false;
  for (const entry of parsed.entries) {
    if (entry.kind === 'key' && entry.section === section && entry.key === key) {
      before = entry.value;
      entry.value = value;
      entry.line.text = `${key}=${value}`;
      changed = true;
    }
  }
  if (!changed) {
    before = null;
    const firstWithEol = parsed.lines.find((line) => line.eol !== '');
    const eol = firstWithEol ? firstWithEol.eol : '\n';
    // A file without a trailing newline would glue the inserted line onto the
    // last entry; normalize it first.
    const lastLine = parsed.lines[parsed.lines.length - 1];
    if (lastLine && lastLine.eol === '') lastLine.eol = eol;
    const sectionExists = parsed.entries.some((entry) => entry.kind === 'section' && entry.section === section);
    const insertions = [];
    if (!sectionExists) {
      insertions.push({ kind: 'section', section, line: { text: `[${section}]`, eol } });
    }
    insertions.push({ kind: 'key', section, key, value, line: { text: `${key}=${value}`, eol } });
    // Insert after the last key of the section, or right after its header.
    let insertAt = parsed.entries.length;
    if (sectionExists) {
      for (let i = parsed.entries.length - 1; i >= 0; i -= 1) {
        const entry = parsed.entries[i];
        if (entry.kind === 'key' && entry.section === section) {
          insertAt = i + 1;
          break;
        }
        if (entry.kind === 'section' && entry.section === section) {
          insertAt = i + 1;
          break;
        }
      }
    }
    parsed.entries.splice(insertAt, 0, ...insertions);
    // Keep the render line list in sync with entries (they are parallel).
    parsed.lines.splice(insertAt, 0, ...insertions.map((entry) => entry.line));
    inserted = true;
  }

  if (!parsed.sections[section]) parsed.sections[section] = {};
  parsed.sections[section][key] = value;

  writeConfigAtomic(file, parsed);
  const reread = readConfig(file);
  if (reread.sections[section][key] !== value) {
    throw new PipelineError('CONFIG_WRITE_FAILED', `read-back of ${file} did not contain ${section}/${key}=${value}`);
  }
  return {
    ok: true,
    file,
    section,
    key,
    value,
    before,
    changed: changed || inserted,
    inserted,
    bom: reread.bom,
    sections: reread.sections,
  };
}

// --- validate -----------------------------------------------------------

function validate(root, options = {}) {
  const errors = [];
  const warnings = [];
  const resolved = path.resolve(root);
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch {
    throw new PipelineError('ROOT_NOT_FOUND', `root not found: ${resolved}`);
  }
  if (!stat.isDirectory()) throw new PipelineError('ROOT_NOT_A_DIR', `root is not a directory: ${resolved}`);

  const bakeMe = path.join(resolved, 'BakeMe');
  const vanilla = path.join(resolved, 'BACKUP_DATA', 'VANILLA');
  const configPath = path.join(resolved, CONFIG_NAME);

  const requireBakeMe = !options.skipBakeMe;
  const requireVanilla = !options.skipVanilla;
  const requireConfig = options.requireConfig !== false;

  if (requireBakeMe) {
    try {
      requireDirectory(bakeMe, 'BAKEME_NOT_FOUND', 'BakeMe folder');
    } catch (error) {
      errors.push(`${error.code}: ${error.message}`);
    }
  }
  if (requireVanilla) {
    try {
      requireDirectory(vanilla, 'BACKUP_DATA_NOT_FOUND', 'BACKUP_DATA folder');
    } catch (error) {
      errors.push(`${error.code}: ${error.message}`);
    }
  }
  let configExists = false;
  try {
    configExists = fs.statSync(configPath).isFile();
  } catch {
    configExists = false;
  }
  if (requireConfig && !configExists) {
    errors.push(`CONFIG_NOT_FOUND: ${CONFIG_NAME} not found: ${configPath}`);
  }

  let bakeTree = { files: [], directories: [], links: [] };
  let vanillaTree = { files: [], directories: [], links: [] };
  if (fs.existsSync(bakeMe)) {
    try {
      bakeTree = enumerateTree(bakeMe);
    } catch (error) {
      errors.push(`${error.code}: ${error.message}`);
    }
  }
  if (fs.existsSync(vanilla)) {
    try {
      vanillaTree = enumerateTree(vanilla);
    } catch (error) {
      errors.push(`${error.code}: ${error.message}`);
    }
  }

  if (bakeTree.links.length) {
    errors.push(`SYMLINK_NOT_ALLOWED: BakeMe contains ${bakeTree.links.length} link(s) (first: ${bakeTree.links[0]})`);
  }
  const protectedHit = bakeTree.files.find((file) => isProtectedRel(file.rel));
  if (protectedHit) {
    errors.push(`PROTECTED_FILE_PRESENT: BakeMe contains ${protectedHit.rel}; Aurora never touches it`);
  }

  const bakeRels = new Set(bakeTree.files.map((file) => file.rel));
  const vanillaRels = new Set(vanillaTree.files.map((file) => file.rel));
  const missing = [...vanillaRels].filter((rel) => !bakeRels.has(rel)).sort();
  const extra = [...bakeRels].filter((rel) => !vanillaRels.has(rel)).sort();
  for (const rel of missing) {
    errors.push(`MISSING_FROM_BAKEME: ${rel} is in BACKUP_DATA/VANILLA but not in BakeMe`);
  }
  if (extra.length) {
    warnings.push(`${extra.length} BakeMe file(s) are not in BACKUP_DATA/VANILLA (first: ${extra[0]})`);
  }

  const jsfbFiles = bakeTree.files.filter((file) => file.rel.toLowerCase().endsWith('.jsfb'));
  const vanillaJsfb = vanillaTree.files.filter((file) => file.rel.toLowerCase().endsWith('.jsfb'));
  const jsfbResults = jsfbFiles.map(checkJsfb);
  const vanillaResults = vanillaJsfb.map(checkJsfb);
  for (const result of jsfbResults) {
    if (!result.ok) errors.push(`JSFB_INVALID: ${result.rel}: ${result.error}`);
  }
  for (const result of vanillaResults) {
    if (!result.ok) errors.push(`VANILLA_JSFB_INVALID: ${result.rel}: ${result.error}`);
  }

  let config = null;
  if (configExists) {
    try {
      const parsed = readConfig(configPath);
      config = {
        file: configPath,
        bom: parsed.bom,
        sections: Object.keys(parsed.sections).sort(),
        measured: parsed.measured,
      };
      const gamePath = parsed.measured.PATHS.GamePath;
      if (!gamePath) warnings.push('CONFIG_WARN: [PATHS] GamePath is empty; the reference host reports "Game Directory Not Set in Config!"');
      for (const section of Object.keys(parsed.sections)) {
        if (!MEASURED_KEYS[section]) warnings.push(`CONFIG_WARN: unknown section [${section}] is preserved but not interpreted`);
      }
    } catch (error) {
      errors.push(`CONFIG_INVALID: ${error.message}`);
    }
  }

  const backupNumbers = [...listBackupNumbers(resolved)].sort((a, b) => a - b);
  let nextBackup = 0;
  for (let n = 1; n <= MAX_BACKUPS; n += 1) {
    if (!backupNumbers.includes(n)) {
      nextBackup = n;
      break;
    }
  }

  return {
    ok: errors.length === 0,
    schema: SCHEMA,
    root: resolved,
    errors,
    warnings,
    counts: {
      bakeMeFiles: bakeTree.files.length,
      bakeMeDirectories: bakeTree.directories.length,
      vanillaFiles: vanillaTree.files.length,
      jsfbChecked: jsfbResults.length,
      jsfbValid: jsfbResults.filter((result) => result.ok).length,
      vanillaJsfbChecked: vanillaResults.length,
      missingFromBakeMe: missing.length,
      extraInBakeMe: extra.length,
      backupsPresent: backupNumbers.length,
      backupSlotsFree: MAX_BACKUPS - backupNumbers.length,
    },
    completeness: { missing, extra },
    jsfb: jsfbResults,
    vanillaJsfb: vanillaResults,
    config,
    backups: {
      numbers: backupNumbers,
      nextFree: nextBackup,
      exhausted: nextBackup === 0,
    },
  };
}

// --- backup -------------------------------------------------------------

function backup(root, options = {}) {
  const paths = resolveRoot(root);
  requireDirectory(paths.bakeMe, 'BAKEME_NOT_FOUND', 'BakeMe folder');
  const tree = enumerateTree(paths.bakeMe);
  assertNoLinks(tree, 'BakeMe');
  assertNoProtected(tree, 'BakeMe');

  const numbers = listBackupNumbers(paths.root);
  let next = 0;
  for (let n = 1; n <= MAX_BACKUPS; n += 1) {
    if (!numbers.has(n)) {
      next = n;
      break;
    }
  }
  if (next === 0) {
    throw new PipelineError(
      'BACKUP_EXHAUSTED',
      `all ${MAX_BACKUPS} backup slots are occupied; refusing to overwrite an existing backup`,
    );
  }

  const file = backupPath(paths.root, next);
  const entries = tree.files.map((entry) => ({ name: entry.rel, data: fs.readFileSync(entry.abs) }));
  const bytes = archive.writeArchive(entries);
  let fd;
  try {
    fd = fs.openSync(file, 'wx');
  } catch (error) {
    if (error.code === 'EEXIST') {
      throw new PipelineError('BACKUP_EXISTS', `backup file already exists: ${file}`);
    }
    throw new PipelineError('BACKUP_WRITE_FAILED', `cannot create ${file}: ${error.message}`);
  }
  try {
    let offset = 0;
    while (offset < bytes.length) {
      offset += fs.writeSync(fd, bytes, offset, bytes.length - offset);
    }
  } catch (error) {
    try {
      fs.closeSync(fd);
    } catch {
      /* ignore */
    }
    try {
      fs.unlinkSync(file);
    } catch {
      /* ignore */
    }
    throw new PipelineError('BACKUP_WRITE_FAILED', `cannot write ${file}: ${error.message}`);
  }
  fs.closeSync(fd);

  const verified = verifyArchiveFile(file, entries.map((entry) => entry.name));
  if (!verified.ok) {
    try {
      fs.unlinkSync(file);
    } catch {
      /* ignore */
    }
    throw new PipelineError('BACKUP_VERIFY_FAILED', `backup read-back failed: ${verified.error}`);
  }

  const after = listBackupNumbers(paths.root);
  let nextFree = 0;
  for (let n = 1; n <= MAX_BACKUPS; n += 1) {
    if (!after.has(n)) {
      nextFree = n;
      break;
    }
  }

  return {
    ok: true,
    schema: SCHEMA,
    root: paths.root,
    backupNumber: next,
    file,
    files: entries.length,
    bytes: bytes.length,
    sha256: sha256File(file),
    verified: true,
    nextFree,
  };
}

function verifyArchiveFile(file, expectedNames) {
  let entries;
  try {
    entries = archive.readArchive(fs.readFileSync(file));
  } catch (error) {
    return { ok: false, error: error.message };
  }
  const names = entries.map((entry) => entry.name).sort();
  const wanted = [...expectedNames].sort();
  if (names.length !== wanted.length || names.some((name, i) => name !== wanted[i])) {
    return { ok: false, error: 'member list does not match the staged tree' };
  }
  return { ok: true, entries };
}

// --- restore ------------------------------------------------------------

function snapshotPath(root, stamp) {
  let candidate = path.join(root, `RESTORE_SNAPSHOT_${stamp}.dat`);
  let suffix = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(root, `RESTORE_SNAPSHOT_${stamp}_${suffix}.dat`);
    suffix += 1;
  }
  return candidate;
}

function restore(root, backupNumber, options = {}) {
  const paths = resolveRoot(root);
  const number = validateBackupNumber(backupNumber);
  const file = backupPath(paths.root, number);
  if (!fs.existsSync(file)) {
    throw new PipelineError('BACKUP_NOT_FOUND', `Backup file not found: ${file}`);
  }

  let entries;
  try {
    entries = archive.readArchive(fs.readFileSync(file));
  } catch (error) {
    throw new PipelineError('ARCHIVE_INVALID', `cannot read backup ${file}: ${error.message}`);
  }
  if (entries.some((entry) => isProtectedRel(entry.name))) {
    throw new PipelineError('PROTECTED_FILE_PRESENT', `backup ${file} contains the protected entitlement file; refusing to restore it`);
  }

  const bakeMe = paths.bakeMe;
  const bakeTree = fs.existsSync(bakeMe) ? enumerateTree(bakeMe) : { files: [], directories: [], links: [] };
  assertNoLinks(bakeTree, 'BakeMe');

  if (options.dryRun) {
    return {
      ok: true,
      schema: SCHEMA,
      dryRun: true,
      root: paths.root,
      backupNumber: number,
      file,
      wouldRestore: entries.length,
      files: entries.map((entry) => entry.name),
      existingExtra: bakeTree.files.map((entry) => entry.rel).filter((rel) => !entries.some((entry) => entry.name === rel)),
      snapshot: null,
    };
  }

  // Pre-restore snapshot: the current BakeMe tree, so the restore itself is
  // reversible. It is a separate file and never consumes a 01..99 slot.
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*$/, 'Z');
  const snapshot = snapshotPath(paths.root, stamp);
  const snapshotEntries = bakeTree.files.map((entry) => ({ name: entry.rel, data: fs.readFileSync(entry.abs) }));
  const snapshotBytes = archive.writeArchive(snapshotEntries);
  let fd;
  try {
    fd = fs.openSync(snapshot, 'wx');
    let offset = 0;
    while (offset < snapshotBytes.length) {
      offset += fs.writeSync(fd, snapshotBytes, offset, snapshotBytes.length - offset);
    }
  } catch (error) {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        /* ignore */
      }
    }
    throw new PipelineError('SNAPSHOT_WRITE_FAILED', `cannot write pre-restore snapshot ${snapshot}: ${error.message}`);
  }
  fs.closeSync(fd);

  const temporary = fs.mkdtempSync(path.join(paths.root, '.restore-tmp-'));
  const written = [];
  try {
    for (const entry of entries) {
      const destination = path.join(temporary, ...entry.name.split('/'));
      if (!isInside(temporary, destination)) throw new PipelineError('ESCAPE', `archive member escapes the staging directory: ${entry.name}`);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.writeFileSync(destination, entry.data);
    }
    for (const entry of entries) {
      const staged = path.join(temporary, ...entry.name.split('/'));
      if (sha256File(staged) !== sha256Buffer(entry.data)) {
        throw new PipelineError('VERIFY_FAILED', `staged copy of ${entry.name} does not match the archive`);
      }
    }

    fs.mkdirSync(bakeMe, { recursive: true });
    for (const entry of entries) {
      const staged = path.join(temporary, ...entry.name.split('/'));
      const destination = path.join(bakeMe, ...entry.name.split('/'));
      if (!isInside(bakeMe, destination)) throw new PipelineError('ESCAPE', `archive member escapes BakeMe: ${entry.name}`);
      if (isProtectedRel(entry.name)) throw new PipelineError('PROTECTED_FILE_PRESENT', `refusing to restore ${entry.name}`);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(staged, destination);
      if (sha256File(destination) !== sha256Buffer(entry.data)) {
        throw new PipelineError('VERIFY_FAILED', `restored copy of ${entry.name} does not match the archive`);
      }
      written.push(entry.name);
    }
  } finally {
    try {
      fs.rmSync(temporary, { recursive: true, force: true });
    } catch {
      /* best effort */
    }
  }

  return {
    ok: true,
    schema: SCHEMA,
    dryRun: false,
    root: paths.root,
    backupNumber: number,
    file,
    snapshot,
    restored: written.length,
    files: written,
    bytes: entries.reduce((total, entry) => total + entry.data.length, 0),
    verified: true,
  };
}

// --- apply --------------------------------------------------------------

// Stage an overlay directory into a target tree. The overlay must live
// outside the target tree; every destination must already exist unless
// `allowNew` is set; nothing is written unless every check passes.
function apply(root, overlayDir, options = {}) {
  if (typeof overlayDir !== 'string' || overlayDir.trim() === '') {
    throw new PipelineError('USAGE', 'an overlay directory is required (--bake-me)');
  }
  const target = path.resolve(root);
  let targetStat;
  try {
    targetStat = fs.statSync(target);
  } catch {
    throw new PipelineError('ROOT_NOT_FOUND', `target tree not found: ${target}`);
  }
  if (!targetStat.isDirectory()) throw new PipelineError('ROOT_NOT_A_DIR', `target tree is not a directory: ${target}`);

  const overlay = path.resolve(overlayDir);
  let overlayStat;
  try {
    overlayStat = fs.statSync(overlay);
  } catch {
    throw new PipelineError('OVERLAY_NOT_FOUND', `overlay not found: ${overlay}`);
  }
  if (!overlayStat.isDirectory()) throw new PipelineError('OVERLAY_NOT_A_DIR', `overlay is not a directory: ${overlay}`);

  let targetReal;
  let overlayReal;
  try {
    targetReal = fs.realpathSync(target);
    overlayReal = fs.realpathSync(overlay);
  } catch (error) {
    throw new PipelineError('REALPATH_FAILED', `cannot resolve paths: ${error.message}`);
  }
  if (overlayReal === targetReal || isInside(targetReal, overlayReal)) {
    throw new PipelineError(
      'OVERLAY_INSIDE_TARGET',
      `overlay must live outside the target tree (overlay ${overlayReal}, target ${targetReal})`,
    );
  }

  const tree = enumerateTree(overlay);
  assertNoLinks(tree, 'overlay');
  const protectedHit = tree.files.find((file) => isProtectedRel(file.rel));
  if (protectedHit) {
    throw new PipelineError(
      'PROTECTED_FILE_PRESENT',
      `overlay contains the protected entitlement file ${protectedHit.rel}; refusing to stage it`,
    );
  }

  const allowNew = Boolean(options.allowNew);
  const dryRun = Boolean(options.dryRun);
  const planned = [];
  const missing = [];
  const errors = [];
  for (const file of tree.files) {
    const destination = path.resolve(target, ...file.rel.split('/'));
    if (!isInside(target, destination)) {
      errors.push(`ESCAPE: ${file.rel} resolves outside the target tree`);
      continue;
    }
    if (fs.existsSync(destination)) {
      const linkStat = fs.lstatSync(destination);
      if (linkStat.isSymbolicLink()) {
        errors.push(`TARGET_SYMLINK: refusing to replace the link ${file.rel}`);
        continue;
      }
      if (linkStat.isDirectory()) {
        errors.push(`TARGET_IS_DIR: ${file.rel} would replace a directory`);
        continue;
      }
      if (!linkStat.isFile()) {
        errors.push(`TARGET_NOT_FILE: ${file.rel} is not a regular file`);
        continue;
      }
      planned.push({ rel: file.rel, source: file.abs, target: destination, exists: true, bytes: fs.statSync(file.abs).size });
    } else if (allowNew) {
      planned.push({ rel: file.rel, source: file.abs, target: destination, exists: false, bytes: fs.statSync(file.abs).size });
    } else {
      missing.push(file.rel);
    }
  }

  if (errors.length > 0) {
    return {
      ok: false,
      schema: SCHEMA,
      dryRun,
      root: target,
      overlay,
      errors,
      missing,
      planned: planned.length,
      written: 0,
    };
  }
  if (missing.length > 0) {
    return {
      ok: false,
      schema: SCHEMA,
      dryRun,
      root: target,
      overlay,
      errors: [],
      missing: missing.sort(),
      planned: planned.length,
      written: 0,
      message: `${missing.length} target file(s) do not exist (first: ${missing[0]}); apply fails closed`,
    };
  }
  if (dryRun) {
    return {
      ok: true,
      schema: SCHEMA,
      dryRun: true,
      root: target,
      overlay,
      errors: [],
      missing: [],
      planned: planned.length,
      files: planned.map((entry) => ({ rel: entry.rel, target: entry.target, exists: entry.exists, bytes: entry.bytes })),
      written: 0,
    };
  }

  const written = [];
  for (const entry of planned) {
    const temporary = `${entry.target}.tmp-${process.pid}`;
    try {
      fs.copyFileSync(entry.source, temporary);
      if (sha256File(temporary) !== sha256File(entry.source)) {
        throw new PipelineError('COPY_VERIFY_FAILED', `staged copy of ${entry.rel} does not match the overlay`);
      }
      fs.renameSync(temporary, entry.target);
    } catch (error) {
      try {
        fs.unlinkSync(temporary);
      } catch {
        /* ignore */
      }
      throw error;
    }
    written.push(entry.rel);
  }

  return {
    ok: true,
    schema: SCHEMA,
    dryRun: false,
    root: target,
    overlay,
    errors: [],
    missing: [],
    planned: planned.length,
    written: written.length,
    files: written,
    bytes: planned.reduce((total, entry) => total + entry.bytes, 0),
  };
}

// --- handoff ------------------------------------------------------------

// Plan only. This module never launches a baker or a game; the owner runs the
// printed invocation.
function handoff(root, options = {}) {
  const paths = resolveRoot(root);
  requireDirectory(paths.bakeMe, 'BAKEME_NOT_FOUND', 'BakeMe folder');
  const config = readConfig(paths.config);
  const cakeview = options.cakeview || config.measured.PATHS.CakeviewPath || '';
  const foundryScript = path.join(REPO, 'cak-foundry', 'scripts', 'bake-v93-cli.js');
  const warnings = [];
  if (!cakeview) {
    warnings.push('CONFIG_WARN: [PATHS] CakeviewPath is empty; the reference host would not know which baker to launch');
  }
  if (!fs.existsSync(foundryScript)) {
    warnings.push(`cak-foundry bake CLI not found at ${foundryScript}; install the foundry before baking`);
  }
  return {
    ok: true,
    schema: SCHEMA,
    dryRun: true,
    root: paths.root,
    source: paths.bakeMe,
    warnings,
    cakeviewPath: cakeview || null,
    baker: {
      tool: 'cak-foundry',
      script: foundryScript,
      exists: fs.existsSync(foundryScript),
      args: ['--source', paths.bakeMe, '--output', '<output.cak>', '--game', '2k26'],
      note: 'plan only; this tool never launches a baker or a game',
    },
  };
}

module.exports = {
  SCHEMA,
  MAX_BACKUPS,
  PROTECTED_REL,
  MEASURED_KEYS,
  PipelineError,
  isInside,
  isProtectedRel,
  resolveRoot,
  enumerateTree,
  listBackupNumbers,
  backupPath,
  validateBackupNumber,
  parseIni,
  readConfig,
  setConfigValue,
  validate,
  backup,
  restore,
  apply,
  handoff,
  sha256File,
  sha256Buffer,
};
