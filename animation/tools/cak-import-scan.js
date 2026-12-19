'use strict';

// Read-only scanner for the CAK import stage.
//
// It inspects <game>\import\*.cak with the existing CAK reader, validates each
// archive against the loader's own contract, and proposes
// <game>\mods\manifest.imported.json plus a report next to it.
//
// It never mounts, never deletes, never copies payloads and never writes
// outside <game>\mods\. Design of record:
// loaders/Secure-DataCtrlLink-WWE2K26/docs/CAK-IMPORT-PIPELINE.md
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { classify } = require('./cak-import-fixes');

// ---------------------------------------------------------------------------
// Stock-path guard (2026-12-04). The catalog is the same bundled known-path
// file the CAK dictionary uses. A missing/empty catalog is reported and the
// caller must fail closed rather than treat the import as safe.
// ---------------------------------------------------------------------------
const SHARED_ADDITIVE_PATHS = new Set([
  'sdb/eng.sdb',
  'entrances/entrancelistdata.jsfb',
  'cutscene/csadatabase.jsfb',
  'cutscene/cdefdatabase.jsfb',
  'cutscene/cutscenenoregistry.jsfb',
  '_textures.tdb'
]);
let injectedStockPaths = null;
let injectedStockGuard = null;
let defaultStockPaths = null;
let defaultStockPathsError = '';

function setStockPaths(paths) {
  if (!paths || typeof paths[Symbol.iterator] !== 'function') throw new Error('setStockPaths needs an array of virtual paths.');
  injectedStockPaths = new Set(Array.from(paths).map(normalizeStockPath).filter(Boolean));
  return true;
}

function setStockPathGuard(guard) {
  if (guard !== null && typeof guard !== 'function') throw new Error('setStockPathGuard needs a function or null.');
  injectedStockGuard = guard;
  return true;
}

function normalizeStockPath(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\\/g, '/').replace(/^\.?\//, '').toLowerCase();
}

function stockCatalogCandidates() {
  const candidates = [path.join(__dirname, '..', '..', '..', 'data', 'cak-known-paths.json')];
  if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'app.asar', 'app', 'data', 'cak-known-paths.json'));
    candidates.push(path.join(process.resourcesPath, 'app', 'data', 'cak-known-paths.json'));
  }
  return candidates;
}

function loadDefaultStockPaths() {
  if (defaultStockPaths) return defaultStockPaths;
  for (const candidate of stockCatalogCandidates()) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      const values = parsed && typeof parsed === 'object'
        ? (Array.isArray(parsed) ? parsed : Object.values(parsed))
        : [];
      const set = new Set(values.map(normalizeStockPath).filter(Boolean));
      if (!set.size) throw new Error('the catalog contains no paths');
      defaultStockPaths = set;
      defaultStockPathsError = '';
      return defaultStockPaths;
    } catch (error) {
      defaultStockPathsError = candidate + ': ' + oneLine(error.message);
    }
  }
  if (!defaultStockPathsError) defaultStockPathsError = 'the bundled stock-path catalog was not found';
  throw new Error('The stock-path guard is unavailable: ' + defaultStockPathsError);
}

function stockPathGuardState() {
  if (injectedStockGuard) return { check: injectedStockGuard, available: true, error: '' };
  try {
    const paths = injectedStockPaths || loadDefaultStockPaths();
    return {
      check: (names) => {
        const hits = [];
        for (const raw of Array.isArray(names) ? names : []) {
          const key = normalizeStockPath(raw);
          if (!key || SHARED_ADDITIVE_PATHS.has(key)) continue;
          if (paths.has(key)) hits.push(String(raw).replace(/\\/g, '/'));
        }
        return [...new Set(hits)].sort((left, right) => left.toLowerCase().localeCompare(right.toLowerCase()));
      },
      available: true,
      error: ''
    };
  } catch (error) {
    return {
      check: () => [],
      available: false,
      error: oneLine(error.message)
    };
  }
}
// This scanner deliberately uses the low-level reader rather than the shared
// aurora-formats/cak.js dispatcher: it needs the raw session and its own error
// text, not the display-oriented summary. (The dispatcher's FDIR 9.9 rejection
// was fixed separately; see animation/tools/aurora-formats/cak.test.js.)
// The reader is resolved here when the repository layout is present, but a packaged app
// has no cak-foundry/ tree beside this file, so the host can inject its own reader with
// setReader(). Without one, the scanner says so instead of failing at require time.
let reader = null;
try {
  reader = require('../../cak-foundry/electron/cak-reader');
} catch (_readerUnavailable) {
  reader = null;
}

