'use strict';

// Setup-page import service.
//
// Every path that changes <game>\mods goes through the same pre-install gate and
// verified backup as the app's loader-install flow (import-gate-service +
// game-mods-backup-service). The service never calls cakImport.commit directly
// from a renderer request without that gate.
//
// Modes:
//   additive  - reviewed converter: new entrance ids, merged shared SDB/tables.
//   overwrite - bake every source file at its original virtual path into a CAK;
//               no new ids, no table/SDB edits. Requires explicit approval and
//               may replace a same-name CAK only after a verified backup.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { scanImportChildren } = require('./import-child-scan');
const { detectImportSource } = require('./import-detectors');
const { createStockPathGuard } = require('./stock-path-guard');
const { buildCak: defaultBuildCak } = require('../archive-repackager');

const OVERWRITE_MAX_DEPTH = 30;
const SHARED_ALLOW = { allowSharedAdditive: false };

function oneLine(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim();
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function sanitizeName(value) {
  return String(value || '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'mod';
}

function walkFiles(root) {
  const files = [];
  let truncated = false;
  const walk = (directory, depth) => {
    if (depth > OVERWRITE_MAX_DEPTH) { truncated = true; return; }
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) { walk(full, depth + 1); continue; }
      if (!entry.isFile()) continue;
      const relative = path.relative(root, full).replace(/\\/g, '/');
      files.push({ relative, path: full, bytes: fs.statSync(full).size });
    }
  };
  walk(root, 0);
  files.sort((left, right) => left.relative.toLowerCase().localeCompare(right.relative.toLowerCase()));
  return { files, truncated };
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

function manifestOrder(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return parsed && parsed.version === 1 && Array.isArray(parsed.cakOrder) ? parsed.cakOrder.map(String) : [];
  } catch (_error) { return []; }
}

