'use strict';
// Try to find display names for arenas 320 / 322 / 950 / 965.
const fs = require('fs');
const path = require('path');
const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');
const sdb = indexRecords(fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb'));

function findReport(rel) {
  for (const part of fs.readdirSync(ROOT)) {
    const p = path.join(ROOT, part, rel);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

for (const id of ['00320', '00322', '00950', '00965']) {
  const rel = 'Environment/ArenaDefs/ArenaDefinition_' + id + '.json';
  const p = findReport(rel);
  if (!p) { console.log(id + ': report missing'); continue; }
  const ro = JSON.parse(fs.readFileSync(p, 'utf8')).reader_output;
  const strings = new Set();
  const sdbTexts = new Set();
  for (const t of ro.tables) for (const f of t.fields) {
    if (f.present === false) continue;
    if (f.ref && f.ref.kind === 'string' && f.ref.value && f.ref.value.trim()) strings.add(f.ref.value);
    if (typeof f.u32 === 'number') { const r = sdb.get(f.u32 >>> 0); if (r && r.text && r.text.trim()) sdbTexts.add(r.text); }
  }
  console.log('\n=== ArenaDefinition_' + id + '  bytes ' + ro.bytes + ' tables ' + ro.tableCount);
  console.log('  strings (' + strings.size + '):');
  for (const s of [...strings].slice(0, 12)) console.log('     ' + JSON.stringify(s));
  console.log('  sdb texts (' + sdbTexts.size + '): ' + JSON.stringify([...sdbTexts].slice(0, 8)));
}
