'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { catalogue } = require('./cutscene-catalogue');

const repo = path.join(__dirname, '..', '..');
const skeleton = path.join(repo, 'umbrella-app', 'app', 'skeletons', '14000-base', 'BakeMe');
const sdb = path.join(skeleton, 'Sdb', 'ENG.sdb');
const fallback = path.join(__dirname, 'fixtures', 'cutscene', 'CutsceneFallbackData.jsfb');

function fixtureRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-cutscene-'));
  for (const rel of ['Cutscene/CutsceneNoRegistry.jsfb', 'Cutscene/ListData/CutsceneCastData.jsfb']) {
    const target = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(skeleton, ...rel.split('/')), target);
  }
  const fallbackTarget = path.join(dir, 'Cutscene', 'ListData', 'CutsceneFallbackData.jsfb');
  fs.mkdirSync(path.dirname(fallbackTarget), { recursive: true });
  fs.copyFileSync(fallback, fallbackTarget);
  return dir;
}

test('reads the registry and both list tables with resolved names', () => {
  const root = fixtureRoot();
  try {
    const report = catalogue({ root, sdbPath: sdb });
    assert.strictEqual(report.schema, 'auroraforge-cutscene-catalogue/v1');
    assert.strictEqual(report.tables.registry.count, 2353);
    assert.strictEqual(report.tables.cast.count, 296);
    assert.strictEqual(report.tables.fallback.count, 170);
    assert.strictEqual(report.sdbEncoding, 'legacy-rolling-xor');
    const first = report.tables.registry.rows[0];
    assert.strictEqual(first.id, 100);
    assert.strictEqual(first.name, 'THE ROCK');
    assert.ok(first.fields.length > 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the fallback table is optional and reported as absent', () => {
  const report = catalogue({ root: skeleton, sdbPath: sdb });
  assert.strictEqual(report.tables.fallback.present, false);
  assert.strictEqual(report.tables.fallback.rows.length, 0);
});

test('the catalogue is deterministic', () => {
  const root = fixtureRoot();
  try {
    assert.deepStrictEqual(JSON.parse(JSON.stringify(catalogue({ root, sdbPath: sdb }))), JSON.parse(JSON.stringify(catalogue({ root, sdbPath: sdb }))));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a root without the registry fails', () => {
  assert.throws(() => catalogue({ root: path.join(skeleton, 'Entrances'), sdbPath: sdb }), /Missing cutscene table/);
});
