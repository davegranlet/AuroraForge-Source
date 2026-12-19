const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { gameProfile } = require('./game-profiles');

const MAX_CAKS = 32;
const MAX_PACKAGES = 16;
function sha256(filePath) { return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex').toUpperCase(); }
function regularFiles(root, predicate) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isFile() && !entry.isSymbolicLink() && predicate(entry.name)).map((entry) => entry.name).sort();
}
function validateOrder(values, available, limit, label) {
  if (!Array.isArray(values) || values.length > limit) throw new Error(`${label} order is invalid or exceeds its limit.`);
  const allowed = new Map(available.map((name) => [name.toLowerCase(), name])); const seen = new Set();
  return values.map((value) => {
    if (typeof value !== 'string' || !allowed.has(value.toLowerCase())) throw new Error(`${label} contains a file that is not an available regular direct-child entry.`);
    const key = value.toLowerCase(); if (seen.has(key)) throw new Error(`${label} contains a duplicate entry.`); seen.add(key); return allowed.get(key);
  });
}

// An unresolved entry has no trustworthy virtual path, so it could be a
// shared Sdb/ENG.sdb or one of the four tables without appearing in the
// resolved collision lists. Treat that as a failure instead of assuming the
// CAK is harmless (the old fail-open behaviour).
function assertNoUnresolvedEnabledCaks(cakOrder, collisionResult) {
  const enabled = new Set(cakOrder.map((name) => String(name).toLowerCase()));
  const unresolvedByArchive = collisionResult.report && collisionResult.report.unresolvedByArchive;
  if (unresolvedByArchive && typeof unresolvedByArchive === 'object') {
    const names = Object.entries(unresolvedByArchive)
      .filter(([archive, count]) => enabled.has(String(archive).toLowerCase()) && Number(count) > 0)
      .map(([archive, count]) => `${archive} (${count})`);
    if (names.length) {
      throw new Error(`Manifest refused: an enabled CAK contains unresolved file names, so its shared SDB paths cannot be proven unique: ${names.join(', ')}. Repair the CAK name catalog or disable it, then retry.`);
    }
  }
  const unresolvedHashCollisions = Number(collisionResult.report && collisionResult.report.totals
    ? collisionResult.report.totals.unresolvedHashCollisions
    : 0);
  if (unresolvedHashCollisions > 0) {
    throw new Error(`Manifest refused: ${unresolvedHashCollisions} unresolved file-hash collision(s) could hide a duplicate shared SDB provider. Resolve the CAK names or disable the colliding CAK(s), then retry.`);
  }
  // B4: a capped collision list cannot prove no extra conflicts. If the scan
  // truncated, we cannot see every colliding CAK; fail closed.
  const totals = (collisionResult.report && collisionResult.report.totals) || {};
  if (totals.collisionLimitReached === true) {
    throw new Error('Manifest refused: the collision scan reached its cap, so duplicate providers cannot be proven absent. Resolve collisions or disable CAKs, then retry.');
  }
}

function validateSharedSdbProviders(cakOrder, collisionResult) {
  if (!collisionResult || !collisionResult.found || !collisionResult.report) {
    throw new Error('Cannot verify shared SDB uniqueness. Run the CAK scan and resolve unreadable archives before saving the mod manifest.');
  }
  const enabled = new Set(cakOrder.map((name) => String(name).toLowerCase()));
  const unreadableEnabled = (collisionResult.errors || []).filter((entry) => enabled.has(String(entry.archive || '').toLowerCase()));
  if (unreadableEnabled.length) {
    throw new Error(`Manifest refused: an enabled CAK could not be scanned for SDB files (${unreadableEnabled.map((entry) => entry.archive).join(', ')}). Repair or disable those CAKs, then retry.`);
  }
  assertNoUnresolvedEnabledCaks(cakOrder, collisionResult);
  const conflicts = (collisionResult.report.sdbCollisions || []).map((entry) => ({
    path: entry.virtualPath,
    providers: (entry.providers || []).map((provider) => provider.archive).filter((archive) => enabled.has(String(archive).toLowerCase()))
  })).filter((entry) => entry.providers.length > 1);
  if (conflicts.length) {
    const summary = conflicts.map((entry) => `${entry.path} (${entry.providers.join(', ')})`).join('; ');
    throw new Error(`Manifest refused: only one enabled CAK may provide each shared SDB path. Merge edits into the shared ModsGoHere SDB package and disable the duplicate provider(s): ${summary}`);
  }
}

