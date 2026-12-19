'use strict';

const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const crypto = require('crypto');
const { readMusicListFromCak: readMusicListFromCakModule } = require('./music-cak');
const { validateOrder, MAX_CAKS, MAX_PACKAGES } = require('./mod-manifest-manager');

const CONFIG_KEYS = ['extraction', 'binsEntrance', 'binsVictory', 'gameRoot', 'mods'];

// ---------------------------------------------------------------------------
// Advanced entrance profile (EntranceListData.jsfb "Entr", vector section 8).
//
// Field map measured on the v116 extract and cross-checked 2026-11-08 against
// the owner-supplied decode of the same file: all 754 section-8 rows and all
// 18,096 light channels matched exactly. Row layout:
//   f0  wrestler_id            u16
//   f1  entrance_name_sdb      u32
//   f2  entrance_type          u8    (optional; values 0..5 observed)
//   f3  hide_id                u64
//   f4  entrance_id            u32
//   f5  title_entrance_id      u32
//   f6  double_champion_ent_id u32
//   f7  mitb_entrance_id       u32
//   f8  music_index_id         u32
//   f9  movie_wrestler_id      u16
//   f10 unk_0                  u16   (optional; semantics unknown)
//   f11 light_show             uoffset -> { f0..f3 light groups, f4 postprocess_id u32 }
//   f12 unk_1                  u32   (optional; semantics unknown)
//   f13 unk_2                  u32   (optional; semantics unknown)
// Each light group table holds 6 uoffsets; each light table holds optional
// r/g/b u8 channels. Only fields already present can be written in place.
// ---------------------------------------------------------------------------
const ADVANCED_LIGHT_GROUPS = 4;
const ADVANCED_LIGHTS_PER_GROUP = 6;
const ADVANCED_LIGHT_CHANNELS = ['r', 'g', 'b'];
const ADVANCED_UNKNOWN_FIELDS = [
  { field: 10, label: 'unk_0', width: 2, type: 'u16' },
  { field: 12, label: 'unk_1', width: 4, type: 'u32' },
  { field: 13, label: 'unk_2', width: 4, type: 'u32' }
];

function entrTable(buffer, table) {
  const length = buffer.length;
  if (!Number.isInteger(table) || table < 4 || table + 8 > length) return null;
  const soffset = buffer.readInt32LE(table);
  if (!soffset) return null;
  const vtable = table - soffset;
  if (vtable < 0 || vtable + 4 > length) return null;
  const vtableBytes = buffer.readUInt16LE(vtable);
  const objectBytes = buffer.readUInt16LE(vtable + 2);
  if (!vtableBytes || vtableBytes < 4 || vtableBytes > 4096 || vtableBytes % 2) return null;
  if (!objectBytes || objectBytes < 4 || vtable + vtableBytes > length) return null;
  const fields = [];
  for (let slot = vtable + 4; slot < vtable + vtableBytes; slot += 2) {
    const relative = buffer.readUInt16LE(slot);
    fields.push(relative ? table + relative : null);
  }
  return { table, vtable, vtableBytes, objectBytes, fields };
}

function entrField(buffer, info, field) {
  if (!info) return null;
  const position = info.fields[field];
  return position === undefined || position === null || position + 1 > buffer.length ? null : position;
}

function entrOffsetTarget(buffer, info, field) {
  const position = entrField(buffer, info, field);
  if (position === null || position + 4 > buffer.length) return null;
  const target = position + buffer.readUInt32LE(position);
  return target + 4 <= buffer.length ? target : null;
}

function locateAdvancedTemplateRow(buffer, entryId) {
  if (buffer.length < 12 || buffer.subarray(4, 8).toString('ascii') !== 'Entr') {
    throw new Error('Advanced profile: the Entry Studio working copy is not an EntranceListData.jsfb (missing Entr identifier).');
  }
  const root = entrTable(buffer, buffer.readUInt32LE(0));
  const sectionTarget = entrOffsetTarget(buffer, root, 8);
  if (sectionTarget === null) throw new Error('Advanced profile: EntranceListData has no section 8 vector.');
  const wrapper = entrTable(buffer, sectionTarget);
  const vectorTarget = entrOffsetTarget(buffer, wrapper, 0);
  if (vectorTarget === null) throw new Error('Advanced profile: EntranceListData section 8 vector is unreadable.');
  const count = buffer.readUInt32LE(vectorTarget);
  if (count < 1 || count > 200000 || vectorTarget + 4 + count * 4 > buffer.length) {
    throw new Error('Advanced profile: EntranceListData section 8 vector count is implausible.');
  }
  for (let index = 0; index < count; index += 1) {
    const slot = vectorTarget + 4 + index * 4;
    const table = slot + buffer.readUInt32LE(slot);
    const info = entrTable(buffer, table);
    if (!info) continue;
    const idPosition = entrField(buffer, info, 0);
    if (idPosition === null || buffer.readUInt16LE(idPosition) !== entryId) continue;
    return { index, table, info };
  }
  throw new Error(`Advanced profile: entry ${entryId} is not present in EntranceListData section 8.`);
}

function readLightShow(buffer, info) {
  const result = {
    field: 11,
    present: false,
    postprocessId: { present: false, value: null, semantics: 'postprocess_id (owner decode label; effect unverified)' },
    groups: []
  };
  const tableTarget = entrOffsetTarget(buffer, info, 11);
  if (tableTarget === null) return result;
  const lightTable = entrTable(buffer, tableTarget);
  if (!lightTable) throw new Error('Advanced profile: this row stores a light_show offset that does not resolve to a table.');
  result.present = true;
  const postprocess = entrField(buffer, lightTable, 4);
  if (postprocess !== null) {
    result.postprocessId.present = true;
    result.postprocessId.value = buffer.readUInt32LE(postprocess);
  }
  for (let group = 0; group < ADVANCED_LIGHT_GROUPS; group += 1) {
    const groupTarget = entrOffsetTarget(buffer, lightTable, group);
    const groupRecord = { group: group + 1, present: groupTarget !== null, lights: [] };
    const groupTable = groupTarget === null ? null : entrTable(buffer, groupTarget);
    for (let light = 0; light < ADVANCED_LIGHTS_PER_GROUP; light += 1) {
      const lightRecord = { light: light + 1, present: false, r: { present: false, value: null }, g: { present: false, value: null }, b: { present: false, value: null } };
      const lightTarget = groupTable ? entrOffsetTarget(buffer, groupTable, light) : null;
      const lightTable = lightTarget === null ? null : entrTable(buffer, lightTarget);
      if (lightTable) {
        lightRecord.present = true;
        for (let channel = 0; channel < ADVANCED_LIGHT_CHANNELS.length; channel += 1) {
          const position = entrField(buffer, lightTable, channel);
          if (position === null) continue;
          lightRecord[ADVANCED_LIGHT_CHANNELS[channel]] = { present: true, value: buffer.readUInt8(position) };
        }
      }
      groupRecord.lights.push(lightRecord);
    }
    result.groups.push(groupRecord);
  }
  return result;
}

