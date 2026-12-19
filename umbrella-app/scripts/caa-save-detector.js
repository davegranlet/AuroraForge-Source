#!/usr/bin/env node
'use strict';
// Detects files written by WWE 2K26 Create-an-Arena.
// Usage:
//   node scripts/caa-save-detector.js baseline
//   node scripts/caa-save-detector.js compare
// The baseline is written outside the game tree, under Documents.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const OUT_DIR = path.join(process.env.USERPROFILE || 'C:\\Users\\dgran', 'Documents', 'AuroraForge NT100 Exports', 'caa-detect');
const BASELINE = path.join(OUT_DIR, 'caa-baseline.json');
const REPORT = path.join(OUT_DIR, 'caa-diff.json');
const MAX_HASH_BYTES = 64 * 1024 * 1024;

const ROOTS = [
  path.join(process.env.APPDATA || '', 'GSE Saves', '3717070'),
  path.join(process.env.LOCALAPPDATA || '', 'WWE 2K26'),
  path.join(process.env.USERPROFILE || '', 'Documents', 'WWE2K26')
];

const EXTRA_FILES = [
  'C:\\SteamLibrary\\steamapps\\common\\WWE 2K26\\DataCtrlLink.log',
  'C:\\SteamLibrary\\steamapps\\common\\WWE 2K26\\DataCtrlLink.ini',
  'C:\\SteamLibrary\\steamapps\\common\\WWE 2K26\\mods\\manifest.json',
  path.join(process.env.LOCALAPPDATA || '', 'WWE 2K26', 'PreBakeCache.bin')
];

const SKIP_DIRS = new Set(['shaders', 'promos', 'CrashReporter', 'cache', 'Cache']);
const SKIP_FILES = new Set(['PreBakeCache.bin']);

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function walk(root, out) {
  if (!fs.existsSync(root)) return;
  const stat = fs.statSync(root);
  if (stat.isFile()) { addFile(root, out); return; }
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(full, out);
    } else if (entry.isFile()) {
      addFile(full, out);
    }
  }
}

function addFile(file, out) {
  if (SKIP_FILES.has(path.basename(file)) && path.basename(file) !== 'PreBakeCache.bin') return;
  let stat;
  try { stat = fs.statSync(file); } catch { return; }
  const record = { path: file, size: stat.size, mtimeMs: Math.round(stat.mtimeMs) };
  if (stat.size <= MAX_HASH_BYTES && path.basename(file) !== 'PreBakeCache.bin') {
    try { record.sha256 = sha256(file); } catch { record.sha256 = null; }
  }
  out.push(record);
}

function scan() {
  const records = [];
  for (const root of ROOTS) walk(root, records);
  for (const file of EXTRA_FILES) if (fs.existsSync(file)) addFile(file, records);
  records.sort((a, b) => a.path.localeCompare(b.path));
  return records;
}

function baseline() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const records = scan();
  fs.writeFileSync(BASELINE, JSON.stringify({ capturedAt: new Date().toISOString(), maxHashBytes: MAX_HASH_BYTES, roots: ROOTS, extraFiles: EXTRA_FILES, files: records }, null, 2));
  const hashed = records.filter((r) => r.sha256).length;
  console.log(JSON.stringify({ baseline: BASELINE, files: records.length, hashed, bytes: records.reduce((sum, r) => sum + r.size, 0) }, null, 2));
}

function compare() {
  if (!fs.existsSync(BASELINE)) throw new Error('No baseline. Run: node scripts/caa-save-detector.js baseline');
  const before = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  const previous = new Map(before.files.map((r) => [r.path, r]));
  const current = scan();
  const currentMap = new Map(current.map((r) => [r.path, r]));
  const added = [];
  const removed = [];
  const changed = [];
  for (const record of current) {
    const old = previous.get(record.path);
    if (!old) { added.push(record); continue; }
    const sizeChanged = old.size !== record.size;
    const timeChanged = old.mtimeMs !== record.mtimeMs;
    const hashChanged = old.sha256 && record.sha256 && old.sha256 !== record.sha256;
    if (sizeChanged || hashChanged || (timeChanged && !old.sha256)) {
      changed.push({ ...record, previous: old });
    }
  }
  for (const record of before.files) {
    if (!currentMap.has(record.path)) removed.push(record);
  }
  const report = { comparedAt: new Date().toISOString(), baselineCapturedAt: before.capturedAt, added, changed, removed };
  fs.writeFileSync(REPORT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({
    report: REPORT,
    added: added.map((r) => ({ path: r.path, size: r.size, sha256: r.sha256 })),
    changed: changed.map((r) => ({ path: r.path, size: r.size, previousSize: r.previous.size, sha256: r.sha256, previousSha256: r.previous.sha256 })),
    removed: removed.map((r) => ({ path: r.path, size: r.size }))
  }, null, 2));
}

const command = process.argv[2];
if (command === 'baseline') baseline();
else if (command === 'compare') compare();
else {
  console.error('Usage: node scripts/caa-save-detector.js baseline|compare');
  process.exit(1);
}
