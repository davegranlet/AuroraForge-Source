'use strict';
// Full ArenaMatchData structure: every row in every root vector, all fields resolved.
const fs = require('fs');
const path = require('path');
const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';
const DICT = JSON.parse(fs.readFileSync('C:/nt100-codebasemain/umbrella-app/app/data/cak-known-paths.json', 'utf8'));

function findReport(rel) {
  for (const part of fs.readdirSync(ROOT)) {
    const p = path.join(ROOT, part, rel);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
const u64hex = (f) => (f && f.bytes && f.bytes.length >= 16) ? Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex') : null;

const ro = JSON.parse(fs.readFileSync(findReport('Arena/Match_types/ArenaMatchData.json'), 'utf8')).reader_output;
const byOff = new Map(ro.tables.map(t => [t.offset, t]));
const table = o => byOff.get(o) || null;
const root = table(ro.rootOffset);

function describe(t) {
  const out = [];
  for (const f of t.fields) {
    if (f.present === false) continue;
    let d = 'f' + f.id + '=';
    if (f.bytes && f.bytes.length >= 16) {
      const h = u64hex(f);
      d += DICT[h] || ('#' + h);
    } else if (f.ref && f.ref.kind === 'string') d += JSON.stringify(f.ref.value);
    else if (f.ref && f.ref.kind === 'table') d += '@' + f.ref.target;
    else if (f.ref && f.ref.kind === 'vector') d += 'vec(' + f.ref.count + ')';
    else d += String(f.u32);
    out.push(d);
  }
  return out.join('   ');
}

for (const rf of root.fields) {
  if (rf.present === false) continue;
  if (!rf.ref || rf.ref.kind !== 'vector') { console.log('root f' + rf.id + ' scalar=' + rf.u32 + (rf.ref ? ' ->' + rf.ref.kind : '')); continue; }
  console.log('\n### root f' + rf.id + '  vector n=' + rf.ref.count);
  const targets = rf.ref.targets || [];
  for (const off of targets) {
    const t = table(off);
    if (!t) { console.log('  @' + off + ' (not walked)'); continue; }
    console.log('  @' + String(off).padStart(5) + '  ' + describe(t));
  }
}
