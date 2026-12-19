const fs = require('fs');
const path = require('path');
const { deriveArchiveKeyV99 } = require('../cak-v99-key');
const { gameProfile } = require('./game-profiles');

const MAX_ARCHIVES = 32;
const MAX_FILES = 250000;
const MAX_COLLISIONS = 2000;
const MAX_FILES_PER_ARCHIVE = 200000;
const HIDE_TABLE = 'hide/hidectrldata.hidelink.jsfb';

function lexicalCompare(left, right) { return left < right ? -1 : (left > right ? 1 : 0); }

function buildCollisionReport(sessions) {
  const ordered = [...sessions].sort((a, b) => lexicalCompare(a.archiveName, b.archiveName));
  const archiveSources = {};
  const resolvedProviders = new Map();
  const hashProviders = new Map();
  const unresolvedByArchive = {};
  let totalFiles = 0; let resolvedFiles = 0; let unresolvedFiles = 0;
  ordered.forEach((session) => {
    if (session.source) archiveSources[session.archiveName] = session.source;
  });
  ordered.forEach((session, index) => {
    const seenResolved = new Set(); const seenHashes = new Set();
    for (const file of session.files || []) {
      totalFiles += 1;
      if (totalFiles > MAX_FILES) throw new Error('Collision scan exceeded the 250,000-file safety limit.');
      const provider = { archive: session.archiveName, priority: index + 1, hash: String(file.hash || '') };
      if (file.nameResolved && file.name) {
        const virtualPath = String(file.name).replace(/\\/g, '/');
        const key = virtualPath.toLowerCase();
        if (!seenResolved.has(key)) { if (!resolvedProviders.has(key)) resolvedProviders.set(key, { virtualPath, providers: [] }); resolvedProviders.get(key).providers.push(provider); seenResolved.add(key); }
        resolvedFiles += 1;
      } else {
        const hash = String(file.hash || '');
        if (hash && !seenHashes.has(hash)) { if (!hashProviders.has(hash)) hashProviders.set(hash, []); hashProviders.get(hash).push(provider); seenHashes.add(hash); }
        unresolvedFiles += 1;
        const archiveKey = session.archiveName;
        unresolvedByArchive[archiveKey] = (unresolvedByArchive[archiveKey] || 0) + 1;
      }
    }
  });
  const allCollisions = [...resolvedProviders.values()].filter((entry) => entry.providers.length > 1)
    .sort((a, b) => lexicalCompare(a.virtualPath.toLowerCase(), b.virtualPath.toLowerCase()));
  // Per-archive resolved paths, so the manifest writer can hand the loader a file index it can
  // check at load time without re-parsing every CAK.
  const filesByArchive = {};
  for (const session of ordered) {
    const seen = new Set();
    const paths = [];
    for (const file of session.files || []) {
      if (!file.nameResolved || !file.name) continue;
      const virtualPath = String(file.name).replace(/\\/g, '/');
      const key = virtualPath.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      paths.push(virtualPath);
    }
    filesByArchive[session.archiveName] = paths.slice(0, MAX_FILES_PER_ARCHIVE);
  }
  const sdbCollisions = allCollisions.filter((entry) => /^sdb\/.+\.sdb$/i.test(entry.virtualPath));
  // _textures.tdb is bake metadata that every Aurora CAK carries; the game uses one
  // table and the bake order decides it. Treating it as a content conflict made a
  // normal multi-CAK manifest impossible to save. It stays a warning.
  const contentCollisions = allCollisions
    .filter((entry) => entry.virtualPath.toLowerCase() !== '_textures.tdb');
  const collisions = contentCollisions
    .slice(0, MAX_COLLISIONS)
    .map((entry) => ({
    virtualPath: entry.virtualPath,
    providers: entry.providers,
    expectedWinner: entry.providers[entry.providers.length - 1].archive,
    winnerConfidence: 'Inference — confirm the visible result in-game.'
  }));
  const unresolvedHashCollisions = [...hashProviders.entries()].filter(([, providers]) => providers.length > 1).length;
  const textureCollision = allCollisions.find((entry) => entry.virtualPath.toLowerCase() === '_textures.tdb');
  const filenameKeyWarnings = ordered.filter((session) => Number.isInteger(session.key) && deriveArchiveKeyV99(session.archiveName) !== (session.key >>> 0)).map((session) => `${session.archiveName}: the catalog key does not match the current filename. The CAK may have been renamed after it was built.`);
  const hideProviders = ordered.filter((session) => (session.files || []).some((file) => file.nameResolved && String(file.name || '').replace(/\\/g, '/').toLowerCase() === HIDE_TABLE)).map((session) => session.archiveName);
  const musicProviders = ordered.filter((session) => (session.files || []).some((file) => {
    if (!file.nameResolved || !file.name) return false;
    const key = String(file.name).replace(/\\/g, '/').toLowerCase();
    return key === 'audio/musiclist.jsfb' || key === 'audio/ringannouncer.jsfb';
  })).map((session) => session.archiveName);
  const warnings = [...filenameKeyWarnings];
  if (hideProviders.length > 1) warnings.push(`${hideProviders.length} enabled CAKs provide Hide/HideCtrlData.hidelink.jsfb. Only one Hide record can be captured at load time; an import must ask which provider stays enabled.`);
  if (textureCollision) warnings.push(`_textures.tdb is supplied by ${textureCollision.providers.length} archives. The inferred last provider may hide texture metadata from earlier mods; this is not proof that their texture entries are safely merged.`);
  if (sdbCollisions.length) warnings.push(`${sdbCollisions.length} SDB path(s) are supplied by multiple CAKs. Aurora will refuse to save a manifest that enables more than one provider for any shared SDB path.`);
  return {
    status: 'Experimental',
    orderRule: 'Observed Secure DataCtrlLink v1.0.0 behavior: case-sensitive alphabetical archive path sort. Later mount calls are shown last.',
    winnerRule: 'Inferred only: the last mounted provider is expected to win. The game mount routine’s conflict behavior is not yet proven.',
    archives: ordered.map((session, index) => ({ archive: session.archiveName, priority: index + 1, fileCount: (session.files || []).length, resolvedPaths: (session.files || []).filter((file) => file.nameResolved).length, filenameKey: Number.isInteger(session.key) ? (deriveArchiveKeyV99(session.archiveName) === (session.key >>> 0) ? 'Matches current filename' : 'Mismatch — possible rename') : 'Not checked' })),
    totals: { archives: ordered.length, files: totalFiles, resolvedFiles, unresolvedFiles, exactCollisions: allCollisions.length, sdbCollisions: sdbCollisions.length, unresolvedHashCollisions, collisionsReturned: collisions.length, collisionLimitReached: contentCollisions.length > MAX_COLLISIONS },
    collisions,
    sdbCollisions,
    unresolvedByArchive,
    filesByArchive,
    archiveSources,
    hideProviders,
    musicProviders,
    warnings
  };
}

