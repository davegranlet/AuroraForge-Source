'use strict';
// Aurora Forge - automatic restore points for the mods folder.
//
// Users break their setup by overwriting or half-copying a mod. Rather than asking
// them to keep their own copies, the app snapshots the mods folder itself:
//
//   * every file is stored once in a content-addressed blob store, so ten restore
//     points of the same 300 MB CAK cost one copy;
//   * a manifest records exactly what the folder looked like (path, size, hash);
//   * restoring writes the snapshot back and takes a safety snapshot first, so a
//     restore can itself be undone;
//   * files that appeared after the snapshot are reported, never silently deleted.
//
// Snapshots live beside the mods folder, never inside it.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SCHEMA = 'auroraforge-mods-backup/v1';
const MANIFEST_NAME = 'manifest.json';
const BLOB_DIR = 'blobs';
const DEFAULT_KEEP = 20;
const CHUNK = 1024 * 1024;

function hashFile(file) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.allocUnsafe(CHUNK);
    let position = 0;
    for (;;) {
      const read = fs.readSync(fd, buffer, 0, buffer.length, position);
      if (!read) break;
      hash.update(buffer.subarray(0, read));
      position += read;
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex').toUpperCase();
}

function safeRelative(value) {
  const normalized = String(value || '').replace(/\\/g, '/');
  const parts = normalized.split('/');
  if (!normalized || normalized.startsWith('/') || /^[a-z]:/i.test(normalized)) return null;
  if (parts.some((part) => !part || part === '.' || part === '..')) return null;
  return parts.join('/');
}

