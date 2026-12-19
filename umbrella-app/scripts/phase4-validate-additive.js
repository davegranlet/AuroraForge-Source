'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createAdditiveEntranceConverter } = require('../electron/services/additive-entrance-converter');
const { readSdbRecordsAuto } = require('../app/tools/entry-studio/tools/sdb-read.js');

const STOCK = 'C:\\Users\\dgran\\AppData\\Local\\Temp\\opencode\\phase4-stock';
const SOURCES = 'C:\\mods-2k26\\imports';
const WORK = 'C:\\Users\\dgran\\AppData\\Local\\Temp\\opencode\\phase4-validation-af';
const OUTPUTS = 'C:\\nt100-codebasemain\\outputs\\import-feature-20261203';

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
  oodlePath: 'C:\\SteamLibrary\\steamapps\\common\\WWE 2K26\\oo2core_9_win64.dll',
  texturesTdb: path.join(STOCK, '_textures.tdb'),
  catalogPath: 'C:\\nt100-codebasemain\\.local\\hide-live\\fresh-20261202\\printout\\catalog-map\\catalog-path-map.csv'
});

if (fs.existsSync(WORK)) throw new Error('Refusing to overwrite ' + WORK);
const folders = fs.readdirSync(SOURCES, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
const selectedNames = ['AJ Lee [2K15]', "Batista [SvR'10]", "Brian Kendrick, THE [SvR'10]"];
const plans = folders.map((folder) => converter.planMod(path.join(SOURCES, folder)));
const selected = selectedNames.map((name) => plans.find((plan) => plan.folder === name)).filter(Boolean);
const shared = converter.prepareSharedSdb(selected.map((plan) => plan.derivedName), path.join(WORK, 'shared', 'Sdb', 'ENG.sdb'));
const originalRecords = readSdbRecordsAuto(fs.readFileSync(path.join(STOCK, 'ENG.sdb'))).records;
const sharedRecords = readSdbRecordsAuto(fs.readFileSync(shared.outPath)).records;
const originalById = new Map(originalRecords.map((record) => [record.id >>> 0, record.text]));
const sharedById = new Map(sharedRecords.map((record) => [record.id >>> 0, record.text]));
let stockSdbPreserved = true;
for (const [id, text] of originalById) if (sharedById.get(id) !== text) stockSdbPreserved = false;
const converted = [];
const blockers = [];
for (const plan of selected) {
  if (plan.status !== 'yes') { blockers.push({ folder: plan.folder, reason: plan.reason }); continue; }
  const id = converter.allocateId();
  const afName = plan.afName;
  const nameString = shared.nameIds[afName];
  if (!Number.isInteger(nameString)) { blockers.push({ folder: plan.folder, reason: 'No prepared shared SDB id for ' + afName }); continue; }
  try {
    const result = converter.convert(plan.sourcePath, { newId: id, nameString, sharedSdbPath: shared.outPath });
    converted.push({
      folder: plan.folder, derivedName: plan.derivedName, afName, nameString,
      oldId: result.oldId, newId: result.newId,
      output: result.output, bytes: result.bytes, sha256: result.sha256,
      archiveName: result.archiveName, archiveKey: result.archiveKey,
      derivedKey: result.derivedKey, keyMatchesBasename: result.keyMatchesBasename,
      lane16: result.lane16, fileCount: result.fileCount,
      suspiciousOldPaths: result.suspiciousOldPaths,
      build: result.build,
      phases: result.phases
    });
  } catch (error) {
    blockers.push({ folder: plan.folder, reason: String(error.message || error) });
  }
}
const report = {
  schema: 'auroraforge/additive-validation/v1',
  createdAt: new Date().toISOString(),
  sourceRoot: SOURCES,
  planOnly: true,
  imported: false,
  prefixRule: 'AF- <derived mod name> for every additive entry; stock strings/rows unchanged.',
  sharedSdb: {
    path: shared.outPath,
    sha256: shared.sha256,
    beforeCount: shared.beforeCount,
    afterCount: shared.afterCount,
    nameIds: shared.nameIds,
    stockSdbPreserved,
    stockAjLee: sharedById.get(789993802) || null
  },
  counts: {
    folders: plans.length,
    yes: plans.filter((plan) => plan.status === 'yes').length,
    partial: plans.filter((plan) => plan.status === 'must-ask').length,
    refused: plans.filter((plan) => plan.status === 'refuse').length,
    converted: converted.length,
    blockers: blockers.length
  },
  plans,
  converted,
  blockers
};
fs.mkdirSync(OUTPUTS, { recursive: true });
fs.writeFileSync(path.join(OUTPUTS, 'PHASE4-ADDITIVE-VALIDATION.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ counts: report.counts, sharedSdb: report.sharedSdb, converted: converted.map((row) => ({ folder: row.folder, derivedName: row.derivedName, afName: row.afName, newId: row.newId, sha256: row.sha256, key: row.archiveKey })), blockers }, null, 2));
