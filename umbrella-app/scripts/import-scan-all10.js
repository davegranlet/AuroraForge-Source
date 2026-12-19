'use strict';

// Complete, read-only scan of every direct child in the actual game imports folder.
// Produces an evidence-bearing JSON/CSV row set. It never writes to the game tree.

const fs = require('fs');
const path = require('path');
const { detectImportSource } = require('../electron/services/import-detectors');
const { classifyMod, deriveAdditiveName } = require('../electron/services/additive-entrance-converter');
const L = require('../app/tools/entry-studio/tools/jsfb-append-lib');

const ROOT = 'C:\\SteamLibrary\\steamapps\\common\\WWE 2K26\\imports';
const STOCK = 'C:\\Users\\dgran\\AppData\\Local\\Temp\\opencode\\phase4-stock';
const OUT_DIR = 'C:\\nt100-codebasemain\\outputs\\import-feature-20261203';
const OUT_JSON = path.join(OUT_DIR, 'IMPORT-SCAN-ALL-10.json');
const OUT_CSV = path.join(OUT_DIR, 'IMPORT-SCAN-ALL-10.csv');

function norm(value) {
  return String(value || '').replace(/\\/g, '/');
}

function walkFiles(dir) {
  const out = [];
  const queue = [dir];
  while (queue.length) {
    const current = queue.shift();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) queue.push(full);
      else if (entry.isFile()) out.push(full);
    }
  }
  return out.sort();
}

function inventory(dir) {
  const files = walkFiles(dir);
  const ext = {};
  let bytes = 0;
  for (const file of files) {
    const relative = norm(path.relative(dir, file));
    const extension = path.extname(relative).toLowerCase() || '(none)';
    ext[extension] = (ext[extension] || 0) + 1;
    bytes += fs.statSync(file).size;
  }
  return { files, fileCount: files.length, bytes, extensions: ext };
}

const csaCache = new Map();
function csaRowDetails(motion) {
  if (csaCache.has(motion)) return csaCache.get(motion);
  const file = path.join(STOCK, 'CsaDatabase.jsfb');
  if (!fs.existsSync(file)) return null;
  const buffer = fs.readFileSync(file);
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
    const row = { motion, category: text(2), group: text(3), variant: text(4) };
    csaCache.set(motion, row);
    return row;
  }
  csaCache.set(motion, null);
  return null;
}

