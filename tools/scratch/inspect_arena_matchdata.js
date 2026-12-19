'use strict';
// ArenaMatchData.jsfb: the match-type -> environment binding table.
// Resolve every dictionary-known 8-byte path hash with its table/field context.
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
const rel = process.argv[2] || 'Arena/Match_types/ArenaMatchData.json';
const found = findReport(rel);
const ro = JSON.parse(fs.readFileSync(found.p, 'utf8')).reader_output;
console.log('file:', rel, 'part', found.part, 'bytes', ro.bytes, 'ident', ro.identifier, 'tables', ro.tableCount);

const byOff = new Map(ro.tables.map(t => [t.offset, t]));
const table = o => byOff.get(o) || null;

const strings = new Map();
const resolved = [];
for (const t of ro.tables) {
  for (const f of t.fields) {
    if (f.present === false) continue;
    if (f.ref && f.ref.kind === 'string' && f.ref.value && f.ref.value.trim()) {
      strings.set(f.ref.value, (strings.get(f.ref.value) || 0) + 1);
    }
    if (f.bytes && f.bytes.length >= 16) {
      const hex = Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex');
      const p = DICT[hex];
      if (p) resolved.push({ table: t.offset, field: f.id, hash: hex, path: p, count: 1 });
    }
  }
}
// collapse identical (table,field,path)
const seen = new Map();
for (const r of resolved) {
  const k = r.table + '|' + r.field + '|' + r.path;
  seen.set(k, (seen.get(k) || 0) + 1);
}
console.log('non-empty strings:', strings.size, '| resolved hash occurrences:', resolved.length, '| distinct (table,field,path):', seen.size);

console.log('\n--- resolved hashes by table ---');
const byTable = new Map();
for (const r of resolved) {
  if (!byTable.has(r.table)) byTable.set(r.table, new Map());
  const m = byTable.get(r.table);
  m.set(r.field + '|' + r.path, (m.get(r.field + '|' + r.path) || 0) + 1);
}
for (const [tOff, m] of [...byTable.entries()].sort((a, b) => a[0] - b[0]).slice(0, 200)) {
  console.log('table@' + tOff);
  for (const [k, n] of m) console.log('   f' + k.split('|')[0] + ' x' + n + '  ' + k.split('|').slice(1).join('|'));
}

console.log('\n--- strings ---');
for (const [s, n] of [...strings.entries()].sort((a, b) => b[1] - a[1]).slice(0, 120)) console.log('  ' + n + 'x ' + JSON.stringify(s));
