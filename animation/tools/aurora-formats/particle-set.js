'use strict';

// Aurora Forge - read-only reader for WWE ParticleSet .jsfb files.
//
// Two native samples exist (ParticleSet_322 and ParticleSet_950, both 144 bytes).
// They are byte-identical in structure, so the root shape is established but the
// field semantics are not. This reader reports the structure and the raw values
// only, and never claims to know what a field means.

const fs = require('node:fs');
const path = require('node:path');
const { inspect } = require('../inspect-jsfb-graph');

const SCHEMA = 'aurora-forge-particle-set/v1';

function readParticleSet(file) {
  const resolved = path.resolve(String(file || ''));
  let report;
  try {
    report = inspect(resolved, 1000, 4096);
  } catch (error) {
    return {
      schema: SCHEMA,
      file: resolved,
      bytes: fs.statSync(resolved).size,
      sha256: null,
      identifier: null,
      valid: false,
      errors: [String(error && error.message ? error.message : error)],
      root: null,
      tables: [],
      strings: [],
      notes: []
    };
  }
  const result = {
    schema: SCHEMA,
    file: resolved,
    bytes: report.bytes,
    sha256: report.sha256,
    identifier: report.identifier,
    valid: false,
    errors: [],
    root: null,
    tables: [],
    strings: [],
    notes: [
      'Root shape and table count are established by two independent samples. Field meanings are not established, so raw values are reported only.'
    ]
  };
  if (report.identifier !== 'Part') {
    result.errors.push(`identifier is ${JSON.stringify(report.identifier)}, expected "Part"`);
    return result;
  }
  if (report.tables.length < 2) {
    result.errors.push(`expected at least 2 tables, found ${report.tables.length}`);
    return result;
  }
  const root = report.tables[0];
  if (root.fields.length !== 3) {
    result.errors.push(`root has ${root.fields.length} fields, expected 3`);
    return result;
  }
  if (!root.fields[1].ref || root.fields[1].ref.kind !== 'vector' || root.fields[1].ref.count !== 1) {
    result.errors.push('root field 1 is not a single-entry vector');
    return result;
  }
  result.root = {
    offset: root.offset,
    vtableBytes: root.vtableBytes,
    objectBytes: root.objectBytes,
    fieldCount: root.fields.length,
    fields: root.fields.map((field) => ({
      id: field.id,
      kind: field.ref ? field.ref.kind : (field.storageWidth === undefined ? 'absent' : 'scalar'),
      vectorCount: field.ref && field.ref.kind === 'vector' ? field.ref.count : null,
      u32: field.u32 === undefined ? null : field.u32,
      storageWidth: field.storageWidth === undefined ? null : field.storageWidth
    }))
  };
  result.tables = report.tables.map((table) => ({
    offset: table.offset,
    vtableBytes: table.vtableBytes,
    objectBytes: table.objectBytes,
    fieldCount: table.fields.length,
    fields: table.fields.map((field) => ({
      id: field.id,
      kind: field.ref ? field.ref.kind : (field.storageWidth === undefined ? 'absent' : 'scalar'),
      u32: field.u32 === undefined ? null : field.u32,
      storageWidth: field.storageWidth === undefined ? null : field.storageWidth,
      storageBytes: field.storageBytes
    }))
  }));
  const strings = new Set();
  for (const table of report.tables) {
    for (const field of table.fields) {
      if (field.ref && field.ref.kind === 'string' && field.ref.value !== '') strings.add(field.ref.value);
    }
  }
  result.strings = Array.from(strings).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  result.valid = result.errors.length === 0;
  return result;
}

module.exports = { readParticleSet, SCHEMA };
