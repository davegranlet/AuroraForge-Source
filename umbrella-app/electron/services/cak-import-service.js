'use strict';

// CAK import stage: own the reviewed folder, the scan cache and the imported
// manifest. Contract of record:
//   loaders/Secure-DataCtrlLink-WWE2K26/docs/CAK-IMPORT-UI.md
//
// This module is only an adapter. It owns no archive knowledge:
//   * the scanner is animation/tools/cak-import-scan.js
//   * the classifier is animation/tools/cak-import-fixes.js
//   * order/limit/shared-SDB rules are mod-manifest-manager.js
// A scan writes nothing. apply-fixes never deletes. commit is the only call
// that produces the loader-visible mods/manifest.imported.json.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadBundledTool } = require('./bundled-tool-path');
const { replaceFileAtomic } = require('./atomic-write');
const { classifyName, contentsOf } = require('./mod-ownership-classifier');
const { buildDeterministicCakIndex } = require('./cak-index-builder');
const { deriveArchiveKeyV99 } = require('../cak-v99-key');
const { createStockPathGuard } = require('./stock-path-guard');

const {
  validateOrder,
  validateSharedSdbProviders,
  validateCakFileConflicts,
  MAX_CAKS,
  MAX_PACKAGES
} = require('./mod-manifest-manager');

const MANIFEST_IMPORTED = 'manifest.imported.json';
const MANIFEST_VERSION = 1;
const SCAN_CACHE_LIMIT = 4;
const SCAN_IMPORTED_CAP = 32;
const SCAN_REJECTED_CAP = 500;
const REJECTS_PAGE_LIMIT = 50;
const REJECTS_PAGE_MAX = 500;
const GAME_ID = 'wwe2k26';
const GAME_RUNNING_MESSAGE = 'Close WWE 2K26 before changing mod files.';
const STALE_SCAN_MESSAGE = 'That scan is no longer available. Scan the folder again.';
const OUTSIDE_FOLDER_MESSAGE = 'Aurora only changes files inside the import folder.';
const NOT_IN_SCAN_MESSAGE = 'Manifest refused: a listed file is not part of this scan. Scan the folder again.';
const NOTHING_FIXABLE_MESSAGE = 'Nothing in this list can be fixed by Aurora. Choose a different folder or remove these files yourself.';
const IMPORT_UNAVAILABLE_MESSAGE = 'The import check is not available in this build yet.';

// Fixed user-facing reasons (CAK-IMPORT-UI.md section 5). The scanner's own
// technical text travels in `detail`, never in `reason`.
const REASONS = Object.freeze({
  'not-a-cak': 'This file could not be opened as a CAK archive, so nothing was added.',
  'catalog-names': 'This file could not be opened as a CAK archive, so nothing was added.',
  'wrong-key': 'This file could not be opened as a CAK archive, so nothing was added.',
  truncated: 'This file could not be opened as a CAK archive, so nothing was added.',
  'unknown-rejection': 'This file could not be opened as a CAK archive, so nothing was added.',
  'duplicate-name': 'Another mod in this folder already uses this name.',
  'older-generation': 'This archive uses a version this loader does not read.',
  'newer-generation': 'This archive uses a version this loader does not read.',
  oversized: 'This file is larger than the loader can open in one piece.',
  'table-conflict': 'This mod replaces a shared SDB file that another selected mod also replaces.',
  'cak-basename-key-mismatch': 'This CAK was renamed after it was baked. Its archive key is derived from the filename, so rename it back or rebake it under the new name.'
});

const LIMIT_REASON = 'This file was left out because the mod set already holds the 32 archives the loader reads at once.';
const DEFAULT_WHY = 'This cannot be fixed here.';
// Safe fix ids this stage may perform itself. Deliberately excludes `rename`:
// a finished CAK's basename derives its archive/payload keys, so renaming is a
// cause of breakage, not a repair (AGENTS.md; CAK-IMPORT-PIPELINE.md).
const EXECUTABLE_FIXES = new Set(['copy', 'stage', 'manifest-repair', 'manifest-normalize']);
// Repairs that need a human decision or a rebuild outside this stage. The plan
// returns them explicitly as must-ask, never as an executable action.
const MUST_ASK_FIXES = new Set(['rename', 'rebuild', 'rebake', 'rewrap', 'drop-duplicate', 'delete', 'move', 'replace-provider', 'remove-entry']);
const UNION_LIMIT_MESSAGE = 'Manifest refused: the primary and imported lists would mount more than ' + MAX_CAKS + ' CAKs, the loader limit.';
const SOURCE_CHANGED_MESSAGE = 'A file changed after the scan. Scan the folder again before importing.';
const NAME_COLLISION_MESSAGE = 'Manifest refused: a CAK with this name already exists in mods with different bytes. Nothing was overwritten and the incoming file was not renamed.';

function oneLine(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim();
}

function sha256Buffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

