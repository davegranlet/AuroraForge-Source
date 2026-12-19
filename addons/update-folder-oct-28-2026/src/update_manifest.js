#!/usr/bin/env node
'use strict';
// Aurora Forge — update-folder delta manifest.
//
// Classifies every file in a broad update pack against a stock reference and
// emits a machine-readable manifest a bake step can consume:
//
//   <file>: family, bytes, stock bytes, class (stock/changed/new),
//           changeKind (in-place / append / structural / raw / unknown),
//           patchable (field editor / append tool / raw store / no)
//
// Reuses the existing tools:
//   hotfix_report.js       stock/peer classification, JSFB byte/root bands,
//                          JSFB record diff for files <= 120 KB
//   sdb-2k26.js            SDB index validation and id/text access
//   aurora-formats/jsfb    (through the above)
//
// Read-only. Does not write pack files.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const hotfix = require(path.join(ROOT, 'addons', 'remastered-hotfixes', 'src', 'hotfix_report'));
const { diffJsfbFiles } = require(path.join(ROOT, 'animation', 'tools', 'diff-jsfb-tables'));
const sdb = require(path.join(ROOT, 'animation', 'tools', 'sdb-2k26'));

const SCHEMA = 'aurora-forge/update-manifest/v1';
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();

function walk(dir) {
  const out = [];
  const visit = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile()) out.push(full);
    }
  };
  visit(dir);
  return out;
}

// SDB header/index (format documented in animation/tools/sdb-2k26.js):
//   u32 version (0 or 256), u32 count, count * { u32 offset, u32 length, u32 id }
function sdbIndex(buffer) {
  if (buffer.length < 8) throw new Error('SDB header truncated');
  const version = buffer.readUInt32LE(0), count = buffer.readUInt32LE(4);
  if (version !== 0 && version !== 256) throw new Error(`unsupported SDB version ${version}`);
  if (8 + count * 12 > buffer.length) throw new Error('SDB index exceeds file');
  const ids = new Set();
  for (let i = 0; i < count; i++) ids.add(buffer.readUInt32LE(8 + i * 12 + 8));
  return { version, count, ids };
}

function classifySdb(packFile, refFile) {
  const packBuf = fs.readFileSync(packFile);
  const refBuf = fs.readFileSync(refFile);
  const a = sdbIndex(refBuf), b = sdbIndex(packBuf);
  const added = [...b.ids].filter((id) => !a.ids.has(id)).sort((x, y) => x - y);
  const removed = [...a.ids].filter((id) => !b.ids.has(id)).sort((x, y) => x - y);
  // Validate both files with the existing reader; decode a small sample of new ids.
  sdb.indexRecords(refBuf);
  const reader = sdb.indexRecords(packBuf);
  const sample = added.slice(0, 10).map((id) => ({ id, text: reader.get(id)?.text ?? null }));
  return {
    versionA: a.version, versionB: b.version, recordsA: a.count, recordsB: b.count,
    added: added.length, removed: removed.length, addedSample: sample,
    changeKind: 'raw-store', patchable: 'raw-only',
    note: '2K26 SDB is offset-keyed ciphertext; store the pack file raw, never re-encrypt by hand.',
  };
}

function jsfbKind(delta) {
  const bands = delta.referenceBands?.bands || [];
  const negative = bands.some((band) => band.delta < 0);
  const positive = bands.some((band) => band.delta > 0);
  if (delta.recordsAdded !== undefined && delta.recordsAdded !== null) {
    if (delta.recordsRemoved > 0) return { changeKind: 'structural', patchable: 'no' };
    if (delta.recordsAdded > 0 && delta.recordsChanged === 0) return { changeKind: 'append', patchable: 'append-tool-unverified' };
    if (delta.recordsAdded > 0 && delta.recordsChanged > 0) return { changeKind: 'append+changes', patchable: 'no' };
    if (delta.recordsChanged > 0 && delta.recordsAdded === 0) {
      if (delta.bytesDelta === 0 && !negative && !positive) return { changeKind: 'in-place', patchable: 'field-editor' };
      return { changeKind: 'repack-or-edit', patchable: 'no' };
    }
    if (delta.recordsAdded === 0 && delta.recordsChanged === 0) {
      if (delta.bytesDelta === 0) return { changeKind: 'in-place', patchable: 'field-editor' };
      return { changeKind: 'unreferenced-change', patchable: 'no' };
    }
  }
  if (!negative && positive) return { changeKind: 'large-append-or-structural', patchable: 'unverified' };
  if (!negative && !positive) return { changeKind: 'large-in-place-or-repack', patchable: 'unverified' };
  return { changeKind: 'structural', patchable: 'no' };
}

