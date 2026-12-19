'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const TABLES = {
  arena: {
    label: 'Arena slots',
    relativePath: 'Arena/ArenaData.jsfb',
    identifier: 'Aren',
    module: 'append_2k26_arena_entry',
    fn: 'appendArenaEntry',
    params: ['templateId', 'newId'],
    route: 'arenas'
  },
  charmapping: {
    label: 'Character mapping',
    relativePath: 'Characters/CharacterMapping.jsfb',
    identifier: 'Char',
    module: 'append-2k26-character-mapping-entry',
    fn: 'appendCharacterMappingEntry',
    params: ['templateId', 'newId'],
    route: 'wrestler'
  },
  charprofiletable: {
    label: 'Character profile table',
    relativePath: 'Roster/CharProfileTable.jsfb',
    identifier: 'Char',
    module: 'append-2k25-charprofiletable-entry',
    fn: 'appendCharProfileTableEntry',
    params: ['templateCharId', 'newCharId'],
    route: 'details'
  },
  charprofilepro: {
    label: 'Character profile pro',
    relativePath: 'Roster/CharProfilePro.jsfb',
    identifier: 'Char',
    module: 'append-2k25-charprofilepro-entry',
    fn: 'appendCharProfileProEntry',
    params: ['templateCharId', 'newCharId'],
    route: 'details'
  },
  facetextures: {
    label: 'Face textures',
    relativePath: 'Roster/FaceTextures.jsfb',
    identifier: 'Play',
    module: 'append-2k25-face-textures-entry',
    fn: 'appendFaceTexturesEntry',
    params: ['templateId', 'newId'],
    route: 'renders'
  },
  teams: {
    label: 'Teams and stables',
    relativePath: 'Stable/TeamsTable.jsfb',
    identifier: 'Team',
    module: 'append-2k25-teams-entry',
    fn: 'appendTeamsEntry',
    params: ['templateTeamId', 'newTeamId'],
    route: 'teams'
  },
  cammove: {
    label: 'CAM move data',
    relativePath: 'MoveData/CAMMoveData.jsfb',
    identifier: 'CMov',
    module: 'append-2k25-cammove-entry',
    fn: 'appendCAMMoveEntry',
    params: ['templateMotionId', 'newId', 'vsize', 'osize'],
    route: 'movedata'
  },
  charmoveset: {
    label: 'Character moveset',
    relativePath: 'Roster/CharMoveSetDataTable.jsfb',
    identifier: 'Char',
    module: 'moveset-2k26',
    fn: 'replaceMoveset',
    params: ['wrestlerId', 'document'],
    route: 'movesets'
  }
};

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

// Measured 2K26 fixtures start their native roster at 100, and 0xFFFF is the
// unassigned/default sentinel used by the profile and mapping tables. Those
// slots are engine-owned, so slot deletion refuses them unconditionally.
const MIN_NATIVE_WRESTLER_ID = 100;
const UNASSIGNED_WRESTLER_ID = 0xffff;
function protectedWrestlerIdReason(id) {
  if (id < MIN_NATIVE_WRESTLER_ID) return `Wrestler ID ${id} is below the native roster range (measured native IDs start at ${MIN_NATIVE_WRESTLER_ID}) and is a protected/default slot`;
  if (id === UNASSIGNED_WRESTLER_ID) return `Wrestler ID ${id} is the 0xFFFF unassigned/default sentinel and is a protected slot`;
  return '';
}

