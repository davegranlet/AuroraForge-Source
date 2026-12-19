'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { inspect } = require('C:/nt100-codebasemain/animation/tools/inspect-jsfb-graph.js');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Arena';
const OUT = 'C:/nt100-codebasemain/CODE-REVIEW-2026-11-04/arena-jsfb-full-read.md';

const KW = ['particle', 'pyro', 'fog', 'laser', 'smoke', 'fire', 'spark'];

function walkDir(dir) {
  const out = [];
  function rec(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) rec(p);
      else if (e.isFile() && e.name.toLowerCase().endsWith('.jsfb')) out.push(p);
    }
  }
  rec(dir);
  return out.sort();
}

function stringAtBuf(b, off) {
  const u32 = o => (o >= 0 && o + 4 <= b.length) ? b.readUInt32LE(o) : null;
  const n = u32(off);
  if (n === null || n > 1000000 || off + 4 + n >= b.length || b[off + 4 + n] !== 0) return null;
  const bytes = b.subarray(off + 4, off + 4 + n);
  if ([...bytes].some(x => x < 0x20 || x > 0x7e)) return null;
  return bytes.toString('ascii');
}

function collectStrings(buf) {
  const set = new Set();
  const order = [];
  for (let off = 0; off + 4 < buf.length; off++) {
    const s = stringAtBuf(buf, off);
    if (s && s.length >= 3) {
      if (!set.has(s)) { set.add(s); order.push(s); }
    }
  }
  return order;
}

function collectU64FromReport(report) {
  const set = new Set();
  const order = [];
  for (const t of report.tables) {
    for (const f of t.fields) {
      if (!f || f.present === false) continue;
      if (typeof f.storageWidth === 'number' && f.storageWidth >= 8 && f.storageBytes) {
        const hex = f.storageBytes.replace(/\s/g,'');
        if (hex.length >= 16) {
          const bytes = Buffer.from(hex.slice(0,16), 'hex');
          const val = bytes.readBigUInt64LE(0);
          const h = '0x' + val.toString(16).padStart(16,'0').toUpperCase();
          if (!set.has(h)) { set.add(h); order.push(h); }
        }
      }
    }
  }
  return order;
}

function collectStringsFromReport(report) {
  const set = new Set();
  const order = [];
  function add(s){ if (s && typeof s === 'string' && s.length >= 1 && !set.has(s)){ set.add(s); order.push(s);} }
  function walk(o){
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { for (const x of o) walk(x); return; }
    if (o.kind === 'string' && typeof o.value === 'string') add(o.value);
    for (const k of Object.keys(o)) walk(o[k]);
  }
  walk(report);
  return order;
}

const files = walkDir(ROOT);
console.log('Total jsfb files:', files.length);

// identifier counts
const identCounts = new Map();
const kwFiles = []; // {rel, keywords, refs}

const lines = [];
lines.push('# Arena .jsfb Full Read');
lines.push('');
lines.push('Generated 2026-11-05 (America/New_York). Source root: `D:\\games\\2k26-extracts-2\\aurora-full-extract-v116-20260903-221507\\Root\\Arena\\`. Tool: `animation/tools/inspect-jsfb-graph.js` (v1 structural reader). Total `.jsfb` files: **' + files.length + '** across all subdirectories.');
lines.push('');
lines.push('Each entry: relative path (to Arena/), size in bytes, FlatBuffer identifier (bytes 4-7), validated table count, all collected string references, u64 storage candidates (fields with storage width >= 8, interpreted little-endian), and observations (especially particle/pyro/fog/laser/smoke/fire/spark refs).');
lines.push('');

