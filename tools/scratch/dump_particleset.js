'use strict';
// Decode the arena-level ParticleSet files (ArenaData field 103) in full, and
// find which arenas use them.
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
const u64 = f => (f && f.bytes && f.bytes.length >= 16) ? Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex') : null;

for (const rel of ['Environment/ParticleSet/ParticleSet_322.json', 'Environment/ParticleSet/ParticleSet_950.json']) {
  const p = findReport(rel);
  if (!p) { console.log('missing', rel); continue; }
  const ro = JSON.parse(fs.readFileSync(p, 'utf8')).reader_output;
  console.log('\n=== ' + rel + '  bytes ' + ro.bytes + ' ident ' + ro.identifier + ' tables ' + ro.tableCount);
  for (const t of ro.tables) {
    const parts = [];
    for (const f of t.fields) {
      if (f.present === false) { parts.push('f' + f.id + ':-'); continue; }
      let d = 'f' + f.id + '=';
      if (f.bytes && f.bytes.length >= 16) { const h = u64(f); d += DICT[h] || ('#' + h); }
      else if (f.ref && f.ref.kind === 'string') d += JSON.stringify(f.ref.value);
      else if (f.ref && f.ref.kind === 'vector') d += 'vec(' + f.ref.count + ')';
      else if (f.ref && f.ref.kind === 'table') d += '@' + f.ref.target;
      else if (Number.isFinite(f.f32)) d += 'f32=' + Number(f.f32.toFixed(3));
      else d += String(f.u32);
      parts.push(d);
    }
    console.log('  @' + t.offset + '  ' + parts.join('  '));
  }
}
