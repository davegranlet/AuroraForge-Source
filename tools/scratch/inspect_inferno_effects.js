'use strict';
// Where exactly the six inferno pkfx sit: parent table, sibling floats, and the
// shape of the emitter entry. Enough to describe the in-match flame setup.
const fs = require('fs');
const path = require('path');
const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';
const DICT = JSON.parse(fs.readFileSync('C:/nt100-codebasemain/umbrella-app/app/data/cak-known-paths.json', 'utf8'));

function findReport(rel) {
  for (const part of fs.readdirSync(ROOT)) {
    const p = path.join(ROOT, part, rel);
    if (fs.existsSync(p)) return { part, p };
  }
  return null;
}
const found = findReport('Environment/Match_Types/Inferno/Inferno_Match.json');
const ro = JSON.parse(fs.readFileSync(found.p, 'utf8')).reader_output;
const byOff = new Map(ro.tables.map(t => [t.offset, t]));
const table = o => byOff.get(o) || null;

// reverse index: which table points at which via ref
const parents = new Map();
for (const t of ro.tables) {
  for (const f of t.fields) {
    if (f.present === false || !f.ref) continue;
    if (f.ref.kind === 'table') {
      if (!parents.has(f.ref.target)) parents.set(f.ref.target, []);
      parents.get(f.ref.target).push({ from: t.offset, field: f.id });
    }
    if (f.ref.kind === 'vector' && f.ref.targets) {
      for (const tg of f.ref.targets) {
        if (!parents.has(tg)) parents.set(tg, []);
        parents.get(tg).push({ from: t.offset, field: f.id, inVector: true });
      }
    }
  }
}

const hits = [];
for (const t of ro.tables) {
  for (const f of t.fields) {
    if (f.present === false || !f.bytes || f.bytes.length < 16) continue;
    const hex = Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex');
    const p = DICT[hex];
    if (p && /inferno|PostProcess_Inferno/i.test(p)) hits.push({ t, f, p });
  }
}
console.log('inferno effect fields:', hits.length);

function dumpTable(t, indent) {
  for (const f of t.fields) {
    if (f.present === false) { console.log(indent + 'f' + f.id + ': -'); continue; }
    let d = 'u32=' + f.u32;
    if (typeof f.f32 === 'number' && Number.isFinite(f.f32)) d += ' f32=' + Number(f.f32.toFixed(4));
    if (f.ref) {
      if (f.ref.kind === 'string') d += ' str=' + JSON.stringify(f.ref.value);
      else if (f.ref.kind === 'vector') d += ' vec n=' + f.ref.count + ' (t=' + f.ref.tables + ', s=' + f.ref.strings + ')';
      else d += ' -> @' + f.ref.target;
    }
    if (f.bytes && f.bytes.length >= 16) {
      const hex = Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex');
      if (DICT[hex]) d += ' HASH=' + DICT[hex];
    }
    console.log(indent + 'f' + f.id + ': ' + d);
  }
}

for (const h of hits) {
  const t = h.t;
  console.log('\n================================================== ' + h.p);
  console.log('holding table@' + t.offset + ' (vt ' + t.vtableBytes + ', os ' + t.objectBytes + ', ' + t.fields.length + ' fields)');
  dumpTable(t, '   ');
  const par = parents.get(t.offset) || [];
  console.log('   parents: ' + (par.map(x => '@' + x.from + '.f' + x.field + (x.inVector ? '[]' : '')).join(', ') || 'none'));
  for (const p of par.slice(0, 2)) {
    const pt = table(p.from);
    if (!pt) continue;
    console.log('   --- parent table@' + pt.offset + ' ---');
    dumpTable(pt, '       ');
    const pp = parents.get(pt.offset) || [];
    console.log('       grandparents: ' + (pp.map(x => '@' + x.from + '.f' + x.field + (x.inVector ? '[]' : '')).join(', ') || 'none'));
  }
}
