'use strict';

// One-run orchestrator for the pre-install backup/import flow.
//
// States:
//   scanning -> backed-up -> staged -> scanned -> awaiting-decision
//            -> importing -> committed | failed
//   committed -> rolled-back
//
// The service owns the run id, single-flight lock, free-space check, control-file
// undo snapshot and the deterministic final index. It never launches the game
// and refuses every mutating step while WWE2K26_x64.exe is running.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { buildDeterministicCakIndex } = require('./cak-index-builder');
const { writeJsonAtomic: writeJsonFileAtomic, replaceFileAtomic } = require('./atomic-write');
const { detectImportSource } = require('./import-detectors');
const { scanImportChildren } = require('./import-child-scan');
const { EXECUTABLE_FIXES } = require('./cak-import-service');

const SCHEMA = 'auroraforge/import-run/v1';
const TERMINAL = new Set(['committed', 'rolled-back', 'failed']);
const CONTROL_FILES = ['manifest.json', 'manifest.imported.json', 'aurora-cak-index.txt', 'aurora-mod-catalog.json', 'mod-selection.json'];
const CHUNK = 1024 * 1024;

function oneLine(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim();
}

function sha256File(file) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.allocUnsafe(CHUNK);
    for (;;) {
      const read = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (!read) break;
      hash.update(buffer.subarray(0, read));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex').toUpperCase();
}

function defaultAppDataRoot() {
  const appData = String(process.env.APPDATA || '').trim();
  return appData || path.join(os.homedir(), 'AppData', 'Roaming');
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (_error) {
    return null;
  }
}

function cakList(modsRoot) {
  if (!fs.existsSync(modsRoot)) return [];
  return fs.readdirSync(modsRoot, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.isSymbolicLink() && /\.cak$/i.test(entry.name))
    .map((entry) => ({ name: entry.name, bytes: fs.statSync(path.join(modsRoot, entry.name)).size }))
    .sort((left, right) => left.name.toLowerCase().localeCompare(right.name.toLowerCase()));
}

function detectFormat(file) {
  try {
    const fd = fs.openSync(file, 'r');
    const header = Buffer.alloc(8);
    fs.readSync(fd, header, 0, 8, 0);
    fs.closeSync(fd);
    if (header.subarray(0, 4).toString('ascii') === 'FDIR') {
      return { family: 'fdir', major: header[4], minor: header[5], native2k26: header[4] === 9 && header[5] === 9 };
    }
    return { family: 'unknown', major: null, minor: null, native2k26: false };
  } catch (_error) {
    return { family: 'unreadable', major: null, minor: null, native2k26: false };
  }
}

function manifestOrder(file) {
  const parsed = readJson(file);
  return parsed && parsed.version === 1 && Array.isArray(parsed.cakOrder) ? parsed.cakOrder.map(String) : [];
}

