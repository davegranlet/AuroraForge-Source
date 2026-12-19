// Per-type diagnostics: payload signatures and per-key path coverage.
'use strict';
const M = require('../../tools/arenafx-lights-map.js');
const P = 'C:/Users/dgran/AppData/Local/Temp/opencode/arenafx-oracle';
const jsfb = process.argv[2];
const oracle = process.argv[3];
const type = process.argv[4];
const a = M.analyse(jsfb, oracle);
const samples = a.samples.filter(s => s.type === type);
console.log(type, 'samples', samples.length);

const sigs = new Map();
for (const s of samples) {
  const t = require('../../tools/jsfb-append-lib.js').tableAt(a.buf, s.payload);
  const sig = t.fields.map(f => 'f' + f.field + ':' + f.size).join(',');
  sigs.set(sig, (sigs.get(sig) || 0) + 1);
}
console.log('payload signatures:');
for (const [sig, n] of [...sigs.entries()].sort((x, y) => y[1] - x[1])) console.log('  ' + String(n).padStart(5) + ' {' + sig + '}');

const keys = new Map();
for (const s of samples) for (const o of M.oracleScalars(s.data)) keys.set(o.key, (keys.get(o.key) || 0) + 1);
for (const [key, present] of keys) {
  const acc = new Map();
  for (const s of samples) {
    const o = M.oracleScalars(s.data).find(x => x.key === key);
    if (!o) continue;
    for (const p of M.collectPaths(a.buf, s.payload, 0, '', [])) if (M.matches(o, p)) acc.set(p.path, (acc.get(p.path) || 0) + 1);
  }
  const ranked = [...acc.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4);
  console.log('  ' + key.padEnd(22) + ' present=' + present + '  ' + ranked.map(([p, h]) => p + ' ' + h).join('  '));
}
