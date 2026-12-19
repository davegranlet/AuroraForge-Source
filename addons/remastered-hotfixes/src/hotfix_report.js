#!/usr/bin/env node
'use strict';
// Aurora Forge — hotfix pack delta report.
//
// Classifies each file in a hotfix pack against a stock reference and (when
// given) against peer packs, then reports the delta with the tools that already
// own each format:
//
//   .adefs  -> addons/unique-anim-manager-required-file/src/adefs_variant_report
//   .jsfb   -> animation/tools/diff-jsfb-tables + root reference bands
//
// It never writes a pack file. "Additive" means: no removed/changed records in
// the record vector, and any byte growth is an insertion (root-reference bands
// are >= 0).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const adefsReport = require(path.join(ROOT, 'addons', 'unique-anim-manager-required-file', 'src', 'adefs_variant_report'));
const { summarize } = require(path.join(ROOT, 'animation', 'tools', 'diff-jsfb-tables'));
const lib = require(path.join(ROOT, 'animation', 'tools', 'jsfb-append-lib'));

const SCHEMA = 'aurora-forge/hotfix-report/v1';
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();

function firstDiff(a, b) { const n = Math.min(a.length, b.length); let i = 0; while (i < n && a[i] === b[i]) i++; return i; }
function commonSuffix(a, b) { let i = 0; while (i < Math.min(a.length, b.length) && a[a.length - 1 - i] === b[b.length - 1 - i]) i++; return i; }

function referenceBands(a, b) {
  const ta = lib.tableAt(a, lib.readHeader(a).root);
  const tb = lib.tableAt(b, lib.readHeader(b).root);
  if (!ta || !tb) return null;
  const rows = [];
  for (const fa of ta.fields) {
    const fb = tb.fields.find((field) => field.field === fa.field);
    if (!fb) continue;
    rows.push({ field: fa.field, target: fa.at + a.readUInt32LE(fa.at),
      delta: (fb.at + b.readUInt32LE(fb.at)) - (fa.at + a.readUInt32LE(fa.at)) });
  }
  rows.sort((x, y) => x.target - y.target);
  const bands = [];
  for (const row of rows) {
    const last = bands[bands.length - 1];
    if (!last || last.delta !== row.delta) bands.push({ delta: row.delta, firstTarget: row.target, firstField: row.field });
  }
  return { rootFields: ta.fields.length, bands };
}

function jsfbDelta(fileA, fileB) {
  const a = fs.readFileSync(fileA);
  const b = fs.readFileSync(fileB);
  const out = {
    bytesA: a.length, bytesB: b.length, bytesDelta: b.length - a.length,
    firstDifference: firstDiff(a, b), commonSuffix: commonSuffix(a, b),
    tablesA: null, tablesB: null, recordsA: null, recordsB: null, truncated: null,
    referenceBands: referenceBands(a, b),
  };
  if (a.length <= 120000 && b.length <= 120000) {
    const report = summarize(fileA, { maxTables: 5000, maxVectorEntries: 4096, maxRecords: 4096 });
    const reportB = summarize(fileB, { maxTables: 5000, maxVectorEntries: 4096, maxRecords: 4096 });
    Object.assign(out, { tablesA: report.tableCount, tablesB: reportB.tableCount,
      recordsA: report.recordCount, recordsB: reportB.recordCount,
      truncated: report.truncated || reportB.truncated });
  }
  return out;
}

function classify(hash, stockHash, peers) {
  if (stockHash && hash === stockHash) return 'stock';
  for (const [label, peerHash] of Object.entries(peers)) if (peerHash === hash) return 'same-as:' + label;
  return 'changed';
}

