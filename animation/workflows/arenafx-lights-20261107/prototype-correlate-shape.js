'use strict';
// Correlate ArenaFX data types (from the DLL oracle JSON) to JSFB table shapes.
const fs = require('fs');
const { walkTables } = require('./animation/tools/jsfb-field-editor.js');

const FILE = 'animation/tools/fixtures/lights/Ceiling_Lighting_Dim_Lighting.jsfb';
const SCHEMA = JSON.parse(fs.readFileSync('inventory/6th-tools/arenafx-lights-schema.json', 'utf8'));

const buf = fs.readFileSync(FILE);
const tables = walkTables(buf);

// signature = field count + sorted widths
const groups = new Map();
for (const t of tables) {
  const widths = t.fields.map(f => f.size).sort((a, b) => a - b);
  const sig = t.fields.length + ':' + widths.join(',');
  if (!groups.has(sig)) groups.set(sig, []);
  groups.get(sig).push(t.table);
}

const byCount = [...groups.entries()].map(([sig, list]) => ({ sig, n: list.length })).sort((a, b) => b.n - a.n);
console.log('table shapes (signature -> occurrences), top 25:');
for (const g of byCount.slice(0, 25)) console.log('  ' + String(g.n).padStart(5) + '  ' + g.sig);

const wanted = Object.entries(SCHEMA.types)
  .filter(([, v]) => v.count > 1)
  .map(([k, v]) => ({ type: k, count: v.count, keys: v.keys.length }))
  .sort((a, b) => b.count - a.count);

console.log('\nArenaFX types with multiplicity:');
for (const w of wanted) {
  const candidates = byCount.filter(g => Math.abs(g.n - w.count) <= Math.max(2, w.count * 0.02));
  console.log('  ' + w.type.padEnd(16) + ' x' + String(w.count).padStart(4) + '  keys=' + w.keys +
    '  shapes: ' + (candidates.slice(0, 4).map(c => c.sig + '(x' + c.n + ')').join('  ') || 'none'));
}
