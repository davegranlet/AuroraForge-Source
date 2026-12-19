'use strict';

// Aurora Forge - read-only structural differ for WWE JSFB/FlatBuffer tables.
//
// Purpose: compare two versions of the same table (a stock carrier against a
// modded one, or two mod variants) and report exactly what differs, without
// assigning field names. Field labels still need authoritative controls, so this
// tool reports offsets, widths, and raw values only.
//
// CLI:
//   node diff-jsfb-tables.js a.jsfb b.jsfb
//   node diff-jsfb-tables.js a.jsfb b.jsfb --out diff.json
//   node diff-jsfb-tables.js a.jsfb b.jsfb --max-records 512

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { inspect } = require('./inspect-jsfb-graph');

const DIFF_SCHEMA = 'aurora-forge/jsfb-diff/v1';
const DEFAULT_MAX_RECORDS = 4096;

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

// The record vector is the vector of tables closest to the root, breaking ties
// on the most entries and then the lowest offset, so the choice is deterministic
// and never mistakes a large nested list for the top-level record list.
function findRecordVector(report) {
  const byOffset = new Map(report.tables.map((table) => [table.offset, table]));
  const root = report.tables[0];
  if (!root) return null;
  const depth = new Map([[root.offset, 0]]);
  const queue = [root.offset];
  const vectors = [];
  while (queue.length) {
    const offset = queue.shift();
    const table = byOffset.get(offset);
    if (!table) continue;
    const level = depth.get(offset) || 0;
    for (const field of table.fields) {
      const ref = field.ref;
      if (!ref) continue;
      if (ref.kind === 'vector' && ref.tables) {
        vectors.push({ ...ref, fromTable: offset, fromField: field.id, depth: level });
        for (const target of ref.targets || []) {
          if (!depth.has(target)) {
            depth.set(target, level + 1);
            queue.push(target);
          }
        }
      } else if (ref.kind === 'table' && !depth.has(ref.target)) {
        depth.set(ref.target, level + 1);
        queue.push(ref.target);
      }
    }
  }
  vectors.sort((a, b) => a.depth - b.depth || b.tables - a.tables || a.off - b.off);
  return vectors[0] || null;
}

function fieldSignature(field) {
  return {
    id: field.id,
    at: field.at,
    storageWidth: field.storageWidth,
    u32: field.u32,
    i32: field.i32,
    storageBytes: field.storageBytes
  };
}

const MAX_DEPTH = 3;
const MAX_NESTED_ENTRIES = 256;

function describeTable(report, byOffset, offset, depth) {
  const table = byOffset.get(offset);
  if (!table) return null;
  const node = {
    tableOffset: offset,
    vtableBytes: table.vtableBytes,
    objectBytes: table.objectBytes,
    fieldCount: table.fields.length,
    fields: table.fields.map(fieldSignature),
    vectors: []
  };
  if (depth >= MAX_DEPTH) return node;
  for (const field of table.fields) {
    const ref = field.ref;
    if (!ref || ref.kind !== 'vector' || !ref.tables) continue;
    const targets = (ref.targets || []).filter((target) => byOffset.has(target));
    node.vectors.push({
      fromField: field.id,
      offset: ref.off,
      count: ref.count,
      tableEntries: ref.tables,
      truncated: targets.length < ref.count,
      entries: targets.slice(0, MAX_NESTED_ENTRIES).map((target) => describeTable(report, byOffset, target, depth + 1)).filter(Boolean)
    });
  }
  return node;
}

