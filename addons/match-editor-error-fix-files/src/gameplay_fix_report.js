#!/usr/bin/env node
'use strict';
// Aurora Forge — read-only report for the "Match Editor Error Fix Files" pack.
//
// The pack is an overlay of six JSFB tables.  This tool does NOT patch anything:
// it measures whether two copies are identical, and if not, where the bytes and
// root-table references differ.  It is deliberately a report generator because
// the defect class in this pack could not be proven from the data alone.
//
// Reuses the existing JSFB reader (aurora-formats/jsfb.js) and diff tool.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const j = require('../../../animation/tools/aurora-formats/jsfb');
const lib = require('../../../animation/tools/jsfb-append-lib');
const { summarize } = require('../../../animation/tools/diff-jsfb-tables');

const SCHEMA = 'aurora-forge/jsfb-file-report/v1';

function sha(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();
}

function commonPrefix(a, b) {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i += 1;
  return i;
}

function commonSuffix(a, b) {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[a.length - 1 - i] === b[b.length - 1 - i]) i += 1;
  return i;
}

// Every root field is a relative reference.  A pure insertion shifts targets;
// the delta bands therefore tell how many bytes were inserted before each
// referenced object, without walking the whole graph.
function rootReferenceBands(buf) {
  const header = lib.readHeader(buf);
  const table = lib.tableAt(buf, header.root);
  if (!table) throw new Error('root table is invalid');
  const rows = table.fields.map((field) => {
    const raw = buf.readUInt32LE(field.at);
    return { field: field.field, at: field.at, raw, target: field.at + raw };
  });
  rows.sort((x, y) => x.target - y.target);
  return rows;
}

function describe(fileA, fileB) {
  const a = fs.readFileSync(fileA);
  const b = fs.readFileSync(fileB);
  const report = {
    schema: SCHEMA,
    a: { file: path.resolve(fileA), bytes: a.length, sha256: sha(a) },
    b: { file: path.resolve(fileB), bytes: b.length, sha256: sha(b) },
    byteEqual: a.equals(b),
  };
  if (report.byteEqual) return report;

  try {
    report.identifierA = j.inspect(a).identifier;
    report.identifierB = j.inspect(b).identifier;
  } catch (error) {
    report.parseError = error.message;
    return report;
  }

  report.bytesDelta = b.length - a.length;
  report.commonPrefix = commonPrefix(a, b);
  report.commonSuffix = commonSuffix(a, b);

  const fieldsA = rootReferenceBands(a);
  const fieldsB = rootReferenceBands(b);
  const deltas = [];
  for (const fa of fieldsA) {
    const fb = fieldsB.find((row) => row.field === fa.field);
    if (!fb) continue;
    deltas.push({
      field: fa.field,
      stockTarget: fa.target,
      modTarget: fb.target,
      delta: fb.target - fa.target,
      newRaw: fb.raw,
      changed: fb.raw !== fa.raw,
    });
  }
  report.rootFields = {
    countA: fieldsA.length,
    countB: fieldsB.length,
    changedValues: deltas.filter((row) => row.changed).length,
  };
  // collapse delta bands: the offset at which each new shift starts
  const bands = [];
  for (const row of deltas.slice().sort((x, y) => x.stockTarget - y.stockTarget)) {
    const last = bands[bands.length - 1];
    if (!last || last.delta !== row.delta) {
      bands.push({ delta: row.delta, firstStockTarget: row.stockTarget, firstField: row.field });
    }
  }
  report.insertionBands = bands;

  // Records at the root (same convention as diff-jsfb-tables).
  try {
    const sa = summarize(fileA, { maxTables: 20000, maxVectorEntries: 4096, maxRecords: 8192 });
    const sb = summarize(fileB, { maxTables: 20000, maxVectorEntries: 4096, maxRecords: 8192 });
    const vector = sa.recordVector;
    const vectorB = sb.recordVector;
    report.records = {
      countA: sa.recordCount,
      countB: sb.recordCount,
      vectorA: vector && vector.count,
      vectorB: vectorB && vectorB.count,
      truncatedA: sa.truncated,
      truncatedB: sb.truncated,
    };
  } catch (error) {
    report.recordError = error.message;
  }
  return report;
}

function validate(file) {
  const buf = fs.readFileSync(file);
  const out = { file: path.resolve(file), bytes: buf.length, sha256: sha(buf) };
  try {
    const header = lib.readHeader(buf);
    out.identifier = header.ident;
    out.rootOffset = header.root;
    const table = lib.tableAt(buf, header.root);
    if (!table) throw new Error('root table is invalid');
    out.rootFields = table.fields.length;
    out.rootObjectBytes = table.osize;
    let unresolved = 0;
    for (const field of table.fields) {
      const raw = buf.readUInt32LE(field.at);
      const target = field.at + raw;
      if (target <= 0 || target + 4 > buf.length) unresolved += 1;
    }
    out.unresolvedRootTargets = unresolved;
    const summary = summarize(file);
    out.tableCount = summary.tableCount;
    out.recordCount = summary.recordCount;
    out.truncated = summary.truncated;
    out.ok = unresolved === 0 && summary.recordCount > 0 && summary.tableCount > 0;
  } catch (error) {
    out.ok = false;
    out.error = error.message;
  }
  return out;
}

function main(argv) {
  const [cmd, a, b] = argv;
  if (cmd === 'describe' && a && b) {
    process.stdout.write(JSON.stringify(describe(a, b), null, 2) + '\n');
    return 0;
  }
  if (cmd === 'validate' && a) {
    const res = validate(a);
    process.stdout.write(JSON.stringify(res, null, 2) + '\n');
    return res.ok ? 0 : 1;
  }
  throw new Error('usage: gameplay_fix_report.js describe <stock.jsfb> <other.jsfb> | validate <file.jsfb>');
}

module.exports = { describe, validate, rootReferenceBands, SCHEMA };

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(String(error && error.message ? error.message : error));
    process.exitCode = 2;
  }
}
