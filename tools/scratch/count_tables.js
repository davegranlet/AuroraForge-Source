'use strict';
// Count-only JSFB table walker (no JSON output) for files exceeding the 200k cap.
const fs = require('node:fs');
function count(file, maxTables = 5000000, maxVectorEntries = 200000) {
  const b = fs.readFileSync(file);
  const len = b.length;
  const u16 = o => (o >= 0 && o + 2 <= len) ? b.readUInt16LE(o) : null;
  const u32 = o => (o >= 0 && o + 4 <= len) ? b.readUInt32LE(o) : null;
  const i32 = o => (o >= 0 && o + 4 <= len) ? b.readInt32LE(o) : null;
  const tableCache = new Map(), stringCache = new Map(), vectorCache = new Map();
  function tableAt(off) {
    if (tableCache.has(off)) return tableCache.get(off);
    let r = null;
    if (Number.isInteger(off) && off >= 4 && off + 4 <= len) {
      const d = i32(off), vt = off - d;
      if (d && vt >= 0 && vt + 4 <= len) {
        const vs = u16(vt), os = u16(vt + 2);
        if (vs && vs >= 4 && vs % 2 === 0 && vs <= 4096 && vt + vs <= len && os && os >= 4 && os <= 65536 && off + os <= len) {
          const fields = []; let ok = true;
          for (let id = 0, p = vt + 4; p < vt + vs; id++, p += 2) {
            const rel = u16(p);
            if (!rel) { fields.push(null); continue; }
            if (rel >= os || off + rel + 1 > len) { ok = false; break; }
            fields.push(off + rel);
          }
          if (ok) r = { off, vt, vs, os, fields };
        }
      }
    }
    tableCache.set(off, r); return r;
  }
  function stringAt(off) {
    if (stringCache.has(off)) return stringCache.get(off);
    let r = null; const n = u32(off);
    if (n !== null && n <= 1000000 && off + 4 + n < len && b[off + 4 + n] === 0) {
      const s = off + 4, e = off + 4 + n; let ok = true;
      for (let i = s; i < e; i++) { const c = b[i]; if (c < 0x20 || c > 0x7e) { ok = false; break; } }
      if (ok) r = true;
    }
    stringCache.set(off, r); return r;
  }
  function vectorAt(off) {
    if (vectorCache.has(off)) return vectorCache.get(off);
    let r = null; const n = u32(off);
    if (n !== null && n >= 1 && n <= 200000) {
      const end = off + 4 + n * 4;
      if (end <= len) {
        const scan = Math.min(n, maxVectorEntries);
        let valid = 0, tables = 0; const targets = [];
        for (let i = 0; i < scan; i++) {
          const slot = off + 4 + i * 4, rel = u32(slot);
          if (rel === null || rel === 0) continue;
          const t = slot + rel;
          if (tableAt(t)) { tables++; targets.push(t); valid++; }
          else if (stringAt(t) !== null) { valid++; }
        }
        if (valid >= scan * 0.75) r = { count: n, tables, targets };
      }
    }
    vectorCache.set(off, r); return r;
  }
  function reference(fieldOff) {
    const rel = u32(fieldOff); if (rel === null || rel === 0) return null;
    const t = fieldOff + rel;
    if (tableAt(t)) return { kind: 'table', target: t };
    if (stringAt(t) !== null) return { kind: 'string', target: t };
    const v = vectorAt(t); if (v) return { kind: 'vector', target: t, count: v.count, tables: v.tables, targets: v.targets };
    return null;
  }
  const rootOff = u32(0), root = tableAt(rootOff);
  if (!root) throw new Error('bad root');
  const queue = [rootOff]; let head = 0; const seen = new Set();
  while (head < queue.length && seen.size < maxTables) {
    const off = queue[head++]; if (seen.has(off)) continue; seen.add(off);
    const t = tableAt(off); if (!t) continue;
    for (let i = 0; i < t.fields.length; i++) {
      const f = t.fields[i]; if (f === null) continue;
      const ref = reference(f);
      if (ref && ref.kind === 'table') queue.push(ref.target);
      if (ref && ref.kind === 'vector' && ref.tables && ref.tables === ref.count) {
        for (let k = 0; k < ref.count; k++) { const slot = ref.target + 4 + k * 4; const rel = u32(slot); if (rel) queue.push(slot + rel); }
      }
    }
  }
  return { tables: seen.size, truncated: head < queue.length, bytes: len };
}
const file = process.argv[2];
const r = count(file);
console.log(JSON.stringify(r));
