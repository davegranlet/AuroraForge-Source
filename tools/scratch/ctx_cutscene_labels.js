'use strict';
const fs = require('fs');
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');
const sdb = indexRecords(fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb'));
const ro = JSON.parse(fs.readFileSync(
  'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs/part-08/Cutscene/CutsceneNoRegistry.json', 'utf8')).reader_output;
console.log('tables', ro.tableCount, 'bytes', ro.bytes, 'truncated', ro.truncated);

const targets = new Set([751290311, 1066873907, 585307109, 113476878]);
let shown = 0;
for (const t of ro.tables) {
  const hit = t.fields.some(f => f.present !== false && targets.has(f.u32));
  if (!hit) continue;
  shown++;
  if (shown > 6) break;
  console.log('==========================================================');
  console.log('table@' + t.offset, 'vt', t.vtableBytes, 'os', t.objectBytes, 'fields', t.fields.length);
  for (const g of t.fields) {
    if (g.present === false) { console.log('   f' + g.id + ': absent'); continue; }
    const rec = (g.u32 === undefined || g.u32 === null) ? null : sdb.get(g.u32 >>> 0);
    let extra = '';
    if (rec && rec.text) extra = ' SDB="' + rec.text + '"';
    if (g.ref) {
      if (g.ref.kind === 'string') extra += ' str="' + g.ref.value + '"';
      else if (g.ref.kind === 'vector') extra += ' vec n=' + g.ref.count + ' tables=' + g.ref.tables + ' strings=' + g.ref.strings;
      else extra += ' ref=table@' + g.ref.target;
    }
    console.log('   f' + g.id + ' u32=' + g.u32 + ' i32=' + g.i32 + extra);
  }
}
