'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { checkPropDependencies, idPatterns, SCHEMA } = require('./prop-dependency-check');

let temp = '';

test.before(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-prop-deps-'));
});

test.after(() => {
  fs.rmSync(temp, { recursive: true, force: true });
});

function project() {
  const dir = fs.mkdtempSync(path.join(temp, 'project-'));
  return dir;
}

test('builds zero-padded id patterns', () => {
  assert.deepStrictEqual(idPatterns('4'), ['4', '004', '0004', '00004', '000004']);
  assert.deepStrictEqual(idPatterns('0012'), ['0012', '00012', '000012']);
});

test('reports props whose assets are present and missing', () => {
  const dir = project();
  const profile = path.join(dir, 'scene.propsprofile');
  fs.writeFileSync(profile, 'PROP,4,0,0,105,0,0,60,15010;\r\nPROP,12,1,0,105,0,0,60,15010;\r\nPROP,999,2,0,105,0,0,60,15010;\r\n');
  fs.mkdirSync(path.join(dir, 'Props', '0004'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'Props', '0012'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'Props', '0004', '0004_table.mcd'), 'x');
  fs.writeFileSync(path.join(dir, 'Props', '0012', '0012_chair.mcd'), 'x');
  fs.writeFileSync(path.join(dir, 'Props', '0012', '0012_chair.mtls'), 'x');
  const report = checkPropDependencies(profile, dir);
  assert.strictEqual(report.schema, SCHEMA);
  assert.strictEqual(report.valid, true);
  assert.strictEqual(report.propCount, 3);
  assert.strictEqual(report.uniqueIds, 3);
  assert.deepStrictEqual(report.present.map((entry) => entry.propId), [4, 12]);
  assert.deepStrictEqual(report.missing.map((entry) => entry.propId), [999]);
  assert.deepStrictEqual(report.ambiguous, []);
  assert.strictEqual(report.present[1].files.length, 2);
  assert.ok(report.notes.some((note) => /Presence is checked by filename prefix only/.test(note)));
});

test('does not match a longer numeric prefix', () => {
  const dir = project();
  const profile = path.join(dir, 'scene.propsprofile');
  fs.writeFileSync(profile, 'PROP,5,0,0,105,0,0,60,15010;\r\n');
  fs.writeFileSync(path.join(dir, '00050_thing.mcd'), 'x');
  const report = checkPropDependencies(profile, dir);
  assert.strictEqual(report.valid, true);
  assert.deepStrictEqual(report.missing.map((entry) => entry.propId), [5]);
});

test('flags props with many matching files as ambiguous', () => {
  const dir = project();
  const profile = path.join(dir, 'scene.propsprofile');
  fs.writeFileSync(profile, 'PROP,7,0,0,105,0,0,60,15010;\r\n');
  for (let index = 0; index < 6; index += 1) fs.writeFileSync(path.join(dir, `0007_part${index}.mcd`), 'x');
  const report = checkPropDependencies(profile, dir);
  assert.strictEqual(report.ambiguous.length, 1);
  assert.strictEqual(report.ambiguous[0].propId, 7);
  assert.strictEqual(report.present.length, 0);
});

test('rejects a non-props profile and missing inputs', () => {
  const dir = project();
  const arena = path.join(dir, 'arena.arenaprofile');
  fs.writeFileSync(arena, 'ProfileStart,1,SMALL,1,true,false;\r\n');
  const wrongFormat = checkPropDependencies(arena, dir);
  assert.strictEqual(wrongFormat.valid, false);
  assert.ok(wrongFormat.errors.some((error) => /expected propsprofile/.test(error)));
  const missingProfile = checkPropDependencies(path.join(dir, 'none.propsprofile'), dir);
  assert.strictEqual(missingProfile.valid, false);
  const profile = path.join(dir, 'p.propsprofile');
  fs.writeFileSync(profile, 'PROP,4,0,0,105,0,0,60,15010;\r\n');
  const missingRoot = checkPropDependencies(profile, path.join(dir, 'nope'));
  assert.strictEqual(missingRoot.valid, false);
});
