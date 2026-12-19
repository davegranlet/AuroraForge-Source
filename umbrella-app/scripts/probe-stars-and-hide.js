const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const u32 = (b, a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (b, o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };

// stars
const st = fs.readFileSync(ROOT + '/GMMode/stars.jsfb');
const root = T(st, lib.readHeader(st).root);
const f0 = root.fields[0];
const t0 = T(st, f0.at + u32(st, f0.at));
const vec = t0 ? (t0.fields[0].at + u32(st, t0.fields[0].at)) : (f0.at + u32(st, f0.at));
const n = u32(st, vec);
console.log('stars count', n);
const ids = new Set();
const sample = [];
for (let i = 0; i < n; i += 1) {
  const at = vec + 4 + i * 4;
  const row = T(st, at + u32(st, at));
  if (!row) continue;
  const f = row.fields[0];
  if (!f) continue;
  const v = f.size === 2 ? st.readUInt16LE(f.at) : f.size === 4 ? st.readUInt32LE(f.at) : null;
  if (v !== null) { ids.add(v); if (sample.length < 10) sample.push(v); }
}
console.log('star ids', ids.size, 'sample', sample.join(','));
console.log('489 in stars?', ids.has(489), '273?', ids.has(273), '100?', ids.has(100));

// hide low-word match for the name id
const hb = fs.readFileSync('D:/WWE2k26-resources/demo/test/Hide/HideCtrlData.hidelink.jsfb');
const hRoot = T(hb, lib.readHeader(hb).root);
const target = 2164979267;
let lowHits = 0;
for (const rf of hRoot.fields) {
  const child = T(hb, rf.at + u32(hb, rf.at));
  if (!child) continue;
  let hv = null;
  for (const cf of child.fields) {
    const t = cf.at + u32(hb, cf.at);
    const c = u32(hb, t);
    if (!c || c > 500000) continue;
    const r0 = u32(hb, t + 4);
    if (r0 === null || !T(hb, t + 4 + r0)) continue;
    hv = { at: t, count: c }; break;
  }
  if (!hv) continue;
  for (let i = 0; i < hv.count; i += 1) {
    const e = T(hb, hv.at + 4 + i * 4 + u32(hb, hv.at + 4 + i * 4));
    if (!e) continue;
    const kf = e.fields.find((f) => f.field === 0);
    if (!kf || (kf.size !== 8 && kf.size !== 12)) continue;
    const big = hb.readBigUInt64LE(kf.at);
    if (Number(big & 0xffffffffn) === target) { lowHits += 1; console.log('hide low-word hit section', rf.field, 'index', i, 'key', '0x' + big.toString(16)); }
  }
}
console.log('hide low-word hits', lowHits);