function createImportSetupService(options = {}) {
  const getGameRoot = typeof options.getGameRoot === 'function' ? options.getGameRoot : () => '';
  const cakImport = options.cakImport;
  const additiveConverter = options.additiveConverter || null;
  const stockCsaVariant = typeof options.stockCsaVariant === 'function' ? options.stockCsaVariant
    : (additiveConverter && typeof additiveConverter.stockCsaVariant === 'function' ? additiveConverter.stockCsaVariant : null);
  const workRoot = options.workRoot ? path.resolve(options.workRoot) : '';
  const log = typeof options.log === 'function' ? options.log : () => {};
  const gate = options.gate || null;
  const backupService = options.backupService || null;
  const isGameRunning = typeof options.isGameRunning === 'function' ? options.isGameRunning : () => false;
  const now = typeof options.now === 'function' ? options.now : () => new Date();
  const buildCak = typeof options.buildCak === 'function' ? options.buildCak : defaultBuildCak;
  const oodlePath = options.oodlePath || '';
  const helperPath = options.helperPath || '';
  const getCollisionReport = typeof options.getCollisionReport === 'function' ? options.getCollisionReport : null;
  const stockGuard = options.stockPathGuard || createStockPathGuard(options.stockPathCatalog ? { catalogPath: options.stockPathCatalog } : {});
  const buildOptions = options.buildOptions && typeof options.buildOptions === 'object' ? options.buildOptions : {};
  const ensureStockAssembly = typeof options.ensureStockAssembly === 'function' ? options.ensureStockAssembly : null;
  const sharedSdbProvider = options.sharedSdbProvider || null;
  const legacyProviderMigration = options.legacyProviderMigration || null;

  function gameRoot() {
    const value = String(getGameRoot() || '').trim();
    if (!value) throw new Error('Choose the WWE 2K26 game folder first.');
    const root = path.resolve(value);
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error('The game folder no longer exists.');
    return root;
  }

  function importsRoot(request = {}) {
    const chosen = String(request.folder || '').trim();
    if (chosen) {
      const resolved = path.resolve(chosen);
      if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) throw new Error('The imports folder no longer exists.');
      return resolved;
    }
    const root = String(getGameRoot() || '').trim();
    if (!root) throw new Error('Choose the WWE 2K26 game folder first.');
    return path.join(path.resolve(root), 'imports');
  }

  function assertMutable() {
    if (isGameRunning()) throw new Error('Close WWE 2K26 before changing mod files.');
  }

  function newRunId() {
    return 'setup-' + now().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomBytes(3).toString('hex');
  }

  // Required before every mods change. A fresh decision is recorded for the
  // current game root; an old "completed" record is not reused for a new import.
  function prepareGate(runId, request = {}) {
    if (!gate) throw new Error('The import gate/backup service is not configured; refusing to change mods.');
    const preflight = gate.preflight('wwe2k26');
    if (!preflight.ok) throw new Error(preflight.reason || 'The pre-install gate is not available.');
    const firstImport = !preflight.hasCaks;
    // Only a true first import (no CAKs yet) may skip the backup. A renderer
    // request cannot turn an existing provider/CAK set into a skip.
    const decision = firstImport ? 'skip' : 'backup';
    const decided = gate.decide({ gameId: 'wwe2k26', decision, runId });
    const gateId = decided && decided.gate ? decided.gate.gateId : '';
    if (decision === 'skip') {
      // A first import has nothing to back up yet, but it still records the
      // deliberate no-backup decision so the later loader-install gate sees a
      // terminal record instead of demanding a decision it never asked for.
      gate.complete({ gameId: 'wwe2k26', gateId, runId, backupManifestSha256: null });
      return { skipped: true, firstImport, gateId, backup: null, decision };
    }
    try {
      if (!backupService) throw new Error('The verified mods backup service is not configured; refusing to import without a backup.');
      const backup = backupService.backup({ runId, reason: 'setup-import-' + decision });
      gate.complete({ gameId: 'wwe2k26', gateId, runId, backupManifestSha256: backup.manifestSha256 });
      return { skipped: false, firstImport: false, gateId, backup, decision };
    } catch (error) {
      try { gate.fail({ gameId: 'wwe2k26', error: oneLine(error.message) }); }
      catch (_gateError) { /* preserve the backup failure */ }
      throw error;
    }
  }

  function assertGate(state) {
    if (!gate) throw new Error('The import gate/backup service is not configured; refusing to change mods.');
    return gate.assertInstallAllowed('wwe2k26', state && state.gateId ? state.gateId : '');
  }

  function failGate(state, error) {
    if (!gate || !state || !state.gateId) return;
    try { gate.fail({ gameId: 'wwe2k26', error: oneLine(error && error.message) }); }
    catch (gateError) { log('import-setup: gate failure record failed (' + oneLine(gateError.message) + ')'); }
  }

  function scanChildren(request = {}) {
    if (!cakImport) throw new Error('The CAK scanner is not configured.');
    const folder = importsRoot(request);
    if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) throw new Error('The imports folder does not exist.');
    const mode = request.mode === 'overwrite' ? 'overwrite' : 'additive';
    const scan = cakImport.scan({ folder, mode: 'add' });
    const children = scanImportChildren(folder, {
      scan,
      detectImportSource,
      classifyAdditive: additiveConverter && typeof additiveConverter.classifyMod === 'function'
        ? (child) => additiveConverter.classifyMod(child)
        : null,
      stockCsaVariant,
      log
    });
    if (mode === 'overwrite') {
      for (const child of children.children) {
        if (child.kind === 'cak-file' || child.kind === 'cak-folder' || child.kind === 'cak-archive-folder') {
          child.overwriteMode = true;
          continue;
        }
        if (child.path && fs.existsSync(child.path) && fs.statSync(child.path).isDirectory()) {
          try { child.overwrite = planOverwrite({ sourcePath: child.path }); }
          catch (error) { child.overwrite = { ok: false, error: oneLine(error.message) }; }
          child.overwriteMode = true;
        }
      }
    }
    return {
      ok: true,
      folder,
      mode,
      scanId: scan.scanId || '',
      cakCounts: scan.counts || {},
      imported: scan.imported || [],
      rejected: scan.rejected || [],
      counts: children.counts,
      children: children.children,
      hasImportable: children.hasImportable,
      warnings: [...(scan.warnings || []), ...(children.warnings || [])]
    };
  }

  function planAdditive(request = {}) {
    if (!additiveConverter) throw new Error('The additive converter is not configured in this build.');
    const sourcePath = String(request.sourcePath || '').trim();
    if (!sourcePath) throw new Error('Choose a loose mod folder to plan.');
    return additiveConverter.planMod(sourcePath);
  }

  function overwriteConflicts(files, root) {
    const map = new Map();
    const enabledOrder = uniqueNames([
      ...manifestOrder(path.join(root, 'mods', 'manifest.json')),
      ...manifestOrder(path.join(root, 'mods', 'manifest.imported.json'))
    ]);
    if (getCollisionReport && enabledOrder.length) {
      try {
        const result = getCollisionReport({ includeImports: true });
        const report = result && result.report;
        if (report && report.filesByArchive) {
          const enabled = new Set(enabledOrder.map((name) => name.toLowerCase()));
          for (const [archive, names] of Object.entries(report.filesByArchive)) {
            if (!enabled.has(String(archive).toLowerCase())) continue;
            for (const name of names || []) {
              const key = String(name).replace(/\\/g, '/').toLowerCase();
              if (!map.has(key)) map.set(key, []);
              const providers = map.get(key);
              if (!providers.includes(archive)) providers.push(archive);
            }
          }
        }
      } catch (error) {
        log('import-setup: overwrite conflict report unavailable (' + oneLine(error.message) + ')');
      }
    }
    return files.map((file) => {
      const key = file.relative.toLowerCase();
      const providers = map.get(key) || [];
      return providers.length ? { path: file.relative, providers } : null;
    }).filter(Boolean);
  }

  function planOverwrite(request = {}) {
    const sourcePath = String(request.sourcePath || '').trim();
    if (!sourcePath) throw new Error('Choose a source folder to bake at its original paths.');
    const resolved = path.resolve(sourcePath);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) throw new Error('The overwrite source folder does not exist.');
    if (!fs.lstatSync(resolved).isDirectory() || fs.lstatSync(resolved).isSymbolicLink()) throw new Error('The overwrite source must be a regular folder, not a link.');
    const walked = walkFiles(resolved);
    if (!walked.files.length) throw new Error('The overwrite source folder contains no files.');
    let stockHits = [];
    let stockGuardError = '';
    try {
      stockHits = stockGuard.check(walked.files.map((file) => file.relative), SHARED_ALLOW);
    } catch (error) {
      stockGuardError = oneLine(error.message);
    }
    const root = gameRoot();
    const conflicts = overwriteConflicts(walked.files, root);
    const targetName = sanitizeName(path.basename(resolved)) + '_overwrite.cak';
    return {
      ok: true,
      schema: 'auroraforge/import-overwrite-plan/v1',
      mode: 'overwrite',
      sourcePath: resolved,
      folder: path.basename(resolved),
      outputName: targetName,
      files: walked.files,
      fileCount: walked.files.length,
      totalBytes: walked.files.reduce((sum, file) => sum + file.bytes, 0),
      truncated: walked.truncated,
      stockHits,
      stockGuardError,
      conflicts,
      replacesOriginalPaths: true,
      newIds: false,
      tableEdits: false,
      sdbEdits: false
    };
  }

  function enabledCakOrder(root) {
    const modsRoot = path.join(root, 'mods');
    return uniqueNames([
      ...manifestOrder(path.join(modsRoot, 'manifest.json')),
      ...manifestOrder(path.join(modsRoot, 'manifest.imported.json'))
    ]);
  }

  function backupRow(gateState, relativePath) {
    if (!gateState || !gateState.backup || !Array.isArray(gateState.backup.files)) return null;
    const wanted = String(relativePath).replace(/\\/g, '/').toLowerCase();
    return gateState.backup.files.find((entry) => String(entry.path || '').replace(/\\/g, '/').toLowerCase() === wanted) || null;
  }

  function replaceFileAtomic(target, source) {
    const temporary = target + '.aurora-replace-' + process.pid + '-' + Date.now() + '.tmp';
    fs.copyFileSync(source, temporary, fs.constants.COPYFILE_EXCL);
    const sourceHash = crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex').toUpperCase();
    const temporaryHash = crypto.createHash('sha256').update(fs.readFileSync(temporary)).digest('hex').toUpperCase();
    if (sourceHash !== temporaryHash) {
      try { fs.unlinkSync(temporary); } catch (_cleanup) { /* leave evidence */ }
      throw new Error('The replacement copy did not verify: ' + path.basename(target));
    }
    const displaced = target + '.aurora-displaced-' + process.pid + '-' + Date.now();
    const hadTarget = fs.existsSync(target);
    try {
      if (hadTarget) fs.renameSync(target, displaced);
      fs.renameSync(temporary, target);
    } catch (error) {
      try {
        if (!fs.existsSync(target) && hadTarget && fs.existsSync(displaced)) fs.renameSync(displaced, target);
      } catch (_restoreError) { /* preserve the original failure */ }
      try { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); } catch (_cleanup) { /* leave evidence */ }
      throw error;
    }
    try { if (hadTarget && fs.existsSync(displaced)) fs.unlinkSync(displaced); } catch (_cleanup) { /* leave evidence */ }
    return target;
  }

  function restoreFileFromBackup(target, backupPath) {
    if (!backupPath || !fs.existsSync(backupPath)) return false;
    replaceFileAtomic(target, backupPath);
    return true;
  }

  function isProviderMounted(name, root) {
    const wanted = String(name).toLowerCase();
    const modsRoot = path.join(root, 'mods');
    if (!fs.existsSync(path.join(modsRoot, name))) return false;
    return [...manifestOrder(path.join(modsRoot, 'manifest.json')), ...manifestOrder(path.join(modsRoot, 'manifest.imported.json'))]
      .some((entry) => String(entry).toLowerCase() === wanted);
  }

  function commitAdditivePlan({ sourcePath, folder, plan, runId, request }) {
    if (ensureStockAssembly && Number.isInteger(plan.sourceId)) {
      const stockAssembly = ensureStockAssembly(plan.sourceId);
      if (!stockAssembly) throw new Error('The stock assembly for entrance ' + plan.sourceId + ' is not available; additive mode refuses to substitute stock bytes.');
    }
    const root = gameRoot();
    const modsRoot = path.join(root, 'mods');
    let gateState = null;
    let providerSnapshot = null;
    let provider = null;
    let prepared = null;
    let conversion = null;
    let committed = null;
    let target = '';
    let providerTarget = '';
    let providerMounted = false;
    let providerUpdated = false;
    let legacyAdoption = null;
    let legacyBackup = null;
    let legacyReplaced = false;
    try {
      const legacyProviders = sharedSdbProvider && legacyProviderMigration
        ? legacyProviderMigration.findLegacyProviders({ modsRoot, enabledOrder: enabledCakOrder(root) })
        : [];
      // Gate/backup first: no SDB/table mutation or legacy replacement happens
      // before the verified pre-install backup exists.
      gateState = prepareGate(runId, request);
      assertGate(gateState);
      if (sharedSdbProvider && legacyProviderMigration && sharedSdbProvider.isEmpty()) {
        const mountedProvider = path.join(modsRoot, sharedSdbProvider.providerName);
        if (isProviderMounted(sharedSdbProvider.providerName, root) && fs.existsSync(mountedProvider)) {
          providerSnapshot = sharedSdbProvider.snapshot();
          legacyProviderMigration.adoptMountedProvider({
            archivePath: mountedProvider,
            provider: sharedSdbProvider,
            workRoot
          });
        }
      }
      if (legacyProviders.length) {
        if (request.migrateLegacy === false) {
          throw new Error('An enabled legacy shared-data CAK must be migrated before the first new provider import: ' + legacyProviders.map((row) => row.name).join(', '));
        }
        if (!legacyProviderMigration) throw new Error('The legacy shared-data migration service is not configured.');
        providerSnapshot = sharedSdbProvider.snapshot();
        legacyAdoption = legacyProviderMigration.adopt({ providers: legacyProviders, provider: sharedSdbProvider, workRoot });
        legacyBackup = backupRow(gateState, 'mods/' + legacyAdoption.name);
        if (!legacyBackup || !legacyBackup.backupPath || !fs.existsSync(legacyBackup.backupPath)) {
          throw new Error('The verified backup did not capture the legacy provider CAK: ' + legacyAdoption.name);
        }
        replaceFileAtomic(legacyAdoption.originalPath, legacyAdoption.cleanedPath);
        legacyReplaced = true;
      }
      if (sharedSdbProvider && !providerSnapshot) providerSnapshot = sharedSdbProvider.snapshot();
      const newId = Number(request.newId || additiveConverter.allocateId());
      if (sharedSdbProvider) {
        const accumulated = sharedSdbProvider.accumulate([plan.derivedName]);
        prepared = { outPath: accumulated.path, nameIds: accumulated.nameIds };
      } else {
        prepared = additiveConverter.prepareSharedSdb([plan.derivedName], path.join(workRoot, 'shared-' + newId + '.sdb'));
      }
      const nameString = prepared.nameIds['AF- ' + plan.derivedName];
      if (!Number.isInteger(nameString)) throw new Error('The AF- name id could not be prepared.');
      conversion = additiveConverter.convert(sourcePath, {
        newId,
        nameString,
        sharedSdbPath: prepared.outPath,
        idAllocated: Boolean(request.newId) === false,
        includeSharedTables: sharedSdbProvider ? false : undefined,
        sharedTablesDir: sharedSdbProvider ? sharedSdbProvider.providerRoot : undefined
      });
      // Record the post-conversion table state before the provider bake. This
      // keeps the next import's state check honest and fails if a table vanished.
      if (sharedSdbProvider) sharedSdbProvider.markTablesCommitted();
      // Bake only after convert() has written the post-conversion shared tables.
      // The provider must contain the new entrance rows, not the skeleton base.
      if (sharedSdbProvider) provider = sharedSdbProvider.bake(workRoot);
      target = path.join(folder, path.basename(conversion.output));
      if (fs.existsSync(target)) throw new Error('The converted CAK already exists in imports: ' + path.basename(target));
      fs.copyFileSync(conversion.output, target, fs.constants.COPYFILE_EXCL);
      if (provider) {
        providerMounted = isProviderMounted(provider.name, root);
        if (!providerMounted) {
          providerTarget = path.join(folder, provider.name);
          if (fs.existsSync(providerTarget)) fs.unlinkSync(providerTarget);
          fs.copyFileSync(provider.output, providerTarget, fs.constants.COPYFILE_EXCL);
        }
      }
      const scan = cakImport.scan({ folder, mode: 'add' });
      const row = (scan.imported || []).find((entry) => entry.file === path.basename(target));
      if (!row) throw new Error('The converted CAK did not pass the CAK import scan.');
      const order = [row.file];
      if (provider && !providerMounted) {
        const providerRow = (scan.imported || []).find((entry) => entry.file === provider.name);
        if (!providerRow) throw new Error('The shared-data provider CAK did not pass the CAK import scan.');
        order.push(providerRow.file);
      }
      if (provider && providerMounted) {
        // The provider is already in the mount set; replace its bytes atomically
        // after the verified backup. No unlink-before-verified-replacement gap.
        const live = path.join(modsRoot, provider.name);
        replaceFileAtomic(live, provider.output);
        providerUpdated = true;
      }
      committed = cakImport.commit({
        scanId: scan.scanId,
        cakOrder: order,
        mode: 'add',
        approve: true,
        overwrite: Boolean(provider && !providerMounted),
        approveOverwrite: Boolean(provider && !providerMounted),
        gateId: gateState.gateId,
        runId
      });
      assertGate(gateState);
    } catch (error) {
      failGate(gateState, error);
      if (legacyReplaced && legacyAdoption) {
        try { restoreFileFromBackup(legacyAdoption.originalPath, legacyBackup && legacyBackup.backupPath); }
        catch (restoreError) { log('import-setup: legacy provider rollback failed (' + oneLine(restoreError.message) + ')'); }
      }
      if (providerUpdated && provider) {
        const row = backupRow(gateState, 'mods/' + provider.name);
        try { if (row && row.backupPath) restoreFileFromBackup(path.join(modsRoot, provider.name), row.backupPath); }
        catch (restoreError) { log('import-setup: provider rollback failed (' + oneLine(restoreError.message) + ')'); }
      }
      if (providerSnapshot) {
        try { sharedSdbProvider.restore(providerSnapshot); }
        catch (restoreError) { log('import-setup: accumulated shared-data rollback failed (' + oneLine(restoreError.message) + ')'); }
      }
      if (target) { try { fs.unlinkSync(target); } catch (_cleanup) { /* leave the failed target for inspection */ } }
      if (providerTarget) { try { fs.unlinkSync(providerTarget); } catch (_cleanup) { /* leave evidence */ } }
      throw error;
    }
    return { conversion, prepared, provider, target, committed, gate: gateState, legacyAdoption };
  }

  function convertAdditive(request = {}) {
    if (!additiveConverter) throw new Error('The additive converter is not configured in this build.');
    if (!cakImport) throw new Error('The CAK import service is not configured.');
    if (!workRoot) throw new Error('The additive work folder is not configured.');
    assertMutable();
    const sourcePath = String(request.sourcePath || '').trim();
    if (!sourcePath) throw new Error('Choose a loose mod folder to plan.');
    const folder = importsRoot(request);
    const plan = additiveConverter.planMod(sourcePath);
    if (plan.status !== 'yes') throw new Error('This child needs a decision before conversion: ' + plan.reason);
    const runId = String(request.runId || newRunId());
    const result = commitAdditivePlan({ sourcePath, folder, plan, runId, request });
    return {
      ok: true,
      mode: 'additive',
      plan,
      conversion: {
        output: result.conversion.output,
        archiveName: result.conversion.archiveName,
        archiveKey: result.conversion.archiveKey,
        bytes: result.conversion.bytes,
        sha256: result.conversion.sha256,
        fileCount: result.conversion.fileCount,
        newId: result.conversion.newId
      },
      legacyMigration: result.legacyAdoption ? {
        name: result.legacyAdoption.name,
        cleanedSha256: result.legacyAdoption.cleanedSha256,
        removedSharedPaths: result.legacyAdoption.sharedPathsRemoved
      } : null,
      installed: path.basename(result.target),
      provider: result.provider ? {
        name: result.provider.name,
        bytes: result.provider.bytes,
        sha256: result.provider.sha256,
        sdb: result.provider.sdb
      } : null,
      gate: result.gate,
      committed: result.committed
    };
  }

  function convertOverwrite(request = {}) {
    if (!cakImport) throw new Error('The CAK import service is not configured.');
    if (!workRoot) throw new Error('The overwrite work folder is not configured.');
    assertMutable();
    if (request.approve !== true || request.approveOverwrite !== true) {
      throw new Error('Overwrite mode needs explicit approval: files at their original stock or mod paths will be replaced.');
    }
    const folder = importsRoot(request);
    const plan = planOverwrite({ sourcePath: request.sourcePath });
    if (plan.stockGuardError) {
      throw new Error('The stock-path guard could not verify this overwrite (' + plan.stockGuardError + '); nothing was baked.');
    }
    if (plan.truncated) throw new Error('The overwrite source is deeper than ' + OVERWRITE_MAX_DEPTH + ' folders; nothing was baked.');
    const outputDir = workRoot;
    fs.mkdirSync(outputDir, { recursive: true });
    const output = path.join(outputDir, plan.outputName);
    if (fs.existsSync(output)) throw new Error('An overwrite CAK with this name already exists in the work folder: ' + plan.outputName);
    const folderTarget = path.join(folder, plan.outputName);
    if (fs.existsSync(folderTarget)) {
      throw new Error('The overwrite CAK already exists in imports: ' + plan.outputName);
    }
    const runId = String(request.runId || newRunId());
    let gateState = null;
    let committed;
    let baked = false;
    let installedTarget = '';
    try {
      // Gate/backup first. Overwrite used to bake and copy into imports before
      // this point, which meant a failed/declined gate still left a new CAK in
      // the import folder and a work output that blocked the next attempt.
      gateState = prepareGate(runId, request);
      assertGate(gateState);
      buildCak(plan.sourcePath, output, {
        ...buildOptions,
        allowSharedSdb: true,
        oodlePath: buildOptions.oodlePath || oodlePath,
        helperPath: buildOptions.helperPath || helperPath
      });
      baked = true;
      if (!fs.existsSync(output)) throw new Error('The overwrite bake did not produce a CAK.');
      const target = folderTarget;
      fs.copyFileSync(output, target, fs.constants.COPYFILE_EXCL);
      installedTarget = target;
      const scan = cakImport.scan({ folder, mode: 'add' });
      const row = (scan.imported || []).find((entry) => entry.file === plan.outputName);
      if (!row) throw new Error('The overwrite CAK did not pass the CAK import scan.');
      committed = cakImport.commit({
        scanId: scan.scanId,
        cakOrder: [row.file],
        mode: 'add',
        approve: true,
        overwrite: true,
        approveOverwrite: true,
        gateId: gateState.gateId,
        runId
      });
      assertGate(gateState);
    } catch (error) {
      failGate(gateState, error);
      if (installedTarget) { try { fs.unlinkSync(installedTarget); } catch (_cleanup) { /* leave the failed target for inspection */ } }
      if (baked) { try { fs.unlinkSync(output); } catch (_cleanup) { /* leave work output for inspection */ } }
      throw error;
    }
    return {
      ok: true,
      mode: 'overwrite',
      plan,
      cak: {
        output,
        installed: plan.outputName,
        bytes: fs.statSync(output).size,
        sha256: sha256File(output)
      },
      gate: gateState,
      committed
    };
  }

  function commitCaks(request = {}) {
    if (!cakImport) throw new Error('The CAK import service is not configured.');
    assertMutable();
    if (request.approve !== true) throw new Error('Committing the import needs explicit approval.');
    const scanId = String(request.scanId || '');
    if (!scanId) throw new Error('Scan the import folder again before importing.');
    const overwrite = request.mode === 'overwrite' || request.overwrite === true;
    if (overwrite && request.approveOverwrite !== true) {
      throw new Error('Overwrite mode needs explicit approval before any same-name CAK or stock path is replaced.');
    }
    const runId = String(request.runId || newRunId());
    let gateState = null;
    try {
      gateState = prepareGate(runId, request);
      assertGate(gateState);
      const committed = cakImport.commit({
        scanId,
        cakOrder: Array.isArray(request.cakOrder) ? request.cakOrder : undefined,
        mode: 'add',
        approve: true,
        overwrite,
        approveOverwrite: overwrite,
        gateId: gateState.gateId,
        runId
      });
      assertGate(gateState);
      return { ok: true, mode: overwrite ? 'overwrite' : 'additive', gate: gateState, committed };
    } catch (error) {
      failGate(gateState, error);
      throw error;
    }
  }

  function preflight() {
    const root = gameRoot();
    const gatePreflight = gate ? gate.preflight('wwe2k26') : null;
    return {
      ok: true,
      gameRoot: root,
      gameRunning: isGameRunning(),
      importsFolder: path.join(root, 'imports'),
      gate: gatePreflight,
      overwriteNeedsBackup: gatePreflight ? gatePreflight.hasCaks : false
    };
  }

  return { scanChildren, planAdditive, planOverwrite, convertAdditive, convertOverwrite, commitCaks, preflight };
}

module.exports = { createImportSetupService, OVERWRITE_MAX_DEPTH };