function unionOrder(names) {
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

function createImportRunService(options = {}) {
  const getGameRoot = typeof options.getGameRoot === 'function' ? options.getGameRoot : () => '';
  const isGameRunning = typeof options.isGameRunning === 'function' ? options.isGameRunning : () => false;
  const getAppDataRoot = typeof options.getAppDataRoot === 'function' ? options.getAppDataRoot : defaultAppDataRoot;
  const now = typeof options.now === 'function' ? options.now : () => new Date();
  const statfsSync = typeof options.statfsSync === 'function' ? options.statfsSync : fs.statfsSync;
  const backupService = options.backupService;
  const stageService = options.stageService;
  const cakImport = options.cakImport;
  const scanFinalMods = typeof options.scanFinalMods === 'function' ? options.scanFinalMods : null;
  const getCollisionReport = typeof options.getCollisionReport === 'function' ? options.getCollisionReport : null;
  const getRollbackRoot = typeof options.getRollbackRoot === 'function' ? options.getRollbackRoot : () => '';
  const additiveConverter = options.additiveConverter || null;
  const stockCsaVariant = typeof options.stockCsaVariant === 'function' ? options.stockCsaVariant
    : (additiveConverter && typeof additiveConverter.stockCsaVariant === 'function' ? additiveConverter.stockCsaVariant : null);
  const log = typeof options.log === 'function' ? options.log : () => {};
  let activeRunId = '';

  function gameRoot() {
    const value = String(getGameRoot() || '').trim();
    if (!value) throw new Error('Choose the WWE 2K26 game folder first.');
    const root = path.resolve(value);
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error('The game folder no longer exists.');
    return root;
  }

  function runsRoot() {
    return path.join(path.resolve(String(getAppDataRoot() || defaultAppDataRoot())), 'AuroraForge', 'import-runs');
  }

  function runDir(runId) {
    const safe = String(runId || '').replace(/[^A-Za-z0-9_-]/g, '-');
    if (!safe) throw new Error('That run id is not valid.');
    return path.join(runsRoot(), safe);
  }

  function writeJsonAtomic(file, value) {
    writeJsonFileAtomic(file, value);
  }

  function writeRun(record) {
    writeJsonAtomic(path.join(runDir(record.runId), 'run.json'), record);
    return record;
  }

  function readRun(runId) {
    const file = path.join(runDir(runId), 'run.json');
    if (!fs.existsSync(file)) return null;
    const parsed = readJson(file);
    return parsed && parsed.schema === SCHEMA ? parsed : null;
  }

  function listRuns() {
    const root = runsRoot();
    if (!fs.existsSync(root)) return [];
    return fs.readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => readRun(entry.name))
      .filter(Boolean)
      .sort((left, right) => String(right.createdAt || '').localeCompare(String(left.createdAt || '')));
  }

  function findActiveRun() {
    if (activeRunId) {
      const record = readRun(activeRunId);
      if (record && !TERMINAL.has(record.state)) return record;
      activeRunId = '';
    }
    const record = listRuns().find((run) => !TERMINAL.has(run.state));
    if (record) activeRunId = record.runId;
    return record || null;
  }

  function freeBytes(target) {
    try {
      const stat = statfsSync(target);
      return Number(stat.bavail) * Number(stat.bsize);
    } catch (_error) {
      return null;
    }
  }

  function planSource(request = {}) {
    const sourcePath = String(request.sourcePath || '').trim();
    if (!sourcePath) throw new Error('Choose a source folder to inspect.');
    return detectImportSource(sourcePath, { log });
  }

  function planAdditive(request = {}) {
    const sourcePath = String(request.sourcePath || '').trim();
    if (!sourcePath) throw new Error('Choose a source folder to inspect.');
    if (!additiveConverter) throw new Error('The additive converter is not configured in this build.');
    return additiveConverter.planMod(sourcePath, request.nameString);
  }

  function preflight() {
    const root = gameRoot();    const modsRoot = path.join(root, 'mods');
    const importsRoot = path.join(root, 'imports');
    const caks = cakList(modsRoot);    const cakBytes = caks.reduce((sum, entry) => sum + entry.bytes, 0);
    const requiredBytes = cakBytes * 2 + 128 * 1024 * 1024;
    const free = freeBytes(root);
    const appFree = freeBytes(runsRoot());
    return {
      ok: true,
      gameRoot: root,
      modsRoot,
      importsRoot,
      caks: caks.length,
      cakBytes,
      requiredBytes,
      freeBytes: free,
      appDataFreeBytes: appFree,
      enoughSpace: (free === null || free >= requiredBytes) && (appFree === null || appFree >= requiredBytes),
      gameRunning: isGameRunning(),
      importsValid: (() => { try { assertImportsFolder(root); return true; } catch (_error) { return false; } })(),
      activeRun: findActiveRun()
    };
  }

  function assertMutable() {
    if (isGameRunning()) throw new Error('Close WWE 2K26 before changing mod files.');
  }

  function assertSpace(root) {
    const caks = cakList(path.join(root, 'mods'));
    const required = caks.reduce((sum, entry) => sum + entry.bytes, 0) * 2 + 128 * 1024 * 1024;
    for (const target of [root, runsRoot()]) {
      const free = freeBytes(target);
      if (free !== null && free < required) {
        throw new Error('Not enough free space for a verified backup and import (need ' + Math.ceil(required / (1024 * 1024)) + ' MB).');
      }
    }
    return required;
  }

  function assertImportsFolder(root) {
    const importsRoot = path.join(root, 'imports');
    if (fs.existsSync(importsRoot)) {
      const stat = fs.lstatSync(importsRoot);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('The imports folder must be a regular local directory, not a link.');
    }
    return importsRoot;
  }

  function scanImports(root, scan) {
    return scanImportChildren(path.join(root, 'imports'), {
      scan,
      detectImportSource,
      classifyAdditive: additiveConverter && typeof additiveConverter.classifyMod === 'function'
        ? (child) => additiveConverter.classifyMod(child)
        : null,
      stockCsaVariant,
      log
    });
  }

  function buildReport(record, root, scan, childScan) {
    const modsRoot = path.join(root, 'mods');
    const importsRoot = path.join(root, 'imports');
    const children = childScan ? childScan.children : [];
    const childCounts = childScan ? childScan.counts : { children: 0, accepted: 0, convertibleAdditive: 0, mustAsk: 0, unsupportedAdapter: 0, extractArchive: 0, quarantined: 0, cakRows: 0, looseItems: 0 };
    const accepted = (scan.imported || []).map((row) => ({
      file: row.file,
      bytes: row.bytes,
      sha256: row.sha256,
      entryCount: row.entryCount,
      format: detectFormat(path.join(importsRoot, row.file)),
      status: 'accepted',
      action: 'copy-to-mods',
      selected: true
    }));
    const rejected = (scan.rejected || []).map((row) => {
      const safe = EXECUTABLE_FIXES.has(String(row.fixId));
      const mustAsk = Boolean(row.fixAvailable && !safe);
      return {
        file: row.file,
        bytes: row.bytes,
        reasonCode: row.reasonCode,
        reason: row.reason,
        detail: row.detail,
        fixAvailable: row.fixAvailable,
        fixId: row.fixId,
        autoFixable: Boolean(row.fixAvailable && safe),
        mustAsk,
        status: mustAsk ? 'must-ask' : 'quarantined',
        action: mustAsk ? 'review' : (row.fixAvailable && safe ? 'safe-fix' : 'quarantine')
      };
    });
    let collisionReport = null;
    let collisionWarning = '';
    if (getCollisionReport) {
      try {
        collisionReport = getCollisionReport({ includeImports: true });
      } catch (error) {
        collisionWarning = oneLine(error.message);
      }
    }
    const primary = manifestOrder(path.join(modsRoot, 'manifest.json'));
    const imported = manifestOrder(path.join(modsRoot, 'manifest.imported.json'));
    const projected = unionOrder([...primary, ...imported, ...accepted.map((row) => row.file)]);
    const report = {
      schema: 'auroraforge/import-report/v1',
      runId: record.runId,
      createdAt: now().toISOString(),
      planOnly: true,
      noGameWritesYet: true,
      gameRoot: root,
      counts: {
        modsCaks: record.inventory ? record.inventory.caks : 0,
        staged: record.staged ? record.staged.totals.staged : 0,
        accepted: accepted.length,
        rejected: rejected.length,
        autoFixable: rejected.filter((row) => row.autoFixable).length,
        mustAsk: rejected.filter((row) => row.mustAsk).length,
        conflicts: collisionReport && collisionReport.report ? (collisionReport.report.collisions || []).length : 0,
        projectedMount: projected.length,
        maxCaks: 32,
        children: childCounts.children,
        convertibleAdditive: childCounts.convertibleAdditive,
        unsupportedAdapter: childCounts.unsupportedAdapter,
        extractArchive: childCounts.extractArchive,
        quarantinedChildren: childCounts.quarantined,
        hasImportableChildren: Boolean(childScan && childScan.hasImportable)
      },
      accepted,
      rejected,
      children,
      childCounts,
      conflicts: collisionReport && collisionReport.report
        ? {
            file: collisionReport.report.collisions || [],
            sdb: collisionReport.report.sdbCollisions || [],
            hideProviders: collisionReport.report.hideProviders || [],
            musicProviders: collisionReport.report.musicProviders || []
          }
        : { file: [], sdb: [], hideProviders: [], musicProviders: [], warning: collisionWarning },
      limits: { maxCaks: 32, projectedMount: projected.length, overLimit: projected.length > 32 },
      warnings: [...(scan.warnings || []), ...(collisionWarning ? ['Collision report unavailable: ' + collisionWarning] : [])]
    };
    const dir = runDir(record.runId);
    writeJsonAtomic(path.join(dir, 'report.json'), report);
    const text = [
      'AuroraForge import run ' + record.runId,
      'Game: ' + root,
      'Accepted: ' + accepted.length + '  rejected: ' + rejected.length,
      'Auto-fixable: ' + report.counts.autoFixable + '  must ask: ' + report.counts.mustAsk,
      'Projected mount: ' + projected.length + ' / 32',
      ...accepted.map((row) => 'ACCEPT ' + row.file + ' (' + row.format.family + ' ' + row.format.major + '.' + row.format.minor + ')'),
      ...rejected.map((row) => 'REJECT ' + row.file + ' [' + row.reasonCode + '] ' + row.reason + (row.mustAsk ? ' (must ask)' : row.autoFixable ? ' (safe fix available)' : '')),
      ...children.map((child) => 'CHILD ' + child.name + ' [' + child.status + '] ' + (child.reason || child.kind))
    ];
    fs.writeFileSync(path.join(dir, 'report.txt'), text.join('\n') + '\n', 'utf8');
    return report;
  }

  function view(record) {
    if (!record) return null;
    const reportFile = path.join(runDir(record.runId), 'report.json');
    const report = fs.existsSync(reportFile) ? readJson(reportFile) : null;
    return { ...record, report };
  }

  function start(request = {}) {
    assertMutable();
    const root = gameRoot();
    assertImportsFolder(root);
    const active = findActiveRun();
    if (active) throw new Error('Another backup/import run is already active: ' + active.runId);
    const caks = cakList(path.join(root, 'mods'));
    if (!caks.length) throw new Error('No CAK files are present in the game mods folder.');
    if (!backupService || !stageService || !cakImport) throw new Error('The backup/import services are not configured.');
    const requiredBytes = assertSpace(root);
    const runId = 'run-' + now().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomBytes(3).toString('hex');
    const dir = runDir(runId);
    fs.mkdirSync(dir, { recursive: true });
    activeRunId = runId;
    const record = writeRun({
      schema: SCHEMA,
      runId,
      gameRoot: root,
      state: 'scanning',
      createdAt: now().toISOString(),
      updatedAt: now().toISOString(),
      requiredBytes,
      inventory: { caks: caks.length, bytes: caks.reduce((sum, entry) => sum + entry.bytes, 0) },
      backup: null,
      staged: null,
      scan: null,
      result: null,
      undo: null,
      lastError: null
    });
    try {
      record.state = 'backed-up'; record.updatedAt = now().toISOString(); writeRun(record);
      record.backup = backupService.backup({ runId, reason: 'pre-install-backup', backupRoot: request.backupRoot });
      record.backup = { runId: record.backup.runId, backupDir: record.backup.backupDir, manifest: record.backup.manifest, manifestSha256: record.backup.manifestSha256, totals: record.backup.totals };
      writeRun(record);

      record.state = 'staged'; record.updatedAt = now().toISOString(); writeRun(record);
      record.staged = stageService.stageFromMods({ approve: true, runId, names: request.names });
      record.staged = { runId: record.staged.runId, stageDir: record.staged.stageDir, stageManifest: record.staged.stageManifest, totals: record.staged.totals, records: record.staged.records, skipped: record.staged.skipped };
      writeRun(record);

      record.state = 'scanned'; record.updatedAt = now().toISOString(); writeRun(record);
      const scan = cakImport.scan({ folder: path.join(root, 'imports'), mode: 'add' });
      record.scan = { scanId: scan.scanId, folder: scan.folder, mode: scan.mode, counts: scan.counts, limits: scan.limits };
      const childScan = scanImports(root, scan);
      record.children = { counts: childScan.counts, hasImportable: childScan.hasImportable };
      writeRun(record);

      const report = buildReport(record, root, scan, childScan);
      record.state = 'awaiting-decision'; record.updatedAt = now().toISOString(); record.report = { path: path.join(dir, 'report.json'), counts: report.counts };
      writeRun(record);
      return view(record);
    } catch (error) {
      record.state = 'failed'; record.updatedAt = now().toISOString(); record.lastError = oneLine(error.message);
      try { writeRun(record); } catch (_writeError) { /* keep the original failure */ }
      activeRunId = '';
      throw error;
    }
  }

  function snapshotControls(runId, modsRoot) {
    const undoDir = path.join(runDir(runId), 'undo');
    fs.mkdirSync(undoDir, { recursive: true });
    const controls = {};
    for (const name of CONTROL_FILES) {
      const source = path.join(modsRoot, name);
      if (fs.existsSync(source) && fs.lstatSync(source).isFile()) {
        const backup = path.join(undoDir, name);
        fs.copyFileSync(source, backup, fs.constants.COPYFILE_EXCL);
        controls[name] = { existed: true, sha256: sha256File(backup), backup };
      } else {
        controls[name] = { existed: false, sha256: null, backup: null };
      }
    }
    const caks = {};
    for (const entry of cakList(modsRoot)) caks[entry.name] = sha256File(path.join(modsRoot, entry.name));
    const state = { schema: 'auroraforge/import-undo/v1', runId, createdAt: now().toISOString(), controls, caks };
    writeJsonAtomic(path.join(undoDir, 'undo.json'), state);
    return state;
  }

  function restoreControl(target, row) {
    if (!row) return { file: path.basename(target), status: 'not-tracked' };
    if (!row.existed) {
      if (fs.existsSync(target)) fs.unlinkSync(target);
      return { file: path.basename(target), status: 'removed' };
    }
    // Re-verify the undo copy, then replace by displaced rename. The old write
    // unlinked the live control file before the copy existed at the target.
    const expected = sha256File(row.backup);
    if (expected !== row.sha256) {
      throw new Error('The undo copy for ' + path.basename(target) + ' does not match its recorded hash.');
    }
    replaceFileAtomic(target, row.backup);
    if (sha256File(target) !== row.sha256) {
      throw new Error('The restored ' + path.basename(target) + ' did not verify.');
    }
    return { file: path.basename(target), status: 'restored' };
  }

  function findOverwriteBackup(name, previousSha256) {
    const root = String(getRollbackRoot() || '');
    if (!root || !fs.existsSync(root)) return '';
    let folders = [];
    try {
      folders = fs.readdirSync(root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && /^overwrite-/i.test(entry.name))
        .map((entry) => path.join(root, entry.name));
    } catch (_error) {
      return '';
    }
    folders.sort((left, right) => {
      try { return fs.statSync(right).mtimeMs - fs.statSync(left).mtimeMs; }
      catch (_error) { return 0; }
    });
    for (const folder of folders) {
      const candidate = path.join(folder, name);
      try {
        if (fs.lstatSync(candidate).isFile() && sha256File(candidate) === previousSha256) return candidate;
      } catch (_error) { /* try the next overwrite run */ }
    }
    return '';
  }

  // If cakImport.commit throws after copies landed (for example because its own
  // manifest restore failed), derive the delta from the undo snapshot so the
  // normal rollback() entry point can still remove/restore those files.
  function derivePartialResult(modsRoot, undo) {
    const before = new Map(Object.entries((undo && undo.caks) || {}));
    const copied = [];
    const replaced = [];
    for (const entry of cakList(modsRoot)) {
      const target = path.join(modsRoot, entry.name);
      const after = sha256File(target);
      if (!before.has(entry.name)) {
        copied.push({ file: entry.name, target, sha256: after });
      } else if (before.get(entry.name) !== after) {
        replaced.push({
          file: entry.name,
          target,
          sha256: after,
          previousSha256: before.get(entry.name),
          backup: findOverwriteBackup(entry.name, before.get(entry.name))
        });
      }
    }
    return { ok: false, partial: true, copied, replaced };
  }

  function commit(request = {}) {
    assertMutable();
    if (request.approve !== true) throw new Error('Committing the import needs your confirmation.');
    const runId = String(request.runId || activeRunId || '');
    const record = readRun(runId);
    if (!record) throw new Error('That import run was not found.');
    if (record.state !== 'awaiting-decision') throw new Error('That import run is not awaiting a decision.');
    if (!record.scan || !record.scan.scanId) throw new Error('The import run has no completed scan.');
    const root = gameRoot();
    if (path.resolve(record.gameRoot) !== root) throw new Error('The import run belongs to another game folder.');
    const modsRoot = path.join(root, 'mods');
    const undo = snapshotControls(runId, modsRoot);
    record.undo = undo;
    record.state = 'importing'; record.updatedAt = now().toISOString(); writeRun(record);
    let result = null;
    try {
      result = cakImport.commit({ scanId: record.scan.scanId, cakOrder: request.cakOrder, mode: 'add' });
      record.result = result;
      writeRun(record);
      const finalScan = scanFinalMods ? scanFinalMods() : null;
      if (!finalScan) throw new Error('The final CAK scan is not configured.');
      const enabled = unionOrder([
        ...manifestOrder(path.join(modsRoot, 'manifest.json')),
        ...manifestOrder(path.join(modsRoot, 'manifest.imported.json'))
      ]);
      const index = buildDeterministicCakIndex({ modsRoot, collisionResult: finalScan, cakOrder: enabled });
      for (const copied of result.copied || []) {
        const target = path.join(modsRoot, copied.file);
        if (!fs.existsSync(target) || sha256File(target) !== String(copied.sha256).toUpperCase()) {
          throw new Error('The committed CAK did not verify: ' + copied.file);
        }
      }
      record.state = 'committed'; record.updatedAt = now().toISOString(); record.completedAt = now().toISOString();
      record.result = { ...result, index: { indexSha256: index.indexSha256, catalogSha256: index.catalogSha256, caks: index.caks, files: index.files, missingEnabled: index.missingEnabled } };
      writeRun(record);
      activeRunId = '';
      return view(record);
    } catch (error) {
      // Persist enough commit state for rollback. The old code only stored a
      // result on success, so a throw after files were copied left the undo
      // snapshot unreachable ("that run has no committed import to roll back").
      if (!record.result) {
        try {
          record.result = result || derivePartialResult(modsRoot, undo);
          record.undo = undo;
        } catch (deriveError) {
          log('import-run: could not derive partial commit state (' + oneLine(deriveError.message) + ')');
        }
      }
      record.state = 'failed'; record.updatedAt = now().toISOString(); record.lastError = oneLine(error.message);
      try { writeRun(record); } catch (_writeError) { /* keep the original failure */ }
      activeRunId = '';
      throw error;
    }
  }

  function rollback(request = {}) {
    assertMutable();
    if (request.approve !== true) throw new Error('Rolling back the import needs your confirmation.');
    const runId = String(request.runId || '');
    const record = readRun(runId);
    if (!record) throw new Error('That import run was not found.');
    if (!record.undo || !record.result) throw new Error('That run has no committed import to roll back.');
    if (record.state !== 'committed' && record.state !== 'failed') throw new Error('That run cannot be rolled back from its current state.');
    const root = gameRoot();
    if (path.resolve(record.gameRoot) !== root) throw new Error('The import run belongs to another game folder.');
    const modsRoot = path.join(root, 'mods');
    const removed = [];
    const kept = [];
    for (const copied of record.result.copied || []) {
      const target = path.join(modsRoot, copied.file);
      if (!fs.existsSync(target)) { kept.push({ file: copied.file, reason: 'already gone' }); continue; }
      if (!fs.lstatSync(target).isFile() || fs.lstatSync(target).isSymbolicLink()) { kept.push({ file: copied.file, reason: 'not a regular file' }); continue; }
      if (sha256File(target) !== String(copied.sha256).toUpperCase()) { kept.push({ file: copied.file, reason: 'hash changed after import' }); continue; }
      fs.unlinkSync(target);
      removed.push(copied.file);
    }
    for (const replaced of record.result.replaced || []) {
      const target = path.join(modsRoot, replaced.file);
      if (!replaced.backup || !fs.existsSync(replaced.backup)) { kept.push({ file: replaced.file, reason: 'overwrite backup is missing' }); continue; }
      if (!fs.existsSync(target)) { kept.push({ file: replaced.file, reason: 'already gone' }); continue; }
      if (sha256File(target) !== String(replaced.sha256).toUpperCase()) { kept.push({ file: replaced.file, reason: 'hash changed after import' }); continue; }
      if (sha256File(replaced.backup) !== String(replaced.previousSha256).toUpperCase()) { kept.push({ file: replaced.file, reason: 'overwrite backup failed verification' }); continue; }
      replaceFileAtomic(target, replaced.backup);
      removed.push(replaced.file + ' (restored previous bytes)');
    }
    const controls = [];
    for (const name of CONTROL_FILES) controls.push(restoreControl(path.join(modsRoot, name), record.undo.controls[name]));
    for (const control of controls) {
      if (control.status === 'restored') {
        const expected = record.undo.controls[control.file];
        if (!expected || sha256File(path.join(modsRoot, control.file)) !== expected.sha256) {
          throw new Error('The restored ' + control.file + ' did not verify.');
        }
      }
    }
    record.state = 'rolled-back'; record.updatedAt = now().toISOString(); record.rolledBackAt = now().toISOString();
    record.rollback = { removed, kept, controls };
    writeRun(record);
    activeRunId = '';
    return view(record);
  }

  function fixSafe(request = {}) {
    assertMutable();
    if (request.approve !== true) throw new Error('Applying safe fixes needs your confirmation.');
    const record = readRun(String(request.runId || activeRunId || ''));
    if (!record) throw new Error('That import run was not found.');
    if (record.state !== 'awaiting-decision') throw new Error('That import run is not awaiting a decision.');
    const result = cakImport.applyFixes({ scanId: record.scan.scanId, approve: true });
    if ((result.applied || []).length) {
      const scan = cakImport.scan({ folder: path.join(gameRoot(), 'imports'), mode: 'add' });
      record.scan = { scanId: scan.scanId, folder: scan.folder, mode: scan.mode, counts: scan.counts, limits: scan.limits };
      const childScan = scanImports(gameRoot(), scan);
      record.children = { counts: childScan.counts, hasImportable: childScan.hasImportable };
      record.report = { path: path.join(runDir(record.runId), 'report.json'), counts: buildReport(record, gameRoot(), scan, childScan).counts };
      writeRun(record);
    }
    return { ...view(record), fixes: result };
  }

  function abandon(request = {}) {
    assertMutable();
    if (request.approve !== true) throw new Error('Abandoning the import needs your confirmation.');
    const record = readRun(String(request.runId || activeRunId || ''));
    if (!record) throw new Error('That import run was not found.');
    if (record.state !== 'awaiting-decision' && record.state !== 'failed') throw new Error('That import run cannot be abandoned from its current state.');
    let rolledBack = null;
    try {
      if (stageService) rolledBack = stageService.rollbackStage({ approve: true, runId: record.runId });
    } catch (error) {
      log('import-run: stage rollback during abandon failed (' + oneLine(error.message) + ')');
    }
    record.state = 'rolled-back'; record.updatedAt = now().toISOString(); record.abandonedAt = now().toISOString();
    record.abandon = rolledBack;
    writeRun(record);
    activeRunId = '';
    return view(record);
  }

  // App exit/crash leaves a non-terminal run.json. Mark interrupted work failed
  // so the single-flight lock cannot deadlock. If a commit result was already
  // recorded, the normal rollback entry point remains available.
  function recoverInterrupted() {
    const recovered = [];
    for (const record of listRuns()) {
      if (TERMINAL.has(record.state) || record.state === 'awaiting-decision') continue;
      record.state = 'failed';
      record.updatedAt = now().toISOString();
      record.lastError = 'The app stopped during the run. No partial commit is claimed; roll back if a commit result was recorded.';
      try { writeRun(record); recovered.push(record.runId); }
      catch (error) { log('import-run: could not recover ' + record.runId + ' (' + oneLine(error.message) + ')'); }
    }
    return { ok: true, recovered };
  }

  return { preflight, planSource, planAdditive, start, commit, rollback, fixSafe, abandon, recoverInterrupted, status: (runId) => view(readRun(runId)), listRuns: () => listRuns().map(view), activeRun: () => view(findActiveRun()), SCHEMA };
}

module.exports = { createImportRunService, SCHEMA, TERMINAL, CONTROL_FILES, cakList, detectFormat };
