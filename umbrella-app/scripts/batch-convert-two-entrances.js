'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { createAdditiveEntranceConverter, lane16 } = require('C:/nt100-codebasemain/umbrella-app/electron/services/additive-entrance-converter.js');

const IMPORTS = 'C:\\SteamLibrary\\steamapps\\common\\WWE 2K26\\imports';
const PHASE4 = 'C:\\Users\\dgran\\AppData\\Local\\Temp\\opencode\\phase4-stock';
const GAME = 'C:\\SteamLibrary\\steamapps\\common\\WWE 2K26';
const HELPER = 'C:\\nt100-codebasemain\\umbrella-app\\app\\tools\\cak-helper\\AuroraCakHelper.exe';
const CATALOG = 'C:\\nt100-codebasemain\\.local\\hide-live\\fresh-20261202\\printout\\catalog-map\\catalog-path-map.csv';
const ROOT = 'C:\\Users\\dgran\\AppData\\Local\\Temp\\opencode\\batch-entrances';
const STOCK = path.join(ROOT, 'stock');
const WORK = path.join(ROOT, 'work');
const MODS = [
  { folder: 'Hardy_Boyz_2K14_Entrance_Fix', oldId: 1317, newId: 14010, entryId: 18195, offset: 2753559127, stored: 282, expanded: 532 },
  { folder: 'Kazuchika Okada 2K20 Entrance Port', oldId: 100, newId: 14011, entryId: 18075, offset: 2753523590, stored: 300, expanded: 556 }
];

fs.mkdirSync(ROOT, { recursive: true });
fs.cpSync(PHASE4, STOCK, { recursive: true, force: true });
fs.mkdirSync(WORK, { recursive: true });
for (const mod of MODS) {
  const request = {
    archivePath: path.join(GAME, 'bakedfile01.cak'),
    oodlePath: path.join(GAME, 'oo2core_9_win64.dll'),
    outputRoot: STOCK,
    archiveKey: 4142057509,
    overwrite: false,
    entries: [{
      id: mod.entryId,
      offset: mod.offset,
      storedSize: mod.stored,
      expandedSize: mod.expanded,
      compressed: true,
      protected: true,
      relativePath: 'Cutscene/CutsceneAssembly/' + mod.oldId + '.jsfb',
      chunks: [{ end: mod.stored, flag: 0 }]
    }]
  };
  const requestPath = path.join(ROOT, 'extract-' + mod.oldId + '.request.json');
  fs.writeFileSync(requestPath, JSON.stringify(request, null, 2) + '\n');
  const result = spawnSync(HELPER, [requestPath], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error('AuroraCakHelper failed for ' + mod.oldId + ': ' + (result.stderr || result.stdout));
  const extracted = path.join(STOCK, 'Cutscene', 'CutsceneAssembly', mod.oldId + '.jsfb');
  if (!fs.existsSync(extracted)) throw new Error('Stock assembly missing after extraction: ' + extracted);
  const assemblies = path.join(STOCK, 'assemblies');
  fs.mkdirSync(assemblies, { recursive: true });
  fs.copyFileSync(extracted, path.join(assemblies, mod.oldId + '.jsfb'));
}

const converter = createAdditiveEntranceConverter({
  stock: {
    entranceListData: path.join(STOCK, 'EntranceListData.jsfb'),
    csaDatabase: path.join(STOCK, 'CsaDatabase.jsfb'),
    cdefDatabase: path.join(STOCK, 'CdefDatabase.jsfb'),
    cutsceneNoRegistry: path.join(STOCK, 'CutsceneNoRegistry.jsfb'),
    characterMapping: path.join(STOCK, 'CharacterMapping.jsfb'),
    sdb: path.join(STOCK, 'ENG.sdb'),
    assembliesDir: path.join(STOCK, 'assemblies')
  },
  userSdb: path.join(STOCK, 'ENG.sdb'),
  workRoot: WORK,
  oodlePath: path.join(GAME, 'oo2core_9_win64.dll'),
  helperPath: HELPER,
  texturesTdb: path.join(STOCK, '_textures.tdb'),
  catalogPath: CATALOG
});

const results = [];
for (const mod of MODS) {
  const source = path.join(IMPORTS, mod.folder);
  const plan = converter.planMod(source);
  if (plan.status !== 'yes') throw new Error(mod.folder + ' is not convertible: ' + plan.reason);
  if (!converter.isIdFree(mod.newId)) throw new Error('Entrance id is not free: ' + mod.newId);
  const name = plan.derivedName;
  if (!name) throw new Error('No derived name for ' + mod.folder);
  const sdbPath = path.join(ROOT, 'shared-' + mod.newId + '.sdb');
  const shared = converter.prepareSharedSdb([name], sdbPath);
  const nameString = shared.nameIds['AF- ' + name];
  if (!Number.isInteger(nameString)) throw new Error('SDB id missing for ' + mod.folder);
  const conversion = converter.convert(source, { newId: mod.newId, nameString, sharedSdbPath: shared.outPath });
  results.push({
    folder: mod.folder,
    oldId: mod.oldId,
    newId: mod.newId,
    afName: 'AF- ' + name,
    nameString,
    cak: conversion.output,
    sha256: conversion.sha256,
    bytes: conversion.bytes,
    archiveKey: conversion.archiveKey,
    keyMatchesBasename: conversion.keyMatchesBasename,
    lane16: conversion.lane16,
    entries: conversion.fileCount,
    suspiciousOldPaths: conversion.suspiciousOldPaths,
    verified: conversion.build && conversion.build.verified,
    payloadVerified: conversion.build && conversion.build.payloadVerified
  });
}
fs.writeFileSync(path.join(ROOT, 'batch-result.json'), JSON.stringify({ schema: 'auroraforge/batch-entrances/v1', createdAt: new Date().toISOString(), results }, null, 2) + '\n');
console.log(JSON.stringify({ results }, null, 2));
