const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const u32 = (b, a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (b, o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };
const read = (b, f) => (f.size === 1 ? b.readUInt8(f.at) : f.size === 2 ? b.readUInt16LE(f.at) : f.size === 4 ? b.readUInt32LE(f.at) : null);

function dumpProfile(b, id) {
  const root = T(b, lib.readHeader(b).root);
  const f0 = root.fields[0];
  const t0 = T(b, f0.at + u32(b, f0.at));
  const vec = t0 ? (t0.fields[0].at + u32(b, t0.fields[0].at)) : (f0.at + u32(b, f0.at));
  const n = u32(b, vec);
  for (let i = 0; i < n; i += 1) {
    const at = vec + 4 + i * 4;
    const row = T(b, at + u32(b, at));
    if (!row) continue;
    const idf = row.fields.find((f) => f.field === 0 && f.size === 2);
    if (!idf || read(b, idf) !== id) continue;
    const pf = row.fields.find((f) => f.field === 1 && f.size === 4);
    const sub = pf ? T(b, pf.at + u32(b, pf.at)) : null;
    console.log('profile', id, 'table', row.table, 'child', sub ? sub.table : null);
    if (sub) console.log('  child fields', JSON.stringify(sub.fields.map((f) => ({ f: f.field, w: f.size, v: read(b, f) }))));
  }
}

console.log('=== profile rows');
const prof = fs.readFileSync(ROOT + '/Roster/CharProfileTable.jsfb');
for (const id of [489, 273, 100, 944, 865]) dumpProfile(prof, id);

console.log('\n=== PlayerDefaultRoster');
const pdr = fs.readFileSync(ROOT + '/Roster/PlayerDefaultRoster.jsfb');
const pr = T(pdr, lib.readHeader(pdr).root);
console.log('root fields', pr.fields.length);
for (const rf of pr.fields) {
  const ch = T(pdr, rf.at + u32(pdr, rf.at));
  console.log(' rf', rf.field, 'val', u32(rf.at), 'child?', !!ch, ch ? JSON.stringify(ch.fields.map((f) => ({ f: f.field, w: f.size, v: read(pdr, f) }))) : '');
}

console.log('\n=== CharacterMapping row for 489');
const cm = fs.readFileSync(ROOT + '/Characters/CharacterMapping.jsfb');
const cr = T(cm, lib.readHeader(cm).root);
const cv = cr.fields[0].at + u32(cm, cr.fields[0].at);
const cn = u32(cm, cv);
for (let i = 0; i < cn; i += 1) {
  const at = cv + 4 + i * 4;
  const row = T(cm, at + u32(cm, at));
  if (!row) continue;
  const idf = row.fields.find((f) => f.field === 0 && f.size === 2);
  if (!idf || read(cm, idf) !== 489) continue;
  console.log('cm row', i, JSON.stringify(row.fields.map((f) => ({ f: f.field, w: f.size, v: read(cm, f) }))));
}

console.log('\n=== GMMode stars');
const st = fs.readFileSync(ROOT + '/GMMode/stars.jsfb');
const sr = T(st, lib.readHeader(st).root);
const rf0 = sr.fields[0];
const s0 = T(st, rf0.at + u32(st, rf0.at));
const vec = s0 ? (s0.fields[0].at + u32(st, s0.fields[0].at)) : (rf0.at + u32(st, rf0.at));
console.log('stars vec', vec, 'count', u32(st, vec));
