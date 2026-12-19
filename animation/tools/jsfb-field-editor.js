#!/usr/bin/env node
'use strict';
// Aurora Forge â€” typed JSFB field editor.
//
// The authoring tools (ArenaFX, and every Blender-side light/prop/show asset
// workflow) ultimately only change field values inside a `.jsfb` graph. This
// module exposes that operation directly and safely:
//
//   - open a file, walk the reachable tables, expose every field with its
//     offset and storage width;
//   - set a scalar (u8/u16/u32/i32/f32/f64) or a 64-bit path hash in place;
//   - every write is same-width, so no FlatBuffer offset ever moves;
//   - after writing, the file is re-read and every byte outside the requested
//     fields is asserted unchanged.
//
// It deliberately does NOT invent field names. Callers address fields by
// table offset + field id, exactly what the decoder reports.
const fs = require('fs');
const { tableAt } = require('./jsfb-append-lib');

function fnv1a64(str) {
  let h = 0xcbf29ce484222325n;
  const p = 0x100000001b3n;
  for (const b of Buffer.from(str.toLowerCase().replace(/\\/g, '/'), 'utf8')) { h ^= BigInt(b); h = BigInt.asUintN(64, h * p); }
  return BigInt.asUintN(64, h);
}

function walkTables(buf, options) {
  const maxTables = options && Number(options.maxTables) > 0 ? Number(options.maxTables) : Infinity;
  const root = buf.readUInt32LE(0);
  const out = [];
  const seen = new Set();
  const queue = [root];
  // Offsets used to be pushed every time a field or slot pointed at them, which on tables with
  // overlapping vectors grew the queue past a million entries and never finished. An offset is
  // only worth queueing once.
  const enqueued = new Set([root]);
  const push = (offset) => {
    if (enqueued.has(offset)) return;
    enqueued.add(offset);
    queue.push(offset);
  };
  // Parsing the same offset repeatedly is the dominant cost on tables with tens of thousands
  // of fields. tableAt is a pure function of the buffer, so memoise it for this walk.
  const parsed = new Map();
  const tableAtMemo = (offset) => {
    if (parsed.has(offset)) return parsed.get(offset);
    const value = tableAt(buf, offset);
    parsed.set(offset, value);
    return value;
  };
  while (queue.length && out.length < maxTables) {
    const off = queue.shift();
    if (seen.has(off)) continue;
    const t = tableAtMemo(off);
    if (!t) continue;
    seen.add(off);
    out.push(t);
    for (const f of t.fields) {
      if (f.size < 4) continue;
      const target = f.at + buf.readUInt32LE(f.at);
      if (target <= 0 || target + 4 > buf.length) continue;
      if (tableAtMemo(target)) { f.pointer = true; push(target); continue; }
      // vector of tables: follow each slot
      const n = buf.readUInt32LE(target);
      if (n > 0 && n < 500000 && target + 4 + n * 4 <= buf.length) {
        let tables = 0;
        for (let i = 0; i < Math.min(n, 64); i++) {
          const slot = target + 4 + i * 4;
          const rel = buf.readUInt32LE(slot);
          if (rel && tableAtMemo(slot + rel)) tables++;
        }
        if (tables > 0) {
          f.pointer = true;
          for (let i = 0; i < n; i++) {
            const slot = target + 4 + i * 4;
            const rel = buf.readUInt32LE(slot);
            if (rel) push(slot + rel);
          }
        }
      }
    }
  }
  return out.sort((a, b) => a.table - b.table);
}

function readValue(buf, field) {
  if (field.size === 1) return { kind: 'u8', value: buf.readUInt8(field.at) };
  if (field.size === 2) return { kind: 'u16', value: buf.readUInt16LE(field.at) };
  if (field.size === 4) {
    const u = buf.readUInt32LE(field.at);
    const f = buf.readFloatLE(field.at);
    return { kind: 'u32', value: u, f32: f, hex: u.toString(16).padStart(8, '0').toUpperCase() };
  }
  const bytes = buf.subarray(field.at, field.at + Math.min(field.size, 8));
  return {
    kind: 'bytes' + bytes.length,
    value: bytes.toString('hex').toUpperCase(),
    u64le: bytes.length >= 8 ? '0x' + Buffer.from(bytes.subarray(0, 8)).reverse().toString('hex') : null,
  };
}

