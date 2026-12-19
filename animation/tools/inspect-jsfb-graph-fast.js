'use strict';

// Speed-optimized drop-in for inspect-jsfb-graph.js.
// Same output schema and same validation rules; adds memoization of tableAt/
// stringAt/vectorAt and replaces Array.shift() BFS with a head index (the
// original shift() made traversal quadratic on large files).
const fs = require('node:fs');
const crypto = require('node:crypto');

function sha256(b) { return crypto.createHash('sha256').update(b).digest('hex').toUpperCase(); }

function inspectFast(file, maxTables = 200000, maxVectorEntries = 200000) {
  if (!Number.isInteger(maxTables) || maxTables < 1 || maxTables > 200000) throw new Error('maxTables must be 1..200000');
  if (!Number.isInteger(maxVectorEntries) || maxVectorEntries < 1 || maxVectorEntries > 200000) throw new Error('maxVectorEntries must be 1..200000');
  const b = fs.readFileSync(file);
  const len = b.length;

  const u16 = o => (o >= 0 && o + 2 <= len) ? b.readUInt16LE(o) : null;
  const u32 = o => (o >= 0 && o + 4 <= len) ? b.readUInt32LE(o) : null;
  const i32 = o => (o >= 0 && o + 4 <= len) ? b.readInt32LE(o) : null;
  const f32 = o => (o >= 0 && o + 4 <= len) ? b.readFloatLE(o) : null;

  const tableCache = new Map();
  const stringCache = new Map();
  const vectorCache = new Map();

  function tableAt(off) {
    const cached = tableCache.get(off);
    if (cached !== undefined) return cached;
    let result = null;
    if (Number.isInteger(off) && off >= 4 && off + 4 <= len) {
      const distance = i32(off);
      const vt = off - distance;
      if (distance && vt >= 0 && vt + 4 <= len) {
        const vs = u16(vt), os = u16(vt + 2);
        if (vs && vs >= 4 && vs % 2 === 0 && vs <= 4096 && vt + vs <= len && os && os >= 4 && os <= 65536 && off + os <= len) {
          const fields = [];
          let ok = true;
          for (let id = 0, p = vt + 4; p < vt + vs; id++, p += 2) {
            const rel = u16(p);
            if (!rel) { fields.push(null); continue; }
            if (rel >= os || off + rel + 1 > len) { ok = false; break; }
            fields.push(off + rel);
          }
          if (ok) {
            const starts = [];
            const seenStart = new Set();
            for (const f of fields) if (Number.isInteger(f) && !seenStart.has(f)) { seenStart.add(f); starts.push(f); }
            starts.sort((x, y) => x - y);
            const widths = new Map();
            for (let i = 0; i < starts.length; i++) widths.set(starts[i], (i + 1 < starts.length ? starts[i + 1] : (off + os)) - starts[i]);
            result = { off, vt, vs, os, fields, widths };
          }
        }
      }
    }
    tableCache.set(off, result);
    return result;
  }

  function stringAt(off) {
    const cached = stringCache.get(off);
    if (cached !== undefined) return cached;
    let result = null;
    const n = u32(off);
    if (n !== null && n <= 1000000 && off + 4 + n < len && b[off + 4 + n] === 0) {
      const start = off + 4, end = off + 4 + n;
      let printable = true;
      for (let i = start; i < end; i++) { const c = b[i]; if (c < 0x20 || c > 0x7e) { printable = false; break; } }
      if (printable) result = b.toString('ascii', start, end);
    }
    stringCache.set(off, result);
    return result;
  }

  function vectorAt(off) {
    const cached = vectorCache.get(off);
    if (cached !== undefined) return cached;
    let result = null;
    const n = u32(off);
    if (n !== null && n >= 1 && n <= 200000) {
      const end = off + 4 + n * 4;
      if (end <= len) {
        const scan = Math.min(n, maxVectorEntries);
        let tables = 0, strings = 0, validRefs = 0;
        const targets = [];
        for (let i = 0; i < scan; i++) {
          const slot = off + 4 + i * 4, rel = u32(slot);
          if (rel === null || rel === 0) continue;
          const target = slot + rel;
          if (tableAt(target)) { tables++; targets.push(target); validRefs++; }
          else if (stringAt(target) !== null) { strings++; targets.push(target); validRefs++; }
        }
        if (validRefs >= scan * 0.75) result = { off, count: n, scanned: scan, kind: tables ? 'table-or-string-offsets' : 'string-offsets', tables, strings, targets };
      }
    }
    vectorCache.set(off, result);
    return result;
  }

  function reference(fieldOff) {
    const rel = u32(fieldOff);
    if (rel === null || rel === 0) return null;
    const target = fieldOff + rel;
    const t = tableAt(target);
    if (t) return { target, kind: 'table' };
    const s = stringAt(target);
    if (s !== null) return { target, kind: 'string', value: s };
    const v = vectorAt(target);
    if (v) return Object.assign({}, v, { target, kind: 'vector' });
    return null;
  }

  const rootOff = u32(0), root = tableAt(rootOff);
  if (!root) throw new Error('root offset ' + rootOff + ' is not a validated FlatBuffer table');
  const tables = [];
  const queue = [rootOff];
  let head = 0;
  const seen = new Set();
  while (head < queue.length && tables.length < maxTables) {
    const off = queue[head++];
    if (seen.has(off)) continue;
    seen.add(off);
    const t = tableAt(off);
    if (!t) continue;
    const fields = new Array(t.fields.length);
    for (let fIndex = 0; fIndex < t.fields.length; fIndex++) {
      const fieldOff = t.fields[fIndex];
      const id = fIndex;
      if (fieldOff === null) { fields[fIndex] = { id, present: false }; continue; }
      const ref = reference(fieldOff);
      const storageWidth = t.widths.get(fieldOff) ?? 0;
      const rawEnd = Math.min(fieldOff + 8, off + t.os);
      const storageEnd = Math.min(fieldOff + storageWidth, fieldOff + 64, off + t.os);
      const storage = b.subarray(fieldOff, storageEnd);
      const raw = b.subarray(fieldOff, rawEnd);
      fields[fIndex] = {
        id, at: fieldOff, storageWidth, storageBytesTruncated: storageWidth > storage.length,
        storageBytes: storage.toString('hex').toUpperCase(),
        bytes: raw.toString('hex').toUpperCase(), u32: u32(fieldOff), i32: i32(fieldOff), f32: f32(fieldOff), ref
      };
      if (ref && ref.kind === 'table') queue.push(ref.target);
      if (ref && ref.kind === 'vector' && ref.tables && ref.tables === ref.count) {
        for (let i = 0; i < ref.count; i++) { const slot = ref.target + 4 + i * 4; const rel = u32(slot); if (rel) queue.push(slot + rel); }
      }
    }
    tables.push({ offset: off, vtableOffset: t.vt, vtableBytes: t.vs, objectBytes: t.os, fields });
  }
  return { schema: 'aurora-forge/jsfb-graph-inspection/v1', file, bytes: b.length, sha256: sha256(b), identifier: b.subarray(4, 8).toString('ascii'), rootOffset: rootOff, tableCount: tables.length, truncated: head < queue.length, tables };
}

module.exports = { inspect: inspectFast, inspectFast };

if (require.main === module) {
  const [file, out, maxVectorEntriesText] = process.argv.slice(2);
  if (!file) { console.error('Usage: node inspect-jsfb-graph-fast.js <file.jsfb> [out.json] [max-vector-entries]'); process.exit(2); }
  try {
    const maxVectorEntries = maxVectorEntriesText === undefined ? 200000 : Number(maxVectorEntriesText);
    const t0 = Date.now();
    const report = inspectFast(file, 200000, maxVectorEntries);
    const text = JSON.stringify(report, null, 2);
    if (out) fs.writeFileSync(out, text + '\n'); else process.stdout.write(text + '\n');
    process.stderr.write('tables=' + report.tableCount + ' truncated=' + report.truncated + ' bytes=' + report.bytes + ' ms=' + (Date.now() - t0) + '\n');
  } catch (e) { console.error(e.message); process.exit(1); }
}
