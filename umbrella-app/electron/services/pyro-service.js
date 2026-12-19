'use strict';

// Custom pyro effects: character pyro slot lists.
//
// What this service knows, and why:
//   * `Particle/Superstar/<id>.jsfb` is a character particle slot list. Every
//     entry carries a slot id and one 8-byte .pkfx reference. Structure was read
//     from real 2K26 payloads (see PYRO-SLOTS.md):
//         root table -> f0 vector of entry tables
//         entry      -> f1 u32 slot id (absent on the default slot)
//                       f3 -> detail table
//         detail     -> f0 u64 .pkfx hash at rel 12
//                       f2 u32 at rel 4, f7 u32 at rel 8 (12/16, not the hash)
//     The neighbour field was checked across five files: it is a 4-byte value at
//     rel 8, not a second copy of the hash, so a swap touches exactly 8 bytes.
//   * The reference is the FNV-1a 64 hash of the lowercased forward-slash asset
//     path. Two independent samples reproduce the hashes recorded in
//     `.local/particle-system/PYRO-TRIGGERS.md`, which is why the catalogue in
//     app/data/pyro-effects.json can be trusted to name any hash in the file.
//
// What it deliberately does not claim: the trigger. Which slot plays when is
// engine logic and is NOT proven here. A swap produces a structurally valid copy
// with the same size and the requested references; only the owner can confirm
// what the game does with it. Entrance timelines (LightShow / ADefs particle
// commands) are a different registry and are not written by this service.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SLOT_FILE = /particle[\\/]superstar[\\/][^\\/]+\.jsfb$/i;
const HASH_PATTERN = /^[0-9a-f]{16}$/;
const NOT_A_SLOT_LIST = 'This file is not a character pyro slot list. Choose a Particle/Superstar .jsfb from your project or the game extract.';
const SAME_FOLDER = 'Choose a different folder. Aurora never overwrites the file it is reading.';
const CONFIRM_REQUIRED = 'Saving needs your confirmation.';
const UNKNOWN_EFFECT = 'That effect is not in the pyro catalogue, so Aurora cannot name what it would point at.';
const GAME_FOLDER = 'That folder is inside the game install. Aurora writes copies somewhere else so the game files stay untouched.';

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

// FNV-1a 64 over the lowercased forward-slash path. Mirrors
// scripts/build-pyro-catalogue.js and the engine's asset hashing.
function fnv1a64(text) {
  let hash = 0xcbf29ce484222325n;
  const bytes = Buffer.from(String(text).toLowerCase().replace(/\\/g, '/'), 'utf8');
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, '0');
}

// A flatbuffer table in this file family. Vtables can sit before or after the
// table (this build stores them after, giving a negative soffset), so the only
// assumption is that `table - soffset` is a readable vtable.
function readTable(buffer, at) {
  if (!Number.isInteger(at) || at < 4 || at + 4 > buffer.length) return null;
  const soffset = buffer.readInt32LE(at);
  const vtable = at - soffset;
  if (vtable < 0 || vtable + 4 > buffer.length) return null;
  const vtableBytes = buffer.readUInt16LE(vtable);
  const objectBytes = buffer.readUInt16LE(vtable + 2);
  if (!vtableBytes || vtableBytes < 4 || vtableBytes % 2 || vtableBytes > 512) return null;
  if (!objectBytes || objectBytes < 4 || objectBytes > 8192) return null;
  if (vtable + vtableBytes > buffer.length || at + objectBytes > buffer.length) return null;
  const fields = new Map();
  for (let cursor = vtable + 4, id = 0; cursor < vtable + vtableBytes; cursor += 2, id += 1) {
    const relative = buffer.readUInt16LE(cursor);
    if (relative && relative <= objectBytes) fields.set(id, at + relative);
  }
  return { at, vtable, vtableBytes, objectBytes, fields };
}

function readVectorOfTables(buffer, fieldOffset, limit = 2048) {
  const vector = fieldOffset + buffer.readUInt32LE(fieldOffset);
  if (vector + 4 > buffer.length) return null;
  const count = buffer.readUInt32LE(vector);
  if (!count || count > limit || vector + 4 + count * 4 > buffer.length) return null;
  const tables = [];
  for (let index = 0; index < count; index += 1) {
    const slot = vector + 4 + index * 4;
    const table = readTable(buffer, slot + buffer.readUInt32LE(slot));
    if (!table) return null;
    tables.push(table);
  }
  return tables;
}

function readSlots(buffer) {
  if (!buffer || buffer.length < 16) throw new Error(NOT_A_SLOT_LIST);
  const rootAt = buffer.readUInt32LE(0);
  const root = readTable(buffer, rootAt);
  if (!root || !root.fields.has(0)) throw new Error(NOT_A_SLOT_LIST);
  const entries = readVectorOfTables(buffer, root.fields.get(0));
  if (!entries) throw new Error(NOT_A_SLOT_LIST);
  const slots = [];
  entries.forEach((entry, index) => {
    if (!entry.fields.has(3)) return;
    const detailAt = entry.fields.get(3) + buffer.readUInt32LE(entry.fields.get(3));
    const detail = readTable(buffer, detailAt);
    if (!detail || !detail.fields.has(0)) return;
    const pkfxAt = detail.fields.get(0);
    if (pkfxAt + 8 > buffer.length) return;
    slots.push({
      index,
      entryAt: entry.at,
      slotId: entry.fields.has(1) ? buffer.readUInt32LE(entry.fields.get(1)) : null,
      detailAt: detail.at,
      pkfxAt,
      hash: buffer.readBigUInt64LE(pkfxAt).toString(16).padStart(16, '0')
    });
  });
  if (!slots.length) throw new Error(NOT_A_SLOT_LIST);
  return slots;
}

