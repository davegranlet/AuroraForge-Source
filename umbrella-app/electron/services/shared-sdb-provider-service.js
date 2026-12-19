'use strict';

// One accumulated shared-SDB provider for the additive flow.
//
// Instead of embedding a full Sdb/ENG.sdb in every additive CAK (which makes
// the second CAK a duplicate provider), the app keeps one persistent merged
// SDB and bakes it into a single stable provider CAK. Additive CAKs then carry
// only their entrance tables/payloads. Stock records are preserved, existing
// AF- strings keep their IDs, and every write is verified by reopening.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { prepareSharedSdbBuffer } = require('./shared-sdb-service');
const { readSdbRecordsAuto } = require('../../app/tools/entry-studio/tools/sdb-read');
const { appendSdbStrings } = require('../../app/tools/entry-studio/tools/append_2k26_sdb_string');
const { replaceFileAtomic } = require('./atomic-write');

const PROVIDER_CAK = 'Aurora_Shared_Data.cak';
const SCHEMA = 'auroraforge/shared-data-provider/v1';
const TABLE_FILES = Object.freeze({
  entranceListData: 'Entrances/EntranceListData.jsfb',
  csaDatabase: 'Cutscene/CsaDatabase.jsfb',
  cdefDatabase: 'Cutscene/CdefDatabase.jsfb',
  cutsceneNoRegistry: 'Cutscene/CutsceneNoRegistry.jsfb'
});