function applyPatches(input, output, patches) {
  const src = fs.readFileSync(input);
  const out = Buffer.from(src);
  const tables = new Map(walkTables(src).map(t => [t.table, t]));
  const touched = [];

  for (const patch of patches) {
    const table = tables.get(patch.table);
    if (!table) throw new Error('no reachable table at offset ' + patch.table);
    const field = table.fields.find(f => f.field === patch.field);
    if (!field) throw new Error('table ' + patch.table + ' has no field ' + patch.field);

    if (patch.hash !== undefined) {
      if (field.size < 8) throw new Error('field ' + patch.field + ' is ' + field.size + ' bytes; a path hash needs 8');
      const h = /^[0-9a-f]{16}$/i.test(patch.hash) ? BigInt('0x' + patch.hash) : fnv1a64(patch.hash);
      out.writeBigUInt64LE(BigInt.asUintN(64, h), field.at);
      touched.push({ table: patch.table, field: patch.field, kind: 'hash', bytes: 8, from: readValue(src, field).value, to: '0x' + BigInt.asUintN(64, h).toString(16).padStart(16, '0') });
      continue;
    }
    if (patch.sub !== undefined) {
      if (!Number.isInteger(patch.sub) || patch.sub < 0) throw new Error('field ' + patch.field + ' slot must be a whole number');
      if (field.size % 4 !== 0 || patch.sub * 4 + 4 > field.size) throw new Error('field ' + patch.field + ' has no 4-byte slot ' + patch.sub);
      const at = field.at + patch.sub * 4;
      if (patch.float !== undefined) {
        out.writeFloatLE(Number(patch.float), at);
        touched.push({ table: patch.table, field: patch.field, sub: patch.sub, kind: 'f32', bytes: 4, to: Number(patch.float) });
      } else {
        if (patch.value === undefined) throw new Error('patch needs value or float');
        out.writeUInt32LE(Number(patch.value) >>> 0, at);
        touched.push({ table: patch.table, field: patch.field, sub: patch.sub, kind: 'u32', bytes: 4, to: Number(patch.value) >>> 0 });
      }
      continue;
    }
    if (patch.value === undefined && patch.float === undefined) throw new Error('patch needs value, float or hash');
    if (patch.float !== undefined && field.size !== 4) throw new Error('field ' + patch.field + ' is ' + field.size + ' bytes; a float needs 4');

    if (field.size === 1) { out.writeUInt8(Number(patch.value) & 0xff, field.at); touched.push({ table: patch.table, field: patch.field, kind: 'u8', bytes: 1, to: Number(patch.value) & 0xff }); }
    else if (field.size === 2) { out.writeUInt16LE(Number(patch.value) & 0xffff, field.at); touched.push({ table: patch.table, field: patch.field, kind: 'u16', bytes: 2, to: Number(patch.value) & 0xffff }); }
    else if (field.size === 4) {
      if (patch.float !== undefined) { out.writeFloatLE(Number(patch.float), field.at); touched.push({ table: patch.table, field: patch.field, kind: 'f32', bytes: 4, to: Number(patch.float) }); }
      else { out.writeUInt32LE(Number(patch.value) >>> 0, field.at); touched.push({ table: patch.table, field: patch.field, kind: 'u32', bytes: 4, to: Number(patch.value) >>> 0 }); }
    }
    else if (field.size >= 8 && /^[0-9a-f]{16}$/i.test(String(patch.value))) {
      out.write(Buffer.from(String(patch.value), 'hex').reverse(), field.at); touched.push({ table: patch.table, field: patch.field, kind: 'u64', bytes: 8, to: patch.value });
    }
    else throw new Error('unsupported width ' + field.size + ' for field ' + patch.field);
  }

  // Verification: only the requested fields may differ.
  const allowed = new Set();
  for (const patch of patches) {
    const t = tables.get(patch.table);
    const f = t.fields.find(x => x.field === patch.field);
    const start = f.at + (patch.sub !== undefined ? patch.sub * 4 : 0);
    const width = patch.sub !== undefined ? 4 : Math.min(f.size, 8);
    for (let i = start; i < start + width; i++) allowed.add(i);
  }
  const outside = [];
  for (let i = 0; i < src.length; i++) if (src[i] !== out[i] && !allowed.has(i)) outside.push(i);
  if (outside.length) throw new Error('write touched bytes outside the requested fields: ' + outside.slice(0, 8).join(','));

  // The written copy must still describe the same tables. A data field whose value happens to
  // look like an offset, or a slot overlapping a vtable, would otherwise produce a file that
  // no longer reads back the same way.
  const signature = (buffer) => walkTables(buffer)
    .map((t) => t.table + ':' + t.fields.map((f) => f.field + '@' + f.at + '/' + f.size).join(','))
    .join('|');
  if (signature(src) !== signature(out)) {
    throw new Error('write would change the table structure; nothing was written');
  }

  fs.writeFileSync(output, out);
  fs.writeFileSync(output, out);
  return {
    input, output,
    bytes: out.length,
    sha256Before: require('crypto').createHash('sha256').update(src).digest('hex').toUpperCase(),
    sha256After: require('crypto').createHash('sha256').update(out).digest('hex').toUpperCase(),
    tables: tables.size,
    touched,
  };
}

