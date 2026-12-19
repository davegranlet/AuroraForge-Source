'use strict';

// Verified adoption of a legacy shared-data CAK.
//
// Older additive builds (for example AJ_Lee_2K15_14006.cak) embedded
// Sdb/ENG.sdb and the four shared tables. This module:
//   1. finds an enabled legacy provider,
//   2. extracts its SDB and tables,
//   3. merges every legacy SDB record and adopts the four legacy tables into
//      the accumulated provider,
//   4. rebakes the legacy CAK without the shared paths, keeping its assembly and
//      animation payload,
//   5. lets the caller replace the legacy CAK atomically after the verified
//      gate backup.
//
// It never deletes a legacy CAK and never drops an AF- name.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SHARED_TABLE_PATHS = Object.freeze([
  'entrances/entrancelistdata.jsfb',
  'cutscene/csadatabase.jsfb',
  'cutscene/cdefdatabase.jsfb',
  'cutscene/cutscenenoregistry.jsfb'
]);
const SHARED_PATHS = new Set(['sdb/eng.sdb', ...SHARED_TABLE_PATHS]);

function normalize(value) {
  return String(value || '').replace(/\\/g, '/').toLowerCase();
}

function oneLine(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim();
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function safeName(value) {
  return String(value || '').replace(/[^A-Za-z0-9._-]+/g, '_');
}

function createLegacyProviderMigration(options = {}) {
  const openArchive = options.openArchive;
  const buildCak = options.buildCak;
  const getOodlePath = typeof options.getOodlePath === 'function' ? options.getOodlePath : () => options.oodlePath || '';
  const getHelperPath = typeof options.getHelperPath === 'function' ? options.getHelperPath : () => options.helperPath || '';
  const extractor = options.extractor || null;
  const log = typeof options.log === 'function' ? options.log : () => {};

  function findLegacyProviders(request = {}) {
    const modsRoot = String(request.modsRoot || '');
    const enabledOrder = Array.isArray(request.enabledOrder) ? request.enabledOrder : [];
    if (!modsRoot || !fs.existsSync(modsRoot) || typeof openArchive !== 'function') return [];
    const root = path.resolve(modsRoot);
    const found = [];
    for (const name of enabledOrder) {
      if (String(name).toLowerCase() === 'aurora_shared_data.cak') continue;
      // Only a direct child is a mount candidate. A linked/path-traversing
      // name must fail closed rather than be skipped as "not present".
      const file = path.resolve(root, String(name));
      if (path.dirname(file) !== root) {
        throw new Error('Legacy-provider scan refused: "' + name + '" is not a direct mods-folder CAK name.');
      }
      if (!fs.existsSync(file)) continue;
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink()) {
        throw new Error('Legacy-provider scan refused: enabled CAK "' + name + '" is not a regular file.');
      }
      let session;
      try {
        session = openArchive(file, {});
      } catch (error) {
        // A CAK that cannot be read cannot prove it does not embed Sdb/ENG.sdb.
        // The old finder skipped it, which let a second provider be baked next
        // to an enabled legacy provider.
        throw new Error('Legacy-provider scan refused: enabled CAK "' + name + '" could not be read (' + oneLine(error && error.message) + '). Repair or disable it before importing.');
      }
      const files = Array.isArray(session.files) ? session.files : [];
      const unresolved = files.filter((entry) => entry && entry.nameResolved === false);
      if (unresolved.length) {
        throw new Error('Legacy-provider scan refused: enabled CAK "' + name + '" contains ' + unresolved.length + ' unresolved file name(s), so it cannot be proven not to embed a shared SDB/table provider. Repair the CAK name catalog or disable it before importing.');
      }
      const sharedPaths = files
        .map((entry) => String(entry.name || '').replace(/\\/g, '/'))
        .filter((entryName) => SHARED_PATHS.has(normalize(entryName)));
      if (!sharedPaths.length) continue;
      found.push({
        name,
        path: file,
        originalSha256: sha256File(file),
        sharedPaths,
        hasSdb: sharedPaths.some((entryName) => normalize(entryName) === 'sdb/eng.sdb'),
        hasTables: sharedPaths.some((entryName) => SHARED_TABLE_PATHS.includes(normalize(entryName)))
      });
    }
    return found;
  }

  function copyTreeFiltered(sourceRoot, targetRoot, excluded, relativeRoot = sourceRoot) {
    fs.mkdirSync(targetRoot, { recursive: true });
    for (const entry of fs.readdirSync(sourceRoot, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(sourceRoot, entry.name);
      const relative = path.relative(relativeRoot, full).replace(/\\/g, '/');
      if (excluded.has(normalize(relative))) continue;
      const target = path.join(targetRoot, entry.name);
      if (entry.isDirectory()) copyTreeFiltered(full, target, excluded, relativeRoot);
      else if (entry.isFile()) fs.copyFileSync(full, target);
    }
  }

  function adoptMountedProvider(request = {}) {
    if (!extractor) throw new Error('Mounted-provider adoption needs an entry extractor.');
    const archivePath = String(request.archivePath || '');
    const provider = request.provider;
    const workRoot = path.resolve(String(request.workRoot || ''));
    if (!archivePath || !fs.existsSync(archivePath)) throw new Error('The mounted shared-data provider CAK is missing.');
    if (!provider || typeof provider.adopt !== 'function') throw new Error('The shared-data provider is not configured.');
    if (!provider.isEmpty()) return null;
    if (!workRoot) throw new Error('A work root is required for mounted-provider adoption.');
    const extracted = path.join(workRoot, 'mounted-provider-extract');
    if (fs.existsSync(extracted)) fs.rmSync(extracted, { recursive: true, force: true });
    extractor.extract(archivePath, [
      'Sdb/ENG.sdb',
      'Entrances/EntranceListData.jsfb',
      'Cutscene/CsaDatabase.jsfb',
      'Cutscene/CdefDatabase.jsfb',
      'Cutscene/CutsceneNoRegistry.jsfb'
    ], extracted);
    const sdbPath = path.join(extracted, 'Sdb', 'ENG.sdb');
    provider.adopt({
      sdbPath,
      tables: {
        entranceListData: path.join(extracted, 'Entrances', 'EntranceListData.jsfb'),
        csaDatabase: path.join(extracted, 'Cutscene', 'CsaDatabase.jsfb'),
        cdefDatabase: path.join(extracted, 'Cutscene', 'CdefDatabase.jsfb'),
        cutsceneNoRegistry: path.join(extracted, 'Cutscene', 'CutsceneNoRegistry.jsfb')
      }
    });
    log('legacy-provider: seeded fresh appdata from mounted provider ' + path.basename(archivePath));
    return { adopted: true, archivePath, sdbPath, records: provider.state().records };
  }

  function adopt(request = {}) {
    if (!openArchive || typeof buildCak !== 'function') throw new Error('Legacy migration needs the CAK reader and builder.');
    if (!extractor) throw new Error('Legacy migration needs an entry extractor.');
    const providers = Array.isArray(request.providers) ? request.providers : [];
    if (!providers.length) return null;
    if (providers.length > 1) {
      throw new Error('More than one legacy shared-data provider is enabled (' + providers.map((row) => row.name).join(', ') + '). Run the explicit migration one CAK at a time.');
    }
    const legacy = providers[0];
    const provider = request.provider;
    if (!provider || typeof provider.adopt !== 'function') throw new Error('The shared-data provider is not configured.');
    if (!provider.isEmpty()) throw new Error('The shared-data provider already has state; explicit legacy migration must run before the first new provider import.');
    const workRoot = path.resolve(String(request.workRoot || ''));
    if (!workRoot) throw new Error('A work root is required for legacy migration.');
    const token = safeName(path.basename(legacy.name, '.cak'));
    const extracted = path.join(workRoot, 'legacy-extract', token);
    const entries = extractor.extractAll(legacy.path, extracted);
    const sdbPath = path.join(extracted, 'Sdb', 'ENG.sdb');
    if (!fs.existsSync(sdbPath)) throw new Error('The legacy CAK did not extract its Sdb/ENG.sdb.');
    const tablePaths = {};
    const tableRelative = {
      entranceListData: 'Entrances/EntranceListData.jsfb',
      csaDatabase: 'Cutscene/CsaDatabase.jsfb',
      cdefDatabase: 'Cutscene/CdefDatabase.jsfb',
      cutsceneNoRegistry: 'Cutscene/CutsceneNoRegistry.jsfb'
    };
    for (const [key, relative] of Object.entries(tableRelative)) {
      const file = path.join(extracted, ...relative.split('/'));
      if (!fs.existsSync(file)) throw new Error('The legacy CAK did not extract ' + relative);
      tablePaths[key] = file;
    }
    provider.adopt({ sdbPath, tables: tablePaths });

    const cleanRoot = path.join(workRoot, 'legacy-clean', token);
    if (fs.existsSync(cleanRoot)) fs.rmSync(cleanRoot, { recursive: true, force: true });
    copyTreeFiltered(extracted, cleanRoot, SHARED_PATHS);
    const cleanedPath = path.join(workRoot, 'legacy-rebaked', legacy.name);
    fs.mkdirSync(path.dirname(cleanedPath), { recursive: true });
    if (fs.existsSync(cleanedPath)) fs.unlinkSync(cleanedPath);
    buildCak(cleanRoot, cleanedPath, {
      allowSharedSdb: false,
      oodlePath: String(getOodlePath() || ''),
      helperPath: String(getHelperPath() || '')
    });
    const cleanedSession = openArchive(cleanedPath, {});
    const cleanedNames = (cleanedSession.files || []).map((entry) => String(entry.name || '').replace(/\\/g, '/'));
    const leftover = cleanedNames.filter((entryName) => SHARED_PATHS.has(normalize(entryName)));
    if (leftover.length) throw new Error('The rebaked legacy CAK still contains shared paths: ' + leftover.join(', '));
    const originalNonShared = (openArchive(legacy.path, {}).files || [])
      .map((entry) => String(entry.name || '').replace(/\\/g, '/'))
      .filter((entryName) => !SHARED_PATHS.has(normalize(entryName)));
    for (const wanted of originalNonShared) {
      if (!cleanedNames.some((entryName) => normalize(entryName) === normalize(wanted))) {
        throw new Error('The rebaked legacy CAK lost a non-shared payload entry: ' + wanted);
      }
    }
    log('legacy-provider: adopted ' + legacy.name + ' (' + entries.length + ' extracted, ' + cleanedNames.length + ' kept)');
    return {
      name: legacy.name,
      originalPath: legacy.path,
      originalSha256: legacy.originalSha256,
      cleanedPath,
      cleanedSha256: sha256File(cleanedPath),
      entriesBefore: entries.length,
      entriesAfter: cleanedNames.length,
      sharedPathsRemoved: legacy.sharedPaths,
      sdbPath,
      tables: tablePaths
    };
  }

  return { findLegacyProviders, adoptMountedProvider, adopt, SHARED_PATHS };
}

module.exports = { createLegacyProviderMigration, SHARED_PATHS, SHARED_TABLE_PATHS };