function setReader(candidate) {
  if (!candidate || typeof candidate.openArchive !== 'function') {
    throw new Error('setReader needs an object with openArchive().');
  }
  reader = candidate;
  return true;
}

function hasReader() {
  return Boolean(reader && typeof reader.openArchive === 'function');
}

function requireReader() {
  if (!hasReader()) throw new Error('CAK reader is not available in this build.');
  return reader;
}

const MAGIC = Buffer.from([0x46, 0x44, 0x49, 0x52, 0x09, 0x09, 0x00, 0x81]);
const MIN_ARCHIVE_BYTES = 92;
const MAX_ARCHIVE_BYTES = 8 * 1024 * 1024 * 1024;
const MAX_CAKS = 32;
const MAX_PACKAGES = 16;
const MANIFEST_VERSION = 1;
const MANIFEST_IMPORTED = 'manifest.imported.json';
const REPORT_NAME = 'import-scan-report.json';
const GAME_PROCESS = 'WWE2K26_x64.exe';
const INSTALL_MARKERS = [GAME_PROCESS, 'DataCtrlLink.log'];
const REPORT_SCHEMA = 'aurora-forge/cak-import-scan/v1';

class ImportScanError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const fail = (code, message) => { throw new ImportScanError(code, message); };
const lower = (value) => String(value).toLowerCase();
const oneLine = (value) => String(value || '').replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------------------
// Archive inspection
// ---------------------------------------------------------------------------

function baseEntry(file) {
  return {
    file: path.basename(file), path: path.resolve(file), relative: path.basename(file),
    ok: false, scanCode: '', code: '', reason: '', plain: '', fixable: false, why: '',
    files: 0, folders: 0, key: null, keyHex: null, bytes: 0, header: null,
    entryNames: [], stockPathHits: [], stockPathGuardError: '',
  };
}

function rejectEntry(entry, code, reason, header) {
  entry.ok = false; entry.scanCode = code; entry.reason = reason;
  if (header) entry.header = header;
  return entry;
}

// Maps a reader failure onto a documented rejection class. The reader is the
// only decoder; this only names *why* it refused.
function classifyReaderError(message) {
  const text = oneLine(message);
  if (/could not recognize this CAK catalog version/i.test(text)) {
    return {
      code: 'catalog-unreadable',
      reason: 'The encrypted catalog header failed structural validation: no key unlocks this archive.',
    };
  }
  return {
    code: 'catalog-structure',
    reason: `The header is readable but a catalog table is not: ${text}`,
  };
}

// Error wording handed to cak-import-fixes.classify(). Physical evidence
// (header bytes, size) outranks this text there, so the text only has to name
// the failure the scanner already proved.
const CLASSIFIER_ERROR = Object.freeze({
  'unreadable': 'The file could not be read.',
  'not-a-regular-file': 'The path is a directory or link, not an archive file.',
  'too-small': 'The file ended before the 92-byte CAK header; the archive is truncated.',
  'too-large': 'The archive is larger than the 8 GiB the loader accepts.',
  'bad-magic': 'unexpected CAK magic/version: the first bytes are not FDIR 9.9.',
  'unsupported-version': 'unsupported catalog version: the container is not FDIR 9.9.',
  'catalog-unreadable': 'The encrypted CAK catalog header failed structural validation.',
  'empty-archive': 'The catalog lists zero files, so mounting it would do nothing.',
  'no-local-payload': 'Every catalog entry references payload bytes stored outside this archive.',
  'already-listed': 'duplicate archive name: this archive is already listed in the import manifest.',
  'duplicate-name': 'duplicate archive name: another imported archive uses the same name.',
  'limit-exceeded': 'The manifest already lists the maximum of 32 CAKs, so this archive cannot be added.',
  'not-a-cak': 'not an archive: the import folder is scanned for .cak files only.',
});