function rowsForTables(buf, tables, filter) {
  const rows = [];
  for (const t of tables) {
    for (const f of t.fields) {
      const v = readValue(buf, f);
      if (filter && !String(t.table).includes(filter.table) && filter.field !== undefined && f.field !== filter.field) continue;
      const row = { table: t.table, field: f.field, at: f.at, width: f.size, ...v };
      // A field the walker follows is a table or vector reference. Editing it by hand
      // repoints the file's structure, so it is reported as structural, never as data.
      if (f.pointer) row.structural = true;
      // Wider-than-4-byte records are runs of 4-byte slots (vectors, pairs). Expose each
      // slot so every one of them can be addressed and written, not just the first.
      if (f.size > 4 && f.size % 4 === 0) {
        const components = f.size / 4;
        row.components = components;
        // Materialise only the first few slots. Every slot is still addressable by index, but a
        // 56 KB "field" (a blob the walker could not type) must not allocate thousands of rows.
        const maxSlots = 8;
        row.slots = [];
        for (let s = 0; s < Math.min(components, maxSlots); s += 1) {
          const at = f.at + s * 4;
          if (at + 4 > buf.length) break;
          const u = buf.readUInt32LE(at);
          row.slots.push({ sub: s, value: u, f32: buf.readFloatLE(at), hex: u.toString(16).padStart(8, '0').toUpperCase() });
        }
        if (components > maxSlots) row.slotsTruncated = true;
      }
      rows.push(row);
    }
  }
  return rows;
}

function listFields(input, filter) {
  const buf = fs.readFileSync(input);
  return rowsForTables(buf, walkTables(buf, filter), filter);
}

// Bounded listing for very large containers: walk at most `maxTables` tables and say whether the
// result is partial, so a screen can stay responsive and state the limit instead of hanging.
function listFieldsBounded(input, options = {}) {
  const buf = fs.readFileSync(input);
  const maxTables = Number(options.maxTables) > 0 ? Number(options.maxTables) : Infinity;
  const tables = walkTables(buf, { maxTables });
  return {
    fields: rowsForTables(buf, tables, null),
    tables: tables.length,
    truncated: tables.length >= maxTables
  };
}


module.exports = { walkTables, listFields, listFieldsBounded, applyPatches, readValue, fnv1a64 };

if (require.main === module) {
  const [cmd, file, out] = process.argv.slice(2);
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i < 0 ? undefined : process.argv[i + 1]; };
  if (cmd === 'list') {
    const rows = listFields(file);
    console.log(JSON.stringify({ file, tables: new Set(rows.map(r => r.table)).size, fields: rows.length, sample: rows.slice(0, 40) }, null, 2));
  } else if (cmd === 'patch') {
    const planPath = arg('plan');
    const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
    console.log(JSON.stringify(applyPatches(file, out, plan), null, 2));
  } else {
    console.error('usage: node jsfb-field-editor.js list <file> | patch <file> <out> --plan plan.json');
    process.exit(2);
  }
}
