'use strict';
// Which arenas reference ParticleSet (ArenaData field 103), and what are they called?
const fs = require('fs');
const path = require('path');
const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';
const DICT = JSON.parse(fs.readFileSync('C:/nt100-codebasemain/umbrella-app/app/data/cak-known-paths.json', 'utf8'));

function walk(dir, acc) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, acc); else if (e.name.endsWith('.json')) acc.push(p);
  }
  return acc;
}
const files = [];
for (const part of fs.readdirSync(ROOT)) {
  const d = path.join(ROOT, part, 'Arena');
  if (fs.existsSync(d)) walk(d, files);
}
const u64 = f => (f && f.bytes && f.bytes.length >= 16) ? Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex') : null;

const targets = ['Environment/ParticleSet/ParticleSet_322.jsfb', 'Environment/ParticleSet/ParticleSet_950.jsfb'];
const hits = [];
for (const f of files) {
  let ro;
  try { ro = JSON.parse(fs.readFileSync(f, 'utf8')).reader_output; } catch (e) { continue; }
  if (!ro || !ro.tables) continue;
  for (const t of ro.tables) for (const x of t.fields) {
    if (x.present === false) continue;
    const h = u64(x);
    if (h && targets.includes(DICT[h])) hits.push({ file: path.relative(ROOT, f).split('\\').join('/'), table: t.offset, field: x.id, path: DICT[h] });
  }
}
console.log('files referencing a ParticleSet:', hits.length);
for (const h of hits) console.log('  ' + h.path.replace('Environment/ParticleSet/', '') + '  <-  ' + h.file + '  @' + h.table + '.f' + h.field);
