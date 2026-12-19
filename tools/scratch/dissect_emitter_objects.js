'use strict';
// Dissect the Inferno_Match scene objects that use Volcano_Torch_Emitter /
// Ring_Center_Target / Ring_Target: full field dump plus parent chain.
const fs = require('fs');
const path = require('path');
const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';
const DICT = JSON.parse(fs.readFileSync('C:/nt100-codebasemain/umbrella-app/app/data/cak-known-paths.json', 'utf8'));

function findReport(rel) {
  for (const part of fs.readdirSync(ROOT)) {
    const p = path.join(ROOT, part, rel);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
const p = findReport('Environment/Match_Types/Inferno/Inferno_Match.json');
const ro = JSON.parse(fs.readFileSync(p, 'utf8')).reader_output;
const byOff = new Map(ro.tables.map(t => [t.offset, t]));
const table = o => byOff.get(o) || null;
const u64 = f => (f && f.bytes && f.bytes.length >= 16) ? Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex') : null;

const parents = new Map();
for (const t of ro.tables) for (const f of t.fields) {
  if (f.present === false || !f.ref) continue;
  if (f.ref.kind === 'table') { if (!parents.has(f.ref.target)) parents.set(f.ref.target, []); parents.get(f.ref.target).push({ from: t.offset, field: f.id }); }
  if (f.ref.kind === 'vector' && f.ref.targets) for (const tg of f.ref.targets) { if (!parents.has(tg)) parents.set(tg, []); parents.get(tg).push({ from: t.offset, field: f.id, vec: true }); }
}

function describe(t) {
  const out = [];
  for (const f of t.fields) {
    if (f.present === false) continue;
    let d = 'f' + f.id + '=';
    if (f.bytes && f.bytes.length >= 16) {
      const h = u64(f);
      const known = DICT[h];
      if (known) d += known.split('/').slice(-2).join('/');
      else {
        // two 4-byte LE values may be meaningful floats
        const a = f.bytes.slice(0, 8), b = f.bytes.slice(8, 16);
        const fa = Buffer.from(a, 'hex').readFloatLE(0), fb = Buffer.from(b, 'hex').readFloatLE(0);
        d += '#' + h + ' (' + (Number.isFinite(fa) ? fa.toFixed(2) : '?') + ', ' + (Number.isFinite(fb) ? fb.toFixed(2) : '?') + ')';
      }
    } else if (f.ref && f.ref.kind === 'string') d += JSON.stringify(f.ref.value);
    else if (f.ref && f.ref.kind === 'vector') d += 'vec(' + f.ref.count + ')';
    else if (f.ref && f.ref.kind === 'table') d += '@' + f.ref.target;
    else if (Number.isFinite(f.f32)) d += 'f32=' + Number(f.f32.toFixed(3));
    else d += String(f.u32);
    out.push(d);
  }
  return out.join('  ');
}

const wanted = ['Volcano_Torch_Emitter', 'Ring_Center_Target', 'Ring_Target'];
const hits = [];
for (const t of ro.tables) {
  const has = t.fields.some(f => f.present !== false && f.ref && f.ref.kind === 'string' && wanted.some(w => (f.ref.value || '').includes(w)));
  if (has) hits.push(t.offset);
}
console.log('tables holding an emitter/target name:', hits.length);

for (const off of hits.slice(0, 12)) {
  console.log('\n================================================ object@' + off);
  console.log('  ' + describe(table(off)));
  let cur = off, depth = 0;
  while (depth < 3) {
    const par = parents.get(cur);
    if (!par || !par.length) break;
    const one = par[0];
    const pt = table(one.from);
    console.log('  ^ parent@' + one.from + ' (.f' + one.field + (one.vec ? '[]' : '') + ')  ' + describe(pt));
    cur = one.from; depth++;
  }
}
