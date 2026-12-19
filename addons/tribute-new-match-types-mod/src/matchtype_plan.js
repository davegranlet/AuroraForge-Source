#!/usr/bin/env node
'use strict';
// Aurora Forge â€” match-type row-patch planner built on the existing JSFB tools.
//
// The supplied "Tribute - New Match Types" pack ships four full replacement
// `.jsfb` tables.  We do not copy or redistribute those files.  This planner
// compares a user's own stock table with the pack's table, extracts only the
// *field value* changes into a declarative patch, and can apply that patch to
// the user's stock file with the existing same-width field editor.
//
// It deliberately refuses structural changes (fields/vectors added or removed,
// record count changes): those need a FlatBuffer rewrite, and this repository
// forbids lossy JSFB writers.
//
// Reused modules (no new parser):
//   ../../../animation/tools/diff-jsfb-tables.js   structural diff
//   ../../../animation/tools/jsfb-field-editor.js  same-width in-place write + guard
//
// CLI:
//   node matchtype_plan.js plan <stock.jsfb> <mod.jsfb> [--out plan.json]
//   node matchtype_plan.js apply <stock.jsfb> --plan plan.json --out out.jsfb
//   node matchtype_plan.js inspect <file.jsfb>

const fs = require('node:fs');
const path = require('node:path');
const { diffJsfbFiles, summarize } = require('../../../animation/tools/diff-jsfb-tables');
const { applyPatches, listFields } = require('../../../animation/tools/jsfb-field-editor');

const PLAN_SCHEMA = 'aurora-forge/matchtype-row-patch/v1';

function hex8(value) {
  return '0x' + (Number(value) >>> 0).toString(16).padStart(8, '0').toUpperCase();
}

function classifyRecord(record) {
  const writes = [];
  const structural = [];
  for (const change of record.changes || []) {
    if (change.kind !== 'value') {
      structural.push({ kind: change.kind, path: change.path, field: change.field ?? null });
      continue;
    }
    const before = change.a;
    const after = change.b;
    if (!before || !after || !before.storageWidth || !after.storageWidth) {
      structural.push({ kind: 'field-presence', path: change.path, field: change.field });
      continue;
    }
    const width = before.storageWidth;
    if (width !== after.storageWidth) {
      structural.push({ kind: 'width-change', path: change.path, field: change.field,
        beforeWidth: width, afterWidth: after.storageWidth });
      continue;
    }
    if (![1, 2, 4].includes(width)) {
      // 8-byte values are not carried by the diff (u32 is the low half only).
      structural.push({ kind: 'unsupported-width', path: change.path, field: change.field,
        bytes: width });
      continue;
    }
    const mask = width === 1 ? 0xff : width === 2 ? 0xffff : 0xffffffff;
    writes.push({
      record: record.index,
      table: record.a ? record.a.tableOffset : null,
      field: change.field,
      at: before.at,
      bytes: width,
      beforeU32: before.u32 & mask,
      afterU32: after.u32 & mask,
      before: hex8(before.u32 & mask),
      after: hex8(after.u32 & mask),
    });
  }
  return { index: record.index, writes, structural };
}

function planFromFiles(stockFile, modFile) {
  const diff = diffJsfbFiles(stockFile, modFile);
  const records = [];
  for (const record of diff.records) {
    if (record.status === 'same') continue;
    if (record.status !== 'changed') {
      records.push({
        index: record.index,
        status: record.status,
        writes: [],
        structural: [{ kind: 'record-' + record.status, path: `record[${record.index}]` }],
      });
      continue;
    }
    records.push({ status: 'changed', ...classifyRecord(record) });
  }
  const writes = records.flatMap((record) => record.writes);
  const structural = records.flatMap((record) => record.structural);
  return {
    schema: PLAN_SCHEMA,
    stock: path.resolve(stockFile),
    mod: path.resolve(modFile),
    stockSha256: diff.a.sha256,
    modSha256: diff.b.sha256,
    identifier: diff.a.identifier,
    recordCount: diff.a.recordCount,
    changedRecords: records.map((record) => record.index),
    applicable: structural.length === 0 && writes.length > 0,
    writes,
    structural,
    records,
    summary: diff.summary,
  };
}

function applyPlan(stockFile, planFile, outFile) {
  const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
  if (plan.schema !== PLAN_SCHEMA) throw new Error('not a ' + PLAN_SCHEMA + ' plan');
  if (!plan.applicable) throw new Error('plan has structural changes; refusing a lossy write');
  if (plan.stockSha256) {
    const crypto = require('node:crypto');
    const actual = crypto.createHash('sha256').update(fs.readFileSync(stockFile)).digest('hex').toUpperCase();
    if (actual !== plan.stockSha256) {
      throw new Error('stock file changed since the plan was made (hash mismatch)');
    }
  }
  const patches = plan.writes.map((write) => {
    return { table: write.table, field: write.field, value: write.afterU32 };
  });
  return applyPatches(stockFile, outFile, patches);
}

function inspectFile(file) {
  const fields = listFields(file);
  const tables = new Set(fields.map((row) => row.table));
  const report = summarize(file);
  return {
    file: path.resolve(file),
    bytes: report.bytes,
    sha256: report.sha256,
    identifier: report.identifier,
    tableCount: report.tableCount,
    recordCount: report.recordCount,
    recordVector: report.recordVector,
    reachableTables: tables.size,
    fields: fields.length,
    fieldWidths: fields.reduce((acc, row) => {
      acc[row.width] = (acc[row.width] || 0) + 1;
      return acc;
    }, {}),
  };
}

function main(argv) {
  const [cmd, ...rest] = argv;
  const positional = rest.filter((arg) => !arg.startsWith('--'));
  const opt = (name) => {
    const i = rest.indexOf('--' + name);
    return i >= 0 ? rest[i + 1] : undefined;
  };
  if (cmd === 'plan') {
    if (positional.length < 2) throw new Error('usage: plan <stock.jsfb> <mod.jsfb> [--out plan.json]');
    const plan = planFromFiles(positional[0], positional[1]);
    const text = JSON.stringify(plan, null, 2) + '\n';
    if (opt('out')) fs.writeFileSync(opt('out'), text, 'utf8');
    else process.stdout.write(text);
    return plan.applicable ? 0 : 3;
  }
  if (cmd === 'apply') {
    if (!positional[0] || !opt('plan') || !opt('out')) {
      throw new Error('usage: apply <stock.jsfb> --plan plan.json --out out.jsfb');
    }
    const result = applyPlan(positional[0], opt('plan'), opt('out'));
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    return 0;
  }
  if (cmd === 'inspect') {
    if (!positional[0]) throw new Error('usage: inspect <file.jsfb>');
    process.stdout.write(JSON.stringify(inspectFile(positional[0]), null, 2) + '\n');
    return 0;
  }
  throw new Error('usage: plan <stock> <mod> | apply <stock> --plan p --out o | inspect <file>');
}

module.exports = { planFromFiles, applyPlan, inspectFile, classifyRecord, PLAN_SCHEMA };

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(String(error && error.message ? error.message : error));
    process.exitCode = 2;
  }
}
