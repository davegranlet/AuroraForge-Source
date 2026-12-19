'use strict';

// Universe save snapshot / restore.
//
// The save codec lives in animation/tools/aurora-formats/gamesave.js (TCAW
// header, slotId at +8). This module adds only the snapshot flow:
//
//   snapshot  read the save, parse its header, copy it to a caller-specified
//             destination and record a SHA-256 manifest beside the copy;
//   verify    re-hash every recorded file and compare its header fields;
//   restore   verify first, then copy the bytes back to an explicitly allowed
//             target and confirm the written hash and slot id.
//
// It never writes to a game directory on its own: both the destination and
// the restore target are supplied by the caller, and restore refuses any
// target outside its allowed root.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const gamesave = require('../../../animation/tools/aurora-formats/gamesave.js');
const { assertInside } = require('./apply');

const SNAPSHOT_SCHEMA = 'aurora-forge-save-snapshot/v1';

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function sanitizeName(name) {
  return String(name ?? '')
    .replace(/[^\w\- ']/g, '_')
    .trim();
}

function timestamp(now) {
  const pad = (value, width = 2) => String(value).padStart(width, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function readRegularFile(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new Error(`not a regular non-link file: ${file}`);
  }
  return fs.readFileSync(file);
}

function assertSnapshotFile(snapshotDir, name) {
  if (path.basename(name) !== name || name === '' || name === '.' || name === '..') {
    throw new Error(`invalid snapshot file name: ${name}`);
  }
  return assertInside(snapshotDir, path.join(snapshotDir, name));
}

function snapshot({ source, destDir, name = 'universe', now = new Date() } = {}) {
  if (!source) throw new Error('a source save file is required');
  if (!destDir) throw new Error('a destination directory is required');
  const bytes = readRegularFile(source);
  const header = gamesave.parseHeader(bytes);
  const digest = sha256(bytes);
  fs.mkdirSync(destDir, { recursive: true });
  assertInside(destDir, destDir);
  const base = sanitizeName(name) || 'universe';
  const fileName = `slot${header.slotId}_${timestamp(now)}_${base}.save`;
  const target = assertInside(destDir, path.join(destDir, fileName));
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, bytes);
  fs.renameSync(tmp, target);
  const written = fs.readFileSync(target);
  if (sha256(written) !== digest) {
    fs.rmSync(target, { force: true });
    throw new Error('snapshot copy failed its hash check');
  }
  const manifest = {
    schema: SNAPSHOT_SCHEMA,
    made: now.toISOString(),
    slotId: header.slotId,
    header: {
      typeId: header.typeId,
      uniqueId: header.uniqueId,
      displayName: header.displayName,
    },
    sourceName: path.basename(source),
    files: [{ name: fileName, sha256: digest, bytes: bytes.length }],
  };
  const manifestName = `${fileName}.json`;
  const manifestPath = assertInside(destDir, path.join(destDir, manifestName));
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return { file: target, manifest: manifestPath, slotId: header.slotId, sha256: digest };
}

function loadManifest(snapshotDir, manifestFile) {
  if (typeof manifestFile !== 'string' || manifestFile !== path.basename(manifestFile)) {
    throw new Error(`invalid snapshot file name: ${manifestFile}`);
  }
  const manifestPath = assertSnapshotFile(snapshotDir, manifestFile);
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    throw new Error(`snapshot manifest is unreadable: ${error.message}`);
  }
  if (manifest.schema !== SNAPSHOT_SCHEMA) {
    throw new Error(`unexpected snapshot schema: ${manifest.schema}`);
  }
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    throw new Error('snapshot manifest lists no files');
  }
  return { manifest, manifestPath };
}

function verifySnapshot({ snapshotDir, manifestFile }) {
  const { manifest, manifestPath } = loadManifest(snapshotDir, manifestFile);
  const verified = [];
  for (const entry of manifest.files) {
    if (typeof entry.name !== 'string' || typeof entry.sha256 !== 'string' || !Number.isInteger(entry.bytes)) {
      throw new Error('snapshot manifest entry is malformed');
    }
    const file = assertSnapshotFile(snapshotDir, entry.name);
    const bytes = readRegularFile(file);
    const digest = sha256(bytes);
    if (digest !== entry.sha256) {
      throw new Error(`snapshot file failed its hash check: ${entry.name}`);
    }
    if (bytes.length !== entry.bytes) {
      throw new Error(`snapshot file size mismatch: ${entry.name}`);
    }
    const header = gamesave.parseHeader(bytes);
    if (manifest.slotId !== undefined && header.slotId !== manifest.slotId) {
      throw new Error(`snapshot slot id mismatch: ${entry.name}`);
    }
    if (manifest.header) {
      if (manifest.header.typeId !== undefined && header.typeId !== manifest.header.typeId) {
        throw new Error(`snapshot type id mismatch: ${entry.name}`);
      }
      if (manifest.header.uniqueId !== undefined && header.uniqueId !== manifest.header.uniqueId) {
        throw new Error(`snapshot unique id mismatch: ${entry.name}`);
      }
      if (manifest.header.displayName !== undefined && header.displayName !== manifest.header.displayName) {
        throw new Error(`snapshot display name mismatch: ${entry.name}`);
      }
    }
    verified.push({ name: entry.name, sha256: digest, bytes: bytes.length, slotId: header.slotId });
  }
  return { ok: true, manifestPath, files: verified };
}

function restoreSnapshot({ snapshotDir, manifestFile, targetFile, allowedRoot }) {
  if (!targetFile) throw new Error('a restore target file is required');
  if (!allowedRoot) throw new Error('an allowed root is required for restore');
  const check = verifySnapshot({ snapshotDir, manifestFile });
  const entry = check.files[0];
  const target = assertInside(allowedRoot, targetFile);
  let stat;
  try {
    stat = fs.lstatSync(target);
  } catch {
    stat = null;
  }
  if (stat && stat.isSymbolicLink()) {
    throw new Error(`refusing to restore through a link: ${target}`);
  }
  const source = assertSnapshotFile(snapshotDir, entry.name);
  const bytes = fs.readFileSync(source);
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, bytes);
  try {
    fs.renameSync(tmp, target);
  } catch (error) {
    if (error.code !== 'EPERM' && error.code !== 'EEXIST' && error.code !== 'ENOTEMPTY') throw error;
    fs.rmSync(target, { force: true });
    fs.renameSync(tmp, target);
  }
  const written = fs.readFileSync(target);
  const digest = sha256(written);
  if (digest !== entry.sha256) {
    throw new Error('restored file failed its hash check');
  }
  const header = gamesave.parseHeader(written);
  if (header.slotId !== entry.slotId) {
    throw new Error(`restored slot id mismatch (${header.slotId} != ${entry.slotId})`);
  }
  return { restored: true, target, slotId: header.slotId, sha256: digest };
}

module.exports = {
  SNAPSHOT_SCHEMA,
  snapshot,
  verifySnapshot,
  restoreSnapshot,
};
