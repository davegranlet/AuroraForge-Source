'use strict';
const fs = require('fs');
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');
const sdb = indexRecords(fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb'));
const ro = JSON.parse(fs.readFileSync(
  'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs/slow/Entrances/EntranceListData.json', 'utf8')).reader_output;

const lo = parseInt(process.argv[2] || '248200', 10);
const hi = parseInt(process.argv[3] || '249200', 10);
const sel = ro.tables.filter(t => t.offset >= lo && t.offset <= hi).sort((a, b) => a.offset - b.offset);
console.log('tables in range', lo, hi, ':', sel.length);
for (const t of sel) {
  console.log('--------------------------------------------------');
  console.log('table@' + t.offset + ' vt=' + t.vtableBytes + ' os=' + t.objectBytes + ' fields=' + t.fields.length);
  for (const g of t.fields) {
    if (g.present === false) { console.log('   f' + g.id + ': -'); continue; }
    const rec = (typeof g.u32 === 'number') ? sdb.get(g.u32 >>> 0) : null;
    let extra = rec && rec.text ? ' SDB="' + rec.text + '"' : '';
    if (g.ref) {
      if (g.ref.kind === 'string') extra += ' str="' + g.ref.value + '"';
      else if (g.ref.kind === 'vector') extra += ' vec n=' + g.ref.count + ' t=' + g.ref.tables + ' s=' + g.ref.strings;
      else extra += ' ->T@' + g.ref.target;
    }
    console.log('   f' + g.id + ' u32=' + g.u32 + ' i32=' + g.i32 + ' f32=' + (g.f32 === null ? 'null' : Number(g.f32.toFixed(3))) + extra);
  }
}