// Fills in the classifier's answer so the UI never recomputes it.
function classifyEntry(entry, evidence) {
  const result = classify({
    file: entry.file,
    error: CLASSIFIER_ERROR[entry.scanCode] || entry.reason,
    bytes: entry.bytes,
    header: entry.header || undefined,
    evidence: evidence || {},
  });
  entry.code = result.code;
  entry.plain = result.plain;
  entry.fixable = result.fixable === true;
  entry.fix = result.fix || null;
  entry.why = result.why || '';
  return entry;
}

function inspectArchive(file) {
  const entry = baseEntry(file);
  let stat;
  try {
    stat = fs.lstatSync(file);
  } catch (error) {
    return rejectEntry(entry, 'unreadable', `The file could not be measured: ${oneLine(error.message)}`);
  }
  if (stat.isSymbolicLink() || !stat.isFile()) {
    return rejectEntry(entry, 'not-a-regular-file', 'A directory or link is using a .cak name; the loader requires a regular file.');
  }
  entry.bytes = stat.size;
  if (stat.size < MIN_ARCHIVE_BYTES) {
    return rejectEntry(entry, 'too-small', `Only ${stat.size} bytes; a catalog header alone needs ${MIN_ARCHIVE_BYTES}. This is usually an interrupted copy.`);
  }
  if (stat.size > MAX_ARCHIVE_BYTES) {
    return rejectEntry(entry, 'too-large', `Larger than the ${MAX_ARCHIVE_BYTES} byte archive limit the loader accepts.`);
  }

  let prefix = Buffer.alloc(8);
  let bytesRead = 0;
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    bytesRead = fs.readSync(fd, prefix, 0, 8, 0);
  } catch (error) {
    return rejectEntry(entry, 'unreadable', `The file could not be read: ${oneLine(error.message)}`);
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
  if (bytesRead !== 8) {
    return rejectEntry(entry, 'too-small', 'The file ended before its 8-byte magic and version prefix.');
  }
  // Physical magic evidence travels with every rejection so the classifier can
  // contradict a mistyped error text instead of guessing.
  entry.header = { magic: prefix.toString('latin1', 0, 4).replace(/\0/g, ''), major: prefix[4], minor: prefix[5] };
  if (entry.header.magic !== 'FDIR') {
    return rejectEntry(entry, 'bad-magic', 'The first bytes are not "FDIR"; this is a renamed archive of another type, a foreign file, or a corrupted header.');
  }
  if (!prefix.subarray(4, 8).equals(MAGIC.subarray(4, 8))) {
    const label = `${prefix[4]}.${prefix[5]}`;
    return rejectEntry(entry, 'unsupported-version', `The container is FDIR ${label}, but this loader mounts FDIR 9.9 archives only.`);
  }

  let session;
  try {
    session = requireReader().openArchive(file);
  } catch (error) {
    const { code, reason } = classifyReaderError(error.message);
    return rejectEntry(entry, code, reason);
  }

  entry.files = session.files.length;
  entry.folders = session.folders.length;
  entry.key = session.key >>> 0;
  entry.keyHex = `0x${(session.key >>> 0).toString(16).padStart(8, '0')}`;
  entry.bytes = session.archiveSize;
  entry.header = { magic: session.magic || 'FDIR', major: 9, minor: 9, words: session.header.slice() };

  if (session.files.length === 0) {
    return rejectEntry(entry, 'empty-archive', 'Structurally valid but the catalog lists zero files, so mounting it would do nothing.');
  }
  if (!session.files.some((file) => file.extractable)) {
    return rejectEntry(entry, 'no-local-payload', 'Every catalog entry points at bytes outside this archive; it cannot be mounted without companion files.');
  }

  entry.entryNames = session.files.map((file) => String(file.name || '').replace(/\\/g, '/')).filter(Boolean);
  const guard = stockPathGuardState();
  entry.stockPathGuardError = guard.available ? '' : guard.error;
  entry.stockPathHits = guard.available ? guard.check(entry.entryNames) : [];
  entry.ok = true;
  entry.scanCode = 'accepted';
  entry.code = 'accepted';
  entry.reason = `${session.files.length} file(s) in ${session.folders.length} folder(s); key recovered from the catalog.`
    + (entry.stockPathHits.length ? ` ${entry.stockPathHits.length} stock asset path(s) require explicit overwrite mode.` : '');
  return entry;
}

