const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const b = fs.readFileSync(ROOT + '/Roster/CharProfileTable.jsfb');
const u32 = (a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };
const root = T(lib.readHeader(b).root);
const f0 = root.fields[0];
const t0 = T(f0.at + u32(f0.at));
const vec = t0 ? (t0.fields[0].at + u32(t0.fields[0].at)) : (f0.at + u32(f0.at));
const count = u32(vec);
const read = (buf, f) => (f.size === 1 ? buf.readUInt8(f.at) : f.size === 2 ? buf.readUInt16LE(f.at) : f.size === 4 ? buf.readUInt32LE(f.at) : null);

const dist = new Map();
const byType = new Map();
for (let i = 0; i < count; i += 1) {
  const at = vec + 4 + i * 4;
  const row = T(at + u32(at));
  if (!row) continue;
  const idf = row.fields.find((f) => f.field === 0 && f.size === 2);
  const pf = row.fields.find((f) => f.field === 1 && f.size === 4);
  if (!idf || !pf) continue;
  const id = read(b, idf);
  const sub = T(pf.at + u32(pf.at));
  if (!sub) continue;
  const tf = sub.fields.find((f) => f.field === 1 && f.size === 1);
  if (!tf) continue;
  const t = read(b, tf);
  dist.set(t, (dist.get(t) || 0) + 1);
  if (!byType.has(t)) byType.set(t, []);
  if (byType.get(t).length < 15) byType.get(t).push(id);
}
console.log('type distribution', JSON.stringify([...dist.entries()].sort((a, c) => a[0] - c[0])));
for (const [t, ids] of [...byType.entries()].sort((a, c) => a[0] - c[0])) {
  console.log('type', t, 'sample ids', ids.join(','));
}
