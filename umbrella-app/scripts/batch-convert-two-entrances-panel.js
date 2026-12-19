'use strict';

// Panel-reviewed staging runner for the two complete five-phase entrance mods.
//
// Read-only on the game. All outputs go under .local/staging. It never writes to
// the live mods folder, manifest, catalog, save or loader configuration.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const {
  createAdditiveEntranceConverter,
  lane16,
  deriveAdditiveName
} = require('../electron/services/additive-entrance-converter');
const { openArchive } = require('../electron/cak-reader');
const { deriveArchiveKeyV99 } = require('../electron/cak-v99-key');
const { readSdbRecordsAuto } = require('../app/tools/entry-studio/tools/sdb-read');
const { decodeContainer } = require('../app/tools/entry-studio/tools/sdb-container-2k26');
const { parse: parseClips } = require('../app/tools/entry-studio/tools/clips-layout');
const { locateCutsceneVector } = require('../app/tools/entry-studio/tools/clips-codec/locate-cutscene-vector');
const L = require('../app/tools/entry-studio/tools/jsfb-append-lib');

const GAME = 'C:\\SteamLibrary\\steamapps\\common\\WWE 2K26';
const IMPORTS = path.join(GAME, 'imports');
const PHASE4 = 'C:\\Users\\dgran\\AppData\\Local\\Temp\\opencode\\phase4-stock';
const RUN = 'C:\\nt100-codebasemain\\.local\\staging\\2026-12-04-panel-entrances-v11';
const STOCK = path.join(RUN, 'stock');
const WORK = path.join(RUN, 'work');
const SHARED_SDB = path.join(RUN, 'shared', 'Sdb', 'ENG.sdb');
const HELPER = 'C:\\nt100-codebasemain\\umbrella-app\\app\\tools\\cak-helper\\AuroraCakHelper.exe';
const OODLE = path.join(GAME, 'oo2core_9_win64.dll');
const BAKED = path.join(GAME, 'bakedfile01.cak');
const BAKED60 = path.join(GAME, 'bakedfile60.cak');
const BAKED3 = path.join(GAME, 'bakedfile03.cak');
const CATALOG = 'C:\\nt100-codebasemain\\.local\\hide-live\\fresh-20261202\\printout\\catalog-map\\catalog-path-map.csv';
const LIVE_MODS = path.join(GAME, 'mods');
const LIVE_AJ = path.join(LIVE_MODS, 'AJ_Lee_2K15_14006.cak');
const PHASES = [100, 110, 120, 130, 140];
const MODS = [
  { folder: 'Hardy_Boyz_2K14_Entrance_Fix', oldId: 1317, newId: 14010, entryId: 18195, offset: 2753559127, stored: 282, expanded: 532 },
  { folder: 'Kazuchika Okada 2K20 Entrance Port', oldId: 100, newId: 14011, entryId: 18075, offset: 2753523590, stored: 300, expanded: 556 }
];

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}
function sha256File(file) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  try {
    for (;;) {
      const read = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (!read) break;
      hash.update(buffer.subarray(0, read));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex').toUpperCase();
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', 'utf8');
}
function vectorValues(buffer, tag, chain, fieldIndex) {
  const { root } = L.readHeader(buffer, tag);
  const vec = L.readVector(buffer, L.followChain(buffer, root, chain));
  return vec.tables.filter(Boolean).map((at) => {
    const table = L.tableAt(buffer, at);
    const field = L.fieldByIndex(table, fieldIndex);
    if (!field) return null;
    return field.size === 8 ? Number(buffer.readBigUInt64LE(field.at)) : field.size === 4 ? buffer.readUInt32LE(field.at) : buffer.readUInt16LE(field.at);
  }).filter((value) => value !== null);
}
function cdefValue(buffer, fieldIndex) {
  const { root } = L.readHeader(buffer, 'Cont');
  const vec = L.readVector(buffer, L.followChain(buffer, root, [0]));
  return vec.tables.filter(Boolean).map((at) => {
    const table = L.tableAt(buffer, at);
    const field = L.fieldByIndex(table, fieldIndex);
    return field ? buffer.readUInt32LE(field.at) : null;
  }).filter((value) => value !== null);
}
function registryValues(buffer) {
  const loc = locateCutsceneVector(buffer);
  const out = [];
  for (let i = 0; i < loc.count; i += 1) {
    const slot = loc.slotsOffset + 4 * i;
    const rel = buffer.readUInt32LE(slot);
    if (!rel) continue;
    out.push(buffer.readUInt32LE(slot + rel + 8));
  }
  return out;
}
function csaRowDetails(buffer, motion) {
  const { root } = L.readHeader(buffer, 'Cont');
  const vec = L.readVector(buffer, L.followChain(buffer, root, [0]));
  for (const at of vec.tables) {
    if (!at) continue;
    const table = L.tableAt(buffer, at);
    if (!table) continue;
    const f1 = L.fieldByIndex(table, 1);
    if (!f1 || f1.size !== 4 || buffer.readUInt32LE(f1.at) !== motion) continue;
    const text = (index) => {
      const field = L.fieldByIndex(table, index);
      if (!field) return null;
      const atValue = field.at + buffer.readUInt32LE(field.at);
      const length = buffer.readUInt32LE(atValue);
      return buffer.toString('utf8', atValue + 4, atValue + 4 + length);
    };
    return { motion, category: text(2), group: text(3), variant: text(4), slot0Size: (L.fieldByIndex(table, 0) || {}).size || null };
  }
  return null;
}
function countUInt32(buffer, value) {
  let count = 0;
  for (let at = 0; at + 4 <= buffer.length; at += 4) if (buffer.readUInt32LE(at) === value) count += 1;
  return count;
}
function cakPayloads(cakPath) {
  const session = openArchive(cakPath, {});
  const outRoot = path.join(RUN, 'verify', path.basename(cakPath, path.extname(cakPath)));
  fs.mkdirSync(outRoot, { recursive: true });
  const entries = session.files.map((entry) => ({
    id: entry.id,
    offset: Number(entry.offset),
    storedSize: entry.storedSize,
    expandedSize: entry.expandedSize,
    compressed: Boolean(entry.compressed),
    protected: Boolean(entry.protected),
    relativePath: entry.name,
    chunks: entry.chunks
  }));
  const requestPath = outRoot + '.request.json';
  writeJson(requestPath, {
    archivePath: cakPath,
    oodlePath: OODLE,
    outputRoot: outRoot,
    archiveKey: session.key,
    overwrite: false,
    entries
  });
  const result = spawnSync(HELPER, [requestPath], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  assert(result.status === 0, 'AuroraCakHelper verification extraction failed for ' + cakPath + ': ' + (result.stderr || result.stdout));
  const out = new Map();
  for (const entry of session.files) {
    const file = path.join(outRoot, ...entry.name.split('/'));
    assert(fs.existsSync(file), 'Helper did not extract CAK entry: ' + entry.name);
    const payload = fs.readFileSync(file);
    out.set(entry.name, { bytes: payload.length, sha256: sha256(payload), payload });
  }
  return { session, payloads: out };
}
function expectedEntries(mod) {
  const list = [
    '_textures.tdb',
    'Sdb/ENG.sdb',
    'Entrances/EntranceListData.jsfb',
    'Cutscene/CsaDatabase.jsfb',
    'Cutscene/CdefDatabase.jsfb',
    'Cutscene/CutsceneNoRegistry.jsfb',
    'Cutscene/CutsceneAssembly/' + mod.newId + '.jsfb'
  ];
  for (const phase of PHASES) {
    const pairId = phase * 10000 + mod.newId;
    list.push('Animation/CaeAdvanced/' + pairId + '.adefs');
    list.push('Animation/CaeAdvanced/' + pairId + '.clips');
    list.push('Cutscene/CaeAdvanced/' + pairId + '.jsfb');
  }
  return list.sort();
}

if (fs.existsSync(RUN)) throw new Error('Refusing to overwrite existing staging run: ' + RUN);
for (const required of [PHASE4, BAKED, BAKED60, BAKED3, OODLE, HELPER, CATALOG, LIVE_AJ]) {
  if (!fs.existsSync(required)) throw new Error('Missing required input: ' + required);
}
fs.mkdirSync(RUN, { recursive: true });
fs.cpSync(PHASE4, STOCK, { recursive: true, force: false, errorOnExist: true });
fs.mkdirSync(WORK, { recursive: true });
fs.mkdirSync(path.dirname(SHARED_SDB), { recursive: true });

const stockFiles = {
  entranceListData: path.join(STOCK, 'EntranceListData.jsfb'),
  csaDatabase: path.join(STOCK, 'CsaDatabase.jsfb'),
  cdefDatabase: path.join(STOCK, 'CdefDatabase.jsfb'),
  cutsceneNoRegistry: path.join(STOCK, 'CutsceneNoRegistry.jsfb'),
  characterMapping: path.join(STOCK, 'CharacterMapping.jsfb'),
  sdb: path.join(STOCK, 'ENG.sdb'),
  texturesTdb: path.join(STOCK, '_textures.tdb')
};
for (const file of Object.values(stockFiles)) assert(fs.existsSync(file), 'Stock input missing: ' + file);
const stockHashes = {};
for (const file of Object.values(stockFiles)) stockHashes[path.basename(file)] = sha256File(file);
const bakedHash = sha256File(BAKED);
const archive = openArchive(BAKED, {});

// The converter must preserve the SDB that the current game ships, not the
// older Phase-4 copy. Extract the live container, decode it, and use that as
// the shared-SDB base.
const archive3 = openArchive(BAKED3, {});
const liveSdbEntry = archive3.files.find((file) => file.name === 'Sdb/ENG.sdb');
assert(liveSdbEntry, 'Current game Sdb/ENG.sdb entry not found in bakedfile03.cak');
const currentRoot = path.join(STOCK, 'current');
fs.mkdirSync(currentRoot, { recursive: true });
const currentSdbRaw = path.join(currentRoot, 'ENG.sdb.container');
const sdbRequestPath = path.join(RUN, 'extract-current-sdb.request.json');
writeJson(sdbRequestPath, {
  archivePath: BAKED3,
  oodlePath: OODLE,
  outputRoot: currentRoot,
  archiveKey: archive3.key,
  overwrite: false,
  entries: [{
    id: liveSdbEntry.id,
    offset: Number(liveSdbEntry.offset),
    storedSize: liveSdbEntry.storedSize,
    expandedSize: liveSdbEntry.expandedSize,
    compressed: Boolean(liveSdbEntry.compressed),
    protected: Boolean(liveSdbEntry.protected),
    relativePath: 'ENG.sdb.container',
    chunks: liveSdbEntry.chunks
  }]
});
const sdbExtract = spawnSync(HELPER, [sdbRequestPath], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
assert(sdbExtract.status === 0, 'AuroraCakHelper SDB extraction failed: ' + (sdbExtract.stderr || sdbExtract.stdout));
const decodedSdb = decodeContainer(fs.readFileSync(currentSdbRaw), {
  archiveKey: archive3.key,
  storedSize: liveSdbEntry.storedSize,
  offset: Number(liveSdbEntry.offset),
  chunks: liveSdbEntry.chunks
});
const currentSdbPath = path.join(currentRoot, 'ENG.decoded.sdb');
fs.writeFileSync(currentSdbPath, decodedSdb, { flag: 'wx' });
const currentSdbRecords = readSdbRecordsAuto(decodedSdb).records;
const phase4SdbRecords = readSdbRecordsAuto(fs.readFileSync(stockFiles.sdb)).records;
assert(currentSdbRecords.length >= phase4SdbRecords.length, 'The current SDB has fewer records than the Phase-4 SDB; refusing to stage against a stale base.');
stockFiles.sdb = currentSdbPath;
stockHashes['ENG.sdb.phase4'] = sha256File(path.join(PHASE4, 'ENG.sdb'));
stockHashes['ENG.sdb.current'] = sha256(decodedSdb);
stockHashes['ENG.sdb.currentContainer'] = sha256File(currentSdbRaw);

const extraction = [];
for (const mod of MODS) {
  const entry = archive.files.find((file) => file.name.toLowerCase() === ('cutscene/cutsceneassembly/' + mod.oldId + '.jsfb').toLowerCase());
  assert(entry, 'Stock assembly entry not found for ' + mod.oldId);
  assert(Number(entry.id) === mod.entryId, 'Entry id changed for ' + mod.oldId);
  assert(Number(entry.offset) === mod.offset, 'Entry offset changed for ' + mod.oldId);
  assert(Number(entry.storedSize) === mod.stored, 'Stored size changed for ' + mod.oldId);
  assert(Number(entry.expandedSize) === mod.expanded, 'Expanded size changed for ' + mod.oldId);
  const request = {
    archivePath: BAKED,
    oodlePath: OODLE,
    outputRoot: STOCK,
    archiveKey: archive.key,
    overwrite: false,
    entries: [{
      id: mod.entryId,
      offset: mod.offset,
      storedSize: mod.stored,
      expandedSize: mod.expanded,
      compressed: Boolean(entry.compressed),
      protected: Boolean(entry.protected),
      relativePath: 'Cutscene/CutsceneAssembly/' + mod.oldId + '.jsfb',
      chunks: entry.chunks
    }]
  };
  const requestPath = path.join(RUN, 'extract-' + mod.oldId + '.request.json');
  writeJson(requestPath, request);
  const result = spawnSync(HELPER, [requestPath], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  assert(result.status === 0, 'AuroraCakHelper failed for ' + mod.oldId + ': ' + (result.stderr || result.stdout));
  const extracted = path.join(STOCK, 'Cutscene', 'CutsceneAssembly', mod.oldId + '.jsfb');
  assert(fs.existsSync(extracted), 'Stock assembly missing after extraction: ' + extracted);
  const assemblies = path.join(STOCK, 'assemblies');
  fs.mkdirSync(assemblies, { recursive: true });
  fs.copyFileSync(extracted, path.join(assemblies, mod.oldId + '.jsfb'));
  extraction.push({ oldId: mod.oldId, path: extracted, bytes: fs.statSync(extracted).size, sha256: sha256File(extracted) });
}

const archive60 = openArchive(BAKED60, {});
const stockClipIds = {};
for (const mod of MODS) {
  const outRoot = path.join(STOCK, 'clips', String(mod.oldId));
  fs.mkdirSync(outRoot, { recursive: true });
  const entries = [];
  for (const phase of PHASES) {
    const name = 'Animation/CaeAdvanced/' + (phase * 10000 + mod.oldId) + '.clips';
    const entry = archive60.files.find((file) => file.name === name);
    assert(entry, 'Stock clips entry not found: ' + name);
    entries.push({
      id: entry.id,
      offset: Number(entry.offset),
      storedSize: entry.storedSize,
      expandedSize: entry.expandedSize,
      compressed: Boolean(entry.compressed),
      protected: Boolean(entry.protected),
      relativePath: name,
      chunks: entry.chunks
    });
  }
  const requestPath = path.join(RUN, 'extract-clips-' + mod.oldId + '.request.json');
  writeJson(requestPath, {
    archivePath: BAKED60,
    oodlePath: OODLE,
    outputRoot: outRoot,
    archiveKey: archive60.key,
    overwrite: false,
    entries
  });
  const result = spawnSync(HELPER, [requestPath], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  assert(result.status === 0, 'AuroraCakHelper clips extraction failed for ' + mod.oldId + ': ' + (result.stderr || result.stdout));
  const ids = new Set();
  for (const phase of PHASES) {
    const file = path.join(outRoot, 'Animation', 'CaeAdvanced', (phase * 10000 + mod.oldId) + '.clips');
    assert(fs.existsSync(file), 'Stock clips missing after extraction: ' + file);
    for (const record of parseClips(fs.readFileSync(file), { includeRaw: false }).records) ids.add(String(record.id).toLowerCase());
  }
  stockClipIds[mod.oldId] = ids;
}

const converter = createAdditiveEntranceConverter({
  stock: {
    entranceListData: stockFiles.entranceListData,
    csaDatabase: stockFiles.csaDatabase,
    cdefDatabase: stockFiles.cdefDatabase,
    cutsceneNoRegistry: stockFiles.cutsceneNoRegistry,
    characterMapping: stockFiles.characterMapping,
    sdb: stockFiles.sdb,
    assembliesDir: path.join(STOCK, 'assemblies')
  },
  userSdb: stockFiles.sdb,
  workRoot: WORK,
  oodlePath: OODLE,
  helperPath: HELPER,
  texturesTdb: stockFiles.texturesTdb,
  catalogPath: CATALOG
});

const plans = MODS.map((mod) => {
  const plan = converter.planMod(path.join(IMPORTS, mod.folder));
  mod.plan = plan;
  return plan;
});
const blockers = [];
const eligible = [];
for (const mod of MODS) {
  const plan = mod.plan;
  if (plan.status !== 'yes') {
    blockers.push({ folder: mod.folder, sourceId: mod.oldId, reason: 'Classifier refused: ' + plan.reason });
    mod.blocked = true;
    continue;
  }
  const csa = csaRowDetails(fs.readFileSync(stockFiles.csaDatabase), mod.oldId);
  mod.stockCsa = csa;
  if (!csa) {
    blockers.push({ folder: mod.folder, sourceId: mod.oldId, reason: 'Stock CsaDatabase row for source id ' + mod.oldId + ' is missing.' });
    mod.blocked = true;
    continue;
  }
  if (csa.variant !== 'Single') {
    blockers.push({
      folder: mod.folder,
      sourceId: mod.oldId,
      reason: 'Stock source entrance ' + mod.oldId + ' is a ' + csa.variant + ' entrance (Csa variant=' + csa.variant + ', group=' + csa.group + '); the additive converter creates single-entrance rows and hardcodes variant Single. Tag registration is not implemented, so this mod is not convertible by the reviewed path.'
    });
    mod.blocked = true;
    continue;
  }
  eligible.push(mod);
}
assert(eligible.length > 0, 'No eligible entrance to convert.');
const shared = converter.prepareSharedSdb(eligible.map((mod) => mod.plan.derivedName), SHARED_SDB);
const stockSdbRecords = readSdbRecordsAuto(fs.readFileSync(stockFiles.sdb)).records;

const results = [];
for (const mod of MODS) {
  if (mod.blocked) continue;
  const plan = mod.plan;
  const afName = 'AF- ' + plan.derivedName;
  const nameString = shared.nameIds[afName];
  assert(Number.isInteger(nameString), 'SDB id missing for ' + afName);
  const conversion = converter.convert(path.join(IMPORTS, mod.folder), {
    newId: mod.newId,
    nameString,
    sharedSdbPath: SHARED_SDB
  });
  assert(conversion.keyMatchesBasename, 'CAK key does not match basename for ' + mod.folder);
  assert(conversion.suspiciousOldPaths.length === 0, 'Stale old path survived for ' + mod.folder + ': ' + conversion.suspiciousOldPaths.join(', '));
  const expected = expectedEntries(mod);
  const actual = conversion.entries.map((entry) => entry.name).sort();
  assert(expected.length === actual.length, 'Entry count mismatch for ' + mod.folder + ': ' + actual.length + ' vs ' + expected.length);
  for (const name of expected) assert(actual.includes(name), 'Missing CAK entry for ' + mod.folder + ': ' + name);
  for (const name of actual) assert(expected.includes(name), 'Unexpected CAK entry for ' + mod.folder + ': ' + name);

  const { session, payloads } = cakPayloads(conversion.output);
  assert(session.files.length === actual.length, 'CAK reader entry count mismatch for ' + mod.folder);
  const entryHashes = {};
  for (const [name, payload] of payloads) {
    entryHashes[name] = { bytes: payload.bytes, sha256: payload.sha256 };
    const staged = path.join(conversion.staging, ...name.split('/'));
    assert(fs.existsSync(staged), 'Staged payload missing for hash comparison: ' + staged);
    assert(payload.sha256 === sha256File(staged), 'CAK payload hash does not match staged file: ' + name);
  }
  for (const name of actual) {
    const token = new RegExp('(^|[^0-9])' + mod.oldId + '([^0-9]|$)');
    assert(!token.test(name), 'Old id ' + mod.oldId + ' appears in CAK entry name: ' + name);
  }

  const sdbBytes = payloads.get('Sdb/ENG.sdb').payload;
  const sdbRecords = readSdbRecordsAuto(sdbBytes).records;
  const outById = new Map(sdbRecords.map((record) => [record.id >>> 0, record.text]));
  for (const record of stockSdbRecords) assert(outById.get(record.id >>> 0) === record.text, 'Stock SDB record changed: ' + record.id);
  assert(sdbRecords.length === stockSdbRecords.length + eligible.length, 'SDB record count is not stock+' + eligible.length + ' for ' + mod.folder);
  for (const planRow of eligible.map((row) => row.plan)) assert(sdbRecords.some((record) => String(record.text).trim().toUpperCase() === ('AF- ' + planRow.derivedName).toUpperCase()), 'SDB missing ' + planRow.derivedName);
  assert(sdbBytes.equals(fs.readFileSync(SHARED_SDB)), 'Embedded SDB is not the prepared shared SDB for ' + mod.folder);

  const stockEntrance = [1, 2, 3].map((section) => vectorValues(fs.readFileSync(stockFiles.entranceListData), 'Entr', [section, 0], 0));
  const outEntrance = [1, 2, 3].map((section) => vectorValues(payloads.get('Entrances/EntranceListData.jsfb').payload, 'Entr', [section, 0], 0));
  for (let index = 0; index < 3; index += 1) {
    assert(outEntrance[index].length === stockEntrance[index].length + 1, 'EntranceListData section ' + (index + 1) + ' count is not stock+1');
    for (const id of stockEntrance[index]) assert(outEntrance[index].includes(id), 'EntranceListData stock id missing in section ' + (index + 1) + ': ' + id);
    assert(outEntrance[index].includes(mod.newId), 'EntranceListData new id missing in section ' + (index + 1));
  }

  const stockCsa = vectorValues(fs.readFileSync(stockFiles.csaDatabase), 'Cont', [0], 1);
  const outCsa = vectorValues(payloads.get('Cutscene/CsaDatabase.jsfb').payload, 'Cont', [0], 1);
  assert(outCsa.length === stockCsa.length + 1, 'CsaDatabase count is not stock+1');
  for (const id of stockCsa) assert(outCsa.includes(id), 'CsaDatabase stock motion missing: ' + id);
  assert(outCsa.includes(mod.newId), 'CsaDatabase new motion missing');

  const stockCdef = cdefValue(fs.readFileSync(stockFiles.cdefDatabase), 0);
  const outCdef = cdefValue(payloads.get('Cutscene/CdefDatabase.jsfb').payload, 0);
  assert(outCdef.length === stockCdef.length + 5, 'CdefDatabase count is not stock+5');
  for (const id of stockCdef) assert(outCdef.includes(id), 'CdefDatabase stock pair missing: ' + id);
  for (const phase of PHASES) assert(outCdef.includes(phase * 10000 + mod.newId), 'CdefDatabase new pair missing: ' + (phase * 10000 + mod.newId));

  const stockRegistry = registryValues(fs.readFileSync(stockFiles.cutsceneNoRegistry));
  const outRegistry = registryValues(payloads.get('Cutscene/CutsceneNoRegistry.jsfb').payload);
  assert(outRegistry.length === stockRegistry.length + 1, 'CutsceneNoRegistry count is not stock+1');
  for (const id of stockRegistry) assert(outRegistry.includes(id), 'CutsceneNoRegistry stock id missing: ' + id);
  assert(outRegistry.includes(mod.newId), 'CutsceneNoRegistry new id missing');

  const assembly = payloads.get('Cutscene/CutsceneAssembly/' + mod.newId + '.jsfb').payload;
  const stockAssembly = fs.readFileSync(path.join(STOCK, 'assemblies', mod.oldId + '.jsfb'));
  assert(assembly.length === stockAssembly.length, 'Assembly size changed for ' + mod.folder);
  for (const phase of PHASES) {
    const oldPair = phase * 10000 + mod.oldId;
    const newPair = phase * 10000 + mod.newId;
    assert(countUInt32(assembly, oldPair) === 0, 'Old pair id ' + oldPair + ' still appears as a scalar in the assembly');
    assert(countUInt32(assembly, newPair) === countUInt32(stockAssembly, oldPair), 'New pair id scalar count differs from stock for ' + newPair);
    assert(!assembly.includes(Buffer.from(oldPair + '.xcdef', 'latin1')), 'Old .xcdef string survived in assembly: ' + oldPair);
    assert(assembly.includes(Buffer.from(newPair + '.xcdef', 'latin1')), 'New .xcdef string missing in assembly: ' + newPair);
  }

  assert(payloads.get('_textures.tdb').sha256 === sha256File(stockFiles.texturesTdb), 'Texture database changed for ' + mod.folder);

  results.push({
    folder: mod.folder,
    sourceId: mod.oldId,
    newId: mod.newId,
    afName,
    nameString,
    cak: conversion.output,
    cakBytes: conversion.bytes,
    cakSha256: conversion.sha256,
    archiveKey: conversion.archiveKey,
    derivedKey: conversion.derivedKey,
    keyMatchesBasename: conversion.keyMatchesBasename,
    lane16: conversion.lane16,
    entryCount: session.files.length,
    entries: session.files.map((entry) => ({ name: entry.name, storedSize: entry.storedSize, expandedSize: entry.expandedSize })),
    entryHashes,
    stockClipIdsChecked: stockClipIds[mod.oldId].size,
    sdb: { records: sdbRecords.length, stockPreserved: true, newNames: eligible.map((row) => 'AF- ' + row.plan.derivedName) },
    stockPreserved: {
      entranceListData: true,
      csaDatabase: true,
      cdefDatabase: true,
      cutsceneNoRegistry: true,
      textureDatabase: true,
      sdb: true
    },
    staleOldIds: [],
    build: conversion.build
  });
}

const live = openArchive(LIVE_AJ, {});
const liveNames = new Set(live.files.map((file) => file.name));
const plannedNames = new Set(results.flatMap((result) => result.entries.map((entry) => entry.name)));
const overlap = [...plannedNames].filter((name) => liveNames.has(name)).sort();
const installBlocked = overlap.length > 0;

const report = {
  schema: 'auroraforge/panel-entrance-staging/v1',
  createdAt: new Date().toISOString(),
  mode: 'stage-only',
  noLiveWrites: true,
  noInstall: true,
  noGameLaunch: true,
  runRoot: RUN,
  inputs: {
    gameRoot: GAME,
    bakedfile01: { path: BAKED, bytes: fs.statSync(BAKED).size, sha256: bakedHash },
    phase4Stock: PHASE4,
    stockHashes,
    currentSdb: { path: currentSdbPath, bytes: fs.statSync(currentSdbPath).size, sha256: sha256(decodedSdb), records: currentSdbRecords.length, phase4Records: phase4SdbRecords.length },
    sharedSdb: { path: SHARED_SDB, bytes: fs.statSync(SHARED_SDB).size, sha256: sha256File(SHARED_SDB), records: readSdbRecordsAuto(fs.readFileSync(SHARED_SDB)).records.length },
    extraction
  },
  installPreflight: {
    liveCak: LIVE_AJ,
    liveCakEntries: live.files.length,
    sharedEntriesWithLive: overlap,
    installableWithLiveSet: !installBlocked,
    reason: installBlocked
      ? 'The staged CAKs contain shared virtual paths also provided by the live AJ_Lee_2K15_14006.cak. The loader refuses duplicate providers, so these CAKs must be merged into one shared bake (and the shared SDB/table rows reconciled) before installation.'
      : 'No shared virtual paths with the live set.'
  },
  blockers,
  results
};

const allChecks = results.every((result) => result.keyMatchesBasename
  && result.staleOldIds.length === 0
  && result.stockPreserved.entranceListData
  && result.stockPreserved.csaDatabase
  && result.stockPreserved.cdefDatabase
  && result.stockPreserved.cutsceneNoRegistry
  && result.stockPreserved.textureDatabase
  && result.stockPreserved.sdb);
report.verdict = allChecks
  ? (installBlocked ? 'STAGE-PASS' + (blockers.length ? ' / ' + blockers.length + ' BLOCKED' : '') + ' / INSTALL-BLOCKED' : 'STAGE-PASS' + (blockers.length ? ' / ' + blockers.length + ' BLOCKED' : ''))
  : 'STAGE-FAIL';
writeJson(path.join(RUN, 'batch-result.json'), report);
console.log(JSON.stringify({
  run: RUN,
  verdict: report.verdict,
  results: results.map((result) => ({ folder: result.folder, newId: result.newId, cak: result.cak, sha256: result.cakSha256, entries: result.entryCount, key: result.archiveKey })),
  blockers,
  installPreflight: report.installPreflight
}, null, 2));
