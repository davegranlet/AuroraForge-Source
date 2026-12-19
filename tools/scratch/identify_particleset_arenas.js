'use strict';
// Identify the four arenas that carry an arena-level ParticleSet.
const fs = require('fs');
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');

const sdb = indexRecords(fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb'));
const DICT = JSON.parse(fs.readFileSync('C:/nt100-codebasemain/umbrella-app/app/data/cak-known-paths.json', 'utf8'));
const p = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs/part-03/Arena/ArenaData.json';
const ro = JSON.parse(fs.readFileSync(p, 'utf8')).reader_output;
const byOff = new Map(ro.tables.map(t => [t.offset, t]));
const u64 = f => (f && f.bytes && f.bytes.length >= 16) ? Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex') : null;
const S = (v) => JSON.stringify(v);

for (const off of [71256, 70856, 9340, 6716]) {
  const t = byOff.get(off);
  console.log('=== row@' + off + '  fields=' + (t ? t.fields.length : '?'));
  if (!t) continue;
  for (const f of t.fields) {
    if (f.present === false) continue;
    let d = '   f' + f.id + '=';
    if (f.bytes && f.bytes.length >= 16) { const h = u64(f); d += DICT[h] || ('#' + h); }
    else if (f.ref && f.ref.kind === 'string') d += S(f.ref.value);
    else if (f.ref && f.ref.kind === 'table') d += '@' + f.ref.target;
    else if (f.ref && f.ref.kind === 'vector') d += 'vec(' + f.ref.count + ')';
    else {
      d += String(f.u32);
      const rec = sdb.get(f.u32 >>> 0);
      if (rec && rec.text && rec.text.trim()) d += '  SDB=' + S(rec.text);
    }
    console.log(d);
  }
}

// Also: how many ArenaData rows are there, and which field looks like the arena id?
const root = byOff.get(ro.rootOffset);
console.log('\nArenaData root fields: ' + root.fields.filter(f => f.present !== false).map(f => 'f' + f.id + (f.ref ? ':' + f.ref.kind + (f.ref.kind === 'vector' ? '(' + f.ref.count + ')' : '') : '=' + f.u32)).join('  '));
