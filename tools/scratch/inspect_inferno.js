'use strict';
// Deep read of the Inferno Match particle setup:
//   - full string list
//   - every 8-byte FNV-1a64 candidate resolved through the hash dictionary
//   - the tables that hold the emitter/effect references, with floats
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

// FNV-1a 64 of a lowercased, forward-slash relative path
function fnv1a64(str) {
  let h = 0xcbf29ce484222325n;
  const p = 0x100000001b3n;
  const buf = Buffer.from(str, 'utf8');
  for (const b of buf) { h ^= BigInt(b); h = BigInt.asUintN(64, h * p); }
  return h;
}

const rel = process.argv[2] || 'Environment/Match_Types/Inferno/Inferno_Match.json';
const found = findReport(rel);
if (!found) { console.error('not found', rel); process.exit(1); }
const ro = JSON.parse(fs.readFileSync(found.p, 'utf8')).reader_output;
console.log('file:', rel, 'part', found.part, 'bytes', ro.bytes, 'ident', ro.identifier, 'tables', ro.tableCount, 'truncated', ro.truncated);

const strings = new Map();
const hashes = new Map(); // hex -> occurrences
let floatFields = 0;
for (const t of ro.tables) {
  for (const f of t.fields) {
    if (f.present === false) continue;
    if (f.ref && f.ref.kind === 'string' && f.ref.value && f.ref.value.trim()) {
      strings.set(f.ref.value, (strings.get(f.ref.value) || 0) + 1);
    }
    if (f.bytes && f.bytes.length >= 16) {
      const hex = Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex');
      hashes.set(hex, (hashes.get(hex) || 0) + 1);
    }
    if (typeof f.f32 === 'number' && Number.isFinite(f.f32)) floatFields++;
  }
}
console.log('non-empty strings:', strings.size, '| 8-byte candidates:', hashes.size, '| float fields:', floatFields);

console.log('\n--- strings ---');
for (const [s, n] of [...strings.entries()].sort((a, b) => b[1] - a[1])) console.log('  ' + n + 'x  ' + JSON.stringify(s));

const resolved = [], unresolved = [];
for (const [hex, n] of hashes) {
  const p = DICT[hex];
  (p ? resolved : unresolved).push({ hex, n, path: p });
}
console.log('\n--- resolved hashes (' + resolved.length + ') ---');
for (const r of resolved.sort((a, b) => a.path.localeCompare(b.path))) console.log('  ' + String(r.n).padStart(2) + 'x  ' + r.path);
console.log('\n--- unresolved hashes (' + unresolved.length + ') ---');
for (const r of unresolved) console.log('  ' + String(r.n).padStart(2) + 'x  ' + r.hex);

// Self-references: does any hash equal the FNV of a likely sibling path?
const guesses = [
  'Environment/Match_Types/Inferno/Inferno_Match.jsfb',
  'Environment/Match_Types/Inferno/Inferno_Match',
];
console.log('\n--- self/known path hash checks ---');
for (const g of guesses) {
  const h = fnv1a64(g).toString(16).padStart(16, '0');
  console.log('  ' + h + '  ' + g + (hashes.has(h) ? '  <-- PRESENT' : ''));
}

fs.writeFileSync('C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/results/inferno-match-hashes.json',
  JSON.stringify({ file: rel, strings: [...strings.entries()], resolved, unresolved }, null, 2));
console.log('\nwritten results/inferno-match-hashes.json');
