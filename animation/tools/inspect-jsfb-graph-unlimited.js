'use strict';

// Unlimited JSFB structural decoder with streaming output.
// Same output schema/validation as inspect-jsfb-graph.js, but:
//   - no table cap (walks the whole graph)
//   - no vector-scan cap
//   - streams JSON per table so files whose pretty JSON exceeds V8's
//     max string length still decode
//   - bounded caches so "Map maximum size exceeded" cannot occur
// Single pass: the table array is written as it is produced, then the
// trailing scalar fields. Field order in JSON objects is irrelevant.
const fs = require('node:fs');
const crypto = require('node:crypto');
function sha256(b) { return crypto.createHash('sha256').update(b).digest('hex').toUpperCase(); }

const CACHE_LIMIT = 2_000_000;

function makeReader(file) {
  const b = fs.readFileSync(file);
  const len = b.length;
  const u16 = o => (o >= 0 && o + 2 <= len) ? b.readUInt16LE(o) : null;
  const u32 = o => (o >= 0 && o + 4 <= len) ? b.readUInt32LE(o) : null;
  const i32 = o => (o >= 0 && o + 4 <= len) ? b.readInt32LE(o) : null;
  const f32 = o => (o >= 0 && o + 4 <= len) ? b.readFloatLE(o) : null;
  const tableCache = new Map(), stringCache = new Map(), vectorCache = new Map();
  const trim = (m) => { if (m.size > CACHE_LIMIT) m.clear(); };

  function tableAt(off) {
    if (tableCache.has(off)) return tableCache.get(off);
    let result = null;
    if (Number.isInteger(off) && off >= 4 && off + 4 <= len) {
      const distance = i32(off), vt = off - distance;
      if (distance && vt >= 0 && vt + 4 <= len) {
        const vs = u16(vt), os = u16(vt + 2);
        if (vs && vs >= 4 && vs % 2 === 0 && vs <= 4096 && vt + vs <= len && os && os >= 4 && os <= 65536 && off + os <= len) {
          const fields = []; let ok = true;
          for (let id = 0, p = vt + 4; p < vt + vs; id++, p += 2) {
            const rel = u16(p);
            if (!rel) { fields.push(null); continue; }
            if (rel >= os || off + rel + 1 > len) { ok = false; break; }
            fields.push(off + rel);
          }
          if (ok) {
            const starts = []; const seenStart = new Set();
            for (const f of fields) if (Number.isInteger(f) && !seenStart.has(f)) { seenStart.add(f); starts.push(f); }
            starts.sort((x, y) => x - y);
            const widths = new Map();
            for (let i = 0; i < starts.length; i++) widths.set(starts[i], (i + 1 < starts.length ? starts[i + 1] : (off + os)) - starts[i]);
            result = { off, vt, vs, os, fields, widths };
          }
        }
      }
    }
    tableCache.set(off, result); trim(tableCache); return result;
  }
  function stringAt(off) {
    if (stringCache.has(off)) return stringCache.get(off);
    let result = null; const n = u32(off);
    if (n !== null && n <= 1000000 && off + 4 + n < len && b[off + 4 + n] === 0) {
      const start = off + 4, end = off + 4 + n; let printable = true;
      for (let i = start; i < end; i++) { const c = b[i]; if (c < 0x20 || c > 0x7e) { printable = false; break; } }
      if (printable) result = b.toString('ascii', start, end);
    }
    stringCache.set(off, result); trim(stringCache); return result;
  }
  function vectorAt(off) {
    if (vectorCache.has(off)) return vectorCache.get(off);
    let result = null; const n = u32(off);
    if (n !== null && n >= 1 && n <= 50000000) {
      const end = off + 4 + n * 4;
      if (end <= len) {
        let tables = 0, strings = 0, validRefs = 0; const targets = [];
        for (let i = 0; i < n; i++) {
          const slot = off + 4 + i * 4, rel = u32(slot);
          if (rel === null || rel === 0) continue;
          const target = slot + rel;
          const t = tableAt(target);
          if (t) { tables++; targets.push(target); validRefs++; }
          else if (stringAt(target) !== null) { strings++; targets.push(target); validRefs++; }
        }
        if (validRefs >= n * 0.75) result = { off, count: n, scanned: n, kind: tables ? 'table-or-string-offsets' : 'string-offsets', tables, strings, targets };
      }
    }
    vectorCache.set(off, result); trim(vectorCache); return result;
  }
  function reference(fieldOff) {
    const rel = u32(fieldOff); if (rel === null || rel === 0) return null;
    const target = fieldOff + rel;
    if (tableAt(target)) return { target, kind: 'table' };
    const s = stringAt(target); if (s !== null) return { target, kind: 'string', value: s };
    const v = vectorAt(target); if (v) return Object.assign({}, v, { target, kind: 'vector' });
    return null;
  }
  return { b, len, u16, u32, i32, f32, tableAt, stringAt, vectorAt, reference };
}

