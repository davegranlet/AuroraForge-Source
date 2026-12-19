'use strict';
// Aurora Forge - workspace provisioning.
//
// Creates the ModsGoHere base files an editor needs by extracting them from the
// user's own WWE 2K26 installation. The user only has to choose the game folder;
// everything else is derived from the game's bakedfile*.cak archives.
//
// Ground rules:
//   * Read-only against the game folder. Nothing is written there.
//   * Only the catalogue's required files are extracted; nothing else is copied.
//   * Existing user files are never overwritten unless `overwrite` is explicit.
//   * Every extracted file is verified (size + format header) before it is moved
//     into ModsGoHere; a file that fails verification is discarded and reported.
//   * The report and the archive index live beside ModsGoHere, never inside the
//     payload root, because ModsGoHere must mirror game-relative paths only.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');
const os = require('os');

const INDEX_SCHEMA = 'auroraforge-cak-index-v2';
const REPORT_SCHEMA = 'auroraforge-workspace-provision-v2';
const GAME_ARCHIVE_RX = /^bakedfile.*\.cak$/i;

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function safeRelative(relativePath) {
  const normalized = String(relativePath || '').replace(/\\/g, '/');
  if (!normalized || normalized.startsWith('/') || /^[a-z]:/i.test(normalized)) throw new Error('Unsafe required path: ' + relativePath);
  const parts = normalized.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) throw new Error('Unsafe required path: ' + relativePath);
  return parts.join('/');
}

// A 2K26 .jsfb starts with a u32 root offset followed by a four-character
// identifier. The identifier is not always "Game" (MusicList uses "Musi"), so
// validate the container shape rather than one literal tag.
function looksLikeJsfb(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 16) return false;
  const root = buffer.readUInt32LE(0);
  if (root < 8 || root + 4 > buffer.length) return false;
  const ident = buffer.subarray(4, 8);
  return /^[\x20-\x7e]{4}$/.test(ident.toString('latin1'));
}

// A raw 2K26 .sdb starts with version 0/256 and a sane record table.
function looksLikeRawSdb(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  const version = buffer.readUInt32LE(0);
  const count = buffer.readUInt32LE(4);
  if (version !== 0 && version !== 256) return false;
  if (count <= 0 || count > 4000000) return false;
  return 8 + count * 12 <= buffer.length;
}

function formatCheck(relativePath, buffer) {
  const lower = relativePath.toLowerCase();
  if (lower.endsWith('.jsfb')) return looksLikeJsfb(buffer) ? null : 'not a 2K26 jsfb header';
  if (lower.endsWith('.sdb')) return looksLikeRawSdb(buffer) ? null : 'not a raw 2K26 sdb (may be packed in this build)';
  return null;
}

