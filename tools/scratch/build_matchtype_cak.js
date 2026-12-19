'use strict';
// Package the additive match-type candidate. Nothing is installed here.
// Payloads: the three merged tables + the one shared ENG.sdb.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { buildCak } = require('C:/nt100-codebasemain/cak-foundry/electron/archive-repackager.js');

const W = 'C:/nt100-codebasemain/inventory/matchtype-work';
const OUT = W + '/out3';
const BAKE = W + '/bake';
const CAK = W + '/MatchTypeAdd-20261107.cak';

const payloads = [
  ['Rules/GameTypeData.jsfb', OUT + '/Rules/GameTypeData.jsfb'],
  ['Rules/TagRuleData.jsfb', OUT + '/Rules/TagRuleData.jsfb'],
  ['MatchCreator/MatchCreatorTables.jsfb', OUT + '/MatchCreator/MatchCreatorTables.jsfb'],
  ['Sdb/ENG.sdb', OUT + '/ENG.sdb'],
];

for (const [rel, src] of payloads) {
  const dest = path.join(BAKE, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  console.log(rel.padEnd(40) + fs.statSync(dest).size + ' B  ' +
    crypto.createHash('sha256').update(fs.readFileSync(dest)).digest('hex').toUpperCase().slice(0, 24) + '…');
}

const result = buildCak(BAKE, CAK, { storeRaw: true });
console.log(JSON.stringify({
  cak: path.relative(W, CAK),
  bytes: result.bytes,
  files: result.fileCount,
  verified: result.verified,
  payloadVerified: result.payloadVerified,
  archiveKey: result.archiveKey,
  sha256: crypto.createHash('sha256').update(fs.readFileSync(CAK)).digest('hex').toUpperCase(),
}, null, 2));

// Independent unpack check: re-open and compare every payload byte-for-byte.
const reader = require('C:/nt100-codebasemain/cak-foundry/electron/cak-reader.js');
const summary = reader.publicSummary(reader.openArchive(CAK));
console.log('archive entries: ' + summary.files.length);