function readAdvancedProfile(buffer, entryId) {
  const located = locateAdvancedTemplateRow(buffer, entryId);
  const info = located.info;
  const numberAt = (field, reader, fallback = null) => {
    const position = entrField(buffer, info, field);
    return position === null ? fallback : reader(position);
  };
  return {
    schema: 'aurora-forge/entrance-advanced/v1',
    entryId,
    section: 8,
    index: located.index,
    row: {
      wrestlerId: numberAt(0, (at) => buffer.readUInt16LE(at)),
      entranceNameSdb: numberAt(1, (at) => buffer.readUInt32LE(at)),
      hideId: numberAt(3, (at) => buffer.readBigUInt64LE(at).toString()),
      entranceId: numberAt(4, (at) => buffer.readUInt32LE(at)),
      titleEntranceId: numberAt(5, (at) => buffer.readUInt32LE(at)),
      doubleChampionEntranceId: numberAt(6, (at) => buffer.readUInt32LE(at)),
      mitbEntranceId: numberAt(7, (at) => buffer.readUInt32LE(at)),
      musicIndexId: numberAt(8, (at) => buffer.readUInt32LE(at)),
      movieWrestlerId: numberAt(9, (at) => buffer.readUInt16LE(at))
    },
    entranceType: {
      field: 2,
      present: entrField(buffer, info, 2) !== null,
      value: numberAt(2, (at) => buffer.readUInt8(at)),
      semantics: 'entrance_type (owner decode label); values 0-5 observed, per-value meaning unverified'
    },
    lightShow: readLightShow(buffer, info),
    unknownFields: ADVANCED_UNKNOWN_FIELDS.map((spec) => {
      const position = entrField(buffer, info, spec.field);
      return {
        field: spec.field,
        label: spec.label,
        type: spec.type,
        present: position !== null,
        value: position === null ? null : (spec.width === 2 ? buffer.readUInt16LE(position) : buffer.readUInt32LE(position)),
        semantics: 'unknown'
      };
    })
  };
}

const LEGACY_DEFAULTS = {
  extraction: 'C:\\Games\\2k25-extraction',
  binsEntrance: 'C:\\AuroraForge-Aug26\\_work\\beta2-output\\aurora-beta2-library-2k19-extracted\\entrance',
  binsVictory: 'C:\\AuroraForge-Aug26\\_work\\beta2-output\\aurora-beta2-library-2k19-extracted\\victory',
  gameRoot: 'C:\\WWE 2K25 Saturday Nights Main Event',
  mods: 'C:\\WWE 2K25 Saturday Nights Main Event\\mods'
};