function createWorkspaceProvisionService(options = {}) {
  const openArchive = options.openArchive;
  const fnv1a64 = options.fnv1a64;
  const catalogPath = options.catalogPath;
  const indexCachePath = options.indexCachePath || '';
  const helperPath = options.helperPath;
  const oodlePath = options.oodlePath;
  const runHelper = options.runHelper || defaultRunHelper;
  const toolDir = options.toolDir || '';
  const skeletonRoot = options.skeletonRoot || '';
  const now = options.now || (() => new Date().toISOString());
  if (typeof openArchive !== 'function') throw new Error('workspace-provision: openArchive is required');
  if (typeof fnv1a64 !== 'function') throw new Error('workspace-provision: fnv1a64 is required');

  function defaultRunHelper(helper, requestPath) {
    return cp.spawnSync(helper, [requestPath], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  }

  // The game stores Sdb/*.sdb in an encrypted container (cake v9.9 rotate +
  // ChaCha20). The decoder ships with the bundled tool set; if it is missing the
  // file is reported unsupported rather than written in a form editors cannot read.
  let sdbDecoder;
  let sdbDecoderLoaded = false;
  function loadSdbDecoder() {
    if (sdbDecoderLoaded) return sdbDecoder;
    sdbDecoderLoaded = true;
    const candidates = [
      toolDir ? path.join(toolDir, 'sdb-container-2k26.js') : '',
      path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'sdb-container-2k26.js'),
    ].filter(Boolean);
    for (const candidate of candidates) {
      if (!fs.existsSync(candidate)) continue;
      try { sdbDecoder = require(candidate); return sdbDecoder; } catch (_error) { sdbDecoder = undefined; }
    }
    sdbDecoder = undefined;
    return sdbDecoder;
  }

  function requiredFiles() {
    const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
    const list = catalog && catalog.modsGoHere && Array.isArray(catalog.modsGoHere.requiredBaseFiles)
      ? catalog.modsGoHere.requiredBaseFiles
      : [];
    const seen = new Set();
    const out = [];
    for (const entry of list) {
      const relative = safeRelative(entry);
      const key = relative.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(relative);
    }
    // Folders whose whole contents are part of the base set (for example the
    // per-character pyro slot lists). The names come from the bundled base set, so
    // provisioning never has to guess which IDs the game ships.
    const folders = catalog && catalog.modsGoHere && Array.isArray(catalog.modsGoHere.requiredBaseFolders)
      ? catalog.modsGoHere.requiredBaseFolders
      : [];
    const bundle = skeletonRoot || '';
    if (bundle) {
      for (const value of folders) {
        const folder = safeRelative(value).replace(/\/+$/, '');
        const directory = path.join(bundle, ...folder.split('/'));
        if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) continue;
        const walk = (current, relativeDir) => {
          for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
            const relative = `${relativeDir}/${entry.name}`;
            if (entry.isDirectory()) { walk(path.join(current, entry.name), relative); continue; }
            if (!entry.isFile()) continue;
            const key = relative.toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);
            out.push(safeRelative(relative));
          }
        };
        walk(directory, folder);
      }
    }
    return out;
  }

  function readIndexCache() {
    if (!indexCachePath || !fs.existsSync(indexCachePath)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(indexCachePath, 'utf8'));
      if (!parsed || parsed.schema !== INDEX_SCHEMA || !parsed.archives) return null;
      return parsed;
    } catch (_error) { return null; }
  }

  function writeIndexCache(cache) {
    if (!indexCachePath) return;
    fs.mkdirSync(path.dirname(indexCachePath), { recursive: true });
    fs.writeFileSync(indexCachePath, JSON.stringify(cache), 'utf8');
  }

  function listGameArchives(gameFolder) {
    if (!fs.existsSync(gameFolder) || !fs.statSync(gameFolder).isDirectory()) throw new Error('The game folder is unavailable: ' + gameFolder);
    return fs.readdirSync(gameFolder, { withFileTypes: true })
      .filter((entry) => entry.isFile() && GAME_ARCHIVE_RX.test(entry.name))
      .map((entry) => {
        const full = path.join(gameFolder, entry.name);
        const stat = fs.statSync(full);
        return { name: entry.name, full, size: stat.size, mtimeMs: Math.trunc(stat.mtimeMs) };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // Returns { hits: Map(lowerRelativePath -> { archive, entry, rank }), warnings, cached }
  function resolveHits({ gameFolder, required, onProgress, useCache = true }) {
    const archives = listGameArchives(gameFolder);
    if (!archives.length) throw new Error('No bakedfile*.cak archives were found in the game folder.');
    const wanted = new Map(required.map((rel) => [fnv1a64(rel.toLowerCase()), rel]));
    // Some 2K26 tables are stored under a 'Root/' prefix inside the archives while the
    // catalogue names them game-relative (Rules/…, Cutscene/ListData/…). Accept both
    // spellings so a required file is found wherever the game actually keeps it.
    for (const rel of required) wanted.set(fnv1a64(('root/' + rel).toLowerCase()), rel);
    const wantedLower = new Map(required.map((rel) => [rel.toLowerCase(), rel]));
    const cache = useCache ? readIndexCache() : null;
    const cacheUsable = Boolean(cache && cache.gameFolder && path.resolve(cache.gameFolder) === path.resolve(gameFolder));
    const hits = new Map();
    const warnings = [];
    const archiveState = {};
    let cachedArchives = 0;
    // The game mounts bakedfile archives in ascending index order, so a later
    // archive overrides an earlier one. Patches also carry a newer mtime. Rank
    // candidates by (mtime, mount index) and keep the highest.
    const rankOf = (archive, index) => archive.mtimeMs * 1000 + index;

    function consider(archive, rank, relative, hit) {
      // Cached hits are stored lowercased; scanned hits use the catalogue casing.
      // Normalise here so lookups can use either spelling.
      const key = String(relative).toLowerCase();
      const existing = hits.get(key);
      if (existing && existing.rank >= rank) return;
      hits.set(key, { archive: archive.full, archiveName: archive.name, entry: hit, rank });
    }

    for (let index = 0; index < archives.length; index++) {
      const archive = archives[index];
      const rank = rankOf(archive, index);
      const cached = cacheUsable && cache.archives[archive.name];
      if (cached && cached.size === archive.size && cached.mtimeMs === archive.mtimeMs) {
        for (const [rel, hit] of Object.entries(cached.hits || {})) {
          if (!wantedLower.has(rel)) continue;
          consider(archive, rank, rel, hit);
        }
        archiveState[archive.name] = { size: archive.size, mtimeMs: archive.mtimeMs, hits: cached.hits || {} };
        cachedArchives++;
        if (onProgress) onProgress({ phase: 'index', archive: archive.name, cached: true });
        continue;
      }
      let session;
      try {
        session = openArchive(archive.full);
      } catch (error) {
        warnings.push({ archive: archive.name, error: 'unreadable: ' + error.message });
        archiveState[archive.name] = { size: archive.size, mtimeMs: archive.mtimeMs, hits: {}, error: error.message };
        continue;
      }
      const localHits = {};
      for (const file of session.files || []) {
        if (!file.hash || !wanted.has(file.hash)) continue;
        const rel = wanted.get(file.hash);
        const hit = {
          offset: String(file.offset),
          storedSize: file.storedSize,
          expandedSize: file.expandedSize,
          compressed: Boolean(file.compressed),
          protected: Boolean(file.protected),
          chunks: (file.chunks || []).map((chunk) => ({ end: chunk.end, flag: chunk.flag })),
          name: file.name || rel,
          archiveKey: session.key || 0,
        };
        localHits[rel.toLowerCase()] = hit;
        consider(archive, rank, rel, hit);
      }
      archiveState[archive.name] = { size: archive.size, mtimeMs: archive.mtimeMs, hits: localHits };
      if (onProgress) onProgress({ phase: 'index', archive: archive.name, cached: false, matched: Object.keys(localHits).length });
    }

    if (indexCachePath && useCache) {
      writeIndexCache({ schema: INDEX_SCHEMA, gameFolder: path.resolve(gameFolder), generatedAt: now(), archives: archiveState });
    }
    return { hits, warnings, archives, cachedArchives };
  }

  // Extracts an explicit list of game-relative files into a caller-chosen folder.
  // Edits never touch the game: the fetched copy is the source an editor reads.
  function fetchFiles(request = {}) {
    const gameFolder = path.resolve(String(request.gameFolder || ''));
    const targetRoot = path.resolve(String(request.targetRoot || ''));
    const overwrite = Boolean(request.overwrite);
    if (!request.gameFolder || !request.targetRoot) throw new Error('Fetching game files needs a game folder and a target folder.');
    const wanted = [];
    const seen = new Set();
    for (const value of Array.isArray(request.relativePaths) ? request.relativePaths : []) {
      const relative = safeRelative(value);
      const key = relative.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      wanted.push(relative);
    }
    if (!wanted.length) return { files: [], warnings: [] };

    const { hits, warnings } = resolveHits({ gameFolder, required: wanted, useCache: false });
    const results = [];
    const pending = [];
    for (const relative of wanted) {
      const target = path.join(targetRoot, ...relative.split('/'));
      if (fs.existsSync(target) && !overwrite) {
        results.push({ relative, status: 'kept', target, bytes: fs.statSync(target).size });
        continue;
      }
      const hit = hits.get(relative.toLowerCase());
      if (!hit) { results.push({ relative, status: 'missing-from-game', target }); continue; }
      pending.push({ relative, target, archive: hit.archive, archiveName: hit.archiveName, entry: hit.entry });
    }
    if (!pending.length) return { files: results, warnings };

    const helper = helperPath ? helperPath() : '';
    const oodle = oodlePath ? oodlePath(gameFolder) : '';
    if (!helper || !fs.existsSync(helper)) throw new Error('The Aurora CAK helper is unavailable, so game files cannot be read.');
    const stagingRoot = path.join(os.tmpdir(), `aurora-fetch-${process.pid}-${Date.now()}`);
    fs.mkdirSync(stagingRoot, { recursive: true });
    const byArchive = new Map();
    for (const item of pending) {
      if (!byArchive.has(item.archive)) byArchive.set(item.archive, []);
      byArchive.get(item.archive).push(item);
    }
    try {
      for (const [archivePath, items] of byArchive) {
        if (items.some((item) => item.entry.compressed) && (!oodle || !fs.existsSync(oodle))) {
          for (const item of items) results.push({ relative: item.relative, status: 'failed', target: item.target, reason: 'oo2core_9_win64.dll was not found in the game folder' });
          continue;
        }
        const archiveStaging = path.join(stagingRoot, path.basename(archivePath).replace(/[^A-Za-z0-9_.-]/g, '_'));
        fs.mkdirSync(archiveStaging, { recursive: true });
        const requestPath = path.join(archiveStaging, 'request.json');
        fs.writeFileSync(requestPath, JSON.stringify({
          archivePath,
          oodlePath: oodle,
          outputRoot: archiveStaging,
          archiveKey: (items[0].entry && items[0].entry.archiveKey) || readArchiveKey(archivePath),
          overwrite: true,
          entries: items.map((item, index) => ({
            id: index,
            offset: Number(item.entry.offset),
            storedSize: item.entry.storedSize,
            expandedSize: item.entry.expandedSize,
            compressed: item.entry.compressed,
            protected: item.entry.protected,
            relativePath: item.relative,
            chunks: item.entry.chunks,
          })),
        }));
        const run = runHelper(helper, requestPath);
        try { fs.unlinkSync(requestPath); } catch (_error) {}
        let report = null;
        try { report = JSON.parse(String(run.stdout || '').trim()); } catch (_error) { report = null; }
        if (!report || !Array.isArray(report.results)) {
          const detail = String(run.stderr || run.stdout || '').trim().slice(0, 400) || ('exit ' + run.status);
          for (const item of items) results.push({ relative: item.relative, status: 'failed', target: item.target, reason: 'helper returned no report: ' + detail });
          continue;
        }
        for (let index = 0; index < items.length; index += 1) {
          const item = items[index];
          const match = report.results.find((entry) => Number(entry.Id) === index) || null;
          if (!match || !match.Ok) {
            results.push({ relative: item.relative, status: 'failed', target: item.target, reason: (match && match.Error) || 'extraction failed' });
            continue;
          }
          const staged = path.join(archiveStaging, ...item.relative.split('/'));
          if (!fs.existsSync(staged)) { results.push({ relative: item.relative, status: 'failed', target: item.target, reason: 'staged file missing' }); continue; }
          const stat = fs.statSync(staged);
          if (stat.size !== item.entry.expandedSize) { results.push({ relative: item.relative, status: 'failed', target: item.target, reason: `size ${stat.size} != catalogue ${item.entry.expandedSize}` }); continue; }
          fs.mkdirSync(path.dirname(item.target), { recursive: true });
          fs.rmSync(item.target, { force: true });
          fs.renameSync(staged, item.target);
          results.push({ relative: item.relative, status: 'fetched', target: item.target, bytes: stat.size, archive: item.archiveName });
        }
      }
    } finally {
      fs.rmSync(stagingRoot, { recursive: true, force: true });
    }
    return { files: results, warnings };
  }

  function provision(request = {}) {
    const workspaceRoot = path.resolve(String(request.workspaceRoot || ''));
    const gameFolder = path.resolve(String(request.gameFolder || ''));
    const overwrite = Boolean(request.overwrite);
    const onProgress = typeof request.onProgress === 'function' ? request.onProgress : null;
    const payloadRoot = path.join(workspaceRoot, 'ModsGoHere');
    if (!fs.existsSync(payloadRoot)) fs.mkdirSync(payloadRoot, { recursive: true });

    const required = requiredFiles();
    const results = [];

    // Seed from the base tables that ship with the app first. A new workspace is then
    // complete in about a second and never sits empty while a 20 GB archive scan runs;
    // the game archives are only consulted for anything the bundle does not carry.
    const bundle = request.skeletonRoot ? path.resolve(String(request.skeletonRoot)) : (skeletonRoot ? path.resolve(skeletonRoot) : '');
    if (bundle) {
      for (const relative of required) {
        const target = path.join(payloadRoot, ...relative.split('/'));
        if (fs.existsSync(target)) continue;
        const seed = path.join(bundle, ...relative.split('/'));
        if (!fs.existsSync(seed)) continue;
        const buffer = fs.readFileSync(seed);
        const problem = formatCheck(relative, buffer);
        if (problem) {
          results.push({ relative, status: 'skeleton-refused', reason: problem });
          continue;
        }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, buffer, { flag: 'wx' });
        results.push({ relative, status: 'seeded', bytes: buffer.length, sha256: sha256File(target) });
      }
    }

    const stillMissing = required.filter((relative) => !fs.existsSync(path.join(payloadRoot, ...relative.split('/'))));
    // Resolve hits even when nothing is missing: an existing file still needs its archive entry
    // to decide whether it is identical to the game copy or a user edit that must be kept.
    // A workspace with no game archives is only an error when something is actually missing.
    let hits = new Map();
    let warnings = [];
    try {
      ({ hits, warnings } = resolveHits({ gameFolder, required, onProgress }));
    } catch (error) {
      if (stillMissing.length) throw error;
      warnings = [{ error: error.message }];
    }
    const alreadyReported = new Set(results.map((item) => item.relative));
    const pending = [];        // { relative, target, archive, entry }
    for (const relative of required) {
      if (alreadyReported.has(relative)) continue;
      const target = path.join(payloadRoot, ...relative.split('/'));
      if (fs.existsSync(target)) {
        const stat = fs.lstatSync(target);
        if (stat.isSymbolicLink()) { results.push({ relative, status: 'refused', reason: 'target is a symbolic link' }); continue; }
        const hit = hits.get(relative.toLowerCase());
        if (hit && stat.size === hit.entry.expandedSize) {
          results.push({ relative, status: 'identical', bytes: stat.size, sha256: sha256File(target) });
          continue;
        }
        if (!overwrite) {
          results.push({ relative, status: 'kept', reason: 'existing file differs from the game copy', bytes: stat.size });
          continue;
        }
      }
      const hit = hits.get(relative.toLowerCase());
      if (!hit) { results.push({ relative, status: 'missing-from-game', reason: 'not present in any bakedfile archive' }); continue; }
      pending.push({ relative, target, archive: hit.archive, archiveName: hit.archiveName || path.basename(hit.archive), entry: hit.entry });
    }

    // Extract per archive in one helper call, into a staging folder beside ModsGoHere.
    const stagingRoot = path.join(workspaceRoot, '.aurora-provision-staging');
    fs.rmSync(stagingRoot, { recursive: true, force: true });
    fs.mkdirSync(stagingRoot, { recursive: true });
    const oodle = oodlePath ? oodlePath(gameFolder) : '';
    const helper = helperPath ? helperPath() : '';
    const byArchive = new Map();
    for (const item of pending) {
      if (!byArchive.has(item.archive)) byArchive.set(item.archive, []);
      byArchive.get(item.archive).push(item);
    }

    for (const [archivePath, items] of byArchive) {      if (!helper || !fs.existsSync(helper)) {
        for (const item of items) results.push({ relative: item.relative, status: 'failed', reason: 'the Aurora CAK helper is unavailable' });
        continue;
      }
      if (items.some((item) => item.entry.compressed) && (!oodle || !fs.existsSync(oodle))) {
        for (const item of items) results.push({ relative: item.relative, status: 'failed', reason: 'oo2core_9_win64.dll was not found in the game folder' });
        continue;
      }
      const archiveStaging = path.join(stagingRoot, path.basename(archivePath).replace(/[^A-Za-z0-9_.-]/g, '_'));
      fs.mkdirSync(archiveStaging, { recursive: true });
      const requestPath = path.join(archiveStaging, 'request.json');
      fs.writeFileSync(requestPath, JSON.stringify({
        archivePath,
        oodlePath: oodle,
        outputRoot: archiveStaging,
        archiveKey: (items[0].entry && items[0].entry.archiveKey) || readArchiveKey(archivePath),
        overwrite: true,
        entries: items.map((item, index) => ({
          id: index,
          offset: Number(item.entry.offset),
          storedSize: item.entry.storedSize,
          expandedSize: item.entry.expandedSize,
          compressed: item.entry.compressed,
          protected: item.entry.protected,
          relativePath: item.relative,
          chunks: item.entry.chunks,
        })),
      }));
      const run = runHelper(helper, requestPath);
      try { fs.unlinkSync(requestPath); } catch (_error) {}
      let report = null;
      try { report = JSON.parse(String(run.stdout || '').trim()); } catch (_error) { report = null; }
      if (!report || !Array.isArray(report.results)) {
        const detail = String(run.stderr || run.stdout || '').trim().slice(0, 400) || ('exit ' + run.status);
        for (const item of items) results.push({ relative: item.relative, status: 'failed', reason: 'helper returned no report: ' + detail });
        continue;
      }
      for (let index = 0; index < items.length; index++) {
        const item = items[index];
        const match = report.results.find((entry) => Number(entry.Id) === index) || null;
        if (!match || !match.Ok) {
          results.push({ relative: item.relative, status: 'failed', reason: (match && match.Error) || 'extraction failed' });
          continue;
        }
        const staged = path.join(archiveStaging, ...item.relative.split('/'));
        if (!fs.existsSync(staged)) { results.push({ relative: item.relative, status: 'failed', reason: 'staged file missing' }); continue; }
        const stat = fs.statSync(staged);
        if (stat.size !== item.entry.expandedSize) { results.push({ relative: item.relative, status: 'failed', reason: 'size ' + stat.size + ' != catalogue ' + item.entry.expandedSize }); continue; }
        let stagedBytes = fs.readFileSync(staged);
        if (item.relative.toLowerCase().endsWith('.sdb')) {
          const decoder = loadSdbDecoder();
          if (decoder && typeof decoder.decodeContainer === 'function') {
            try {
              const decoded = decoder.decodeContainer(stagedBytes, {
                archiveKey: item.entry.archiveKey || undefined,
                offset: Number(item.entry.offset),
                storedSize: item.entry.storedSize,
                chunks: item.entry.chunks,
              });
              if (!decoded.equals(stagedBytes)) fs.writeFileSync(staged, decoded);
              stagedBytes = decoded;
            } catch (_error) { /* leave the container bytes; formatCheck reports it */ }
          }
        }
        const problem = formatCheck(item.relative, stagedBytes);
        if (problem) {
          fs.rmSync(staged, { force: true });
          results.push({ relative: item.relative, status: 'unsupported', reason: problem });
          continue;
        }
        fs.mkdirSync(path.dirname(item.target), { recursive: true });
        fs.rmSync(item.target, { force: true });
        fs.renameSync(staged, item.target);
        results.push({
          relative: item.relative,
          status: 'provisioned',
          bytes: stat.size,
          sha256: sha256File(item.target),
          archive: item.archiveName,
        });
      }
    }
    fs.rmSync(stagingRoot, { recursive: true, force: true });

    const counts = results.reduce((acc, row) => { acc[row.status] = (acc[row.status] || 0) + 1; return acc; }, {});
    const report = {
      schema: REPORT_SCHEMA,
      createdAt: now(),
      gameFolder,
      workspaceRoot,
      payloadRoot,
      required: required.length,
      counts,
      files: results,
      archiveWarnings: warnings,
    };
    fs.writeFileSync(path.join(workspaceRoot, 'PROVISION-REPORT.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
    return report;
  }

  // The helper needs the archive key; recover it through the reader that already
  // parses this archive family. Cached per call to avoid reopening archives.
  const keyCache = new Map();
  function readArchiveKey(archivePath) {
    if (keyCache.has(archivePath)) return keyCache.get(archivePath);
    const session = openArchive(archivePath);
    const key = session && session.key ? session.key : 0;
    if (!key) throw new Error('The archive key could not be recovered for ' + path.basename(archivePath));
    keyCache.set(archivePath, key);
    return key;
  }

  return { provision, requiredFiles, fetchFiles, safeRelative, looksLikeJsfb, looksLikeRawSdb, formatCheck, resolveHits };
}

module.exports = {
  createWorkspaceProvisionService,
  safeRelative,
  looksLikeJsfb,
  looksLikeRawSdb,
  formatCheck,
  INDEX_SCHEMA,
  REPORT_SCHEMA,
};
