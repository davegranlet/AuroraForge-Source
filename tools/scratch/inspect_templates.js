'use strict';
// Inspect the two "template-ish" particle assets:
//   Popcorn/Game/Particles/wwe_templates/wwe_templates.jsfb
//   Popcorn/Game/Particles/Superstar/VFX_RTCS_*/  (shared composite libraries)
const fs = require('fs');
const path = require('path');
const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';
const DICT = JSON.parse(fs.readFileSync('C:/nt100-codebasemain/umbrella-app/app/data/cak-known-paths.json', 'utf8'));

function walk(dir, acc) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, acc); else if (e.name.endsWith('.json')) acc.push(p);
  }
  return acc;
}
const files = [];
for (const part of fs.readdirSync(ROOT)) {
  const d = path.join(ROOT, part, 'Particle');
  if (fs.existsSync(d)) walk(d, files);
}
const targets = files.filter(f => /wwe_templates/i.test(f) || /VFX_RTCS_/i.test(f));
console.log('candidate template/RTCS reports:', targets.length);

for (const f of targets.slice(0, 12)) {
  const ro = JSON.parse(fs.readFileSync(f, 'utf8')).reader_output;
  const strings = new Set();
  const pkfx = new Set();
  for (const t of ro.tables) for (const x of t.fields) {
    if (x.present === false) continue;
    if (x.ref && x.ref.kind === 'string' && x.ref.value && x.ref.value.trim()) strings.add(x.ref.value);
    if (x.bytes && x.bytes.length >= 16) {
      const hex = Buffer.from(x.bytes.slice(0, 16), 'hex').reverse().toString('hex');
      const d = DICT[hex]; if (d && d.toLowerCase().endsWith('.pkfx')) pkfx.add(d);
    }
  }
  console.log('\n=== ' + path.relative(ROOT, f).split('\\').join('/'));
  console.log('   bytes ' + ro.bytes + ' ident ' + ro.identifier + ' tables ' + ro.tableCount + ' strings ' + strings.size + ' pkfx ' + pkfx.size);
  for (const s of [...strings].slice(0, 20)) console.log('      str ' + JSON.stringify(s));
  for (const p of [...pkfx].slice(0, 10)) console.log('      pkfx ' + p.replace('Particle/Popcorn/Game/Particles/', ''));
}
