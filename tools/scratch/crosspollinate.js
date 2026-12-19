const fs = require('fs');
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');
const { decode } = require('C:/nt100-codebasemain/animation/tools/adefs-file.js');
const { parsePayload } = require('C:/nt100-codebasemain/animation/tools/adefs-payload.js');

const sdb = indexRecords(fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb'));
const ent = JSON.parse(fs.readFileSync('C:/Users/dgran/Downloads/EntranceListData.json', 'utf8'));
const txt = (id) => { const r = sdb.get(id >>> 0); return r ? r.text : null; };

console.log('=== entrance_templates names ===');
for (const e of ent.entrance_templates.data.slice(0, 8)) {
  console.log(' wrestler', e.wrestler_id, 'entrance_id', e.entrance_id, 'name_sdb', e.entrance_name_sdb, '->', JSON.stringify(txt(e.entrance_name_sdb)));
}

console.log('\n=== unk_1 sample (id, sdb, text) ===');
const u1map = new Map();
for (const e of ent.unk_1.data) { u1map.set(e.id, e.sdb); }
let n = 0;
for (const e of ent.unk_1.data) { if (n++ < 20) console.log(' id', e.id, 'sdb', e.sdb, '->', JSON.stringify(txt(e.sdb))); }

console.log('\n=== ADefs 1000100 value1 -> unk_1 -> SDB text ===');
const dir = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Animation/CaeAdvanced';
const oodle = 'C:/SteamLibrary/steamapps/common/WWE 2K26/oo2core_9_win64.dll';
const helper = 'C:/nt100-codebasemain/umbrella-app/app/tools/cak-helper/AuroraCakHelper.exe';
const dec = decode(fs.readFileSync(dir + '/1000100.adefs'), { workRoot: 'C:/nt100-codebasemain/.local/tmp-decode', oodlePath: oodle, helperPath: helper });
const out = parsePayload(dec.payload);
let i = 0;
for (const d of out.definitions) for (const s of d.states) for (const e of (s.events || [])) {
  const v = e.value1;
  const sdbId = u1map.get(v);
  console.log(' evt', i, 'guid 0x' + BigInt(e.guid).toString(16), 'v1', v, 'unk1.sdb', sdbId, '->', JSON.stringify(sdbId ? txt(sdbId) : null));
  i++;
  if (i >= 30) break;
}