function summarize(file, options = {}) {
  const resolved = path.resolve(String(file || ''));
  const report = inspect(resolved, options.maxTables || 10000, options.maxVectorEntries || 4096);
  const byOffset = new Map(report.tables.map((table) => [table.offset, table]));
  const vector = findRecordVector(report);
  const maxRecords = Number.isInteger(options.maxRecords) && options.maxRecords > 0 ? options.maxRecords : DEFAULT_MAX_RECORDS;
  const records = [];
  let truncatedRecords = false;
  if (vector) {
    const targets = (vector.targets || []).filter((target) => byOffset.has(target));
    if (targets.length > maxRecords) truncatedRecords = true;
    for (const target of targets.slice(0, maxRecords)) {
      records.push(describeTable(report, byOffset, target, 0));
    }
  }
  const strings = new Set();
  const shapes = new Map();
  for (const table of report.tables) {
    const shape = `${table.vtableBytes}/${table.objectBytes}/${table.fields.length}`;
    shapes.set(shape, (shapes.get(shape) || 0) + 1);
    for (const field of table.fields) {
      if (field.ref && field.ref.kind === 'string') strings.add(field.ref.value);
    }
  }
  return {
    file: resolved,
    bytes: report.bytes,
    sha256: report.sha256,
    identifier: report.identifier,
    rootOffset: report.rootOffset,
    tableCount: report.tableCount,
    truncated: report.truncated,
    recordVector: vector
      ? { offset: vector.off, count: vector.count, tableEntries: vector.tables, fromTable: vector.fromTable, fromField: vector.fromField, depth: vector.depth }
      : null,
    recordCount: records.length,
    truncatedRecords,
    records,
    strings: Array.from(strings).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    shapeCounts: Array.from(shapes.entries()).map(([shape, count]) => ({ shape, count })).sort((a, b) => a.shape.localeCompare(b.shape) || a.count - b.count)
  };
}

function signatureKey(node) {
  return JSON.stringify(node.fields.map((field) => [field.id, field.storageWidth, field.storageBytes]));
}

function compareNodes(a, b, path) {
  const changes = [];
  if (a.fieldCount !== b.fieldCount) changes.push({ path, kind: 'fieldCount', a: a.fieldCount, b: b.fieldCount });
  const maxFields = Math.max(a.fields.length, b.fields.length);
  for (let id = 0; id < maxFields; id += 1) {
    const left = a.fields.find((field) => field.id === id) || null;
    const right = b.fields.find((field) => field.id === id) || null;
    if (!left || !right) {
      changes.push({ path, field: id, kind: left ? 'fieldRemoved' : 'fieldAdded', a: left, b: right });
      continue;
    }
    if (left.storageWidth !== right.storageWidth || left.storageBytes !== right.storageBytes) {
      changes.push({ path, field: id, kind: 'value', a: left, b: right });
    }
  }
  const leftVectors = a.vectors || [];
  const rightVectors = b.vectors || [];
  for (const left of leftVectors) {
    const right = rightVectors.find((entry) => entry.fromField === left.fromField) || null;
    const vectorPath = `${path}f${left.fromField}`;
    if (!right) {
      changes.push({ path: vectorPath, kind: 'vectorRemoved', a: { count: left.count }, b: null });
      continue;
    }
    if (left.count !== right.count || left.tableEntries !== right.tableEntries) {
      changes.push({ path: vectorPath, kind: 'vectorCount', a: { count: left.count, tableEntries: left.tableEntries }, b: { count: right.count, tableEntries: right.tableEntries } });
    }
    const leftKeys = left.entries.map(signatureKey);
    const rightKeys = right.entries.map(signatureKey);
    for (const key of rightKeys) {
      if (!leftKeys.includes(key)) {
        const entry = right.entries[rightKeys.indexOf(key)];
        changes.push({ path: vectorPath, kind: 'entryAdded', a: null, b: entry });
      }
    }
    for (const key of leftKeys) {
      if (!rightKeys.includes(key)) {
        const entry = left.entries[leftKeys.indexOf(key)];
        changes.push({ path: vectorPath, kind: 'entryRemoved', a: entry, b: null });
      }
    }
    const shared = Math.min(left.entries.length, right.entries.length);
    for (let index = 0; index < shared; index += 1) {
      changes.push(...compareNodes(left.entries[index], right.entries[index], `${vectorPath}[${index}]`));
    }
  }
  for (const right of rightVectors) {
    if (!leftVectors.some((entry) => entry.fromField === right.fromField)) {
      changes.push({ path: `${path}f${right.fromField}`, kind: 'vectorAdded', a: null, b: { count: right.count, tableEntries: right.tableEntries } });
    }
  }
  return changes;
}

