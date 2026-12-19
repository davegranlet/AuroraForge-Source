'use strict';

// Persistent, append-only reservation registry for the 14000+ additive
// entrance range.
//
// Owner rule: an additive ID is never reused after a restart. The registry is
// the write-ahead claim; live mods/index/catalog are reconciled on every
// snapshot so an external/imported CAK also makes an ID unavailable.
//
// Allocation is collision-safe across converter instances (and processes) by
// reading the registry fresh from disk inside a short-lived lock file.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { writeJsonAtomic } = require('./atomic-write');

const ADDITIVE_START = 14006;
const ADDITIVE_END = 15000; // exclusive, matching the converter's 14000 band.
const SCHEMA = 'auroraforge/additive-id-registry/v1';
const LOCK_WAIT_MS = 5000;

const PHASE_PATH_RE = /(?:^|\/)(?:1[0-4])(1[4-9]\d{3})\.(?:adefs|clips|jsfb)$/i;
const ASSEMBLY_PATH_RE = /(?:^|\/)CutsceneAssembly\/(1[4-9]\d{3})\.jsfb$/i;

function oneLine(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim();
}

function normalizeId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id >= ADDITIVE_START && id < ADDITIVE_END ? id : null;
}

function collectIdsFromPathList(paths, target) {
  for (const raw of Array.isArray(paths) ? paths : []) {
    const value = String(raw || '').replace(/\\/g, '/');
    const phase = value.match(PHASE_PATH_RE);
    const assembly = value.match(ASSEMBLY_PATH_RE);
    const id = phase ? Number(phase[1]) : assembly ? Number(assembly[1]) : null;
    if (id !== null) target.add(id);
  }
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
  catch (_error) { return null; }
}

function collectUsedAdditiveIds(options = {}) {
  const modsRoot = String(options.modsRoot || '').trim();
  const openArchive = options.openArchive;
  const ids = new Set();
  if (!modsRoot || !fs.existsSync(modsRoot) || !fs.statSync(modsRoot).isDirectory()) return ids;
  if (typeof openArchive === 'function') {
    for (const entry of fs.readdirSync(modsRoot, { withFileTypes: true })) {
      if (!entry.isFile() || entry.isSymbolicLink() || !/\.cak$/i.test(entry.name)) continue;
      try {
        const session = openArchive(path.join(modsRoot, entry.name), options.dictionary || {});
        collectIdsFromPathList((session.files || []).map((file) => file.name), ids);
      } catch (error) {
        // A CAK that cannot be read cannot prove its IDs are free. Fail closed.
        throw new Error('Cannot reconcile additive ids: ' + entry.name + ' could not be read (' + oneLine(error.message) + ').');
      }
    }
  }
  const indexFile = path.join(modsRoot, 'aurora-cak-index.txt');
  if (fs.existsSync(indexFile)) {
    const lines = fs.readFileSync(indexFile, 'utf8').split(/\r?\n/).filter(Boolean);
    collectIdsFromPathList(lines.map((line) => line.replace(/^file\s+/i, '')), ids);
  }
  const catalogFile = path.join(modsRoot, 'aurora-mod-catalog.json');
  if (fs.existsSync(catalogFile)) {
    const catalog = readJson(catalogFile);
    for (const row of (catalog && Array.isArray(catalog.caks) ? catalog.caks : [])) {
      collectIdsFromPathList(row && Array.isArray(row.files) ? row.files : [], ids);
    }
  }
  // The imported manifest itself carries names, not IDs; the CAK/index/catalog
  // scan above is the authoritative live state. Extra ids let callers include
  // current tables or a staged conversion.
  for (const id of options.extraIds || []) {
    const normalized = normalizeId(id);
    if (normalized !== null) ids.add(normalized);
  }
  return ids;
}

function sleep(ms) {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
  catch (_error) { /* best effort in non-shared environments */ }
}

function withFileLock(file, fn) {
  const lock = file + '.lock';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      const fd = fs.openSync(lock, 'wx');
      fs.writeFileSync(fd, String(process.pid));
      fs.closeSync(fd);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      // Never steal a lock. The holder may still be scanning live CAKs; a
      // stale lock from a crashed run must be removed deliberately by the owner.
      if (Date.now() > deadline) {
        throw new Error('Timed out waiting for the additive id registry lock. If no import is running, remove ' + lock + ' and retry.');
      }
      sleep(10);
    }
  }
  try { return fn(); }
  finally { try { fs.rmSync(lock, { force: true }); } catch (_error) { /* leave stale lock for age cleanup */ } }
}