function oneLine(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim();
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

function isRegularFile(file) {
  try { const stat = fs.lstatSync(file); return stat.isFile() && !stat.isSymbolicLink(); }
  catch (_error) { return false; }
}

function createSharedSdbProvider(options = {}) {
  const getBaseSdbPath = typeof options.getBaseSdbPath === 'function' ? options.getBaseSdbPath : () => '';
  const accumulatedPath = path.resolve(String(options.accumulatedPath || path.join(os.tmpdir(), 'auroraforge-shared-sdb', 'Sdb', 'ENG.sdb')));
  const buildCak = options.buildCak;
  const getOodlePath = typeof options.getOodlePath === 'function' ? options.getOodlePath : () => options.oodlePath || '';
  const getHelperPath = typeof options.getHelperPath === 'function' ? options.getHelperPath : () => options.helperPath || '';
  const log = typeof options.log === 'function' ? options.log : () => {};
  const providerRoot = path.dirname(path.dirname(accumulatedPath));
  const providerStatePath = path.join(providerRoot, 'provider-state.json');
  const baseTables = options.baseTables && typeof options.baseTables === 'object' ? options.baseTables : {};
  const getBaseTable = typeof options.getBaseTable === 'function'
    ? options.getBaseTable
    : (key) => baseTables[key] || '';

  // Memoized reads. import-p0 used to re-parse the full 114k-record SDB on
  // every lookup and re-run initializeTables() on every tablePaths() call,
  // which kept the suite in a CPU spin. Cache entries are keyed by the file's
  // size+mtime and are invalidated by every write/restore below, so a changed
  // provider is never served from a stale copy.
  const stats = { sdbParses: 0, tableInitializations: 0, tablePathBuilds: 0 };
  let accumulatedCache = null;
  let pathsCache = null;
  let tablesSignatureCache = '';

  function fileSignature(file) {
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink()) return '';
      return String(stat.size) + ':' + String(Math.trunc(stat.mtimeMs));
    } catch (_error) {
      return '';
    }
  }

  function tableSignature() {
    const parts = [];
    for (const [key, relative] of Object.entries(TABLE_FILES)) {
      parts.push(key + '=' + fileSignature(path.join(providerRoot, ...relative.split('/'))));
    }
    return parts.join('|');
  }

  function invalidateCaches(includeTables = true) {
    accumulatedCache = null;
    if (includeTables) {
      pathsCache = null;
      tablesSignatureCache = '';
    }
  }

  function readAccumulated() {
    const signature = fileSignature(accumulatedPath);
    if (!signature) {
      accumulatedCache = null;
      return null;
    }
    if (accumulatedCache && accumulatedCache.signature === signature) return accumulatedCache.value;
    const buffer = fs.readFileSync(accumulatedPath);
    const records = readSdbRecordsAuto(buffer).records;
    if (!records.length) throw new Error('The accumulated shared SDB is empty; refusing to replace the provider.');
    stats.sdbParses += 1;
    const value = { path: accumulatedPath, buffer, records };
    accumulatedCache = { signature, value };
    return value;
  }

  function base() {
    const existing = readAccumulated();
    if (existing) return existing;
    const basePath = String(getBaseSdbPath() || '').trim();
    if (!basePath || !isRegularFile(basePath)) throw new Error('A base Sdb/ENG.sdb is required before an additive AF- name can be registered.');
    const buffer = fs.readFileSync(basePath);
    const records = readSdbRecordsAuto(buffer).records;
    if (!records.length) throw new Error('The base Sdb/ENG.sdb contains no records.');
    return { path: basePath, buffer, records };
  }

  function readProviderState() {
    if (!isRegularFile(providerStatePath)) return null;
    let parsed;
    try { parsed = JSON.parse(fs.readFileSync(providerStatePath, 'utf8')); }
    catch (_error) { throw new Error('The shared-data provider state is unreadable; refusing to reseed shared tables.'); }
    if (!parsed || parsed.schema !== 'auroraforge/shared-data-provider-state/v1' || !parsed.tables) {
      throw new Error('The shared-data provider state has an unsupported schema.');
    }
    return parsed;
  }

  function tableHash(file) {
    return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
  }

  function writeProviderState() {
    const tables = {};
    for (const [key, relative] of Object.entries(TABLE_FILES)) {
      const file = path.join(providerRoot, ...relative.split('/'));
      if (!isRegularFile(file)) throw new Error('Cannot write provider state; the shared table is missing: ' + key);
      tables[key] = { path: relative, bytes: fs.statSync(file).size, sha256: tableHash(file) };
    }
    const sdb = isRegularFile(accumulatedPath) ? { bytes: fs.statSync(accumulatedPath).size, sha256: tableHash(accumulatedPath) } : null;
    writeBufferAtomic(providerStatePath, Buffer.from(JSON.stringify({
      schema: 'auroraforge/shared-data-provider-state/v1',
      updatedAt: new Date().toISOString(),
      tables,
      sdb
    }, null, 2) + '\n', 'utf8'));
  }

  function initializeTables() {
    stats.tableInitializations += 1;
    const state = readProviderState();
    const hasAccumulated = Boolean(readAccumulated());
    for (const [key, relative] of Object.entries(TABLE_FILES)) {
      const target = path.join(providerRoot, ...relative.split('/'));
      if (isRegularFile(target)) {
        if (state && state.tables && state.tables[key]) {
          const expected = state.tables[key];
          const actual = { bytes: fs.statSync(target).size, sha256: tableHash(target) };
          if (actual.bytes !== expected.bytes || actual.sha256 !== String(expected.sha256).toUpperCase()) {
            throw new Error('The shared table failed its recorded state check: ' + key + '. Refusing to reseed from the skeleton.');
          }
        }
        continue;
      }
      // A provider that already has state must not silently fall back to the
      // skeleton for a missing/partially deleted table.
      if (hasAccumulated || state) {
        throw new Error('The shared-data provider is missing a required table: ' + key + '. Restore it or run an explicit recovery; skeleton reseed is refused.');
      }
      const source = String(getBaseTable(key) || '');
      if (!source || !isRegularFile(source)) throw new Error('A base shared table is required before an additive import: ' + key);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
    }
  }

  function tablePaths() {
    const before = tableSignature();
    if (pathsCache && tablesSignatureCache === before) return pathsCache;
    initializeTables();
    const paths = {};
    for (const [key, relative] of Object.entries(TABLE_FILES)) {
      const file = path.join(providerRoot, ...relative.split('/'));
      if (!isRegularFile(file)) throw new Error('The accumulated shared table is missing: ' + key);
      paths[key] = file;
    }
    stats.tablePathBuilds += 1;
    tablesSignatureCache = tableSignature();
    pathsCache = paths;
    return pathsCache;
  }

  function writeBufferAtomic(target, buffer, verify) {
    invalidateCaches(true);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const temporary = target + '.tmp-' + process.pid + '-' + crypto.randomBytes(3).toString('hex');
    fs.writeFileSync(temporary, buffer, { flag: 'wx' });
    const reopened = fs.readFileSync(temporary);
    if (reopened.length !== buffer.length) throw new Error('The staged buffer did not read back at full length: ' + path.basename(target));
    if (typeof verify === 'function') verify(reopened);
    const displaced = target + '.aurora-displaced-' + process.pid + '-' + Date.now();
    const hadTarget = fs.existsSync(target);
    try {
      if (hadTarget) fs.renameSync(target, displaced);
      fs.renameSync(temporary, target);
    } catch (error) {
      try { if (!fs.existsSync(target) && hadTarget && fs.existsSync(displaced)) fs.renameSync(displaced, target); }
      catch (_restoreError) { /* preserve the original failure */ }
      throw error;
    }
    try { if (hadTarget && fs.existsSync(displaced)) fs.unlinkSync(displaced); } catch (_cleanup) { /* leave evidence */ }
  }

  function mergeSdbBuffers(baseBuffer, legacyBuffer) {
    const baseRecords = readSdbRecordsAuto(baseBuffer).records.map((record) => ({ id: record.id >>> 0, text: record.text }));
    const legacyRecords = readSdbRecordsAuto(legacyBuffer).records.map((record) => ({ id: record.id >>> 0, text: record.text }));
    const baseById = new Map(baseRecords.map((record) => [record.id, record.text]));
    const additions = [];
    for (const record of legacyRecords) {
      if (baseById.has(record.id)) {
        if (baseById.get(record.id) !== record.text) {
          throw new Error('Legacy SDB id ' + record.id + ' conflicts with the current provider text; refusing to lose a name.');
        }
        continue;
      }
      additions.push({ id: record.id, text: record.text });
      baseById.set(record.id, record.text);
    }
    const merged = additions.length ? appendSdbStrings(baseBuffer, additions).buffer : baseBuffer;
    const after = readSdbRecordsAuto(merged).records.map((record) => ({ id: record.id >>> 0, text: record.text }));
    const afterById = new Map(after.map((record) => [record.id, record.text]));
    for (const record of baseRecords) {
      if (afterById.get(record.id) !== record.text) throw new Error('A base SDB record changed while adopting the legacy provider: ' + record.id);
    }
    for (const record of legacyRecords) {
      if (afterById.get(record.id) !== record.text) throw new Error('A legacy SDB name was not preserved: ' + record.id + ' ' + record.text);
    }
    return { buffer: merged, added: additions.length, legacyRecords: legacyRecords.length, records: after.length };
  }

  function isEmpty() {
    // Table files may have been initialized from the base during a read-only
    // plan. A provider with real state always has the accumulated SDB.
    return !readAccumulated();
  }

  function adopt(request = {}) {
    if (!isEmpty()) {
      throw new Error('The shared-data provider already has state; run the explicit legacy migration before adding another provider.');
    }
    const sdbPath = String(request.sdbPath || '');
    if (!sdbPath || !isRegularFile(sdbPath)) throw new Error('The legacy SDB to adopt is missing.');
    const current = base();
    const merged = mergeSdbBuffers(current.buffer, fs.readFileSync(sdbPath));
    writeBufferAtomic(accumulatedPath, merged.buffer);
    const verified = readSdbRecordsAuto(fs.readFileSync(accumulatedPath)).records;
    if (verified.length !== merged.records) throw new Error('The adopted SDB did not reopen with the expected record count.');
    const tables = request.tables && typeof request.tables === 'object' ? request.tables : {};
    for (const [key, relative] of Object.entries(TABLE_FILES)) {
      const source = String(tables[key] || '');
      if (!source || !isRegularFile(source)) throw new Error('The legacy shared table to adopt is missing: ' + key);
      const target = path.join(providerRoot, ...relative.split('/'));
      writeBufferAtomic(target, fs.readFileSync(source));
      if (!isRegularFile(target)) throw new Error('The adopted shared table did not verify: ' + key);
    }
    writeProviderState();
    log('shared-sdb-provider: adopted legacy SDB (' + merged.added + ' new records) and four shared tables');
    return { addedRecords: merged.added, legacyRecords: merged.legacyRecords, records: merged.records, tables: Object.keys(TABLE_FILES) };
  }

  const SNAPSHOT_MANIFEST = 'aurora-provider-snapshot.json';
  const SNAPSHOT_SCHEMA = 'auroraforge/shared-data-provider-snapshot/v1';

  function isTransientProviderFile(name) {
    return /\.tmp-|\.aurora-displaced-|\.aurora-replace-|\.aurora-restore-/.test(String(name));
  }

  function providerSnapshotFiles(root) {
    const files = {};
    function walk(directory, prefix) {
      if (!fs.existsSync(directory)) return;
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        if (entry.isSymbolicLink() || entry.name === SNAPSHOT_MANIFEST || isTransientProviderFile(entry.name)) continue;
        const relative = prefix ? prefix + '/' + entry.name : entry.name;
        const full = path.join(directory, entry.name);
        if (entry.isDirectory()) walk(full, relative);
        else if (entry.isFile()) files[relative] = { bytes: fs.statSync(full).size, sha256: tableHash(full) };
      }
    }
    walk(root, '');
    return files;
  }

  function copyProviderSnapshotFiles(source, target, files) {
    for (const relative of Object.keys(files)) {
      const from = path.join(source, ...relative.split('/'));
      const to = path.join(target, ...relative.split('/'));
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to);
    }
  }

  function verifyProviderSnapshotFiles(root, files) {
    for (const [relative, expected] of Object.entries(files)) {
      const file = path.join(root, ...relative.split('/'));
      if (!isRegularFile(file)) throw new Error('The provider snapshot is missing ' + relative + '; refusing an unverified restore.');
      const actual = { bytes: fs.statSync(file).size, sha256: tableHash(file) };
      if (actual.bytes !== expected.bytes || actual.sha256 !== String(expected.sha256).toUpperCase()) {
        throw new Error('The provider snapshot failed its recorded hash check for ' + relative + '; refusing an unverified restore.');
      }
    }
  }

  function snapshot() {
    const snapshotRoot = path.join(os.tmpdir(), 'aurora-provider-snapshot-' + process.pid + '-' + crypto.randomBytes(4).toString('hex'));
    fs.mkdirSync(snapshotRoot, { recursive: true });
    if (fs.existsSync(providerRoot)) copyProviderSnapshotFiles(providerRoot, snapshotRoot, providerSnapshotFiles(providerRoot));
    const manifest = {
      schema: SNAPSHOT_SCHEMA,
      createdAt: new Date().toISOString(),
      files: providerSnapshotFiles(snapshotRoot)
    };
    fs.writeFileSync(path.join(snapshotRoot, SNAPSHOT_MANIFEST), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    return snapshotRoot;
  }

  function restore(snapshotRoot) {
    invalidateCaches(true);
    const source = path.resolve(String(snapshotRoot || ''));
    const manifestPath = path.join(source, SNAPSHOT_MANIFEST);
    if (!source || !isRegularFile(manifestPath)) throw new Error('The provider snapshot has no verification manifest; refusing an unverified restore.');
    let manifest;
    try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); }
    catch (_error) { throw new Error('The provider snapshot manifest is unreadable; refusing an unverified restore.'); }
    if (!manifest || manifest.schema !== SNAPSHOT_SCHEMA || !manifest.files || typeof manifest.files !== 'object' || Array.isArray(manifest.files)) {
      throw new Error('The provider snapshot manifest has an unsupported schema; refusing an unverified restore.');
    }
    verifyProviderSnapshotFiles(source, manifest.files);
    const temporaryRoot = providerRoot + '.aurora-restore-' + process.pid + '-' + crypto.randomBytes(3).toString('hex');
    fs.mkdirSync(temporaryRoot, { recursive: true });
    copyProviderSnapshotFiles(source, temporaryRoot, manifest.files);
    verifyProviderSnapshotFiles(temporaryRoot, manifest.files);
    const displaced = providerRoot + '.aurora-displaced-' + process.pid + '-' + Date.now();
    const hadTarget = fs.existsSync(providerRoot);
    try {
      if (hadTarget) fs.renameSync(providerRoot, displaced);
      fs.renameSync(temporaryRoot, providerRoot);
    } catch (error) {
      try { if (!fs.existsSync(providerRoot) && hadTarget && fs.existsSync(displaced)) fs.renameSync(displaced, providerRoot); }
      catch (_restoreError) { /* preserve the original failure */ }
      try { if (fs.existsSync(temporaryRoot)) fs.rmSync(temporaryRoot, { recursive: true, force: true }); }
      catch (_cleanup) { /* leave evidence */ }
      throw error;
    }
    try { if (hadTarget && fs.existsSync(displaced)) fs.rmSync(displaced, { recursive: true, force: true }); }
    catch (_cleanup) { /* leave evidence */ }
    return { restored: true, providerRoot, files: Object.keys(manifest.files).length };
  }

  function accumulate(names) {
    const current = base();
    const prepared = prepareSharedSdbBuffer(current.buffer, names);
    let reopened = null;
    // Verified temp + displaced rename: never an unlink-before-rename window.
    // The verification callback runs on the bytes actually staged on disk,
    // before the old SDB is displaced.
    writeBufferAtomic(accumulatedPath, prepared.buffer, (staged) => {
      const records = readSdbRecordsAuto(staged).records;
      if (records.length !== prepared.afterCount) throw new Error('The accumulated shared SDB did not reopen with the expected record count.');
      const beforeById = new Map(current.records.map((record) => [record.id >>> 0, record.text]));
      const afterById = new Map(records.map((record) => [record.id >>> 0, record.text]));
      for (const [id, text] of beforeById) {
        if (afterById.get(id) !== text) throw new Error('An existing shared SDB record changed while accumulating: ' + id);
      }
      for (const [text, id] of Object.entries(prepared.nameIds)) {
        if (afterById.get(id >>> 0) !== text) throw new Error('The new AF- name did not verify in the accumulated SDB: ' + text);
      }
      reopened = records;
    });
    return {
      path: accumulatedPath,
      sha256: sha256(prepared.buffer),
      nameIds: prepared.nameIds,
      stats: prepared.stats,
      beforeCount: prepared.beforeCount,
      afterCount: prepared.afterCount,
      records: reopened.length
    };
  }

  function bake(workRoot) {
    if (typeof buildCak !== 'function') throw new Error('A CAK builder is required to bake the shared SDB provider.');
    if (!isRegularFile(accumulatedPath)) throw new Error('Accumulate a shared SDB before baking the provider CAK.');
    const root = path.resolve(String(workRoot || ''));
    if (!root) throw new Error('A work root is required to bake the shared SDB provider.');
    fs.mkdirSync(root, { recursive: true });
    const staging = path.join(root, 'provider-staging');
    if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true, force: true });
    fs.mkdirSync(path.join(staging, 'Sdb'), { recursive: true });
    fs.copyFileSync(accumulatedPath, path.join(staging, 'Sdb', 'ENG.sdb'));
    for (const [key, relative] of Object.entries(TABLE_FILES)) {
      const source = tablePaths()[key];
      const target = path.join(staging, ...relative.split('/'));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(source, target);
    }
    writeProviderState();
    const output = path.join(root, PROVIDER_CAK);
    // Bake under a private output folder that keeps the same CAK filename (the
    // archive key depends on it), then move the verified bytes over the live
    // provider. The previous bake is displaced by rename, never unlinked first.
    const buildRoot = path.join(root, 'provider-output-' + process.pid + '-' + crypto.randomBytes(3).toString('hex'));
    fs.mkdirSync(buildRoot, { recursive: true });
    const built = path.join(buildRoot, PROVIDER_CAK);
    const oodlePath = String(getOodlePath() || '');
    const helperPath = String(getHelperPath() || '');
    let build;
    try {
      build = buildCak(staging, built, {
        allowSharedSdb: true,
        omitTextureDatabase: true,
        oodlePath: oodlePath && fs.existsSync(oodlePath) ? oodlePath : '',
        helperPath: helperPath && fs.existsSync(helperPath) ? helperPath : ''
      });
      if (!isRegularFile(built)) throw new Error('The shared SDB provider CAK was not written.');
      replaceFileAtomic(output, built);
    } finally {
      try { fs.rmSync(buildRoot, { recursive: true, force: true }); } catch (_cleanup) { /* leave evidence */ }
    }
    if (!isRegularFile(output)) throw new Error('The shared SDB provider CAK was not written.');
    invalidateCaches(false);
    const bytes = fs.readFileSync(output);
    log('shared-sdb-provider: ' + PROVIDER_CAK + ' (' + sha256(bytes).slice(0, 12) + ', ' + readSdbRecordsAuto(fs.readFileSync(accumulatedPath)).records.length + ' records)');
    return {
      name: PROVIDER_CAK,
      output,
      sha256: sha256(bytes),
      bytes: bytes.length,
      build,
      sdb: { path: accumulatedPath, sha256: sha256(fs.readFileSync(accumulatedPath)) }
    };
  }

  function state() {
    const accumulated = readAccumulated();
    return {
      schema: SCHEMA,
      providerName: PROVIDER_CAK,
      accumulatedPath,
      providerRoot,
      exists: Boolean(accumulated),
      records: accumulated ? accumulated.records.length : 0,
      tables: Object.fromEntries(Object.entries(TABLE_FILES).map(([key, relative]) => [key, path.join(providerRoot, ...relative.split('/'))]))
    };
  }

  return {
    accumulate,
    bake,
    state,
    tablePaths,
    adopt,
    isEmpty,
    snapshot,
    restore,
    markTablesCommitted: writeProviderState,
    stats: () => ({ ...stats }),
    invalidate: invalidateCaches,
    providerName: PROVIDER_CAK,
    accumulatedPath,
    providerRoot
  };
}

module.exports = { createSharedSdbProvider, PROVIDER_CAK, SCHEMA, TABLE_FILES };