// Chunked so a multi-gigabyte archive cannot balloon the main process heap.
function sha256File(file) {
  const fd = fs.openSync(file, 'r');
  const hash = crypto.createHash('sha256');
  const chunk = Buffer.allocUnsafe(1024 * 1024);
  try {
    for (;;) {
      const read = fs.readSync(fd, chunk, 0, chunk.length, null);
      if (read <= 0) break;
      hash.update(chunk.subarray(0, read));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex').toUpperCase();
}

function isDirectory(candidate) {
  try {
    const stat = fs.lstatSync(candidate);
    return stat.isDirectory() && !stat.isSymbolicLink();
  } catch (_error) {
    return false;
  }
}

function isInside(parent, child) {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function newScanId() {
  return 'scan-' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomBytes(2).toString('hex');
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function createCakImportService(options) {
  const settings = options || {};
  const dialog = settings.dialog;
  const getGameRoot = typeof settings.getGameRoot === 'function' ? settings.getGameRoot : () => '';
  const getModsRoot = typeof settings.getModsRoot === 'function' ? settings.getModsRoot : () => '';
  const isGameRunning = typeof settings.isGameRunning === 'function' ? settings.isGameRunning : () => false;
  const scanCakCollisions = typeof settings.scanCakCollisions === 'function' ? settings.scanCakCollisions : null;
  const getBackupsRoot = typeof settings.getBackupsRoot === 'function' ? settings.getBackupsRoot : () => '';
  const getRollbackRoot = typeof settings.getRollbackRoot === 'function' ? settings.getRollbackRoot : () => '';
  const getJournal = typeof settings.getJournal === 'function' ? settings.getJournal : () => null;
  const copyFile = typeof settings.copyFile === 'function' ? settings.copyFile : (source, target, mode) => fs.copyFileSync(source, target, mode);
  const removeFile = typeof settings.removeFile === 'function' ? settings.removeFile : (file) => fs.unlinkSync(file);
  const openArchive = settings.openArchive;
  const readDictionary = settings.readDictionary;
  const injectedStockGuard = settings.stockPathGuard || null;
  const log = typeof settings.log === 'function' ? settings.log : () => {};
  let defaultStockGuard = null;
  let defaultStockGuardError = '';

  function stockGuard() {
    if (injectedStockGuard) return injectedStockGuard;
    if (defaultStockGuard) return defaultStockGuard;
    try {
      defaultStockGuard = createStockPathGuard();
      return defaultStockGuard;
    } catch (error) {
      defaultStockGuardError = oneLine(error.message);
      return null;
    }
  }

  const scans = new Map();

  // -------------------------------------------------------------------------
  // Engine modules (fixed names, loaded lazily so a packaged build without the
  // tool tree still starts; the panel then reports the honest "not available").
  // -------------------------------------------------------------------------

  function loadScanner() {
    if (settings.scanner && typeof settings.scanner.scanImport === 'function') return settings.scanner;
    try {
      const scanner = loadBundledTool('cak-import-scan');
      if (!scanner) {
        log('cak-import: scanner not found in the packaged tools folder or the repository layout');
        return null;
      }
      // The scanner needs a CAK reader. In a packaged app the repository tree its own
      // relative require points at does not exist, so hand it the reader this process
      // already ships rather than relying on where the file happens to sit.
      if (typeof scanner.setReader === 'function') {
        try { scanner.setReader(require('../cak-reader')); }
        catch (readerError) { log('cak-import: reader injection failed (' + oneLine(readerError.message) + ')'); }
      }
      if (typeof scanner.setStockPathGuard === 'function' && injectedStockGuard) {
        try { scanner.setStockPathGuard((names) => injectedStockGuard.check(names)); }
        catch (guardError) { log('cak-import: stock-path guard injection failed (' + oneLine(guardError.message) + ')'); }
      }
      return scanner;
    } catch (error) {
      log('cak-import: scanner unavailable (' + oneLine(error.message) + ')');
      return null;
    }
  }

  function loadFixes() {
    if (settings.fixes && typeof settings.fixes === 'object') return settings.fixes;
    try {
      const fixes = loadBundledTool('cak-import-fixes');
      if (!fixes) log('cak-import: classifier not found in the packaged tools folder or the repository layout');
      return fixes;
    } catch (error) {
      log('cak-import: classifier unavailable (' + oneLine(error.message) + ')');
      return null;
    }
  }

  // -------------------------------------------------------------------------
  // Paths
  // -------------------------------------------------------------------------

  function gameRoot() {
    const value = String(getGameRoot() || '').trim();
    return value && isDirectory(value) ? path.resolve(value) : '';
  }

  function modsRoot() {
    const installRoot = gameRoot();
    if (installRoot) return path.join(installRoot, 'mods');
    const fallback = String(getModsRoot() || '').trim();
    if (!fallback) throw new Error('Choose the WWE 2K26 folder first.');
    return path.resolve(fallback);
  }

  function importedManifestPath() {
    return path.join(modsRoot(), MANIFEST_IMPORTED);
  }

  function assertImportedManifestReadable() {
    const file = importedManifestPath();
    if (!fs.existsSync(file)) return;
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Manifest refused: the existing imported manifest is not a regular file.');
    let parsed;
    try { parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
    catch (error) { throw new Error('Manifest refused: the existing imported manifest is not valid JSON. Repair or remove it deliberately; nothing was written.'); }
    if (!parsed || parsed.version !== MANIFEST_VERSION || !Array.isArray(parsed.cakOrder) || !Array.isArray(parsed.packageOrder)) {
      throw new Error('Manifest refused: the existing imported manifest is not schema version 1. Repair it deliberately; nothing was written.');
    }
  }

  // Read-only view of the manifest this flow owns. Never repairs or rewrites it.
  function readImportedManifest() {
    let file = '';
    try {
      file = importedManifestPath();
    } catch (_error) {
      return null;
    }
    if (!fs.existsSync(file)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      return {
        version: parsed.version === MANIFEST_VERSION ? MANIFEST_VERSION : null,
        cakOrder: Array.isArray(parsed.cakOrder) ? parsed.cakOrder.slice() : [],
        packageOrder: Array.isArray(parsed.packageOrder) ? parsed.packageOrder.slice() : []
      };
    } catch (error) {
      log('cak-import: existing ' + MANIFEST_IMPORTED + ' is unreadable (' + oneLine(error.message) + ')');
      return null;
    }
  }

  // The owner's primary manifest is never written by import, but it must be
  // read for the combined mount count and duplicate-name policy.
  function readPrimaryManifest() {
    let file = '';
    try {
      file = path.join(modsRoot(), 'manifest.json');
    } catch (_error) {
      return { present: false, valid: false, order: [], error: '' };
    }
    if (!fs.existsSync(file)) return { present: false, valid: true, order: [], error: '' };
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 64 * 1024) {
        return { present: true, valid: false, order: [], error: 'manifest.json is linked, not regular, or too large.' };
      }
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      if (!parsed || parsed.version !== MANIFEST_VERSION || !Array.isArray(parsed.cakOrder)) {
        return { present: true, valid: false, order: [], error: 'manifest.json is not schema version 1 with a cakOrder array.' };
      }
      return { present: true, valid: true, order: parsed.cakOrder.map(String), error: '' };
    } catch (error) {
      return { present: true, valid: false, order: [], error: String(error.message || error) };
    }
  }

  function uniqueNames(names) {
    const seen = new Set();
    const out = [];
    for (const name of names) {
      const key = String(name).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(String(name));
    }
    return out;
  }

  function withoutPrimary(order, primaryOrder) {
    const primary = new Set(primaryOrder.map((name) => String(name).toLowerCase()));
    return uniqueNames(order.filter((name) => !primary.has(String(name).toLowerCase())));
  }

  function isPlainCakName(name) {
    return typeof name === 'string'
      && name.length > 0
      && !/[\\/:]/.test(name)
      && /\.cak$/i.test(name)
      && path.basename(name) === name;
  }

  function isRegularAt(file) {
    try {
      const stat = fs.lstatSync(file);
      return stat.isFile() && !stat.isSymbolicLink();
    } catch (_error) {
      return false;
    }
  }

  // A scan may point at any folder. Refuse files that the never-move classifier
  // recognises as app-owned, Hide, music, generated or unreadable, even when
  // they were not listed in the game manifests.
  function classifyImportSource(row) {
    let contents = {};
    if (typeof openArchive === 'function') {
      try {
        contents = contentsOf(openArchive(row.path, typeof readDictionary === 'function' ? readDictionary() : {}));
      } catch (error) {
        return { ownership: 'unknown', protected: true, reason: 'The archive could not be opened for classification: ' + oneLine(error.message) };
      }
    }
    return classifyName(row.file, { contents, manifest: {}, selectionEnabled: null, regular: true, symlink: false });
  }

  // "add" keeps whatever the imported manifest already lists, so the scanner
  // must see that manifest. Without a configured game (or for "replace") the
  // scan runs against an empty baseline directory: nothing is written there.
  function scanBaseline(mode) {
    const root = gameRoot();
    if (mode === 'add' && root) return root;
    const sandbox = path.join(os.tmpdir(), 'auroraforge-cak-import', 'empty-baseline');
    fs.mkdirSync(sandbox, { recursive: true });
    return sandbox;
  }

  // -------------------------------------------------------------------------
  // Scan
  // -------------------------------------------------------------------------

  function runScan(folder, mode) {
    const scanner = loadScanner();
    if (!scanner) throw new Error(IMPORT_UNAVAILABLE_MESSAGE);
    const existing = mode === 'add' ? readImportedManifest() : null;
    const knownCaks = existing ? existing.cakOrder.slice() : [];
    // Contract 3.8 shape first; the shipped scanner's own entry point second.
    if (typeof scanner.scanImportFolder === 'function') {
      return scanner.scanImportFolder({
        folder,
        knownCaks,
        maxCaks: MAX_CAKS,
        maxPackages: MAX_PACKAGES,
        openArchive,
        readDictionary,
        log
      });
    }
    if (typeof scanner.scanImport === 'function') {
      // dryRun: the panel's scan is a report, not a staging action. The scanner
      // still reads the baseline manifest for its duplicate-name rule.
      return scanner.scanImport({ gameDir: scanBaseline(mode), importDir: folder, dryRun: true });
    }
    throw new Error(IMPORT_UNAVAILABLE_MESSAGE);
  }

  function classifyFix(entry) {
    const fix = entry.fix && typeof entry.fix === 'object' ? entry.fix : null;
    if (!fix) return { fixAvailable: false, fixId: null, action: '', why: oneLine(entry.why) || DEFAULT_WHY };
    const fixId = oneLine(fix.id || fix.kind || fix.type) || 'rebuild';
    return {
      fixAvailable: entry.fixable === true,
      fixId,
      action: oneLine(fix.summary || fix.action),
      why: oneLine(entry.why) || DEFAULT_WHY
    };
  }

  function normalizeScan(raw, folder, mode) {
    const accepted = Array.isArray(raw && raw.imported)
      ? raw.imported
      : (Array.isArray(raw && raw.accepted) ? raw.accepted : []);
    const rejectedSource = Array.isArray(raw && raw.rejected) ? raw.rejected : [];

    const imported = accepted.map((entry) => {
      const file = String(entry.file || path.basename(String(entry.path || '')));
      const full = String(entry.path || path.join(folder, file));
      let sha256 = oneLine(entry.sha256).toUpperCase();
      if (!sha256) {
        try {
          sha256 = sha256File(full);
        } catch (error) {
          log('cak-import: could not hash ' + file + ' (' + oneLine(error.message) + ')');
        }
      }
      const key = Number.isInteger(entry.archiveKey) ? entry.archiveKey : entry.key;
      const stockPathHits = Array.isArray(entry.stockPathHits)
        ? entry.stockPathHits.map((item) => String(item)).filter(Boolean)
        : [];
      return {
        file,
        relative: String(entry.relative || file).replace(/\\/g, '/'),
        path: full,
        bytes: Number(entry.bytes) || 0,
        sha256,
        entryCount: Number(entry.entryCount || entry.files) || 0,
        archiveKey: Number.isInteger(key) ? key : null,
        stockPathHits,
        stockPathGuardError: oneLine(entry.stockPathGuardError)
      };
    });

    const rejected = rejectedSource.map((entry, index) => {
      const file = String(entry.file || path.basename(String(entry.path || '')));
      const reasonCode = oneLine(entry.code || entry.reasonCode || entry.scanCode) || 'unknown-rejection';
      const fix = classifyFix(entry);
      return {
        id: 'rej-' + String(index + 1).padStart(4, '0'),
        file,
        path: String(entry.path || path.join(folder, file)),
        bytes: Number(entry.bytes) || 0,
        reasonCode,
        reason: entry.scanCode === 'limit-exceeded' ? LIMIT_REASON : (REASONS[reasonCode] || REASONS['unknown-rejection']),
        fixAvailable: fix.fixAvailable,
        fixId: fix.fixAvailable ? fix.fixId : null,
        fixDetail: entry.fix && typeof entry.fix === 'object' ? entry.fix : null,
        detail: oneLine(entry.reason || entry.plain).slice(0, 500),
        action: fix.action,
        why: fix.why
      };
    });

    const extraSkipped = rejected.filter((entry) => entry.reasonCode === 'limit-exceeded').length;
    const warnings = Array.isArray(raw && raw.warnings) ? raw.warnings.map(oneLine).filter(Boolean) : [];
    if (extraSkipped > 0) {
      warnings.push('Only the first ' + MAX_CAKS + ' archives are kept. ' + extraSkipped
        + ' more were left out because the loader reads at most ' + MAX_CAKS + ' mod archives at a time.');
    }
    const filesSeen = Number(raw && (raw.filesSeen || (raw.counts && raw.counts.candidates))) || (imported.length + rejected.length);

    return {
      folder,
      mode,
      filesSeen,
      imported,
      rejected,
      fixable: rejected.filter((entry) => entry.fixAvailable).length,
      limits: {
        maxCaks: MAX_CAKS,
        maxPackages: MAX_PACKAGES,
        truncated: extraSkipped > 0,
        extraSkipped
      },
      warnings,
      raw
    };
  }

  function remember(scan) {
    scans.set(scan.scanId, scan);
    while (scans.size > SCAN_CACHE_LIMIT) scans.delete(scans.keys().next().value);
    return scan;
  }

  function requireScan(scanId) {
    const scan = scans.get(String(scanId || ''));
    if (!scan) throw new Error(STALE_SCAN_MESSAGE);
    return scan;
  }

  function publicRow(row) {
    return {
      id: row.id,
      file: row.file,
      bytes: row.bytes,
      reasonCode: row.reasonCode,
      reason: row.reason,
      fixAvailable: row.fixAvailable,
      fixId: row.fixId,
      detail: row.detail
    };
  }

  function publicImported(row) {
    return {
      file: row.file,
      relative: row.relative,
      bytes: row.bytes,
      sha256: row.sha256,
      entryCount: row.entryCount,
      archiveKey: row.archiveKey,
      stockPathHits: row.stockPathHits || [],
      stockPathGuardError: row.stockPathGuardError || ''
    };
  }

  function scanResponse(scan) {
    return {
      ok: true,
      scanId: scan.scanId,
      folder: scan.folder,
      mode: scan.mode,
      startedAt: scan.startedAt,
      finishedAt: scan.finishedAt,
      counts: {
        filesSeen: scan.filesSeen,
        imported: scan.imported.length,
        rejected: scan.rejected.length,
        fixable: scan.fixable
      },
      imported: scan.imported.slice(0, SCAN_IMPORTED_CAP).map(publicImported),
      rejected: scan.rejected.slice(0, SCAN_REJECTED_CAP).map(publicRow),
      limits: scan.limits,
      warnings: scan.warnings
    };
  }

  // -------------------------------------------------------------------------
  // Fixes
  // -------------------------------------------------------------------------

  function backupRoot(kind) {
    const preferred = kind === 'fixes' ? String(getBackupsRoot() || '') : '';
    const base = preferred || String(getRollbackRoot() || '');
    return base ? path.resolve(base) : '';
  }

  function fixWhy(row) {
    return row.why || DEFAULT_WHY;
  }

  function planRows(scan, rejectIds) {
    const wanted = Array.isArray(rejectIds) && rejectIds.length
      ? new Set(rejectIds.map((id) => String(id)))
      : null;
    const rows = scan.rejected.filter((row) => (wanted ? wanted.has(row.id) : true));
    const planned = [];
    const notPlanned = [];
    for (const row of rows) {
      const fixId = String(row.fixId || '');
      if (row.fixAvailable && EXECUTABLE_FIXES.has(fixId)) {
        planned.push({
          rejectId: row.id,
          file: row.file,
          fixId,
          action: row.action || 'Copy the file without overwriting anything',
          executable: true,
          mustAsk: false,
          touchesDisk: true,
          reversible: true
        });
      } else if (row.fixAvailable) {
        // Real repairs such as rewrap/rebake/rename need the authoring folder or
        // a human decision. Never advertise them as executable and never rename
        // a finished CAK (its basename derives the archive key).
        planned.push({
          rejectId: row.id,
          file: row.file,
          fixId: fixId || 'rebuild',
          action: row.action || 'Rebuild the archive from its authoring folder',
          executable: false,
          mustAsk: true,
          touchesDisk: false,
          reversible: false,
          question: 'This repair changes the archive or its name. Aurora will not do it automatically; choose the repair yourself.'
        });
      } else {
        notPlanned.push({ rejectId: row.id, file: row.file, why: fixWhy(row) });
      }
    }
    return { planned, notPlanned };
  }

  // -------------------------------------------------------------------------
  // Public surface (IPC contract 3.1 - 3.7)
  // -------------------------------------------------------------------------

  async function chooseFolder() {
    const result = await dialog.showOpenDialog({
      title: 'Choose the folder of CAK mods to import',
      properties: ['openDirectory']
    });
    if (!result || result.canceled || !Array.isArray(result.filePaths) || !result.filePaths.length) {
      return { ok: false, canceled: true };
    }
    return { ok: true, folder: result.filePaths[0] };
  }

  function archiveKeyMatchesName(row) {
    const expected = deriveArchiveKeyV99(row.file);
    if (typeof openArchive !== 'function') return { ok: true, expected, actual: null, recovered: false };
    let session;
    try {
      session = openArchive(row.path, typeof readDictionary === 'function' ? readDictionary() : {});
    } catch (_error) {
      // The scanner already rejects unreadable archives. This guard only
      // compares keys when a real key was read.
      return { ok: true, expected, actual: null, recovered: false, skipped: true };
    }
    const actual = Number(session.key);
    if (!Number.isInteger(actual) || actual === 0) return { ok: true, expected, actual: null, recovered: false, skipped: true };
    return {
      ok: actual === Number(expected),
      expected,
      actual,
      recovered: Boolean(session.keyRecovered)
    };
  }

  function guardRenamedCaks(scan) {
    if (typeof openArchive !== 'function') return scan;
    const imported = [];
    const rejected = scan.rejected.slice();
    for (const row of scan.imported) {
      const check = archiveKeyMatchesName(row);
      if (check.ok) { imported.push(row); continue; }
      rejected.push({
        id: 'rej-rename-' + String(rejected.length + 1).padStart(4, '0'),
        file: row.file,
        path: row.path,
        bytes: row.bytes,
        reasonCode: 'cak-basename-key-mismatch',
        reason: REASONS['cak-basename-key-mismatch'],
        fixAvailable: true,
        fixId: 'rebake',
        fixDetail: { action: 'rebake', expectedArchiveKey: check.expected, actualArchiveKey: check.actual },
        detail: 'Expected archive key ' + check.expected + ' from the basename, read ' + (check.actual === null ? 'no key' : check.actual) + (check.recovered ? ' (recovered key)' : '') + '.',
        action: 'Rebake the source payload under the new name',
        why: 'A finished CAK basename derives its archive and payload keys; renaming without rebaking breaks the mount.'
      });
    }
    return {
      ...scan,
      imported,
      rejected,
      fixable: rejected.filter((entry) => entry.fixAvailable).length
    };
  }

  function scan(request) {
    const input = request || {};
    const rawFolder = String(input.folder || '').trim();
    if (!rawFolder) throw new Error('Choose the folder of CAK mods to import first.');
    const folder = path.resolve(rawFolder);
    if (!isDirectory(folder)) throw new Error('The folder no longer exists. Choose it again.');
    const mode = input.mode === 'replace' ? 'replace' : 'add';
    const startedAt = new Date().toISOString();
    const report = runScan(folder, mode);
    const finishedAt = new Date().toISOString();
    const scanId = newScanId();
    const normalized = guardRenamedCaks(normalizeScan(report, folder, mode));
    const record = remember({
      scanId,
      folder,
      mode,
      startedAt,
      finishedAt,
      filesSeen: normalized.filesSeen,
      imported: normalized.imported,
      rejected: normalized.rejected,
      fixable: normalized.fixable,
      limits: normalized.limits,
      warnings: normalized.warnings,
      report
    });
    log('cak-import: scanned ' + folder + ' — ' + record.imported.length + ' imported, ' + record.rejected.length + ' rejected');
    return scanResponse(record);
  }

  function rejects(request) {
    const input = request || {};
    const scan = requireScan(input.scanId);
    const total = scan.rejected.length;
    const offset = Math.max(0, Math.min(total, Number(input.offset) || 0));
    const requested = Number(input.limit) || REJECTS_PAGE_LIMIT;
    const limit = Math.max(1, Math.min(REJECTS_PAGE_MAX, requested));
    return {
      ok: true,
      scanId: scan.scanId,
      total,
      offset,
      limit,
      rejected: scan.rejected.slice(offset, offset + limit).map(publicRow)
    };
  }

  function planFixes(request) {
    const input = request || {};
    const scan = requireScan(input.scanId);
    const hostsPlanFixes = loadFixes();
    if (hostsPlanFixes && typeof hostsPlanFixes.planFixes === 'function') {
      const result = hostsPlanFixes.planFixes({
        scan: scan.report,
        rejectIds: Array.isArray(input.rejectIds) ? input.rejectIds.slice() : undefined,
        backupRoot: backupRoot('fixes'),
        log
      }) || {};
      return {
        ok: true,
        scanId: scan.scanId,
        planned: (Array.isArray(result.planned) ? result.planned : []).map((entry) => {
          const fixId = String(entry.fixId || entry.kind || '');
          const executable = EXECUTABLE_FIXES.has(fixId);
          return {
            ...entry,
            fixId: fixId || 'rebuild',
            executable,
            mustAsk: !executable,
            question: executable ? undefined : 'This repair changes the archive or its name. Aurora will not do it automatically; choose the repair yourself.'
          };
        }),
        notPlanned: Array.isArray(result.notPlanned) ? result.notPlanned : []
      };
    }
    // The shipped classifier exports classify() only. Same shapes, derived here,
    // and nothing is written because nothing in this folder can be repaired.
    const plan = planRows(scan, input.rejectIds);
    return { ok: true, scanId: scan.scanId, planned: plan.planned, notPlanned: plan.notPlanned };
  }

  function assertInsideFolder(scan, row) {
    if (!isInside(scan.folder, row.path)) throw new Error(OUTSIDE_FOLDER_MESSAGE);
  }

  function copyVerified(source, destinationDir, expectedSha256) {
    const name = path.basename(source);
    if (!isPlainCakName(name)) throw new Error('Only a plain .cak filename can be staged.');
    const target = path.join(destinationDir, name);
    if (fs.existsSync(target)) {
      const stat = fs.lstatSync(target);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('The destination is not a regular file: ' + name);
      const existing = sha256File(target);
      if (existing === String(expectedSha256).toUpperCase()) {
        return { status: 'already-present', target, sha256: existing };
      }
      throw new Error('A different file already uses this name; nothing was overwritten and the CAK was not renamed: ' + name);
    }
    copyFile(source, target, fs.constants.COPYFILE_EXCL);
    const installed = sha256File(target);
    if (installed !== String(expectedSha256).toUpperCase()) {
      try { removeFile(target); } catch (_error) { /* leave evidence */ }
      throw new Error('The copied file did not read back with the same hash: ' + name);
    }
    return { status: 'copied', target, sha256: installed };
  }

  // Formatting-only repair of manifest.imported.json. A semantic change
  // (order, names, packages) is explicitly refused: that is a manifest rewrite
  // decision, not an encoding repair.
  function normalizeImportedManifest(request = {}) {
    if (request.approve !== true) throw new Error('Normalizing the imported manifest needs your confirmation.');
    if (isGameRunning()) throw new Error(GAME_RUNNING_MESSAGE);
    let target = '';
    try { target = importedManifestPath(); } catch (_error) { return { ok: true, changed: false, reason: 'No game is configured.' }; }
    if (!fs.existsSync(target)) return { ok: true, changed: false, reason: 'There is no imported manifest to normalize.' };
    const stat = fs.lstatSync(target);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('The existing imported manifest is not a regular file.');
    const raw = fs.readFileSync(target, 'utf8');
    let parsed;
    try { parsed = JSON.parse(raw.replace(/^\uFEFF/, '')); }
    catch (error) { throw new Error('The imported manifest is not valid JSON; repairing its meaning needs a decision, so nothing was changed.'); }
    if (!parsed || parsed.version !== MANIFEST_VERSION || !Array.isArray(parsed.cakOrder) || !Array.isArray(parsed.packageOrder)) {
      throw new Error('The imported manifest is not schema version 1; repairing its meaning needs a decision, so nothing was changed.');
    }
    const normalized = Buffer.from(JSON.stringify({ version: MANIFEST_VERSION, cakOrder: parsed.cakOrder, packageOrder: parsed.packageOrder }, null, 2) + '\n', 'utf8');
    if (fs.readFileSync(target).equals(normalized)) return { ok: true, changed: false, target };
    const root = String(getRollbackRoot() || '');
    if (!root) throw new Error('No rollback folder is configured, so the manifest was not rewritten.');
    const timestamp = new Date().toISOString();
    const folder = path.join(root, timestamp.replace(/[:.]/g, '-'));
    fs.mkdirSync(folder, { recursive: true });
    const backup = path.join(folder, MANIFEST_IMPORTED);
    fs.copyFileSync(target, backup, fs.constants.COPYFILE_EXCL);
    const temporary = target + '.aurora-' + process.pid + '-' + Date.now() + '.tmp';
    fs.writeFileSync(temporary, normalized, { encoding: 'utf8', flag: 'wx' });
    try {
      replaceFileAtomic(target, temporary);
    } catch (error) {
      if (fs.existsSync(temporary)) fs.rmSync(temporary, { force: true });
      if (backup && !fs.existsSync(target)) fs.copyFileSync(backup, target);
      throw error;
    }
    const installedSha256 = sha256File(target);
    if (installedSha256 !== sha256Buffer(normalized)) throw new Error('The normalized manifest did not read back as written.');
    const journal = getJournal();
    if (journal && typeof journal.record === 'function') {
      journal.record({ operation: 'normalize-imported-manifest', timestamp, target, backup, installedSha256, changed: true, result: 'verified' });
    }
    return { ok: true, changed: true, target, backup, sha256: installedSha256 };
  }

  function applyFixes(request) {
    const input = request || {};
    if (input.approve !== true) throw new Error('Applying fixes needs your confirmation.');
    if (isGameRunning()) throw new Error(GAME_RUNNING_MESSAGE);
    const scan = requireScan(input.scanId);
    const wanted = Array.isArray(input.rejectIds) && input.rejectIds.length
      ? new Set(input.rejectIds.map((id) => String(id)))
      : null;
    const targets = scan.rejected.filter((row) => (wanted ? wanted.has(row.id) : true));
    // Path guard first: no target outside the scanned folder is ever touched.
    targets.forEach((row) => assertInsideFolder(scan, row));

    const executable = targets.filter((row) => row.fixAvailable && EXECUTABLE_FIXES.has(String(row.fixId)));
    const mustAsk = targets.filter((row) => row.fixAvailable && !EXECUTABLE_FIXES.has(String(row.fixId))).map((row) => ({
      rejectId: row.id,
      file: row.file,
      fixId: row.fixId || 'rebuild',
      action: row.action || 'Rebuild the archive from its authoring folder',
      reason: 'This repair changes the archive bytes or its name. Aurora will not do it automatically; choose the repair yourself.'
    }));
    const root = backupRoot('fixes');
    const applied = [];
    const failed = [];

    for (const row of executable) {
      try {
        if (row.fixId === 'manifest-normalize' || row.fixId === 'manifest-repair') {
          const result = normalizeImportedManifest({ approve: true });
          applied.push({ rejectId: row.id, file: row.file, fixId: row.fixId, result });
          continue;
        }
        if (row.fixId === 'stage') {
          if (!root) throw new Error('No backup folder is configured, so nothing was changed.');
          const folder = path.join(root, 'import-fixes-' + stamp());
          fs.mkdirSync(folder, { recursive: true });
          fs.copyFileSync(row.path, path.join(folder, path.basename(row.path)), fs.constants.COPYFILE_EXCL);
          if (!isPlainCakName(row.file)) throw new Error('Only a plain .cak filename can be staged.');
          const gameRootValue = gameRoot();
          if (!gameRootValue) throw new Error('Choose the WWE 2K26 folder first.');
          const imports = path.join(gameRootValue, 'imports');
          fs.mkdirSync(imports, { recursive: true });
          const result = copyVerified(row.path, imports, sha256File(row.path));
          applied.push({ rejectId: row.id, file: row.file, fixId: row.fixId, backup: path.join(folder, path.basename(row.path)), ...result });
          continue;
        }
        if (row.fixId === 'copy') {
          const detail = row.fixDetail || {};
          const destination = String(detail.destinationFolder || input.destinationFolder || '').trim();
          if (!destination) {
            mustAsk.push({ rejectId: row.id, file: row.file, fixId: row.fixId, action: 'Copy the file', reason: 'No destination folder was supplied, so nothing was changed.' });
            continue;
          }
          if (!root) throw new Error('No backup folder is configured, so nothing was changed.');
          const folder = path.join(root, 'import-fixes-' + stamp());
          fs.mkdirSync(folder, { recursive: true });
          fs.copyFileSync(row.path, path.join(folder, path.basename(row.path)), fs.constants.COPYFILE_EXCL);
          fs.mkdirSync(destination, { recursive: true });
          const result = copyVerified(row.path, path.resolve(destination), sha256File(row.path));
          applied.push({ rejectId: row.id, file: row.file, fixId: row.fixId, backup: path.join(folder, path.basename(row.path)), ...result });
          continue;
        }
        mustAsk.push({ rejectId: row.id, file: row.file, fixId: row.fixId, reason: 'This repair has no safe executor in this build.' });
      } catch (error) {
        failed.push({ rejectId: row.id, file: row.file, fixId: row.fixId, error: oneLine(error.message) });
      }
    }

    const stillRejected = targets.filter((row) => {
      const appliedRow = applied.find((entry) => entry.rejectId === row.id);
      const failedRow = failed.find((entry) => entry.rejectId === row.id);
      return !appliedRow || Boolean(failedRow);
    });
    return {
      ok: failed.length === 0,
      applied,
      failed,
      mustAsk,
      stillRejected,
      rescanRecommended: applied.length > 0,
      rescanRan: false,
      message: applied.length ? '' : NOTHING_FIXABLE_MESSAGE
    };
  }

  function availablePackages(existing) {
    const names = new Set((existing && existing.packageOrder ? existing.packageOrder : []).map(String));
    const root = gameRoot();
    const soundRoot = root ? path.join(root, 'sound') : '';
    if (soundRoot && isDirectory(soundRoot)) {
      for (const entry of fs.readdirSync(soundRoot, { withFileTypes: true })) {
        if (!entry.isFile() || entry.isSymbolicLink()) continue;
        if (/^custom.*\.pck$/i.test(entry.name)) names.add(entry.name);
      }
    }
    return Array.from(names);
  }

  function collisionValidation(caks, primaryOrder) {
    const summary = { collisions: 'scanned', sharedSdbConflicts: 0, unreadableEnabled: 0, hideProviders: [], unionMount: 0 };
    if (typeof scanCakCollisions !== 'function') {
      throw new Error('Cannot verify shared SDB uniqueness. Run the CAK scan and resolve unreadable archives before saving the mod manifest.');
    }
    // The validation union is everything the loader will mount: primary order
    // plus the imported order after primary duplicates are removed.
    const enabledOrder = uniqueNames([...(primaryOrder || []), ...caks]);
    const result = scanCakCollisions({ includeImports: true });
    const enabled = new Set(enabledOrder.map((name) => String(name).toLowerCase()));
    const report = result && result.report ? result.report : null;
    if (report) {
      summary.sharedSdbConflicts = (report.sdbCollisions || []).filter((entry) => (entry.providers || [])
        .map((provider) => String(provider.archive || '').toLowerCase())
        .filter((archive) => enabled.has(archive)).length > 1).length;
      summary.hideProviders = (report.hideProviders || []).filter((archive) => enabled.has(String(archive).toLowerCase()));
    }
    summary.unreadableEnabled = (result && Array.isArray(result.errors) ? result.errors : [])
      .filter((entry) => enabled.has(String(entry.archive || '').toLowerCase())).length;
    summary.unionMount = enabledOrder.length;
    validateSharedSdbProviders(enabledOrder, result);
    validateCakFileConflicts(enabledOrder, result);
    if (summary.hideProviders.length > 1) {
      throw new Error('Manifest refused: more than one enabled CAK provides Hide/HideCtrlData.hidelink.jsfb ('
        + summary.hideProviders.join(', ') + '). Aurora will not choose the active Hide provider.');
    }
    return summary;
  }

  function commit(request) {
    const input = request || {};
    if (isGameRunning()) throw new Error(GAME_RUNNING_MESSAGE);
    const scan = requireScan(input.scanId);
    const targetRoot = modsRoot();
    assertImportedManifestReadable();
    if (path.resolve(scan.folder) === path.resolve(targetRoot) || isInside(targetRoot, scan.folder)) {
      throw new Error('Manifest refused: choose an import folder outside the game mods folder. Importing from mods would copy a file onto itself.');
    }

    const importedNames = scan.imported.map((row) => row.file);
    const lookup = new Map(importedNames.map((name) => [name.toLowerCase(), name]));
    const requestedCaks = Array.isArray(input.cakOrder) && input.cakOrder.length
      ? input.cakOrder.slice()
      : importedNames.slice();
    const selected = requestedCaks.map((name) => {
      const match = typeof name === 'string' ? lookup.get(name.toLowerCase()) : null;
      if (!match) throw new Error(NOT_IN_SCAN_MESSAGE);
      return match;
    });
    validateOrder(selected, importedNames, MAX_CAKS, 'CAK');

    const existing = readImportedManifest();
    const mode = input.mode === 'replace' || input.mode === 'add'
      ? input.mode
      : (scan.mode === 'replace' ? 'replace' : 'add');
    const existingOrder = existing && Array.isArray(existing.cakOrder) ? existing.cakOrder.map(String) : [];
    const importsRoot = path.join(path.dirname(targetRoot), 'imports');
    const staleRemoved = [];
    const needsStaging = [];
    const usableExisting = existingOrder.filter((name) => {
      if (selected.some((item) => item.toLowerCase() === name.toLowerCase())) return true;
      if (isRegularAt(path.join(targetRoot, name))) return true;
      if (isRegularAt(path.join(importsRoot, name))) { needsStaging.push(name); return false; }
      staleRemoved.push(name);
      return false;
    });
    // mode "add" is additive: keep existing entries that still exist, drop
    // entries whose file is gone from both mods and imports (reported, never
    // silently retained), and append only the newly selected files.
    const unicodeKeys = new Map();
    for (const name of (mode === 'replace' ? selected : [...usableExisting, ...selected])) {
      const key = String(name).normalize('NFC').toLowerCase();
      if (unicodeKeys.has(key) && unicodeKeys.get(key) !== name) {
        throw new Error('Manifest refused: case/Unicode collision between "' + unicodeKeys.get(key) + '" and "' + name + '". Rename is not a safe repair; import a rebaked CAK under one final name.');
      }
      unicodeKeys.set(key, name);
    }
    const mergedOrder = mode === 'replace'
      ? uniqueNames(selected)
      : uniqueNames([...usableExisting, ...selected]);

    const primary = readPrimaryManifest();
    if (primary.present && !primary.valid) {
      throw new Error('Manifest refused: the owner manifest.json is unreadable (' + primary.error + '). Repair it deliberately before importing.');
    }
    const importedMount = withoutPrimary(mergedOrder, primary.order);
    const union = uniqueNames([...primary.order, ...importedMount]);
    if (union.length > MAX_CAKS) {
      throw new Error(UNION_LIMIT_MESSAGE + ' Primary lists ' + primary.order.length
        + ' and the merged import would list ' + importedMount.length
        + ' (' + union.length + ' unique). Remove or disable entries before importing; no file was copied.');
    }

    // Overwrite is a deliberate, separately approved mode. Additive/import mode
    // never replaces an existing file or a stock asset path.
    const overwriteAllowed = input.overwrite === true && input.approveOverwrite === true;
    const overwrittenStockPaths = [];

    // Source verification: a file replaced or deleted after the scan is refused.
    const selectedRows = selected.map((name) => scan.imported.find((row) => row.file === name));
    for (const row of selectedRows) {
      if (!isPlainCakName(row.file)) throw new Error('Manifest refused: an imported name is not a plain .cak filename.');
      const source = row.path;
      if (!fs.existsSync(source)) throw new Error(SOURCE_CHANGED_MESSAGE + ' Missing: ' + row.file);
      const stat = fs.lstatSync(source);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Manifest refused: ' + row.file + ' is not a regular file.');
      const sha256 = sha256File(source);
      if (!row.sha256 || sha256 !== String(row.sha256).toUpperCase()) throw new Error(SOURCE_CHANGED_MESSAGE + ' Changed: ' + row.file);
      const keyCheck = archiveKeyMatchesName(row);
      if (!keyCheck.ok) throw new Error('Manifest refused: ' + row.file + ' was renamed after baking; its archive key no longer matches the filename. Rename it back or rebake it under the new name.');
    }
    if (!overwriteAllowed) {
      for (const row of selectedRows) {
        if (row.stockPathGuardError) {
          throw new Error('Manifest refused: the stock-path guard could not verify ' + row.file + ' (' + row.stockPathGuardError + '). Choose overwrite mode explicitly or repair the catalog; nothing was copied.');
        }
        const hits = Array.isArray(row.stockPathHits) ? row.stockPathHits : [];
        if (hits.length) {
          throw new Error('Manifest refused: ' + row.file + ' provides stock asset path(s) (' + hits.slice(0, 5).join(', ')
            + (hits.length > 5 ? ', and ' + (hits.length - 5) + ' more' : '') + '). Choose overwrite mode explicitly to allow it; nothing was overwritten.');
        }
      }
    } else {
      for (const row of selectedRows) {
        if (row.stockPathGuardError) {
          throw new Error('Manifest refused: the stock-path guard could not verify ' + row.file + ' (' + row.stockPathGuardError + ') even in overwrite mode; nothing was copied.');
        }
        for (const hit of row.stockPathHits || []) overwrittenStockPaths.push({ file: row.file, path: hit });
      }
    }
    for (const row of selectedRows) {
      const classification = classifyImportSource(row);
      if (classification.protected) {
        throw new Error('Manifest refused: ' + row.file + ' is classified "' + classification.ownership
          + '" and must stay where it is (' + classification.reason + ').');
      }
    }

    fs.mkdirSync(targetRoot, { recursive: true });
    const alreadyPresent = [];
    const toCopy = [];
    const toReplace = [];
    // Pre-check every destination before the first write. Additive mode never
    // overwrites; overwrite mode requires approveOverwrite and keeps a verified
    // copy of the displaced file before the replacement is accepted.
    for (const row of selectedRows) {
      const target = path.join(targetRoot, row.file);
      if (!fs.existsSync(target)) { toCopy.push({ row, target }); continue; }
      const stat = fs.lstatSync(target);
      if (!stat.isFile() || stat.isSymbolicLink()) {
        throw new Error('Manifest refused: the destination for ' + row.file + ' is not a regular file.');
      }
      const existingSha256 = sha256File(target);
      if (existingSha256 === String(row.sha256).toUpperCase()) {
        alreadyPresent.push({ file: row.file, target, sha256: existingSha256 });
        continue;
      }
      if (!overwriteAllowed) throw new Error(NAME_COLLISION_MESSAGE + ' File: ' + row.file);
      toReplace.push({ row, target, previousSha256: existingSha256 });
    }

    const validation = collisionValidation(importedMount, primary.order);
    if (validation.unionMount > MAX_CAKS) throw new Error(UNION_LIMIT_MESSAGE);

    const timestamp = new Date().toISOString();
    const created = [];
    const replaced = [];
    let manifestWritten = false;
    let manifestRestored = true;
    let manifestTarget = '';
    let manifestBackup = '';
    try {
      for (const item of toCopy) {
        const temporary = item.target + '.aurora-' + process.pid + '-' + Date.now() + '.tmp';
        copyFile(item.row.path, temporary, fs.constants.COPYFILE_EXCL);
        try {
          const copiedSha256 = sha256File(temporary);
          if (copiedSha256 !== String(item.row.sha256).toUpperCase()) {
            throw new Error('The copied file did not read back with the same hash: ' + item.row.file);
          }
          fs.renameSync(temporary, item.target);
        } catch (error) {
          if (fs.existsSync(temporary)) {
            try { removeFile(temporary); } catch (_cleanupError) { /* leave evidence */ }
          }
          throw error;
        }
        const installedSha256 = sha256File(item.target);
        if (installedSha256 !== String(item.row.sha256).toUpperCase()) {
          throw new Error('The installed file did not read back with the same hash: ' + item.row.file);
        }
        created.push({ file: item.row.file, target: item.target, sha256: installedSha256 });
      }

      for (const item of toReplace) {
        const rollbackRoot = String(getRollbackRoot() || '');
        if (!rollbackRoot) throw new Error('No rollback folder is configured, so the existing file was not replaced: ' + item.row.file);
        const backupDir = path.join(rollbackRoot, 'overwrite-' + timestamp.replace(/[:.]/g, '-'));
        fs.mkdirSync(backupDir, { recursive: true });
        const backup = path.join(backupDir, item.row.file);
        fs.copyFileSync(item.target, backup, fs.constants.COPYFILE_EXCL);
        if (sha256File(backup) !== item.previousSha256) {
          throw new Error('The overwrite backup did not verify for ' + item.row.file + '; nothing was replaced.');
        }
        const temporary = item.target + '.aurora-' + process.pid + '-' + Date.now() + '.tmp';
        copyFile(item.row.path, temporary, fs.constants.COPYFILE_EXCL);
        try {
          const copiedSha256 = sha256File(temporary);
          if (copiedSha256 !== String(item.row.sha256).toUpperCase()) {
            throw new Error('The copied file did not read back with the same hash: ' + item.row.file);
          }
          replaceFileAtomic(item.target, temporary);
          try { removeFile(temporary); } catch (_cleanupError) { /* staged copy already consumed */ }
        } catch (error) {
          if (fs.existsSync(temporary)) {
            try { removeFile(temporary); } catch (_cleanupError) { /* leave evidence */ }
          }
          if (!fs.existsSync(item.target) && fs.existsSync(backup)) {
            try { fs.copyFileSync(backup, item.target); } catch (_restoreError) { /* reported below */ }
          }
          throw error;
        }
        const installedSha256 = sha256File(item.target);
        if (installedSha256 !== String(item.row.sha256).toUpperCase()) {
          throw new Error('The replaced file did not read back with the same hash: ' + item.row.file);
        }
        replaced.push({ file: item.row.file, target: item.target, sha256: installedSha256, previousSha256: item.previousSha256, backup });
      }

      const requestedPackages = Array.isArray(input.packageOrder) ? input.packageOrder.slice() : (existing ? existing.packageOrder : []);
      const packages = validateOrder(requestedPackages, availablePackages(existing), MAX_PACKAGES, 'Package');

      const target = importedManifestPath();
      const data = Buffer.from(JSON.stringify({ version: MANIFEST_VERSION, cakOrder: importedMount, packageOrder: packages }, null, 2) + '\n', 'utf8');
      const dataSha256 = sha256Buffer(data);

      let backup = '';
      let previousSha256 = '';
      if (fs.existsSync(target)) {
        const stat = fs.lstatSync(target);
        if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('The existing imported manifest is not a regular file.');
        const root = String(getRollbackRoot() || '');
        if (!root) throw new Error('No rollback folder is configured, so the existing imported manifest was not replaced.');
        const folder = path.join(root, timestamp.replace(/[:.]/g, '-'));
        fs.mkdirSync(folder, { recursive: true });
        backup = path.join(folder, MANIFEST_IMPORTED);
        fs.copyFileSync(target, backup, fs.constants.COPYFILE_EXCL);
        previousSha256 = sha256File(backup);
      }

      // BOM-free bytes, written to a temporary sibling and renamed into place.
      const temporary = target + '.aurora-' + process.pid + '-' + Date.now() + '.tmp';
      fs.writeFileSync(temporary, data, { encoding: 'utf8', flag: 'wx' });
      try {
        replaceFileAtomic(target, temporary);
        try { removeFile(temporary); } catch (_cleanupError) { /* staged copy already consumed */ }
      } catch (error) {
        try { if (fs.existsSync(temporary)) removeFile(temporary); } catch (_cleanupError) { /* leave evidence */ }
        if (backup && !fs.existsSync(target)) fs.copyFileSync(backup, target);
        throw error;
      }
      manifestWritten = true;
      manifestTarget = target;
      manifestBackup = backup;

      const installedSha256 = sha256File(target);
      if (installedSha256 !== dataSha256) throw new Error('The imported manifest did not read back as written, so the change was not accepted.');

      // Deterministic loader sidecars: imported entries are included, enabled
      // flags follow the final mount union, and stale/missing archives are not
      // indexed. A failure here rolls the commit back.
      const finalScan = scanCakCollisions();
      const index = buildDeterministicCakIndex({ modsRoot: targetRoot, collisionResult: finalScan, cakOrder: union });

      let operationId = '';
      const journal = getJournal();
      if (journal && typeof journal.record === 'function') {
        try {
          const operation = journal.record({
            operation: 'commit-cak-import',
            timestamp,
            target,
            backup,
            previousSha256,
            installedSha256,
            mode,
            caks: importedMount.length,
            packages: packages.length,
            copied: created.map((entry) => entry.file),
            replaced: replaced.map((entry) => entry.file),
            overwrittenStockPaths,
            alreadyPresent: alreadyPresent.map((entry) => entry.file),
            unionMount: union.length,
            result: 'verified'
          });
          operationId = operation && operation.id ? operation.id : '';
        } catch (journalError) {
          log('cak-import: journal record failed (' + oneLine(journalError.message) + ')');
        }
      }

      const warnings = [];
      if (staleRemoved.length) warnings.push('Removed stale imported entries whose files no longer exist: ' + staleRemoved.join(', '));
      if (needsStaging.length) warnings.push('Imported entries still waiting in imports (not mounted): ' + needsStaging.join(', '));
      const primaryAlreadyLists = mergedOrder.filter((name) => primary.order.some((item) => item.toLowerCase() === name.toLowerCase()));

      return {
        ok: true,
        importedManifest: target,
        sha256: installedSha256,
        caks: importedMount.length,
        packages: packages.length,
        copied: created,
        replaced,
        overwrittenStockPaths,
        alreadyPresent,
        primaryAlreadyLists,
        staleRemoved,
        needsStaging,
        skippedRejected: scan.rejected.length,
        operationId,
        validation,
        index,
        warnings,
        limits: { maxCaks: MAX_CAKS, unionMount: union.length, primaryCount: primary.order.length, importedCount: importedMount.length }
      };
    } catch (error) {
      // Restore the previous imported manifest if this run had already written
      // it, then undo only the files this commit created. Pre-existing mods are
      // untouched.
      if (manifestWritten) {
        try {
          if (manifestBackup && fs.existsSync(manifestBackup)) fs.copyFileSync(manifestBackup, manifestTarget);
          else if (fs.existsSync(manifestTarget)) fs.unlinkSync(manifestTarget);
          manifestRestored = true;
        } catch (restoreError) {
          log('cak-import: rollback could not restore the imported manifest (' + oneLine(restoreError.message) + ')');
        }
      }
      if (manifestRestored) {
        for (const item of created) {
          try {
            if (fs.existsSync(item.target) && sha256File(item.target) === item.sha256) removeFile(item.target);
          } catch (cleanupError) {
            log('cak-import: rollback could not remove ' + item.file + ' (' + oneLine(cleanupError.message) + ')');
          }
        }
        for (const item of replaced) {
          try {
            if (fs.existsSync(item.backup)) {
              const restored = item.target + '.aurora-restore-' + process.pid;
              fs.copyFileSync(item.backup, restored);
              if (sha256File(restored) !== item.previousSha256) throw new Error('restore copy did not verify');
              // Displace the live file by rename; never unlink it first.
              replaceFileAtomic(item.target, restored);
            }
          } catch (cleanupError) {
            log('cak-import: rollback could not restore previous ' + item.file + ' (' + oneLine(cleanupError.message) + ')');
          }
        }
      } else {
        log('cak-import: copied files were kept because the previous imported manifest could not be restored.');
      }
      throw error;
    }
  }

  function discard(request) {
    const input = request || {};
    const scanId = String(input.scanId || '');
    if (!scans.has(scanId)) throw new Error(STALE_SCAN_MESSAGE);
    scans.delete(scanId);
    return { ok: true, discarded: true };
  }

  // Exposed for tests and for the smoke harness; not an IPC channel.
  function scanCount() {
    return scans.size;
  }

  return {
    chooseFolder,
    scan,
    rejects,
    planFixes,
    applyFixes,
    normalizeImportedManifest,
    commit,
    discard,
    scanCount
  };
}

module.exports = {
  createCakImportService,
  MAX_CAKS,
  MAX_PACKAGES,
  MANIFEST_IMPORTED,
  GAME_RUNNING_MESSAGE,
  STALE_SCAN_MESSAGE,
  OUTSIDE_FOLDER_MESSAGE,
  NOT_IN_SCAN_MESSAGE,
  NOTHING_FIXABLE_MESSAGE,
  UNION_LIMIT_MESSAGE,
  NAME_COLLISION_MESSAGE,
  SOURCE_CHANGED_MESSAGE,
  EXECUTABLE_FIXES,
  MUST_ASK_FIXES,
  REASONS
};
