'use strict';

// Stock-path guard for CAK imports (2026-12-04 system panel blocker).
//
// A CAK may only touch a stock game asset path when the user explicitly picks
// overwrite mode. The denominator is the bundled known-path catalog
// (app/data/cak-known-paths.json), the same source the CEK dictionary uses.
//
// Two deliberate exceptions:
//   * The additive converter must provide the shared table/SDB paths it merges.
//     Those paths are allow-listed here only when the import mode is additive.
//   * A missing or empty catalog fails closed: the caller is told the guard is
//     unavailable and must not treat the import as safe.

const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_CATALOG = path.join(__dirname, '..', '..', 'app', 'data', 'cak-known-paths.json');

// Shared data that the reviewed additive converter intentionally merges into a
// new CAK. These are never treated as stock-asset overwrites on the additive
// path; overwrite mode may still replace them after explicit consent.
const SHARED_ADDITIVE_PATHS = Object.freeze([
  'sdb/eng.sdb',
  'entrances/entrancelistdata.jsfb',
  'cutscene/csadatabase.jsfb',
  'cutscene/cdefdatabase.jsfb',
  'cutscene/cutscenenoregistry.jsfb',
  '_textures.tdb'
]);

function normalizeVirtualPath(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .replace(/^\/+/, '')
    .toLowerCase();
}

function valuesFromCatalog(catalog) {
  if (Array.isArray(catalog)) return catalog.map((entry) => String(entry));
  if (catalog && typeof catalog === 'object') return Object.values(catalog).map((entry) => String(entry));
  return [];
}

function loadKnownPaths(catalogPath = DEFAULT_CATALOG) {
  const file = path.resolve(catalogPath);
  if (!fs.existsSync(file)) throw new Error('The stock-path catalog is missing: ' + file);
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  const values = valuesFromCatalog(parsed).map(normalizeVirtualPath).filter(Boolean);
  if (!values.length) throw new Error('The stock-path catalog is empty: ' + file);
  return new Set(values);
}

function isSharedAdditivePath(virtualPath) {
  return SHARED_ADDITIVE_PATHS.includes(normalizeVirtualPath(virtualPath));
}

function findStockPathHits(entryNames, stockPaths, options = {}) {
  if (!stockPaths || typeof stockPaths.has !== 'function') throw new Error('The stock-path guard has no catalog.');
  const allowSharedAdditive = options.allowSharedAdditive !== false;
  const hits = [];
  const seen = new Set();
  for (const raw of Array.isArray(entryNames) ? entryNames : []) {
    const virtualPath = String(raw || '').replace(/\\/g, '/');
    const key = normalizeVirtualPath(virtualPath);
    if (!key || seen.has(key)) continue;
    if (allowSharedAdditive && isSharedAdditivePath(key)) continue;
    if (!stockPaths.has(key)) continue;
    seen.add(key);
    hits.push(virtualPath);
  }
  return hits.sort((left, right) => left.toLowerCase().localeCompare(right.toLowerCase()));
}

function createStockPathGuard(options = {}) {
  let cache = null;
  let loadedFrom = '';

  function stockPaths() {
    if (cache) return cache;
    if (Array.isArray(options.stockPaths)) {
      cache = new Set(options.stockPaths.map(normalizeVirtualPath).filter(Boolean));
      loadedFrom = 'options';
    } else if (typeof options.getStockPaths === 'function') {
      cache = new Set(valuesFromCatalog(options.getStockPaths()).map(normalizeVirtualPath).filter(Boolean));
      loadedFrom = 'callback';
    } else {
      cache = loadKnownPaths(options.catalogPath || DEFAULT_CATALOG);
      loadedFrom = options.catalogPath || DEFAULT_CATALOG;
    }
    if (!cache.size) throw new Error('The stock-path guard catalog is empty; refusing to treat an import as safe.');
    return cache;
  }

  function check(entryNames, checkOptions = {}) {
    return findStockPathHits(entryNames, stockPaths(), checkOptions);
  }

  return {
    check,
    stockPaths,
    sharedAdditivePaths: SHARED_ADDITIVE_PATHS,
    source: () => loadedFrom,
    catalogPath: options.catalogPath || DEFAULT_CATALOG
  };
}

module.exports = {
  DEFAULT_CATALOG,
  SHARED_ADDITIVE_PATHS,
  normalizeVirtualPath,
  loadKnownPaths,
  isSharedAdditivePath,
  findStockPathHits,
  createStockPathGuard
};
