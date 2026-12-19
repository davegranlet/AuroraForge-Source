'use strict';
// 1) Every ArenaMatchData row: ids + all three asset fields resolved.
// 2) Does Inferno_Match carry explicit coordinates for its pkfx placements?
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
const u64hex = (f) => (f && f.bytes && f.bytes.length >= 16) ? Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex') : null;

// ---------- ArenaMatchData
const md = JSON.parse(fs.readFileSync(findReport('Arena/Match_types/ArenaMatchData.json'), 'utf8')).reader_output;
const byOff = new Map(md.tables.map(t => [t.offset, t]));
const table = o => byOff.get(o) || null;
const root = table(md.rootOffset);
const vec = root.fields.find(f => f.id === 0 && f.present !== false);
const rows = (vec.ref && vec.ref.targets) || [];
console.log('ArenaMatchData rows:', rows.length);
console.log('root fields: ' + root.fields.filter(f => f.present !== false).map(f => 'f' + f.id + (f.ref ? ':' + f.ref.kind + (f.ref.kind === 'vector' ? '(' + f.ref.count + ')' : '') : '=' + f.u32)).join('  '));

for (const off of rows) {
  const t = table(off);
  if (!t) continue;
  const desc = [];
  for (const f of t.fields) {
    if (f.present === false) continue;
    let d = 'f' + f.id + '=';
    if (f.bytes && f.bytes.length >= 16) {
      const h = u64hex(f);
      d += (DICT[h] || ('#' + h));
    } else if (f.ref && f.ref.kind === 'string') d += JSON.stringify(f.ref.value);
    else if (f.ref && f.ref.kind === 'vector') d += 'vec(' + f.ref.count + ')';
    else if (f.ref && f.ref.kind === 'table') d += '@' + f.ref.target;
    else d += String(f.u32);
    desc.push(d);
  }
  console.log('  @' + String(t.offset).padStart(5) + '  ' + desc.join('   '));
}

// ---------- Inferno_Match placement context
console.log('\n\n--- Inferno_Match: context around the 6 pkfx placements ---');
const inf = JSON.parse(fs.readFileSync(findReport('Environment/Match_Types/Inferno/Inferno_Match.json'), 'utf8')).reader_output;
const ib = new Map(inf.tables.map(t => [t.offset, t]));
const it = o => ib.get(o) || null;
const parents = new Map();
for (const t of inf.tables) for (const f of t.fields) {
  if (f.present === false || !f.ref) continue;
  if (f.ref.kind === 'table') { if (!parents.has(f.ref.target)) parents.set(f.ref.target, []); parents.get(f.ref.target).push(t.offset + '.f' + f.id); }
  if (f.ref.kind === 'vector' && f.ref.targets) for (const tg of f.ref.targets) { if (!parents.has(tg)) parents.set(tg, []); parents.get(tg).push(t.offset + '.f' + f.id + '[]'); }
}
for (const t of inf.tables) {
  const hasPkfx = t.fields.some(f => f.present !== false && f.bytes && f.bytes.length >= 16 &&
    DICT[u64hex(f)] && DICT[u64hex(f)].toLowerCase().endsWith('.pkfx'));
  if (!hasPkfx) continue;
  // walk up two parents and print them with floats
  const show = (o, depth) => {
    const x = it(o); if (!x) return '';
    return x.fields.filter(f => f.present !== false).map(f => {
      let d = 'f' + f.id + '=';
      if (f.bytes && f.bytes.length >= 16) { const h = u64hex(f); d += DICT[h] ? DICT[h].split('/').slice(-1)[0] : '#' + h.slice(0, 8); }
      else if (f.ref && f.ref.kind === 'string') d += JSON.stringify(f.ref.value);
      else if (f.ref && f.ref.kind === 'vector') d += 'vec(' + f.ref.count + ')';
      else if (f.ref && f.ref.kind === 'table') d += '@' + f.ref.target;
      else if (Number.isFinite(f.f32)) d += 'f32=' + Number(f.f32.toFixed(3));
      else d += String(f.u32);
      return d;
    }).join(' ');
  };
  console.log('\n  placement@' + t.offset + '  ' + show(t.offset));
  const p1 = parents.get(t.offset) || [];
  for (const parent of p1.slice(0, 2)) {
    const po = parseInt(parent.split('.')[0], 10);
    console.log('     <- parent@' + po + '  ' + show(po));
    const p2 = parents.get(po) || [];
    for (const g of p2.slice(0, 2)) {
      const go = parseInt(g.split('.')[0], 10);
      console.log('        <- grandparent@' + go + '  ' + show(go));
    }
  }
}
