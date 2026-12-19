'use strict';

// Aurora Forge - read-only prop dependency check.
//
// Reads a .propsprofile, collects the distinct prop IDs it places, then looks
// for matching prop assets inside a project or payload folder. A prop is only
// "present" when a file or directory whose name starts with the zero-padded or
// bare ID is found. This is a presence check, not a guarantee the asset is the
// right variant.

const fs = require('node:fs');
const path = require('node:path');
const profileText = require('./aurora-formats/profile-text');

const SCHEMA = 'aurora-forge/prop-dependency-check/v1';
const ASSET_EXTENSIONS = ['.mcd', '.mtls', '.jmtl', '.dds', '.hkt', '.ycl', '.propmaps', '.jsfb'];
const MAX_FILES = 200000;
const MAX_DEPTH = 12;

function walk(root) {
  const files = [];
  const pending = [{ dir: root, depth: 0 }];
  while (pending.length && files.length < MAX_FILES) {
    const { dir, depth } = pending.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (_error) {
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (depth < MAX_DEPTH) pending.push({ dir: full, depth: depth + 1 });
        continue;
      }
      if (entry.isFile()) files.push(full);
      if (files.length >= MAX_FILES) break;
    }
  }
  return files;
}

function idPatterns(id) {
  const text = String(id);
  const patterns = new Set([text]);
  // Zero-padded forms seen in native prop payloads (0005, 00123).
  for (const width of [3, 4, 5, 6]) {
    if (text.length < width) patterns.add(text.padStart(width, '0'));
  }
  return Array.from(patterns);
}

function matchesId(filePath, patterns) {
  const base = path.basename(filePath).toLowerCase();
  const extension = path.extname(base);
  if (!ASSET_EXTENSIONS.includes(extension)) return false;
  const stem = base.slice(0, -extension.length);
  for (const pattern of patterns) {
    const prefix = pattern.toLowerCase();
    // Match "0005", "0005_Table", "0005-table" but not "00050".
    if (stem === prefix) return true;
    if (stem.startsWith(prefix) && /[^0-9]/.test(stem.charAt(prefix.length))) return true;
  }
  return false;
}

function checkPropDependencies(profileFile, assetRoot) {
  const resolvedProfile = path.resolve(String(profileFile || ''));
  const resolvedRoot = path.resolve(String(assetRoot || ''));
  const result = {
    schema: SCHEMA,
    profile: resolvedProfile,
    assetRoot: resolvedRoot,
    valid: false,
    errors: [],
    propCount: 0,
    uniqueIds: 0,
    assetsScanned: 0,
    present: [],
    missing: [],
    ambiguous: [],
    notes: ['Presence is checked by filename prefix only. A match does not prove the asset is the correct variant or that the game will resolve it.']
  };
  if (!fs.existsSync(resolvedProfile) || !fs.statSync(resolvedProfile).isFile()) {
    result.errors.push('choose an existing .propsprofile file');
    return result;
  }
  if (!fs.existsSync(resolvedRoot) || !fs.statSync(resolvedRoot).isDirectory()) {
    result.errors.push('choose an existing project or payload folder');
    return result;
  }
  const document = profileText.parseFile(resolvedProfile);
  if (document.format !== 'propsprofile') {
    result.errors.push(`profile format is ${document.format}, expected propsprofile`);
    return result;
  }
  const placement = profileText.readPlacement(document);
  result.propCount = placement.recordCount;
  const ids = new Map();
  for (const prop of placement.props) {
    if (prop.issues.length || prop.propId === null) continue;
    const key = String(prop.propId);
    ids.set(key, (ids.get(key) || 0) + 1);
  }
  result.uniqueIds = ids.size;
  const files = walk(resolvedRoot);
  result.assetsScanned = files.length;
  for (const [id, placements] of Array.from(ids.entries()).sort((a, b) => Number(a[0]) - Number(b[0]))) {
    const patterns = idPatterns(id);
    const matches = files.filter((file) => matchesId(file, patterns));
    const entry = { propId: Number(id), placements, patterns, files: matches.map((file) => path.relative(resolvedRoot, file).split(path.sep).join('/')) };
    if (!matches.length) result.missing.push(entry);
    else if (matches.length > 4) result.ambiguous.push({ ...entry, note: 'more than four files match this prefix' });
    else result.present.push(entry);
  }
  result.valid = result.errors.length === 0;
  return result;
}

module.exports = { checkPropDependencies, SCHEMA, idPatterns, ASSET_EXTENSIONS };
