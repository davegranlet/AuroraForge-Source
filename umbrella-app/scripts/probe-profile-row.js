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

const read = (f) => (f.size === 1 ? b.readUInt8(f.at) : f.size === 2 ? b.readUInt16LE(f.at) : f.size === 4 ? b.readUInt32LE(f.at) : null);

const wanted = new Set([655, 100, 273, 1]);
for (let i = 0; i < count; i += 1) {
  const at = vec + 4 + i * 4;
  const row = T(at + u32(at));
  if (!row) continue;
  const idf = row.fields.find((f) => f.field === 0 && f.size === 2);
  if (!idf) continue;
  const id = read(idf);
  if (!wanted.has(id)) continue;
  console.log('\nrow id', id, 'table', row.table);
  for (const f of row.fields) {
    const v = read(f);
    let child = '';
    if (f.size === 4) {
      const sub = T(f.at + v);
      if (sub) child = ' -> table ' + sub.table + ' ' + JSON.stringify(sub.fields.map((sf) => ({ f: sf.field, w: sf.size, v: read(sf) })));
    }
    console.log('  f' + f.field, 'w' + f.size, v, child);
  }
}