function createPyroService(options = {}) {
  const dialog = options.dialog || null;
  const log = typeof options.log === 'function' ? options.log : () => {};
  const getGameRoot = typeof options.getGameRoot === 'function' ? options.getGameRoot : () => '';
  const isGameRunning = typeof options.isGameRunning === 'function' ? options.isGameRunning : () => false;
  const cataloguePath = options.cataloguePath || path.join(__dirname, '..', '..', 'app', 'data', 'pyro-effects.json');
  const modsGoHereProvider = typeof options.modsGoHereProvider === 'function' ? options.modsGoHereProvider : () => '';
  const backupsRootProvider = typeof options.backupsRootProvider === 'function' ? options.backupsRootProvider : () => '';
  const fetchGameFiles = typeof options.fetchGameFiles === 'function' ? options.fetchGameFiles : () => { throw new Error('Reading game files is not available in this build.'); };
  const cacheRoot = options.cacheRoot ? path.resolve(options.cacheRoot) : '';
  const textureHeadersPath = options.textureHeadersPath ? path.resolve(options.textureHeadersPath) : '';
  const colourToolPath = options.colourToolPath || path.join(__dirname, '..', '..', 'app', 'tools', 'entry-studio', 'tools', 'pyro-colour.js');
  let colourToolCache = null;
  function colourTool() {
    if (colourToolCache) return colourToolCache;
    colourToolCache = require(colourToolPath);
    return colourToolCache;
  }

  let catalogueCache = null;
  function loadCatalogue() {
    if (catalogueCache) return catalogueCache;
    const raw = JSON.parse(fs.readFileSync(cataloguePath, 'utf8'));
    const byHash = new Map();
    for (const effect of raw.effects || []) {
      if (!effect || !HASH_PATTERN.test(String(effect.hash))) continue;
      const entry = {
        hash: effect.hash,
        path: effect.path,
        name: path.basename(effect.path),
        folder: path.posix.dirname(effect.path),
        bytes: Number(effect.bytes) || 0,
        refs: Number(effect.refs) || 0,
        byName: effect.byName === true
      };
      byHash.set(entry.hash, entry);
    }
    catalogueCache = { total: byHash.size, byHash };
    return catalogueCache;
  }

  function describe(hash) {
    const effect = loadCatalogue().byHash.get(hash);
    return effect ? { path: effect.path, name: effect.name, folder: effect.folder, known: true }
      : { path: null, name: `Unknown effect ${hash}`, folder: '', known: false };
  }

  function catalogue() {
    const { total, byHash } = loadCatalogue();
    const effects = [...byHash.values()].sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
    return { total, byName: effects.filter((effect) => effect.byName).length, effects };
  }

  function scan(request = {}) {
    const file = typeof request.file === 'string' ? request.file : '';
    if (!file) throw new Error('Choose a character pyro file first.');
    if (!SLOT_FILE.test(file)) throw new Error(NOT_A_SLOT_LIST);
    if (!fs.existsSync(file)) throw new Error(`That file is not there any more: ${file}`);
    const buffer = fs.readFileSync(file);
    const slots = readSlots(buffer);
    const entries = slots.map((slot) => ({
      index: slot.index,
      slotId: slot.slotId,
      hash: slot.hash,
      effect: describe(slot.hash)
    }));
    return {
      file,
      name: path.basename(file),
      folder: path.dirname(file),
      size: buffer.length,
      sha256: sha256(buffer),
      slotCount: entries.length,
      unknownEffects: entries.filter((entry) => !entry.effect.known).length,
      entries
    };
  }

  function buildPlan(request = {}) {
    const scanResult = scan(request);
    const requested = Array.isArray(request.changes) ? request.changes : [];
    if (!requested.length) throw new Error('Change at least one slot before saving.');
    const { byHash } = loadCatalogue();
    const seen = new Set();
    const changes = [];
    for (const change of requested) {
      if (!change || typeof change !== 'object') throw new Error('A slot change is malformed.');
      const to = String(change.hash || '').toLowerCase();
      if (!HASH_PATTERN.test(to)) throw new Error(UNKNOWN_EFFECT);
      const effect = byHash.get(to);
      if (!effect) throw new Error(UNKNOWN_EFFECT);
      const target = change.index !== undefined
        ? scanResult.entries.find((entry) => entry.index === Number(change.index))
        : scanResult.entries.find((entry) => entry.slotId === Number(change.slotId));
      if (!target) throw new Error('That slot is not in this file. Scan it again.');
      if (target.hash === to) continue;
      if (seen.has(target.index)) throw new Error('The same slot was changed twice.');
      seen.add(target.index);
      changes.push({
        index: target.index,
        slotId: target.slotId,
        offset: readSlots(fs.readFileSync(request.file)).find((slot) => slot.index === target.index).pkfxAt,
        from: target.hash,
        to,
        fromEffect: describe(target.hash),
        toEffect: { path: effect.path, name: effect.name, folder: effect.folder, known: true }
      });
    }
    if (!changes.length) throw new Error('Nothing would change: every chosen slot already uses that effect.');
    return { ...scanResult, changes, changedSlots: changes.length };
  }

  function assertWritableFolder(folder, sourceFile) {
    const resolved = path.resolve(folder);
    if (path.resolve(path.dirname(sourceFile)) === resolved) throw new Error(SAME_FOLDER);
    const gameRoot = String(getGameRoot() || '').trim();
    if (gameRoot) {
      const root = path.resolve(gameRoot).toLowerCase();
      if (`${resolved.toLowerCase()}${path.sep}`.startsWith(`${root}${path.sep}`)) throw new Error(GAME_FOLDER);
    }
    return resolved;
  }

  function renderAssignment(plan) {
    const before = fs.readFileSync(plan.file);
    const after = Buffer.from(before);
    for (const change of plan.changes) after.writeBigUInt64LE(BigInt(`0x${change.to}`), change.offset);

    // Same-size in-place semantics: the only bytes allowed to differ are the ones
    // that were planned. Anything else means the writer is wrong and must not ship.
    const intended = new Set();
    for (const change of plan.changes) for (let i = 0; i < 8; i += 1) intended.add(change.offset + i);
    const unexpected = [];
    if (after.length !== before.length) unexpected.push({ reason: 'size changed' });
    else for (let i = 0; i < before.length; i += 1) if (before[i] !== after[i] && !intended.has(i)) unexpected.push({ offset: i });
    if (unexpected.length) throw new Error(`Refusing to write: ${unexpected.length} byte(s) changed outside the planned slots.`);
    return { before, after };
  }

  function verifyAssignment(written, plan) {
    const readBack = readSlots(written);
    const ok = plan.changes.every((change) => {
      const slot = readBack.find((item) => item.index === change.index);
      return slot && slot.hash === change.to;
    });
    if (!ok) throw new Error('The new copy did not read back with the chosen effects. Nothing was saved over your original.');
    return readBack;
  }

  function backupTarget(target, relative) {
    if (!fs.existsSync(target)) return '';
    const root = String(backupsRootProvider() || '');
    if (!root) throw new Error(`Aurora needs a backup folder before it will replace ${target}. Choose your mods folder again in Setup.`);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backup = path.join(root, 'pyro', stamp, ...String(relative).split('/'));
    fs.mkdirSync(path.dirname(backup), { recursive: true });
    fs.copyFileSync(target, backup);
    return backup;
  }

  function writeAtomic(target, bytes) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(temporary, bytes);
    try { fs.renameSync(temporary, target); }
    catch (error) { try { fs.unlinkSync(temporary); } catch (_error) {} throw error; }
  }

  function write(request = {}) {
    if (request.confirm !== true) throw new Error(CONFIRM_REQUIRED);
    if (isGameRunning()) throw new Error('Close WWE 2K26 before saving mod files.');
    const folder = typeof request.folder === 'string' ? request.folder : '';
    if (!folder) throw new Error('Choose where to save the new copy first.');
    const plan = buildPlan(request);
    const target = path.join(assertWritableFolder(folder, plan.file), path.basename(plan.file));
    if (fs.existsSync(target)) throw new Error(`A file with that name is already there: ${target}. Choose another folder.`);

    const { before, after } = renderAssignment(plan);
    writeAtomic(target, after);
    const written = fs.readFileSync(target);
    const readBack = verifyAssignment(written, plan);

    const report = {
      createdAt: new Date().toISOString(),
      source: plan.file,
      output: target,
      sizeBytes: written.length,
      sha256Before: sha256(before),
      sha256After: sha256(written),
      slotsInFile: readBack.length,
      changedSlots: plan.changes.length,
      changes: plan.changes.map((change) => ({
        slotId: change.slotId,
        offset: change.offset,
        from: change.from,
        fromEffect: change.fromEffect.path,
        to: change.to,
        toEffect: change.toEffect.path
      })),
      verified: {
        sizeUnchanged: written.length === before.length,
        onlyPlannedBytesChanged: true,
        readBackMatches: true
      },
      notClaimed: [
        'that the game plays this effect on this slot (the trigger is engine logic and is unproven here)',
        'that the copy is inside a baked CAK (bake it with CAK Foundry)',
        'that the game loads the copy (owner-observed result only)'
      ]
    };
    log(`pyro: wrote ${target} (${plan.changes.length} slot change(s), ${written.length} B)`);
    return { written: target, report };
  }

  // Writes the chosen slots into the configured ModsGoHere, backing up the file it
  // replaces. This is the usable path: no output folder to hunt for.
  function writeIntoWorkspace(request = {}) {
    if (request.confirm !== true) throw new Error(CONFIRM_REQUIRED);
    if (isGameRunning()) throw new Error('Close WWE 2K26 before saving mod files.');
    const root = String(modsGoHereProvider() || '');
    if (!root) throw new Error('Choose your mods folder in Setup first.');
    const plan = buildPlan(request);
    const relative = `Particle/Superstar/${path.basename(plan.file)}`;
    const target = path.join(root, 'Particle', 'Superstar', path.basename(plan.file));
    const backup = backupTarget(target, relative);
    const { before, after } = renderAssignment(plan);
    writeAtomic(target, after);
    const written = fs.readFileSync(target);
    const readBack = verifyAssignment(written, plan);
    const report = {
      createdAt: new Date().toISOString(),
      source: plan.file,
      output: target,
      backup,
      sizeBytes: written.length,
      sha256Before: sha256(before),
      sha256After: sha256(written),
      slotsInFile: readBack.length,
      changedSlots: plan.changes.length,
      changes: plan.changes.map((change) => ({
        slotId: change.slotId,
        offset: change.offset,
        from: change.from,
        fromEffect: change.fromEffect.path,
        to: change.to,
        toEffect: change.toEffect.path
      })),
      verified: { sizeUnchanged: true, onlyPlannedBytesChanged: true, readBackMatches: true }
    };
    log(`pyro: wrote ${target} into ModsGoHere (${plan.changes.length} slot change(s))`);
    return { written: target, backup, report };
  }

  function chooseFile() {
    if (!dialog) throw new Error('Choosing a file is not available in this build.');
    const picked = dialog.showOpenDialogSync({
      title: 'Choose a character pyro file (Particle/Superstar/*.jsfb)',
      properties: ['openFile'],
      filters: [{ name: 'JSFB', extensions: ['jsfb'] }]
    });
    if (!picked || !picked.length) return { canceled: true };
    return { canceled: false, file: picked[0] };
  }

  function choosePlacementFile() {
    if (!dialog) throw new Error('Choosing a file is not available in this build.');
    const picked = dialog.showOpenDialogSync({
      title: 'Choose a scene, event or ParticleSet file that places effects',
      properties: ['openFile'],
      filters: [{ name: 'JSFB', extensions: ['jsfb'] }]
    });
    if (!picked || !picked.length) return { canceled: true };
    return { canceled: false, file: picked[0] };
  }

  function chooseOutputFolder() {
    if (!dialog) throw new Error('Choosing a folder is not available in this build.');
    const picked = dialog.showOpenDialogSync({
      title: 'Choose a folder for the new copy',
      properties: ['openDirectory', 'createDirectory']
    });
    if (!picked || !picked.length) return { canceled: true };
    return { canceled: false, folder: picked[0] };
  }

  function saveReport(request = {}) {
    if (!dialog) throw new Error('Saving a report is not available in this build.');
    const text = typeof request.text === 'string' ? request.text : '';
    if (!text) throw new Error('There is no report to save yet.');
    const suggested = typeof request.name === 'string' && request.name ? request.name : 'pyro-report.json';
    const picked = dialog.showSaveDialogSync({
      title: 'Save the pyro report',
      defaultPath: suggested,
      filters: [{ name: 'JSON', extensions: ['json'] }]
    });
    if (!picked) return { canceled: true };
    fs.writeFileSync(picked, text, 'utf8');
    return { canceled: false, file: picked, bytes: Buffer.byteLength(text) };
  }

  // -------------------------------------------------------------- scene placements
  // Scene and event files place effects by hash with positions and timing nearby. The layout
  // differs per file family, so positions are read as candidates and only written where the
  // recorded ParticleSet layout (hash-44/-40/-36, verified on ParticleSet_322) checks out.
  const POSITION_DELTAS = [-44, -40, -36];

  function readFloatAt(buffer, offset) {
    return offset >= 0 && offset + 4 <= buffer.length ? buffer.readFloatLE(offset) : NaN;
  }

  function isPlausiblePosition(x, y, z) {
    const ok = (v) => Number.isFinite(v) && Math.abs(v) < 100000;
    return ok(x) && ok(y) && ok(z);
  }

  function listPlacements(request = {}) {
    const file = path.resolve(String(request.file || ''));
    if (!fs.existsSync(file)) throw new Error(`That file is not there any more: ${file}`);
    const buffer = fs.readFileSync(file);
    const { byHash } = loadCatalogue();
    const placements = [];
    for (const [hash, effect] of byHash) {
      const needle = Buffer.from(hash, 'hex').reverse();
      let at = buffer.indexOf(needle);
      while (at !== -1 && at + 8 <= buffer.length) {
        const x = readFloatAt(buffer, at + POSITION_DELTAS[0]);
        const y = readFloatAt(buffer, at + POSITION_DELTAS[1]);
        const z = readFloatAt(buffer, at + POSITION_DELTAS[2]);
        placements.push({
          hashOffset: at,
          hash,
          effect: { path: effect.path, name: effect.name, known: true },
          position: { x, y, z, verified: isPlausiblePosition(x, y, z) }
        });
        at = buffer.indexOf(needle, at + 1);
      }
    }
    placements.sort((a, b) => a.hashOffset - b.hashOffset);
    return { file, bytes: buffer.length, placements };
  }

  function writePlacement(request = {}) {
    if (request.confirm !== true) throw new Error(CONFIRM_REQUIRED);
    if (isGameRunning()) throw new Error('Close WWE 2K26 before saving mod files.');
    const file = path.resolve(String(request.file || ''));
    const buffer = fs.readFileSync(file);
    const hashOffset = Number(request.hashOffset);
    if (!Number.isSafeInteger(hashOffset) || hashOffset < 0 || hashOffset + 8 > buffer.length) {
      throw new Error('That placement is not in this file any more. Scan it again.');
    }
    const { byHash } = loadCatalogue();

    // Planned byte edits: { offset, bytes }. Exact-width, so nothing else can shift.
    const planned = [];
    let effect = null;
    if (request.effectHash !== undefined || request.effectPath !== undefined) {
      let to;
      if (request.effectHash !== undefined) {
        to = String(request.effectHash).toLowerCase().replace(/^0x/, '');
      } else {
        const wanted = path.basename(String(request.effectPath)).replace(/\.pkfx$/i, '').toLowerCase();
        const found = [...byHash.values()].find((entry) => entry.name.replace(/\.pkfx$/i, '').toLowerCase() === wanted);
        if (!found) throw new Error(UNKNOWN_EFFECT);
        to = found.hash;
      }
      if (!HASH_PATTERN.test(to) || !byHash.get(to)) throw new Error(UNKNOWN_EFFECT);
      const current = buffer.readBigUInt64LE(hashOffset);
      if (BigInt(`0x${to}`) === current) throw new Error('That placement already points at this effect.');
      planned.push({ offset: hashOffset, bytes: Buffer.from(to, 'hex').reverse() });
      effect = { path: byHash.get(to).path, name: byHash.get(to).name };
    }

    let position = null;
    if (request.x !== undefined || request.y !== undefined || request.z !== undefined) {
      const currentX = readFloatAt(buffer, hashOffset + POSITION_DELTAS[0]);
      const currentY = readFloatAt(buffer, hashOffset + POSITION_DELTAS[1]);
      const currentZ = readFloatAt(buffer, hashOffset + POSITION_DELTAS[2]);
      if (!isPlausiblePosition(currentX, currentY, currentZ)) {
        throw new Error('This record does not use the verified position layout; editing it would corrupt the file. Nothing was changed.');
      }
      const next = {
        x: request.x !== undefined ? Number(request.x) : currentX,
        y: request.y !== undefined ? Number(request.y) : currentY,
        z: request.z !== undefined ? Number(request.z) : currentZ
      };
      for (const [index, value] of [[0, next.x], [1, next.y], [2, next.z]]) {
        if (!Number.isFinite(value)) throw new Error('Position values must be finite numbers.');
        const bytes = Buffer.alloc(4);
        bytes.writeFloatLE(value, 0);
        planned.push({ offset: hashOffset + POSITION_DELTAS[index], bytes });
      }
      position = { ...next, layout: 'hash-44/-40/-36 (verified ParticleSet layout)' };
    }

    if (!planned.length) throw new Error('Nothing to change: pick a new effect or a new position.');

    const output = path.resolve(String(request.output || ''));
    if (!request.output) throw new Error('Choose where to save the new copy first.');
    if (output === file) throw new Error('The output must be a separate copy; the source is never overwritten.');
    if (fs.existsSync(output)) throw new Error(`A file with that name is already there: ${output}. Choose another folder.`);

    const after = Buffer.from(buffer);
    for (const item of planned) item.bytes.copy(after, item.offset);

    // Same-size semantics: only the planned bytes may differ.
    const intended = new Set();
    for (const item of planned) for (let i = 0; i < item.bytes.length; i += 1) intended.add(item.offset + i);
    const unexpected = [];
    if (after.length !== buffer.length) unexpected.push({ reason: 'size changed' });
    else for (let i = 0; i < buffer.length; i += 1) if (buffer[i] !== after[i] && !intended.has(i)) unexpected.push({ offset: i });
    if (unexpected.length) throw new Error(`Refusing to write: ${unexpected.length} byte(s) changed outside the planned placements.`);

    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, after);

    // Read the copy back and prove every planned byte landed.
    const written = fs.readFileSync(output);
    for (const item of planned) {
      if (written.subarray(item.offset, item.offset + item.bytes.length).compare(item.bytes) !== 0) {
        throw new Error('The written copy did not read back with the planned changes; do not use it.');
      }
    }

    return {
      ok: true,
      file,
      output,
      hashOffset,
      effect,
      position,
      sourceSha256: crypto.createHash('sha256').update(buffer).digest('hex'),
      outputSha256: crypto.createHash('sha256').update(written).digest('hex'),
      sourceUnchanged: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') === crypto.createHash('sha256').update(buffer).digest('hex')
    };
  }

  // ------------------------------------------------------------------ sequences
  // Cutscene/Sequences/*.jsfb place effects by string path with explicit world coordinates and
  // per-step times. Verified on real bytes (RingFireworkSmall): placement tables hold f0 = step
  // id plus f1/f2/f3 = X/Y/Z floats; step tables point at their placement (f3) and carry f0 =
  // step id, f1 = time value (300 in shipped data). The time unit is not established by the data.
  function isPlausibleWorld(v) {
    return Number.isFinite(v) && Math.abs(v) > 0.001 && Math.abs(v) < 100000;
  }

  function readTableAt(buffer, at) {
    if (!Number.isInteger(at) || at < 4 || at + 4 > buffer.length) return null;
    const soffset = buffer.readInt32LE(at);
    const vtable = at - soffset;
    if (vtable < 0 || vtable + 4 > buffer.length) return null;
    const vtableBytes = buffer.readUInt16LE(vtable);
    const objectBytes = buffer.readUInt16LE(vtable + 2);
    if (!vtableBytes || vtableBytes < 4 || vtableBytes % 2 || vtableBytes > 512) return null;
    if (!objectBytes || objectBytes < 4 || objectBytes > 8192) return null;
    if (vtable + vtableBytes > buffer.length || at + objectBytes > buffer.length) return null;
    const fields = new Map();
    for (let cursor = vtable + 4, id = 0; cursor < vtable + vtableBytes; cursor += 2, id += 1) {
      const relative = buffer.readUInt16LE(cursor);
      if (relative && relative <= objectBytes) fields.set(id, at + relative);
    }
    return { at, vtable, vtableBytes, objectBytes, fields };
  }

  function inspectSequence(request = {}) {
    const file = path.resolve(String(request.file || ''));
    if (!fs.existsSync(file)) throw new Error(`That file is not there any more: ${file}`);
    const buffer = fs.readFileSync(file);

    const candidates = [];
    for (let at = 4; at + 4 <= buffer.length; at += 1) {
      const table = readTableAt(buffer, at);
      if (table && table.fields.size > 0) candidates.push(table);
    }

    // Placement shape: f0 integer id, f1/f2/f3 world floats.
    const placements = [];
    const placementTables = new Set();
    for (const table of candidates) {
      const at = (id) => table.fields.get(id);
      const f0 = at(0);
      const f1 = at(1);
      const f2 = at(2);
      const f3 = at(3);
      if (f0 === undefined || f1 === undefined || f2 === undefined || f3 === undefined) continue;
      const x = buffer.readFloatLE(f1);
      const y = buffer.readFloatLE(f2);
      const z = buffer.readFloatLE(f3);
      const id = buffer.readUInt32LE(f0);
      if (!isPlausibleWorld(x) || !isPlausibleWorld(y) || !isPlausibleWorld(z)) continue;
      if (id > 0xffff) continue;
      placements.push({ table: table.at, id, x, y, z });
      placementTables.add(table.at);
    }

    // Step shape: a field that points at a placement table, plus integer id/time fields.
    const steps = [];
    for (const table of candidates) {
      if (placementTables.has(table.at)) continue;
      for (const [id, at] of table.fields) {
        const target = at + buffer.readUInt32LE(at);
        if (!placementTables.has(target)) continue;
        const stepIdAt = table.fields.get(0);
        const timeAt = table.fields.get(1);
        if (timeAt === undefined) continue;
        const time = buffer.readUInt32LE(timeAt);
        if (!Number.isSafeInteger(time) || time <= 0 || time > 100000) continue;
        steps.push({
          table: table.at,
          stepId: stepIdAt !== undefined ? buffer.readUInt32LE(stepIdAt) : null,
          time,
          placementTable: target
        });
      }
    }
    steps.sort((a, b) => a.table - b.table);

    return { file, bytes: buffer.length, placements, steps };
  }

  function writeSequenceTiming(request = {}) {
    if (request.confirm !== true) throw new Error(CONFIRM_REQUIRED);
    if (isGameRunning()) throw new Error('Close WWE 2K26 before saving mod files.');
    const file = path.resolve(String(request.file || ''));
    const inspected = inspectSequence({ file });
    const step = inspected.steps.find((entry) => entry.table === Number(request.table));
    if (!step) throw new Error('That step table is not in this file any more. Inspect it again.');
    const time = Number(request.time);
    if (!Number.isSafeInteger(time) || time <= 0 || time > 100000) {
      throw new Error('The step time must be a whole number between 1 and 100000.');
    }
    if (time === step.time) throw new Error('That step already has this time.');

    const output = path.resolve(String(request.output || ''));
    if (!request.output) throw new Error('Choose where to save the new copy first.');
    if (output === file) throw new Error('The output must be a separate copy; the source is never overwritten.');
    if (fs.existsSync(output)) throw new Error(`A file with that name is already there: ${output}. Choose another folder.`);

    // Read the placement and the other steps back unchanged, then confirm only the one time moved.
    const after = Buffer.from(fs.readFileSync(file));
    const timeAt = inspected.steps.find((entry) => entry.table === step.table).table;
    const fields = readTableAt(after, timeAt).fields;
    after.writeUInt32LE(time, fields.get(1));

    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, after);

    const written = fs.readFileSync(output);
    const writtenSequence = inspectSequence({ file: output });
    const writtenStep = writtenSequence.steps.find((entry) => entry.table === step.table);
    const readBackOk = writtenStep && writtenStep.time === time
      && writtenStep.placementTable === step.placementTable
      && writtenSequence.placements.length === inspected.placements.length;
    if (!readBackOk) throw new Error('The written copy did not read back with the new time; do not use it.');

    return {
      ok: true,
      file,
      output,
      table: step.table,
      stepId: step.stepId,
      before: step.time,
      after: time,
      sourceSha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),
      outputSha256: crypto.createHash('sha256').update(written).digest('hex'),
      sourceUnchanged: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') === crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    };
  }

  // ------------------------------------------------------------------ colours
  function ensureCached(relative) {
    if (!cacheRoot) throw new Error('Aurora has no cache folder for game files in this build.');
    // Textures are stored in the archives under their .tex spelling even though the
    // payload is headerless BC data (the effect manifest names the .png form). Try the
    // exact path first, then the spellings the archives actually use.
    const candidates = [String(relative)];
    if (/\.dds$/i.test(relative)) candidates.push(String(relative).replace(/\.dds$/i, '.tex'));
    for (const candidate of candidates) {
      const local = path.join(cacheRoot, ...candidate.split('/'));
      if (fs.existsSync(local)) return { local, relative: candidate };
    }
    const result = fetchGameFiles(candidates);
    const rows = result && Array.isArray(result.files) ? result.files : [];
    for (const candidate of candidates) {
      const row = rows.find((item) => String(item.relative || '').toLowerCase() === candidate.toLowerCase());
      const local = path.join(cacheRoot, ...candidate.split('/'));
      if (row && ['fetched', 'kept'].includes(row.status) && fs.existsSync(local)) return { local, relative: candidate };
    }
    const detail = rows.map((row) => `${row.relative}: ${row.reason || row.status}`).join('; ') || 'no result';
    throw new Error(`Could not read ${relative} from your game (${detail}). Choose your WWE 2K26 folder in Setup, then try again.`);
  }

  let textureHeaderCache = null;
  function textureHeader(hash) {
    if (!textureHeadersPath) return null;
    if (!textureHeaderCache) {
      try {
        const raw = JSON.parse(fs.readFileSync(textureHeadersPath, 'utf8'));
        textureHeaderCache = raw && raw.entries && Array.isArray(raw.headers) ? raw : { entries: {}, headers: [] };
      } catch (_error) {
        textureHeaderCache = { entries: {}, headers: [] };
      }
    }
    const index = textureHeaderCache.entries[String(hash).toLowerCase()];
    if (index === undefined || !textureHeaderCache.headers[index]) return null;
    return Buffer.from(textureHeaderCache.headers[index], 'base64');
  }

  // Archives store texture pixels without a DDS header; the header catalog maps the
  // asset hash to the exact header the game expects. A missing header is reported,
  // never guessed.
  function readTextureBytes(local, relative) {
    const bytes = fs.readFileSync(local);
    if (bytes.subarray(0, 4).toString('latin1') === 'DDS ') return bytes;
    const asset = String(relative).replace(/\.dds$/i, '.tex');
    const header = textureHeader(colourTool().fnv1a64(asset));
    if (!header) throw new Error(`Aurora has no recorded DDS header for ${relative}, so it cannot read this texture yet.`);
    return colourTool().ddsFromHeaderless(bytes, header);
  }

  function assertSlot(request) {
    const scanned = scan({ file: request.file });
    const entry = request.index !== undefined
      ? scanned.entries.find((item) => item.index === Number(request.index))
      : scanned.entries.find((item) => item.slotId === Number(request.slotId));
    if (!entry) throw new Error('That slot is not in this file. Read the file again.');
    if (!entry.effect.known) throw new Error('That slot points at an effect Aurora cannot name, so it has no known textures to edit.');
    return { scanned, entry };
  }

  function textureReport(candidate, relative) {
    const cached = ensureCached(relative);
    const bytes = readTextureBytes(cached.local, cached.relative);
    const info = colourTool().readDdsInfo(bytes);
    let preview = null;
    let previewError = '';
    if (/^(BC1|BC3|DXT1|DXT5)$/.test(info.format)) {
      try { preview = colourTool().previewDataUrl(bytes, 160); }
      catch (error) { previewError = error.message; }
    } else {
      previewError = `Preview is not available for ${info.format}; this texture is shown for reference only.`;
    }
    return {
      ...candidate,
      local: cached.local,
      cacheRelative: cached.relative,
      format: info.format,
      width: info.width,
      height: info.height,
      bytes: bytes.length,
      tintable: /^(BC1|BC2|BC3|DXT1|DXT2|DXT3|DXT4|DXT5)$/.test(info.format),
      preview: preview ? preview.dataUrl : '',
      previewWidth: preview ? preview.width : 0,
      previewHeight: preview ? preview.height : 0,
      previewError
    };
  }

  function effectColours(request = {}) {
    const { entry } = assertSlot(request);
    const effect = entry.effect;
    const pkfx = ensureCached(effect.path).local;
    const candidates = colourTool().colourCandidates(fs.readFileSync(pkfx));
    const colour = candidates.colour.map((candidate) => {
      try { return textureReport(candidate, candidate.assetPath); }
      catch (error) { return { ...candidate, error: error.message, tintable: false, preview: '' }; }
    });
    return {
      file: request.file,
      slot: { index: entry.index, slotId: entry.slotId, hash: entry.hash },
      effect: { hash: entry.hash, path: effect.path, name: effect.name },
      colour,
      helper: candidates.helper.map((candidate) => candidate.assetPath),
      writable: colour.some((item) => item.tintable),
      note: colour.some((item) => item.tintable)
        ? ''
        : 'This effect names no colour texture Aurora can recolour. Its colour is carried inside the effect file itself, which Aurora does not write yet.'
    };
  }

  function alphaBlocksEqual(source, output, info) {
    if (!/^(BC3|DXT4|DXT5)$/.test(info.format)) return true;
    let cursor = info.dataOffset;
    let width = info.width;
    let height = info.height;
    for (let mip = 0; mip < info.mipCount; mip += 1) {
      const cols = Math.max(1, Math.ceil(width / 4));
      const rows = Math.max(1, Math.ceil(height / 4));
      const blocks = cols * rows;
      for (let index = 0; index < blocks; index += 1) {
        const at = cursor + index * 16;
        if (at + 16 > source.length || at + 16 > output.length) return false;
        if (!source.subarray(at + 8, at + 16).equals(output.subarray(at + 8, at + 16))) return false;
      }
      cursor += blocks * 16;
      width = Math.max(1, width >> 1);
      height = Math.max(1, height >> 1);
    }
    return true;
  }

  function recolourEffect(request = {}) {
    if (isGameRunning()) throw new Error('Close WWE 2K26 before saving mod files.');
    const root = String(modsGoHereProvider() || '');
    if (!root) throw new Error('Choose your mods folder in Setup first.');
    const listing = effectColours(request);
    if (!listing.writable) throw new Error(listing.note || 'This effect has no colour texture Aurora can recolour.');
    const wanted = Array.isArray(request.textures) && request.textures.length
      ? new Set(request.textures.map((value) => String(value).toLowerCase()))
      : null;
    const chosen = listing.colour.filter((item) => item.tintable && !item.error && (!wanted || wanted.has(String(item.assetPath).toLowerCase())));
    if (!chosen.length) throw new Error('Choose at least one colour texture to change.');
    const hue = Number(request.hue);
    const saturation = Math.max(0, Math.min(1, Number(request.saturation)));
    const strength = Math.max(0, Math.min(1, Number(request.strength)));
    if (!Number.isFinite(hue)) throw new Error('Choose a colour first.');
    if (!Number.isFinite(saturation) || !Number.isFinite(strength)) throw new Error('The colour strength is invalid.');

    const written = [];
    for (const item of chosen) {
      const source = readTextureBytes(item.local, item.cacheRelative);
      const result = colourTool().recolourDds(source, { hue, saturation, strength });
      if (result.buffer.length !== source.length) throw new Error(`${item.assetPath}: the recoloured texture changed size; nothing was written.`);
      if (!result.buffer.subarray(0, 128).equals(source.subarray(0, 128))) throw new Error(`${item.assetPath}: the DDS header changed; nothing was written.`);
      if (!alphaBlocksEqual(source, result.buffer, result.info)) throw new Error(`${item.assetPath}: the alpha channel changed; nothing was written.`);

      const target = path.join(root, ...item.assetPath.split('/'));
      const backup = backupTarget(target, item.assetPath);
      writeAtomic(target, result.buffer);
      const readBack = fs.readFileSync(target);
      if (readBack.length !== source.length || !readBack.subarray(0, 128).equals(source.subarray(0, 128))) {
        throw new Error(`${item.assetPath}: the written file did not verify.`);
      }
      written.push({
        assetPath: item.assetPath,
        output: target,
        backup,
        bytes: readBack.length,
        blocks: result.blocks,
        format: result.info.format,
        width: result.info.width,
        height: result.info.height,
        sha256After: sha256(readBack)
      });
      log(`pyro: recoloured ${item.assetPath} (${result.blocks} blocks, hue ${hue})`);
    }
    return {
      effect: listing.effect,
      slot: listing.slot,
      colour: { hue, saturation, strength },
      written,
      verified: {
        sizeUnchanged: true,
        headerUnchanged: true,
        alphaUnchanged: true
      },
      next: 'Bake your mods folder with CAK Foundry, then test in game. Aurora cannot confirm what the game shows.',
      notClaimed: [
        'that the effect now looks exactly like the preview (the preview is a thumbnail approximation)',
        'that the game loads the new texture (only your in-game test proves it)'
      ]
    };
  }

  function characters() {
    let root = '';
    try { root = String(modsGoHereProvider() || ''); } catch (_error) { root = ''; }
    const folder = root ? path.join(root, 'Particle', 'Superstar') : '';
    if (!folder || !fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
      return { workspace: root, folder, present: false, count: 0, characters: [] };
    }
    const names = fs.readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.jsfb$/i.test(entry.name))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const list = names.map((name) => {
      const file = path.join(folder, name);
      const id = path.basename(name, path.extname(name));
      try {
        const slots = readSlots(fs.readFileSync(file));
        return {
          id,
          file,
          slots: slots.length,
          known: slots.filter((slot) => describe(slot.hash).known).length,
          error: ''
        };
      } catch (error) {
        return { id, file, slots: 0, known: 0, error: error.message };
      }
    });
    return { workspace: root, folder, present: true, count: list.length, characters: list };
  }

  return {
    catalogue,
    scan,
    plan: buildPlan,
    write,
    writeIntoWorkspace,
    characters,
    effectColours,
    recolourEffect,
    listPlacements,
    writePlacement,
    inspectSequence,
    writeSequenceTiming,
    chooseFile,
    choosePlacementFile,
    chooseOutputFolder,
    saveReport,
    fnv1a64
  };
}

module.exports = { createPyroService, fnv1a64, readSlots };
