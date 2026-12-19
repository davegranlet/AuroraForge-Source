const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');

const p = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/GMMode/Managers/Managers.jsfb';
const b = fs.readFileSync(p);
const u32 = (a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };
const h = lib.readHeader(b);
console.log('ident', h.ident, 'root', h.root, 'bytes', b.length);

function dump(off, depth, label) {
  if (depth > 3) return;
  const t = T(off);
  if (!t) { console.log('  '.repeat(depth) + label + ' @' + off + ' not table, v=' + u32(off)); return; }
  console.log('  '.repeat(depth) + label + ' @' + off + ' fields ' + JSON.stringify(t.fields.map((f) => ({ f: f.field, w: f.size, v: f.size <= 4 ? u32(f.at) : null }))));
  for (const f of t.fields) {
    if (f.size !== 4) continue;
    const v = u32(f.at);
    const child = T(f.at + v);
    if (child) dump(f.at + v, depth + 1, 'f' + f.field);
  }
}
dump(h.root, 0, 'root');
