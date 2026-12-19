'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { diffArenaScenes, SCHEMA } = require('./diff-arena-scene');

const BASE = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Arena/Stadium';

test('reports a layer-count delta between two arena variants', () => {
  const a = path.join(BASE, 'MetLifeStadium', 'MetLifeStadium.jsfb');
  const b = path.join(BASE, 'MetLifeStadium_add_on_roof', 'MetLifeStadium_add_on_roof.jsfb');
  if (!fs.existsSync(a) || !fs.existsSync(b)) {
    console.log('arena samples not present; skipping');
    return;
  }
  const report = diffArenaScenes(a, b);
  assert.strictEqual(report.schema, SCHEMA);
  assert.strictEqual(report.valid, true);
  assert.deepStrictEqual(report.errors, []);
  assert.strictEqual(report.summary.layerCountA, 10);
  assert.strictEqual(report.summary.layerCountB, 13);
  assert.strictEqual(report.summary.layerCountDelta, 3);
  assert.strictEqual(report.summary.layersAdded, 3);
  assert.strictEqual(report.summary.layersRemoved, 0);
  assert.strictEqual(report.summary.byteEqual, false);
  assert.strictEqual(report.layers.length, 13);
  assert.ok(report.summary.shapeDeltaCount > 0);
});

test('reports an identical scene as unchanged', () => {
  const a = path.join(BASE, 'MetLifeStadium', 'MetLifeStadium.jsfb');
  if (!fs.existsSync(a)) {
    console.log('arena sample not present; skipping');
    return;
  }
  const report = diffArenaScenes(a, a);
  assert.strictEqual(report.valid, true);
  assert.strictEqual(report.summary.byteEqual, true);
  assert.strictEqual(report.summary.layerCountDelta, 0);
  assert.strictEqual(report.summary.layersChanged, 0);
  assert.strictEqual(report.summary.layersAdded, 0);
  assert.deepStrictEqual(report.stringsAdded, []);
  assert.deepStrictEqual(report.shapeDeltas, []);
});

test('reports both sides when one scene is not a valid arena scene', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-scene-diff-'));
  try {
    const bad = path.join(dir, 'not-a-scene.jsfb');
    fs.writeFileSync(bad, Buffer.from('nope'));
    const good = path.join(BASE, 'MetLifeStadium', 'MetLifeStadium.jsfb');
    if (!fs.existsSync(good)) { console.log('sample missing; skipping'); return; }
    const report = diffArenaScenes(good, bad);
    assert.strictEqual(report.valid, false);
    assert.ok(report.errors.some((error) => /second scene/.test(error)));
    assert.deepStrictEqual(report.layers, []);
    assert.strictEqual(report.summary, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
