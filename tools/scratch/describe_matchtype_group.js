'use strict';
// Recursive read-only description of MatchTypeGroup.jsfb so the row layout is known
// before any writer is considered.
const fs = require('fs');
const path = require('path');
const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');
const DICT = JSON.parse(fs.readFileSync('C:/nt100-codebasemain/umbrella-app/app/data/cak-known-paths.json', 'utf8'));
const sdb = indexRecords(fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb'));

function findReport(rel) {
  for (const part of fs.readdirSync(ROOT)) {
    const p = path.join(ROOT, part, rel);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
const p = findReport('Gameplay/MatchTypes/MatchTypeGroup.json');
const ro = JSON.parse(fs.readFileSync(p, 'utf8')).reader_output;
const byOff = new Map(ro.tables.map(t => [t.offset, t]));
const u64 = f => (f && f.bytes && f.bytes.length >= 16) ? Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex') : null;

function scalar(f) {
  if (f.bytes && f.bytes.length >= 16) {
    const h = u64(f);
    if (DICT[h]) return 'HASH=' + DICT[h];
  }
  let d = String(f.u32);
  const rec = sdb.get(f.u32 >>> 0);
  if (rec && rec.text && rec.text.trim()) d += ' SDB=' + JSON.stringify(rec.text.slice(0, 40));
  return d;
}
function row(off) {
  const t = byOff.get(off);
  if (!t) return '@' + off + ' (not walked in this pass)';
  const parts = [];
  for (const g of t.fields) {
    if (g.present === false) continue;
    if (g.ref && g.ref.kind === 'string') parts.push('f' + g.id + '=' + JSON.stringify(g.ref.value));
    else if (g.ref && g.ref.kind === 'vector') parts.push('f' + g.id + '=v(' + g.ref.count + ')');
    else if (g.ref && g.ref.kind === 'table') parts.push('f' + g.id + '=@' + g.ref.target);
    else parts.push('f' + g.id + '=' + scalar(g));
  }
  return parts.join(' ');
}
function describe(off, depth, maxDepth, seen) {
  if (seen.has(off) || depth > maxDepth) return;
  seen.add(off);
  const t = byOff.get(off);
  if (!t) { console.log('  '.repeat(depth) + '@' + off + ' (not walked)'); return; }
  console.log('  '.repeat(depth) + 'table@' + off + ' vt=' + t.vtableBytes + ' os=' + t.objectBytes + ' fields=' + t.fields.length);
  for (const f of t.fields) {
    if (f.present === false) continue;
    if (f.ref && f.ref.kind === 'table') {
      console.log('  '.repeat(depth + 1) + 'f' + f.id + ': table@' + f.ref.target);
      describe(f.ref.target, depth + 2, maxDepth, seen);
    } else if (f.ref && f.ref.kind === 'vector' && f.ref.targets) {
      console.log('  '.repeat(depth + 1) + 'f' + f.id + ': vector n=' + f.ref.count);
      for (const o2 of f.ref.targets.slice(0, 3)) {
        console.log('  '.repeat(depth + 2) + '[' + row(o2) + ']');
      }
      if (f.ref.count > 3) console.log('  '.repeat(depth + 2) + '... +' + (f.ref.count - 3));
      if (f.ref.targets.length && byOff.has(f.ref.targets[0])) describe(f.ref.targets[0], depth + 2, Math.min(maxDepth, depth + 2), seen);
    } else if (f.ref && f.ref.kind === 'string') {
      console.log('  '.repeat(depth + 1) + 'f' + f.id + ': str=' + JSON.stringify(f.ref.value));
    } else {
      console.log('  '.repeat(depth + 1) + 'f' + f.id + ': ' + scalar(f));
    }
  }
}

const root = byOff.get(ro.rootOffset);
const seen = new Set([ro.rootOffset]);
console.log('root@' + ro.rootOffset);
for (const f of root.fields) {
  if (f.present === false) continue;
  if (f.ref && f.ref.kind === 'table') {
    console.log('\n=== root f' + f.id + ' -> table@' + f.ref.target);
    describe(f.ref.target, 1, 4, seen);
  } else {
    console.log('\n=== root f' + f.id + ' scalar/other');
  }
}