function createEntryStudioService(options) {
  const appRoot = options.appRoot;
  const userDataDir = options.userDataDir;
  const bundledToolPath = options.bundledToolPath;

  const configPath = path.join(userDataDir, 'entry-studio-config.json');
  const workDir = path.join(userDataDir, 'entry-studio');
  const uploadsDir = path.join(workDir, 'uploads');
  const TREE = path.join(workDir, 'BakeMe');

  function firstExisting(candidates) {
    for (const candidate of candidates) {
      if (candidate && fs.existsSync(candidate)) return candidate;
    }
    return candidates[0];
  }

  function toolsDir() {
    return firstExisting([
      path.join(appRoot, '..', '..', 'animation', 'tools'),
      bundledToolPath('sl', 'animation', 'tools'),
      bundledToolPath('entry-studio', 'tools')
    ]);
  }

  function ftrbPath() {
    return bundledToolPath('cak-v93', 'FTribTool.exe');
  }

  function readConfig() {
    let stored = {};
    try { stored = JSON.parse(fs.readFileSync(configPath, 'utf8')) || {}; } catch (_error) { stored = {}; }
    const config = {};
    for (const key of CONFIG_KEYS) {
      config[key] = typeof stored[key] === 'string' && stored[key].trim() ? stored[key].trim() : LEGACY_DEFAULTS[key];
    }
    return config;
  }

  function sharedSdbPath(required = true) {
    if (!options.sharedSdbService) throw new Error('The shared SDB service is unavailable.');
    return options.sharedSdbService.getEngSdbPath({ required });
  }

  function saveConfig(patch) {
    const config = readConfig();
    if (patch && typeof patch === 'object') {
      if (typeof patch.modsGoHere === 'string' && patch.modsGoHere.trim()) {
        if (!options.sharedSdbService) throw new Error('The shared SDB service is unavailable.');
        options.sharedSdbService.setModsGoHere(patch.modsGoHere.trim());
      }
      for (const key of CONFIG_KEYS) {
        if (typeof patch[key] === 'string' && patch[key].trim()) config[key] = patch[key].trim();
      }
    }
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n', 'utf8');
    return config;
  }

  function getDefaults() {
    const config = readConfig();
    const tools = toolsDir();
    const ftrb = ftrbPath();
    return {
      ...config,
      sharedSdb: options.sharedSdbService.getState(),
      work: workDir,
      tree: TREE,
      tools,
      ftrb,
      toolsReady: fs.existsSync(tools),
      ftrbReady: fs.existsSync(ftrb),
      treeReady: fs.existsSync(path.join(TREE, 'Entrances', 'EntranceListData.jsfb')),
      exists: {
        extraction: fs.existsSync(config.extraction),
        binsEntrance: fs.existsSync(config.binsEntrance),
        binsVictory: fs.existsSync(config.binsVictory),
        gameRoot: fs.existsSync(config.gameRoot),
        mods: fs.existsSync(config.mods)
      }
    };
  }

  const toolCache = {};
  function tool(name) {
    if (!toolCache[name]) toolCache[name] = require(path.join(toolsDir(), name));
    return toolCache[name];
  }

  function findEntryInSection(buffer, sectionIndex, entryId) {
    const sections = tool('locate-entrance-vectors.js').locateEntranceVectors(buffer);
    const records = sections[sectionIndex] || [];
    const index = records.findIndex((record) => record.id === entryId);
    return index < 0 ? null : { section: sectionIndex, index, record: records[index] };
  }

  function runNode(scriptPath, args) {
    const config = readConfig();
    return cp.spawnSync(process.execPath, [scriptPath].concat(args), {
      cwd: path.dirname(toolsDir()),
      encoding: 'utf8',
      maxBuffer: 512 * 1024 * 1024,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        AURORA_FTRIB: ftrbPath(),
        AURORA_GAME_ROOT: config.gameRoot
      }
    });
  }

  function ensureTree() {
    if (typeof options.ensureTree === 'function') return options.ensureTree(TREE);
    const config = readConfig();
    const { stageStockTree } = tool('convert-2k19-animation-to-2k25-entry.js');
    fs.mkdirSync(TREE, { recursive: true });
    stageStockTree(TREE, config.extraction);
    return TREE;
  }

  function scanBins(folder) {
    const config = readConfig();
    const dir = folder || config.binsEntrance;
    const files = [];
    const walk = (d) => {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.toLowerCase().endsWith('.bin')) files.push({ path: full, name: entry.name, size: fs.statSync(full).size });
      }
    };
    if (dir && fs.existsSync(dir)) walk(dir);
    files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return { folder: dir, files };
  }

  function addFiles(paths) {
    fs.mkdirSync(uploadsDir, { recursive: true });
    const added = [];
    for (const source of paths || []) {
      if (!source || !fs.existsSync(source) || !fs.statSync(source).isFile()) continue;
      if (!source.toLowerCase().endsWith('.bin')) continue;
      const target = path.join(uploadsDir, path.basename(source));
      fs.copyFileSync(source, target);
      added.push({ path: target, name: path.basename(source), size: fs.statSync(target).size });
    }
    return { files: added };
  }

  function listEntries() {
    ensureTree();
    if (!fs.existsSync(TREE)) return { entries: [] };
    const ePath = path.join(TREE, 'Entrances', 'EntranceListData.jsfb');
    if (!fs.existsSync(ePath)) return { entries: [] };
    const rows = tool('locate-entrance-vectors.js').locateEntranceVectors(fs.readFileSync(ePath))[8] || [];
    const sdbPath = sharedSdbPath();
    const sdb = fs.existsSync(sdbPath)
      ? new Map(tool('sdb-read.js').readSdbRecords(fs.readFileSync(sdbPath)).map((r) => [r.id >>> 0, r.text]))
      : new Map();
    const entries = rows.map((r) => ({
      id: r.id,
      nameString: r.nameString,
      name: sdb.get(r.nameString >>> 0) || null,
      type: r.type,
      motion: r.field4,
      field5: r.field5,
      field6: r.field6,
      field7: r.field7,
      field8: r.field8,
      field9: r.field9
    }));
    return { entries };
  }

  function entryState(entryId) {
    const state = { entryId, entrance: null, victory: null, name: null, descriptor: null };
    const descPath = path.join(TREE, `${entryId}-entry-descriptor.json`);
    if (fs.existsSync(descPath)) state.descriptor = JSON.parse(fs.readFileSync(descPath, 'utf8'));
    const ePath = path.join(TREE, 'Entrances', 'EntranceListData.jsfb');
    if (fs.existsSync(ePath)) {
      const buffer = fs.readFileSync(ePath);
      const found = tool('find-2k25-entrance-entry.js').findEntranceEntry(buffer, entryId);
      if (found) state.entrance = { section: found.section, index: found.index, ...found.record, hideId: String(found.record.hideId) };
      try {
        state.advanced = readAdvancedProfile(buffer, entryId);
      } catch (_error) {
        state.advanced = null;
      }
    }
    const sdbPath = sharedSdbPath();
    if (fs.existsSync(sdbPath) && state.entrance && state.entrance.nameString) {
      try {
        const record = tool('sdb-read.js').findSdbRecord(fs.readFileSync(sdbPath), state.entrance.nameString);
        state.name = record ? record.text : null;
      } catch (_error) { state.name = null; }
    }
    return state;
  }

  function workingEntranceTablePath() {
    const ePath = path.join(TREE, 'Entrances', 'EntranceListData.jsfb');
    if (fs.existsSync(ePath)) return ePath;
    const config = readConfig();
    const extractionReady = typeof config.extraction === 'string' && config.extraction.trim() && fs.existsSync(config.extraction);
    if (!extractionReady) {
      throw new Error('Entry Studio has no project configured: choose the extracted game folder in Entry Studio > Folders so the working copy can be built. No Entrances/EntranceListData.jsfb is available.');
    }
    ensureTree();
    if (!fs.existsSync(ePath)) {
      throw new Error('Entry Studio has no EntranceListData.jsfb in its working copy. Choose the extracted game folder in Entry Studio > Folders and reload the entry list.');
    }
    return ePath;
  }

  function advancedProfileFor(entryId) {
    const numericId = Number(entryId);
    if (!Number.isSafeInteger(numericId) || numericId < 1 || numericId > 0xffff) {
      throw new Error('Advanced profile: entryId must be an entrance template id between 1 and 65535.');
    }
    return readAdvancedProfile(fs.readFileSync(workingEntranceTablePath()), numericId);
  }

  function collectLightWrites(buffer, entryId, requests) {
    const located = locateAdvancedTemplateRow(buffer, entryId);
    const info = located.info;
    const lightTableTarget = entrOffsetTarget(buffer, info, 11);
    if (lightTableTarget === null) {
      throw new Error(`Advanced profile: entry ${entryId} stores no light_show field, so no light channel can be written in place.`);
    }
    const lightTable = entrTable(buffer, lightTableTarget);
    if (!lightTable) throw new Error(`Advanced profile: entry ${entryId} light_show table is unreadable.`);
    const writes = [];
    const seen = new Set();
    for (const request of requests) {
      if (!request || typeof request !== 'object') throw new Error('Advanced profile: every light request must be an object with group, light and at least one of r, g, b.');
      const group = Number(request.group);
      const light = Number(request.light);
      if (!Number.isInteger(group) || group < 1 || group > ADVANCED_LIGHT_GROUPS) {
        throw new Error(`Advanced profile: light group ${request.group} is out of range (expected 1..${ADVANCED_LIGHT_GROUPS}).`);
      }
      if (!Number.isInteger(light) || light < 1 || light > ADVANCED_LIGHTS_PER_GROUP) {
        throw new Error(`Advanced profile: light ${request.light} is out of range (expected 1..${ADVANCED_LIGHTS_PER_GROUP}).`);
      }
      const groupTarget = entrOffsetTarget(buffer, lightTable, group - 1);
      const groupTable = groupTarget === null ? null : entrTable(buffer, groupTarget);
      if (!groupTable) {
        throw new Error(`Advanced profile: entry ${entryId} has no light group ${group}; Entry Studio cannot add fields in place.`);
      }
      const lightTarget = entrOffsetTarget(buffer, groupTable, light - 1);
      const targetLight = lightTarget === null ? null : entrTable(buffer, lightTarget);
      if (!targetLight) {
        throw new Error(`Advanced profile: entry ${entryId} group ${group} light ${light} is an empty slot; Entry Studio cannot add light channels in place.`);
      }
      let requested = 0;
      for (const channel of ADVANCED_LIGHT_CHANNELS) {
        if (request[channel] === undefined || request[channel] === null || request[channel] === '') continue;
        requested += 1;
        const value = request[channel];
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 255) {
          throw new Error(`Advanced profile: light group ${group} light ${light} ${channel.toUpperCase()} must be an integer between 0 and 255 (received ${JSON.stringify(value)}).`);
        }
        const position = entrField(buffer, targetLight, ADVANCED_LIGHT_CHANNELS.indexOf(channel));
        if (position === null) {
          throw new Error(`Advanced profile: entry ${entryId} group ${group} light ${light} stores no ${channel} channel; Entry Studio cannot add fields in place.`);
        }
        if (seen.has(position)) throw new Error(`Advanced profile: light group ${group} light ${light} ${channel.toUpperCase()} was requested more than once.`);
        seen.add(position);
        writes.push({ group, light, channel, offset: position, from: buffer.readUInt8(position), to: value });
      }
      if (!requested) {
        throw new Error(`Advanced profile: light group ${group} light ${light} needs at least one of r, g, b.`);
      }
    }
    return { located, writes };
  }

  function writeAdvancedProfile(payload) {
    const entryId = Number(payload && payload.entryId);
    if (!Number.isSafeInteger(entryId) || entryId < 1 || entryId > 0xffff) {
      throw new Error('Advanced profile write: entryId must be an entrance template id between 1 and 65535.');
    }
    const requests = payload && payload.lights;
    if (!Array.isArray(requests) || requests.length === 0) {
      throw new Error('Advanced profile write: provide at least one light channel request ({ group, light, r/g/b }).');
    }
    if (requests.length > ADVANCED_LIGHT_GROUPS * ADVANCED_LIGHTS_PER_GROUP * 3) {
      throw new Error('Advanced profile write: too many light channel requests.');
    }

    const ePath = workingEntranceTablePath();
    const original = fs.readFileSync(ePath);
    const { located, writes } = collectLightWrites(original, entryId, requests);
    const changed = writes.filter((write) => write.from !== write.to);
    if (!changed.length) {
      return {
        entryId,
        section: 8,
        index: located.index,
        changed: [],
        backup: null,
        advanced: readAdvancedProfile(original, entryId)
      };
    }

    const modified = Buffer.from(original);
    for (const write of changed) modified.writeUInt8(write.to, write.offset);

    const backupDir = path.join(workDir, 'Backups', 'EntryStudioAdvanced');
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    let backup = path.join(backupDir, `${stamp}-EntranceListData.jsfb`);
    let suffix = 2;
    while (fs.existsSync(backup)) backup = path.join(backupDir, `${stamp}-${suffix++}-EntranceListData.jsfb`);
    fs.copyFileSync(ePath, backup, fs.constants.COPYFILE_EXCL);
    if (fs.readFileSync(backup).compare(original) !== 0) {
      fs.rmSync(backup, { force: true });
      throw new Error('Advanced profile write: the backup copy does not match the working file; nothing was written.');
    }

    const tempPath = `${ePath}.${process.pid}.${Date.now()}.advanced.tmp`;
    fs.writeFileSync(tempPath, modified);
    try {
      fs.renameSync(tempPath, ePath);
    } catch (error) {
      fs.rmSync(tempPath, { force: true });
      throw error;
    }

    const after = fs.readFileSync(ePath);
    let failure = null;
    if (!after.equals(modified)) failure = 'the written file does not match the intended bytes';
    if (!failure) {
      try {
        const reopened = readAdvancedProfile(after, entryId);
        for (const write of changed) {
          const group = reopened.lightShow.groups[write.group - 1];
          const light = group && group.lights[write.light - 1];
          const channel = light && light[write.channel];
          if (!channel || channel.value !== write.to) {
            failure = `group ${write.group} light ${write.light} ${write.channel} reopened as ${channel ? channel.value : 'absent'} instead of ${write.to}`;
            break;
          }
        }
      } catch (error) {
        failure = `reopening the file failed: ${error.message}`;
      }
    }
    if (failure) {
      fs.copyFileSync(backup, ePath);
      if (fs.readFileSync(ePath).compare(original) !== 0) {
        throw new Error(`Advanced profile write verification failed (${failure}); restoring the backup at ${backup} also failed. Restore that file manually.`);
      }
      throw new Error(`Advanced profile write verification failed (${failure}); the working copy was restored from ${backup}.`);
    }

    return {
      entryId,
      section: 8,
      index: located.index,
      changed: changed.map(({ group, light, channel, from, to }) => ({ group, light, channel, from, to })),
      backup,
      advanced: readAdvancedProfile(after, entryId)
    };
  }

  function nextEntryId() {
    const ePath = path.join(TREE, 'Entrances', 'EntranceListData.jsfb');
    const rows = tool('locate-entrance-vectors.js').locateEntranceVectors(fs.readFileSync(ePath)).flat();
    const taken = new Set(rows.map((r) => r.id).filter((v) => Number.isSafeInteger(v)));
    let id = 14000;
    while (taken.has(id)) id += 1;
    return id;
  }

  function readDireVictoryScalars(vPath) {
    const vbuf = fs.readFileSync(vPath);
    const u16r = (at) => vbuf.readUInt16LE(at);
    const u32r = (at) => vbuf.readUInt32LE(at);
    const i32r = (at) => vbuf.readInt32LE(at);
    const fAr = (t, f) => {
      const v = t - i32r(t);
      const s = v + 4 + f * 2;
      if (s + 2 > v + u16r(v)) return null;
      const rel = u16r(s);
      return rel ? t + rel : null;
    };
    const oAr = (t, f) => { const at = fAr(t, f); return at === null ? null : at + u32r(at); };
    const vroot = u32r(0);
    const vvec = oAr(oAr(vroot, 0), 0);
    const vcount = u32r(vvec);
    let direVictory = null;
    for (let i = 0; i < vcount; i += 1) {
      const slot = vvec + 4 + i * 4;
      const t = slot + u32r(slot);
      const idA = fAr(t, 0);
      if (idA && u16r(idA) === 1) {
        const get = (f, read) => { const at = fAr(t, f); return at === null ? undefined : read(at); };
        direVictory = { someId: get(4, u32r), face: get(5, u32r) };
        break;
      }
    }
    return { direVictory, vcount, vvec, u32r, u16r, fAr };
  }

  function createEntryFromDire(entryId) {
    ensureTree();
    const dire = { nameString: 949807537 };
    const ePath = path.join(TREE, 'Entrances', 'EntranceListData.jsfb');
    const existing = tool('find-2k25-entrance-entry.js').findEntranceEntry(fs.readFileSync(ePath), entryId);
    if (!existing) {
      const tmp = `${ePath}.clone.tmp`;
      const out = runNode(path.join(toolsDir(), 'append_2k25_entrance_clone_graph.js'), [ePath, tmp, '--entry-id', String(entryId), '--clone-id', '1', '--name-string', String(dire.nameString)]);
      if (out.status !== 0) throw new Error(`entrance clone failed: ${out.stderr || out.stdout}`);
      fs.renameSync(tmp, ePath);
    }

    const vPath = path.join(TREE, 'Entrances', 'VictoryListData.jsfb');
    const { direVictory, vcount, vvec, u32r, u16r, fAr } = readDireVictoryScalars(vPath);
    let alreadyVictory = false;
    for (let i = 0; i < vcount; i += 1) {
      const slot = vvec + 4 + i * 4;
      const t = slot + u32r(slot);
      const idA = fAr(t, 0);
      if (idA && u16r(idA) === entryId) { alreadyVictory = true; break; }
    }
    if (!alreadyVictory) {
      const args = [vPath, vPath, '--entry-id', String(entryId), '--clone-id', '1', '--name-string', String(dire.nameString)];
      if (direVictory && direVictory.someId !== undefined) args.push('--some-id', String(direVictory.someId));
      if (direVictory && direVictory.face !== undefined) args.push('--face', String(direVictory.face));
      const out = runNode(path.join(toolsDir(), 'append_2k25_victory_entry.js'), args);
      if (out.status !== 0) throw new Error(`victory clone failed: ${out.stderr || out.stdout}`);
    }
    return { entryId, nameString: dire.nameString, clonedFrom: 1, files: ['Entrances/EntranceListData.jsfb', 'Entrances/VictoryListData.jsfb'] };
  }

  function convertForEntry(entryId, source19) {
    ensureTree();
    const config = readConfig();
    const { buildEntranceAssets } = tool('convert-2k19-animation-to-2k25-entry.js');
    const assets = buildEntranceAssets({ source19, entryId, extraction: config.extraction, outputRoot: TREE });
    const ePath = path.join(TREE, 'Entrances', 'EntranceListData.jsfb');
    tool('edit-2k25-entrance-entry.js').editEntranceEntry({ inputPath: ePath, outputPath: ePath, entryId, setters: { field4: entryId } });
    return { entryId, clips: assets.clips, adefs: assets.adefs, phases: assets.phases };
  }

  function writeEntry(entryId, fields, mode, kind) {
    ensureTree();
    let newNameId = fields.nameString;
    if (fields.name) {
      const sdbPath = sharedSdbPath();
      const sdbRoot = path.dirname(path.dirname(sdbPath));
      const result = tool('convert-2k19-animation-to-2k25-entry.js').stageSdbName(sdbRoot, String(fields.name), sdbPath);
      newNameId = result.id;
    }
    const setters = {};
    for (const key of ['type', 'field5', 'field6', 'field7', 'field8', 'field9']) {
      if (fields[key] !== undefined && fields[key] !== null && fields[key] !== '') setters[key] = Number(fields[key]);
    }
    if (fields.motion !== undefined && fields.motion !== null && fields.motion !== '') {
      setters.field4 = Number(fields.motion);
    }
    if (newNameId) setters.nameString = Number(newNameId);

    const ePath = path.join(TREE, 'Entrances', 'EntranceListData.jsfb');
    const existing = tool('find-2k25-entrance-entry.js').findEntranceEntry(fs.readFileSync(ePath), entryId);
    if (!existing) {
      const tmp = `${ePath}.tmp`;
      const out = runNode(path.join(toolsDir(), 'append_2k25_entrance_clone_graph.js'), [ePath, tmp, '--entry-id', String(entryId), '--clone-id', '1', '--name-string', String(newNameId || 0)]);
      if (out.status !== 0) throw new Error(`entrance clone failed: ${out.stderr || out.stdout}`);
      fs.renameSync(tmp, ePath);
    }
    const result = tool('edit-2k25-entrance-entry.js').editEntranceEntry({ inputPath: ePath, outputPath: ePath, entryId, setters });
    return { entryId, nameId: newNameId, row: result.after };
  }

  function convertFiles(payload) {
    const files = (payload && payload.files) || [];
    ensureTree();
    const { convertAnimationToEntry } = tool('convert-2k19-animation-to-2k25-entry.js');
    const results = [];
    let next = Number(payload && payload.startId) > 0 ? Number(payload.startId) : nextEntryId();
    for (const file of files) {
      const entryId = next;
      next += 1;
      try {
      const result = convertAnimationToEntry({ source19: file, tree: TREE, entryId, name: `AURORA ${entryId}`, kind: 'auto', mode: 'minimal', fresh: false, sdbPath: sharedSdbPath() });
        results.push({ entryId, source: file, kind: result.kind, ok: true });
      } catch (error) {
        results.push({ entryId, source: file, ok: false, error: error.message });
      }
    }
    return { tree: TREE, results };
  }

  function musicList() {
    const config = readConfig();
    const { readMusicList } = tool('list-2k25-options.js');
    const modsFolder = config.mods || (config.gameRoot ? path.join(config.gameRoot, 'mods') : '');
    if (modsFolder) {
      const recovered = readMusicListFromCakModule(
        { openArchive: options.openArchive, recoverPayload: options.recoverPayload, derivePayloadKey: options.derivePayloadKey },
        path.join(modsFolder, 'CustomMusic.cak')
      );
      if (recovered) {
        const list = readMusicList(recovered);
        return list.music.map((m) => ({ id: m.musicId, title: m.trackTitle, star: m.starName }));
      }
    }
    const list = readMusicList(fs.readFileSync(path.join(config.extraction, 'Audio', 'MusicList.jsfb')));
    return list.music.map((m) => ({ id: m.musicId, title: m.trackTitle, star: m.starName }));
  }

  function bake(payload) {
    const outPath = (payload && payload.out) || path.join(workDir, 'aurora-entry.cak');
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.rmSync(outPath, { force: true });
    // English names live in the shared ModsGoHere SDB package. Entry-specific
    // CAKs contain only their registration/assets and never carry an SDB copy.
    fs.rmSync(path.join(TREE, 'Sdb'), { recursive: true, force: true });
    const result = cp.spawnSync(ftrbPath(), ['pack', '-i', TREE, '-o', outPath, '-v', '9.3', '--encrypt-header'], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
    if (!fs.existsSync(outPath)) throw new Error(`${result.stdout || ''}${result.stderr || ''}` || 'bake failed');
    return { out: outPath, bytes: fs.statSync(outPath).size };
  }

  function sha256File(filePath) {
    return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex').toUpperCase();
  }

  function listRegularFiles(root, predicate) {
    if (!root || !fs.existsSync(root)) return [];
    return fs.readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.isSymbolicLink() && predicate(entry.name))
      .map((entry) => entry.name);
  }

  // Staging used to rewrite manifest.json with only the staged CAK, which
  // silently disabled every other mod the owner had enabled.
  function readManifestForStaging(manifestPath) {
    if (!fs.existsSync(manifestPath)) return null;
    const stat = fs.lstatSync(manifestPath);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new Error('The existing manifest.json is not a regular file. Refusing to stage; nothing was changed.');
    }
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch (error) {
      throw new Error(`manifest.json is not valid JSON, so staging will not replace it. Fix or remove it first; nothing was changed. (${error.message})`);
    }
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.cakOrder) || !Array.isArray(parsed.packageOrder)) {
      throw new Error('manifest.json is not a version 1 manifest with cakOrder and packageOrder. Fix or remove it first; nothing was changed.');
    }
    return parsed;
  }

  function stage(payload) {
    const config = readConfig();
    const modsDir = (payload && payload.mods) || config.mods;
    const cakPath = (payload && payload.cak) || path.join(workDir, 'aurora-entry.cak');
    if (!modsDir) throw new Error('Choose the Mods folder before staging an entry.');
    if (!fs.existsSync(cakPath)) throw new Error(`CAK not found: ${cakPath}`);

    const name = path.basename(cakPath);
    const destination = path.join(modsDir, name);
    const manifestPath = path.join(modsDir, 'manifest.json');
    const soundDir = path.join(path.dirname(modsDir), 'sound');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');

    // Read and validate the existing manifest before touching any file.
    const existing = readManifestForStaging(manifestPath);
    fs.mkdirSync(modsDir, { recursive: true });

    let cakBackup = '';
    let replacedSha256 = '';
    if (fs.existsSync(destination) && path.resolve(destination) !== path.resolve(cakPath)) {
      replacedSha256 = sha256File(destination);
      cakBackup = `${destination}.${stamp}.before-stage.bak`;
      fs.copyFileSync(destination, cakBackup, fs.constants.COPYFILE_EXCL);
    }
    if (path.resolve(destination) !== path.resolve(cakPath)) fs.copyFileSync(cakPath, destination);

    const availableCaks = listRegularFiles(modsDir, (file) => file.toLowerCase().endsWith('.cak'));
    const availablePackages = listRegularFiles(soundDir, (file) => file.toLowerCase().startsWith('custom') && file.toLowerCase().endsWith('.pck'));
    const previousCaks = existing ? existing.cakOrder : availableCaks.slice().sort();
    const previousPackages = existing ? existing.packageOrder : availablePackages.slice().sort();
    const cakKeys = new Set(availableCaks.map((file) => file.toLowerCase()));
    const packageKeys = new Set(availablePackages.map((file) => file.toLowerCase()));
    const byKey = (list) => (key) => list.find((file) => file.toLowerCase() === key);
    const cakFor = byKey(availableCaks);
    const packageFor = byKey(availablePackages);

    // Entries that no longer exist on disk are reported instead of kept, so the
    // manifest cannot reference files that are gone.
    const droppedMissing = [];
    const keptCaks = [];
    for (const value of previousCaks) {
      const key = String(value).toLowerCase();
      if (!cakKeys.has(key)) { droppedMissing.push(String(value)); continue; }
      keptCaks.push(cakFor(key));
    }
    const keptPackages = [];
    for (const value of previousPackages) {
      const key = String(value).toLowerCase();
      if (!packageKeys.has(key)) { droppedMissing.push(String(value)); continue; }
      keptPackages.push(packageFor(key));
    }

    // An already-enabled CAK keeps its position; a new one is appended. The
    // rest of the owner's order is preserved exactly.
    const ownKey = name.toLowerCase();
    const wasEnabled = keptCaks.some((file) => file.toLowerCase() === ownKey);
    const position = keptCaks.findIndex((file) => file.toLowerCase() === ownKey);
    const mergedCaks = keptCaks.filter((file) => file.toLowerCase() !== ownKey);
    if (position >= 0) mergedCaks.splice(position, 0, name); else mergedCaks.push(name);

    if (mergedCaks.length > MAX_CAKS) {
      throw new Error(`Staging would enable ${mergedCaks.length} CAKs, above the limit of ${MAX_CAKS}. Disable one first; nothing was changed.`);
    }
    if (keptPackages.length > MAX_PACKAGES) {
      throw new Error(`The manifest lists ${keptPackages.length} packages, above the limit of ${MAX_PACKAGES}. Nothing was changed.`);
    }

    const manifest = {
      version: 1,
      cakOrder: validateOrder(mergedCaks, availableCaks, MAX_CAKS, 'CAK'),
      packageOrder: validateOrder(keptPackages, availablePackages, MAX_PACKAGES, 'Package')
    };

    let manifestBackup = '';
    if (fs.existsSync(manifestPath)) {
      manifestBackup = `${manifestPath}.${stamp}.before-stage.bak`;
      fs.copyFileSync(manifestPath, manifestBackup, fs.constants.COPYFILE_EXCL);
    }
    const temporary = `${manifestPath}.aurora-${process.pid}-${Date.now()}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(manifest, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
    try {
      if (fs.existsSync(manifestPath)) fs.unlinkSync(manifestPath);
      fs.renameSync(temporary, manifestPath);
    } catch (error) {
      if (manifestBackup && !fs.existsSync(manifestPath)) fs.copyFileSync(manifestBackup, manifestPath);
      fs.rmSync(temporary, { force: true });
      throw error;
    }

    return {
      staged: destination,
      manifest: JSON.parse(fs.readFileSync(manifestPath, 'utf8')),
      preserved: { caks: mergedCaks.length - 1, packages: keptPackages.length },
      replaced: wasEnabled,
      replacedSha256,
      cakBackup,
      manifestBackup,
      droppedMissing
    };
  }

  function createEntry(payload) {
    ensureTree();
    const hasSourceEntryId = payload && Object.prototype.hasOwnProperty.call(payload, 'sourceEntryId');
    const sourceEntryId = Number(payload && payload.sourceEntryId);
    if (hasSourceEntryId) {
      if (!Number.isSafeInteger(sourceEntryId) || sourceEntryId < 1 || sourceEntryId > 0xffff) {
        throw new Error('sourceEntryId must be an existing entrance template ID.');
      }
      const ePath = path.join(TREE, 'Entrances', 'EntranceListData.jsfb');
      const before = fs.readFileSync(ePath);
      const source = findEntryInSection(before, 8, sourceEntryId);
      if (!source) throw new Error(`Template ${sourceEntryId} is not present in EntranceListData section 8.`);
      const entryId = nextEntryId();
      if (entryId > 0xffff) throw new Error('No free 16-bit entrance template ID remains.');
      const tempPath = `${ePath}.${process.pid}.${Date.now()}.clone.tmp`;
      const out = runNode(path.join(toolsDir(), 'append_2k25_entrance_clone_graph.js'), [
        ePath, tempPath,
        '--entry-id', String(entryId),
        '--clone-id', String(sourceEntryId),
        '--name-string', String(source.record.nameString >>> 0)
      ]);
      if (out.status !== 0 || !fs.existsSync(tempPath)) {
        fs.rmSync(tempPath, { force: true });
        throw new Error(`template Save As failed: ${out.stderr || out.stdout || 'clone output was not created'}`);
      }
      const after = fs.readFileSync(tempPath);
      const copied = findEntryInSection(after, 8, entryId);
      const unchanged = findEntryInSection(before, 8, sourceEntryId);
      const fields = ['type', 'field4', 'field5', 'field6', 'field7', 'field8', 'field9'];
      if (!copied || copied.section !== 8 || !unchanged
          || fields.some((field) => copied.record[field] !== unchanged.record[field])
          || copied.record.nameString !== unchanged.record.nameString
          || fs.readFileSync(ePath).compare(before) !== 0) {
        fs.rmSync(tempPath, { force: true });
        throw new Error('template Save As verification failed; the working entry table was not replaced.');
      }
      const backupDir = path.join(workDir, 'Backups', 'EntryStudio');
      fs.mkdirSync(backupDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      let backup = path.join(backupDir, `${stamp}-EntranceListData.jsfb`);
      let suffix = 2;
      while (fs.existsSync(backup)) backup = path.join(backupDir, `${stamp}-${suffix++}-EntranceListData.jsfb`);
      fs.copyFileSync(ePath, backup, fs.constants.COPYFILE_EXCL);
      try {
        fs.renameSync(tempPath, ePath);
      } catch (error) {
        fs.rmSync(tempPath, { force: true });
        throw error;
      }
      return {
        created: { entryId, nameString: copied.record.nameString >>> 0, clonedFrom: sourceEntryId, backup, files: ['Entrances/EntranceListData.jsfb'] },
        state: entryState(entryId)
      };
    }
    const entryId = Number(payload && payload.entryId) > 0 ? Number(payload.entryId) : nextEntryId();
    const created = createEntryFromDire(entryId);
    return { created, state: entryState(entryId) };
  }

  function getEntry(entryId) {
    return entryState(Number(entryId));
  }

  function writeEntryFromPayload(payload) {
    const entryId = Number(payload && payload.entryId);
    // A lighting-only save must not run the template-field writer: many entrance
    // template ids (1..2080) also occur in the name-dictionary vectors, and the
    // field editor refuses an id that exists in more than one section. Better to
    // keep the two writes separate and explicit.
    if (payload && payload.advanced) {
      const hasFields = payload.fields && typeof payload.fields === 'object' && Object.keys(payload.fields).length > 0;
      if (hasFields) {
        throw new Error('Advanced profile: save template fields and lighting in separate requests.');
      }
      writeAdvancedProfile({ ...payload.advanced, entryId });
      return { converted: null, written: null, state: entryState(entryId) };
    }
    let converted = null;
    if (payload && payload.animationPath) converted = convertForEntry(entryId, payload.animationPath);
    const written = writeEntry(entryId, (payload && payload.fields) || {}, (payload && payload.mode) || 'minimal', (payload && payload.kind) || 'entrance');
    return { converted, written, state: entryState(entryId) };
  }

  function applyRosterAction(payload) {
    ensureTree();
    const action = String(payload && payload.action || '');
    const relativePath = String(payload && payload.relativePath || '');
    const target = path.resolve(TREE, relativePath);
    const treePrefix = `${path.resolve(TREE)}${path.sep}`;
    if (!relativePath || !target.startsWith(treePrefix)) throw new Error('Roster action path must stay inside the Entry Studio BakeMe tree');
    if (!fs.existsSync(target)) throw new Error(`Roster action input does not exist: ${relativePath}`);
    const actions = {
      charmapping: ['append-2k25-character-mapping-entry', 'appendCharacterMappingEntry', { templateId: 'templateId', newId: 'newId' }],
      charprofiletable: ['append-2k25-charprofiletable-entry', 'appendCharProfileTableEntry', { templateCharId: 'templateCharId', newCharId: 'newCharId' }],
      charprofilepro: ['append-2k25-charprofilepro-entry', 'appendCharProfileProEntry', { templateCharId: 'templateCharId', newCharId: 'newCharId' }],
      facetextures: ['append-2k25-face-textures-entry', 'appendFaceTexturesEntry', { templateId: 'templateId', newId: 'newId' }],
      teams: ['append-2k25-teams-entry', 'appendTeamsEntry', { templateTeamId: 'templateTeamId', newTeamId: 'newTeamId' }],
      cammove: ['append-2k25-cammove-entry', 'appendCAMMoveEntry', { templateMotionId: 'templateMotionId', newId: 'newId', vsize: 'vsize', osize: 'osize' }],
      charmoveset: ['append-2k25-charmoveset-slot', 'appendCharMoveSetSlot', { wrestlerId: 'wrestlerId', templateSdbId: 'templateSdbId', newSdbId: 'newSdbId' }]
    };
    const spec = actions[action];
    if (!spec) throw new Error(`Unsupported roster action: ${action}`);
    const implementation = tool(spec[0]);
    const optionsForTool = {};
    for (const [key, source] of Object.entries(spec[2])) {
      if (payload[key] === undefined) throw new Error(`Roster action ${action} requires ${key}`);
      optionsForTool[key] = Number(payload[key]);
    }
    const before = fs.readFileSync(target);
    const after = implementation[spec[1]](before, optionsForTool);
    fs.writeFileSync(target, after);
    return { action, relativePath, bytesBefore: before.length, bytesAfter: after.length, changed: !before.equals(after) };
  }

  // ---------------------------------------------------------------- table field editing
  const TABLE_FILES = {
    entrance: 'Entrances/EntranceListData.jsfb',
    victory: 'Entrances/VictoryListData.jsfb'
  };

  let jsfbEditorCache = null;
  function jsfbEditor() {
    if (!jsfbEditorCache) {
      const { createJsfbEditorService } = require('./jsfb-editor-service');
      jsfbEditorCache = createJsfbEditorService({ appRoot, bundledToolPath });
    }
    return jsfbEditorCache;
  }

  function tableFileFor(key) {
    const relative = TABLE_FILES[String(key || '')];
    if (!relative) throw new Error('Choose the entrance or victory table; "' + key + '" is not one of them.');
    const file = path.join(TREE, ...relative.split('/'));
    if (!fs.existsSync(file)) throw new Error('That table is not in the working tree yet: ' + relative + '. Add an entry first so the tree is created.');
    return { relative, file };
  }

  function readFieldValue(file, table, field, sub) {
    const listed = jsfbEditor().listFields(file).fields.find((row) => row.table === table && row.field === field) || null;
    if (!listed) return null;
    if (sub === undefined) return listed;
    const slot = (listed.slots || []).find((entry) => entry.sub === sub) || null;
    return slot ? { ...listed, sub, value: slot.value, f32: slot.f32, hex: slot.hex } : null;
  }

  // Every addressable field of the working entrance or victory table, with references marked.
  function listTableFields(payload) {
    const key = String((payload || {}).key || '');
    const { relative, file } = tableFileFor(key);
    const listing = jsfbEditor().listFields(file);
    return { key, relativePath: relative, file, count: listing.count, fields: listing.fields };
  }

  // One same-width field written into the working table: a timestamped backup is taken first,
  // the value is read back from the written file, and the backup is restored if it does not match.
  function writeTableField(payload) {
    const input = payload || {};
    const key = String(input.key || '');
    const { relative, file } = tableFileFor(key);
    const table = Number(input.table);
    const field = Number(input.field);
    if (!Number.isInteger(table) || !Number.isInteger(field)) throw new Error('A field edit needs the table offset and field id.');
    if (input.value === undefined && input.float === undefined && input.hash === undefined) throw new Error('Enter a new value, a float, or a path hash.');
    const patch = { table, field };
    if (input.sub !== undefined && input.sub !== null && input.sub !== '') {
      const sub = Number(input.sub);
      if (!Number.isInteger(sub) || sub < 0) throw new Error('A slot number must be a whole number, 0 or greater.');
      patch.sub = sub;
    }
    if (input.hash !== undefined) patch.hash = String(input.hash).trim();
    else if (input.float !== undefined) patch.float = Number(input.float);
    else patch.value = Number(input.value);

    const before = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    const temp = `${file}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    try {
      jsfbEditor().writeFields(file, temp, [patch]);
      const staged = readFieldValue(temp, table, field, patch.sub);
      const stagedMatches = staged && (patch.hash !== undefined
        ? Boolean(staged.u64le)
        : patch.float !== undefined
          ? Math.fround(staged.f32) === Math.fround(patch.float)
          : staged.value === (Number(patch.value) >>> 0));
      if (!stagedMatches) throw new Error('The written copy did not read back with the new value; nothing was applied.');

      const backupDir = path.join(workDir, 'Backups', 'EntryStudioFields');
      fs.mkdirSync(backupDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      let backup = path.join(backupDir, `${stamp}-${path.basename(file)}`);
      let suffix = 2;
      while (fs.existsSync(backup)) backup = path.join(backupDir, `${stamp}-${suffix++}-${path.basename(file)}`);
      fs.copyFileSync(file, backup);
      fs.renameSync(temp, file);

      const final = readFieldValue(file, table, field, patch.sub);
      const finalMatches = final && (patch.hash !== undefined
        ? Boolean(final.u64le)
        : patch.float !== undefined
          ? Math.fround(final.f32) === Math.fround(patch.float)
          : final.value === (Number(patch.value) >>> 0));
      if (!finalMatches) {
        fs.copyFileSync(backup, file);
        throw new Error('The working copy did not read back with the new value; the backup was restored.');
      }
      return {
        ok: true,
        key,
        relativePath: relative,
        file,
        table,
        field,
        sub: patch.sub,
        readBack: final,
        readBackMatches: true,
        backup,
        sourceSha256: before,
        outputSha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
      };
    } finally {
      if (fs.existsSync(temp)) fs.rmSync(temp, { force: true });
    }
  }

  return {
    getDefaults,
    saveConfig,
    scanBins,
    addFiles,
    listEntries,
    getEntry,
    getAdvancedProfile: advancedProfileFor,
    writeAdvancedProfile,
    listTableFields,
    writeTableField,
    createEntry,
    writeEntry: writeEntryFromPayload,
    applyRosterAction,
    convertFiles,
    musicList,
    bake,
    stage
  };
}

module.exports = { createEntryStudioService };
