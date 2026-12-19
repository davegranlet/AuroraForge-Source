'use strict';
// Do the CreateShow template tables carry the CAE pyro/firework template list?
const fs = require('fs');
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');
const sdb = indexRecords(fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb'));
const W = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs/';
const files = [
  'part-03/CreateShow/TemplateAssetData.json',
  'part-04/CreateShow/TemplateMenuAssetData.json',
  'part-02/CreateShow/ShowLoadMenuAssetData.json',
  'part-01/CreateShow/TransitionMenuAssetData.json',
];

for (const rel of files) {
  if (!fs.existsSync(W + rel)) { console.log('missing', rel); continue; }
  const ro = JSON.parse(fs.readFileSync(W + rel, 'utf8')).reader_output;
  const sdbTexts = new Map();
  const strings = new Set();
  for (const t of ro.tables) for (const f of t.fields) {
    if (f.present === false) continue;
    if (f.ref && f.ref.kind === 'string' && f.ref.value && f.ref.value.trim()) strings.add(f.ref.value);
    if (typeof f.u32 === 'number') {
      const r = sdb.get(f.u32 >>> 0);
      if (r && r.text && r.text.trim()) sdbTexts.set(r.text, (sdbTexts.get(r.text) || 0) + 1);
    }
  }
  console.log('\n=== ' + rel + '  bytes ' + ro.bytes + ' tables ' + ro.tableCount);
  console.log('   strings ' + strings.size + '  sdb texts ' + sdbTexts.size);
  const pyro = [...sdbTexts.keys()].filter(x => /pyro|firework|flame|smoke|fog|laser|spark/i.test(x));
  console.log('   pyro-ish sdb texts: ' + pyro.length);
  for (const p of pyro.slice(0, 40)) console.log('      ' + JSON.stringify(p));
  const sample = [...sdbTexts.keys()].slice(0, 15);
  console.log('   sample sdb texts: ' + JSON.stringify(sample));
  const ss = [...strings].slice(0, 10);
  if (ss.length) console.log('   sample strings: ' + JSON.stringify(ss));
}
