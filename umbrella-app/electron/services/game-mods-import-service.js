'use strict';

// Copy-only staging of game `mods` CAKs into `<game>\imports`.
//
// This is the Phase 1 service behind the future "back up and import previous
// mods" modal. It never moves, renames or deletes an original and it refuses
// every protected class from mod-ownership-classifier.js (shared bake, music,
// Hide provider, app-generated, disabled, unknown, loader files).
//
// Layout for one run:
//   <game>\imports\.aurora-stage-<runId>\<name>.cak
//   <game>\imports\<name>.cak                        (promoted, never overwritten)
//   <game>\imports\.aurora-stage-<runId>\stage-manifest.json
//
// A name already in `imports` is left alone:
//   * identical SHA-256 -> reported `already-present`;
//   * different bytes   -> reported `name-collision`, never overwritten and
//                          never renamed (a CAK basename participates in key
//                          derivation, so renaming is not a repair).

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createModOwnershipClassifier } = require('./mod-ownership-classifier');

const STAGE_SCHEMA = 'auroraforge/import-stage/v1';
const STAGE_PREFIX = '.aurora-stage-';
const STAGE_MANIFEST = 'stage-manifest.json';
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

function safeRunId(value) {
  const cleaned = String(value || '').replace(/[:.]/g, '-').replace(/[^A-Za-z0-9_-]/g, '-');
  return cleaned || new Date().toISOString().replace(/[:.]/g, '-');
}

function isRegularFile(file) {
  try {
    const stat = fs.lstatSync(file);
    return stat.isFile() && !stat.isSymbolicLink();
  } catch (_error) {
    return false;
  }
}

// Classes that may be selected explicitly without a user decision.
const STAGEABLE = new Set(['third-party', 'imported', 'user-enabled']);

