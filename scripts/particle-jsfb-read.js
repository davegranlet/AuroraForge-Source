'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { inspect } = require('C:/nt100-codebasemain/animation/tools/inspect-jsfb-graph.js');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Particle';
const OUT = 'C:/nt100-codebasemain/CODE-REVIEW-2026-11-04/particle-jsfb-full-read.md';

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
  // step 1 scan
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
        // parse first 8 bytes
        const hex = f.storageBytes.replace(/\s/g,'');
        if (hex.length >= 16) {
          // storageBytes is hex of storage (LE bytes)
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

const lines = [];
lines.push('# Particle .jsfb Full Read');
lines.push('');
lines.push('Generated 2026-11-05 (America/New_York). Source root: `D:\\games\\2k26-extracts-2\\aurora-full-extract-v116-20260903-221507\\Root\\Particle`. Total .jsfb files processed: ' + files.length + '.');
lines.push('');
lines.push('Each entry: relative path (to Particle/), size in bytes, identifier (bytes 4-7), table count, all strings found, all u64 candidate values (8-byte fields), key observations.');
lines.push('');

// group by relative directory
const groups = new Map();
for (const f of files) {
  const rel = path.relative(ROOT, f).replace(/\\/g,'/');
  const dir = path.dirname(rel).replace(/\\/g,'/');
  const key = dir === '.' ? '(root)' : dir;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push({ f, rel });
}

let processed = 0;
for (const [dir, items] of groups) {
  lines.push('## ' + dir);
  lines.push('');
  lines.push('Files: ' + items.length);
  lines.push('');
  for (const { f, rel } of items) {
    const buf = fs.readFileSync(f);
    let report = null;
    let err = null;
    try { report = inspect(f); }
    catch (e) { err = e.message; }
    const ident = buf.subarray(4,8).toString('ascii').replace(/[^\x20-\x7e]/g,'?');
    const size = buf.length;
    const tableCount = report ? report.tableCount : 'ERROR';
    const truncated = report ? report.truncated : false;
    const scanStrings = collectStrings(buf);
    const graphStrings = report ? collectStringsFromReport(report) : [];
    // merge preserving scan order then graph extras
    const strSet = new Set(scanStrings);
    const allStrings = [...scanStrings];
    for (const s of graphStrings) if (!strSet.has(s)) { strSet.add(s); allStrings.push(s); }
    const u64 = report ? collectU64FromReport(report) : [];
    // key observations
    const obs = [];
    if (err) obs.push('INSPECT ERROR: ' + err);
    if (size < 100) obs.push('tiny file (likely pkfx manifest)');
    if (truncated) obs.push('truncated table traversal');
    if (allStrings.length === 0) obs.push('no ASCII strings');
    if (u64.length > 0) obs.push(u64.length + ' u64 (8-byte) fields');
    // detect pkfx sibling
    const base = path.basename(f, '.jsfb');
    const pkfxPath = path.join(path.dirname(f), base + '.pkfx');
    if (fs.existsSync(pkfxPath)) obs.push('has .pkfx sibling (' + fs.statSync(pkfxPath).size + ' bytes)');
    if (obs.length === 0) obs.push('standard');
    lines.push('### ' + path.basename(rel));
    lines.push('');
    lines.push('- Path: `' + rel + '`');
    lines.push('- Size: ' + size + ' bytes');
    lines.push('- Identifier: `' + ident + '`');
    lines.push('- Table count: ' + tableCount + (truncated ? ' (truncated)' : ''));
    lines.push('- Strings (' + allStrings.length + '): ' + (allStrings.length ? allStrings.map(s => '`' + s.replace(/`/g,'') + '`').join(', ') : '(none)'));
    lines.push('- U64 candidates (' + u64.length + '): ' + (u64.length ? u64.join(', ') : '(none)'));
    lines.push('- Observations: ' + obs.join('; '));
    lines.push('');
    processed++;
    if (processed % 50 === 0) console.log('Processed', processed, '/', files.length);
  }
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log('DONE processed', processed, 'wrote', OUT);
console.log('Lines:', lines.length);
