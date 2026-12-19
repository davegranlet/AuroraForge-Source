'use strict';
// Offline tests for the motion pack import validator.
//   node --test addons/tribute-new-motions-mod-2k26-v1-2/tests/*.test.js
// Real-pack test is gated on AURORA_ADDONS_INPUT, AURORA_2K26_EXTRACT (\Root)
// and AURORA_OODLE_DLL; no machine path is baked in.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { validatePack, groupMotionIds } = require('../src/motion_pack_validate');
const clips = require('../../../animation/tools/clips-layout');

const ADDONS = process.env.AURORA_ADDONS_INPUT;
const EXTRACT = process.env.AURORA_2K26_EXTRACT;
const OODLE = process.env.AURORA_OODLE_DLL;
const PACK = ADDONS ? path.join(ADDONS, 'TRIBUTE New Motions Mod 2K26 v1.2', 'TRIBUTE New Motions Mod 2K26 v1.2', 'BakeMe') : null;
const haveReal = Boolean(PACK && EXTRACT && OODLE && fs.existsSync(PACK) && fs.existsSync(EXTRACT) && fs.existsSync(OODLE));

test('groups the five camera variants under one motion id', () => {
  const groups = groupMotionIds(['1001472', '1101472', '1201472', '1301472', '1401472', '1001473']);
  assert.deepEqual(groups.get('1472'), ['1001472', '1101472', '1201472', '1301472', '1401472']);
  assert.deepEqual(groups.get('1473'), ['1001473']);
});

test('clip id is FNV-1a64 of the lowercased name', () => {
  assert.equal(clips.clipNameId('273_a_00_M_facial'), '0xC93E7DDB8B7141E1');
  assert.equal(clips.clipNameId('273_A_00_m_FACIAL'), '0xC93E7DDB8B7141E1');
});

test('a folder without Animation is rejected', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'motion-'));
  const result = validatePack(dir, {});
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.code === 'E001'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the real pack validates, is append-only and resolves clip ids', { skip: !haveReal }, () => {
  const result = validatePack(PACK, { reference: EXTRACT, oodle: OODLE });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.motions.length, 25);
  assert.equal(result.clips.files, 25);
  assert.equal(result.clips.uniqueIds, 229);
  assert.equal(result.clips.missingClipRefs, 5);
  assert.deepEqual(result.ids.collisions, []);
  assert.equal(result.registration.cutsceneJsbfs, 33);
  assert.equal(result.registration.missingForMotions, 0);
  const missing = result.warnings.filter((warning) => warning.code === 'W003').map((warning) => warning.message).join('\n');
  for (const name of ['1403_00_o5009_1', '1403_05_o5009_1', '1403_10_o5009_1']) {
    assert.ok(missing.includes(name), name);
  }
});
