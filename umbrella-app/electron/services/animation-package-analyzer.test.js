'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { analyzeAnimationPayload, readPackRegistration } = require('./animation-package-analyzer');

const result = analyzeAnimationPayload([
  { relativePath: 'Animation/Entrance/14000.clips' },
  { relativePath: 'Animation/Entrance/14000.adefs' },
  { relativePath: 'Animation/Victory/14001.clips' },
  { relativePath: 'Animation/Victory/14002.adefs' },
  { relativePath: 'Entrances/EntranceListData.jsfb' },
  { relativePath: 'Props/0001/Test.mcd' }
]);

assert.deepStrictEqual(result.motionIds, ['14000', '14001', '14002']);
assert.strictEqual(result.completePairs, 1);
assert.deepStrictEqual(result.missingAdefs, ['Animation/Victory/14001.clips']);
assert.deepStrictEqual(result.missingClips, ['Animation/Victory/14002.adefs']);
assert.deepStrictEqual(result.registries, ['Entrances/EntranceListData.jsfb']);
assert.deepStrictEqual(result.propFiles, ['Props/0001/Test.mcd']);

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-pack-registration-'));
try {
  const slotPack = path.join(temp, 'slot-pack');
  fs.mkdirSync(path.join(slotPack, 'Instructions'), { recursive: true });
  fs.mkdirSync(path.join(slotPack, 'Animation', 'Entrance'), { recursive: true });
  fs.writeFileSync(path.join(slotPack, 'Instructions', 'TRIBUTE SLOT SETUP.txt'), [
    'TRIBUTE SLOT SETUP',
    '',
    'Open TRIBUTE > Teams Manager > Entrance Anims > LOAD ID LIST.',
    '',
    'ID    Entrance                         Characters / Actor Type',
    '856   Shawn Michaels - Zip Line        1 / Single',
    '905   Team Xtreme                     3 / Trio',
    '999   Missing Motion                  2 / Tag'
  ].join('\n'), 'utf8');
  for (const id of ['1000856', '1100856', '1000905', '1100905']) {
    fs.writeFileSync(path.join(slotPack, 'Animation', 'Entrance', `${id}.clips`), 'clips');
    fs.writeFileSync(path.join(slotPack, 'Animation', 'Entrance', `${id}.adefs`), 'adefs');
  }
  const analysis = analyzeAnimationPayload([
    { relativePath: 'Animation/Entrance/1000856.clips' },
    { relativePath: 'Animation/Entrance/1000856.adefs' },
    { relativePath: 'Animation/Entrance/1100856.clips' },
    { relativePath: 'Animation/Entrance/1100856.adefs' },
    { relativePath: 'Animation/Entrance/1000905.clips' },
    { relativePath: 'Animation/Entrance/1000905.adefs' },
    { relativePath: 'Animation/Entrance/1100905.clips' },
    { relativePath: 'Animation/Entrance/1100905.adefs' }
  ]);
  const slotReport = readPackRegistration(slotPack, analysis.motionIds);
  assert.strictEqual(slotReport.slotTables.length, 1);
  assert.strictEqual(slotReport.slotTables[0].source, 'Instructions/TRIBUTE SLOT SETUP.txt');
  assert.deepStrictEqual(slotReport.slotTables[0].entries.map((entry) => entry.id), [856, 905, 999]);
  assert.deepStrictEqual(slotReport.slotTables[0].entries[1], {
    id: 905,
    name: 'Team Xtreme',
    characters: 3,
    actorType: 'Trio',
    raw: '905   Team Xtreme                     3 / Trio'
  });
  assert.strictEqual(slotReport.crossCheck.documentedCount, 3);
  assert.deepStrictEqual(slotReport.crossCheck.documentedWithoutPayload, [999]);
  assert.deepStrictEqual(slotReport.crossCheck.matches[0].payloadMotionIds, ['1000856', '1100856']);
  assert.strictEqual(slotReport.crossCheck.matches[0].present, true);
  assert.deepStrictEqual(slotReport.crossCheck.payloadWithoutDocumentation, []);
  assert.deepStrictEqual(slotReport.replacements, []);

  const replacementPack = path.join(temp, 'replacement-pack');
  fs.mkdirSync(replacementPack, { recursive: true });
  fs.writeFileSync(path.join(replacementPack, 'READ THIS.txt'), [
    'Replacing>',
    '',
    'Randy Orton > Total Package 1 [Alternet Pyro is in both animation & particle folder]',
    'Matt Hardy V1 > Matt Hardy',
    'Jeff Hardy > Jeff Hardy',
    'Rated RKO > Supersnake Bros',
    '',
    'KNOWN ISSUES:',
    'AJ Lee - Right Arm Pose bug on Ring-In'
  ].join('\n'), 'utf8');
  const replacementReport = readPackRegistration(replacementPack, ['1000207']);
  assert.strictEqual(replacementReport.slotTables.length, 0);
  assert.strictEqual(replacementReport.replacements.length, 1);
  assert.strictEqual(replacementReport.replacements[0].source, 'READ THIS.txt');
  assert.deepStrictEqual(replacementReport.replacements[0].entries.map((entry) => entry.subject), ['Randy Orton', 'Matt Hardy V1', 'Jeff Hardy', 'Rated RKO']);
  assert.strictEqual(replacementReport.replacements[0].entries[0].target, 'Total Package 1 [Alternet Pyro is in both animation & particle folder]');

  const taggedPack = path.join(temp, 'tagged-pack');
  fs.mkdirSync(taggedPack, { recursive: true });
  fs.writeFileSync(path.join(taggedPack, 'SwapGuide.txt'), [
    'AJ Lee [2K15] - SHE LADY',
    'Batista [SvR\'10] - BATISTA',
    'Dolph Ziggler [2K15] - THIS IS PERFECTION'
  ].join('\n'), 'utf8');
  const taggedReport = readPackRegistration(taggedPack, []);
  assert.strictEqual(taggedReport.replacements.length, 1);
  assert.deepStrictEqual(taggedReport.replacements[0].entries[0], { subject: 'AJ Lee', sourceGame: '2K15', target: 'SHE LADY', raw: 'AJ Lee [2K15] - SHE LADY' });
  assert.strictEqual(taggedReport.replacements[0].entries[2].sourceGame, '2K15');

  const quietPack = path.join(temp, 'quiet-pack');
  fs.mkdirSync(quietPack, { recursive: true });
  fs.writeFileSync(path.join(quietPack, 'README.txt'), 'Install and bake.\nNothing else here.\n', 'utf8');
  const quietReport = readPackRegistration(quietPack, ['1001472']);
  assert.strictEqual(quietReport.slotTables.length, 0);
  assert.strictEqual(quietReport.replacements.length, 0);
  assert.deepStrictEqual(quietReport.crossCheck.payloadWithoutDocumentation, ['1001472']);
  assert.strictEqual(readPackRegistration(path.join(temp, 'missing'), []).crossCheck.documentedCount, 0);
  console.log('Animation package analyzer test passed.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
