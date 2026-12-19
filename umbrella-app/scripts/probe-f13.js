const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const b = fs.readFileSync(ROOT + '/Roster/CharProfileTable.jsfb');
const u32 = (a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };
const read = (f) => (f.size === 1 ? b.readUInt8(f.at) : f.size === 2 ? b.readUInt16LE(f.at) : f.size === 4 ? b.readUInt32LE(f.at) : null);
const root = T(lib.readHeader(b).root);
const f0 = root.fields[0];
const t0 = T(f0.at + u32(f0.at));
const vec = t0 ? (t0.fields[0].at + u32(t0.fields[0].at)) : (f0.at + u32(f0.at));
const n = u32(vec);

const dist = new Map();
const byVal = new Map();
for (let i = 0; i < n; i += 1) {
  const at = vec + 4 + i * 4;
  const row = T(at + u32(at));
  if (!row) continue;
  const idf = row.fields.find((f) => f.field === 0 && f.size === 2);
  const pf = row.fields.find((f) => f.field === 1 && f.size === 4);
  if (!idf || !pf) continue;
  const id = read(idf);
  const sub = T(pf.at + u32(pf.at));
  if (!sub) continue;
  const tf = sub.fields.find((f) => f.field === 13 && f.size === 1);
  const v = tf ? read(tf) : 'absent';
  dist.set(v, (dist.get(v) || 0) + 1);
  if (!byVal.has(v)) byVal.set(v, []);
  if (byVal.get(v).length < 10) byVal.get(v).push(id);
}
console.log('field 13 distribution', JSON.stringify([...dist.entries()]));
for (const [v, ids] of [...byVal.entries()]) console.log('  f13', v, 'sample', ids.join(','));
