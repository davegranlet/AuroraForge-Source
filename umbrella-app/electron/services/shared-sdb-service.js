'use strict';

// Shared SDB service for every import/conversion that needs a display name.
//
// One decoded Sdb/ENG.sdb is the provider; never a per-mod copy. The service:
//   - reads and re-reads the 2K26 SDB,
//   - allocates a free uint32 id (and detects exhaustion),
//   - appends a name or edits an existing id,
//   - dedupes identical names (case-sensitive text, trimmed),
//   - preserves every existing id+text record,
//   - verifies the written buffer before it is used,
//   - refuses multiple shared-SDB providers.
//
// API:
//   load(input) -> { buffer, records, provider }
//   allocateId(records, { start, max }) -> uint32
//   upsert(buffer, { name, text, id, replace }) -> result
//   appendName(buffer, name) -> result (dedupe/allocate helper)
//   writeVerified(buffer, outPath) -> { path, sha256, records }
//   assertSingleProvider(providers) -> provider
//   prepareSharedSdbBuffer(buffer, names) -> legacy-compatible result used by
//     additive-entrance-converter (returns buffer, nameIds, stats, counts).

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { writeBufferAtomic } = require('./atomic-write');

const TOOLS = path.join(__dirname, '..', '..', 'app', 'tools', 'entry-studio', 'tools');
const { readSdbRecordsAuto } = require(path.join(TOOLS, 'sdb-read.js'));
const { appendSdbStrings } = require(path.join(TOOLS, 'append_2k26_sdb_string.js'));

const MAX_ID = 0xffffffff;

function load(input) {
  const buffer = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const parsed = readSdbRecordsAuto(buffer);
  return { buffer, records: parsed.records.map((record) => ({ id: record.id >>> 0, text: record.text })), provider: Buffer.isBuffer(input) ? null : path.resolve(input) };
}

function allocateId(records, options = {}) {
  const used = new Set((records || []).map((record) => record.id >>> 0));
  let next = Number.isInteger(options.start) ? options.start >>> 0 : 0;
  if (!Number.isInteger(options.start)) {
    next = (records || []).reduce((max, record) => Math.max(max, record.id >>> 0), 0) + 1;
  }
  const max = Number.isInteger(options.max) ? options.max >>> 0 : MAX_ID;
  while (next <= max && used.has(next)) next += 1;
  if (next > max) throw new Error('The SDB id space is exhausted.');
  return next >>> 0;
}

function assertSingleProvider(providers) {
  const list = (Array.isArray(providers) ? providers : []).map((item) => String(item || '').trim()).filter(Boolean);
  const unique = [...new Set(list.map((item) => path.resolve(item).toLowerCase()))];
  if (unique.length > 1) {
    throw new Error('Conflicting shared SDB providers: ' + list.join(', ') + '. Only one Sdb/ENG.sdb may be used.');
  }
  if (!unique.length) throw new Error('No shared SDB provider was supplied.');
  return list[0];
}

function upsert(buffer, request = {}) {
  const source = Buffer.isBuffer(buffer) ? buffer : fs.readFileSync(buffer);
  const before = readSdbRecordsAuto(source).records.map((record) => ({ id: record.id >>> 0, text: record.text }));
  const byId = new Map(before.map((record) => [record.id >>> 0, record.text]));
  const name = request.name === undefined ? null : String(request.name).trim();
  const text = String(request.text === undefined ? name : request.text).trim();
  if (!text) throw new Error('The SDB name must be a non-empty string.');
  if (name) {
    const duplicate = before.find((record) => String(record.text).trim() === name);
    if (duplicate) return { buffer: source, id: duplicate.id >>> 0, text: duplicate.text, appended: false, deduped: true, records: before.length };
  }
  let id;
  if (Number.isInteger(request.id)) {
    id = request.id >>> 0;
    if (!byId.has(id)) throw new Error('Cannot edit missing SDB id ' + id + '.');
    if (byId.get(id) === text) return { buffer: source, id, text, appended: false, deduped: false, records: before.length };
  } else {
    id = allocateId(before, request);
  }
  const result = appendSdbStrings(source, [{ id, text }], { replace: Boolean(request.replace) || Number.isInteger(request.id) });
  const after = readSdbRecordsAuto(result.buffer).records.map((record) => ({ id: record.id >>> 0, text: record.text }));
  const afterById = new Map(after.map((record) => [record.id >>> 0, record.text]));
  for (const record of before) {
    if (record.id === id && Number.isInteger(request.id)) continue;
    if (afterById.get(record.id) !== record.text) throw new Error('Existing SDB record changed during write: ' + record.id);
  }
  if (afterById.get(id) !== text) throw new Error('The SDB write did not verify: ' + id);
  if (after.length !== before.length + (byId.has(id) ? 0 : 1)) throw new Error('The SDB record count changed unexpectedly.');
  return { buffer: result.buffer, id, text, appended: !byId.has(id), deduped: false, records: after.length, stats: result.stats };
}

function appendName(buffer, name) {
  return upsert(buffer, { name: String(name).trim(), text: String(name).trim() });
}