function createModsBackupService(options = {}) {
  const workspace = options.workspace;
  if (!workspace || typeof workspace.requireRoot !== 'function') throw new Error('mods-backup: workspace is required');
  const log = options.log || (() => {});
  const now = options.now || (() => new Date());
  const keep = Number(options.keep) > 0 ? Number(options.keep) : DEFAULT_KEEP;
  const maxAutoBytes = Number(options.maxAutoBytes) > 0 ? Number(options.maxAutoBytes) : 4 * 1024 * 1024 * 1024;

  function stampId() {
    const iso = now().toISOString().replace(/[:.]/g, '-');
    return `${iso}-${crypto.randomBytes(3).toString('hex')}`;
  }

  function listFiles(root, skipDirName, listOptions = {}) {
    const withHash = listOptions.hash !== false;
    const out = [];
    const queue = [root];
    while (queue.length) {
      const current = queue.shift();
      const entries = fs.readdirSync(current, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          if (skipDirName && entry.name.toLowerCase() === skipDirName.toLowerCase()) continue;
          queue.push(full);
          continue;
        }
        const stat = fs.statSync(full);
        out.push({
          path: path.relative(root, full).replace(/\\/g, '/'),
          size: stat.size,
          mtimeMs: Math.round(stat.mtimeMs),
          sha256: withHash ? hashFile(full) : null
        });
      }
    }
    out.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
    return out;
  }

  function snapshotDir(id) {
    const root = workspace.requireRoot();
    return path.join(root.backupsRoot, id);
  }

  function snapshot(options2 = {}) {
    const root = workspace.requireRoot();
    const id = stampId();
    const directory = path.join(root.backupsRoot, id);
    const blobDir = path.join(root.backupsRoot, BLOB_DIR);
    fs.mkdirSync(blobDir, { recursive: true });
    fs.mkdirSync(directory, { recursive: true });

    const files = listFiles(root.modsGoHere, 'AuroraForge-Backups');
    let stored = 0;
    let reused = 0;
    for (const file of files) {
      const blob = path.join(blobDir, file.sha256.toLowerCase());
      if (fs.existsSync(blob)) {
        reused += 1;
        continue;
      }
      fs.copyFileSync(path.join(root.modsGoHere, file.path), blob);
      stored += 1;
    }

    const manifest = {
      schema: SCHEMA,
      id,
      createdAt: now().toISOString(),
      reason: String(options2.reason || 'manual'),
      label: options2.label ? String(options2.label) : null,
      modsGoHere: root.modsGoHere,
      totals: {
        files: files.length,
        bytes: files.reduce((sum, file) => sum + file.size, 0),
        blobsStored: stored,
        blobsReused: reused
      },
      files
    };
    const temporary = path.join(directory, MANIFEST_NAME + '.tmp');
    fs.writeFileSync(temporary, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    fs.renameSync(temporary, path.join(directory, MANIFEST_NAME));
    log(`mods-backup: snapshot ${id} (${files.length} file(s), ${stored} new blob(s))`);

    try {
      prune();
    } catch (error) {
      log('mods-backup: prune failed (' + String(error.message || error) + ')');
    }
    return { id, createdAt: manifest.createdAt, reason: manifest.reason, totals: manifest.totals };
  }

  function readManifest(id) {
    if (!/^[A-Za-z0-9._-]+$/.test(String(id || ''))) throw new Error('That backup id is not valid.');
    const directory = snapshotDir(id);
    const file = path.join(directory, MANIFEST_NAME);
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!manifest || manifest.schema !== SCHEMA || !Array.isArray(manifest.files)) {
      throw new Error('That backup is not readable.');
    }
    return manifest;
  }

  function list(limit = 20) {
    const root = workspace.requireRoot();
    if (!fs.existsSync(root.backupsRoot)) return [];
    const entries = fs.readdirSync(root.backupsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== BLOB_DIR)
      .map((entry) => entry.name)
      .sort()
      .reverse();
    const out = [];
    for (const id of entries) {
      if (out.length >= Math.min(Math.max(limit, 1), 200)) break;
      try {
        const manifest = readManifest(id);
        out.push({
          id,
          createdAt: manifest.createdAt,
          reason: manifest.reason,
          label: manifest.label,
          files: manifest.totals ? manifest.totals.files : manifest.files.length,
          bytes: manifest.totals ? manifest.totals.bytes : 0
        });
      } catch (_error) {
        out.push({ id, createdAt: null, reason: 'unreadable', files: 0, bytes: 0 });
      }
    }
    return out;
  }

  function prune(limit = keep) {
    const root = workspace.requireRoot();
    if (!fs.existsSync(root.backupsRoot)) return { removed: 0 };
    const ids = fs.readdirSync(root.backupsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== BLOB_DIR)
      .map((entry) => entry.name)
      .sort()
      .reverse();
    const removed = ids.slice(Math.max(limit, 1));
    for (const id of removed) {
      fs.rmSync(path.join(root.backupsRoot, id), { recursive: true, force: true });
    }
    if (removed.length) {
      const referenced = new Set();
      for (const id of ids.slice(0, Math.max(limit, 1))) {
        try {
          for (const file of readManifest(id).files) referenced.add(String(file.sha256).toLowerCase());
        } catch (_error) {
          // An unreadable manifest keeps its blobs; deleting them could destroy data.
        }
      }
      const blobDir = path.join(root.backupsRoot, BLOB_DIR);
      if (fs.existsSync(blobDir)) {
        for (const name of fs.readdirSync(blobDir)) {
          if (!referenced.has(name.toLowerCase())) fs.rmSync(path.join(blobDir, name), { force: true });
        }
      }
    }
    log(`mods-backup: pruned ${removed.length} snapshot(s)`);
    return { removed: removed.length };
  }

  function restore(id, request = {}) {
    if (request.confirm !== true) throw new Error('Restoring a backup needs explicit confirmation.');
    const root = workspace.requireRoot();
    const manifest = readManifest(id);
    const blobDir = path.join(root.backupsRoot, BLOB_DIR);

    // Make the restore undoable before touching anything.
    let safety = null;
    try {
      safety = snapshot({ reason: 'before-restore', label: 'Automatic copy before restoring ' + id });
    } catch (error) {
      log('mods-backup: safety snapshot failed (' + String(error.message || error) + ')');
    }

    let restored = 0;
    let unchanged = 0;
    for (const file of manifest.files) {
      const relative = safeRelative(file.path);
      if (!relative) throw new Error('Backup contains an unsafe path: ' + file.path);
      const target = path.join(root.modsGoHere, relative);
      const blob = path.join(blobDir, String(file.sha256).toLowerCase());
      if (!fs.existsSync(blob)) throw new Error('Backup data is missing for ' + relative + '. The backup cannot be restored completely.');
      if (hashFile(blob) !== String(file.sha256).toUpperCase()) {
        throw new Error('Backup data for ' + relative + ' is damaged. Restore stopped.');
      }
      if (fs.existsSync(target) && fs.statSync(target).isFile() && hashFile(target) === String(file.sha256).toUpperCase()) {
        unchanged += 1;
        continue;
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const temporary = target + '.aurora-restore';
      fs.copyFileSync(blob, temporary);
      fs.renameSync(temporary, target);
      restored += 1;
    }

    const known = new Set(manifest.files.map((file) => String(file.path).toLowerCase()));
    const current = listFiles(root.modsGoHere, 'AuroraForge-Backups', { hash: false });
    const untracked = current.filter((file) => !known.has(file.path.toLowerCase())).map((file) => file.path);

    log(`mods-backup: restored ${restored} file(s) from ${id}`);
    return { id, restored, unchanged, untracked, safetySnapshot: safety ? safety.id : null };
  }

  function signature(files) {
    return files.map((file) => `${file.path}|${file.size}|${file.mtimeMs}`).join('\n');
  }

  // Automatic points are deliberately bounded: hashing and copying a very large library
  // on every start would freeze the window and double disk usage. Above the limit the app
  // says so and leaves the choice to the user's own Back up now button.
  function autoSnapshotIfChanged() {
    const root = workspace.requireRoot();
    const files = listFiles(root.modsGoHere, 'AuroraForge-Backups', { hash: false });
    const bytes = files.reduce((sum, file) => sum + file.size, 0);
    if (bytes > maxAutoBytes) {
      log('mods-backup: automatic restore point skipped, folder is ' + Math.round(bytes / (1024 * 1024)) + ' MB (limit ' + Math.round(maxAutoBytes / (1024 * 1024)) + ' MB)');
      return { created: false, skipped: 'too-large', bytes, files: files.length, maxAutoBytes };
    }
    const latest = list(1)[0];
    if (!latest) {
      const created = snapshot({ reason: 'automatic-first', label: 'First automatic restore point' });
      return { created: true, id: created.id, files: files.length };
    }
    let previous;
    try {
      previous = readManifest(latest.id);
    } catch (_error) {
      const created = snapshot({ reason: 'automatic', label: 'Automatic restore point (previous backup unreadable)' });
      return { created: true, id: created.id, files: files.length };
    }
    const currentSignature = signature(files);
    const previousSignature = signature(previous.files.map((file) => ({
      path: file.path,
      size: file.size,
      mtimeMs: Number(file.mtimeMs) || 0
    })));
    if (currentSignature === previousSignature) return { created: false, id: latest.id, files: files.length };
    const created = snapshot({ reason: 'automatic', label: 'Automatic restore point' });
    return { created: true, id: created.id, files: files.length };
  }

  return { snapshot, list, restore, prune, autoSnapshotIfChanged, readManifest, listFiles };
}

module.exports = { createModsBackupService, SCHEMA, MANIFEST_NAME, BLOB_DIR };
