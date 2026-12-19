const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');

const p = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Characters/CostumesTable.jsfb';
const b = fs.readFileSync(p);
const u32 = (a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };
const root = T(lib.readHeader(b).root);
const f0 = root.fields[0];
const target = f0.at + u32(f0.at);
const t0 = T(target);
const vec = t0 ? (t0.fields[0].at + u32(t0.fields[0].at)) : target;
const n = u32(vec);
console.log('costume rows', n);
const read = (f) => (f.size === 1 ? b.readUInt8(f.at) : f.size === 2 ? b.readUInt16LE(f.at) : f.size === 4 ? b.readUInt32LE(f.at) : null);
const counts = new Map();
for (let i = 0; i < n; i += 1) {
  const at = vec + 4 + i * 4;
  const row = T(at + u32(at));
  if (!row) continue;
  const idf = row.fields.find((f) => f.size === 2);
  if (!idf) continue;
  const id = read(idf);
  counts.set(id, (counts.get(id) || 0) + 1);
  if ([489, 273, 100].includes(id)) console.log('row', i, JSON.stringify(row.fields.map((f) => ({ f: f.field, w: f.size, v: read(f) }))));
}
console.log('489 costumes', counts.get(489) || 0, '273', counts.get(273) || 0, '100', counts.get(100) || 0, 'distinct ids', counts.size);