// Owner rule: no silent overwrite. Any file supplied by more than one *enabled* CAK blocks the
// manifest, not just SDB paths. The loaders refuse the same conflicts at load time.
function validateCakFileConflicts(cakOrder, collisionResult) {
  if (!collisionResult || !collisionResult.found || !collisionResult.report) {
    throw new Error('Cannot verify CAK file uniqueness. Run the CAK scan and resolve unreadable archives before saving the mod manifest.');
  }
  const enabled = new Set(cakOrder.map((name) => String(name).toLowerCase()));
  const unreadableEnabled = (collisionResult.errors || []).filter((entry) => enabled.has(String(entry.archive || '').toLowerCase()));
  if (unreadableEnabled.length) {
    throw new Error(`Manifest refused: an enabled CAK could not be scanned for file conflicts (${unreadableEnabled.map((entry) => entry.archive).join(', ')}). Repair or disable those CAKs, then retry.`);
  }
  assertNoUnresolvedEnabledCaks(cakOrder, collisionResult);
  const conflicts = (collisionResult.report.collisions || []).map((entry) => ({
    path: entry.virtualPath,
    providers: (entry.providers || []).map((provider) => provider.archive).filter((archive) => enabled.has(String(archive).toLowerCase()))
  })).filter((entry) => entry.providers.length > 1);
  if (conflicts.length) {
    const summary = conflicts.slice(0, 5).map((entry) => `${entry.path} (${entry.providers.join(', ')})`).join('; ');
    const more = conflicts.length > 5 ? `; and ${conflicts.length - 5} more` : '';
    throw new Error(`Manifest refused: ${conflicts.length} file(s) are supplied by more than one enabled CAK. Disable one provider for each: ${summary}${more}`);
  }
}

// Sidecar index for the loader: per-CAK resolved paths, written beside the game's manifest so the
// game's own file format is untouched. The loader refuses conflicts from this index at load time.
const MAX_INDEX_FILES = 400000;

// The manifest writer keeps the historical all-scanned-CAK index: the loader
// applies cakOrder filtering itself, and a disabled CAK must still appear so
// the file can be catalogued. Import runs use the deterministic builder instead.
function writeCakIndex(modsRoot, collisionResult, cakOrder = []) {
  const report = collisionResult && collisionResult.report;
  if (!report || !report.filesByArchive) return null;
  const enabled = new Set((Array.isArray(cakOrder) ? cakOrder : []).map((name) => String(name).toLowerCase()));
  const lines = ['# Aurora CAK file index v1', '# one "cak <name>" line, then one "file <virtual path>" line per file'];
  const caks = [];
  let total = 0;
  for (const [archive, files] of Object.entries(report.filesByArchive)) {
    if (!Array.isArray(files) || !files.length) continue;
    if (total + files.length > MAX_INDEX_FILES) return null;
    lines.push(`cak ${archive}`);
    for (const file of files) lines.push(`file ${String(file).replace(/[\r\n]/g, '')}`);
    caks.push({ cak: archive, enabled: enabled.has(String(archive).toLowerCase()), files: files.map(String) });
    total += files.length;
  }
  const indexTarget = path.join(modsRoot, 'aurora-cak-index.txt');
  const catalogTarget = path.join(modsRoot, 'aurora-mod-catalog.json');
  const indexBuffer = Buffer.from(`${lines.join('\n')}\n`, 'utf8');
  const catalogBuffer = Buffer.from(`${JSON.stringify({ version: 1, caks }, null, 2)}\n`, 'utf8');
  const suffix = `.${process.pid}.${Date.now()}.tmp`;
  const indexTemporary = indexTarget + suffix;
  const catalogTemporary = catalogTarget + suffix;
  try {
    fs.writeFileSync(indexTemporary, indexBuffer, { flag: 'wx' });
    fs.writeFileSync(catalogTemporary, catalogBuffer, { flag: 'wx' });
    fs.renameSync(indexTemporary, indexTarget);
    fs.renameSync(catalogTemporary, catalogTarget);
  } catch (error) {
    for (const temporary of [indexTemporary, catalogTemporary]) {
      try { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); } catch (_cleanup) { /* leave evidence */ }
    }
    throw error;
  }
  return {
    ok: true,
    file: indexTarget,
    caks: caks.length,
    files: total,
    catalog: catalogTarget,
    catalogFiles: caks.length,
    indexSha256: crypto.createHash('sha256').update(indexBuffer).digest('hex').toUpperCase(),
    catalogSha256: crypto.createHash('sha256').update(catalogBuffer).digest('hex').toUpperCase()
  };
}

