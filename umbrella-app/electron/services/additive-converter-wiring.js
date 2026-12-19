'use strict';

// Production wiring for the additive entrance converter.
//
// Split out of electron/main.js so a headless service test can build the exact
// same converter (stock tables, current/user SDB, stock assemblies, catalog) and
// prove the Bake & import path without importing Electron.

const fs = require('node:fs');
const path = require('node:path');
const { createAdditiveEntranceConverter } = require('./additive-entrance-converter');

function isRegularFile(file) {
  try { const stat = fs.lstatSync(file); return stat.isFile() && !stat.isSymbolicLink(); }
  catch (_error) { return false; }
}

function firstExisting(candidates) {
  return candidates.find((candidate) => candidate && isRegularFile(candidate)) || '';
}

function createProductionAdditiveConverter(options = {}) {
  const appRoot = path.resolve(String(options.appRoot || path.join(__dirname, '..', '..', 'app')));
  const skeleton = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe');
  if (!String(options.workRoot || '').trim()) throw new Error('The additive work folder is required.');
  const workRoot = path.resolve(String(options.workRoot));
  const stockAssets = options.stockAssets || null;
  // With a stock provider configured, the current stock files are the only
  // allowed base. The stale skeleton is not a production fallback. Without a
  // stock provider we still refuse to seed from the stale skeleton: fresh
  // providers must preserve every current stock registry row, so the caller
  // must supply current stock tables/SDB or fail closed.
  const userSdb = firstExisting([
    options.userSdb,
    options.gameRoot ? path.join(options.gameRoot, 'Sdb', 'ENG.sdb') : '',
    stockAssets && typeof stockAssets.engSdb === 'function' ? safeCall(() => stockAssets.engSdb()) : ''
  ]);
  const stockTable = (key, fallback) => {
    if (stockAssets && typeof stockAssets.table === 'function') return safeCall(() => stockAssets.table(key)) || '';
    // No skeleton fallback (B2): seeding stale skeleton tables drops stock
    // registry rows. Only an explicitly supplied current table path is honored.
    return '';
  };
  const assembliesDir = options.assembliesDir ? path.resolve(String(options.assembliesDir)) : '';
  const assemblyFor = typeof options.assemblyFor === 'function'
    ? options.assemblyFor
    : stockAssets && typeof stockAssets.assemblyPath === 'function'
      // Cheap existence lookup only. isIdFree() probes many candidate ids; an
      // extraction attempt there would open bakedfile01 thousands of times.
      ? (id) => stockAssets.assemblyPath(id)
      : assembliesDir
        ? (id) => path.join(assembliesDir, String(id) + '.jsfb')
        : null;
  const catalogPath = firstExisting([
    options.catalogPath,
    path.join(appRoot, 'data', 'cak-known-paths.json')
  ]);
  const converter = createAdditiveEntranceConverter({
    stock: {
      entranceListData: stockTable('entranceListData', 'Entrances/EntranceListData.jsfb'),
      csaDatabase: stockTable('csaDatabase', 'Cutscene/CsaDatabase.jsfb'),
      cdefDatabase: stockTable('cdefDatabase', 'Cutscene/CdefDatabase.jsfb'),
      cutsceneNoRegistry: stockTable('cutsceneNoRegistry', 'Cutscene/CutsceneNoRegistry.jsfb'),
      characterMapping: firstExisting([path.join(skeleton, 'Characters', 'CharacterMapping.jsfb')]),
      sdb: userSdb,
      assembliesDir,
      assemblies: options.assemblies || {}
    },
    userSdb,
    workRoot,
    texturesTdb: options.texturesTdb,
    gameRoot: options.gameRoot,
    oodlePath: options.oodlePath,
    helperPath: options.helperPath,
    catalogPath,
    assemblyFor,
    reservedIds: options.reservedIds,
    idRegistry: options.idRegistry || null,
    includeSharedSdb: options.includeSharedSdb !== false,
    includeSharedTables: options.includeSharedTables !== false,
    sharedTablesDir: options.sharedTablesDir || '',
    resolveStockTable: options.resolveStockTable,
    conflictingSdbProviders: options.conflictingSdbProviders,
    log: typeof options.log === 'function' ? options.log : () => {}
  });
  converter.__wiring = {
    userSdb,
    assembliesDir: assembliesDir || null,
    assemblyFor: Boolean(assemblyFor),
    catalogPath,
    workRoot,
    idRegistry: Boolean(options.idRegistry),
    includeSharedSdb: options.includeSharedSdb !== false
  };
  return converter;
}

function safeCall(fn) {
  try { return fn(); } catch (_error) { return ''; }
}

module.exports = { createProductionAdditiveConverter };
