'use strict';

// Verified, copy-only backup of the game's `mods` folder.
//
// The existing mods-backup-service.js snapshots the ModsGoHere workspace, not
// <game>\mods; reusing it unchanged would back up the wrong tree (audit
// CODE-AUDIT-IMPORT.md section 3.1). This service has an explicit game root and
// follows the audit's recommended run layout:
//
//   %APPDATA%\AuroraForge\import-runs\<runId>\backup\
//     backup-manifest.json     (schema, hashes, ownership, manifest order)
//     mods\<file>              (every regular file from <game>\mods)
//     packages\Custom*.pck     (only when present in <game>\sound)
//
// Rules:
//   * copy only; nothing in the game folder is moved, renamed or deleted;
//   * every destination copy is re-hashed and compared with the source;
//   * the manifest is written atomically and read back;
//   * any failure removes only the partial run folder created by this call.
//
// The destination is refused when it is inside the game folder (or when the
// game folder is inside it), so a backup can never become loader input.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createModOwnershipClassifier } = require('./mod-ownership-classifier');

const SCHEMA = 'auroraforge/game-mods-backup/v1';
const MANIFEST_NAME = 'backup-manifest.json';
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

function sha256Bytes(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

function isInside(parent, child) {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function safeRunId(value) {
  const cleaned = String(value || '').replace(/[:.]/g, '-').replace(/[^A-Za-z0-9_-]/g, '-');
  return cleaned || new Date().toISOString().replace(/[:.]/g, '-');
}

function defaultAppDataRoot() {
  const appData = String(process.env.APPDATA || '').trim();
  if (appData) return appData;
  return path.join(os.homedir(), 'AppData', 'Roaming');
}

function createGameModsBackupService(options = {}) {
  const getGameRoot = typeof options.getGameRoot === 'function' ? options.getGameRoot : () => '';
  const getAppDataRoot = typeof options.getAppDataRoot === 'function' ? options.getAppDataRoot : defaultAppDataRoot;
  const getJournal = typeof options.getJournal === 'function' ? options.getJournal : () => null;
  const now = typeof options.now === 'function' ? options.now : () => new Date();
  const copyFile = typeof options.copyFile === 'function' ? options.copyFile : (source, target, mode) => fs.copyFileSync(source, target, mode);
  const log = typeof options.log === 'function' ? options.log : () => {};

  const classifier = options.classifier || createModOwnershipClassifier({
    openArchive: options.openArchive,
    readDictionary: options.readDictionary,
    log
  });

  function resolveGameRoot() {
    const value = String(getGameRoot() || '').trim();
    if (!value) throw new Error('Choose the WWE 2K26 game folder first.');
    const root = path.resolve(value);
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error('The game folder no longer exists.');
    return root;
  }

  function resolveDestination(gameRoot, request) {
    const runId = safeRunId(request.runId);
    let base;
    if (request.backupRoot) {
      base = path.resolve(String(request.backupRoot));
    } else {
      base = path.join(path.resolve(String(getAppDataRoot() || defaultAppDataRoot())), 'AuroraForge', 'import-runs');
    }
    const runDir = path.join(base, runId);
    const backupDir = path.join(runDir, 'backup');
    const modsRoot = path.join(gameRoot, 'mods');
    const importsRoot = path.join(gameRoot, 'imports');
    const soundRoot = path.join(gameRoot, 'sound');
    for (const protectedRoot of [gameRoot, modsRoot, importsRoot, soundRoot]) {
      if (path.resolve(base) === path.resolve(protectedRoot) || isInside(protectedRoot, base)) {
        throw new Error('The backup folder cannot be inside ' + protectedRoot + '. Choose a folder outside the game folder.');
      }
      if (isInside(base, protectedRoot)) {
        throw new Error('The game folder cannot be inside the backup folder.');
      }
    }
    return { runId, base, runDir, backupDir };
  }

  function backup(request = {}) {
    const gameRoot = resolveGameRoot();
    const modsRoot = path.join(gameRoot, 'mods');
    if (!fs.existsSync(modsRoot) || !fs.statSync(modsRoot).isDirectory()) throw new Error('The game has no mods folder.');
    const destination = resolveDestination(gameRoot, request);
    const runDirExisted = fs.existsSync(destination.runDir);
    if (fs.existsSync(destination.backupDir)) throw new Error('That backup run folder already exists; choose another run id.');
    const inventory = classifier.classifyFolder(gameRoot);
    const inventoryByName = new Map(inventory.files.map((entry) => [entry.name.toLowerCase(), entry]));
    const files = [];
    const packages = [];
    let created = false;
    try {
      fs.mkdirSync(path.join(destination.backupDir, 'mods'), { recursive: true });
      created = true;

      const modsEntries = fs.readdirSync(modsRoot, { withFileTypes: true })
        .filter((entry) => entry.isFile() && !entry.isSymbolicLink())
        .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));

      for (const entry of modsEntries) {
        const source = path.join(modsRoot, entry.name);
        const target = path.join(destination.backupDir, 'mods', entry.name);
        const stat = fs.lstatSync(source);
        if (!stat.isFile() || stat.isSymbolicLink()) continue;
        const sourceSha256 = sha256File(source);
        copyFile(source, target, fs.constants.COPYFILE_EXCL);
        const targetSha256 = sha256File(target);
        if (sourceSha256 !== targetSha256) {
          throw new Error('Backup verification failed for ' + entry.name + ': the copied file does not match the source.');
        }
        const metadata = inventoryByName.get(entry.name.toLowerCase()) || {};
        files.push({
          path: 'mods/' + entry.name,
          source,
          backupPath: target,
          bytes: stat.size,
          mtimeMs: Math.round(stat.mtimeMs),
          sha256: sourceSha256,
          kind: /\.cak$/i.test(entry.name) ? 'cak' : 'control',
          ownership: metadata.ownership || 'unknown',
          protected: metadata.protected === true,
          manifest: metadata.manifest || null,
          contents: metadata.contents || null
        });
      }

      const soundRoot = path.join(gameRoot, 'sound');
      if (fs.existsSync(soundRoot) && fs.statSync(soundRoot).isDirectory()) {
        fs.mkdirSync(path.join(destination.backupDir, 'packages'), { recursive: true });
        const packageEntries = fs.readdirSync(soundRoot, { withFileTypes: true })
          .filter((entry) => entry.isFile() && !entry.isSymbolicLink() && /^custom.*\.pck$/i.test(entry.name))
          .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
        for (const entry of packageEntries) {
          const source = path.join(soundRoot, entry.name);
          const target = path.join(destination.backupDir, 'packages', entry.name);
          const stat = fs.lstatSync(source);
          const sourceSha256 = sha256File(source);
          copyFile(source, target, fs.constants.COPYFILE_EXCL);
          const targetSha256 = sha256File(target);
          if (sourceSha256 !== targetSha256) {
            throw new Error('Backup verification failed for ' + entry.name + ': the copied package does not match the source.');
          }
          packages.push({
            path: 'packages/' + entry.name,
            source,
            backupPath: target,
            bytes: stat.size,
            mtimeMs: Math.round(stat.mtimeMs),
            sha256: sourceSha256,
            kind: 'package',
            ownership: 'package-paired',
            protected: true
          });
        }
      }

      const sourceHashes = {};
      for (const file of files) {
        const name = file.path.startsWith('mods/') ? file.path.slice('mods/'.length) : '';
        if (name === 'manifest.json' || name === 'manifest.imported.json' || name === 'mod-selection.json') {
          sourceHashes[name] = file.sha256;
        }
      }

      const manifest = {
        schema: SCHEMA,
        runId: destination.runId,
        createdAt: now().toISOString(),
        reason: oneLine(request.reason) || 'backup-game-mods',
        gameRoot,
        modsRoot,
        backupDir: destination.backupDir,
        sourceManifests: sourceHashes,
        classifier: {
          primary: inventory.primary,
          imported: inventory.imported,
          selection: inventory.selection,
          counts: inventory.counts,
          hideProviders: inventory.hideProviders
        },
        totals: {
          files: files.length,
          caks: files.filter((file) => file.kind === 'cak').length,
          controlFiles: files.filter((file) => file.kind === 'control').length,
          packages: packages.length,
          bytes: files.reduce((sum, file) => sum + file.bytes, 0) + packages.reduce((sum, file) => sum + file.bytes, 0)
        },
        files,
        packages,
        verified: true
      };

      const manifestPath = path.join(destination.backupDir, MANIFEST_NAME);
      const serialized = Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8');
      const temporary = manifestPath + '.tmp';
      fs.writeFileSync(temporary, serialized, { encoding: 'utf8', flag: 'wx' });
      fs.renameSync(temporary, manifestPath);
      const installed = fs.readFileSync(manifestPath);
      if (!installed.equals(serialized)) throw new Error('The backup manifest did not read back as written.');
      const manifestSha256 = crypto.createHash('sha256').update(installed).digest('hex').toUpperCase();

      let operationId = '';
      const journal = getJournal();
      if (journal && typeof journal.record === 'function') {
        try {
          const operation = journal.record({
            operation: 'backup-game-mods',
            timestamp: manifest.createdAt,
            runId: destination.runId,
            gameRoot,
            backupDir: destination.backupDir,
            manifest: manifestPath,
            manifestSha256,
            files: files.length,
            packages: packages.length,
            result: 'verified'
          });
          operationId = operation && operation.id ? operation.id : '';
        } catch (journalError) {
          log('game-mods-backup: journal record failed (' + oneLine(journalError.message) + ')');
        }
      }
      log('game-mods-backup: ' + destination.runId + ' — ' + files.length + ' file(s), ' + packages.length + ' package(s), verified');
      return {
        ok: true,
        runId: destination.runId,
        backupDir: destination.backupDir,
        manifest: manifestPath,
        manifestSha256,
        files,
        packages,
        totals: manifest.totals,
        classifier: manifest.classifier,
        operationId
      };
    } catch (error) {
      if (created) {
        try { fs.rmSync(destination.backupDir, { recursive: true, force: true }); }
        catch (cleanupError) { log('game-mods-backup: partial backup folder could not be removed (' + oneLine(cleanupError.message) + ')'); }
      }
      if (!runDirExisted) {
        try { fs.rmSync(destination.runDir, { recursive: true, force: true }); }
        catch (cleanupError) { log('game-mods-backup: partial run folder could not be removed (' + oneLine(cleanupError.message) + ')'); }
      }
      throw error;
    }
  }

  function listRuns() {
    const base = path.join(path.resolve(String(getAppDataRoot() || defaultAppDataRoot())), 'AuroraForge', 'import-runs');
    if (!fs.existsSync(base)) return [];
    const runs = [];
    for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const manifestPath = path.join(base, entry.name, 'backup', MANIFEST_NAME);
      if (!fs.existsSync(manifestPath)) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        if (parsed && parsed.schema === SCHEMA) {
          runs.push({ runId: entry.name, createdAt: parsed.createdAt, totals: parsed.totals, backupDir: parsed.backupDir });
        }
      } catch (_error) {
        // An unreadable run stays on disk; it is evidence, not something to delete.
      }
    }
    return runs.sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)));
  }

  // Main-side gate check. A renderer can only hand over a manifest hash; this
  // helper proves that a real, verified backup manifest with that exact hash
  // exists under the import-runs folder for this game root. The gate must never
  // trust a remembered hash alone.
  function verifyManifest(request = {}) {
    let root;
    try { root = resolveGameRoot(); } catch (_error) { return false; }
    const claimed = String(request.backupManifestSha256 || '').trim().toUpperCase();
    if (!/^[0-9A-F]{64}$/.test(claimed)) return false;
    const base = path.join(path.resolve(String(getAppDataRoot() || defaultAppDataRoot())), 'AuroraForge', 'import-runs');
    if (!fs.existsSync(base)) return false;
    let candidates;
    const requestedRun = String(request.runId || '').trim();
    if (requestedRun) {
      candidates = [safeRunId(requestedRun)];
    } else {
      candidates = fs.readdirSync(base, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
        .map((entry) => entry.name);
    }
    for (const runId of candidates) {
      const runDir = path.join(base, runId);
      const backupDir = path.join(runDir, 'backup');
      const manifestPath = path.join(backupDir, MANIFEST_NAME);
      try {
        const stat = fs.lstatSync(manifestPath);
        if (!stat.isFile() || stat.isSymbolicLink()) continue;
        const bytes = fs.readFileSync(manifestPath);
        if (sha256Bytes(bytes) !== claimed) continue;
        const parsed = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
        if (!parsed || parsed.schema !== SCHEMA || parsed.verified !== true) continue;
        if (path.resolve(String(parsed.gameRoot || '')) !== root) continue;
        if (path.resolve(String(parsed.backupDir || '')) !== path.resolve(backupDir)) continue;
        if (!isInside(runDir, backupDir)) continue;
        return true;
      } catch (_error) {
        // An unreadable or mismatched run is not proof; keep looking.
      }
    }
    return false;
  }

  return { backup, listRuns, verifyManifest, SCHEMA, MANIFEST_NAME };
}

module.exports = {
  createGameModsBackupService,
  sha256File,
  isInside,
  SCHEMA,
  MANIFEST_NAME
};