// first pass collect ident counts + kw files
const entries = [];
let processed = 0;
for (const f of files) {
  const buf = fs.readFileSync(f);
  let report = null;
  let err = null;
  try { report = inspect(f); }
  catch (e) { err = e.message; }
  const ident = buf.subarray(4,8).toString('ascii').replace(/[^\x20-\x7e]/g,'?');
  identCounts.set(ident, (identCounts.get(ident)||0)+1);

  const scanStrings = collectStrings(buf);
  const graphStrings = report ? collectStringsFromReport(report) : [];
  const strSet = new Set(scanStrings);
  const allStrings = [...scanStrings];
  for (const s of graphStrings) if (!strSet.has(s)) { strSet.add(s); allStrings.push(s); }

  const u64 = report ? collectU64FromReport(report) : [];

  const kwHits = new Set();
  const kwRefs = [];
  for (const s of allStrings) {
    const low = s.toLowerCase();
    for (const k of KW) {
      if (low.includes(k)) { kwHits.add(k); kwRefs.push(s); break; }
    }
  }
  // refs = strings that matched any keyword
  const matchedRefs = allStrings.filter(s => KW.some(k => s.toLowerCase().includes(k)));
  if (matchedRefs.length) kwFiles.push({ rel: path.relative(ROOT, f).replace(/\\/g,'/'), keywords: [...kwHits], refs: matchedRefs });

  const obs = [];
  if (err) obs.push('INSPECT ERROR: ' + err);
  if (buf.length < 100) obs.push('tiny file');
  if (report && report.truncated) obs.push('truncated table traversal');
  if (allStrings.length === 0) obs.push('no ASCII strings');
  if (u64.length > 0) obs.push(u64.length + ' u64 (8-byte) fields');
  if (matchedRefs.length > 0) obs.push('KEYWORD REFS: ' + [...kwHits].join(', '));
  if (obs.length === 0) obs.push('standard');
  // store entry data
  entries.push({ f, rel: path.relative(ROOT, f).replace(/\\/g,'/'), buf, report, err, ident, allStrings, u64, matchedRefs, kwHits, obs });
  processed++;
  if (processed % 100 === 0) console.log('Pass1 processed', processed, '/', files.length);
}

// identifier counts section
lines.push('## Identifier counts');
lines.push('');
for (const [k, v] of [...identCounts.entries()].sort()) lines.push('- ' + k + ': ' + v);
lines.push('');

// files with keyword observations
lines.push('## Files with keyword observations (' + kwFiles.length + ')');
lines.push('');
for (const kf of kwFiles) {
  lines.push('- `' + kf.rel + '` — ' + kf.keywords.join(', ') + ' — refs: ' + kf.refs.join(', '));
}
lines.push('');

// by subdirectory
lines.push('## By subdirectory');
lines.push('');

// group entries by relative dir
const groups = new Map();
for (const e of entries) {
  const dir = path.dirname(e.rel).replace(/\\/g,'/');
  const key = dir === '.' ? '(root)' : dir;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(e);
}

let idx = 0;
for (const [dir, items] of groups) {
  lines.push('### `' + dir + '`');
  lines.push('');
  lines.push('Files: ' + items.length);
  lines.push('');
  for (const e of items) {
    lines.push('#### `' + path.basename(e.rel) + '`');
    lines.push('');
    lines.push('- **Path:** `D:\\games\\2k26-extracts-2\\aurora-full-extract-v116-20260903-221507\\Root\\Arena\\' + e.rel.replace(/\//g,'\\') + '`');
    lines.push('- **Size:** ' + e.buf.length + ' bytes');
    lines.push('- **Identifier:** `' + e.ident + '`');
    lines.push('- **Table count:** ' + (e.report ? e.report.tableCount : 'ERROR') + (e.report && e.report.truncated ? ' (truncated)' : ''));
    lines.push('- **Strings (' + e.allStrings.length + '):** ' + (e.allStrings.length ? e.allStrings.map(s => '`' + s.replace(/`/g,'') + '`').join(', ') : '(none)'));
    lines.push('- **U64 candidates (' + e.u64.length + '):** ' + (e.u64.length ? e.u64.join(', ') : '(none)'));
    lines.push('- **Observations:** ' + e.obs.join('; '));
    lines.push('');
    idx++;
    if (idx % 200 === 0) console.log('Pass2 written', idx, '/', entries.length);
  }
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log('DONE processed', idx, 'wrote', OUT);
console.log('Lines:', lines.length);
console.log('KW files:', kwFiles.length);