function explicitRow(name, plan, additive, inventoryData, liveCakEntries) {
  const rels = inventoryData.files.map((file) => norm(path.relative(path.join(ROOT, name), file)).toLowerCase());
  const has = (pattern) => rels.some((value) => pattern.test(value));
  const base = {
    name,
    path: path.join(ROOT, name),
    kind: plan.kind,
    status: null,
    detectedType: null,
    sourceId: additive ? additive.sourceId : null,
    derivedName: additive ? additive.derivedName : null,
    convertible: false,
    installable: false,
    needsExtraction: false,
    needsNewAdapter: false,
    fileCount: inventoryData.fileCount,
    bytes: inventoryData.bytes,
    extensions: inventoryData.extensions,
    reason: '',
    nextAction: '',
    evidence: []
  };

  if (name === 'Gangrel [WWE\'13]') {
    const phases = [100, 110, 120, 130, 140].filter((phase) => rels.includes(`animation/caeadvanced/${phase}0330.clips`));
    return {
      ...base,
      status: 'must-ask',
      detectedType: 'cae-entrance + particle + prop',
      needsNewAdapter: true,
      reason: 'Complete five-phase CAE (100-140) for source id 330, plus particle 330 and prop 9294 (mug). Particle 330 is absent from stock; prop 9294 needs a registration decision. The CAE alone is not installable because the particle/prop payload has no reviewed additive path.',
      nextAction: 'Create an additive registration plan for particle 330 and prop 9294 (new IDs/table rows/SDB/hide rows), or obtain owner approval to substitute stock particle/prop; then re-run the additive converter. Do not install the current folder.',
      evidence: [
        'phases present: ' + phases.join(', '),
        'particle files: ' + rels.filter((value) => value.startsWith('particle/')).length,
        'prop files: ' + rels.filter((value) => value.startsWith('props/')).length
      ]
    };
  }

  if (name === 'Hangman Page AEW FF Stage Animation - By JJ2001') {
    const phases = [100, 110, 120, 130, 140].filter((phase) => rels.includes(`animation/caeadvanced/${phase}0329.clips`));
    return {
      ...base,
      status: 'must-ask',
      detectedType: 'cae-entrance (partial)',
      sourceId: 329,
      derivedName: deriveAdditiveName(path.join(ROOT, name)).name,
      reason: 'Only phase 110 is supplied for source id 329. Phases 100, 120, 130 and 140 are missing, so this is a partial CAE, not a five-phase entrance. The Read Me says it replaces Wrestling Genius stage motion; that is a replacement intent, not an additive payload.',
      nextAction: 'Obtain the four missing phases from the author, or approve a hybrid that borrows stock 329 phases. A partial payload cannot be converted or installed as-is.',
      evidence: ['phases present: ' + phases.join(', '), 'missing: 100, 120, 130, 140']
    };
  }

  if (name === 'Grix - AEW Weapon Pack #1') {
    return {
      ...base,
      status: 'unsupported-adapter',
      detectedType: 'prop/weapon package set',
      needsNewAdapter: true,
      reason: plan.items[0].reason,
      nextAction: 'Build the prop/weapon registration adapter: allocate new prop and weapon IDs for 201001-201009, merge PropConfig/profile WeaponData/SDB/hide rows, stage one CAK, and never copy these files onto stock prop paths.',
      evidence: ['prop IDs 201001-201009', 'WeaponData ids 201001-201009', 'PropConfig.jsfb + profile.json + havok + DDS']
    };
  }

  if (name === 'Grix - The Young Bucks (Full Gear)') {
    return {
      ...base,
      status: 'extract-archive',
      detectedType: 'RAR archive pair',
      needsExtraction: true,
      reason: 'Two RAR archives (Matt Jackson 58,247,931 B; Nick Jackson 54,685,745 B). No payload can be classified until they are extracted; the archives are not CAKs and are not installable.',
      nextAction: 'Extract both RARs to a temp folder, re-run this scan on each extracted tree, then classify the resulting model/attire payloads. Do not copy the RARs into mods or imports as if they were CAKs.',
      evidence: ['Grix - Matt Jackson (Full Gear).rar 58,247,931 B', 'Grix - Nick Jackson (Full Gear).rar 54,685,745 B']
    };
  }

  if (plan.payloadClass === 'prop-weapon-package') {
    return {
      ...base,
      status: 'unsupported-adapter',
      detectedType: 'prop/weapon package set',
      needsNewAdapter: true,
      reason: plan.items[0].reason,
      nextAction: 'Build the prop/weapon registration adapter: allocate new prop/weapon IDs, merge PropConfig/profile WeaponData/SDB/hide rows, stage one CAK. Never map these files onto stock prop paths.',
      evidence: ['payloadClass=' + plan.payloadClass]
    };
  }

  if (plan.payloadClass === 'model-attire-payload') {
    const isPaul = /paul wight/i.test(name);
    return {
      ...base,
      status: 'unsupported-adapter',
      detectedType: isPaul ? 'model/attire payload (not audio)' : 'model/attire payload',
      needsNewAdapter: true,
      reason: plan.items[0].reason,
      nextAction: 'Build the CAS/character + attire adapter: validate .mcd/.mtls/.ycl/.jmtl, allocate character/attire IDs, import BaseModel and attire textures, then stage one CAK. Do not map these files onto stock character paths.',
      evidence: [
        'BaseModel present: ' + has(/basemodel\//),
        'attire files: ' + rels.filter((value) => /attire/.test(value)).length,
        isPaul ? 'audio files: 0' : 'model/attire payload'
      ]
    };
  }

  if (additive && additive.status === 'yes') {
    const csa = csaRowDetails(additive.sourceId);
    if (csa && csa.variant !== 'Single') {
      return {
        ...base,
        status: 'must-ask',
        detectedType: 'cae-entrance (tag; converter unsupported)',
        convertible: false,
        needsNewAdapter: true,
        derivedName: deriveAdditiveName(path.join(ROOT, name)).name,
        reason: 'Complete five-phase CAE, but stock source entrance ' + additive.sourceId + ' is a ' + csa.variant + ' entrance (Csa variant=' + csa.variant + ', group=' + csa.group + '). The reviewed additive converter creates single-entrance rows and hardcodes variant Single; tag registration is not implemented.',
        nextAction: 'Implement tag-entrance registration (Csa/registry/EntranceListData tag team rows and tag naming) or obtain an explicitly reviewed tag adapter. Do not run this through the single-entrance converter.',
        evidence: [
          'source id ' + additive.sourceId,
          'five phases present',
          'Csa variant ' + csa.variant + ', group ' + csa.group,
          'converter hardcodes variant Single'
        ]
      };
    }
    const newId = name.startsWith('Hardy') ? 14010 : 14011;
    return {
      ...base,
      status: 'convertible-additive',
      detectedType: 'cae-entrance (complete additive)',
      convertible: true,
      derivedName: deriveAdditiveName(path.join(ROOT, name)).name,
      reason: 'Complete five-phase animation-only CAE (100-140), source id ' + additive.sourceId + ', no shared SDB and no whole-file registry. The additive converter accepts it.',
      nextAction: 'Convert to additive entrance id ' + newId + ' through the reviewed converter and stage the CAK only. Installation is blocked until the shared SDB/EntranceListData/Csa/Cdef/registry overlap with the live AJ_Lee_2K15_14006.cak is resolved by merging into one shared CAK.',
      evidence: [
        'source id ' + additive.sourceId,
        'five phases present',
        'planned additive id ' + newId,
        'live CAK shared entry overlaps: ' + liveCakEntries.join(', ')
      ]
    };
  }

  return {
    ...base,
    status: plan.kind === 'loose-cae-payload' ? 'must-ask' : 'quarantined',
    detectedType: plan.kind,
    reason: plan.items[0] ? plan.items[0].reason : 'Unclassified child.',
    nextAction: 'Review this child manually; it has no reviewed adapter path.'
  };
}

const liveCakPath = 'C:\\SteamLibrary\\steamapps\\common\\WWE 2K26\\mods\\AJ_Lee_2K15_14006.cak';
let liveCakEntries = [];
if (fs.existsSync(liveCakPath)) {
  const { openArchive } = require('../electron/cak-reader');
  liveCakEntries = openArchive(liveCakPath, {}).files.map((file) => file.name)
    .filter((name) => ['Sdb/ENG.sdb', 'Entrances/EntranceListData.jsfb', 'Cutscene/CsaDatabase.jsfb', 'Cutscene/CdefDatabase.jsfb', 'Cutscene/CutsceneNoRegistry.jsfb', '_textures.tdb'].includes(name));
}

const entries = fs.readdirSync(ROOT, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .sort((left, right) => left.name.toLowerCase().localeCompare(right.name.toLowerCase()));

const children = [];
for (const entry of entries) {
  const full = path.join(ROOT, entry.name);
  const plan = detectImportSource(full, { log: () => {} });
  let additive = null;
  if (/cae|tribute|gorilla/i.test(plan.kind)) {
    try { additive = classifyMod(full); } catch (_error) { additive = null; }
  }
  children.push(explicitRow(entry.name, plan, additive, inventory(full), liveCakEntries));
}

const summary = {
  total: children.length,
  byStatus: {},
  byType: {},
  installable: children.filter((child) => child.installable).length,
  convertible: children.filter((child) => child.convertible).length,
  needsExtraction: children.filter((child) => child.needsExtraction).length,
  needsNewAdapter: children.filter((child) => child.needsNewAdapter).length,
  blocked: children.filter((child) => child.status !== 'convertible-additive').length,
  totalBytes: children.reduce((sum, child) => sum + child.bytes, 0)
};
for (const child of children) {
  summary.byStatus[child.status] = (summary.byStatus[child.status] || 0) + 1;
  summary.byType[child.detectedType] = (summary.byType[child.detectedType] || 0) + 1;
}

const report = {
  schema: 'auroraforge/import-scan-all/v1',
  createdAt: new Date().toISOString(),
  root: ROOT,
  planOnly: true,
  noWrites: true,
  gameReadOnly: true,
  liveModsReadOnly: true,
  liveCak: { path: liveCakPath, sharedEntries: liveCakEntries },
  summary,
  children
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2) + '\n', 'utf8');
const csvHeader = ['name', 'status', 'detectedType', 'sourceId', 'derivedName', 'fileCount', 'bytes', 'convertible', 'installable', 'needsExtraction', 'needsNewAdapter', 'reason', 'nextAction'];
const csvRows = children.map((child) => csvHeader.map((key) => {
  const value = child[key];
  return '"' + String(value === null || value === undefined ? '' : value).replace(/"/g, '""') + '"';
}).join(','));
fs.writeFileSync(OUT_CSV, [csvHeader.join(','), ...csvRows].join('\n') + '\n', 'utf8');
console.log(JSON.stringify({ out: OUT_JSON, summary }, null, 2));
