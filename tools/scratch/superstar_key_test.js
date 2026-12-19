'use strict';
// What key selects Particle/Superstar/<id>.jsfb: wrestler_id, entrance_id, or movie id?
const fs = require('fs');
const path = require('path');
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');
const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';
const sdb = indexRecords(fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb'));

const ent = JSON.parse(fs.readFileSync('C:/Users/dgran/Downloads/EntranceListData.json', 'utf8'));
const t = ent.entrance_templates.data;

const superstar = new Set();
for (const part of fs.readdirSync(ROOT)) {
  const d = path.join(ROOT, part, 'Particle', 'Superstar');
  if (!fs.existsSync(d)) continue;
  for (const f of fs.readdirSync(d)) {
    const m = /^(\d+)\.json$/.exec(f);
    if (m) superstar.add(parseInt(m[1], 10));
  }
}

const pick = (k) => new Set(t.map(x => x[k]).filter(x => typeof x === 'number'));
const wrestler = pick('wrestler_id');
const entrance = pick('entrance_id');
const title = pick('title_entrance_id');
const movie = pick('movie_wrestler_id');

function overlap(name, s) {
  const inter = [...s].filter(x => superstar.has(x));
  console.log(name.padEnd(20) + ' distinct=' + String(s.size).padStart(4) +
    '  overlap with Superstar ids=' + String(inter.length).padStart(3) +
    '  (' + (100 * inter.length / superstar.size).toFixed(0) + '% of 347)');
  return inter;
}
console.log('Superstar slot-list ids:', superstar.size, '\n');
const a = overlap('wrestler_id', wrestler);
const b = overlap('entrance_id', entrance);
const c = overlap('title_entrance_id', title);
const d = overlap('movie_wrestler_id', movie);

const covered = new Set([...a, ...b, ...c, ...d]);
console.log('\nunion coverage of Superstar ids:', covered.size, 'of', superstar.size);
const missing = [...superstar].filter(x => !covered.has(x)).sort((x, y) => x - y);
console.log('not covered by any template field:', missing.length);
console.log(missing.join(', '));

console.log('\n--- which field explains the outliers 296, 298, 399, 876 ---');
for (const id of [296, 298, 399, 876]) {
  const rows = t.filter(x => x.wrestler_id === id || x.entrance_id === id || x.title_entrance_id === id || x.movie_wrestler_id === id);
  console.log('  ' + id + ' -> ' + rows.length + ' row(s)');
  for (const r of rows.slice(0, 2)) {
    const nm = sdb.get(r.entrance_name_sdb >>> 0);
    console.log('      wrestler=' + r.wrestler_id + ' entrance=' + r.entrance_id + ' title=' + r.title_entrance_id +
      ' movie=' + r.movie_wrestler_id + ' name=' + JSON.stringify(nm ? nm.text : null));
  }
}
