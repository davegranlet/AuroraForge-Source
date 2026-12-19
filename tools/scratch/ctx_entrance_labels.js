'use strict';
// Show the exact context of the CHARLOTTE FLAIR label ids inside EntranceListData.
const fs = require('fs');
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');
const sdb = indexRecords(fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb'));
const ro = JSON.parse(fs.readFileSync(
  'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs/slow/Entrances/EntranceListData.json', 'utf8')).reader_output;

const targets = new Set([751290311, 1066873907, 585307109, 113476878]);
const byOff = new Map(ro.tables.map(t => [t.offset, t]));

for (const t of ro.tables) {
  for (const f of t.fields) {
    if (f.present === false || !targets.has(f.u32)) continue;
    console.log('==========================================================');
    console.log('table@' + t.offset, 'vtableBytes', t.vtableBytes, 'objectBytes', t.objectBytes, 'fieldCount', t.fields.length);
    for (const g of t.fields) {
      if (g.present === false) { console.log('   f' + g.id + ': absent'); continue; }
      const rec = g.u32 === undefined ? null : sdb.get(g.u32 >>> 0);
      const ref = g.ref ? (' ref=' + g.ref.kind + (g.ref.kind === 'string' ? ' "' + g.ref.value + '"' : '') + (g.ref.kind === 'vector' ? ' n=' + g.ref.count + ' tables=' + g.ref.tables + ' strings=' + g.ref.strings : '')) : '';
      console.log('   f' + g.id + ' u32=' + g.u32 + ' i32=' + g.i32 + ' f32=' + (g.f32 === null ? null : Number(g.f32.toFixed(4))) + (rec ? ' SDB="' + rec.text + '"' : '') + ref);
    }
    // show structural neighbours: tables whose offset is close
    const near = ro.tables.filter(x => x.offset > t.offset - 200 && x.offset < t.offset + 200 && x.offset !== t.offset);
    console.log('   neighbours:', near.map(x => x.offset).join(','));
    break;
  }
}