function createAdditiveIdRegistry(options = {}) {
  const file = path.resolve(String(options.file || ''));
  if (!file) throw new Error('The additive id registry file is required.');
  const getLiveUsedIds = typeof options.getLiveUsedIds === 'function' ? options.getLiveUsedIds : () => new Set();
  const now = typeof options.now === 'function' ? options.now : () => new Date();
  const start = Number(options.start) || ADDITIVE_START;
  const end = Number(options.end) || ADDITIVE_END;

  function readState() {
    if (!fs.existsSync(file)) return { schema: SCHEMA, used: [] };
    let parsed;
    try { parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
    catch (error) { throw new Error('The additive id registry is unreadable: ' + oneLine(error.message)); }
    if (!parsed || parsed.schema !== SCHEMA || !Array.isArray(parsed.used)) {
      throw new Error('The additive id registry has an unsupported schema.');
    }
    const used = [];
    const seen = new Set();
    for (const row of parsed.used) {
      const id = normalizeId(row && typeof row === 'object' ? row.id : row);
      if (id === null) {
        throw new Error('The additive id registry contains an id outside the ' + start + '-' + (end - 1) + ' range; repair or delete it deliberately.');
      }
      if (seen.has(id)) {
        throw new Error('The additive id registry contains duplicate id ' + id + '; repair or delete it deliberately.');
      }
      seen.add(id);
      used.push({
        id,
        reservedAt: oneLine(row && row.reservedAt) || now().toISOString(),
        source: oneLine(row && row.source) || 'registry'
      });
    }
    return { schema: SCHEMA, used };
  }

  function writeState(state) {
    // Atomic replacement with displaced rename; a crash leaves the old registry
    // or the new one, never a truncated file that could free an id for reuse.
    writeJsonAtomic(file, state);
    const check = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!check || check.schema !== SCHEMA || !Array.isArray(check.used)) throw new Error('The additive id registry did not read back as written.');
    return state;
  }

  function liveIds() {
    const value = getLiveUsedIds();
    if (!value || typeof value[Symbol.iterator] !== 'function') throw new Error('The additive id live-state scan returned no ids.');
    const out = new Set();
    for (const item of value) {
      const id = normalizeId(item);
      if (id !== null) out.add(id);
    }
    return out;
  }

  function snapshot() {
    const state = readState();
    const used = new Set(state.used.map((row) => row.id));
    for (const id of liveIds()) used.add(id);
    return used;
  }

  function reserve(id, source = 'allocate') {
    const wanted = normalizeId(id);
    if (wanted === null) throw new Error('Additive id ' + id + ' is outside the ' + start + '-' + (end - 1) + ' range.');
    return withFileLock(file, () => {
      const state = readState();
      if (state.used.some((row) => row.id === wanted)) return false;
      if (liveIds().has(wanted)) return false;
      state.used.push({ id: wanted, reservedAt: now().toISOString(), source: oneLine(source) || 'allocate' });
      state.used.sort((left, right) => left.id - right.id);
      writeState(state);
      return true;
    });
  }

  function isUsed(id) {
    const wanted = normalizeId(id);
    if (wanted === null) return true;
    return snapshot().has(wanted);
  }

  function allocate() {
    return withFileLock(file, () => {
      const state = readState();
      const used = new Set(state.used.map((row) => row.id));
      // Persist live-discovered ids before choosing the next free one. This is
      // what keeps the range append-only after the source CAK is removed and the
      // live evidence disappears.
      for (const id of liveIds()) {
        if (used.has(id)) continue;
        state.used.push({ id, reservedAt: now().toISOString(), source: 'live-reconcile' });
        used.add(id);
      }
      for (let id = start; id < end; id += 1) {
        if (used.has(id)) continue;
        state.used.push({ id, reservedAt: now().toISOString(), source: 'allocate' });
        state.used.sort((left, right) => left.id - right.id);
        writeState(state);
        return id;
      }
      throw new Error('No free additive entrance id in the ' + start + '-' + (end - 1) + ' range.');
    });
  }

  return { file, snapshot, reserve, isUsed, allocate, start, end, readState };
}

module.exports = {
  ADDITIVE_START,
  ADDITIVE_END,
  SCHEMA,
  collectUsedAdditiveIds,
  createAdditiveIdRegistry,
  normalizeId
};
