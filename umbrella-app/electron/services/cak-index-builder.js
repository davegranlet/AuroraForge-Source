'use strict';

// Deterministic, verified loader sidecars for import runs.
//
// The legacy manifest writer keeps its historical all-scanned-CAK index. Import
// runs use this builder instead because the loader's conflict gate must see the
// final enabled set only: no missing files, no stale providers, and no
// timestamps that would make two identical inputs produce different bytes.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const INDEX_NAME = 'aurora-cak-index.txt';
const CATALOG_NAME = 'aurora-mod-catalog.json';

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

function physicalCaks(modsRoot) {
  return fs.readdirSync(modsRoot, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.isSymbolicLink() && /\.cak$/i.test(entry.name))
    .map((entry) => entry.name)
    .sort((left, right) => {
      const a = left.toLowerCase();
      const b = right.toLowerCase();
      return a < b ? -1 : a > b ? 1 : (left < right ? -1 : left > right ? 1 : 0);
    });
}

function sortedFiles(files) {
  return [...new Set((files || []).map((file) => String(file).replace(/\\/g, '/')))]
    .sort((left, right) => {
      const a = left.toLowerCase();
      const b = right.toLowerCase();
      return a < b ? -1 : a > b ? 1 : (left < right ? -1 : left > right ? 1 : 0);
    });
}

function writePair(modsRoot, indexBuffer, catalogBuffer) {
  const indexTarget = path.join(modsRoot, INDEX_NAME);
  const catalogTarget = path.join(modsRoot, CATALOG_NAME);
  const suffix = '.' + process.pid + '-' + Date.now() + '.tmp';
  const indexTemporary = indexTarget + suffix;
  const catalogTemporary = catalogTarget + suffix;
  const indexBackup = indexTarget + suffix + '.bak';
  const catalogBackup = catalogTarget + suffix + '.bak';
  const indexDisplaced = indexTarget + suffix + '.displaced';
  const catalogDisplaced = catalogTarget + suffix + '.displaced';
  let indexHad = false;
  let catalogHad = false;
  try {
    fs.writeFileSync(indexTemporary, indexBuffer, { flag: 'wx' });
    fs.writeFileSync(catalogTemporary, catalogBuffer, { flag: 'wx' });
    if (fs.existsSync(indexTarget)) { fs.copyFileSync(indexTarget, indexBackup); indexHad = true; }
    if (fs.existsSync(catalogTarget)) { fs.copyFileSync(catalogTarget, catalogBackup); catalogHad = true; }
    // Displace by rename, never unlink: a crash between the two renames leaves
    // the previous file recoverable instead of a missing loader index.
    if (indexHad) fs.renameSync(indexTarget, indexDisplaced);
    if (catalogHad) fs.renameSync(catalogTarget, catalogDisplaced);
    fs.renameSync(indexTemporary, indexTarget);
    fs.renameSync(catalogTemporary, catalogTarget);
    if (!fs.readFileSync(indexTarget).equals(indexBuffer)) throw new Error('The loader index did not read back as written.');
    if (!fs.readFileSync(catalogTarget).equals(catalogBuffer)) throw new Error('The mod catalog did not read back as written.');
    return { indexTarget, catalogTarget, indexSha256: sha256(indexBuffer), catalogSha256: sha256(catalogBuffer) };
  } catch (error) {
    for (const temporary of [indexTemporary, catalogTemporary]) {
      try { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); } catch (_cleanup) { /* leave evidence */ }
    }
    try {
      if (indexHad && fs.existsSync(indexDisplaced)) {
        if (fs.existsSync(indexTarget)) fs.unlinkSync(indexTarget);
        fs.renameSync(indexDisplaced, indexTarget);
      } else if (indexHad && fs.existsSync(indexBackup)) {
        fs.copyFileSync(indexBackup, indexTarget);
      } else if (!indexHad && fs.existsSync(indexTarget)) fs.unlinkSync(indexTarget);
    } catch (_restore) { /* report the original failure */ }
    try {
      if (catalogHad && fs.existsSync(catalogDisplaced)) {
        if (fs.existsSync(catalogTarget)) fs.unlinkSync(catalogTarget);
        fs.renameSync(catalogDisplaced, catalogTarget);
      } else if (catalogHad && fs.existsSync(catalogBackup)) {
        fs.copyFileSync(catalogBackup, catalogTarget);
      } else if (!catalogHad && fs.existsSync(catalogTarget)) fs.unlinkSync(catalogTarget);
    } catch (_restore) { /* report the original failure */ }
    throw error;
  } finally {
    for (const backup of [indexBackup, catalogBackup, indexDisplaced, catalogDisplaced]) {
      try { if (fs.existsSync(backup)) fs.unlinkSync(backup); } catch (_cleanup) { /* harmless */ }
    }
  }
}

function buildDeterministicCakIndex({ modsRoot, collisionResult, cakOrder }) {
  if (!modsRoot || !fs.existsSync(modsRoot)) throw new Error('The mods folder is not available.');
  const report = collisionResult && collisionResult.report;
  if (!report || !report.filesByArchive) throw new Error('The final CAK scan did not produce a file index.');
  const physical = physicalCaks(modsRoot);
  for (const name of physical) {
    if (!Object.prototype.hasOwnProperty.call(report.filesByArchive, name)) {
      throw new Error('The final CAK scan is missing ' + name + '; the loader index was not written.');
    }
  }
  const enabled = new Set((Array.isArray(cakOrder) ? cakOrder : []).map((name) => String(name).toLowerCase()));
  const filesByArchive = new Map();
  for (const name of physical) filesByArchive.set(name, sortedFiles(report.filesByArchive[name]));
  const missingEnabled = (Array.isArray(cakOrder) ? cakOrder : [])
    .filter((name) => !physical.some((item) => item.toLowerCase() === String(name).toLowerCase()));

  // Index: only enabled, physically present CAKs, in mount order.
  const lines = ['# Aurora CAK file index v1', '# one "cak <name>" line, then one "file <virtual path>" line per file'];
  let indexFiles = 0;
  let indexCaks = 0;
  for (const requested of Array.isArray(cakOrder) ? cakOrder : []) {
    const name = physical.find((item) => item.toLowerCase() === String(requested).toLowerCase());
    if (!name) continue;
    const files = filesByArchive.get(name);
    if (!files.length) continue;
    lines.push('cak ' + name);
    for (const file of files) lines.push('file ' + file.replace(/[\r\n]/g, ''));
    indexFiles += files.length;
    indexCaks += 1;
  }
  const indexBuffer = Buffer.from(lines.join('\n') + '\n', 'utf8');

  // Catalog: every physically present CAK, stable name order, enabled flag from
  // the final mount union. No generated timestamp, so identical inputs are
  // byte-identical.
  const catalog = { version: 1, caks: physical.map((name) => ({
    cak: name,
    enabled: enabled.has(name.toLowerCase()),
    files: filesByArchive.get(name)
  })) };
  const catalogBuffer = Buffer.from(JSON.stringify(catalog, null, 2) + '\n', 'utf8');
  const written = writePair(modsRoot, indexBuffer, catalogBuffer);
  return {
    ok: true,
    ...written,
    caks: indexCaks,
    files: indexFiles,
    catalogCaks: catalog.caks.length,
    missingEnabled,
    indexSha256: written.indexSha256,
    catalogSha256: written.catalogSha256
  };
}

module.exports = {
  buildDeterministicCakIndex,
  physicalCaks,
  sortedFiles,
  INDEX_NAME,
  CATALOG_NAME
};
