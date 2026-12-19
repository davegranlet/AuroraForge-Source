'use strict';
// Offline tests for the match-editor fix report.
//   node --test addons/match-editor-error-fix-files/tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { describe, validate } = require('../src/gameplay_fix_report');
const { applyPatches } = require('../../../animation/tools/jsfb-field-editor');
const { summarize } = require('../../../animation/tools/diff-jsfb-tables');

const REPO = path.resolve(__dirname, '..', '..', '..');
const FIXTURE = path.join(REPO, 'animation', 'tools', 'fixtures', 'matchtype', 'Rules', 'GameTypeData.jsfb');
// External inputs are never baked into the repo as absolute machine paths.
// Point these at the read-only inputs when you want the real-file checks to run:
//   AURORA_ADDONS_INPUT  = <root of the addon input set>
//   AURORA_2K26_EXTRACT  = <root of the 2K26 reference extraction>
const PACK = process.env.AURORA_ADDONS_INPUT
  ? path.join(process.env.AURORA_ADDONS_INPUT, 'Match Editor Error Fix Files', 'BakeMe')
  : null;
const EXTRACT = process.env.AURORA_2K26_EXTRACT
  ? path.join(process.env.AURORA_2K26_EXTRACT, 'Root')
  : null;
const havePack = PACK !== null && fs.existsSync(path.join(PACK, 'Gameplay', 'GameplayGroup.jsfb'));
const haveExtract = EXTRACT !== null && fs.existsSync(path.join(EXTRACT, 'Gameplay', 'GameplayGroup.jsfb'));

test('validate accepts a repository JSFB fixture', () => {
  const res = validate(FIXTURE);
  assert.equal(res.ok, true);
  assert.equal(res.identifier, 'Game');
  assert.ok(res.rootFields > 0);
  assert.equal(res.unresolvedRootTargets, 0);
});

test('describe reports identity for identical copies', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mef-'));
  const copy = path.join(dir, 'copy.jsfb');
  fs.copyFileSync(FIXTURE, copy);
  const report = describe(FIXTURE, copy);
  assert.equal(report.byteEqual, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('describe reports a same-size value edit', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mef-'));
  const info = summarize(FIXTURE);
  const table = info.records[18].tableOffset;
  const edited = path.join(dir, 'edited.jsfb');
  applyPatches(FIXTURE, edited, [{ table, field: 5, value: 0x11223344 }]);
  const report = describe(FIXTURE, edited);
  assert.equal(report.byteEqual, false);
  assert.equal(report.bytesDelta, 0);
  assert.ok(report.commonPrefix > 0);
  assert.ok(report.insertionBands.every((band) => band.delta === 0));
  assert.equal(report.records.countA, report.records.countB);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the pack differs from stock only in GameplayGroup', { skip: !havePack || !haveExtract }, () => {
  for (const rel of ['Rules/GameTypeData.jsfb', 'Rules/TagRuleData.jsfb',
    'MatchCreator/MatchCreatorTables.jsfb', 'SharedGameplay/MatchTypeData.jsfb',
    'Gameplay/MatchTypes/MatchTypeGroup.jsfb']) {
    const a = path.join(EXTRACT, rel);
    const b = path.join(PACK, rel);
    const report = describe(a, b);
    assert.equal(report.byteEqual, true, rel + ' must be stock-identical');
  }
  const report = describe(path.join(EXTRACT, 'Gameplay', 'GameplayGroup.jsfb'),
    path.join(PACK, 'Gameplay', 'GameplayGroup.jsfb'));
  assert.equal(report.byteEqual, false);
  assert.equal(report.bytesDelta, 64);
  assert.deepEqual(report.insertionBands.map((band) => band.delta), [0, 4, 32, 56]);
  assert.equal(report.records.countA, report.records.countB);
});
