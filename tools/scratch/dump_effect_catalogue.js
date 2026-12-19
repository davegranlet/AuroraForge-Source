'use strict';
// Full effect catalogue from gamejptclconfig.jsfb: id -> pkfx path (+ object hash),
// resolved through the project hash dictionary, plus the id groups.
const fs = require('fs');

const DICT = JSON.parse(fs.readFileSync('C:/nt100-codebasemain/umbrella-app/app/data/cak-known-paths.json', 'utf8'));
const cfgPath = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs/part-07/Particle/gamejptclconfig.json';
const ro = JSON.parse(fs.readFileSync(cfgPath, 'utf8')).reader_output;
const byOff = new Map(ro.tables.map(t => [t.offset, t]));

const table = (off) => byOff.get(off) || null;
const field = (t, id) => t && t.fields.find(f => f.id === id && f.present !== false) || null;

function u64hex(f) {
  if (!f || !f.bytes || f.bytes.length < 16) return null;
  return Buffer.from(f.bytes.slice(0, 16), 'hex').reverse().toString('hex');
}
function vecTargets(f) {
  if (!f || !f.ref || f.ref.kind !== 'vector') return [];
  return f.ref.targets || [];
}

const root = table(ro.rootOffset);
console.log('gamejptclconfig: ident', ro.identifier, 'bytes', ro.bytes, 'tables', ro.tableCount);
for (const f of root.fields) {
  if (f.present === false) continue;
  const kind = f.ref ? f.ref.kind : 'scalar';
  const n = f.ref && f.ref.kind === 'vector' ? f.ref.count : '';
  console.log('  root f' + f.id + ': ' + kind + (n !== '' ? ' n=' + n : '') + (f.ref && f.ref.kind === 'table' ? ' @' + f.ref.target : ''));
}

const entriesVec = field(root, 0);
const targets = vecTargets(entriesVec);
console.log('\nentries:', targets.length);

const rows = [];
for (const off of targets) {
  const t = table(off);
  if (!t) continue;
  const idF = field(t, 1);
  const pathTblOff = field(t, 3) && field(t, 3).ref && field(t, 3).ref.kind === 'table' ? field(t, 3).ref.target : null;
  const pathTbl = pathTblOff ? table(pathTblOff) : null;
  const hash = pathTbl ? u64hex(field(pathTbl, 0)) : null;
  const objHash = u64hex(field(t, 4));
  const path = hash ? (DICT[hash] || null) : null;
  rows.push({
    id: idF ? idF.u32 : null,
    table: off,
    pkfx_hash: hash,
    pkfx_path: path,
    object_hash: objHash,
    resolved: !!path,
  });
}

const resolved = rows.filter(r => r.pkfx_path);
const unresolved = rows.filter(r => !r.pkfx_path);
console.log('rows:', rows.length, 'resolved path:', resolved.length, 'unresolved:', unresolved.length);
console.log('distinct pkfx paths:', new Set(resolved.map(r => r.pkfx_path)).size);

const fam = (p) => {
  const s = p.toLowerCase();
  if (/pyro|fireball|flare|flame|fire/.test(s)) return 'fire/pyro';
  if (/smoke|smk|fog|haze|steam/.test(s)) return 'smoke/fog';
  if (/spark|sparkle|star|glow|flash|cam_flash/.test(s)) return 'spark/glow';
  if (/laser|beam|light/.test(s)) return 'laser/light';
  if (/blood/.test(s)) return 'blood';
  if (/sweat|sweatiness|liquid/.test(s)) return 'sweat';
  if (/confetti/.test(s)) return 'confetti';
  return 'other';
};
const famCount = new Map();
for (const r of resolved) famCount.set(fam(r.pkfx_path), (famCount.get(fam(r.pkfx_path)) || 0) + 1);
console.log('\nfamilies:', [...famCount.entries()].sort((a, b) => b[1] - a[1]));

console.log('\n--- catalogue (sorted by id) ---');
for (const r of rows.sort((a, b) => (a.id ?? 0) - (b.id ?? 0))) {
  console.log(String(r.id).padStart(4) + '  ' + (r.pkfx_path || '(unresolved ' + r.pkfx_hash + ')') + (r.object_hash ? '   obj=' + r.object_hash : ''));
}

// id groups
const groups = vecTargets(field(root, 1)).map(off => {
  const t = table(off);
  if (!t) return null;
  const ids = vecTargets(field(t, 0)).map(o2 => {
    const inner = table(o2);
    if (!inner) return null;
    const e = field(inner, 0);
    return e && e.u32 !== undefined ? e.u32 : null;
  }).filter(x => x !== null);
  return ids;
}).filter(Boolean);
console.log('\ngroups:', groups.length);

fs.writeFileSync('C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/results/effect-catalogue.json',
  JSON.stringify({ rows, groups }, null, 2));
console.log('\nwritten results/effect-catalogue.json');
