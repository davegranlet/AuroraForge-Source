const fs = require('fs');
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');

const sdb = indexRecords(fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb'));
const txt = (id) => { const r = sdb.get(id >>> 0); return r ? r.text : null; };
const ent = JSON.parse(fs.readFileSync('C:/Users/dgran/Downloads/EntranceListData.json', 'utf8'));

console.log('=== entrance_templates whose name contains CHARLOTTE ===');
for (const e of ent.entrance_templates.data) {
  const t = txt(e.entrance_name_sdb) || '';
  if (/charlotte/i.test(t)) console.log(' wrestler', e.wrestler_id, 'entrance_id', e.entrance_id, 'name', JSON.stringify(t), 'type', e.entrance_type);
}

console.log('\n=== entrance_templates whose name contains PYRO/FOG/SMOKE/FIRE ===');
let c = 0;
for (const e of ent.entrance_templates.data) {
  const t = txt(e.entrance_name_sdb) || '';
  if (/pyro|fog|smoke|fire/i.test(t)) { console.log(' wrestler', e.wrestler_id, 'entrance_id', e.entrance_id, 'name', JSON.stringify(t)); if (++c > 30) break; }
}

console.log('\n=== SDB records containing CHARLOTTE FLAIR (id -> text) ===');
// scan sdb table directly for matching text
const buf = fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb');
const count = buf.readUInt32LE(4);
let found = 0;
for (let i = 0; i < count; i++) {
  const at = 8 + i * 12;
  const id = buf.readUInt32LE(at + 8);
  let t;
  try { t = sdb.get(id).text; } catch (e) { continue; }
  if (/charlotte flair/i.test(t)) { console.log(' id', id, '(0x' + id.toString(16) + ')', JSON.stringify(t)); if (++found > 40) break; }
}
console.log(' found:', found);
