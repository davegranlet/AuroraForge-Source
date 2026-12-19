const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');
const sdbReader = require('C:/nt100-codebasemain/animation/tools/sdb-2k26');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const u32 = (b, a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (b, o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };
const read = (b, f) => (f.size === 1 ? b.readUInt8(f.at) : f.size === 2 ? b.readUInt16LE(f.at) : f.size === 4 ? b.readUInt32LE(f.at) : null);

const sdbBuf = fs.readFileSync(ROOT + '/Sdb/ENG.sdb');
const ix = sdbReader.indexRecords(sdbBuf);
const text = (id) => { const r = ix.get(id); return r && r.text ? r.text.slice(0, 40) : null; };

const b = fs.readFileSync(ROOT + '/Roster/CharProfileTable.jsfb');
const root = T(b, lib.readHeader(b).root);
const f0 = root.fields[0];
const t0 = T(b, f0.at + u32(b, f0.at));
const vec = t0 ? (t0.fields[0].at + u32(b, t0.fields[0].at)) : (f0.at + u32(b, f0.at));
const n = u32(b, vec);

for (const wanted of [255, 192, 3001, 3002, 65529]) {
  for (let i = 0; i < n; i += 1) {
    const at = vec + 4 + i * 4;
    const row = T(b, at + u32(b, at));
    if (!row) continue;
    const idf = row.fields.find((f) => f.field === 0 && f.size === 2);
    const pf = row.fields.find((f) => f.field === 1 && f.size === 4);
    if (!idf || !pf || read(b, idf) !== wanted) continue;
    const sub = T(b, pf.at + u32(b, pf.at));
    if (!sub) continue;
    console.log('\nid', wanted);
    for (const f of sub.fields) {
      if (f.size !== 4) continue;
      const v = read(b, f);
      const t = text(v >>> 0);
      if (t) console.log('  f' + f.field, v, JSON.stringify(t));
    }
  }
}