function run(packRoot, options = {}) {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((x, y) => x.name.localeCompare(y.name))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) files.push(full);
    }
  };
  if (!fs.existsSync(packRoot)) throw new Error(`pack folder not found: ${packRoot}`);
  walk(packRoot);

  const referenceRoot = options.reference;
  const peerRoots = options.peers || {};
  const result = { schema: SCHEMA, pack: path.resolve(packRoot), reference: referenceRoot ? path.resolve(referenceRoot) : null,
    files: [], adefs: null, ok: true, errors: [], warnings: [] };
  const error = (code, message) => { result.errors.push({ code, message }); result.ok = false; };

  for (const file of files) {
    const rel = path.relative(packRoot, file).split(path.sep).join('/');
    const row = { rel, bytes: fs.statSync(file).size, sha256: sha(fs.readFileSync(file)), classification: 'unreferenced' };
    const ref = referenceRoot ? path.join(referenceRoot, ...rel.split('/')) : null;
    if (ref && fs.existsSync(ref)) {
      row.stockSha256 = sha(fs.readFileSync(ref));
      row.stockBytes = fs.statSync(ref).size;
      const peers = {};
      for (const [label, root] of Object.entries(peerRoots)) {
        const peerFile = path.join(root, ...rel.split('/'));
        if (fs.existsSync(peerFile)) peers[label] = sha(fs.readFileSync(peerFile));
      }
      row.classification = classify(row.sha256, row.stockSha256, peers);
      if (row.classification === 'changed') {
        if (rel.toLowerCase().endsWith('.jsfb')) {
          row.delta = jsfbDelta(ref, file);
          const summaryLike = row.delta;
          if (summaryLike.recordsA !== summaryLike.recordsB) {
            result.warnings.push({ code: 'W101', message: `${rel}: record count ${summaryLike.recordsA} -> ${summaryLike.recordsB}` });
          }
          if (summaryLike.referenceBands && summaryLike.referenceBands.bands.some((band) => band.delta < 0)) {
            error('E101', `${rel}: negative reference delta (not additive)`);
          }
          // Full record diff only for files small enough for the capped diff.
          if (row.bytes > 120000) {
            result.warnings.push({ code: 'W105', message: `${rel}: record diff skipped (file ${row.bytes} B); byte/root bands only` });
          } else try {
            const { diffJsfbFiles } = require(path.join(ROOT, 'animation', 'tools', 'diff-jsfb-tables'));
            const diff = diffJsfbFiles(ref, file, { maxTables: 5000, maxVectorEntries: 4096, maxRecords: 4096 });
            row.delta.recordsChanged = diff.summary.recordsChanged;
            row.delta.recordsAdded = diff.summary.recordsAdded;
            row.delta.recordsRemoved = diff.summary.recordsRemoved;
            row.delta.byteEqual = diff.summary.byteEqual;
            if (row.delta.recordsRemoved > 0) error('E102', `${rel}: ${row.delta.recordsRemoved} stock records removed (not additive)`);
            if (row.delta.recordsChanged > 0) result.warnings.push({ code: 'W102', message: `${rel}: ${row.delta.recordsChanged} stock records changed` });
          } catch (e) {
            result.warnings.push({ code: 'W103', message: `${rel}: record diff failed (${e.message})` });
          }
        } else if (rel.toLowerCase().endsWith('.adefs')) {
          try {
            const adefs = adefsReport.analyze(file, { reference: ref, oodle: options.oodle, work: options.work });
            row.delta = {
              codec: adefs.wrapper.codec, expandedA: adefs.reference.payloadBytes,
              expandedB: adefs.wrapper.expandedBytes, payloadDelta: adefs.diff.payloadBytesDelta,
              variant: adefs.payload.hasProjectTag ? 'project' : 'sequential',
              hasSequentialTags: adefs.payload.hasSequentialTags,
              newNames: adefs.diff.newNameStrings.length,
              removedNames: adefs.diff.removedNameStrings.length,
              newNameSample: adefs.diff.newNameStrings.slice(0, 12),
            };
            result.adefs = row.delta;
            if (row.delta.removedNames > 0) error('E103', `${rel}: ${row.delta.removedNames} names removed (not additive)`);
          } catch (e) {
            error('E104', `${rel}: ADefs analysis failed (${e.message})`);
          }
        } else {
          row.delta = { byteDelta: row.bytes - row.stockBytes };
          if (row.delta.byteDelta < 0) error('E105', `${rel}: file shrank`);
        }
      }
    } else if (ref) {
      row.classification = 'new';
    } else {
      result.warnings.push({ code: 'W100', message: `${rel}: no reference tree supplied; classification skipped` });
    }
    result.files.push(row);
  }
  if (!referenceRoot) result.warnings.push({ code: 'W104', message: 'run with --reference <extract Root> to classify against stock' });
  return result;
}

function main(argv) {
  const [pack] = argv;
  const opt = (name) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : undefined; };
  if (!pack) throw new Error('usage: hotfix_report.js <BakeMe folder> --reference <extract Root> [--peer label=path ...] [--oodle <dll>] [--work <dir>]');
  const peers = {};
  argv.forEach((arg, i) => { if (arg === '--peer') { const value = argv[i + 1]; const cut = value.indexOf('='); peers[value.slice(0, cut)] = value.slice(cut + 1); } });
  const result = run(pack, { reference: opt('reference'), peers, oodle: opt('oodle'), work: opt('work') });
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  return result.ok ? 0 : 1;
}

module.exports = { run, classify, jsfbDelta, referenceBands, SCHEMA };

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (error) { console.error(String(error && error.message ? error.message : error)); process.exitCode = 2; }
}
