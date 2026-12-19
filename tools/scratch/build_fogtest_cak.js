'use strict';
// Build the FogTest package under the "add, never replace" rule.
//
// NEW asset:
//   Environment/Match_Types/Inferno/FogTest.jsfb
//     = a copy of the stock Inferno environment, with the 12 particle effect
//       references changed to blue fog. The stock Inferno_Match.jsfb is NOT
//       included in the CAK and is NOT modified on disk.
//
// To make the engine load the copy, exactly one 8-byte reference has to point
// at it. That reference lives in Arena/Match_types/ArenaMatchData.jsfb, table
// @68 field f2 (the Inferno row). This script writes a *copy* of ArenaMatchData
// with only that 8-byte value changed, and packages that copy as well. The
// stock asset on disk is untouched; nothing is replaced inside the CAK by a
// file of the same path as an existing asset except ArenaMatchData itself,
// which is called out explicitly in the test sheet.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const { buildCak } = require('C:/nt100-codebasemain/cak-foundry/electron/archive-repackager.js');

const W = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106';
const SRC = 'D:/forge-files/tmp-full-v116-extract-fast';
const TOOL = 'C:/nt100-codebasemain/animation/tools/match-env-effect-swap.js';

const bakeRoot = path.join(W, 'outputs/fogtest-bake');
const infernoOut = path.join(bakeRoot, 'Environment/Match_Types/Inferno/FogTest.jsfb');
const matchDataOut = path.join(bakeRoot, 'Arena/Match_types/ArenaMatchData.jsfb');
const cakPath = path.join(W, 'outputs/fogtest/FogTest-20261107.cak');

const FOG = 'Particle/Popcorn/Game/Particles/gamePlay/vfx_wwe26_fog_hovering_blue.pkfx';
const STOCK_INFERNO = 'Environment/Match_Types/Inferno/Inferno_Match.jsfb';
const NEW_FOGTEST = 'Environment/Match_Types/Inferno/FogTest.jsfb';

for (const d of [path.dirname(infernoOut), path.dirname(matchDataOut), path.dirname(cakPath)]) {
  fs.mkdirSync(d, { recursive: true });
}

function run(args) {
  return execFileSync(process.execPath, [TOOL, ...args], { encoding: 'utf8' });
}

// 1) copy of the inferno environment, effects -> blue fog
const r1 = run([
  path.join(SRC, STOCK_INFERNO), infernoOut,
  '--to', FOG,
  '--report', path.join(path.dirname(cakPath), 'swap-report-fogtest.json'),
]);
console.log('--- FogTest.jsfb ---');
console.log(r1.trim());

// 2) copy of ArenaMatchData with the Inferno row pointing at FogTest.jsfb
const r2 = run([
  path.join(SRC, 'Arena/Match_types/ArenaMatchData.jsfb'), matchDataOut,
  '--from', STOCK_INFERNO,
  '--to', NEW_FOGTEST,
  '--report', path.join(path.dirname(cakPath), 'swap-report-arenamatchdata.json'),
]);
console.log('--- ArenaMatchData.jsfb (retarget only) ---');
console.log(r2.trim());

// 3) verify the retarget is exactly one 8-byte field
const rep = JSON.parse(fs.readFileSync(path.join(path.dirname(cakPath), 'swap-report-arenamatchdata.json'), 'utf8'));
if (rep.patchedCount !== 1 || rep.bytesChanged < 1 || rep.bytesChanged > 8 || !rep.onlyEightByteFieldsChanged) {
  throw new Error('ArenaMatchData retarget was not a single 8-byte-field edit: ' + JSON.stringify({
    patched: rep.patchedCount, changed: rep.bytesChanged, ok: rep.onlyEightByteFieldsChanged,
  }));
}

// 4) package
const result = buildCak(bakeRoot, cakPath, { storeRaw: true });
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').toUpperCase();

console.log('\n--- package ---');
console.log(JSON.stringify({
  cak: path.relative(W, cakPath),
  cakBytes: result.bytes,
  cakSha256: sha(cakPath),
  files: result.fileCount,
  folders: result.folderCount,
  verified: result.verified,
  payloadVerified: result.payloadVerified,
  archiveKey: result.archiveKey,
  warnings: result.warnings,
}, null, 2));

console.log('\npayloads:');
for (const p of [infernoOut, matchDataOut]) {
  console.log('  ' + path.relative(bakeRoot, p).split(path.sep).join('/') +
    '  ' + fs.statSync(p).size + ' B  ' + sha(p));
}
