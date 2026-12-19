const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const HIDE = 'D:/WWE2k26-resources/demo/test/Hide/HideCtrlData.hidelink.jsfb';
const u32 = (b, a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (b, o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };

// hide keys with their section
const hb = fs.readFileSync(HIDE);
const hRoot = T(hb, lib.readHeader(hb).root);
const hide = new Map();
for (const rf of hRoot.fields) {
  const child = T(hb, rf.at + u32(hb, rf.at));
  if (!child) continue;
  let vec = null;
  for (const cf of child.fields) {
    const t = cf.at + u32(hb, cf.at);
    const c = u32(hb, t);
    if (!c || c > 500000) continue;
    const r0 = u32(hb, t + 4);
    if (r0 === null || !T(hb, t + 4 + r0)) continue;
    vec = { at: t, count: c };
    break;
  }
  if (!vec) continue;
  for (let i = 0; i < vec.count; i += 1) {
    const e = T(hb, vec.at + 4 + i * 4 + u32(hb, vec.at + 4 + i * 4));
    if (!e) continue;
    const kf = e.fields.find((f) => f.field === 0);
    if (!kf || (kf.size !== 8 && kf.size !== 12)) continue;
    hide.set(hb.readBigUInt64LE(kf.at), { section: rf.field, index: i });
  }
}
console.log('hide keys', hide.size);

// CharacterMapping rows for the ids
const cm = fs.readFileSync(ROOT + '/Characters/CharacterMapping.jsfb');
const cr = T(cm, lib.readHeader(cm).root);
const cv = cr.fields[0].at + u32(cm, cr.fields[0].at);
const cn = u32(cm, cv);
for (const wanted of [489, 273, 100, 944, 865]) {
  for (let i = 0; i < cn; i += 1) {
    const at = cv + 4 + i * 4;
    const row = T(cm, at + u32(cm, at));
    if (!row) continue;
    const idf = row.fields.find((f) => f.field === 0 && f.size === 2);
    if (!idf || cm.readUInt16LE(idf.at) !== wanted) continue;
    const hashes = [];
    for (const f of row.fields) {
      if (f.size === 8) hashes.push(cm.readBigUInt64LE(f.at));
      if (f.size === 12) { hashes.push(cm.readBigUInt64LE(f.at)); hashes.push(cm.readBigUInt64LE(f.at + 4)); }
    }
    const hits = hashes.map((h) => ({ hash: '0x' + h.toString(16), hit: hide.get(h) || null }));
    console.log('id', wanted, 'hashes', hashes.length, 'hide hits', hits.filter((x) => x.hit).length, JSON.stringify(hits.slice(0, 4)));
  }
}
