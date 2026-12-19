'use strict';

// Aurora Forge - read-only comparison of two arena scene .jsfb files.
//
// Uses the established arena scene reader, so both files must match the scene
// invariants (identifier "Game", 7 root fields, layer vector at field 2). The
// report describes what differs structurally: layer counts, per-layer field
// counts, nested vector sizes, strings, and table shape deltas. It assigns no
// field names.

const path = require('node:path');
const { inspectScene } = require('./arena-scene/scene-report');

const SCHEMA = 'aurora-forge/arena-scene-diff/v1';

function layered(a, b) {
  const layers = [];
  const count = Math.max(a.layerCount, b.layerCount);
  for (let index = 0; index < count; index += 1) {
    const left = a.layers[index] || null;
    const right = b.layers[index] || null;
    if (!left || !right) {
      layers.push({ index, status: left ? 'removed' : 'added', a: left ? { fieldCount: left.fieldCount, nested: left.nestedVectors } : null, b: right ? { fieldCount: right.fieldCount, nested: right.nestedVectors } : null });
      continue;
    }
    const changes = [];
    if (left.fieldCount !== right.fieldCount) changes.push({ kind: 'fieldCount', a: left.fieldCount, b: right.fieldCount });
    const leftVectors = new Map((left.nestedVectors || []).map((v) => [v.fromField, v]));
    const rightVectors = new Map((right.nestedVectors || []).map((v) => [v.fromField, v]));
    for (const [field, vector] of rightVectors) {
      const other = leftVectors.get(field);
      if (!other) { changes.push({ kind: 'vectorAdded', field, count: vector.count }); continue; }
      if (vector.count !== other.count) changes.push({ kind: 'vectorCount', field, a: other.count, b: vector.count });
    }
    for (const [field, vector] of leftVectors) {
      if (!rightVectors.has(field)) changes.push({ kind: 'vectorRemoved', field, count: vector.count });
    }
    const leftStrings = new Set(left.strings || []);
    const rightStrings = new Set(right.strings || []);
    for (const value of rightStrings) if (!leftStrings.has(value)) changes.push({ kind: 'stringAdded', value });
    for (const value of leftStrings) if (!rightStrings.has(value)) changes.push({ kind: 'stringRemoved', value });
    layers.push({ index, status: changes.length ? 'changed' : 'same', a: { fieldCount: left.fieldCount, nested: left.nestedVectors }, b: { fieldCount: right.fieldCount, nested: right.nestedVectors }, changes });
  }
  return layers;
}

function shapesOf(report) {
  const map = new Map();
  for (const entry of report.shapes || []) map.set(entry.shape, entry.count);
  return map;
}

function safeScene(file) {
  const resolved = path.resolve(String(file || ''));
  try {
    return inspectScene(resolved);
  } catch (error) {
    return {
      file: resolved,
      sha256: null,
      bytes: 0,
      identifier: null,
      tableCount: 0,
      layerCount: 0,
      valid: false,
      errors: [String(error && error.message ? error.message : error)],
      layers: [],
      shapes: [],
      strings: []
    };
  }
}

function diffArenaScenes(fileA, fileB) {
  const a = safeScene(fileA);
  const b = safeScene(fileB);
  const result = {
    schema: SCHEMA,
    a: { file: a.file, sha256: a.sha256, bytes: a.bytes, identifier: a.identifier, tableCount: a.tableCount, layerCount: a.layerCount, valid: a.valid, errors: a.errors },
    b: { file: b.file, sha256: b.sha256, bytes: b.bytes, identifier: b.identifier, tableCount: b.tableCount, layerCount: b.layerCount, valid: b.valid, errors: b.errors },
    valid: a.valid && b.valid,
    errors: [],
    summary: null,
    layers: [],
    shapeDeltas: [],
    stringsAdded: [],
    stringsRemoved: [],
    notes: ['Layer positions do not carry a fixed meaning across arenas, so this report describes structural differences only.']
  };
  if (!a.valid || !b.valid) {
    result.errors.push(...(a.valid ? [] : a.errors.map((error) => `first scene: ${error}`)), ...(b.valid ? [] : b.errors.map((error) => `second scene: ${error}`)));
    return result;
  }
  result.layers = layered(a, b);
  const leftShapes = shapesOf(a);
  const rightShapes = shapesOf(b);
  for (const shape of new Set([...leftShapes.keys(), ...rightShapes.keys()])) {
    const left = leftShapes.get(shape) || 0;
    const right = rightShapes.get(shape) || 0;
    if (left !== right) result.shapeDeltas.push({ shape, a: left, b: right, delta: right - left });
  }
  result.shapeDeltas.sort((x, y) => y.delta * y.delta - x.delta * x.delta || x.shape.localeCompare(y.shape));
  const leftStrings = new Set(a.strings);
  const rightStrings = new Set(b.strings);
  result.stringsAdded = Array.from(rightStrings).filter((value) => !leftStrings.has(value)).sort();
  result.stringsRemoved = Array.from(leftStrings).filter((value) => !rightStrings.has(value)).sort();
  result.summary = {
    byteEqual: a.sha256 === b.sha256,
    layerCountA: a.layerCount,
    layerCountB: b.layerCount,
    layerCountDelta: b.layerCount - a.layerCount,
    layersSame: result.layers.filter((layer) => layer.status === 'same').length,
    layersChanged: result.layers.filter((layer) => layer.status === 'changed').length,
    layersAdded: result.layers.filter((layer) => layer.status === 'added').length,
    layersRemoved: result.layers.filter((layer) => layer.status === 'removed').length,
    tableCountDelta: b.tableCount - a.tableCount,
    shapeDeltaCount: result.shapeDeltas.length,
    stringsAdded: result.stringsAdded.length,
    stringsRemoved: result.stringsRemoved.length
  };
  return result;
}

module.exports = { diffArenaScenes, SCHEMA };
