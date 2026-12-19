'use strict';
// Deep read of the Create-An-Entrance UI project: strings, SDB-resolved ids,
// and any numeric id ranges that look like option lists.
const fs = require('fs');
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');
const sdb = indexRecords(fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb'));

const p = process.argv[2] || 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs/slow/UI/Projects/2K23_Create/2K23_CreateAnEntrance.json';
const ro = JSON.parse(fs.readFileSync(p, 'utf8')).reader_output;
console.log('file:', p.replace(/\\/g, '/').split('/').slice(-2).join('/'));
console.log('bytes', ro.bytes, 'ident', ro.identifier, 'tables', ro.tableCount, 'truncated', ro.truncated);

const strings = new Map();
const sdbHits = new Map();
let nonEmpty = 0;
for (const t of ro.tables) {
  for (const f of t.fields) {
    if (f.present === false) continue;
    if (f.ref && f.ref.kind === 'string') {
      const v = f.ref.value;
      if (v && v.trim()) { strings.set(v, (strings.get(v) || 0) + 1); nonEmpty++; }
    }
    if (typeof f.u32 === 'number') {
      const r = sdb.get(f.u32 >>> 0);
      if (r && r.text && r.text.trim()) sdbHits.set(r.text, (sdbHits.get(r.text) || 0) + 1);
    }
  }
}
console.log('non-empty string fields:', nonEmpty, 'unique:', strings.size);
console.log('u32 values resolving as SDB text: unique', sdbHits.size);

const words = [...sdbHits.keys()];
const pyro = words.filter(w => /pyro|firework|flame|smoke|fog|laser|spark|torch|fire/i.test(w));
console.log('\nSDB texts containing pyro/fire/smoke/fog/laser words:', pyro.length);
for (const w of pyro.slice(0, 120)) console.log('   ' + JSON.stringify(w));

console.log('\nfirst 80 unique non-empty strings:');
let i = 0;
for (const s of strings.keys()) { if (i++ >= 80) break; console.log('   ' + JSON.stringify(s)); }
fs.writeFileSync('C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/results/create-an-entrance-strings.json',
  JSON.stringify({ file: p, strings: [...strings.entries()], sdbTexts: [...sdbHits.entries()] }, null, 2));
console.log('\nwritten results/create-an-entrance-strings.json');
