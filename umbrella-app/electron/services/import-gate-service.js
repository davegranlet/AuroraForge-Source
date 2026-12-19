'use strict';

// Pre-install decision gate for the backup/import step.
//
// The renderer shows the modal, but the main process records the decision and
// verifies it before a loader install. A CAK already in <game>\mods means the
// user must either run the backup/import flow to completion or explicitly skip
// it for this game folder.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { writeJsonAtomic } = require('./atomic-write');

const SCHEMA = 'auroraforge/import-gate/v1';

function defaultAppDataRoot() {
  const appData = String(process.env.APPDATA || '').trim();
  return appData || path.join(os.homedir(), 'AppData', 'Roaming');
}

function oneLine(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim();
}

function createImportGateService(options = {}) {
  const getGameRoot = typeof options.getGameRoot === 'function' ? options.getGameRoot : () => '';
  const getAppDataRoot = typeof options.getAppDataRoot === 'function' ? options.getAppDataRoot : defaultAppDataRoot;
  const now = typeof options.now === 'function' ? options.now : () => new Date();
  const log = typeof options.log === 'function' ? options.log : () => {};
  // Main-side verifier: receives the claimed manifest SHA-256 and must return
  // true only when it belongs to a verified backup run for this game root.
  const verifyBackupManifest = typeof options.verifyBackupManifest === 'function' ? options.verifyBackupManifest : null;

  function gameRoot() {
    const value = String(getGameRoot() || '').trim();
    if (!value) return '';
    const root = path.resolve(value);
    return fs.existsSync(root) && fs.statSync(root).isDirectory() ? root : '';
  }

  function gateDirectory() {
    return path.join(path.resolve(String(getAppDataRoot() || defaultAppDataRoot())), 'AuroraForge', 'import-gate');
  }

  function gatePath(gameId) {
    const safe = String(gameId || 'wwe2k26').replace(/[^A-Za-z0-9_-]/g, '-');
    return path.join(gateDirectory(), safe + '.json');
  }

  function readRecord(gameId) {
    const file = gatePath(gameId);
    if (!fs.existsSync(file)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      return parsed && parsed.schema === SCHEMA ? parsed : null;
    } catch (error) {
      log('import-gate: unreadable record (' + oneLine(error.message) + ')');
      return null;
    }
  }

  function writeRecord(gameId, record) {
    writeJsonAtomic(gatePath(gameId), record);
    return record;
  }

  function requireVerifiedBackup(gameId, record) {
    const caks = countCaks(gameRoot());
    if (!caks) return { skipped: true, firstImport: true, caks: 0 };
    // An explicit skip is already a terminal user decision. It can only be
    // recorded after the modal chose skip (including on a first import, where
    // later CAKs are the result of that import), so it never needs a backup.
    if (record && (record.decision === 'skip' || record.status === 'skipped')) {
      return { skipped: true, firstImport: false, caks };
    }
    if (!record || record.status !== 'completed') {
      throw new Error('Finish or skip the verified backup and import step before installing the loaders.');
    }
    const hash = String(record.backupManifestSha256 || '').trim();
    if (!/^[0-9a-f]{64}$/i.test(hash)) {
      throw new Error('The completed decision has no verified backup manifest hash; refusing to install over existing CAKs.');
    }
    if (!verifyBackupManifest) {
      throw new Error('Main-side backup verification is not configured; refusing to trust a renderer-provided decision.');
    }
    if (!verifyBackupManifest({ gameId, gameRoot: gameRoot(), backupManifestSha256: hash, runId: record.runId || '' })) {
      throw new Error('The recorded backup manifest could not be verified for this game folder; refusing to install.');
    }
    return { skipped: false, firstImport: false, caks, backupManifestSha256: hash };
  }

  function countCaks(root) {
    const mods = path.join(root, 'mods');
    if (!fs.existsSync(mods) || !fs.statSync(mods).isDirectory()) return 0;
    return fs.readdirSync(mods, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.isSymbolicLink() && /\.cak$/i.test(entry.name)).length;
  }

  function preflight(gameId) {
    const root = gameRoot();
    if (!root) return { ok: false, gameId: gameId || 'wwe2k26', reason: 'Choose the game folder first.', hasCaks: false, caks: 0, gate: null };
    const caks = countCaks(root);
    const record = readRecord(gameId);
    const sameRoot = record && path.resolve(String(record.gameRoot || '')) === root;
    const decisionRecorded = Boolean(sameRoot && (record.decision === 'skip'
      || (record.status === 'completed' && /^[0-9a-f]{64}$/i.test(String(record.backupManifestSha256 || '')))));
    return {
      ok: true,
      gameId: gameId || 'wwe2k26',
      gameRoot: root,
      modsFolder: path.join(root, 'mods'),
      importsFolder: path.join(root, 'imports'),
      caks,
      hasCaks: caks > 0,
      gate: record && sameRoot ? record : null,
      needsDecision: caks > 0 && !decisionRecorded
    };
  }

  function decide(request = {}) {
    const gameId = request.gameId || 'wwe2k26';
    const root = gameRoot();
    if (!root) throw new Error('Choose the game folder first.');
    const decision = request.decision === 'skip' ? 'skip' : request.decision === 'backup' ? 'backup' : '';
    if (!decision) throw new Error('Choose skip or backup.');
    // Skip is the modal's explicit, terminal choice. The Setup import flow does
    // not offer it when CAKs exist (prepareGate always backs up), but the
    // loader-install gate must still honour a deliberate skip.
    const gateId = 'gate-' + now().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomBytes(3).toString('hex');
    const record = writeRecord(gameId, {
      schema: SCHEMA,
      gateId,
      gameId,
      gameRoot: root,
      decision,
      status: decision === 'skip' ? 'skipped' : 'backup-started',
      runId: request.runId || null,
      createdAt: now().toISOString(),
      completedAt: decision === 'skip' ? now().toISOString() : null,
      lastError: null
    });
    return { ok: true, gate: record };
  }

  function complete(request = {}) {
    const gameId = request.gameId || 'wwe2k26';
    const root = gameRoot();
    if (!root) throw new Error('Choose the game folder first.');
    const current = readRecord(gameId);
    if (!current || path.resolve(String(current.gameRoot || '')) !== root) throw new Error('The pre-install decision is missing or for another game folder.');
    if (request.gateId && current.gateId !== request.gateId) throw new Error('The pre-install decision does not match this install.');
    const caks = countCaks(root);
    const claimed = String(request.backupManifestSha256 || '').trim();
    if (caks > 0) {
      if (current.status === 'skipped') {
        throw new Error('That decision skipped the backup; a skip is not valid while CAKs exist. Run a verified backup before completing.');
      }
      const verified = requireVerifiedBackup(gameId, {
        ...current,
        status: 'completed',
        backupManifestSha256: claimed,
        runId: request.runId || current.runId || null
      });
      if (verified.skipped) throw new Error('A verified backup manifest is required before importing over existing CAKs.');
    } else if (claimed && !/^[0-9a-f]{64}$/i.test(claimed)) {
      throw new Error('The backup manifest hash is not a SHA-256 value.');
    }
    const record = writeRecord(gameId, {
      ...current,
      status: 'completed',
      runId: request.runId || current.runId || null,
      backupManifestSha256: claimed || null,
      completedAt: now().toISOString(),
      lastError: null
    });
    return { ok: true, gate: record };
  }

  function fail(request = {}) {
    const gameId = request.gameId || 'wwe2k26';
    const current = readRecord(gameId);
    if (!current) return { ok: false, reason: 'No decision record.' };
    const record = writeRecord(gameId, { ...current, status: 'failed', lastError: oneLine(request.error) || 'Backup/import failed.', completedAt: now().toISOString() });
    return { ok: true, gate: record };
  }

  // Called by the main-process install path. No CAKs means no decision needed;
  // with CAKs the recorded decision must be terminal and match this game root.
  function assertInstallAllowed(gameId, gateId) {
    const root = gameRoot();
    if (!root) throw new Error('Choose the game folder first.');
    const caks = countCaks(root);
    if (!caks) return { ok: true, skipped: true, caks: 0 };
    const record = readRecord(gameId);
    if (!record || path.resolve(String(record.gameRoot || '')) !== root) {
      throw new Error('Run the backup and import decision before installing the loaders.');
    }
    if (gateId && record.gateId !== gateId) throw new Error('The pre-install decision does not match this install.');
    // A "skipped" record is only valid for a first import. Once CAKs exist the
    // install path must have a main-verified backup manifest hash.
    const verified = requireVerifiedBackup(gameId, record);
    return { ok: true, skipped: verified.skipped, gate: record, caks, backupManifestSha256: verified.backupManifestSha256 || null };
  }

  return { preflight, decide, complete, fail, assertInstallAllowed, gatePath, SCHEMA };
}

module.exports = { createImportGateService, SCHEMA };