// ---------------------------------------------------------------------------
// Manifest handling
// ---------------------------------------------------------------------------

function entryNameProblem(name, isPackage) {
  if (typeof name !== 'string' || !name) return 'entry must be a non-empty filename';
  if (name === '.' || name === '..') return 'entry must not be a relative directory reference';
  if (/[\\/:]/.test(name)) return 'entry must be one direct-child filename';
  const folded = lower(name);
  if (isPackage) {
    if (!folded.startsWith('custom') || !folded.endsWith('.pck')) return 'package entries must match Custom*.pck';
  } else if (!folded.endsWith('.cak')) {
    return 'CAK entries must end in .cak';
  }
  return '';
}

function checkNames(list, isPackage) {
  const seen = new Set();
  list.forEach((name, index) => {
    const problem = entryNameProblem(name, isPackage);
    if (problem) fail('manifest-invalid', `${MANIFEST_IMPORTED}: entry ${index} is invalid — ${problem}.`);
    if (seen.has(lower(name))) fail('manifest-invalid', `${MANIFEST_IMPORTED}: "${name}" is listed twice (names are compared case-insensitively).`);
    seen.add(lower(name));
  });
}

function readImportedManifest(modsDir) {
  const file = path.join(modsDir, MANIFEST_IMPORTED);
  if (!fs.existsSync(file)) {
    return { present: false, path: file, manifest: { version: MANIFEST_VERSION, cakOrder: [], packageOrder: [] } };
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    fail('manifest-invalid', `${MANIFEST_IMPORTED} is not valid JSON (${oneLine(error.message)}). Delete or repair it deliberately; the scanner will not overwrite it.`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) fail('manifest-invalid', `${MANIFEST_IMPORTED} must be a JSON object.`);
  const unknown = Object.keys(parsed).filter((key) => !['version', 'cakOrder', 'packageOrder'].includes(key));
  if (unknown.length) fail('manifest-invalid', `${MANIFEST_IMPORTED} has unknown field(s): ${unknown.join(', ')}.`);
  if (parsed.version !== MANIFEST_VERSION) fail('manifest-invalid', `${MANIFEST_IMPORTED} must declare version ${MANIFEST_VERSION}.`);
  if (!Array.isArray(parsed.cakOrder) || !Array.isArray(parsed.packageOrder)) fail('manifest-invalid', `${MANIFEST_IMPORTED} requires both cakOrder and packageOrder arrays.`);
  if (parsed.cakOrder.length > MAX_CAKS) fail('manifest-invalid', `${MANIFEST_IMPORTED} lists more than ${MAX_CAKS} CAKs, past the loader limit.`);
  if (parsed.packageOrder.length > MAX_PACKAGES) fail('manifest-invalid', `${MANIFEST_IMPORTED} lists more than ${MAX_PACKAGES} packages, past the loader limit.`);
  checkNames(parsed.cakOrder, false);
  checkNames(parsed.packageOrder, true);
  return { present: true, path: file, manifest: { version: MANIFEST_VERSION, cakOrder: [...parsed.cakOrder], packageOrder: [...parsed.packageOrder] } };
}

// Must be the exact schema of mods\manifest.json, without a BOM.
function serializeManifest(manifest) {
  return Buffer.from(`${JSON.stringify({ version: MANIFEST_VERSION, cakOrder: manifest.cakOrder, packageOrder: manifest.packageOrder }, null, 2)}\n`, 'utf8');
}

// ---------------------------------------------------------------------------
// Guards
// ---------------------------------------------------------------------------

function ensureGameNotRunning(processName = GAME_PROCESS) {
  if (process.platform !== 'win32') return { name: processName, running: false };
  let output = '';
  try {
    output = execFileSync('tasklist', ['/FI', `IMAGENAME eq ${processName}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true });
  } catch (error) {
    throw new ImportScanError('game-running', `Could not verify that ${processName} is closed: ${oneLine(error.message)}`);
  }
  if (lower(output).includes(lower(processName))) {
    throw new ImportScanError('game-running', `${processName} is running. Archives mount only at startup, so close the game before importing.`);
  }
  return { name: processName, running: false };
}

function isProtectedInstall(gameDir) {
  return INSTALL_MARKERS.some((marker) => fs.existsSync(path.join(gameDir, marker)));
}

function assertInsideMods(modsDir, target) {
  const relative = path.relative(path.resolve(modsDir), path.resolve(target));
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    fail('path-outside-mods', `Refusing to write outside ${modsDir}: ${target}`);
  }
  return target;
}

// ---------------------------------------------------------------------------
// Scan
// ---------------------------------------------------------------------------

// CAKs can arrive at the imports root or inside a child folder. The child scan
// already walks nested folders; the scanner must return a row for the same
// files or the child is quarantined with "no scanner row". Rows keep the plain
// basename for the manifest while `relative` records the real source location.
const CAK_WALK_MAX_DEPTH = 30;

function findCakCandidates(importDir) {
  const out = [];
  let truncated = false;
  const walk = (directory, depth) => {
    if (depth > CAK_WALK_MAX_DEPTH) { truncated = true; return; }
    for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
      if (item.isSymbolicLink()) continue;
      const full = path.join(directory, item.name);
      if (item.isDirectory()) { walk(full, depth + 1); continue; }
      if (!item.isFile() || !lower(item.name).endsWith('.cak')) continue;
      out.push({
        file: item.name,
        relative: path.relative(importDir, full).replace(/\\/g, '/'),
        path: full
      });
    }
  };
  walk(importDir, 0);
  out.sort((left, right) => lower(left.relative).localeCompare(lower(right.relative)) || left.relative.localeCompare(right.relative));
  return { candidates: out, truncated };
}

function sortedCakNames(importDir) {
  return findCakCandidates(importDir).candidates.map((entry) => entry.file);
}

function fileSha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

// A same-named folder beside the archive ("Foo.cak" + "Foo\" or "Foo.files\")
// is the unpacked/rebuilt authoring source. It is only reported as evidence;
// the scanner never reads payloads from it and never bakes anything.
function siblingSourceFolder(importDir, name) {
  const base = name.replace(/\.cak$/i, '');
  for (const candidate of [base, `${base}.files`]) {
    const full = path.join(importDir, candidate);
    try {
      if (fs.statSync(full).isDirectory() && fs.readdirSync(full).length > 0) return full;
    } catch { /* no sibling source folder */ }
  }
  return '';
}

// True only when two files really are the same bytes; the drop-duplicate fix
// depends on this, so it is never assumed from a matching name.
function identicalTo(candidate, other) {
  try {
    if (!fs.statSync(other).isFile()) return false;
    return fileSha256(candidate) === fileSha256(other);
  } catch {
    return false;
  }
}

function scanImport(options = {}) {
  const gameDir = path.resolve(String(options.gameDir || ''));
  if (!options.gameDir) fail('usage', 'scanImport requires a gameDir.');
  if (!fs.existsSync(gameDir) || !fs.statSync(gameDir).isDirectory()) {
    fail('usage', `Game directory not found: ${gameDir}`);
  }
  const importDir = path.resolve(options.importDir || path.join(gameDir, 'import'));
  const modsDir = path.join(gameDir, 'mods');
  if (!fs.existsSync(importDir) || !fs.statSync(importDir).isDirectory()) {
    fail('import-missing', `Import folder not found: ${importDir}. Create it and place the .cak files there.`);
  }
  if (!options.dryRun) {
    const processCheck = options.processCheck;
    if (processCheck) {
      const result = processCheck(GAME_PROCESS);
      if (result && result.running) fail('game-running', `${GAME_PROCESS} is running. Close the game before importing.`);
    } else {
      ensureGameNotRunning();
    }
    if (options.confirmStaging !== true && isProtectedInstall(gameDir)) {
      fail('protected-install', `${gameDir} looks like a live WWE 2K26 install. Writing into mods is a staging action; pass --confirm-staging once staging is authorized, or use --dry-run.`);
    }
  }

  const existing = readImportedManifest(modsDir);
  const cakScan = findCakCandidates(importDir);
  const candidates = cakScan.candidates;
  const ignored = fs.readdirSync(importDir, { withFileTypes: true })
    .filter((item) => item.isFile() && !lower(item.name).endsWith('.cak'))
    .map((item) => item.name)
    .sort((left, right) => left.localeCompare(right))
    .map((name) => ({
      file: name, ok: false, scanCode: 'not-a-cak', code: 'not-a-cak',
      reason: 'Ignored: the import folder is scanned for *.cak archives only.',
      plain: 'This is not a .cak archive, so it was left out of the import scan. Place CAK archives directly in import\\.',
      fixable: false, fix: null, why: 'Only *.cak files are candidates; no other file type is inspected or mounted.',
    }));

  const existingKeys = new Set(existing.manifest.cakOrder.map(lower));
  const importKeys = new Map();
  const accepted = [];
  const rejected = [];
  const cakOrder = [...existing.manifest.cakOrder];
  const supplied = options.evidence && typeof options.evidence === 'object' ? options.evidence : {};

  for (const candidate of candidates) {
    const entry = inspectArchive(candidate.path);
    entry.file = candidate.file;
    entry.relative = candidate.relative;
    entry.inMods = fs.existsSync(path.join(modsDir, entry.file));
    const evidence = { ...(supplied[entry.file] || supplied[candidate.relative] || supplied[entry.relative] || {}) };
    const sourceFolder = siblingSourceFolder(importDir, entry.file) || siblingSourceFolder(path.dirname(candidate.path), entry.file);
    if (sourceFolder) {
      evidence.sourceFolder = evidence.sourceFolder || sourceFolder;
      // The import flow deploys the basename it was given, so that is the name
      // a rebuild must be baked under. Never a rename of the existing file.
      evidence.intendedName = evidence.intendedName || entry.file;
    }

    if (!entry.ok) {
      classifyEntry(entry, evidence);
      rejected.push(entry);
      continue;
    }

    const key = lower(entry.file);
    if (existingKeys.has(key) || importKeys.has(key)) {
      const other = existingKeys.has(key) ? path.join(modsDir, entry.file) : importKeys.get(key);
      const scanCode = existingKeys.has(key) ? 'already-listed' : 'duplicate-name';
      const duplicate = {
        ...entry, ok: false, scanCode,
        reason: scanCode === 'already-listed'
          ? `Already listed in ${MANIFEST_IMPORTED}; its position is left unchanged.`
          : `Another archive in the import folder resolves to the same manifest name (${entry.file}).`,
      };
      if (identicalTo(entry.path, other)) evidence.identicalDuplicate = true;
      classifyEntry(duplicate, evidence);
      rejected.push(duplicate);
      continue;
    }
    if (cakOrder.length >= MAX_CAKS) {
      const overflow = { ...entry, ok: false, scanCode: 'limit-exceeded', reason: `The manifest already lists ${MAX_CAKS} CAKs, the loader's limit.` };
      classifyEntry(overflow, evidence);
      rejected.push(overflow);
      continue;
    }
    importKeys.set(key, entry.path);
    cakOrder.push(entry.file);
    entry.plain = entry.reason;
    entry.fixable = false;
    entry.fix = null;
    entry.why = '';
    accepted.push(entry);
  }

  const manifest = { version: MANIFEST_VERSION, cakOrder, packageOrder: [...existing.manifest.packageOrder] };
  const manifestPath = assertInsideMods(modsDir, path.join(modsDir, MANIFEST_IMPORTED));
  const reportPath = assertInsideMods(modsDir, path.join(modsDir, REPORT_NAME));
  const serialized = serializeManifest(manifest);
  const manifestChanged = !fs.existsSync(manifestPath) || !fs.readFileSync(manifestPath).equals(serialized);

  const guardState = stockPathGuardState();
  const report = {
    schema: REPORT_SCHEMA,
    scannedAt: new Date().toISOString(),
    gameDir, importDir, modsDir,
    dryRun: options.dryRun === true,
    gameProcess: { name: GAME_PROCESS, running: false, checked: options.dryRun !== true },
    limits: { caks: MAX_CAKS, packages: MAX_PACKAGES },
    counts: { candidates: candidates.length, accepted: accepted.length, rejected: rejected.length },
    classifier: 'animation/tools/cak-import-fixes.js',
    nestedScan: { recursive: true, truncated: cakScan.truncated, maxDepth: CAK_WALK_MAX_DEPTH },
    stockPathGuard: { available: guardState.available, error: guardState.error },
    accepted,
    rejected,
    ignored,
    manifest: {
      path: manifestPath,
      present: existing.present,
      changed: manifestChanged,
      version: MANIFEST_VERSION,
      cakOrder,
      packageOrder: manifest.packageOrder,
      requiresStaging: accepted.length > 0,
    },
    reportPath,
    written: { manifest: false, report: false },
  };

  if (options.dryRun !== true) {
    fs.mkdirSync(modsDir, { recursive: true });
    if (manifestChanged) {
      fs.writeFileSync(manifestPath, serialized);
      report.written.manifest = true;
    }
    fs.writeFileSync(reportPath, Buffer.from(`${JSON.stringify(report, null, 2)}\n`, 'utf8'));
    report.written.report = true;
  }
  return report;
}

module.exports = {
  setReader,
  hasReader,
  setStockPaths,
  setStockPathGuard,
  scanImport,
  inspectArchive,
  classifyEntry,
  readImportedManifest,
  findCakCandidates,
  siblingSourceFolder,
  ensureGameNotRunning,
  isProtectedInstall,
  entryNameProblem,
  ImportScanError,
  CLASSIFIER_ERROR,
  MAGIC,
  MAX_CAKS,
  MAX_PACKAGES,
  MANIFEST_IMPORTED,
  REPORT_NAME,
  GAME_PROCESS,
  REPORT_SCHEMA,
};

if (require.main === module) {
  const argv = process.argv.slice(2);
  const flag = (name) => argv.includes(name);
  const value = (name) => {
    const index = argv.indexOf(name);
    return index < 0 ? '' : String(argv[index + 1] || '');
  };
  const positional = argv.filter((item, index) => !item.startsWith('--') && !(index > 0 && argv[index - 1] === '--import-dir'));
  const gameDir = positional[0];
  if (!gameDir) {
    console.error('Usage: node animation/tools/cak-import-scan.js <gameDir> [--dry-run] [--json] [--import-dir <path>] [--confirm-staging]');
    process.exit(2);
  }
  let report;
  try {
    report = scanImport({
      gameDir,
      importDir: value('--import-dir') || undefined,
      dryRun: flag('--dry-run'),
      confirmStaging: flag('--confirm-staging'),
    });
  } catch (error) {
    if (flag('--json')) console.log(JSON.stringify({ ok: false, code: error.code || 'error', reason: oneLine(error.message) }, null, 2));
    else console.error(`${error.code ? `[${error.code}] ` : ''}${error.message}`);
    process.exit(error.code === 'protected-install' ? 3 : error.code === 'usage' ? 2 : 1);
  }
  if (flag('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Scanned ${report.importDir}`);
    console.log(`  accepted ${report.counts.accepted}  rejected ${report.counts.rejected}  ignored ${report.ignored.length}`);
    for (const item of report.accepted) console.log(`  ACCEPT ${item.file} — ${item.files} file(s), ${item.folders} folder(s), ${item.keyHex}`);
    for (const item of report.rejected) {
      console.log(`  REJECT ${item.file} [${item.scanCode} -> ${item.code}] ${item.plain || item.reason}`);
      if (item.fixable && item.fix) console.log(`         fix: ${item.fix.summary}`);
    }
    console.log(`  manifest ${report.manifest.path}${report.written.manifest ? ' (updated)' : report.dryRun ? ' (dry run, not written)' : ' (unchanged)'}`);
    if (report.written.manifest && report.manifest.requiresStaging) console.log('  Accepted archives are still in import\\; staging them into mods\\ is a separate authorized step.');
  }
}