function createGameModsImportService(options = {}) {
  const getGameRoot = typeof options.getGameRoot === 'function' ? options.getGameRoot : () => '';
  const isGameRunning = typeof options.isGameRunning === 'function' ? options.isGameRunning : () => false;
  const getJournal = typeof options.getJournal === 'function' ? options.getJournal : () => null;
  const now = typeof options.now === 'function' ? options.now : () => new Date();
  const copyFile = typeof options.copyFile === 'function' ? options.copyFile : (source, target, mode) => fs.copyFileSync(source, target, mode);
  const removeFile = typeof options.removeFile === 'function' ? options.removeFile : (file) => fs.unlinkSync(file);
  const log = typeof options.log === 'function' ? options.log : () => {};

  const classifier = options.classifier || createModOwnershipClassifier({
    openArchive: options.openArchive,
    readDictionary: options.readDictionary,
    log
  });

  function roots() {
    const value = String(getGameRoot() || '').trim();
    if (!value) throw new Error('Choose the WWE 2K26 game folder first.');
    const gameRoot = path.resolve(value);
    if (!fs.existsSync(gameRoot) || !fs.statSync(gameRoot).isDirectory()) throw new Error('The game folder no longer exists.');
    const modsRoot = path.join(gameRoot, 'mods');
    if (!fs.existsSync(modsRoot) || !fs.statSync(modsRoot).isDirectory()) throw new Error('The game has no mods folder.');
    return { gameRoot, modsRoot, importsRoot: path.join(gameRoot, 'imports') };
  }

  function classify() {
    const value = roots();
    return classifier.classifyFolder(value.gameRoot);
  }

  function stageFromMods(request = {}) {
    if (request.approve !== true) throw new Error('Staging import copies needs your confirmation.');
    if (isGameRunning()) throw new Error('Close WWE 2K26 before changing mod files.');
    const value = roots();
    const inventory = classifier.classifyFolder(value.gameRoot);
    const byName = new Map(inventory.files.map((entry) => [entry.name.toLowerCase(), entry]));
    const requestedNames = Array.isArray(request.names) && request.names.length
      ? request.names.map((name) => String(name))
      : null;

    const candidates = [];
    const skipped = [];
    if (requestedNames) {
      for (const name of requestedNames) {
        const entry = byName.get(name.toLowerCase());
        if (!entry || !entry.isCak) {
          skipped.push({ file: name, ownership: 'unknown', reason: 'Not a CAK in <game>\\mods.' });
          continue;
        }
        if (!entry.readable || !entry.regular || entry.symlink) {
          skipped.push({ file: entry.name, ownership: entry.ownership, reason: entry.reason || 'Not a usable regular CAK.' });
          continue;
        }
        if (!STAGEABLE.has(entry.ownership)) {
          skipped.push({ file: entry.name, ownership: entry.ownership, reason: entry.reason || 'Protected; it stays in mods.' });
          continue;
        }
        candidates.push(entry);
      }
    } else {
      for (const entry of inventory.files) {
        if (!entry.isCak) continue;
        if (!entry.readable || !entry.regular) continue;
        if (STAGEABLE.has(entry.ownership)) {
          candidates.push(entry);
        } else {
          skipped.push({ file: entry.name, ownership: entry.ownership, reason: entry.reason || 'Protected; it stays in mods.' });
        }
      }
    }

    const runId = safeRunId(request.runId);
    const stageDir = path.join(value.importsRoot, STAGE_PREFIX + runId);
    if (fs.existsSync(stageDir)) throw new Error('That import stage already exists; choose another run id.');
    fs.mkdirSync(stageDir, { recursive: true });

    const records = [];
    const createdTargets = [];
    let stageManifestPath = '';
    try {
      for (const entry of candidates) {
        const source = entry.path;
        const stagePath = path.join(stageDir, entry.name);
        const target = path.join(value.importsRoot, entry.name);
        let expectedSha = '';
        let promoted = false;
        try {
          if (!isRegularFile(source)) throw new Error('The source is no longer a regular file.');
          const sourceSha256 = sha256File(source);
          expectedSha = sourceSha256;
          const stat = fs.lstatSync(source);
          copyFile(source, stagePath, fs.constants.COPYFILE_EXCL);
          const stagedSha256 = sha256File(stagePath);
          if (stagedSha256 !== sourceSha256) throw new Error('The staged copy does not match the source hash.');

          if (fs.existsSync(target)) {
            if (!isRegularFile(target)) {
              records.push({ file: entry.name, ownership: entry.ownership, status: 'name-collision', reason: 'The existing imports entry is not a regular file.', sha256: sourceSha256 });
              removeFile(stagePath);
              continue;
            }
            const existingSha256 = sha256File(target);
            if (existingSha256 === sourceSha256) {
              records.push({ file: entry.name, ownership: entry.ownership, status: 'already-present', sha256: sourceSha256, target });
            } else {
              records.push({ file: entry.name, ownership: entry.ownership, status: 'name-collision', reason: 'imports already holds this name with different bytes; nothing was overwritten or renamed.', sha256: sourceSha256, existingSha256, target });
            }
            removeFile(stagePath);
            continue;
          }

          fs.renameSync(stagePath, target);
          promoted = true;
          const installedSha256 = sha256File(target);
          if (installedSha256 !== sourceSha256) throw new Error('The promoted copy does not match the source hash.');
          createdTargets.push({ target, sha256: sourceSha256, name: entry.name });
          records.push({
            file: entry.name,
            ownership: entry.ownership,
            status: 'staged',
            source,
            target,
            bytes: stat.size,
            sha256: sourceSha256
          });
        } catch (error) {
          // Leave pre-existing imports untouched. Only this run's staged copy
          // and, if the promotion already happened, this run's target are
          // removed.
          if (fs.existsSync(stagePath)) {
            try { removeFile(stagePath); } catch (_cleanupError) { /* leave evidence */ }
          }
          if (promoted && fs.existsSync(target)) {
            try {
              if (!expectedSha || sha256File(target) === expectedSha) removeFile(target);
            } catch (_cleanupError) { /* leave evidence */ }
          }
          records.push({ file: entry.name, ownership: entry.ownership, status: 'failed', reason: oneLine(error.message) });
        }
      }

      const manifest = {
        schema: STAGE_SCHEMA,
        runId,
        createdAt: now().toISOString(),
        gameRoot: value.gameRoot,
        modsRoot: value.modsRoot,
        importsRoot: value.importsRoot,
        stageDir,
        mode: 'copy',
        originalsMoved: false,
        candidates: candidates.length,
        records,
        skipped,
        totals: {
          staged: records.filter((record) => record.status === 'staged').length,
          alreadyPresent: records.filter((record) => record.status === 'already-present').length,
          nameCollisions: records.filter((record) => record.status === 'name-collision').length,
          failed: records.filter((record) => record.status === 'failed').length,
          skipped: skipped.length
        }
      };
      stageManifestPath = path.join(stageDir, STAGE_MANIFEST);
      fs.writeFileSync(stageManifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

      let operationId = '';
      const journal = getJournal();
      if (journal && typeof journal.record === 'function') {
        const operation = journal.record({
          operation: 'stage-game-mods-to-imports',
          timestamp: manifest.createdAt,
          runId,
          gameRoot: value.gameRoot,
          stageDir,
          staged: manifest.totals.staged,
          alreadyPresent: manifest.totals.alreadyPresent,
          nameCollisions: manifest.totals.nameCollisions,
          result: manifest.totals.failed ? 'partial' : 'verified'
        });
        operationId = operation && operation.id ? operation.id : '';
      }
      log('game-mods-import: staged ' + manifest.totals.staged + ' copy(ies) into ' + value.importsRoot);
      return { ok: manifest.totals.failed === 0, runId, stageDir, stageManifest: stageManifestPath, ...manifest, operationId };
    } catch (error) {
      // Promotion failed mid-run: remove only the files this run created.
      for (const created of createdTargets) {
        try {
          if (fs.existsSync(created.target) && sha256File(created.target) === created.sha256) removeFile(created.target);
        } catch (cleanupError) {
          log('game-mods-import: rollback could not remove ' + created.name + ' (' + oneLine(cleanupError.message) + ')');
        }
      }
      try { fs.rmSync(stageDir, { recursive: true, force: true }); }
      catch (cleanupError) { log('game-mods-import: stage folder could not be removed (' + oneLine(cleanupError.message) + ')'); }
      throw error;
    }
  }

  function rollbackStage(request = {}) {
    if (request.approve !== true) throw new Error('Rolling back an import stage needs your confirmation.');
    const value = roots();
    const runId = safeRunId(request.runId);
    const stageDir = path.join(value.importsRoot, STAGE_PREFIX + runId);
    const stageManifestPath = path.join(stageDir, STAGE_MANIFEST);
    if (!fs.existsSync(stageManifestPath)) throw new Error('That import stage was not found.');
    const manifest = JSON.parse(fs.readFileSync(stageManifestPath, 'utf8'));
    if (!manifest || manifest.schema !== STAGE_SCHEMA || !Array.isArray(manifest.records)) {
      throw new Error('That import stage manifest is not readable.');
    }
    const removed = [];
    const kept = [];
    for (const record of manifest.records) {
      if (record.status !== 'staged' || !record.target) continue;
      if (!fs.existsSync(record.target)) { kept.push({ file: record.file, reason: 'already gone' }); continue; }
      if (!isRegularFile(record.target)) { kept.push({ file: record.file, reason: 'not a regular file' }); continue; }
      if (sha256File(record.target) !== record.sha256) { kept.push({ file: record.file, reason: 'hash changed after staging' }); continue; }
      removeFile(record.target);
      removed.push(record.file);
    }
    fs.rmSync(stageDir, { recursive: true, force: true });
    return { ok: true, runId, removed, kept };
  }

  function listStages() {
    const value = roots();
    if (!fs.existsSync(value.importsRoot)) return [];
    return fs.readdirSync(value.importsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith(STAGE_PREFIX))
      .map((entry) => {
        const manifestPath = path.join(value.importsRoot, entry.name, STAGE_MANIFEST);
        try {
          const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
          return { runId: parsed.runId, createdAt: parsed.createdAt, totals: parsed.totals, stageDir: parsed.stageDir };
        } catch (_error) {
          return { runId: entry.name.slice(STAGE_PREFIX.length), createdAt: null, totals: null, stageDir: path.join(value.importsRoot, entry.name) };
        }
      });
  }

  return { classify, stageFromMods, rollbackStage, listStages, STAGE_SCHEMA, STAGE_PREFIX };
}

module.exports = {
  createGameModsImportService,
  sha256File,
  STAGE_SCHEMA,
  STAGE_PREFIX,
  STAGE_MANIFEST,
  STAGEABLE
};