function diffJsfbFiles(fileA, fileB, options = {}) {
  const a = summarize(fileA, options);
  const b = summarize(fileB, options);
  const recordCount = Math.max(a.recordCount, b.recordCount);
  const records = [];
  let changed = 0;
  let added = 0;
  let removed = 0;
  let vectorChanges = 0;
  for (let index = 0; index < recordCount; index += 1) {
    const left = a.records[index] || null;
    const right = b.records[index] || null;
    if (!left || !right) {
      if (left) removed += 1; else added += 1;
      records.push({ index, status: left ? 'removed' : 'added', a: left, b: right, changes: [] });
      continue;
    }
    const changes = compareNodes(left, right, `record[${index}]`);
    if (changes.length) changed += 1;
    vectorChanges += changes.filter((change) => /^record\[\d+\]f\d+/.test(change.path) && change.kind !== 'value' && change.kind !== 'fieldCount' && !change.kind.startsWith('field')).length;
    records.push({ index, status: changes.length ? 'changed' : 'same', a: left, b: right, changes });
  }
  const stringsA = new Set(a.strings);
  const stringsB = new Set(b.strings);
  const shapesA = new Map(a.shapeCounts.map((entry) => [entry.shape, entry.count]));
  const shapesB = new Map(b.shapeCounts.map((entry) => [entry.shape, entry.count]));
  const shapeDeltas = [];
  for (const shape of new Set([...shapesA.keys(), ...shapesB.keys()])) {
    const left = shapesA.get(shape) || 0;
    const right = shapesB.get(shape) || 0;
    if (left !== right) shapeDeltas.push({ shape, a: left, b: right, delta: right - left });
  }
  shapeDeltas.sort((x, y) => x.shape.localeCompare(y.shape));
  return {
    schema: DIFF_SCHEMA,
    a,
    b,
    summary: {
      byteEqual: a.sha256 === b.sha256,
      identifierEqual: a.identifier === b.identifier,
      bytesDelta: b.bytes - a.bytes,
      tableCountA: a.tableCount,
      tableCountB: b.tableCount,
      tableCountDelta: b.tableCount - a.tableCount,
      recordCountA: a.recordCount,
      recordCountB: b.recordCount,
      recordCountDelta: b.recordCount - a.recordCount,
      recordsSame: recordCount - changed - added - removed,
      recordsChanged: changed,
      recordsAdded: added,
      recordsRemoved: removed,
      nestedVectorChanges: vectorChanges,
      stringsAdded: a.strings.filter((value) => !stringsB.has(value)),
      stringsRemoved: b.strings.filter((value) => !stringsA.has(value)),
      shapeDeltas
    },
    records
  };
}

function parseArgs(argv) {
  const options = { files: [], out: null, maxRecords: DEFAULT_MAX_RECORDS, maxTables: 10000, maxVectorEntries: 4096 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out') options.out = argv[++i];
    else if (arg === '--max-records') options.maxRecords = Number(argv[++i]);
    else if (arg === '--max-tables') options.maxTables = Number(argv[++i]);
    else if (arg === '--max-vector-entries') options.maxVectorEntries = Number(argv[++i]);
    else if (arg.startsWith('--')) throw new Error(`unknown option ${arg}`);
    else options.files.push(arg);
  }
  if (options.files.length !== 2) throw new Error('usage: diff-jsfb-tables.js <a.jsfb> <b.jsfb> [--out diff.json]');
  if (!Number.isInteger(options.maxRecords) || options.maxRecords < 1) throw new Error('--max-records must be a positive integer');
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const diff = diffJsfbFiles(options.files[0], options.files[1], options);
  const text = JSON.stringify(diff, null, 2) + '\n';
  if (options.out) {
    fs.mkdirSync(path.dirname(path.resolve(options.out)), { recursive: true });
    fs.writeFileSync(path.resolve(options.out), text, 'utf8');
    console.log(`wrote ${options.out}`);
  } else {
    process.stdout.write(text);
  }
  const s = diff.summary;
  process.stderr.write(`${diff.a.identifier} ${diff.a.tableCount}->${diff.b.tableCount} tables, records ${s.recordCountA}->${s.recordCountB} (${s.recordsChanged} changed, ${s.recordsAdded} added, ${s.recordsRemoved} removed)\n`);
  return 0;
}

module.exports = { diffJsfbFiles, summarize, findRecordVector, DIFF_SCHEMA };

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(String(error && error.message ? error.message : error));
    process.exitCode = 2;
  }
}
