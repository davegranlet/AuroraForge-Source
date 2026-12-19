// Dump property-payload signatures per oracle type / nameId for a lights file.
'use strict';
const fs = require('fs');
const { tableAt } = require('../../tools/jsfb-append-lib.js');

function printable(buf) { return buf.length > 0 && /^[\x20-\x7e]*$/.test(buf.toString('latin1')); }
function buildF0(buf) {
  const seen = new Set(); const byF0 = new Map(); const queue = [buf.readUInt32LE(0)];
  while (queue.length) {
    const off = queue.shift(); if (seen.has(off)) continue;
    const t = tableAt(buf, off); if (!t) continue; seen.add(off);
    const f0 = t.fields.find(f => f.field === 0);
    if (f0 && f0.size === 4) { const v = buf.readUInt32LE(f0.at); if (!byF0.has(v)) byF0.set(v, []); byF0.get(v).push(off); }
    for (const f of t.fields) {
      if (f.size !== 4) continue;
      const u = buf.readUInt32LE(f.at); const tgt = f.at + u;
      if (tgt <= 0 || tgt + 4 > buf.length) continue;
      if (tableAt(buf, tgt)) { queue.push(tgt); continue; }
      const n = buf.readUInt32LE(tgt);
      if (n > 0 && n < 500000 && tgt + 4 + n * 4 <= buf.length) {
        let tabular = 0;
        for (let i = 0; i < Math.min(n, 64); i++) { const slot = tgt + 4 + i * 4; const rel = buf.readUInt32LE(slot); if (rel && tableAt(buf, slot + rel)) tabular++; }
        if (tabular > 0) for (let i = 0; i < n; i++) { const slot = tgt + 4 + i * 4; const rel = buf.readUInt32LE(slot); if (rel) queue.push(slot + rel); }
      }
    }
  }
  return byF0;
}

const jsfb = process.argv[2];
const oraclePath = process.argv[3];
const buf = fs.readFileSync(jsfb);
const oracle = JSON.parse(fs.readFileSync(oraclePath, 'utf8'));
const byF0 = buildF0(buf);
const nodes = [];
(function walk(n, d) { nodes.push({ n, d }); for (const c of n.children || []) walk(c, d + 1); })(oracle, 0);

const stats = new Map(); // type -> Map(sig -> {n, nameIds:Map})
for (const { n } of nodes) {
  const hits = byF0.get(n.id);
  if (!hits || hits.length !== 1) continue;
  const rec = tableAt(buf, hits[0]);
  if (!rec) continue;
  const f3 = rec.fields.find(f => f.field === 3);
  if (!f3) continue;
  const vec = f3.at + buf.readUInt32LE(f3.at);
  if (vec <= 0 || vec + 4 > buf.length) continue;
  const count = buf.readUInt32LE(vec);
  if (!count || count > 4096 || vec + 4 + count * 4 > buf.length) continue;
  const entries = n.entries || [];
  if (entries.length !== count) continue;
  for (let i = 0; i < count; i++) {
    const slot = vec + 4 + i * 4;
    const rel = buf.readUInt32LE(slot);
    if (!rel) continue;
    const w = tableAt(buf, slot + rel);
    if (!w) continue;
    const nameF = w.fields.find(f => f.field === 1 && f.size === 2);
    const payF = w.fields.find(f => f.field === 2 && f.size === 4);
    if (!payF) continue;
    const p = payF.at + buf.readUInt32LE(payF.at);
    const pt = tableAt(buf, p);
    if (!pt) continue;
    const sig = pt.fields.map(f => 'f' + f.field + ':' + f.size).join(',');
    const type = entries[i].data_type;
    if (!stats.has(type)) stats.set(type, new Map());
    const m = stats.get(type);
    if (!m.has(sig)) m.set(sig, { n: 0, nameIds: new Map() });
    const rec2 = m.get(sig);
    rec2.n++;
    const nid = nameF ? buf.readUInt16LE(nameF.at) : -1;
    rec2.nameIds.set(nid, (rec2.nameIds.get(nid) || 0) + 1);
  }
}
for (const [type, m] of [...stats.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  console.log(type);
  for (const [sig, r] of [...m.entries()].sort((a, b) => b[1].n - a[1].n)) {
    console.log('   ' + String(r.n).padStart(5) + '  nameIds=' + [...r.nameIds.entries()].map(([k, v]) => k + 'x' + v).join(',') + '  {' + sig + '}');
  }
}
