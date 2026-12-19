'use strict';
// Two small, fully-decodable placement files:
//   Particle/Popcorn/Event/ParticleEvent_Arena501_GM.jsfb  (GM-mode timed event)
//   Particle/Popcorn/Common/effects.jsfb                   (authoring sample, 14 placements)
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

function dump(rel) {
  const p = findReport(rel);
  if (!p) { console.log('missing', rel); return; }
  const ro = JSON.parse(fs.readFileSync(p, 'utf8')).reader_output;
  console.log('\n================ ' + rel);
  console.log('bytes ' + ro.bytes + '  ident ' + ro.identifier + '  tables ' + ro.tableCount);
  const byOff = new Map(ro.tables.map(t => [t.offset, t]));
  const parents = new Map();
  for (const t of ro.tables) for (const f of t.fields) {
    if (f.present === false || !f.ref) continue;
    if (f.ref.kind === 'table') { if (!parents.has(f.ref.target)) parents.set(f.ref.target, []); parents.get(f.ref.target).push(t.offset + '.f' + f.id); }
    if (f.ref.kind === 'vector' && f.ref.targets) for (const tg of f.ref.targets) { if (!parents.has(tg)) parents.set(tg, []); parents.get(tg).push(t.offset + '.f' + f.id + '[]'); }
  }
  for (const t of ro.tables) {
    const parts = [];
    let hasPkfx = false;
    for (const f of t.fields) {
      if (f.present === false) { parts.push('f' + f.id + ':-'); continue; }
      let d = 'f' + f.id + '=';
      if (f.ref && f.ref.kind === 'string') {
        d += JSON.stringify(f.ref.value);
        if (/\.pkfx$/i.test(f.ref.value)) hasPkfx = true;
      } else if (f.ref && f.ref.kind === 'vector') d += 'vec(n=' + f.ref.count + ')';
      else if (f.ref && f.ref.kind === 'table') d += '@' + f.ref.target;
      else {
        d += String(f.u32);
        if (typeof f.f32 === 'number' && Number.isFinite(f.f32)) d += '/' + Number(f.f32.toFixed(3));
      }
      if (f.bytes && f.bytes.length >= 16) {
        const hex = Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex');
        if (DICT[hex] && DICT[hex].toLowerCase().endsWith('.pkfx')) { d += ' PKFX=' + DICT[hex].split('/').slice(-1)[0]; hasPkfx = true; }
      }
      parts.push(d);
    }
    console.log('  @' + t.offset + ' (parent ' + ((parents.get(t.offset) || []).join(',')) + ')  ' + parts.join('  '));
  }
}

dump('Particle/Popcorn/Event/ParticleEvent_Arena501_GM.json');
dump('Particle/Popcorn/Common/effects.json');