function createModManifestManager({ installRegistry, journal, isGameRunning, scanCakCollisions, gameId = 'wwe2k26' }) {
  const displayName = gameProfile(gameId).displayName;
  function roots() {
    const install = installRegistry.getAll()[gameId]; if (!install) throw new Error(`Choose the ${displayName} folder first.`);
    return { game: install.root, mods: path.join(install.root, 'mods'), sound: path.join(install.root, 'sound'), manifest: path.join(install.root, 'mods', 'manifest.json'), importedManifest: path.join(install.root, 'mods', 'manifest.imported.json') };
  }
  function manifestCakOrderFromFile(file) {
    if (!fs.existsSync(file)) return [];
    try {
      const stat = fs.lstatSync(file); if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 64 * 1024) return [];
      const manifest = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      return manifest && manifest.version === 1 && Array.isArray(manifest.cakOrder) ? manifest.cakOrder.map(String) : [];
    } catch (caught) { return []; }
  }
  function uniqueNames(names) {
    const seen = new Set(); const out = [];
    for (const name of names) { const key = String(name).toLowerCase(); if (seen.has(key)) continue; seen.add(key); out.push(String(name)); }
    return out;
  }
  // The loader mounts the primary order, then imported entries that are not
  // already primary, under one 32-CAK cap. Every limit/conflict check here must
  // therefore use the union, not just the owner's primary list.
  function mountUnion(primaryOrder, value) {
    return uniqueNames([...(Array.isArray(primaryOrder) ? primaryOrder : []), ...manifestCakOrderFromFile(value.importedManifest)]);
  }
  function available() { const value = roots(); return { ...value, caks: regularFiles(value.mods, (name) => name.toLowerCase().endsWith('.cak')).slice(0, MAX_CAKS + 1), packages: regularFiles(value.sound, (name) => name.toLowerCase().startsWith('custom') && name.toLowerCase().endsWith('.pck')).slice(0, MAX_PACKAGES + 1) }; }
  function read() {
    const value = available(); let manifest = null; let error = '';
    if (fs.existsSync(value.manifest)) {
      try { const stat = fs.lstatSync(value.manifest); if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 64 * 1024) throw new Error('Manifest is linked, not regular, or too large.'); manifest = JSON.parse(fs.readFileSync(value.manifest, 'utf8')); }
      catch (caught) { error = caught.message; }
    }
    const cakOrder = manifest && manifest.version === 1 && Array.isArray(manifest.cakOrder) ? manifest.cakOrder : value.caks;
    const packageOrder = manifest && manifest.version === 1 && Array.isArray(manifest.packageOrder) ? manifest.packageOrder : value.packages;
    // The loader mounts primary + imported CAKs. The UI must report the same set
    // or an imported CAK looks disabled while it is still mounted.
    const importedOrder = manifestCakOrderFromFile(value.importedManifest);
    const mountedCakOrder = uniqueNames([...cakOrder, ...importedOrder]);
    return {
      present: fs.existsSync(value.manifest),
      valid: !error,
      error,
      mods: value.mods,
      manifest: value.manifest,
      importedManifest: value.importedManifest,
      sound: value.sound,
      caks: value.caks.map((name) => ({
        name,
        enabled: mountedCakOrder.some((item) => String(item).toLowerCase() === name.toLowerCase()),
        order: mountedCakOrder.findIndex((item) => String(item).toLowerCase() === name.toLowerCase()),
        primary: cakOrder.some((item) => String(item).toLowerCase() === name.toLowerCase()),
        imported: importedOrder.some((item) => String(item).toLowerCase() === name.toLowerCase())
      })),
      packages: value.packages.map((name) => ({ name, enabled: packageOrder.some((item) => String(item).toLowerCase() === name.toLowerCase()), order: packageOrder.findIndex((item) => String(item).toLowerCase() === name.toLowerCase()) }))
    };
  }
  function readImportedRaw(value) {
    if (!fs.existsSync(value.importedManifest)) return { version: 1, cakOrder: [], packageOrder: [], present: false };
    const stat = fs.lstatSync(value.importedManifest);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('The imported manifest is not a regular file.');
    let parsed;
    try { parsed = JSON.parse(fs.readFileSync(value.importedManifest, 'utf8').replace(/^\uFEFF/, '')); }
    catch (_error) { throw new Error('The imported manifest is not valid JSON; repair it deliberately before changing imported CAKs.'); }
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.cakOrder) || !Array.isArray(parsed.packageOrder)) {
      throw new Error('The imported manifest is not schema version 1; repair it deliberately before changing imported CAKs.');
    }
    return { version: 1, cakOrder: parsed.cakOrder.map(String), packageOrder: parsed.packageOrder.map(String), present: true };
  }

  function writeManifestAtomic(target, data, rollbackFolder, label) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    let backup = '';
    let previousSha256 = '';
    if (fs.existsSync(target)) {
      const stat = fs.lstatSync(target);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Existing ' + label + ' is not a regular file.');
      fs.mkdirSync(rollbackFolder, { recursive: true });
      backup = path.join(rollbackFolder, label);
      fs.copyFileSync(target, backup, fs.constants.COPYFILE_EXCL);
      previousSha256 = sha256(backup);
    }
    const temporary = target + `.aurora-${process.pid}-${Date.now()}.tmp`;
    const displaced = target + `.aurora-displaced-${process.pid}-${Date.now()}`;
    fs.writeFileSync(temporary, JSON.stringify(data, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
    let hadTarget = false;
    try {
      hadTarget = fs.existsSync(target);
      if (hadTarget) fs.renameSync(target, displaced);
      fs.renameSync(temporary, target);
    } catch (error) {
      try {
        if (!fs.existsSync(target) && hadTarget && fs.existsSync(displaced)) fs.renameSync(displaced, target);
        else if (backup && !fs.existsSync(target)) fs.copyFileSync(backup, target);
      } catch (_restoreError) { /* preserve the original failure */ }
      try { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); } catch (_cleanup) { /* leave evidence */ }
      throw error;
    }
    try { if (hadTarget && fs.existsSync(displaced)) fs.unlinkSync(displaced); } catch (_cleanup) { /* leave evidence */ }
    return { backup, previousSha256, installedSha256: sha256(target) };
  }

  function save(request) {
    if (isGameRunning()) throw new Error(`Close ${displayName} before changing the mod manifest.`);
    if (!request || Object.keys(request).some((key) => !['cakOrder', 'packageOrder', 'disableImported'].includes(key))) throw new Error('Manifest request shape is invalid.');
    if (request.disableImported !== undefined && !Array.isArray(request.disableImported)) throw new Error('disableImported must be an array of CAK names.');
    const value = available(); if (value.caks.length > MAX_CAKS || value.packages.length > MAX_PACKAGES) throw new Error('Available files exceed Secure DataCtrlLink manifest limits.');
    const data = { version: 1, cakOrder: validateOrder(request.cakOrder, value.caks, MAX_CAKS, 'CAK'), packageOrder: validateOrder(request.packageOrder, value.packages, MAX_PACKAGES, 'Package') };
    const imported = readImportedRaw(value);
    const disabled = new Set((request.disableImported || []).map((name) => String(name).toLowerCase()));
    const availableNames = new Set(value.caks.map((name) => name.toLowerCase()));
    for (const name of disabled) if (!availableNames.has(name)) throw new Error('disableImported contains a file that is not available: ' + name);
    const finalImportedOrder = imported.cakOrder.filter((name) => !disabled.has(String(name).toLowerCase()));
    const union = uniqueNames([...data.cakOrder, ...finalImportedOrder]);
    if (union.length > MAX_CAKS) {
      throw new Error(`Manifest refused: primary and imported lists would mount ${union.length} CAKs; the loader reads at most ${MAX_CAKS}. Remove or disable imported entries before saving.`);
    }
    if (typeof scanCakCollisions !== 'function') throw new Error('Shared SDB collision validation is not configured; refusing to save the mod manifest.');
    const collisionResult = scanCakCollisions({ includeImports: true });
    validateSharedSdbProviders(union, collisionResult);
    validateCakFileConflicts(union, collisionResult);
    fs.mkdirSync(value.mods, { recursive: true });
    const timestamp = new Date().toISOString(); const rollbackFolder = path.join(journal.rollbackRoot, timestamp.replace(/[:.]/g, '-'));
    const primaryWrite = writeManifestAtomic(value.manifest, data, rollbackFolder, 'manifest.json');
    let importedWrite = null;
    if (disabled.size && imported.present) {
      try {
        importedWrite = writeManifestAtomic(value.importedManifest, { version: 1, cakOrder: finalImportedOrder, packageOrder: imported.packageOrder }, rollbackFolder, 'manifest.imported.json');
      } catch (error) {
        if (primaryWrite.backup && fs.existsSync(primaryWrite.backup)) fs.copyFileSync(primaryWrite.backup, value.manifest);
        throw error;
      }
    }
    const installedSha256 = primaryWrite.installedSha256;
    const operation = journal.record({ operation: 'save-mod-manifest', timestamp, target: value.manifest, backup: primaryWrite.backup, previousSha256: primaryWrite.previousSha256, installedSha256, importedBackup: importedWrite ? importedWrite.backup : '', importedSha256: importedWrite ? importedWrite.installedSha256 : '', result: 'verified' });
    const cakIndex = writeCakIndex(value.mods, collisionResult, union);
    return { ok: true, operation, cakIndex, manifest: read(), importedDisabled: [...disabled] };
  }

  // Writes the loader's file index even when the user has not pressed Save. Setup is
  // now the loader install path, so it must leave the workspace mountable.
  function ensureIndex() {
    const value = roots();
    const scan = typeof scanCakCollisions === 'function' ? scanCakCollisions() : null;
    if (!scan || !scan.found || !scan.report) {
      return { ok: false, reason: 'The CAK scan did not run, so the loader index was not written.' };
    }
    const index = writeCakIndex(value.mods, scan, mountUnion(manifestCakOrderFromFile(value.manifest), value));
    return { ok: Boolean(index), index };
  }
  return { read, save, ensureIndex };
}
module.exports = { createModManifestManager, validateOrder, validateSharedSdbProviders, validateCakFileConflicts, writeCakIndex, MAX_CAKS, MAX_PACKAGES };