function* walk(file) {
  const r = makeReader(file);
  const { b, tableAt, reference, u32 } = r;
  const rootOff = u32(0), root = tableAt(rootOff);
  if (!root) throw new Error('root offset ' + rootOff + ' is not a validated FlatBuffer table');
  const queue = [rootOff]; let head = 0;
  const seen = new Set(), queued = new Set([rootOff]);
  while (head < queue.length) {
    const off = queue[head++];
    if (seen.has(off)) continue;
    seen.add(off);
    const t = tableAt(off); if (!t) continue;
    const fields = new Array(t.fields.length);
    for (let fIndex = 0; fIndex < t.fields.length; fIndex++) {
      const fieldOff = t.fields[fIndex]; const id = fIndex;
      if (fieldOff === null) { fields[fIndex] = { id, present: false }; continue; }
      const ref = reference(fieldOff);
      const storageWidth = t.widths.get(fieldOff) ?? 0;
      const rawEnd = Math.min(fieldOff + 8, off + t.os);
      const storageEnd = Math.min(fieldOff + storageWidth, fieldOff + 64, off + t.os);
      const storage = b.subarray(fieldOff, storageEnd);
      const raw = b.subarray(fieldOff, rawEnd);
      fields[fIndex] = { id, at: fieldOff, storageWidth, storageBytesTruncated: storageWidth > storage.length,
        storageBytes: storage.toString('hex').toUpperCase(), bytes: raw.toString('hex').toUpperCase(),
        u32: r.u32(fieldOff), i32: r.i32(fieldOff), f32: r.f32(fieldOff), ref };
      if (ref && ref.kind === 'table' && !queued.has(ref.target)) { queued.add(ref.target); queue.push(ref.target); }
      if (ref && ref.kind === 'vector' && ref.tables && ref.tables === ref.count) {
        for (let i = 0; i < ref.count; i++) { const slot = ref.target + 4 + i * 4; const rel = u32(slot); if (rel) { const tg = slot + rel; if (!queued.has(tg)) { queued.add(tg); queue.push(tg); } } }
      }
    }
    yield { offset: off, vtableOffset: t.vt, vtableBytes: t.vs, objectBytes: t.os, fields };
  }
}

const WRITE_CHUNK = 4 * 1024 * 1024;

function streamTo(file, out, wrapMeta) {
  const buf = fs.readFileSync(file);
  const head = {
    schema: 'aurora-forge/jsfb-graph-inspection/v1',
    file,
    bytes: buf.length,
    sha256: sha256(buf),
    identifier: buf.subarray(4, 8).toString('ascii'),
    rootOffset: buf.readUInt32LE(0),
  };
  const fd = fs.openSync(out, 'w');
  let pending = '';
  let written = 0;
  const push = (s) => {
    pending += s;
    if (pending.length >= WRITE_CHUNK) { fs.writeSync(fd, pending); written += pending.length; pending = ''; }
  };
  const indent = wrapMeta ? '    ' : '  ';
  push('{\n');
  if (wrapMeta) {
    push('  "source_relative_path": ' + JSON.stringify(wrapMeta.source_relative_path) + ',\n');
    push('  "source_byte_count": ' + wrapMeta.source_byte_count + ',\n');
    push('  "source_sha256": ' + JSON.stringify(wrapMeta.source_sha256) + ',\n');
    push('  "reader": "inspect-jsfb-graph-unlimited.js",\n');
    push('  "reader_api": "walk/streamTo (no table cap, no vector-scan cap)",\n');
    push('  "schema_note": "Full structural decode with no cap. Streaming output; identical field schema to inspect-jsfb-graph.js. Field names not invented.",\n');
    push('  "reader_output": {\n');
  }
  const keys = Object.keys(head);
  for (const k of keys) {
    push(indent + '  ' + JSON.stringify(k) + ': ' + JSON.stringify(head[k]) + ',\n');
  }
  push(indent + '  "tables": [\n');
  let count = 0;
  let first = true;
  for (const t of walk(file)) {
    const text = JSON.stringify(t, null, 2).split('\n').map(l => indent + '    ' + l).join('\n');
    push((first ? '' : ',\n') + text);
    first = false;
    count++;
  }
  push('\n' + indent + '  ],\n');
  push(indent + '  "tableCount": ' + count + ',\n');
  push(indent + '  "truncated": false\n');
  push(wrapMeta ? '  }\n}\n' : '}\n');
  fs.writeSync(fd, pending); written += pending.length;
  fs.closeSync(fd);
  return { count, written };
}

module.exports = { walk, streamTo };

if (require.main === module) {
  const [file, out] = process.argv.slice(2);
  if (!file || !out) { console.error('Usage: node inspect-jsfb-graph-unlimited.js <file.jsfb> <out.json>'); process.exit(2); }
  try {
    const t0 = Date.now();
    const n = streamTo(file, out);
    process.stderr.write('tables=' + n.count + ' bytes=' + n.written + ' ms=' + (Date.now() - t0) + '\n');
  } catch (e) { console.error(e.message); process.exit(1); }
}
