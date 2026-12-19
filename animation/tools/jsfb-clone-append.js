'use strict';
// Clone a row into the end of an existing record vector without touching any
// existing row.
//
// Why this is safe on the match-type tables:
//   - the record vector sits near the root (offset 24 in GameTypeData), so the
//     insertion point is before every row and every row-owned target;
//   - the new row and its own vtable are written immediately after the new slot,
//     and every uoffset it carries is re-based to the shifted existing target
//     (all forward, never negative);
//   - every reference that straddles the insertion point is repaired with the
//     same primitive the arena appender uses (applyShiftRepair/verifyRefs).
//
// The caller supplies which scalar fields to patch (e.g. id, name ids).
const fs = require('fs');
const { tableAt, readVector, fieldByIndex, spliceAppendAt, applyShiftRepair, verifyRefs } = require('./jsfb-append-lib');

// tableAt() accepts any bytes whose vtable happens to look sane, and on a dense
// 400 KB file that produces false tables inside real records: a bogus "table" at
// an unaligned offset then contributes a spurious soff, and repairing it writes
// over the real record (this is exactly how the first attempt corrupted two
// rows). A real table starts with a 4-byte soff, so it is always 4-byte aligned;
// requiring that plus tight size bounds removes the false positives.
function plausibleTable(buf, off) {
  if (!Number.isInteger(off) || off < 0 || off % 4 !== 0) return null;
  const t = tableAt(buf, off);
  if (!t) return null;
  if (t.vsize < 4 || t.vsize > 512 || (t.vsize & 1)) return null;
  if (t.osize < 4 || t.osize > 4096) return null;
  return t;
}

// A 4-byte field is a uoffset only when exactly one structural interpretation
// validates, and the target can actually be a separate object:
//
//   * forward-only: target > field position (FlatBuffers uoffsets never point
//     backwards);
//   * outside the object it came from: target >= table.at + table.osize, because
//     a table never points into its own bytes. This is what kills small scalar
//     ids, whose "target" is always a few bytes past their own field.
//   * exactly one of: a table (tableAt), a vector whose every slot resolves to a
//     table or a string, or a length-prefixed printable string.
//
// No interpretation -> scalar, never rewritten.
// More than one, or a vector where only some slots resolve -> ambiguous, and
// collectRefs reports it so the caller refuses instead of guessing.
function describeTarget(buf, table, field) {
  const raw = buf.readUInt32LE(field.at);
  const target = field.at + raw;
  const scalar = { kind: 'scalar', target, raw };
  if (raw === 0) return scalar;                                  // absent field
  if (target <= field.at || target + 4 > buf.length) return scalar;
  if (table && target >= table.at && target < table.at + table.osize) return scalar;

  const kinds = [];
  if (plausibleTable(buf, target)) kinds.push('table');
  if (describeVector(buf, target) === 'vector') kinds.push('vector');
  if (isString(buf, target)) kinds.push('string');
  if (kinds.length === 0) return scalar;
  if (kinds.length > 1) return { kind: 'ambiguous', target, candidates: kinds };
  return { kind: kinds[0], target };
}

// 'vector' when every non-zero slot resolves forward to a table or a printable
// string: those slots are uoffsets and must be repaired on a shift.
// Anything else (inline scalars/structs, a zero-length vector, or a slot that
// does not resolve) is "not an offset vector", so its slots are data and are
// never rewritten. A vector of scalars is the common case here and must not be
// mistaken for a vector of pointers.
function describeVector(buf, target) {
  const n = buf.readUInt32LE(target);
  if (n === 0 || n >= 1000000 || target + 4 + n * 4 > buf.length) return null;
  let resolved = 0;
  for (let i = 0; i < n; i++) {
    const slot = target + 4 + i * 4;
    const rel = buf.readUInt32LE(slot);
    if (!rel) continue; // null element: nothing to repair
    const elem = slot + rel;
    if (elem <= slot || elem + 4 > buf.length) return null;
    if (!plausibleTable(buf, elem) && !isString(buf, elem)) return null;
    resolved++;
  }
  return resolved > 0 ? 'vector' : null;
}

function isString(buf, target) {
  if (target <= 0 || target + 4 > buf.length) return false;
  const len = buf.readUInt32LE(target);
  if (len === 0 || len >= 65536) return false;
  if (target + 4 + len >= buf.length) return false;
  if (buf[target + 4 + len] !== 0) return false;
  for (let i = 0; i < len; i++) {
    const c = buf[target + 4 + i];
    if (c < 0x20 || c > 0x7e) return false;
  }
  return true;
}

