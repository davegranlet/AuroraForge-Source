'use strict';
// For every match-type environment file referenced by ArenaMatchData.f2,
// list which particle effects it carries. Answers "which match types have
// in-match pyro/stage particles".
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

const targets = [
  'Environment/Match_Types/Inferno/Inferno_Match.jsfb',
  'Arena/Match_types/Underground/Underground.jsfb',
  'Arena/Match_types/Chamber/Chamber.jsfb',
  'Arena/Match_types/Chamber_New/ChamberDark.jsfb',
  'Arena/Match_types/Cage/Cage.jsfb',
  'Arena/Match_types/Cage/Wargames.jsfb',
];

for (const rel of targets) {
  const jsonRel = rel.replace(/\.jsfb$/, '.json');
  const p = findReport(jsonRel);
  if (!p) { console.log('\n### ' + rel + '  -> report NOT FOUND'); continue; }
  const ro = JSON.parse(fs.readFileSync(p, 'utf8')).reader_output;
  const pkfx = new Map();
  const strings = new Map();
  for (const t of ro.tables) {
    for (const f of t.fields) {
      if (f.present === false) continue;
      if (f.ref && f.ref.kind === 'string' && f.ref.value && f.ref.value.trim()) strings.set(f.ref.value, (strings.get(f.ref.value) || 0) + 1);
      if (f.bytes && f.bytes.length >= 16) {
        const hex = Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex');
        const d = DICT[hex];
        if (d && d.toLowerCase().endsWith('.pkfx')) pkfx.set(d, (pkfx.get(d) || 0) + 1);
      }
    }
  }
  console.log('\n### ' + rel);
  console.log('   bytes ' + ro.bytes + '  tables ' + ro.tableCount + '  truncated ' + ro.truncated);
  console.log('   distinct pkfx: ' + pkfx.size);
  for (const [k, n] of [...pkfx.entries()].sort()) console.log('      ' + n + 'x  ' + k.replace('Particle/Popcorn/Game/Particles/', ''));
  if (strings.size) {
    console.log('   strings:');
    for (const [s, n] of [...strings.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log('      ' + n + 'x ' + JSON.stringify(s));
  }
}
