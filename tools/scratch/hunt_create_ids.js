'use strict';
// Hunt for the CAE "Create" particle ids (5001..5153, from 2Kptcllist f2) in the
// entrance-side tables. If a field holds 4 of them, that is the pyro slot set.
const fs = require('fs');
const path = require('path');
const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';

const FILES = [
  'slow/Entrances/EntranceListData.json',
  'slow/Entrances/VictoryListData.json',
  'slow/Entrances/SuperStarTronSetup.json',
  'part-08/Cutscene/CutsceneNoRegistry.json',
];

const LO = 5001, HI = 5153;
for (const rel of FILES) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) { console.log('MISSING', rel); continue; }
  const ro = JSON.parse(fs.readFileSync(p, 'utf8')).reader_output;
  const counts = new Map();
  const rows = [];
  for (const t of ro.tables) {
    const vals = [];
    for (const f of t.fields) {
      if (f.present === false) continue;
      const v = f.u32;
      if (typeof v === 'number' && v >= LO && v <= HI) { vals.push({ f: f.id, v }); counts.set(f.id, (counts.get(f.id) || 0) + 1); }
    }
    if (vals.length) rows.push({ table: t.offset, nf: t.fields.length, vals });
  }
  console.log('='.repeat(70));
  console.log(rel, 'tables', ro.tableCount, 'matching tables', rows.length, 'matches', rows.reduce((a, r) => a + r.vals.length, 0));
  console.log('by field id:', [...counts.entries()].sort((a, b) => b[1] - a[1]));
  for (const r of rows.slice(0, 15)) console.log('  table@' + r.table, 'fields=' + r.nf, JSON.stringify(r.vals));
}
