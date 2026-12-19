const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const b = fs.readFileSync(ROOT + '/Roster/CharProfileTable.jsfb');
const u32 = (a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };
const root = T(lib.readHeader(b).root);
const f0 = root.fields[0];
const target = f0.at + u32(f0.at);
const t0 = T(target);
const vec = t0 ? (t0.fields[0].at + u32(t0.fields[0].at)) : target;
const count = u32(vec);

const read = (t, f) => (f.size === 1 ? t.readUInt8(f.at) : f.size === 2 ? t.readUInt16LE(f.at) : f.size === 4 ? t.readUInt32LE(f.at) : null);

const rows = new Map();
for (let i = 0; i < count; i += 1) {
  const at = vec + 4 + i * 4;
  const row = T(at + u32(at));
  if (!row) continue;
  const idf = row.fields.find((f) => f.field === 0 && f.size === 2);
  if (!idf) continue;
  rows.set(read(b, idf), row);
}

function profile(id) {
  const row = rows.get(id);
  if (!row) return null;
  const p = row.fields.find((f) => f.field === 1 && f.size === 4);
  if (!p) return null;
  const sub = T(p.at + u32(p.at));
  if (!sub) return null;
  const get = (n) => { const f = sub.fields.find((x) => x.field === n); return f ? read(b, f) : null; };
  return { f1: get(1), f2: get(2), f13: get(13), f16: get(16), f18: get(18), f19: get(19) };
}

console.log('id  f1 f2  f13 f16 f18 f19');
for (const id of [655,656,657,658,659,660,661,662,663,664,665,666,667,668,669,670,671,1,2,3,4,5,6,7,8,9,10,100,273,1000]) {
  console.log(String(id).padEnd(5), JSON.stringify(profile(id)));
}
