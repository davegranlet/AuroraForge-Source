'use strict';
// Show field-level A/B for the match-type index that Tribute repurposes (18) and
// the neighbouring index for comparison.
const fs = require('fs');
const TMP = 'C:/Users/dgran/AppData/Local/Temp/opencode';

function rec(diff, index) {
  return diff.records.find(r => r.index === index);
}
function fmt(f) {
  return 'f' + f.id + '=u32:' + f.u32 + ' hex:' + (f.storageBytes || '') + ' w' + f.storageWidth;
}
for (const name of ['gtd', 'mct', 'trd', 'mtd']) {
  const diff = JSON.parse(fs.readFileSync(TMP + '/' + name + '-diff.json', 'utf8'));
  console.log('\n================ ' + name.toUpperCase());
  for (const idx of [17, 18, 19]) {
    const r = rec(diff, idx);
    if (!r) continue;
    console.log('  index ' + idx + ' [' + r.status + ']');
    if (r.a) {
      console.log('    A @' + r.a.tableOffset + ' vt' + r.a.vtableBytes + ' os' + r.a.objectBytes + ' fields=' + r.a.fieldCount);
      for (const f of r.a.fields) console.log('      ' + fmt(f));
      for (const v of r.a.vectors || []) console.log('      vec f' + v.fromField + ' count=' + v.count);
    }
    if (r.b && r.status !== 'same') {
      console.log('    B @' + r.b.tableOffset + ' vt' + r.b.vtableBytes + ' os' + r.b.objectBytes + ' fields=' + r.b.fieldCount);
      for (const f of r.b.fields) console.log('      ' + fmt(f));
      for (const v of r.b.vectors || []) console.log('      vec f' + v.fromField + ' count=' + v.count);
    }
  }
}
