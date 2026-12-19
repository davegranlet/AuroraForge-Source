'use strict';
// Test: does EntranceListData.jsfb store SDB (localized string) ids?
const fs = require('fs');
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');

const sdbPath = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb';
const buf = fs.readFileSync(sdbPath);
const sdb = indexRecords(buf);
console.log('SDB records:', sdb.count);

const entrants = JSON.parse(fs.readFileSync(
  'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs/slow/Entrances/EntranceListData.json', 'utf8'));
const ro = entrants.reader_output;
console.log('EntranceListData tables:', ro.tableCount, 'truncated:', ro.truncated);

const hits = [];
const perField = new Map();
for (const t of ro.tables) {
  for (const f of t.fields) {
    if (!f || f.present === false) continue;
    const v = f.u32;
    if (v === undefined || v === null) continue;
    const rec = sdb.get(v >>> 0);
    if (!rec) continue;
    const text = rec.text;
    if (!text || text.length > 80) continue;
    hits.push({ table: t.offset, field: f.id, id: v, text });
    perField.set(f.id, (perField.get(f.id) || 0) + 1);
  }
}
console.log('total u32 values that resolve as SDB records:', hits.length);
console.log('by field id:', [...perField.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12));
console.log('\nsample resolved texts:');
const seen = new Set();
for (const h of hits) {
  const k = h.text;
  if (seen.has(k)) continue;
  seen.add(k);
  if (seen.size > 60) break;
  console.log('  table@' + h.table, 'field', h.field, h.id, JSON.stringify(k));
}
fs.writeFileSync('C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/results/entrancelist-sdb-hits.json',
  JSON.stringify(hits, null, 2));