function createRosterEditorService(options) {
  const appRoot = path.resolve(options.appRoot);
  const bundledToolPath = options.bundledToolPath;

  function firstExisting(candidates) {
    return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || candidates[0];
  }

  function toolsDir() {
    return firstExisting([
      path.join(appRoot, '..', '..', 'animation', 'tools'),
      bundledToolPath('entry-studio', 'tools'),
      bundledToolPath('sl', 'animation', 'tools')
    ]);
  }

  const libCache = new Map();
  function lib() {
    if (!libCache.has('lib')) libCache.set('lib', require(path.join(toolsDir(), 'jsfb-append-lib.js')));
    return libCache.get('lib');
  }

  function tool(name) {
    if (!libCache.has(name)) libCache.set(name, require(path.join(toolsDir(), name)));
    return libCache.get(name);
  }

  function sharedEngSdb(payloadRoot, required = true) {
    if (!options.sharedSdbService) throw new Error('The shared SDB service is unavailable.');
    return options.sharedSdbService.getEngSdbPath({ required });
  }

  function hasRosterTable(folder) {
    return Object.values(TABLES).some((table) => fs.existsSync(path.join(folder, table.relativePath)));
  }

  function resolvePayloadRoot(folder) {
    const chosen = path.resolve(folder);
    if (hasRosterTable(chosen)) {
      return { payloadRoot: chosen, projectRoot: path.dirname(chosen) };
    }
    const nested = path.join(chosen, 'ModsGoHere');
    if (hasRosterTable(nested)) {
      return { payloadRoot: nested, projectRoot: chosen };
    }
    throw new Error('This folder does not contain any supported roster/registration table. Choose a ModsGoHere payload root or its project folder.');
  }

  function vectorFor(buffer, identifier, chain = [0]) {
    const { root } = lib().readHeader(buffer, identifier);
    const vectorOffset = lib().followChain(buffer, root, chain);
    return lib().readVector(buffer, vectorOffset);
  }

  function readCharmappingIds(buffer) {
    const vector = vectorFor(buffer, 'Char');
    const ids = [];
    for (let index = 0; index < vector.count; index += 1) {
      const table = vector.tables[index];
      if (table === null) continue;
      const resolved = lib().tableAt(buffer, table);
      if (!resolved) continue;
      const field = lib().fieldByIndex(resolved, 0);
      if (!field || field.size < 2) continue;
      ids.push(buffer.readUInt16LE(field.at));
    }
    return ids;
  }

  function readArenaIds(buffer) {
    const vector = vectorFor(buffer, 'Aren');
    const ids = [];
    for (let index = 0; index < vector.count; index += 1) {
      const table = vector.tables[index];
      if (table === null) continue;
      const resolved = lib().tableAt(buffer, table);
      if (!resolved) continue;
      const field = lib().fieldByIndex(resolved, 2);
      if (!field || field.size < 2) continue;
      ids.push(buffer.readUInt16LE(field.at));
    }
    return ids;
  }

  function readArenaNameId(buffer, arenaId) {
    const vector = vectorFor(buffer, 'Aren');
    for (let index = 0; index < vector.count; index += 1) {
      const table = vector.tables[index];
      if (table === null) continue;
      const resolved = lib().tableAt(buffer, table);
      if (!resolved) continue;
      const idField = lib().fieldByIndex(resolved, 2);
      const nameField = lib().fieldByIndex(resolved, 0);
      if (!idField || idField.size < 2 || !nameField || nameField.size < 4) continue;
      if (buffer.readUInt16LE(idField.at) === arenaId) return buffer.readUInt32LE(nameField.at) >>> 0;
    }
    return null;
  }

  function locateArenaNameField(buffer, arenaId) {
    const vector = vectorFor(buffer, 'Aren');
    for (let index = 0; index < vector.count; index += 1) {
      const table = vector.tables[index];
      if (table === null) continue;
      const resolved = lib().tableAt(buffer, table);
      if (!resolved) continue;
      const idField = lib().fieldByIndex(resolved, 2);
      const nameField = lib().fieldByIndex(resolved, 0);
      if (!idField || idField.size < 2 || !nameField || nameField.size < 4) continue;
      if (buffer.readUInt16LE(idField.at) === arenaId) {
        return { at: nameField.at, value: buffer.readUInt32LE(nameField.at) >>> 0, tableIndex: index };
      }
    }
    return null;
  }

  // CharProfileTable child field 7 (u32) is the roster display-name SDB id.
  // Cross-checked on the read-only v116 table: all 889 readable profile rows
  // resolve in a native ENG.sdb to the wrestler's menu string (for example
  // wrestler 100 -> 1906255046 -> "THE ROCK", 101 -> 4155270523 ->
  // "\"STONE COLD\" STEVE AUSTIN"). The EntVic workflow reads the same field.
  function readProfileNameRows(buffer) {
    const vector = vectorFor(buffer, 'Char');
    const rows = [];
    for (let index = 0; index < vector.count; index += 1) {
      const table = vector.tables[index];
      if (table === null) continue;
      const resolved = lib().tableAt(buffer, table);
      if (!resolved) continue;
      const idField = lib().fieldByIndex(resolved, 0);
      const childField = lib().fieldByIndex(resolved, 1);
      if (!idField || idField.size < 2 || !childField || childField.size < 4) continue;
      const childAt = childField.at + buffer.readUInt32LE(childField.at);
      const child = lib().tableAt(buffer, childAt);
      if (!child) continue;
      const nameField = lib().fieldByIndex(child, 7);
      if (!nameField || nameField.size < 4) continue;
      rows.push({
        rowIndex: index,
        table,
        childAt,
        childTable: child,
        shape: `${child.osize}:${child.vsize}`,
        nameFieldAt: nameField.at,
        wrestlerId: buffer.readUInt16LE(idField.at),
        nameId: buffer.readUInt32LE(nameField.at) >>> 0
      });
    }
    return rows;
  }

  // Change only the cloned profile row's name-id field (index 7). Every other
  // byte in the profile table must stay identical, and the row must reopen.
  function patchProfileNameId(buffer, wrestlerId, nameId) {
    if (!Number.isInteger(nameId) || nameId < 0 || nameId > 0xffffffff) throw new Error('Profile name ID must fit uint32');
    const rows = readProfileNameRows(buffer);
    const matches = rows.filter((row) => row.wrestlerId === wrestlerId);
    if (matches.length !== 1) throw new Error(`Profile ${wrestlerId} must resolve exactly once; found ${matches.length} rows.`);
    const selected = matches[0];
    if (selected.shape === '92:88') {
      throw new Error('This 2K25-era profile layout has no measured name field (index 7); readable-name writes are unsupported for it.');
    }
    if (rows.some((row) => row !== selected && row.childAt === selected.childAt)) {
      throw new Error('A shared profile child cannot take a distinct name; isolate the cloned profile first.');
    }
    const output = Buffer.from(buffer);
    output.writeUInt32LE(nameId >>> 0, selected.nameFieldAt);
    const allowed = new Set([0, 1, 2, 3].map((offset) => selected.nameFieldAt + offset));
    for (let at = 0; at < buffer.length; at += 1) {
      if (buffer[at] !== output[at] && !allowed.has(at)) throw new Error('Writing the profile name changed unrelated profile bytes.');
    }
    const reopened = readProfileNameRows(output).filter((row) => row.wrestlerId === wrestlerId);
    if (reopened.length !== 1 || reopened[0].nameId !== (nameId >>> 0)) {
      throw new Error(`Profile ${wrestlerId} did not reopen with name ID ${nameId >>> 0}.`);
    }
    return { buffer: output, fieldIndex: 7, at: selected.nameFieldAt, previousNameId: selected.nameId };
  }

  function sdbNameIndex(buffer) {
    if (buffer.readUInt32LE(0) === 0) {
      const map = new Map(tool('sdb-read').readSdbRecords(buffer).map((record) => [record.id >>> 0, record.text]));
      return { get: (id) => (map.has(id >>> 0) ? { id: id >>> 0, text: map.get(id >>> 0) } : null) };
    }
    return tool('sdb-2k26').indexRecords(buffer);
  }

  function readSdbName(buffer, nameId) {
    return sdbNameIndex(buffer).get(nameId >>> 0);
  }

  // Resolve the readable menu name for every profile row using the one shared
  // ENG.sdb. Only the requested ids are decoded, so this stays cheap enough to
  // run on the status/list path.
  function readableProfileNames(profileFile, sdbFile) {
    if (!fs.existsSync(profileFile)) return { names: {}, rows: 0, resolved: 0, source: '', error: '' };
    let rows;
    try { rows = readProfileNameRows(fs.readFileSync(profileFile)); }
    catch (caught) { return { names: {}, rows: 0, resolved: 0, source: '', error: caught.message }; }
    const source = 'Roster/CharProfileTable.jsfb field 7 -> shared Sdb/ENG.sdb';
    if (!sdbFile || !fs.existsSync(sdbFile)) {
      return { names: {}, rows: rows.length, resolved: 0, source: '', error: 'The shared ENG.sdb is not configured, so readable profile names are unavailable.' };
    }
    try {
      const index = sdbNameIndex(fs.readFileSync(sdbFile));
      const cache = new Map();
      const textFor = (nameId) => {
        if (!cache.has(nameId)) {
          const record = index.get(nameId);
          cache.set(nameId, record ? record.text : null);
        }
        return cache.get(nameId);
      };
      const names = {};
      for (const row of rows) {
        if (row.shape === '92:88') continue;
        const text = textFor(row.nameId);
        if (typeof text === 'string' && text.length) names[String(row.wrestlerId)] = { nameId: row.nameId, name: text };
      }
      return { names, rows: rows.length, resolved: Object.keys(names).length, source, error: '' };
    } catch (caught) {
      return { names: {}, rows: rows.length, resolved: 0, source: '', error: caught.message };
    }
  }

  // Append or reuse one English menu string. A name that already belongs to a
  // different profile row keeps that ownership and is refused instead of
  // creating a second, conflicting id.
  function prepareProfileName(sdbFile, name, options) {
    if (!fs.existsSync(sdbFile) || !fs.lstatSync(sdbFile).isFile() || fs.lstatSync(sdbFile).isSymbolicLink()) {
      throw new Error('English SDB is missing or is not a regular file: Sdb/ENG.sdb');
    }
    const sdbReader = tool('sdb-read');
    const before = fs.readFileSync(sdbFile);
    const records = sdbReader.readSdbRecords(before);
    // Runtime proof that field 7 of this exact profile layout is a name id: the
    // row just cloned from the template must already resolve in this SDB. A
    // 2K25-era layout where field 7 is an offset fails here instead of being
    // overwritten.
    const self = (options.profileNameRows || []).find((row) => row.wrestlerId === options.newId);
    if (!self) throw new Error('The cloned profile row could not be located for its readable name.');
    const templateName = readSdbName(before, self.nameId);
    if (!templateName || typeof templateName.text !== 'string' || !templateName.text.length) {
      throw new Error('The template profile name field (7) does not resolve in the shared ENG.sdb, so this profile layout has no proven readable-name field; nothing was written.');
    }
    const users = new Map();
    for (const row of options.profileNameRows || []) {
      if (row.wrestlerId === options.newId) continue;
      const key = row.nameId >>> 0;
      if (!users.has(key)) users.set(key, []);
      if (!users.get(key).includes(row.wrestlerId)) users.get(key).push(row.wrestlerId);
    }
    const matches = records.filter((record) => record.text === name);
    if (matches.length) {
      const free = matches.find((record) => !users.has(record.id >>> 0));
      if (!free) {
        const owners = users.get(matches[0].id >>> 0) || [];
        throw new Error(`The name "${name}" already belongs to wrestler ${owners.slice(0, 3).join(', ')} through name ID ${matches[0].id >>> 0}; choose a different name.`);
      }
      const created = readSdbName(before, free.id);
      if (!created || created.text !== name) throw new Error('The existing SDB name did not verify.');
      return { before, after: null, nameId: free.id >>> 0, reused: true };
    }
    let maxId = 0n;
    for (const record of records) if (BigInt(record.id >>> 0) > maxId) maxId = BigInt(record.id >>> 0);
    if (maxId >= 0xffffffffn) throw new Error('No unsigned SDB string IDs remain.');
    const nameId = Number(maxId + 1n);
    const appended = tool('append_2k26_sdb_string').appendSdbStrings(before, [{ id: nameId, text: name }]);
    const after = appended.buffer;
    const afterRecords = sdbReader.readSdbRecords(after);
    if (afterRecords.length !== records.length + 1) throw new Error('Appending the slot name changed the SDB record count.');
    const afterById = new Map(afterRecords.map((record) => [record.id >>> 0, record]));
    for (const record of records) {
      const kept = afterById.get(record.id >>> 0);
      if (!kept || kept.text !== record.text) throw new Error(`Appending the slot name changed unrelated SDB record ${record.id >>> 0}.`);
    }
    const created = afterById.get(nameId);
    if (!created || created.text !== name) throw new Error('The appended slot name did not verify.');
    return { before, after, nameId, reused: false };
  }

  function readCharProfileTableIds(buffer) {
    const vector = vectorFor(buffer, 'Char');
    const ids = [];
    for (let index = 0; index < vector.count; index += 1) {
      const table = vector.tables[index];
      if (table === null) continue;
      const resolved = lib().tableAt(buffer, table);
      if (!resolved || resolved.osize !== 12 || resolved.vsize !== 8) continue;
      const field = lib().fieldByIndex(resolved, 0);
      if (!field || field.size < 2) continue;
      ids.push(buffer.readUInt16LE(field.at));
    }
    return ids;
  }

  function readCharProfileProIds(buffer) {
    const vector = vectorFor(buffer, 'Char');
    const ids = [];
    for (let index = 0; index < vector.count; index += 1) {
      const table = vector.tables[index];
      if (table === null) continue;
      const resolved = lib().tableAt(buffer, table);
      if (!resolved || resolved.osize !== 32 || resolved.vsize !== 20) continue;
      const field = lib().fieldByIndex(resolved, 0);
      if (!field || field.size < 2) continue;
      ids.push(buffer.readUInt16LE(field.at));
    }
    return ids;
  }

function readCostumeRows(buffer) {
  const { root } = lib().readHeader(buffer, 'Cost');
  const vector = lib().readVector(buffer, lib().followChain(buffer, root, [0]));
  const readOptional = (resolved, fieldIndex, width) => {
    const field = lib().fieldByIndex(resolved, fieldIndex);
    if (!field) return null;
    if (field.size < width) throw new Error(`CostumesTable row field ${fieldIndex} is shorter than ${width} bytes`);
    if (width === 4) return buffer.readUInt32LE(field.at) >>> 0;
    if (width === 2) return buffer.readUInt16LE(field.at);
    return buffer.readUInt8(field.at);
  };
  const entries = [];
  let unreadableRows = 0;
  for (let index = 0; index < vector.count; index += 1) {
    const table = vector.tables[index];
    const resolved = table === null ? null : lib().tableAt(buffer, table);
    if (!resolved) {
      unreadableRows += 1;
      continue;
    }
    entries.push({
      row: index,
      linkId: readOptional(resolved, 0, 4),
      rosterId: readOptional(resolved, 1, 2),
      attireNum: readOptional(resolved, 2, 2),
      unk1: readOptional(resolved, 3, 1),
      tableBytes: resolved.osize,
      vtableBytes: resolved.vsize
    });
  }
  return { count: vector.count, entries, unreadableRows };
}

  // A wrestler ID is a shared slot identity across the roster tables. Reusing
  // an ID that another table already owns silently merges two characters, so an
  // assignment must prove the whole project is free of that ID first. Existing
  // but unreadable tables refuse the write: an unverifiable table is not a pass.
  const SLOT_TABLES = [
    { key: 'charmapping', label: 'CharacterMapping', relativePath: 'Characters/CharacterMapping.jsfb', read: readCharmappingIds },
    { key: 'charprofiletable', label: 'CharProfileTable', relativePath: 'Roster/CharProfileTable.jsfb', read: readCharProfileTableIds },
    { key: 'charprofilepro', label: 'CharProfilePro', relativePath: 'Roster/CharProfilePro.jsfb', read: readCharProfileProIds },
    { key: 'facetextures', label: 'FaceTextures', relativePath: 'Roster/FaceTextures.jsfb', read: readFaceTextureIds },
    {
      key: 'costumes',
      label: 'CostumesTable',
      relativePath: 'Characters/CostumesTable.jsfb',
      read: (buffer) => readCostumeRows(buffer).entries
        .map((row) => row.rosterId)
        .filter((value) => Number.isInteger(value))
    }
  ];

  function findRosterIdCollisions(payloadRoot, wrestlerId, options = {}) {
    const results = [];
    for (const table of SLOT_TABLES) {
      if (table.key === options.skip) continue;
      const file = path.join(payloadRoot, table.relativePath);
      if (!fs.existsSync(file)) {
        results.push({ key: table.key, label: table.label, relativePath: table.relativePath, exists: false, contains: false });
        continue;
      }
      let ids = [];
      try { ids = table.read(fs.readFileSync(file)); }
      catch (caught) { throw new Error(`${table.label} could not be verified for wrestler ID ${wrestlerId}: ${caught.message}`); }
      results.push({
        key: table.key,
        label: table.label,
        relativePath: table.relativePath,
        exists: true,
        contains: ids.includes(wrestlerId)
      });
    }
    return results;
  }

  function readFaceTextureIds(buffer) {
    const vector = vectorFor(buffer, 'Play');
    const ids = [];
    for (let index = 0; index < vector.count; index += 1) {
      const table = vector.tables[index];
      if (table === null) continue;
      const resolved = lib().tableAt(buffer, table);
      if (!resolved || resolved.osize !== 12) continue;
      const field = lib().fieldByIndex(resolved, 0);
      if (!field || field.size < 2) continue;
      ids.push(buffer.readUInt16LE(field.at));
    }
    return ids;
  }

  function readTeamIds(buffer) {
    const vector = vectorFor(buffer, 'Team');
    const ids = [];
    for (let index = 0; index < vector.count; index += 1) {
      const table = vector.tables[index];
      if (table === null) continue;
      const resolved = lib().tableAt(buffer, table);
      if (!resolved || resolved.osize !== 12) continue;
      const field = lib().fieldByIndex(resolved, 0);
      if (!field || field.size < 2) continue;
      ids.push(buffer.readUInt16LE(field.at));
    }
    return ids;
  }

  function readCamMoveShapes(buffer) {
    const vector = vectorFor(buffer, 'CMov');
    const shapes = new Map();
    const ids = [];
    for (let index = 0; index < vector.count; index += 1) {
      const table = vector.tables[index];
      if (table === null) continue;
      const resolved = lib().tableAt(buffer, table);
      if (!resolved) continue;
      const field = lib().fieldByIndex(resolved, 3);
      if (!field || field.size < 2) continue;
      const motionId = buffer.readUInt16LE(field.at);
      ids.push(motionId);
      const key = `${resolved.vsize}:${resolved.osize}`;
      if (!shapes.has(key)) shapes.set(key, { vsize: resolved.vsize, osize: resolved.osize, count: 0, samples: [] });
      const shape = shapes.get(key);
      shape.count += 1;
      if (shape.samples.length < 20) shape.samples.push(motionId);
    }
    return { ids, shapes: [...shapes.values()].sort((a, b) => b.count - a.count) };
  }

  function readMovesetWrestlers(buffer) {
    return tool('moveset-2k26').listWrestlers(buffer).map(id => ({ id, sdbIds: [] }));
  }

  function readIds(buffer, action) {
    switch (action) {
      case 'arena': return readArenaIds(buffer);
      case 'charmapping': return readCharmappingIds(buffer);
      case 'charprofiletable': return readCharProfileTableIds(buffer);
      case 'charprofilepro': return readCharProfileProIds(buffer);
      case 'facetextures': return readFaceTextureIds(buffer);
      case 'teams': return readTeamIds(buffer);
      case 'cammove': return readCamMoveShapes(buffer);
      case 'charmoveset': return readMovesetWrestlers(buffer);
      default: return [];
    }
  }

  function status(folder) {
    const { payloadRoot, projectRoot } = resolvePayloadRoot(folder);
    const tables = {};
    for (const [action, definition] of Object.entries(TABLES)) {
      const file = path.join(payloadRoot, definition.relativePath);
      if (!fs.existsSync(file)) {
        tables[action] = { ...definition, exists: false, bytes: 0, count: 0 };
        continue;
      }
      const buffer = fs.readFileSync(file);
      let data = null;
      let error = '';
      try { data = readIds(buffer, action); } catch (caught) { error = caught.message; }
      const count = Array.isArray(data) ? data.length : (data && data.shapes ? data.ids.length : 0);
      tables[action] = {
        ...definition,
        exists: true,
        bytes: buffer.length,
        sha256: sha256(buffer),
        count,
        error,
        ids: action === 'charmoveset' && Array.isArray(data)
          ? data.slice(0, 400).map((item) => item.id)
          : (Array.isArray(data) ? data.slice(0, 300) : (data && data.ids ? data.ids.slice(0, 300) : [])),
        rosterSlots: action === 'charmapping' && Array.isArray(data) ? data : undefined,
        shapes: data && data.shapes ? data.shapes : [],
        wrestlers: data && !Array.isArray(data) && data.wrestlers ? data.wrestlers : (Array.isArray(data) && action === 'charmoveset' ? data : [])
      };
      if (action === 'charmapping' && !error) {
        try { tables[action].entries = tool('append-2k26-character-mapping-entry').readRows(buffer); }
        catch (caught) { tables[action].entries = []; tables[action].error = caught.message; }
      }
    }
    const sharedSdb = options.sharedSdbService.getState();
    if (tables.arena) tables.arena.nameTableExists = sharedSdb.exists;
    const readable = readableProfileNames(
      path.join(payloadRoot, TABLES.charprofiletable.relativePath),
      sharedSdb.exists ? sharedSdb.engSdb : ''
    );
    tables.charmapping.rosterNames = readable.names;
    tables.charmapping.rosterNameSource = readable.source;
    tables.charmapping.rosterNameCount = readable.resolved;
    tables.charmapping.rosterNameError = readable.error;
    for (const entry of tables.charmapping.entries || []) {
      const resolvedName = readable.names[String(entry.wrestlerId)];
      entry.name = resolvedName ? resolvedName.name : null;
      entry.nameId = resolvedName ? resolvedName.nameId : null;
    }
    const costumePath = path.join(payloadRoot, 'Characters', 'CostumesTable.jsfb');
    let attires = { exists: false, relativePath: 'Characters/CostumesTable.jsfb', bytes: 0, count: 0, entries: [], unreadableRows: 0, error: '' };
    if (fs.existsSync(costumePath)) {
      const buffer = fs.readFileSync(costumePath);
      try {
        const parsed = readCostumeRows(buffer);
        attires = { ...attires, exists: true, bytes: buffer.length, sha256: sha256(buffer), ...parsed };
      } catch (caught) {
        attires = { ...attires, exists: true, bytes: buffer.length, sha256: sha256(buffer), error: caught.message };
      }
    }
    return { payloadRoot, projectRoot, sharedSdb, tables, attires };
  }

  function backupFile(file, projectRoot, label) {
    const dir = path.join(projectRoot, 'Backups', 'Roster');
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    let target = path.join(dir, `${stamp}-${label}-${path.basename(file)}`);
    let suffix = 2;
    while (fs.existsSync(target)) target = path.join(dir, `${stamp}-${label}-${suffix++}-${path.basename(file)}`);
    fs.copyFileSync(file, target);
    return target;
  }

  function atomicWrite(file, buffer) {
    const temp = `${file}.aurora-tmp`;
    try {
      fs.writeFileSync(temp, buffer);
      fs.renameSync(temp, file);
    } finally {
      if (fs.existsSync(temp)) fs.rmSync(temp, { force: true });
    }
  }

  function applyOne(payloadRoot, projectRoot, action, payload) {
    const definition = TABLES[action];
    if (!definition) throw new Error(`Unsupported roster action: ${action}`);
    const file = path.join(payloadRoot, definition.relativePath);
    if (!fs.existsSync(file)) throw new Error(`${definition.label} is missing: ${definition.relativePath}`);
    const implementation = tool(definition.module);
    const fn = implementation[definition.fn];
    if (typeof fn !== 'function') throw new Error(`Writer is unavailable for ${definition.label}`);
    const optionsForTool = {};
    for (const key of definition.params) {
      if (payload[key] === undefined || payload[key] === null || payload[key] === '') {
        throw new Error(`${definition.label} requires ${key}`);
      }
      optionsForTool[key] = Number(payload[key]);
    }
    const before = fs.readFileSync(file);
    const after = fn(before, optionsForTool);
    if (!Buffer.isBuffer(after)) throw new Error(`${definition.label} writer did not return a buffer`);
    if (before.equals(after)) throw new Error(`${definition.label} writer produced no change`);
    const backup = backupFile(file, projectRoot, action);
    atomicWrite(file, after);
    return {
      action,
      label: definition.label,
      relativePath: definition.relativePath,
      beforeSha256: sha256(before),
      afterSha256: sha256(after),
      bytesBefore: before.length,
      bytesAfter: after.length,
      backup,
      values: optionsForTool
    };
  }

  function apply(folder, action, payload) {
    if (action === 'arena') throw new Error('Use the Arena Slot editor so the new arena name is also added to ENG.sdb.');
    if (action === 'charmoveset') throw new Error('The 2K26 moveset schema stores move IDs, not SDB slot names. Use the native moveset editor.');
    const { payloadRoot, projectRoot } = resolvePayloadRoot(folder);
    return { root: payloadRoot, operation: applyOne(payloadRoot, projectRoot, action, payload || {}) };
  }

  function applyCharacterMappingEdit(folder, payload) {
    // The desktop IPC surface exposes one CharacterMapping edit channel, so a
    // replace-ID request is routed to its dedicated operation here rather than
    // through a second main-process handler.
    if (payload && payload.operation === 'replace-wrestler-id') return applyCharacterMappingReplaceId(folder, payload);
    const { payloadRoot, projectRoot } = resolvePayloadRoot(folder);
    const file = path.join(payloadRoot, TABLES.charmapping.relativePath);
    if (!fs.existsSync(file)) throw new Error(`CharacterMapping.jsfb is missing: ${TABLES.charmapping.relativePath}`);
    const before = fs.readFileSync(file);
    const collisionCheck = payload.values && payload.values.wrestlerId !== undefined && Number(payload.values.wrestlerId) !== Number(payload.expectedWrestlerId)
      ? findRosterIdCollisions(payloadRoot, Number(payload.values.wrestlerId), { skip: 'charmapping' })
      : [];
    const collisions = collisionCheck.filter((item) => item.contains);
    if (collisions.length) {
      throw new Error(`Wrestler ID ${Number(payload.values.wrestlerId)} is already used by ${collisions.map((item) => item.label).join(', ')}; the selected mapping row was not changed.`);
    }
    const after = tool('append-2k26-character-mapping-entry').updateCharacterMappingEntry(before, {
      rowIndex: payload.rowIndex,
      expectedWrestlerId: payload.expectedWrestlerId,
      values: payload.values || {}
    });
    if (before.equals(after)) throw new Error('The selected CharacterMapping row has no changed values.');
    const backup = backupFile(file, projectRoot, 'character-mapping-edit');
    atomicWrite(file, after);
    return {
      root: payloadRoot,
      operation: {
        action: 'charmapping-edit',
        label: 'Character mapping row',
        relativePath: TABLES.charmapping.relativePath,
        rowIndex: Number(payload.rowIndex),
        beforeSha256: sha256(before),
        afterSha256: sha256(after),
        bytesBefore: before.length,
        bytesAfter: after.length,
        backup,
        values: payload.values || {},
        collisionCheck,
        profileTableChanged: false
      }
    };
  }

  function applyCharacterMappingNew(folder, payload) {
    const { payloadRoot, projectRoot } = resolvePayloadRoot(folder);
    const file = path.join(payloadRoot, TABLES.charmapping.relativePath);
    if (!fs.existsSync(file)) throw new Error(`CharacterMapping.jsfb is missing: ${TABLES.charmapping.relativePath}`);
    const before = fs.readFileSync(file);
    const after = tool('append-2k26-character-mapping-entry').appendCharacterMappingEntry(before, {
      templateIndex: payload.templateRowIndex,
      newId: payload.newId,
      values: payload.values || {}
    });
    const backup = backupFile(file, projectRoot, 'character-mapping-new');
    atomicWrite(file, after);
    return {
      root: payloadRoot,
      operation: {
        action: 'charmapping-new', label: 'New character mapping row',
        relativePath: TABLES.charmapping.relativePath,
        templateRowIndex: Number(payload.templateRowIndex),
        newId: Number(payload.newId),
        beforeSha256: sha256(before), afterSha256: sha256(after),
        bytesBefore: before.length, bytesAfter: after.length, backup,
        values: payload.values || {}, profileTableChanged: false
      }
    };
  }

  // Replace only the selected CharacterMapping row's wrestler-ID field. This
  // does not touch profiles, movesets, faces, attires or the shared SDB.
  function applyCharacterMappingReplaceId(folder, payload) {
    const { payloadRoot, projectRoot } = resolvePayloadRoot(folder);
    const file = path.join(payloadRoot, TABLES.charmapping.relativePath);
    if (!fs.existsSync(file)) throw new Error(`CharacterMapping.jsfb is missing: ${TABLES.charmapping.relativePath}`);
    if (payload.expectedWrestlerId === undefined || payload.expectedWrestlerId === null || payload.expectedWrestlerId === '') {
      throw new Error('Replacing a CharacterMapping wrestler ID requires the ID currently shown for the selected row.');
    }
    const writer = tool('append-2k26-character-mapping-entry');
    const before = fs.readFileSync(file);
    const beforeRows = writer.readRows(before);
    const rowIndex = Number(payload.rowIndex);
    if (!Number.isInteger(rowIndex) || rowIndex < 0) throw new Error('Choose a CharacterMapping row to replace.');
    const selected = beforeRows.find((row) => row.rowIndex === rowIndex);
    if (!selected) throw new Error(`CharacterMapping row ${payload.rowIndex} is not readable.`);
    if (payload.newWrestlerId === undefined || payload.newWrestlerId === null || payload.newWrestlerId === '') {
      throw new Error('Enter the replacement wrestler ID.');
    }
    const newWrestlerId = Number(payload.newWrestlerId);
    const collisionCheck = findRosterIdCollisions(payloadRoot, newWrestlerId, { skip: 'charmapping' });
    const collisions = collisionCheck.filter((item) => item.contains);
    if (collisions.length) {
      throw new Error(`Wrestler ID ${newWrestlerId} is already used by ${collisions.map((item) => item.label).join(', ')}; row ${rowIndex} was not changed.`);
    }
    const after = writer.replaceCharacterMappingWrestlerId(before, {
      rowIndex,
      expectedWrestlerId: payload.expectedWrestlerId,
      wrestlerId: newWrestlerId
    });
    // Verify the whole table reopens unchanged except the one wrestler ID
    // before the project file is backed up and replaced.
    const afterRows = writer.readRows(after);
    if (afterRows.length !== beforeRows.length) throw new Error('Replacing a CharacterMapping wrestler ID changed the row count.');
    for (const row of beforeRows) {
      const reopened = afterRows.find((item) => item.rowIndex === row.rowIndex);
      if (!reopened) throw new Error(`CharacterMapping row ${row.rowIndex} disappeared during the replace.`);
      if (row.rowIndex === rowIndex) {
        if (reopened.wrestlerId !== newWrestlerId) throw new Error(`CharacterMapping row ${row.rowIndex} did not reopen with wrestler ID ${newWrestlerId}.`);
        for (const key of Object.keys(row.fields)) {
          if (key === 'wrestlerId') continue;
          if (String(row.fields[key]) !== String(reopened.fields[key])) throw new Error(`Replacing the wrestler ID changed field ${key} on row ${row.rowIndex}.`);
        }
        for (const key of Object.keys(reopened.fields)) {
          if (key !== 'wrestlerId' && !Object.prototype.hasOwnProperty.call(row.fields, key)) throw new Error(`Replacing the wrestler ID added field ${key} on row ${row.rowIndex}.`);
        }
      } else if (JSON.stringify(row.fields) !== JSON.stringify(reopened.fields)) {
        throw new Error(`Replacing a wrestler ID changed unrelated CharacterMapping row ${row.rowIndex}.`);
      }
    }
    const backup = backupFile(file, projectRoot, 'character-mapping-replace-id');
    atomicWrite(file, after);
    return {
      root: payloadRoot,
      operation: {
        action: 'charmapping-replace-id',
        label: 'CharacterMapping wrestler ID',
        relativePath: TABLES.charmapping.relativePath,
        rowIndex,
        previousWrestlerId: selected.wrestlerId,
        wrestlerId: newWrestlerId,
        otherFieldsUnchanged: true,
        otherRowsUnchanged: true,
        collisionCheck,
        beforeSha256: sha256(before),
        afterSha256: sha256(after),
        bytesBefore: before.length,
        bytesAfter: after.length,
        backup,
        profileTableChanged: false,
        movesetTableChanged: false,
        faceTableChanged: false,
        attireTableChanged: false,
        sdbChanged: false
      }
    };
  }

  function stageBatch(payloadRoot, entries) {
    const staged = [];
    for (const entry of entries) {
      const { action, values, templateKey } = entry;
      const definition = TABLES[action];
      const file = path.join(payloadRoot, definition.relativePath);
      if (!fs.existsSync(file)) throw new Error(`${definition.label} is missing: ${definition.relativePath}`);
      const before = fs.readFileSync(file);
      const implementation = tool(definition.module);
      const writer = implementation[definition.fn];
      let usedValues = { ...values };
      let after = null;
      try {
        after = writer(before, usedValues);
      } catch (error) {
        if (action === 'charprofiletable' && values.entranceTemplateId !== undefined) throw error;
        if (!/not found|template/i.test(error.message)) throw error;
        let candidates = [];
        try { candidates = readIds(before, action); } catch (_readError) { candidates = []; }
        const ids = Array.isArray(candidates) ? candidates : [];
        for (const candidateId of ids.slice(0, 80)) {
          const trial = { ...values, [templateKey]: candidateId };
          try {
            after = writer(before, trial);
            usedValues = trial;
            break;
          } catch (_trialError) { /* try the next known template */ }
        }
        if (!after) throw error;
      }
      if (!Buffer.isBuffer(after)) throw new Error(`${definition.label} writer did not return a buffer`);
      if (action === 'charprofiletable' && values.entranceTemplateId !== undefined) {
        after = tool('profile-template-links-2k26').patchTemplateLinks(after, {
          wrestlerId: values.newCharId,
          entranceTemplateId: values.entranceTemplateId,
          victoryTemplateId: values.victoryTemplateId
        }).buffer;
      }
      staged.push({ action, definition, file, before, after, values: usedValues, requestedTemplate: values[templateKey] });
    }
    return staged;
  }

  // Commit every staged buffer together: refuse if any source file changed
  // since it was staged, back up all of them first, then write. A failed write
  // restores the files that were already replaced.
  function commitStaged(projectRoot, staged) {
    for (const item of staged) {
      if (!fs.existsSync(item.file)) throw new Error(`${item.label || item.definition.label} is missing: ${item.relativePath || item.definition.relativePath}`);
      if (!fs.readFileSync(item.file).equals(item.before)) {
        throw new Error(`${item.label || item.definition.label} changed during the operation; no files were written.`);
      }
    }
    for (const item of staged) item.backup = backupFile(item.file, projectRoot, item.action);
    const written = [];
    try {
      for (const item of staged) {
        atomicWrite(item.file, item.after);
        written.push(item);
      }
    } catch (error) {
      const rollbackFailures = [];
      for (const item of written) {
        try { fs.copyFileSync(item.backup, item.file); }
        catch (rollbackError) { rollbackFailures.push(`${item.relativePath || item.definition.relativePath}: ${rollbackError.message}`); }
      }
      if (rollbackFailures.length) throw new Error(`${error.message}; rollback also failed (${rollbackFailures.join('; ')})`);
      throw error;
    }
    return staged.map((item) => {
      const label = item.label || item.definition.label;
      const relativePath = item.relativePath || item.definition.relativePath;
      const templateKey = item.action === 'charprofiletable' || item.action === 'charprofilepro' ? 'templateCharId' : 'templateId';
      return {
        action: item.action,
        label,
        relativePath,
        beforeSha256: sha256(item.before),
        afterSha256: sha256(item.after),
        bytesBefore: item.before.length,
        bytesAfter: item.after.length,
        backup: item.backup,
        values: item.values || {},
        requestedTemplate: item.requestedTemplate,
        templateUsed: item.values ? item.values[templateKey] : undefined
      };
    });
  }

  function writeBatch(payloadRoot, projectRoot, entries) {
    return commitStaged(projectRoot, stageBatch(payloadRoot, entries));
  }

  function applyWrestlerSlot(folder, payload) {
    const { payloadRoot, projectRoot } = resolvePayloadRoot(folder);
    const newId = Number(payload.newId);
    const templateId = Number(payload.templateId);
    if (!Number.isInteger(newId) || newId < 0 || newId > 0xffff) throw new Error('New wrestler ID must fit 0..65535');
    if (!Number.isInteger(templateId) || templateId < 0 || templateId > 0xffff) throw new Error('Template wrestler ID must fit 0..65535');
    const name = String(payload.name === undefined || payload.name === null ? '' : payload.name).trim();
    if (name.includes('\0')) throw new Error('Enter a readable wrestler name without NUL characters.');
    if (name && !payload.profileTable) throw new Error('A readable wrestler name needs the new CharProfileTable row; enable profile table cloning or clear the name.');
    const hasEntrance=payload.entranceTemplateId!==undefined,hasVictory=payload.victoryTemplateId!==undefined;
    if(hasEntrance!==hasVictory)throw new Error('Choose both entrance and victory template IDs together');
    if(hasEntrance){
      if(!payload.profileTable)throw new Error('Template links require a new CharProfileTable row');
      for(const [kind,id,relative] of [['entrance',payload.entranceTemplateId,'Entrances/EntranceListData.jsfb'],['victory',payload.victoryTemplateId,'Entrances/VictoryListData.jsfb']]){
        if(!Number.isInteger(id)||id<0||id>65535)throw new Error(kind+' template ID must fit 0..65535');
        const file=path.join(payloadRoot,relative);
        if(!fs.existsSync(file))throw new Error(kind+' template table is missing');
        const matches=tool('entvic-templates-2k26').inspectTemplates(fs.readFileSync(file),kind).filter(row=>row.wrestlerId===id);
        if(matches.length!==1)throw new Error(kind+' template ID must resolve uniquely in '+relative);
      }
    }
    // Fail before staging when no shared English SDB is configured.
    const sdbFile = name ? sharedEngSdb(payloadRoot) : '';
    const entries = [{ action: 'charmapping', values: { templateId, newId }, templateKey: 'templateId' }];
    if (payload.profileTable) entries.push({ action: 'charprofiletable', values: { templateCharId: templateId, newCharId: newId,...(hasEntrance?{entranceTemplateId:payload.entranceTemplateId,victoryTemplateId:payload.victoryTemplateId}:{}) }, templateKey: 'templateCharId' });
    if (payload.profilePro) entries.push({ action: 'charprofilepro', values: { templateCharId: templateId, newCharId: newId }, templateKey: 'templateCharId' });
    if (payload.faceTexture) entries.push({ action: 'facetextures', values: { templateId, newId }, templateKey: 'templateId' });
    const staged = stageBatch(payloadRoot, entries);
    let nameId = null;
    let nameReused = false;
    let previousProfileNameId = null;
    if (name) {
      const profileStage = staged.find((item) => item.action === 'charprofiletable');
      if (!profileStage) throw new Error('A readable wrestler name needs the new CharProfileTable row; enable profile table cloning or clear the name.');
      const plan = prepareProfileName(sdbFile, name, { newId, profileNameRows: readProfileNameRows(profileStage.after) });
      nameId = plan.nameId;
      nameReused = plan.reused;
      const patched = patchProfileNameId(profileStage.after, newId, nameId);
      profileStage.after = patched.buffer;
      previousProfileNameId = patched.previousNameId;
      if (plan.after) {
        staged.push({
          action: 'wrestler-slot-name',
          label: 'English wrestler name',
          relativePath: 'Sdb/ENG.sdb',
          file: sdbFile,
          before: plan.before,
          after: plan.after,
          values: { nameId, text: name }
        });
      }
    }
    const operations = commitStaged(projectRoot, staged);
    if (name) {
      const profileBuffer = fs.readFileSync(path.join(payloadRoot, TABLES.charprofiletable.relativePath));
      const rows = readProfileNameRows(profileBuffer).filter((row) => row.wrestlerId === newId);
      if (rows.length !== 1 || rows[0].nameId !== nameId) throw new Error('The cloned profile row did not reopen with the new name ID.');
      const record = readSdbName(fs.readFileSync(sdbFile), nameId);
      if (!record || record.text !== name) throw new Error('The created wrestler name did not reopen from the shared SDB.');
    }
    return {
      root: payloadRoot,
      newId,
      templateId,
      name: name || null,
      nameId,
      nameReused,
      profileNameLinked: Boolean(name),
      profileNameField: name ? 7 : null,
      previousProfileNameId,
      operations
    };
  }

  function applyCharacterDetails(folder, payload) {
    const { payloadRoot, projectRoot } = resolvePayloadRoot(folder);
    const newCharId = Number(payload.newCharId);
    const templateCharId = Number(payload.templateCharId);
    if (!Number.isInteger(newCharId) || newCharId < 0 || newCharId > 0xffff) throw new Error('New character ID must fit 0..65535');
    if (!Number.isInteger(templateCharId) || templateCharId < 0 || templateCharId > 0xffff) throw new Error('Template character ID must fit 0..65535');
    const entries = [];
    if (payload.profileTable) entries.push({ action: 'charprofiletable', values: { templateCharId, newCharId }, templateKey: 'templateCharId' });
    if (payload.profilePro) entries.push({ action: 'charprofilepro', values: { templateCharId, newCharId }, templateKey: 'templateCharId' });
    if (!entries.length) throw new Error('Choose at least one character profile table.');
    return { root: payloadRoot, newCharId, templateCharId, operations: writeBatch(payloadRoot, projectRoot, entries) };
  }

  function appendArenaEnglishName(sdbFile, name) {
    if (!fs.existsSync(sdbFile) || !fs.lstatSync(sdbFile).isFile() || fs.lstatSync(sdbFile).isSymbolicLink()) {
      throw new Error('English SDB is missing or is not a regular file: Sdb/ENG.sdb');
    }
    const before = fs.readFileSync(sdbFile);
    const sdbReader = require(path.join(toolsDir(), 'sdb-read.js'));
    const records = sdbReader.readSdbRecords(before);
    let maxId = 0n;
    for (const record of records) if (BigInt(record.id >>> 0) > maxId) maxId = BigInt(record.id >>> 0);
    if (maxId >= 0xffffffffn) throw new Error('No unsigned SDB string IDs remain.');
    const nameId = Number(maxId + 1n);
    const temporary = path.join(path.dirname(sdbFile), `.ENG.sdb.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
    try {
      const appendTool = path.join(toolsDir(), 'append_2k26_sdb_string.js');
      const appended = spawnSync(process.execPath, [appendTool, sdbFile, temporary, '--id', String(nameId), '--text', name], {
        encoding: 'utf8', windowsHide: true, maxBuffer: 4 * 1024 * 1024
      });
      if (appended.error) throw appended.error;
      if (appended.status !== 0) throw new Error((appended.stderr || appended.stdout || 'SDB append failed').trim());
      const after = fs.readFileSync(temporary);
      const verified = sdbReader.findSdbRecord(after, nameId);
      if (!verified || verified.text !== name) throw new Error('Appended English SDB name did not verify.');
      return { before, after, nameId };
    } finally {
      if (fs.existsSync(temporary)) fs.rmSync(temporary, { force: true });
    }
  }

  function commitArenaAndName(payloadRoot, projectRoot, sdbFile, arenaBefore, arenaAfter, sdbBefore, sdbAfter, operationLabel) {
    const arenaFile = path.join(payloadRoot, TABLES.arena.relativePath);
    if (sha256(fs.readFileSync(arenaFile)) !== sha256(arenaBefore)) throw new Error('ArenaData changed during the operation; no files were written.');
    if (sha256(fs.readFileSync(sdbFile)) !== sha256(sdbBefore)) throw new Error('ENG.sdb changed during the operation; no files were written.');
    const arenaBackup = backupFile(arenaFile, projectRoot, operationLabel);
    const sdbBackup = backupFile(sdbFile, projectRoot, `${operationLabel}-name`);
    try {
      atomicWrite(arenaFile, arenaAfter);
      atomicWrite(sdbFile, sdbAfter);
    } catch (error) {
      try {
        fs.copyFileSync(arenaBackup, arenaFile);
        fs.copyFileSync(sdbBackup, sdbFile);
      } catch (rollbackError) {
        throw new Error(`Arena operation failed (${error.message}); rollback also failed (${rollbackError.message}). Backups: ${arenaBackup}; ${sdbBackup}`);
      }
      throw error;
    }
    return [
      { action: operationLabel, label: 'Arena row and name link', relativePath: TABLES.arena.relativePath, beforeSha256: sha256(arenaBefore), afterSha256: sha256(arenaAfter), bytesBefore: arenaBefore.length, bytesAfter: arenaAfter.length, backup: arenaBackup },
      { action: `${operationLabel}-name`, label: 'English arena name', relativePath: 'Sdb/ENG.sdb', beforeSha256: sha256(sdbBefore), afterSha256: sha256(sdbAfter), bytesBefore: sdbBefore.length, bytesAfter: sdbAfter.length, backup: sdbBackup }
    ];
  }

  function applyArenaSlot(folder, payload) {
    const { payloadRoot, projectRoot } = resolvePayloadRoot(folder);
    const arenaFile = path.join(payloadRoot, TABLES.arena.relativePath);
    const templateId = Number(payload.templateId);
    const newId = Number(payload.newId);
    const name = String(payload.name || '').trim();
    if (!Number.isInteger(newId) || newId < 0 || newId > 0xffff) throw new Error('New arena ID must fit 0..65535');
    if (!Number.isInteger(templateId) || templateId < 0 || templateId > 0xffff) throw new Error('Template arena ID must fit 0..65535');
    if (!name || name.includes('\0')) throw new Error('Enter an arena name without NUL characters.');
    const arenaBefore = fs.readFileSync(arenaFile);
    const sdbFile = sharedEngSdb(payloadRoot);
    const sdb = appendArenaEnglishName(sdbFile, name);
    const arenaWriter = tool(TABLES.arena.module)[TABLES.arena.fn];
    if (typeof arenaWriter !== 'function') throw new Error('Arena slot writer is unavailable.');
    const arenaAfter = arenaWriter(arenaBefore, { templateId, newId, nameId: sdb.nameId });
    if (readArenaNameId(arenaAfter, newId) !== sdb.nameId) throw new Error('ArenaData row does not point to the appended name ID.');
    return {
      root: payloadRoot,
      arenaId: newId,
      templateId,
      name,
      nameId: sdb.nameId,
      operations: commitArenaAndName(payloadRoot, projectRoot, sdbFile, arenaBefore, arenaAfter, sdb.before, sdb.after, 'arena-slot')
    };
  }

  function applyArenaRename(folder, payload) {
    const { payloadRoot, projectRoot } = resolvePayloadRoot(folder);
    const arenaFile = path.join(payloadRoot, TABLES.arena.relativePath);
    const arenaId = Number(payload.arenaId);
    const name = String(payload.name || '').trim();
    if (!Number.isInteger(arenaId) || arenaId < 0 || arenaId > 0xffff) throw new Error('Arena ID must fit 0..65535');
    if (!name || name.includes('\0')) throw new Error('Enter a replacement arena name without NUL characters.');
    const arenaBefore = fs.readFileSync(arenaFile);
    const nameField = locateArenaNameField(arenaBefore, arenaId);
    if (!nameField) throw new Error(`Arena ID ${arenaId} was not found in ArenaData.`);
    const sdbFile = sharedEngSdb(payloadRoot);
    const sdb = appendArenaEnglishName(sdbFile, name);
    const arenaAfter = Buffer.from(arenaBefore);
    arenaAfter.writeUInt32LE(sdb.nameId >>> 0, nameField.at);
    if (readArenaNameId(arenaAfter, arenaId) !== sdb.nameId) throw new Error('Renamed ArenaData row does not point to the appended name ID.');
    if (!arenaBefore.subarray(0, nameField.at).equals(arenaAfter.subarray(0, nameField.at))
      || !arenaBefore.subarray(nameField.at + 4).equals(arenaAfter.subarray(nameField.at + 4))) {
      throw new Error('Arena rename changed bytes outside the selected row name ID.');
    }
    const operations = commitArenaAndName(payloadRoot, projectRoot, sdbFile, arenaBefore, arenaAfter, sdb.before, sdb.after, 'arena-rename');
    return { root: payloadRoot, arenaId, previousNameId: nameField.value, name, nameId: sdb.nameId, operations };
  }

  function applyAttire(folder, plan) {
    const { payloadRoot, projectRoot } = resolvePayloadRoot(folder);
    const files = {
      costumes: path.join(payloadRoot, 'Characters', 'CostumesTable.jsfb'),
      mapping: path.join(payloadRoot, 'Characters', 'CharacterMapping.jsfb'),
      profiles: path.join(payloadRoot, 'Roster', 'CharProfileTable.jsfb'),
      sdb: sharedEngSdb(payloadRoot),
    };
    const inputs = Object.fromEntries(Object.entries(files).map(([key, file]) => [key, fs.readFileSync(file)]));
    const prepared = tool('prepare-2k26-attire').prepareAttire(inputs, plan);
    const { commitAttireFiles } = require('./attire-file-transaction');
    const receipt = commitAttireFiles({ files, inputs, prepared, backupRoot: path.join(projectRoot, '.aurora-backups') });
    return { root: payloadRoot, ...receipt };
  }

  function preparedAttire(folder, choices, save = false) {
    const { payloadRoot, projectRoot } = resolvePayloadRoot(folder);
    const files = {
      costumes: path.join(payloadRoot, 'Characters/CostumesTable.jsfb'),
      mapping: path.join(payloadRoot, 'Characters/CharacterMapping.jsfb'),
      profiles: path.join(payloadRoot, 'Roster/CharProfileTable.jsfb'),
      sdb: sharedEngSdb(payloadRoot),
    };
    const inputs = Object.fromEntries(Object.entries(files).map(([key, file]) => [key, fs.readFileSync(file)]));
    const plan = tool('build-2k26-attire-plan').buildAttirePlan(inputs, {
      wrestlerId: choices.wrestlerId, attireNum: choices.attireNum,
      name: choices.name, folderName: choices.folderName, renderMode: choices.renderMode || 'default',
    });
    if (choices.sourceFolder) {
      const imported = tool('plan-2k26-attire-import').planAttireImport(choices.sourceFolder, payloadRoot, plan, choices.customDdsFile, choices.sourceVirtualFolder);
      if (!save) return { root: payloadRoot, plan, assets: imported.assets, sharedDependencies: imported.sharedDependencies, importLimits: imported.limits, saved: false };
      const prepared = tool('prepare-2k26-attire').prepareAttire(inputs, plan);
      prepared.assetImports = imported.assets;
      const { commitAttireFiles } = require('./attire-file-transaction');
      const receipt = commitAttireFiles({ files, inputs, prepared, assetRoot: payloadRoot, backupRoot: path.join(projectRoot, '.aurora-backups') });
      return { root: payloadRoot, ...receipt, assets: imported.assets, sharedDependencies: imported.sharedDependencies, importLimits: imported.limits, saved: true };
    }
    const assets = tool('inspect-prepared-2k26-attire').inspectPreparedAttire(payloadRoot, plan);
    if (!save) return { root: payloadRoot, plan, assets, saved: false };
    const result = applyAttire(folder, plan);
    return { ...result, assets, saved: true };
  }

  function attireProjectFiles(payloadRoot) {
    return {
      costumes: path.join(payloadRoot, 'Characters', 'CostumesTable.jsfb'),
      mapping: path.join(payloadRoot, 'Characters', 'CharacterMapping.jsfb'),
      profiles: path.join(payloadRoot, 'Roster', 'CharProfileTable.jsfb')
    };
  }

  function readAttireInputs(files) {
    const relative = {
      costumes: 'Characters/CostumesTable.jsfb',
      mapping: 'Characters/CharacterMapping.jsfb',
      profiles: 'Roster/CharProfileTable.jsfb'
    };
    for (const [key, file] of Object.entries(files)) {
      if (!fs.existsSync(file)) throw new Error(`Attire editing needs ${relative[key]} in this project.`);
    }
    return {
      costumes: fs.readFileSync(files.costumes),
      mapping: fs.readFileSync(files.mapping),
      profiles: fs.readFileSync(files.profiles)
    };
  }

  function commitAttireSet(files, inputs, outputs, receipt, projectRoot) {
    const { commitPreparedFiles } = require('./attire-file-transaction');
    const prepared = {
      outputs,
      receipt: {
        ...receipt,
        files: Object.fromEntries(['costumes', 'mapping', 'profiles'].map((key) => [key, {
          beforeSha256: sha256(inputs[key]).toLowerCase(),
          afterSha256: sha256(outputs[key]).toLowerCase()
        }])),
        limits: receipt.limits || []
      }
    };
    return commitPreparedFiles({
      keys: ['costumes', 'mapping', 'profiles'],
      files,
      inputs,
      prepared,
      backupRoot: path.join(projectRoot, '.aurora-backups')
    });
  }

  // Re-register an existing attire under the next free alternate slot. This
  // copies the registration rows only: the new slot reuses the source attire's
  // measured asset hashes and menu string, so the shared SDB is not written.
  function duplicateAttire(folder, payload) {
    const { payloadRoot, projectRoot } = resolvePayloadRoot(folder);
    const wrestlerId = Number(payload.wrestlerId);
    const sourceAttireNum = Number(payload.sourceAttireNum);
    if (!Number.isInteger(wrestlerId) || wrestlerId < 0 || wrestlerId > 0xffff) throw new Error('Wrestler ID must fit uint16.');
    if (!Number.isInteger(sourceAttireNum) || sourceAttireNum < 0 || sourceAttireNum > 25) throw new Error('Source attire number must be 0..25.');
    const files = attireProjectFiles(payloadRoot);
    const inputs = readAttireInputs(files);
    const costumeRows = readCostumeRows(inputs.costumes).entries;
    const sourceCostumes = costumeRows.filter((row) => row.rosterId === wrestlerId && row.attireNum === sourceAttireNum);
    if (sourceCostumes.length !== 1) throw new Error(`Wrestler ${wrestlerId} must have exactly one costume row for attire ${sourceAttireNum}; found ${sourceCostumes.length}.`);
    const linkId = sourceCostumes[0].linkId >>> 0;
    if (!linkId) throw new Error('The source costume row has no link ID; it cannot be duplicated safely.');

    const mappingWriter = tool('append-2k26-character-mapping-entry');
    const mappingRows = mappingWriter.readRows(inputs.mapping);
    const sourceMapping = mappingRows.filter((row) => row.wrestlerId === wrestlerId && (row.fields.newUnk2 >>> 0) === linkId);
    if (sourceMapping.length !== 1) throw new Error(`Attire ${sourceAttireNum} is not registered exactly once in CharacterMapping (found ${sourceMapping.length}); duplicate needs the linked mapping row.`);

    const profileWriter = tool('append-2k26-profile-attire');
    const allProfiles = profileWriter.profiles(inputs.profiles);
    const profileAttires = profileWriter.readProfileAttires(inputs.profiles, wrestlerId);
    const sourceProfile = profileAttires.filter((entry) => Number(entry.linkId) === linkId);
    if (sourceProfile.length !== 1) throw new Error(`Attire ${sourceAttireNum} is not registered exactly once in the wrestler profile (found ${sourceProfile.length}).`);

    const occupied = new Set([
      ...costumeRows.filter((row) => row.rosterId === wrestlerId).map((row) => row.attireNum),
      ...mappingRows.filter((row) => row.wrestlerId === wrestlerId).map((row) => row.fields.attireNum ?? 0)
    ]);
    const explicit = payload.targetAttireNum !== undefined && payload.targetAttireNum !== null && payload.targetAttireNum !== '';
    const targetAttireNum = explicit
      ? Number(payload.targetAttireNum)
      : Array.from({ length: 25 }, (_, index) => index + 1).find((slot) => !occupied.has(slot));
    if (!Number.isInteger(targetAttireNum) || targetAttireNum < 1 || targetAttireNum > 25) {
      throw new Error('Target attire must be an alternate slot from 1 to 25.');
    }
    if (occupied.has(targetAttireNum)) throw new Error(`Attire slot ${targetAttireNum} is already occupied for wrestler ${wrestlerId}.`);

    const usedLinks = new Set([
      ...costumeRows.map((row) => row.linkId >>> 0),
      ...mappingRows.map((row) => (row.fields.newUnk2 ?? 0) >>> 0),
      ...allProfiles.flatMap((row) => row.attireVector.tables.map((at) => Number(profileWriter.readAttire(inputs.profiles, at).linkId)))
    ]);
    const start = 10401053 + Math.max(0, wrestlerId - 100) * 25 + targetAttireNum;
    const newLinkId = tool('build-2k26-attire-plan').firstFree(start, usedLinks);
    const mappingValues = {};
    for (const key of ['characterFolderHash', 'attireFolderHash', 'basemodelMdlHash', 'basemodelMtlsHash', 'attireMdlHash', 'attireMtlsHash']) {
      if (sourceMapping[0].fields[key] === undefined) throw new Error(`The source mapping row has no ${key}; duplicate is unsupported for this row.`);
      mappingValues[key] = sourceMapping[0].fields[key];
    }

    const outputs = {
      costumes: tool('append-2k26-costume-entry').appendCostumeEntry(inputs.costumes, { linkId: newLinkId, wrestlerId, attireNum: targetAttireNum }),
      mapping: mappingWriter.appendCharacterMappingAttireEntry(inputs.mapping, {
        wrestlerId, attireNum: targetAttireNum, linkId: newLinkId, values: mappingValues
      }),
      profiles: profileWriter.appendProfileAttire(inputs.profiles, {
        wrestlerId,
        values: {
          nameSdbId: Number(sourceProfile[0].nameSdbId),
          unc2: sourceProfile[0].unc2,
          unc3: sourceProfile[0].unc3,
          emptyField4: sourceProfile[0].emptyField4,
          attireId: sourceProfile[0].attireId,
          linkId: newLinkId,
          renderHash: sourceProfile[0].renderHash
        }
      })
    };

    const costumeAfter = readCostumeRows(outputs.costumes).entries.find((row) => (row.linkId >>> 0) === newLinkId);
    const mappingAfter = mappingWriter.readRows(outputs.mapping).find((row) => row.wrestlerId === wrestlerId && (row.fields.newUnk2 >>> 0) === newLinkId);
    const profileAfter = profileWriter.readProfileAttires(outputs.profiles, wrestlerId).filter((entry) => Number(entry.linkId) === newLinkId);
    if (!costumeAfter || costumeAfter.rosterId !== wrestlerId || costumeAfter.attireNum !== targetAttireNum) throw new Error('The duplicated costume row failed reopen.');
    if (!mappingAfter || (mappingAfter.fields.attireNum ?? 0) !== targetAttireNum) throw new Error('The duplicated mapping row failed reopen.');
    if (profileAfter.length !== 1) throw new Error('The duplicated profile attire failed reopen.');

    const receipt = commitAttireSet(files, inputs, outputs, {
      operation: 'duplicate-attire',
      wrestlerId,
      sourceAttireNum,
      attireNum: targetAttireNum,
      sourceLinkId: linkId,
      linkId: newLinkId,
      nameReused: true,
      sdbChanged: false,
      limits: [
        'registration rows duplicated; the existing asset paths and menu string are reused',
        'no character files or shared SDB strings are copied or written',
        'current-game acceptance is unverified'
      ]
    }, projectRoot);

    // Re-read the saved files so the proof comes from disk, not the staging buffers.
    const diskCostume = readCostumeRows(fs.readFileSync(files.costumes)).entries.find((row) => (row.linkId >>> 0) === newLinkId);
    const diskMapping = mappingWriter.readRows(fs.readFileSync(files.mapping)).filter((row) => row.wrestlerId === wrestlerId && (row.fields.newUnk2 >>> 0) === newLinkId);
    const diskProfile = profileWriter.readProfileAttires(fs.readFileSync(files.profiles), wrestlerId).filter((entry) => Number(entry.linkId) === newLinkId);
    if (!diskCostume || diskCostume.attireNum !== targetAttireNum || diskMapping.length !== 1 || diskProfile.length !== 1) {
      throw new Error('The saved duplicate did not reopen from disk.');
    }
    return {
      root: payloadRoot,
      ...receipt,
      duplicate: {
        wrestlerId,
        sourceAttireNum,
        attireNum: targetAttireNum,
        sourceLinkId: linkId,
        linkId: newLinkId,
        reopened: { costumes: true, mapping: true, profiles: true, sdbChanged: false }
      }
    };
  }

  // Remove one alternate attire from the three linked registration tables. All
  // three must agree on the link ID before anything is written; the shared SDB
  // and the outfit files are left untouched.
  function removeAttire(folder, payload) {
    const { payloadRoot, projectRoot } = resolvePayloadRoot(folder);
    const wrestlerId = Number(payload.wrestlerId);
    const rowIndex = Number(payload.costumeRow);
    if (!Number.isInteger(wrestlerId) || wrestlerId < 0 || wrestlerId > 0xffff) throw new Error('Wrestler ID must fit uint16.');
    if (!Number.isInteger(rowIndex) || rowIndex < 0) throw new Error('Choose the CostumesTable row to remove.');
    const files = attireProjectFiles(payloadRoot);
    const inputs = readAttireInputs(files);
    const costumeRows = readCostumeRows(inputs.costumes).entries;
    const target = costumeRows.find((row) => row.row === rowIndex);
    if (!target) throw new Error(`CostumesTable row ${rowIndex} is not readable.`);
    if (target.rosterId !== wrestlerId) throw new Error(`CostumesTable row ${rowIndex} belongs to wrestler ${target.rosterId}, not ${wrestlerId}.`);
    if (target.attireNum === null || target.attireNum === undefined) throw new Error(`CostumesTable row ${rowIndex} has no attire number; removal is unsupported.`);
    if (target.linkId === null || target.linkId === undefined) throw new Error(`CostumesTable row ${rowIndex} has no link ID; removal is unsupported.`);
    if (target.attireNum === 0) throw new Error('The default attire (slot 0) cannot be removed.');
    const expectedLinkId = payload.expectedLinkId === undefined || payload.expectedLinkId === null || payload.expectedLinkId === ''
      ? target.linkId >>> 0
      : Number(payload.expectedLinkId);
    if ((target.linkId >>> 0) !== expectedLinkId) throw new Error(`CostumesTable row ${rowIndex} changed since the inventory loaded; refresh before removing.`);
    const linkId = target.linkId >>> 0;

    const mappingWriter = tool('append-2k26-character-mapping-entry');
    const mappingRows = mappingWriter.readRows(inputs.mapping);
    const mappingMatches = mappingRows.filter((row) => row.wrestlerId === wrestlerId && (row.fields.newUnk2 >>> 0) === linkId);
    if (mappingMatches.length !== 1) throw new Error(`Attire link ${linkId} is not registered exactly once in CharacterMapping (found ${mappingMatches.length}); removal would orphan a row.`);
    const profileWriter = tool('append-2k26-profile-attire');
    const profileMatches = profileWriter.readProfileAttires(inputs.profiles, wrestlerId).filter((entry) => Number(entry.linkId) === linkId);
    if (profileMatches.length !== 1) throw new Error(`Attire link ${linkId} is not registered exactly once in the wrestler profile (found ${profileMatches.length}); removal would orphan an entry.`);

    const remover = tool('remove-2k26-attire-entry');
    const outputs = {
      costumes: remover.removeCostumeEntry(inputs.costumes, {
        rowIndex,
        expectedLinkId: linkId,
        expectedWrestlerId: wrestlerId,
        expectedAttireNum: target.attireNum
      }).buffer,
      mapping: remover.removeCharacterMappingAttire(inputs.mapping, {
        rowIndex: mappingMatches[0].rowIndex,
        expectedWrestlerId: wrestlerId,
        expectedLinkId: linkId
      }).buffer,
      profiles: remover.removeProfileAttire(inputs.profiles, { wrestlerId, linkId }).buffer
    };

    const receipt = commitAttireSet(files, inputs, outputs, {
      operation: 'remove-attire',
      wrestlerId,
      attireNum: target.attireNum,
      linkId,
      removedCostumeRow: rowIndex,
      removedMappingRow: mappingMatches[0].rowIndex,
      sdbChanged: false,
      limits: [
        'the three registration rows are removed; outfit files and the shared SDB are untouched',
        'removal shrinks each table by four bytes and leaves the old row bytes unreferenced',
        'current-game acceptance is unverified'
      ]
    }, projectRoot);

    const diskCostume = readCostumeRows(fs.readFileSync(files.costumes)).entries.some((row) => (row.linkId >>> 0) === linkId);
    const diskMapping = mappingWriter.readRows(fs.readFileSync(files.mapping)).some((row) => (row.fields.newUnk2 >>> 0) === linkId);
    const diskProfile = profileWriter.readProfileAttires(fs.readFileSync(files.profiles), wrestlerId).some((entry) => Number(entry.linkId) === linkId);
    if (diskCostume || diskMapping || diskProfile) throw new Error('The removed attire link is still present after saving.');
    return {
      root: payloadRoot,
      ...receipt,
      removal: {
        wrestlerId,
        attireNum: target.attireNum,
        linkId,
        costumeRowsAfter: readCostumeRows(fs.readFileSync(files.costumes)).count,
        removed: { costumes: true, mapping: true, profiles: true },
        sdbChanged: false
      }
    };
  }

  // Delete one complete wrestler registration. This is the negative of
  // applyWrestlerSlot: the CharacterMapping row(s), the one linked
  // CharProfileTable row, and every other table row that can be proven to
  // belong to that same wrestler and attire set.
  //
  // Tables touched (each one re-read and verified after the write):
  //   Characters/CharacterMapping.jsfb  mandatory, all rows for the wrestler
  //   Roster/CharProfileTable.jsfb      mandatory, the single linked row
  //   Characters/CostumesTable.jsfb     optional, only rows whose wrestler ID,
  //                                     link ID and attire number match the
  //                                     CharacterMapping rows being removed
  //   Roster/FaceTextures.jsfb          optional, only its one identity row
  //   Roster/CharProfilePro.jsfb        optional, only a row carrying the
  //                                     measured mirrored wrestler ID
  //
  // Tables left untouched and reported as limits: Sdb/ENG.sdb (the menu string
  // is shared and stays), movesets, entrance/victory data, teams, arena data,
  // and every character/outfit asset. A row that cannot be proven to belong to
  // this wrestler and attire set refuses the whole operation before any write.
  function deleteWrestlerSlot(folder, payload) {
    const { payloadRoot, projectRoot } = resolvePayloadRoot(folder);
    const input = payload || {};
    const wrestlerId = Number(input.wrestlerId);
    if (!Number.isInteger(wrestlerId) || wrestlerId < 0 || wrestlerId > 0xffff) throw new Error('Wrestler ID must fit uint16.');
    if (input.expectedWrestlerId === undefined || input.expectedWrestlerId === null || input.expectedWrestlerId === '') {
      throw new Error('Deleting a wrestler slot requires the exact wrestler ID currently shown (expectedWrestlerId).');
    }
    const expectedWrestlerId = Number(input.expectedWrestlerId);
    if (expectedWrestlerId !== wrestlerId) {
      throw new Error(`Expected wrestler ID ${input.expectedWrestlerId} does not match the requested slot ${wrestlerId}; nothing was written.`);
    }
    const protectedReason = protectedWrestlerIdReason(wrestlerId);
    if (protectedReason) throw new Error(protectedReason + '; nothing was written.');
    const removeAll = input.removeAll === true;

    const mappingFile = path.join(payloadRoot, 'Characters', 'CharacterMapping.jsfb');
    const profileFile = path.join(payloadRoot, 'Roster', 'CharProfileTable.jsfb');
    if (!fs.existsSync(mappingFile)) throw new Error('CharacterMapping.jsfb is missing: Characters/CharacterMapping.jsfb');
    if (!fs.existsSync(profileFile)) throw new Error('CharProfileTable.jsfb is missing: Roster/CharProfileTable.jsfb');
    const optionalFiles = {
      costumes: path.join(payloadRoot, 'Characters', 'CostumesTable.jsfb'),
      facetextures: path.join(payloadRoot, 'Roster', 'FaceTextures.jsfb'),
      charprofilepro: path.join(payloadRoot, 'Roster', 'CharProfilePro.jsfb')
    };
    const present = { charmapping: mappingFile, charprofiletable: profileFile };
    for (const [key, file] of Object.entries(optionalFiles)) if (fs.existsSync(file)) present[key] = file;
    const inputs = Object.fromEntries(Object.entries(present).map(([key, file]) => [key, fs.readFileSync(file)]));

    const remover = tool('remove-2k26-attire-entry');
    const mappingWriter = tool('append-2k26-character-mapping-entry');

    // CharacterMapping owns the roster row and is the source of truth for the
    // attire set. Every row must belong to this wrestler, carry a nonzero
    // unique link ID, and use an attire slot we can name.
    const mappingRows = mappingWriter.readRows(inputs.charmapping);
    const mappingMatches = mappingRows.filter((row) => row.wrestlerId === wrestlerId);
    if (!mappingMatches.length) throw new Error(`Wrestler ${wrestlerId} has no CharacterMapping row in this project; nothing was written.`);
    const attires = mappingMatches.map((row) => {
      const linkId = Number(row.fields.newUnk2);
      const attireNum = row.fields.attireNum === undefined ? 0 : Number(row.fields.attireNum);
      if (!Number.isInteger(linkId) || linkId <= 0 || linkId > 0xffffffff) throw new Error(`CharacterMapping row ${row.rowIndex} has no usable attire link ID; nothing was written.`);
      if (!Number.isInteger(attireNum) || attireNum < 0 || attireNum > 25) throw new Error(`CharacterMapping row ${row.rowIndex} has an out-of-range attire number; nothing was written.`);
      return { rowIndex: row.rowIndex, linkId: linkId >>> 0, attireNum };
    });
    if (new Set(attires.map((attire) => attire.attireNum)).size !== attires.length) {
      throw new Error(`Wrestler ${wrestlerId} has duplicate attire numbers in CharacterMapping; nothing was written.`);
    }
    if (new Set(attires.map((attire) => attire.linkId)).size !== attires.length) {
      throw new Error(`Wrestler ${wrestlerId} shares an attire link ID between its own rows; nothing was written.`);
    }
    if (attires.length > 1 && !removeAll) {
      throw new Error(`Wrestler ${wrestlerId} still has ${attires.length} attires (${attires.map((attire) => attire.attireNum).join(', ')}); enable removeAll to delete the whole slot.`);
    }
    const ownLinks = new Set(attires.map((attire) => attire.linkId));
    for (const row of mappingRows) {
      if (row.wrestlerId === wrestlerId) continue;
      const linkId = Number(row.fields.newUnk2) >>> 0;
      if (ownLinks.has(linkId)) throw new Error(`Attire link ID ${linkId} is also referenced by wrestler ${row.wrestlerId}; nothing was written.`);
    }

    // CharProfileTable must own exactly one row for the wrestler, and every
    // profile-attire link it carries must be part of the Mapping link set being
    // removed. A missing row or an unrelated link is unproven and refuses.
    const profileRows = remover.readProfileSlotRows(inputs.charprofiletable);
    const profileMatches = profileRows.filter((row) => row.wrestlerId === wrestlerId);
    if (profileMatches.length !== 1) {
      throw new Error(`Wrestler ${wrestlerId} must have exactly one CharProfileTable row; found ${profileMatches.length}. Nothing was written.`);
    }
    const profile = profileMatches[0];
    const profileLinks = [...new Set(profile.attireLinkIds.map((value) => Number(value)))].sort((a, b) => a - b);
    const wantedLinks = [...ownLinks].sort((a, b) => a - b);
    // Every profile-attire entry must belong to a CharacterMapping row that is
    // being removed. A profile link outside that set would be made unreachable
    // without its registration, so it refuses. Mapping attires without a profile
    // entry are allowed: there is nothing extra to orphan.
    const extraProfileLinks = profileLinks.filter((linkId) => !ownLinks.has(linkId));
    if (extraProfileLinks.length) {
      throw new Error(`Wrestler ${wrestlerId}'s profile attire links (${extraProfileLinks.join(', ')}) do not match its CharacterMapping links (${wantedLinks.join(', ')}); the rows are not provably linked, so nothing was written.`);
    }

    // CostumesTable is only editable where every row for this wrestler proves
    // the same wrestler ID, link ID and attire number as a removed mapping row.
    let costumePlan = null;
    if (present.costumes) {
      const parsed = readCostumeRows(inputs.costumes);
      if (parsed.unreadableRows) throw new Error(`CostumesTable has ${parsed.unreadableRows} unreadable row(s); nothing was written.`);
      const owned = parsed.entries.filter((row) => row.rosterId === wrestlerId);
      for (const row of owned) {
        const linkId = Number(row.linkId);
        const attireNum = Number(row.attireNum);
        const match = attires.find((attire) => attire.linkId === (linkId >>> 0));
        if (!Number.isInteger(linkId) || linkId <= 0 || !match || match.attireNum !== attireNum) {
          throw new Error(`CostumesTable row ${row.row} cannot be proven to belong to wrestler ${wrestlerId}'s removed attires; nothing was written.`);
        }
      }
      for (const row of parsed.entries) {
        if (row.rosterId === wrestlerId) continue;
        const linkId = Number(row.linkId) >>> 0;
        if (ownLinks.has(linkId)) throw new Error(`CostumesTable row ${row.row} for wrestler ${row.rosterId} shares attire link ID ${linkId}; nothing was written.`);
      }
      costumePlan = owned.map((row) => row.row);
      if (!costumePlan.length) costumePlan = null;
    }

    // FaceTextures has no attire field in its measured layout, so its single
    // row is identity-linked by the wrestler ID only. More than one such row is
    // ambiguous and refuses.
    let facePlan = null;
    if (present.facetextures) {
      const rows = remover.readFaceTextureSlotRows(inputs.facetextures);
      const matches = rows.filter((row) => row.wrestlerId === wrestlerId);
      if (matches.length > 1) throw new Error(`FaceTextures has ${matches.length} rows for wrestler ${wrestlerId}; the link is ambiguous, so nothing was written.`);
      if (matches.length === 1) facePlan = [matches[0].rowIndex];
    }

    // CharProfilePro: a row is provable only through the writer's mirrored
    // three-word ID. A legacy row that only holds the number in field 0 is
    // unproven and refuses instead of being guessed at.
    let profileProPlan = null;
    if (present.charprofilepro) {
      const rows = remover.readProfileProSlotRows(inputs.charprofilepro);
      const idMatches = rows.filter((row) => row.field0 === wrestlerId || row.mirroredId === wrestlerId);
      if (idMatches.length > 1) throw new Error(`CharProfilePro has ${idMatches.length} rows for wrestler ${wrestlerId}; the link is ambiguous, so nothing was written.`);
      if (idMatches.length === 1) {
        if (idMatches[0].mirroredId !== wrestlerId) {
          throw new Error(`CharProfilePro row ${idMatches[0].rowIndex} holds wrestler ID ${wrestlerId} in an unmeasured layout; slot removal is unsupported, so nothing was written.`);
        }
        profileProPlan = [idMatches[0].rowIndex];
      }
    }

    // Stage every changed table from the same pre-write buffers. Any removal
    // failure throws here, before the transaction touches disk.
    const outputs = {};
    const tableReceipts = {};
    function stageTable(key, label, relativePath, buffer, detail) {
      outputs[key] = buffer;
      tableReceipts[key] = { label, relativePath, ...detail };
    }
    stageTable('charmapping', 'CharacterMapping', 'Characters/CharacterMapping.jsfb',
      remover.removeCharacterMappingSlotRows(inputs.charmapping, { wrestlerId, rowIndexes: attires.map((attire) => attire.rowIndex) }),
      { rowsRemoved: attires.length, rowIndexes: attires.map((attire) => attire.rowIndex), attires: attires.map((attire) => ({ attireNum: attire.attireNum, linkId: attire.linkId })) });
    stageTable('charprofiletable', 'CharProfileTable', 'Roster/CharProfileTable.jsfb',
      remover.removeProfileTableSlotRows(inputs.charprofiletable, { wrestlerId, rowIndexes: [profile.rowIndex] }),
      { rowsRemoved: 1, rowIndex: profile.rowIndex, nameId: profile.nameId, profileAttireLinks: profileLinks });
    if (costumePlan) {
      stageTable('costumes', 'CostumesTable', 'Characters/CostumesTable.jsfb',
        remover.removeCostumeSlotRows(inputs.costumes, { wrestlerId, rowIndexes: costumePlan }),
        { rowsRemoved: costumePlan.length, rowIndexes: costumePlan });
    }
    if (facePlan) {
      stageTable('facetextures', 'FaceTextures', 'Roster/FaceTextures.jsfb',
        remover.removeFaceTextureSlotRows(inputs.facetextures, { wrestlerId, rowIndexes: facePlan }),
        { rowsRemoved: 1, rowIndexes: facePlan });
    }
    if (profileProPlan) {
      stageTable('charprofilepro', 'CharProfilePro', 'Roster/CharProfilePro.jsfb',
        remover.removeProfileProSlotRows(inputs.charprofilepro, { wrestlerId, rowIndexes: profileProPlan }),
        { rowsRemoved: 1, rowIndexes: profileProPlan });
    }

    const keys = ['charmapping', 'charprofiletable', 'costumes', 'facetextures', 'charprofilepro'].filter((key) => outputs[key]);
    const files = Object.fromEntries(keys.map((key) => [key, present[key]]));
    const selectedInputs = Object.fromEntries(keys.map((key) => [key, inputs[key]]));
    const filesHashes = Object.fromEntries(keys.map((key) => [key, {
      beforeSha256: sha256(inputs[key]).toLowerCase(),
      afterSha256: sha256(outputs[key]).toLowerCase()
    }]));
    const { commitPreparedFiles } = require('./attire-file-transaction');
    const transaction = commitPreparedFiles({
      keys,
      files,
      inputs: selectedInputs,
      prepared: {
        outputs,
        receipt: {
          operation: 'delete-wrestler-slot',
          wrestlerId,
          expectedWrestlerId,
          removeAll,
          attires: attires.map((attire) => ({ attireNum: attire.attireNum, linkId: attire.linkId })),
          tables: tableReceipts,
          files: filesHashes,
          sdbChanged: false,
          limits: [
            'the shared Sdb/ENG.sdb menu string is not changed or removed',
            'movesets, entrance/victory data, teams, arena data and character/outfit files are not changed',
            'references to the deleted ID in other tables (teams, movesets, entrances/victories) are not rewritten and may still name it',
            'removed table rows stay in the file as unreachable bytes; each table shrinks by four bytes per removed row',
            'current-game acceptance is unverified'
          ]
        }
      },
      backupRoot: path.join(projectRoot, '.aurora-backups'),
      label: 'delete-wrestler-slot'
    });

    // Proof must come from the saved files, not the staging buffers.
    const diskMapping = mappingWriter.readRows(fs.readFileSync(mappingFile)).filter((row) => row.wrestlerId === wrestlerId);
    const diskProfile = remover.readProfileSlotRows(fs.readFileSync(profileFile)).filter((row) => row.wrestlerId === wrestlerId);
    if (diskMapping.length) throw new Error(`Wrestler ${wrestlerId} still has ${diskMapping.length} CharacterMapping row(s) after saving.`);
    if (diskProfile.length) throw new Error(`Wrestler ${wrestlerId} still has a CharProfileTable row after saving.`);
    const reopened = { charmapping: true, charprofiletable: true };
    if (costumePlan) {
      const left = readCostumeRows(fs.readFileSync(present.costumes)).entries.filter((row) => row.rosterId === wrestlerId);
      if (left.length) throw new Error(`Wrestler ${wrestlerId} still has ${left.length} CostumesTable row(s) after saving.`);
      reopened.costumes = true;
    }
    if (facePlan) {
      const left = remover.readFaceTextureSlotRows(fs.readFileSync(present.facetextures)).filter((row) => row.wrestlerId === wrestlerId);
      if (left.length) throw new Error(`Wrestler ${wrestlerId} still has a FaceTextures row after saving.`);
      reopened.facetextures = true;
    }
    if (profileProPlan) {
      const left = remover.readProfileProSlotRows(fs.readFileSync(present.charprofilepro)).filter((row) => row.mirroredId === wrestlerId);
      if (left.length) throw new Error(`Wrestler ${wrestlerId} still has a CharProfilePro row after saving.`);
      reopened.charprofilepro = true;
    }

    return {
      root: payloadRoot,
      ...transaction,
      deletion: {
        wrestlerId,
        expectedWrestlerId,
        removeAll,
        attires: attires.map((attire) => ({ attireNum: attire.attireNum, linkId: attire.linkId })),
        removed: { ...reopened, sdbChanged: false },
        untouched: {
          sdb: true,
          movesets: true,
          entrances: true,
          victories: true,
          teams: true,
          arena: true,
          assets: true
        }
      }
    };
  }

  // User-facing name for the CharacterMapping ID change. The underlying writer
  // refuses same-table duplicates and stale rows; this entry point adds the
  // cross-table collision receipt so the UI can state what was checked.
  function assignWrestlerSlot(folder, payload) {
    const result = applyCharacterMappingReplaceId(folder, payload);
    return {
      root: result.root,
      operation: {
        ...result.operation,
        action: 'roster-slot-assign',
        collisionTablesChecked: result.operation.collisionCheck
          .filter((item) => item.exists)
          .map((item) => ({ label: item.label, relativePath: item.relativePath, contains: item.contains }))
      }
    };
  }

  function readAttributes(folder, wrestlerId) {
    const {payloadRoot}=resolvePayloadRoot(folder);
    const file=path.join(payloadRoot,'Roster/CharProfileTable.jsfb'),bytes=fs.readFileSync(file);
    return {root:payloadRoot,sha256:sha256(bytes),...tool('edit-2k26-profile-attributes').inspectAttributes(bytes,wrestlerId)};
  }

  function saveAttributes(folder, payload) {
    const {payloadRoot,projectRoot}=resolvePayloadRoot(folder);
    const file=path.join(payloadRoot,'Roster/CharProfileTable.jsfb');
    for(let at=file;;at=path.dirname(at)){
      if(fs.lstatSync(at).isSymbolicLink())throw new Error('Linked profile paths cannot be edited');
      if(path.dirname(at)===at)break;
    }
    const before=fs.readFileSync(file),beforeSha256=sha256(before);
    if(!payload||payload.expectedSha256!==beforeSha256)throw new Error('Profile table changed; load the attributes again before saving');
    const result=tool('edit-2k26-profile-attributes').patchAttributes(before,payload);
    const afterSha256=sha256(result.buffer),backup=backupFile(file,projectRoot,'attributes');
    if(sha256(fs.readFileSync(backup))!==beforeSha256)throw new Error('Attribute backup verification failed');
    const temporary=file+'.aurora-attributes-'+crypto.randomBytes(8).toString('hex')+'.tmp';
    try {
      fs.writeFileSync(temporary,result.buffer,{flag:'wx'});
      if(sha256(fs.readFileSync(temporary))!==afterSha256)throw new Error('Attribute staging verification failed');
      if(sha256(fs.readFileSync(file))!==beforeSha256)throw new Error('Profile table changed during attribute preparation');
      fs.renameSync(temporary,file);
      if(sha256(fs.readFileSync(file))!==afterSha256)throw new Error('Saved attributes failed verification; inspect the retained backup');
    } finally {if(fs.existsSync(temporary))fs.unlinkSync(temporary);}
    return {root:payloadRoot,backup,beforeSha256,sha256:afterSha256,changed:result.changed,...result.profile};
  }

  function previewAttributesImport(folder,payload,document) {
    const profile=readAttributes(folder,payload.wrestlerId);
    if(profile.sha256!==payload.expectedSha256)throw new Error('Profile table changed; reload before importing attributes');
    return tool('profile-attributes-json-2k26').decodeAttributes(document,profile);
  }
  function exportAttributes(folder,payload) {
    const profile=readAttributes(folder,payload.wrestlerId);
    if(profile.sha256!==payload.expectedSha256)throw new Error('Profile table changed; reload before exporting attributes');
    const changes=payload.changes||{};
    let view=profile;
    if(Object.keys(changes).length){
      const {payloadRoot}=resolvePayloadRoot(folder),bytes=fs.readFileSync(path.join(payloadRoot,'Roster/CharProfileTable.jsfb'));
      if(sha256(bytes)!==profile.sha256)throw new Error('Profile table changed during export');
      try { view=tool('edit-2k26-profile-attributes').patchAttributes(bytes,payload).profile; }
      catch(error){if(error.message!=='No attribute values changed')throw error;}
    }
    return tool('profile-attributes-json-2k26').encodeAttributes(view);
  }
  function calculateAttributesRating(values) { return tool('profile-ovr-2k26').calculateRating(values); }

  function readMovesetProfile(folder,wrestlerId) {
    const {payloadRoot}=resolvePayloadRoot(folder),file=path.join(payloadRoot,'Roster/CharMoveSetDataTable.jsfb'),bytes=fs.readFileSync(file);
    return {root:payloadRoot,wrestlerId,sha256:sha256(bytes),document:tool('moveset-2k26').readMoveset(bytes,wrestlerId)};
  }
  function saveMovesetProfile(folder,payload) {
    const {payloadRoot,projectRoot}=resolvePayloadRoot(folder),file=path.join(payloadRoot,'Roster/CharMoveSetDataTable.jsfb');
    for(let at=file;;at=path.dirname(at)){if(fs.lstatSync(at).isSymbolicLink())throw new Error('Linked moveset paths cannot be edited');if(path.dirname(at)===at)break;}
    const before=fs.readFileSync(file),beforeSha256=sha256(before);
    if(!payload||payload.expectedSha256!==beforeSha256)throw new Error('Moveset table changed; reload before saving');
    const result=tool('moveset-2k26').replaceMoveset(before,payload.wrestlerId,payload.document),afterSha256=sha256(result.buffer);
    const backup=backupFile(file,projectRoot,'moveset-profile');if(sha256(fs.readFileSync(backup))!==beforeSha256)throw new Error('Moveset backup verification failed');
    const temporary=file+'.aurora-moveset-'+crypto.randomBytes(8).toString('hex')+'.tmp';
    try{
      fs.writeFileSync(temporary,result.buffer,{flag:'wx'});
      if(sha256(fs.readFileSync(temporary))!==afterSha256)throw new Error('Moveset staging verification failed');
      if(sha256(fs.readFileSync(file))!==beforeSha256)throw new Error('Moveset changed during preparation');
      fs.renameSync(temporary,file);if(sha256(fs.readFileSync(file))!==afterSha256)throw new Error('Moveset save verification failed; inspect the retained backup');
    }finally{if(fs.existsSync(temporary))fs.unlinkSync(temporary);}
    return {root:payloadRoot,wrestlerId:payload.wrestlerId,sha256:afterSha256,beforeSha256,backup,document:result.graph};
  }
  function normalizeMovesetDocument(document) { return tool('moveset-2k26').normalize(document); }
  function importMovesetDocument(current, input, mode='replace') {
    if(input && input.format===tool('moveset-2k26').FORMAT)return {document:normalizeMovesetDocument(input),format:'aurora',warnings:[]};
    return tool('moveset-json-2k26').applyNamed(current,input,{mode});
  }
  function exportMovesetDocument(payload) {
    if(payload?.format==='aurora')return normalizeMovesetDocument(payload.document);
    if(payload?.format!=='tribute')throw new Error('Choose a supported moveset JSON format.');
    return tool('moveset-json-2k26').encodeNamed(payload.document);
  }

  function entVicInputs(folder) {
    const roots=resolvePayloadRoot(folder),paths={entrance:'Entrances/EntranceListData.jsfb',victory:'Entrances/VictoryListData.jsfb',movies:'Movies/MovieDataTable.jsfb',profiles:'Roster/CharProfileTable.jsfb'};
    const files=Object.fromEntries(Object.entries(paths).map(([key,relative])=>[key,path.join(roots.payloadRoot,relative)]));
    const inputs=Object.fromEntries(Object.entries(files).map(([key,file])=>[key,fs.readFileSync(file)]));
    return {...roots,files,inputs,hashes:Object.fromEntries(Object.entries(inputs).map(([key,buffer])=>[key,crypto.createHash('sha256').update(buffer).digest('hex')]))};
  }
  function readEntVicProfile(folder,wrestlerId) {
    const source=entVicInputs(folder);return {root:source.payloadRoot,wrestlerId,hashes:source.hashes,...tool('entvic-profile-2k26').inspectEntVic(source.inputs,wrestlerId)};
  }
  function normalizeEntVicDocument(document){return tool('entvic-profile-2k26').normalize(document);}
  function prepareEntVicProfile(folder,payload,save=false) {
    const source=entVicInputs(folder);
    if(!payload?.expectedHashes||Object.keys(source.hashes).some(key=>payload.expectedHashes[key]!==source.hashes[key]))throw new Error('Entrance/victory project files changed; reload before importing or saving.');
    const prepared=tool('entvic-profile-2k26').prepareEntVic(source.inputs,{wrestlerId:payload.wrestlerId,document:payload.document});
    if(!save)return {wrestlerId:payload.wrestlerId,document:prepared.document,receipt:prepared.receipt,hashes:source.hashes};
    const {commitPreparedFiles}=require('./attire-file-transaction');
    const transaction=commitPreparedFiles({keys:Object.keys(source.files),files:source.files,inputs:source.inputs,prepared,backupRoot:path.join(source.projectRoot,'.aurora-backups')});
    const loaded=readEntVicProfile(folder,payload.wrestlerId);
    return {...loaded,receipt:prepared.receipt,transaction};
  }

  let jsfbCache = null;
  function jsfbEditor() {
    if (!jsfbCache) {
      const { createJsfbEditorService } = require('./jsfb-editor-service');
      jsfbCache = createJsfbEditorService({ appRoot, bundledToolPath });
    }
    return jsfbCache;
  }

  // Every addressable field of one roster table, with table/vector references marked. The roster
  // screens could append and edit named attributes, but never touch an individual record field.
  function listTableFields(payload) {
    const input = payload || {};
    const root = String(input.root || '');
    if (!root) throw new Error('Choose the folder that contains the roster tables.');
    const key = String(input.key || '');
    const table = TABLES[key];
    if (!table) throw new Error('Unknown roster table: ' + key + '. Choose one of ' + Object.keys(TABLES).join(', ') + '.');
    const file = path.join(root, ...table.relativePath.split('/'));
    if (!fs.existsSync(file)) throw new Error('That table is not present in this folder: ' + table.relativePath);
    // Very large containers (Multi-MB move and moveset tables) cannot be walked in full on a
    // click, so the listing is bounded and says when it is partial.
    const maxTables = Number(input.maxTables) > 0 ? Number(input.maxTables) : 4000;
    const listing = jsfbEditor().listFieldsBounded(file, { maxTables });
    return {
      key,
      label: table.label,
      relativePath: table.relativePath,
      file,
      count: listing.fields.length,
      tables: listing.tables,
      truncated: listing.truncated,
      fields: listing.fields
    };
  }

  // Same-width write of one field into a copy. The field writer refuses any patch that would
  // change the table graph; the value is read back from the copy before it is kept.
  function writeTableField(payload) {
    const input = payload || {};
    const root = String(input.root || '');
    if (!root) throw new Error('Choose the folder that contains the roster tables.');
    const key = String(input.key || '');
    const table = TABLES[key];
    if (!table) throw new Error('Unknown roster table: ' + key + '.');
    const source = path.join(root, ...table.relativePath.split('/'));
    if (!fs.existsSync(source)) throw new Error('That table is not present in this folder: ' + table.relativePath);
    const output = path.resolve(String(input.output || ''));
    if (!input.output) throw new Error('Choose where to save the edited copy.');
    if (output === source) throw new Error('Choose a different output file; the source table is never overwritten.');
    if (fs.existsSync(output)) throw new Error('Refusing to overwrite an existing output file.');
    const tableOffset = Number(input.table);
    const field = Number(input.field);
    if (!Number.isInteger(tableOffset) || !Number.isInteger(field)) throw new Error('A field edit needs the table offset and field id.');

    const before = crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex');
    const patch = { table: tableOffset, field };
    if (input.sub !== undefined && input.sub !== null && input.sub !== '') {
      const sub = Number(input.sub);
      if (!Number.isInteger(sub) || sub < 0) throw new Error('A slot number must be a whole number, 0 or greater.');
      patch.sub = sub;
    }
    if (input.hash !== undefined) patch.hash = String(input.hash).trim();
    else if (input.float !== undefined) patch.float = Number(input.float);
    else if (input.value !== undefined) patch.value = Number(input.value);
    else throw new Error('Enter a new value, a float, or a path hash.');

    const result = jsfbEditor().writeFields(source, output, [patch]);
    const listed = jsfbEditor().listFields(output).fields.find((row) => row.table === tableOffset && row.field === field) || null;
    let readBack = listed;
    if (listed && patch.sub !== undefined) {
      const slot = (listed.slots || []).find((entry) => entry.sub === patch.sub) || null;
      readBack = slot ? { ...listed, sub: patch.sub, value: slot.value, f32: slot.f32, hex: slot.hex } : null;
    }
    const touched = (result.touched && result.touched[0]) || null;
    let readBackMatches = false;
    if (readBack) {
      if (patch.hash !== undefined) readBackMatches = Boolean(touched && readBack.u64le && String(touched.to).toLowerCase() === String(readBack.u64le).toLowerCase());
      else if (patch.float !== undefined) readBackMatches = Math.fround(readBack.f32) === Math.fround(patch.float);
      else readBackMatches = readBack.value === (Number(patch.value) >>> 0);
    }
    return {
      ok: true,
      key,
      input: source,
      output,
      table: tableOffset,
      field,
      sub: patch.sub,
      readBack,
      readBackMatches,
      originalUnchanged: before === crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex'),
      bytesAfter: fs.statSync(output).size
    };
  }

  // Character type: the UNLOCK/TYPE byte Tribute's Roster Manager writes.
  // It is child field 13 of the CharProfileTable row. Rows that lack the field
  // get a rebuilt child table with the field added, appended and repointed, so
  // nothing that already exists moves.
  const CHARACTER_TYPES = ['LOCKED', 'WRESTLER', 'MANAGER', 'NPC', 'UNK4', 'REFEREE'];

  function profileTableFile(folder) {
    const { payloadRoot, projectRoot } = resolvePayloadRoot(folder);
    return { payloadRoot, projectRoot, file: path.join(payloadRoot, 'Roster', 'CharProfileTable.jsfb') };
  }

  function findProfileRow(buffer, wrestlerId) {
    const root = lib().tableAt(buffer, lib().readHeader(buffer, 'Char').root);
    if (!root) throw new Error('CharProfileTable has no readable root table.');
    const first = root.fields[0];
    if (!first) throw new Error('CharProfileTable root has no fields.');
    const target = first.at + buffer.readUInt32LE(first.at);
    const wrapper = lib().tableAt(buffer, target);
    let vectorAt = target;
    if (wrapper) {
      const f = wrapper.fields[0];
      if (!f) throw new Error('CharProfileTable wrapper has no vector.');
      vectorAt = f.at + buffer.readUInt32LE(f.at);
    }
    const count = buffer.readUInt32LE(vectorAt);
    for (let i = 0; i < count; i += 1) {
      const at = vectorAt + 4 + i * 4;
      const row = lib().tableAt(buffer, at + buffer.readUInt32LE(at));
      if (!row) continue;
      const idf = row.fields.find((f) => f.field === 0 && f.size === 2);
      if (!idf || buffer.readUInt16LE(idf.at) !== Number(wrestlerId)) continue;
      const pf = row.fields.find((f) => f.field === 1 && f.size === 4);
      if (!pf) continue;
      const child = lib().tableAt(buffer, pf.at + buffer.readUInt32LE(pf.at));
      if (!child) continue;
      const tf = child.fields.find((f) => f.field === 13 && f.size === 1);
      return { row, parentField: pf, child, typeField: tf || null };
    }
    return null;
  }

  function readCharacterType(folder, wrestlerId) {
    const { file, payloadRoot } = profileTableFile(folder);
    const bytes = fs.readFileSync(file);
    const found = findProfileRow(bytes, wrestlerId);
    if (!found) throw new Error('No CharProfileTable row for wrestler ' + wrestlerId + '.');
    return {
      root: payloadRoot,
      wrestlerId: Number(wrestlerId),
      sha256: sha256(bytes),
      types: CHARACTER_TYPES,
      type: found.typeField ? bytes[found.typeField.at] : 0,
      hasTypeField: Boolean(found.typeField)
    };
  }

  function saveCharacterType(folder, payload) {
    const input = payload || {};
    const type = Number(input.type);
    if (!Number.isInteger(type) || type < 0 || type >= CHARACTER_TYPES.length) throw new Error('Choose a character type.');
    const { file, projectRoot, payloadRoot } = profileTableFile(folder);
    const before = fs.readFileSync(file);
    if (input.expectedSha256 && sha256(before) !== input.expectedSha256) throw new Error('CharProfileTable changed on disk; reload before saving.');
    const found = findProfileRow(before, input.wrestlerId);
    if (!found) throw new Error('No CharProfileTable row for wrestler ' + input.wrestlerId + '.');

    let out;
    if (found.typeField) {
      out = Buffer.from(before);
      out.writeUInt8(type, found.typeField.at);
    } else {
      const child = found.child;
      const objectLength = child.osize - 4;
      const newVsize = child.vsize + 2;
      const block = Buffer.alloc(4 + objectLength + 1 + newVsize);
      before.copy(block, 4, child.table + 4, child.table + 4 + objectLength);
      block[4 + objectLength] = type;
      const vtable = 4 + objectLength + 1;
      block.writeUInt16LE(newVsize, vtable);
      block.writeUInt16LE(child.osize + 1, vtable + 2);
      for (let i = 0; i < (child.vsize - 4) / 2; i += 1) {
        block.writeUInt16LE(before.readUInt16LE(child.vtable + 4 + i * 2), vtable + 4 + i * 2);
      }
      block.writeUInt16LE(4 + objectLength, vtable + 4 + 13 * 2);
      block.writeInt32LE(-vtable, 0);
      out = Buffer.concat([before, block]);
      out.writeUInt32LE((before.length - found.parentField.at) >>> 0, found.parentField.at);
    }

    const backup = backupFile(file, projectRoot, 'character-type');
    const temporary = file + '.aurora-type-' + crypto.randomBytes(8).toString('hex') + '.tmp';
    fs.writeFileSync(temporary, out);
    fs.renameSync(temporary, file);
    const after = fs.readFileSync(file);
    const check = findProfileRow(after, input.wrestlerId);
    if (!check || !check.typeField || after[check.typeField.at] !== type) throw new Error('Saved type did not reopen as ' + type + '.');
    return {
      root: payloadRoot,
      wrestlerId: Number(input.wrestlerId),
      type,
      typeName: CHARACTER_TYPES[type],
      backup,
      sha256Before: sha256(before),
      sha256After: sha256(after)
    };
  }

  return { status, apply, applyWrestlerSlot, deleteWrestlerSlot, assignWrestlerSlot, applyCharacterDetails, applyCharacterMappingEdit, applyCharacterMappingReplaceId, applyCharacterMappingNew, applyArenaSlot, applyArenaRename, applyAttire, preparedAttire, duplicateAttire, removeAttire, readAttributes, saveAttributes, previewAttributesImport, exportAttributes, calculateAttributesRating, readMovesetProfile, saveMovesetProfile, normalizeMovesetDocument, importMovesetDocument, exportMovesetDocument, readEntVicProfile, prepareEntVicProfile, normalizeEntVicDocument, listTableFields, writeTableField, readCharacterType, saveCharacterType, characterTypes: CHARACTER_TYPES, tables: TABLES };
}

module.exports = { createRosterEditorService, TABLES };
