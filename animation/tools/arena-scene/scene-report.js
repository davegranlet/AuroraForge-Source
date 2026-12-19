'use strict';

// Aurora Forge - read-only structural report for arena scene .jsfb files.
//
// This is step one of the arena toolkit plan: read-only import and report. It
// does not identify layers semantically, edit anything, or write.
//
// Established from the native arena scenes in the v116 reference extraction
// (Arena/Main/*/*.jsfb and Arena/Stadium/CAA_*/*.jsfb):
//
//   - identifier is always "Game";
//   - the root table always has 7 fields;
//   - root field 2 is a vector of tables whose count varies per arena
//     (observed 2..12) and is the scene's layer list;
//   - root field 3 is a vector of exactly one table in every sample.
//
// What each layer contains is NOT established. The reference toolkit's schema
// is proprietary and unavailable, so this report gives the structure and the
// raw field evidence only.

const path = require('node:path');
const { inspect } = require('../inspect-jsfb-graph');

const REPORT_SCHEMA = 'aurora-forge-arena-scene/v1';
const ROOT_FIELD_COUNT = 7;
const LAYER_FIELD = 2;
const WRAPPER_FIELD = 3;
const MAX_LAYERS = 256;
const MAX_TABLES = 20000;

function collectStrings(report) {
  const values = new Set();
  for (const table of report.tables) {
    for (const field of table.fields) {
      if (field.ref && field.ref.kind === 'string' && field.ref.value !== '') values.add(field.ref.value);
    }
  }
  return Array.from(values).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function shapeCensus(report) {
  const shapes = new Map();
  for (const table of report.tables) {
    const shape = `${table.vtableBytes}/${table.objectBytes}/${table.fields.length}`;
    shapes.set(shape, (shapes.get(shape) || 0) + 1);
  }
  return Array.from(shapes.entries())
    .map(([shape, count]) => ({ shape, count }))
    .sort((a, b) => b.count - a.count || a.shape.localeCompare(b.shape));
}

function describeTable(table) {
  return {
    offset: table.offset,
    vtableBytes: table.vtableBytes,
    objectBytes: table.objectBytes,
    fieldCount: table.fields.length,
    fields: table.fields.map((field) => ({
      id: field.id,
      storageWidth: field.storageWidth === undefined ? null : field.storageWidth,
      u32: field.u32 === undefined ? null : field.u32,
      kind: field.ref ? field.ref.kind : (field.storageWidth === undefined ? 'absent' : 'scalar'),
      vectorCount: field.ref && field.ref.kind === 'vector' ? field.ref.count : null,
      string: field.ref && field.ref.kind === 'string' ? field.ref.value : null
    }))
  };
}

function layerSummary(report, byOffset, layerOffset) {
  const table = byOffset.get(layerOffset);
  if (!table) return null;
  const nested = [];
  for (const field of table.fields) {
    if (!field.ref) continue;
    if (field.ref.kind === 'vector' && Array.isArray(field.ref.targets)) {
      nested.push({ fromField: field.id, count: field.ref.count, tableEntries: field.ref.tables });
    } else if (field.ref.kind === 'table') {
      nested.push({ fromField: field.id, kind: 'table' });
    }
  }
  return {
    offset: layerOffset,
    vtableBytes: table.vtableBytes,
    objectBytes: table.objectBytes,
    fieldCount: table.fields.length,
    strings: table.fields.filter((field) => field.ref && field.ref.kind === 'string').map((field) => field.ref.value),
    nestedVectors: nested
  };
}

function inspectScene(file, options = {}) {
  const resolved = path.resolve(String(file || ''));
  const report = inspect(resolved, options.maxTables || MAX_TABLES, options.maxVectorEntries || 8192);
  const byOffset = new Map(report.tables.map((table) => [table.offset, table]));
  const root = report.tables[0];
  const result = {
    schema: REPORT_SCHEMA,
    file: resolved,
    bytes: report.bytes,
    sha256: report.sha256,
    identifier: report.identifier,
    tableCount: report.tableCount,
    truncated: report.truncated,
    valid: false,
    errors: [],
    root: null,
    layers: [],
    wrapper: null,
    strings: collectStrings(report),
    shapes: shapeCensus(report),
    notes: [
      'Identifier, root field count, the layer vector at root field 2, and the single-table wrapper at root field 3 are established across the native arena scenes. Layer contents are not established, so no field meanings are claimed and nothing is written.'
    ]
  };
  if (report.identifier !== 'Game') {
    result.errors.push(`identifier is ${JSON.stringify(report.identifier)}, expected "Game"`);
    return result;
  }
  if (root.fields.length !== ROOT_FIELD_COUNT) {
    result.errors.push(`root has ${root.fields.length} fields, expected ${ROOT_FIELD_COUNT}`);
    return result;
  }
  const layerField = root.fields.find((field) => field.id === LAYER_FIELD);
  const wrapperField = root.fields.find((field) => field.id === WRAPPER_FIELD);
  if (!layerField || !layerField.ref || layerField.ref.kind !== 'vector') {
    result.errors.push(`root field ${LAYER_FIELD} is not a vector`);
    return result;
  }
  if (!wrapperField || !wrapperField.ref || wrapperField.ref.kind !== 'vector' || wrapperField.ref.count < 1 || wrapperField.ref.count > 2) {
    result.errors.push(`root field ${WRAPPER_FIELD} is not a 1..2 entry vector`);
    return result;
  }
  if (layerField.ref.count > MAX_LAYERS) {
    result.errors.push(`layer count ${layerField.ref.count} exceeds the ${MAX_LAYERS} limit`);
    return result;
  }
  result.root = {
    offset: root.offset,
    fieldCount: root.fields.length,
    fields: root.fields.map((field) => ({
      id: field.id,
      kind: field.ref ? field.ref.kind : (field.storageWidth === undefined ? 'absent' : 'scalar'),
      vectorCount: field.ref && field.ref.kind === 'vector' ? field.ref.count : null,
      u32: field.u32 === undefined ? null : field.u32,
      storageWidth: field.storageWidth === undefined ? null : field.storageWidth
    }))
  };
  result.layers = (layerField.ref.targets || []).map((offset) => layerSummary(report, byOffset, offset)).filter(Boolean);
  result.layerCount = result.layers.length;
  result.wrappers = (wrapperField.ref.targets || []).map((offset) => layerSummary(report, byOffset, offset)).filter(Boolean);
  result.wrapper = result.wrappers[0] || null;
  result.layerSignatures = result.layers.map((layer, index) => ({
    index,
    fieldCount: layer.fieldCount,
    nested: layer.nestedVectors.map((vector) => `f${vector.fromField}:${vector.count === undefined ? 'table' : vector.count}`).join(','),
    strings: layer.strings
  }));
  result.valid = result.errors.length === 0;
  return result;
}

module.exports = { inspectScene, REPORT_SCHEMA, ROOT_FIELD_COUNT, LAYER_FIELD, WRAPPER_FIELD };
