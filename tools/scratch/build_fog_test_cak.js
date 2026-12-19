'use strict';
// Build the Blue Fog test CAK.
//
// Payload: Environment\Match_Types\Inferno\Inferno_Match.jsfb
//   = stock Inferno match-type environment with all 12 particle effect
//     references swapped to vfx_wwe26_fog_hovering_blue.pkfx.
//   All 8 Volcano_Torch_Emitter objects, the 8 flame trays and the 32 jitter
//   light curves are unchanged.
//
// Nothing is installed by this script. It only writes the .cak into the
// workflow outputs folder and verifies every payload byte on the way out.
const fs = require('fs');
const path = require('path');
const { buildCak } = require('C:/nt100-codebasemain/cak-foundry/electron/archive-repackager.js');

const W = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106';
const patched = path.join(W, 'outputs/matchtype-fog/Environment/Match_Types/Inferno/Inferno_Match.jsfb');
const bakeRoot = path.join(W, 'outputs/matchtype-fog-bake');
const cakPath = path.join(W, 'outputs/matchtype-fog/FogMatchType-20261107.cak');

const dest = path.join(bakeRoot, 'Environment', 'Match_Types', 'Inferno', 'Inferno_Match.jsfb');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.copyFileSync(patched, dest);

const src = fs.readFileSync(dest);
console.log('payload bytes:', src.length);
console.log('payload sha256:', require('crypto').createHash('sha256').update(src).digest('hex').toUpperCase());

const result = buildCak(bakeRoot, cakPath, { storeRaw: true });
console.log(JSON.stringify({
  output: path.relative(W, result.outputPath),
  bytes: result.bytes,
  fileCount: result.fileCount,
  folderCount: result.folderCount,
  verified: result.verified,
  payloadVerified: result.payloadVerified,
  archiveKey: result.archiveKey,
  profile: result.gameCompatibilityProfile,
  warnings: result.warnings,
}, null, 2));
console.log('cak sha256:', require('crypto').createHash('sha256').update(fs.readFileSync(cakPath)).digest('hex').toUpperCase());
