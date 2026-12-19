const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');

const p = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Roster/PlayerDefaultRoster.jsfb';
const b = fs.readFileSync(p);
const u32 = (a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };
const root = T(lib.readHeader(b).root);
console.log('bytes', b.length, 'root fields', root.fields.length);

for (const rf of root.fields) {
  const child = T(rf.at + u32(rf.at));
  if (!child) { console.log('field', rf.field, 'no child'); continue; }
  // child has f0 (offset to vector?) and f1
  const cf = child.fields[0];
  const target = cf.at + u32(cf.at);
  const count = u32(target);
  console.log('field', rf.field, 'child', child.table, 'f0 target', target, 'count', count);
  if (!count || count > 5000) continue;
  const vals = [];
  for (let i = 0; i < count; i += 1) {
    const at = target + 4 + i * 4;
    const rel = u32(at);
    if (rel === null) break;
    const sub = T(at + rel);
    if (sub) {
      const f = sub.fields[0];
      vals.push(f ? (f.size === 2 ? b.readUInt16LE(f.at) : b.readUInt32LE(f.at)) : null);
    } else {
      vals.push(u32(at + rel));
    }
  }
  const has = (id) => vals.includes(id);
  console.log('   ids', vals.slice(0, 12).join(','), '| total', vals.length, '| 489?', has(489), '273?', has(273), '944?', has(944), '865?', has(865));
}