function writeVerified(buffer, outPath) {
  const target = path.resolve(outPath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
  writeBufferAtomic(target, buffer, {
    verify: (staged) => {
      if (staged.length !== buffer.length) throw new Error('The SDB write did not read back at full length.');
    }
  });
  const reopened = load(target);
  return { path: target, sha256, records: reopened.records.length };
}

function prepareSharedSdbBuffer(sourceBuffer, names) {
  const before = readSdbRecordsAuto(sourceBuffer).records;
  let buffer = sourceBuffer;
  const nameIds = {};
  const stats = { appended: 0, replaced: 0, skipped: 0, records: before.length };
  const requested = [];
  for (const name of names) {
    const text = 'AF- ' + String(name || '').trim();
    if (!text || text === 'AF- ') continue;
    const existing = readSdbRecordsAuto(buffer).records.find((record) => record.text === text);
    if (existing) {
      nameIds[text] = existing.id >>> 0;
      stats.skipped += 1;
      continue;
    }
    const result = upsert(buffer, { name: text, text });
    buffer = result.buffer;
    nameIds[text] = result.id;
    requested.push({ id: result.id, text });
    stats.appended += result.appended ? 1 : 0;
  }
  if (!Object.keys(nameIds).length) throw new Error('No AF- display names were requested.');
  const after = readSdbRecordsAuto(buffer).records;
  const afterById = new Map(after.map((record) => [record.id >>> 0, record.text]));
  for (const record of before) {
    if (afterById.get(record.id >>> 0) !== record.text) throw new Error('Existing SDB record changed during append: ' + record.id);
  }
  for (const entry of requested) {
    if (afterById.get(entry.id >>> 0) !== entry.text) throw new Error('The AF- SDB string did not verify: ' + entry.text);
  }
  stats.records = after.length;
  return { buffer, nameIds, stats, beforeCount: before.length, afterCount: after.length };
}

// ---------------------------------------------------------------------------
// Shared-workspace setting API (kept for main.js / team-editor IPC).
// The library functions above own SDB bytes; this factory owns the remembered
// ModsGoHere location. Both have lived in this filename and both are required by
// the app, so the module exports both rather than dropping one contract.
// ---------------------------------------------------------------------------
function createSharedSdbService({ userDataDir } = {}) {
  if (!userDataDir) throw new Error('userDataDir is required for the shared SDB setting.');
  const configFile = path.join(userDataDir, 'shared-sdb-workspace.json');

  function readModsGoHere() {
    try {
      const value = JSON.parse(fs.readFileSync(configFile, 'utf8')).modsGoHere;
      return typeof value === 'string' && value.trim() ? path.resolve(value) : '';
    } catch (_error) { return ''; }
  }

  function resolveModsGoHere(selectedPath) {
    const selected = path.resolve(String(selectedPath || ''));
    if (!selectedPath || !fs.existsSync(selected)) throw new Error('Choose an existing ModsGoHere folder or its project folder.');
    const selectedStat = fs.lstatSync(selected);
    if (!selectedStat.isDirectory() || selectedStat.isSymbolicLink()) throw new Error('The shared ModsGoHere location must be a regular folder.');
    if (path.basename(selected).toLowerCase() === 'modsgohere') return selected;
    const nested = path.join(selected, 'ModsGoHere');
    if (fs.existsSync(nested)) {
      const nestedStat = fs.lstatSync(nested);
      if (!nestedStat.isDirectory() || nestedStat.isSymbolicLink()) throw new Error('The project ModsGoHere path must be a regular folder.');
      return nested;
    }
    throw new Error('Select the ModsGoHere folder itself or its project folder containing ModsGoHere.');
  }

  function setModsGoHere(selectedPath) {
    const modsGoHere = resolveModsGoHere(selectedPath);
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.writeFileSync(configFile, JSON.stringify({ schema: 'auroraforge-shared-sdb-workspace/v1', modsGoHere }, null, 2) + '\n', 'utf8');
    return getState();
  }

  function getEngSdbPath({ required = true } = {}) {
    const root = readModsGoHere();
    if (!root || !fs.existsSync(root) || !fs.lstatSync(root).isDirectory() || fs.lstatSync(root).isSymbolicLink()) {
      if (required) throw new Error('Choose the shared ModsGoHere folder before editing English names.');
      return '';
    }
    const file = path.join(root, 'Sdb', 'ENG.sdb');
    if (!fs.existsSync(file)) {
      if (required) throw new Error('The shared English SDB is missing. Add a valid file at ' + file + ' before editing names.');
      return file;
    }
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('ModsGoHere/Sdb/ENG.sdb must be a regular file, not a link.');
    return file;
  }

  function getState() {
    const modsGoHere = readModsGoHere();
    const engSdb = getEngSdbPath({ required: false });
    return { configured: Boolean(modsGoHere && fs.existsSync(modsGoHere)), modsGoHere, engSdb, exists: Boolean(engSdb && fs.existsSync(engSdb)) };
  }

  return { getEngSdbPath, getState, readModsGoHere, resolveModsGoHere, setModsGoHere };
}

module.exports = {
  MAX_ID,
  load,
  allocateId,
  assertSingleProvider,
  upsert,
  appendName,
  writeVerified,
  prepareSharedSdbBuffer,
  createSharedSdbService,
  SCHEMA_LIBRARY: {
    root: 'C:\\nt100-codebasemain\\.local\\addons-analysis\\meta2-release-build\\schemas',
    wwe2k26Group: 'group-4',
    expectedTotal: 610,
    expectedWwe2k26: 190,
    particleFallback: 'group-3/Part_ParticleSet_WWE2K25.fbs'
  }
};
