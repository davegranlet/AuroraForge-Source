'use strict';

// Read-only stock asset provider for the additive converter.
//
// The live game stores the stock entrance tables in bakedfile01.cak and the
// current Sdb/ENG.sdb container in bakedfile03.cak. This service copies the
// exact stock entry out through AuroraCakHelper into the app's own cache. It
// never writes to the game folder, the save, mods, the manifest, the index or
// the catalog. The cache is a plain file store under appData.
//
// Cache freshness is part of the contract: the cache directory is keyed by the
// game root AND the size/mtime of both baked archives. A game patch that
// replaces either file therefore selects a fresh cache instead of serving a
// pre-patch SDB or table as the import base.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { decodeContainer } = require('../../app/tools/entry-studio/tools/sdb-container-2k26');

const TABLE_ARCHIVE = 'bakedfile01.cak';
const SDB_ARCHIVE = 'bakedfile03.cak';
const TABLE_FILES = Object.freeze({
  entranceListData: 'Entrances/EntranceListData.jsfb',
  csaDatabase: 'Cutscene/CsaDatabase.jsfb',
  cdefDatabase: 'Cutscene/CdefDatabase.jsfb',
  cutsceneNoRegistry: 'Cutscene/CutsceneNoRegistry.jsfb'
});

function oneLine(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim();
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function sha256Text(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function isRegularFile(file) {
  try { const stat = fs.lstatSync(file); return stat.isFile() && !stat.isSymbolicLink(); }
  catch (_error) { return false; }
}

function createStockAssetService(options = {}) {
  const getGameRoot = typeof options.getGameRoot === 'function' ? options.getGameRoot : () => '';
  const getCacheRoot = typeof options.getCacheRoot === 'function' ? options.getCacheRoot : () => path.join(os.tmpdir(), 'auroraforge-stock-cache');
  const getHelperPath = typeof options.getHelperPath === 'function' ? options.getHelperPath : () => '';
  const getOodlePath = typeof options.getOodlePath === 'function' ? options.getOodlePath : () => '';
  const openArchive = options.openArchive;
  const spawn = typeof options.spawnSync === 'function' ? options.spawnSync : spawnSync;
  const log = typeof options.log === 'function' ? options.log : () => {};
  const cache = options.cache && typeof options.cache === 'object' ? options.cache : {};
  let keyCache = null;

  function gameRoot() {
    const value = String(getGameRoot() || '').trim();
    return value && fs.existsSync(value) && fs.statSync(value).isDirectory() ? path.resolve(value) : '';
  }

  function archiveSignature(root) {
    const signature = {};
    for (const name of [TABLE_ARCHIVE, SDB_ARCHIVE]) {
      const file = path.join(root, name);
      try {
        const stat = fs.lstatSync(file);
        signature[name] = stat.isFile() && !stat.isSymbolicLink()
          ? { bytes: stat.size, mtimeMs: Math.trunc(stat.mtimeMs) }
          : { bytes: -1, mtimeMs: -1 };
      } catch (_error) {
        signature[name] = { bytes: -1, mtimeMs: -1 };
      }
    }
    return signature;
  }

  function signature() {
    const root = gameRoot();
    return { gameRoot: root, archives: root ? archiveSignature(root) : {} };
  }

  // The cache key must change when a game patch replaces bakedfile01/03. The
  // root hash alone (the old contract) kept serving a pre-patch SDB forever.
  function gameKey() {
    const root = gameRoot();
    const scoped = JSON.stringify(signature());
    if (keyCache && keyCache.scoped === scoped) return keyCache.key;
    const key = sha256Text(scoped).slice(0, 20);
    keyCache = { scoped, key };
    return key;
  }

  function cacheRoot() {
    const root = path.join(path.resolve(String(getCacheRoot() || '')), gameKey());
    fs.mkdirSync(root, { recursive: true });
    const metaFile = path.join(root, 'cache-signature.json');
    const expected = JSON.stringify({ schema: 'auroraforge/stock-cache/v2', ...signature() }, null, 2) + '\n';
    if (!fs.existsSync(metaFile) || fs.readFileSync(metaFile, 'utf8') !== expected) {
      fs.writeFileSync(metaFile + '.tmp', expected, 'utf8');
      fs.renameSync(metaFile + '.tmp', metaFile);
    }
    return root;
  }

  function remember(key, value) {
    const scoped = gameKey() + ':' + key;
    if (!cache[scoped]) cache[scoped] = value;
    return cache[scoped];
  }

  function findInGame(relative, extraRoots = []) {
    const roots = [gameRoot(), ...extraRoots].filter(Boolean);
    for (const root of roots) {
      const candidate = path.join(root, ...relative.split('/'));
      if (isRegularFile(candidate)) return candidate;
    }
    return '';
  }

  function cached(relative) {
    const candidate = path.join(cacheRoot(), ...relative.split('/'));
    return isRegularFile(candidate) ? candidate : '';
  }

  function extractEntry(archiveName, relativePath, outputRoot) {
    if (!openArchive) throw new Error('The CAK reader is not configured for stock extraction.');
    const root = gameRoot();
    if (!root) throw new Error('Choose the WWE 2K26 game folder first.');
    const archivePath = path.join(root, archiveName);
    if (!isRegularFile(archivePath)) throw new Error('The stock archive is missing: ' + archivePath);
    const helper = String(getHelperPath() || '').trim();
    if (!helper || !isRegularFile(helper)) throw new Error('AuroraCakHelper.exe is not available; the stock asset cannot be read.');
    const oodle = String(getOodlePath() || '').trim();
    if (!oodle || !isRegularFile(oodle)) throw new Error('oo2core_9_win64.dll is not available; the stock asset cannot be read.');
    const session = openArchive(archivePath, {});
    const wanted = String(relativePath).replace(/\\/g, '/').toLowerCase();
    const entry = (session.files || []).find((file) => String(file.name || '').replace(/\\/g, '/').toLowerCase() === wanted);
    if (!entry) throw new Error('The stock entry was not found in ' + path.basename(archivePath) + ': ' + relativePath);
    const requestDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-stock-extract-'));
    const output = path.join(outputRoot, ...String(relativePath).split('/'));
    fs.mkdirSync(path.dirname(output), { recursive: true });
    const requestPath = path.join(requestDir, 'request.json');
    try {
      fs.writeFileSync(requestPath, JSON.stringify({
        archivePath,
        oodlePath: oodle,
        outputRoot,
        archiveKey: session.key,
        overwrite: false,
        entries: [{
          id: entry.id,
          offset: Number(entry.offset),
          storedSize: entry.storedSize,
          expandedSize: entry.expandedSize,
          compressed: Boolean(entry.compressed),
          protected: Boolean(entry.protected),
          relativePath: String(relativePath).replace(/\\/g, '/'),
          chunks: entry.chunks
        }]
      }, null, 2) + '\n', 'utf8');
      const run = spawn(helper, [requestPath], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
      if (run.error || run.status !== 0) {
        throw new Error('AuroraCakHelper could not extract ' + relativePath + ': ' + oneLine(run.stderr || run.stdout || (run.error && run.error.message)));
      }
      if (!isRegularFile(output)) throw new Error('The stock extraction did not produce ' + output);
      return { output, entry, session };
    } finally {
      try { fs.rmSync(requestDir, { recursive: true, force: true }); } catch (_cleanup) { /* leave evidence */ }
    }
  }

  function assemblyPath(id) {
    const wanted = Number(id);
    if (!Number.isInteger(wanted) || wanted < 0) return '';
    const relative = 'Cutscene/CutsceneAssembly/' + wanted + '.jsfb';
    return cached(relative) || findInGame(relative);
  }

  function assembly(id) {
    const wanted = Number(id);
    if (!Number.isInteger(wanted) || wanted < 0) throw new Error('A stock entrance id is required.');
    const relative = 'Cutscene/CutsceneAssembly/' + wanted + '.jsfb';
    const existing = assemblyPath(wanted);
    if (existing) return existing;
    return remember('assembly:' + wanted, (() => {
      const extracted = extractEntry(TABLE_ARCHIVE, relative, cacheRoot());
      log('stock-asset: cached assembly ' + wanted + ' from ' + TABLE_ARCHIVE + ' (' + sha256File(extracted.output).slice(0, 12) + ')');
      return extracted.output;
    })());
  }

  // Every base shared table now comes from the current stock archive, not from
  // the stale 14000-base skeleton. The four tables are extracted together so a
  // fresh provider seed carries every stock registry row.
  function tablePath(key) {
    const relative = TABLE_FILES[key];
    if (!relative) throw new Error('Unknown stock shared table: ' + key);
    return cached(relative) || remember('table:' + key, (() => {
      const extracted = extractEntry(TABLE_ARCHIVE, relative, cacheRoot());
      log('stock-asset: cached stock table ' + key + ' from ' + TABLE_ARCHIVE + ' (' + sha256File(extracted.output).slice(0, 12) + ')');
      return extracted.output;
    })());
  }

  function table(key) {
    return tablePath(key);
  }

  function tables() {
    const out = {};
    for (const key of Object.keys(TABLE_FILES)) out[key] = tablePath(key);
    return out;
  }

  function engSdb() {
    const existing = cached('Sdb/ENG.sdb');
    if (existing) return existing;
    return remember('sdb', (() => {
      const extracted = extractEntry(SDB_ARCHIVE, 'Sdb/ENG.sdb', path.join(cacheRoot(), 'container'));
      const raw = fs.readFileSync(extracted.output);
      const decoded = decodeContainer(raw, {
        archiveKey: extracted.session.key,
        storedSize: extracted.entry.storedSize,
        offset: Number(extracted.entry.offset),
        chunks: extracted.entry.chunks
      });
      if (!decoded || !decoded.length) throw new Error('The stock Sdb/ENG.sdb decoded to an empty file.');
      const target = path.join(cacheRoot(), 'Sdb', 'ENG.sdb');
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const temporary = target + '.tmp-' + process.pid + '-' + crypto.randomBytes(3).toString('hex');
      fs.writeFileSync(temporary, decoded, { flag: 'wx' });
      if (fs.existsSync(target)) fs.renameSync(target, target + '.aurora-displaced-' + process.pid + '-' + Date.now());
      fs.renameSync(temporary, target);
      log('stock-asset: cached current Sdb/ENG.sdb (' + sha256File(target).slice(0, 12) + ')');
      return target;
    })());
  }

  return {
    assembly,
    assemblyPath,
    table,
    tablePath,
    tables,
    engSdb,
    cacheRoot,
    signature,
    gameKey,
    TABLE_FILES,
    TABLE_ARCHIVE,
    SDB_ARCHIVE
  };
}

module.exports = { createStockAssetService, TABLE_FILES, TABLE_ARCHIVE, SDB_ARCHIVE };