function listArchives(root) {
  return fs.readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.isSymbolicLink() && entry.name.toLowerCase().endsWith('.cak'))
    .map((entry) => ({ name: entry.name, filePath: path.join(root, entry.name) }))
    .sort((a, b) => lexicalCompare(a.name, b.name));
}

function createCakCollisionService({ installRegistry, openArchive, readDictionary, gameId = 'wwe2k26' }) {
  const displayName = gameProfile(gameId).displayName;
  function scan(options = {}) {
    const install = installRegistry.getAll()[gameId];
    if (!install) return { found: false, reason: `Choose the ${displayName} folder first.` };
    const modsRoot = path.join(install.root, 'mods');
    if (!fs.existsSync(modsRoot)) return { found: false, reason: 'The configured game has no mods folder.' };
    const rootStat = fs.lstatSync(modsRoot);
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error('The mods folder must be a regular local directory.');
    const includeImports = options && options.includeImports === true;
    const importsRoot = path.join(install.root, 'imports');
    const archives = listArchives(modsRoot).map((archive) => ({ ...archive, source: 'mods' }));
    const duplicateArchives = [];
    if (includeImports && fs.existsSync(importsRoot)) {
      const importsStat = fs.lstatSync(importsRoot);
      if (!importsStat.isDirectory() || importsStat.isSymbolicLink()) throw new Error('The imports folder must be a regular local directory.');
      const seen = new Map(archives.map((archive) => [archive.name.toLowerCase(), archive]));
      for (const archive of listArchives(importsRoot)) {
        const key = archive.name.toLowerCase();
        if (seen.has(key)) {
          duplicateArchives.push({ name: archive.name, keptFrom: seen.get(key).source, ignoredFrom: 'imports' });
          continue;
        }
        const withSource = { ...archive, source: 'imports' };
        seen.set(key, withSource);
        archives.push(withSource);
      }
    }
    const maxArchives = Number(options && options.maxArchives) > 0
      ? Number(options.maxArchives)
      : (includeImports ? MAX_ARCHIVES * 2 : MAX_ARCHIVES);
    if (archives.length > maxArchives) throw new Error('Collision scan blocked: the mods folder exceeds the ' + maxArchives + '-archive loader limit.');
    if (!archives.length) return { found: true, report: buildCollisionReport([]), errors: [], duplicateArchives };
    const dictionary = readDictionary(); const sessions = []; const errors = [];
    for (const archive of archives) {
      try {
        const stat = fs.lstatSync(archive.filePath);
        if (!stat.isFile() || stat.isSymbolicLink()) { errors.push({ archive: archive.name, error: 'Skipped because it is not a regular direct-child file.' }); continue; }
        const session = openArchive(archive.filePath, dictionary);
        sessions.push({ ...session, archiveName: session.archiveName || archive.name, source: archive.source });
      } catch (error) { errors.push({ archive: archive.name, error: String(error.message || error).slice(0, 500) }); }
    }
    return { found: true, report: buildCollisionReport(sessions), errors, duplicateArchives };
  }
  return { scan };
}

module.exports = { createCakCollisionService, buildCollisionReport, lexicalCompare, MAX_ARCHIVES, MAX_FILES, MAX_COLLISIONS, listArchives };