// Structural reference collection. Every reference is found by validating its
// target, never by trusting a scalar that merely looks like an offset.
function collectRefs(buf) {
  const refs = [];
  const root = buf.readUInt32LE(0);
  const rootTable = plausibleTable(buf, root);
  if (!rootTable) throw new Error('not a table at root');

  const tables = new Set();
  const queue = [root];
  const vectors = new Set();
  const ambiguous = [];

  while (queue.length) {
    const off = queue.shift();
    if (tables.has(off)) continue;
    const t = plausibleTable(buf, off);
    if (!t) continue;
    tables.add(off);
    refs.push({ pos: off, target: t.vtable, kind: 'soff' });
    for (const f of t.fields) {
      if (f.size !== 4) continue;            // only 4-byte fields can be uoffsets
      const d = describeTarget(buf, t, f);
      if (d.kind === 'scalar') continue;
      if (d.kind === 'ambiguous') { ambiguous.push({ pos: f.at, target: d.target, candidates: d.candidates }); continue; }
      refs.push({ pos: f.at, target: d.target, kind: 'uoffset' });
      if (d.kind === 'table') queue.push(d.target);
      if (d.kind === 'vector') {
        vectors.add(d.target);
        const n = buf.readUInt32LE(d.target);
        for (let i = 0; i < n; i++) {
          const slot = d.target + 4 + i * 4;
          const rel = buf.readUInt32LE(slot);
          if (!rel) continue;
          const elem = slot + rel;
          refs.push({ pos: slot, target: elem, kind: 'uoffset' });
          if (plausibleTable(buf, elem)) queue.push(elem);
        }
      }
    }
  }
  return { refs, root, tables, vectors, ambiguous };
}

function appendClone(buf, { vectorOffset, templateIndex, newId, patches = {}, newIdField = 0, refs: providedRefs }) {
  const root = buf.readUInt32LE(0);
  const vi = readVector(buf, vectorOffset);
  if (templateIndex < 0 || templateIndex >= vi.count) throw new Error('template index out of range');
  const clone = vi.tables[templateIndex];
  const ct = tableAt(buf, clone);
  if (!ct) throw new Error('clone is not a table');

  // new id must not already exist in the vector
  if (newId !== undefined) {
    for (const t of vi.tables) {
      if (!t) continue;
      const tt = tableAt(buf, t);
      if (!tt) continue;
      const f = fieldByIndex(tt, newIdField);
      if (f && f.size === 1 && buf[f.at] === (newId & 0xff)) throw new Error('id ' + newId + ' already exists');
    }
  }

  const vsize = ct.vsize;
  const osize = ct.osize;
  const rowBytes = (osize + 3) & ~3;
  const chunkSize = rowBytes + ((vsize + 3) & ~3);

  const { refs, ambiguous } = providedRefs
    ? { refs: providedRefs, ambiguous: [] }
    : collectRefs(buf);
  if (ambiguous.length) {
    const first = ambiguous[0];
    throw new Error(
      `ambiguous reference at ${first.pos} (candidates: ${first.candidates.join(', ')}); ` +
      'refusing to shift a file where a field could be either a scalar or a pointer');
  }
  const res = spliceAppendAt(buf, vi, chunkSize, refs);
  const out = res.buffer;
  const delta = res.delta;
  const chunk = res.chunkPos;
  const rowAt = chunk;
  const vtableAt = chunk + rowBytes;

  // point the new slot at the cloned row
  out.writeUInt32LE(rowAt - res.newSlotPos, res.newSlotPos);

  // copy row and vtable bytes
  buf.copy(out, rowAt, clone, clone + osize);
  buf.copy(out, vtableAt, ct.vtable, ct.vtable + vsize);
  // row -> vtable soff (can be negative)
  out.writeInt32LE(rowAt - vtableAt, rowAt);

  // re-base every genuine uoffset the clone carries to its shifted target
  for (const f of ct.fields) {
    if (f.size !== 4) continue;
    const d = describeTarget(buf, ct, f);
    if (d.kind !== 'table' && d.kind !== 'vector' && d.kind !== 'string') continue;
    const relPos = rowAt + f.rel;
    out.writeUInt32LE(d.target + delta - relPos, relPos);
  }

  // patch scalar fields
  for (const [fieldId, value] of Object.entries(patches)) {
    const f = fieldByIndex(ct, Number(fieldId));
    if (!f) throw new Error('patch field ' + fieldId + ' is absent on the clone');
    const at = rowAt + f.rel;
    if (f.size === 1) out[at] = value & 0xff;
    else if (f.size === 2) out.writeUInt16LE(value & 0xffff, at);
    else if (f.size === 4) out.writeUInt32LE(value >>> 0, at);
    else throw new Error('unsupported patch width ' + f.size + ' for field ' + fieldId);
  }
  if (newId !== undefined) {
    const f = fieldByIndex(ct, newIdField);
    if (!f || f.size !== 1) throw new Error('id field ' + newIdField + ' is not a 1-byte field');
    out[rowAt + f.rel] = newId & 0xff;
  }
  // reference integrity
  verifyRefs(buf, out, refs, res.insertAt, delta);
  return { buffer: out, rowAt, vtableAt, delta, insertAt: res.insertAt };
}

module.exports = { appendClone, collectRefs, describeTarget };

if (require.main === module) {
  console.error('Use appendClone(buffer, options) from another tool.');
  process.exit(2);
}
