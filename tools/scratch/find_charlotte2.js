const fs = require('fs');
const path = require('path');

const targets = [585307109, 751290311, 113476878, 1066873907];
const ent = JSON.parse(fs.readFileSync('C:/Users/dgran/Downloads/EntranceListData.json', 'utf8'));

console.log('=== EntranceListData rows whose sdb equals a CHARLOTTE id ===');
let found = 0;
for (const k of Object.keys(ent)) {
  const data = ent[k].data || [];
  for (const e of data) {
    for (const [f, v] of Object.entries(e)) {
      if (typeof v === 'number' && targets.includes(v)) {
        console.log(' table', k, 'field', f, '=', v);
        found++;
      }
    }
  }
}
console.log(' found:', found);

// Targeted scan only
const roots = ['Entrances','Cutscene','UI','CreateShow','GMMode','Global'];
const extract = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const needles = targets.map(t => Buffer.from([t & 0xff, (t>>>8)&0xff, (t>>>16)&0xff, (t>>>24)&0xff]));
console.log('\n=== targeted JSFB scan ===');
let hits = 0;
function walk(d){
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    let st; try { st = fs.statSync(p); } catch { continue; }
    if (st.isDirectory()) { walk(p); continue; }
    if (!f.endsWith('.jsfb') || st.size > 60*1024*1024) continue;
    let buf; try { buf = fs.readFileSync(p); } catch { continue; }
    for (let i = 0; i < needles.length; i++) if (buf.includes(needles[i])) { console.log(' HIT', targets[i], path.relative(extract,p)); hits++; }
  }
}
for (const r of roots) { const dir = path.join(extract, r); if (fs.existsSync(dir)) walk(dir); }
console.log(' total hits:', hits);
