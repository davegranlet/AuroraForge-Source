const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { buildCak, verifyCak } = require('../../../cak-foundry/electron/archive-repackager.js');

const ROOT = path.resolve(__dirname, '../../../..');
const source = path.join(
  'D:', 'games', '2k26-extracts-2',
  'aurora-full-extract-v116-20260903-221507', 'Root',
  'Arena', 'Stadium', 'The_619_Arena', 'The_619_Arena.jsfb'
);
const work = __dirname;
const bakeRoot = path.join(work, 'BakeMe-The-619-Arena-fog');
const relative = path.join('Arena', 'Stadium', 'The_619_Arena', 'The_619_Arena.jsfb');
const output = path.join(work, 'The-619-Arena-match-fog.cak');

const sourceBytes = fs.readFileSync(source);
const outputBytes = Buffer.from(sourceBytes);
const torchHash = Buffer.from('9a52de6925bd5df3', 'hex').reverse();
const fogHash = Buffer.from('e1165f1760dd96fc', 'hex').reverse();
const patchOffset = 12312;
if (!outputBytes.subarray(patchOffset, patchOffset + 8).equals(torchHash)) {
  throw new Error(`Unexpected source bytes at ${patchOffset}: ${outputBytes.subarray(patchOffset, patchOffset + 8).toString('hex')}`);
}
fogHash.copy(outputBytes, patchOffset);

fs.rmSync(bakeRoot, { recursive: true, force: true });
fs.mkdirSync(path.dirname(path.join(bakeRoot, relative)), { recursive: true });
fs.writeFileSync(path.join(bakeRoot, relative), outputBytes);
const built = buildCak(bakeRoot, output, { storeRaw: true });
const verified = verifyCak(output, require('../../../cak-foundry/electron/archive-repackager.js').scanBakeFolder(bakeRoot));
const report = {
  target: 'The 619 Arena (ArenaData id 421)',
  source,
  payload: relative,
  controlledChange: {
    offset: patchOffset,
    from: '9a52de6925bd5df3',
    to: 'e1165f1760dd96fc',
    fromPath: 'Particle/Popcorn/Game/Particles/Env/Orion_amb_FX/vfx_orion_aztec_torches.pkfx',
    toPath: 'Particle/Popcorn/Game/Particles/gamePlay/vfx_wwe26_fog_hovering_blue.pkfx',
    preservedSceneObject: 'Torch vfx sfx emitter',
    preservedAudio: 'Play_sfx_torch_lp'
  },
  sourceSha256: crypto.createHash('sha256').update(sourceBytes).digest('hex').toUpperCase(),
  payloadSha256: crypto.createHash('sha256').update(outputBytes).digest('hex').toUpperCase(),
  archiveSha256: crypto.createHash('sha256').update(fs.readFileSync(output)).digest('hex').toUpperCase(),
  archiveBytes: fs.statSync(output).size,
  build: { files: built.files, folders: built.folders, warnings: built.warnings || [] },
  verification: verified
};
fs.writeFileSync(path.join(work, 'The-619-Arena-match-fog.report.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ output, report: path.join(work, 'The-619-Arena-match-fog.report.json'), archiveSha256: report.archiveSha256, archiveBytes: report.archiveBytes, verification: verified }, null, 2));