function build(packRoot, options = {}) {
  if (!fs.existsSync(packRoot)) throw new Error(`pack folder not found: ${packRoot}`);
  if (!options.reference || !fs.existsSync(options.reference)) throw new Error('a reference Root directory is required');
  const manifest = { schema: SCHEMA, pack: path.resolve(packRoot), reference: path.resolve(options.reference),
    totals: { files: 0, stock: 0, changed: 0, new: 0, unclassified: 0 }, families: {}, files: [], errors: [] };
  const files = walk(packRoot);
  manifest.totals.files = files.length;
  for (const file of files) {
    const rel = path.relative(packRoot, file).split(path.sep).join('/');
    const family = rel.split('/')[0];
    const ref = path.join(options.reference, ...rel.split('/'));
    const row = { rel, family, bytes: fs.statSync(file).size, sha256: sha(fs.readFileSync(file)) };
    manifest.families[family] = manifest.families[family] || { stock: 0, changed: 0, new: 0, unclassified: 0 };
    if (!fs.existsSync(ref)) {
      row.class = 'new'; manifest.totals.new += 1; manifest.families[family].new += 1;
      manifest.files.push(row); continue;
    }
    row.stockBytes = fs.statSync(ref).size;
    row.stockSha256 = sha(fs.readFileSync(ref));
    if (row.sha256 === row.stockSha256) {
      row.class = 'stock'; manifest.totals.stock += 1; manifest.families[family].stock += 1;
      manifest.files.push(row); continue;
    }
    row.class = 'changed'; manifest.totals.changed += 1; manifest.families[family].changed += 1;
    try {
      if (rel.toLowerCase().endsWith('.jsfb')) {
        row.delta = hotfix.jsfbDelta(ref, file);
        if (row.bytes <= 120000 && row.stockBytes <= 120000) {
          const diff = diffJsfbFiles(ref, file, { maxTables: 5000, maxVectorEntries: 4096, maxRecords: 4096 });
          Object.assign(row.delta, { recordsChanged: diff.summary.recordsChanged, recordsAdded: diff.summary.recordsAdded,
            recordsRemoved: diff.summary.recordsRemoved, recordsA: diff.summary.recordCountA, recordsB: diff.summary.recordCountB });
        }
        Object.assign(row, jsfbKind(row.delta));
      } else if (rel.toLowerCase().endsWith('.sdb')) {
        Object.assign(row, classifySdb(file, ref));
      } else {
        row.changeKind = 'other'; row.patchable = 'no';
        row.byteDelta = row.bytes - row.stockBytes;
      }
    } catch (e) {
      row.changeKind = 'unclassified'; row.patchable = 'unverified';
      manifest.totals.unclassified += 1; manifest.families[family].unclassified += 1;
      manifest.errors.push({ rel, message: e.message });
    }
    manifest.files.push(row);
  }
  manifest.totals.unclassified = manifest.files.filter((row) => row.changeKind === 'unclassified').length;
  return manifest;
}

function main(argv) {
  const [pack] = argv;
  const opt = (name) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : undefined; };
  if (!pack || !opt('reference')) throw new Error('usage: update_manifest.js <pack root> --reference <extract Root> [--out manifest.json]');
  const manifest = build(pack, { reference: opt('reference') });
  const text = JSON.stringify(manifest, null, 2) + '\n';
  if (opt('out')) fs.writeFileSync(opt('out'), text, 'utf8');
  else process.stdout.write(text);
  return manifest.errors.length ? 1 : 0;
}

module.exports = { build, classifySdb, jsfbKind, sdbIndex, SCHEMA };

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (error) { console.error(String(error && error.message ? error.message : error)); process.exitCode = 2; }
}
