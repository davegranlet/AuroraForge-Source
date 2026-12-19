'use strict';

// Safe append/duplicate writer for `GMMode/stars.jsfb` (identifier `StAl`).
//
// WHY A DEDICATED WRITER EXISTS
// -----------------------------
// `animation/tools/jsfb-clone-append.js` (used by the editor's generic
// "Duplicate record" action) refuses this file with:
//
//     ambiguous reference at 11436 (candidates: vector, string)
//
// The refusal is correct policy: on a file whose references are collected
// instance-by-instance, a 4-byte field that could be a scalar or a pointer
// cannot be repaired safely after a tail shift. This tool does not silence that
// guard. It proves the write is safe from the file's layout instead:
//
//   * the record vector is root.field0 and sits at offset 24;
//   * the slot array ends at 2360 and every row table, vtable, child vector and
//     string in the file lives at or after 2360 (verified below);
//   * therefore the only reference in the whole file that straddles 2360 is the
//     583-entry slot array itself. It is structural (a vector of uoffsets), so
//     its repair needs no interpretation of any record field;
//   * every record field and every string shifts by the same delta, so every
//     relative offset inside a record stays valid with no repair at all.
//
// The one ambiguous field (row 502, field 3, raw 68 -> 11504) is a 2-character
// string "LJ". It is after the insertion point, so the string reading and the
// "vector" coincidence both shift by the same delta; nothing is rewritten.
// The tool records the resolution and then re-reads that exact field in the
// output to prove it still resolves to "LJ".
//
// THE CLONE IS POSITION-INVARIANT
// ------------------------------
// Rather than deciding per field whether it is a scalar or a pointer, the new
// row is built by copying the template row's whole local data block (the table
// bytes plus every byte its fields can reach) to the new location. A uoffset is
// relative to its own field position, so a verbatim block copy keeps every
// reference valid whether the field holds an offset or an int. The only bytes
// rewritten in the clone are the table soff (when the template's vtable is not
// inside the block) and the identity field.
//
// VERIFICATION (all structural, none of it in-game acceptance)
//   a) record vector count increased by exactly one;
//   b) all 583 pre-existing rows re-read with the same shape and the same field
//      values after the shift;
//   c) every reachable reference resolves; the reachable table count grows by
//      exactly one (the clone);
//   d) every pre-existing string is byte-identical at position+delta and the
//      only additional strings are the clone's copies;
//   e) the whole tail is byte-identical to the source tail and the head is
//      byte-identical except the count word; a full independent reconstruction
//      of the expected output must match the result byte for byte.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { tableAt, fieldByIndex } = require('./jsfb-append-lib');
const { collectRefs, describeTarget } = require('./jsfb-clone-append');

const IDENT = 'StAl';
const ID_FIELD = 0;
const MAX_BLOCK_BYTES = 4096; // a row's own data must be local to the row

const align4 = (n) => (n + 3) & ~3;
const u32 = (buf, o) => buf.readUInt32LE(o);

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

function readHeader(buf) {
  if (buf.length < 16) throw new Error('gm-stars-append: file too short for a jsfb header');
  const root = u32(buf, 0);
  const ident = buf.subarray(4, 8).toString('ascii');
  if (root >= buf.length) throw new Error('gm-stars-append: root offset out of bounds');
  const rootTable = tableAt(buf, root);
  if (!rootTable) throw new Error('gm-stars-append: root is not a table');
  return { root, ident, rootTable };
}

// Read a u32-count + uoffset-slot vector at an absolute offset.
function readVector(buf, vec) {
  if (vec + 4 > buf.length) throw new Error('gm-stars-append: vector offset out of bounds');
  const count = u32(buf, vec);
  if (count > 1000000) throw new Error('gm-stars-append: implausible vector count ' + count);
  const slotsOff = vec + 4;
  if (slotsOff + count * 4 > buf.length) throw new Error('gm-stars-append: vector overruns file');
  const targets = [];
  for (let i = 0; i < count; i++) {
    const slot = slotsOff + i * 4;
    const rel = u32(buf, slot);
    if (!rel) throw new Error('gm-stars-append: null slot at ' + slot + ' in record vector');
    targets.push(slot + rel);
  }
  return { vec, count, countOff: vec, slotsOff, targets };
}

// The record vector must be root.field0 and nothing else may live before it.
function locateRecordVector(buf) {
  const header = readHeader(buf);
  if (header.ident !== IDENT) {
    throw new Error(`gm-stars-append: expected identifier ${IDENT}, saw ${header.ident}`);
  }
  const vectors = header.rootTable.fields.filter((f) => {
    if (f.size !== 4) return false;
    const d = describeTarget(buf, header.rootTable, f);
    return d.kind === 'vector';
  });
  if (vectors.length !== 1 || vectors[0].field !== 0) {
    throw new Error('gm-stars-append: root must have exactly one vector at field 0');
  }
  const vectorOffset = u32(buf, vectors[0].at) + vectors[0].at;
  const vector = readVector(buf, vectorOffset);
  vector.offset = vectorOffset;
  vector.insertAt = vector.slotsOff + vector.count * 4;
  return { header, vector };
}

// Every table, vtable, vector and string must start at/after the insertion
// point. If that holds, a shift inside the slot array moves the entire payload
// as one block and no record-internal offset changes.
function assertPayloadAfterInsertionPoint(buf, vector) {
  const insertAt = vector.insertAt;
  const tables = [vector.targets[0]];
  const seen = new Set();
  let minTarget = Infinity;
  let minVtable = Infinity;
  while (tables.length) {
    const off = tables.pop();
    if (seen.has(off)) continue;
    seen.add(off);
    const t = tableAt(buf, off);
    if (!t) throw new Error('gm-stars-append: row slot points at non-table ' + off);
    if (off < insertAt) throw new Error('gm-stars-append: table ' + off + ' starts before the insertion point');
    if (t.vtable < insertAt) throw new Error('gm-stars-append: vtable ' + t.vtable + ' starts before the insertion point');
    minVtable = Math.min(minVtable, t.vtable);
    for (const f of t.fields) {
      if (f.size !== 4) continue;
      const d = describeTarget(buf, t, f);
      if (d.kind === 'scalar') continue;
      if (d.kind === 'ambiguous') {
        // Harmless only while the write cannot change the meaning: both
        // readings must live in the shifted tail. A target before the
        // insertion point would make the interpretation matter.
        if (d.target < insertAt) {
          throw new Error(`gm-stars-append: ambiguous reference at ${f.at} targets ${d.target}, before the insertion point`);
        }
        continue;
      }
      if (d.target < insertAt) {
        throw new Error(`gm-stars-append: reference at ${f.at} targets ${d.target}, before the insertion point`);
      }
      minTarget = Math.min(minTarget, d.target);
      if (d.kind === 'table') tables.push(d.target);
      if (d.kind === 'vector') {
        const v = readVector(buf, d.target);
        if (v.targets.some((x) => x < insertAt)) {
          throw new Error('gm-stars-append: child vector ' + d.target + ' points before the insertion point');
        }
        for (const x of v.targets) if (tableAt(buf, x)) tables.push(x);
      }
    }
  }
  for (const row of vector.targets) {
    if (row < insertAt) throw new Error('gm-stars-append: row ' + row + ' starts before the insertion point');
  }
  // The only things below the insertion point must be the header, the root
  // table, its vtable, the vector count and the slot array.
  const rootEnd = vector.countOff;
  if (insertAt !== vector.slotsOff + vector.count * 4 || vector.slotsOff !== vector.countOff + 4) {
    throw new Error('gm-stars-append: record vector slot array is not contiguous with its count');
  }
  if (rootEnd > insertAt) throw new Error('gm-stars-append: vector count overlaps the slot array');
  return { minTarget, minVtable, tables: seen.size };
}

// Shape histogram keyed by (vsize, osize). 2K26 GMMode files place a private
// vtable beside every row, so vtable offsets are unique per row and useless for
// grouping; the vtable size/object size pair is the stable identity.
function shapeKey(table) {
  return `${table.vsize}/${table.osize}`;
}

function readFieldValue(buf, table, field) {
  if (field.size === 1) return buf.readUInt8(field.at);
  if (field.size === 2) return buf.readUInt16LE(field.at);
  if (field.size === 4) return buf.readUInt32LE(field.at);
  return null;
}

function analyze(buf) {
  const { header, vector } = locateRecordVector(buf);
  const payload = assertPayloadAfterInsertionPoint(buf, vector);
  const rows = [];
  const shapes = new Map();
  let idField = null;
  const ids = new Set();
  for (let i = 0; i < vector.targets.length; i++) {
    const offset = vector.targets[i];
    const table = tableAt(buf, offset);
    const f0 = fieldByIndex(table, ID_FIELD);
    if (!f0) throw new Error('gm-stars-append: row ' + i + ' has no identity field 0');
    if (!idField) idField = { field: ID_FIELD, widthBytes: f0.size, rel: f0.rel };
    if (f0.size !== idField.widthBytes) {
      throw new Error('gm-stars-append: identity field width is not stable across rows');
    }
    const id = readFieldValue(buf, table, f0);
    if (ids.has(id)) throw new Error('gm-stars-append: duplicate row identity ' + id);
    ids.add(id);
    const key = shapeKey(table);
    shapes.set(key, (shapes.get(key) || 0) + 1);
    rows.push({ index: i, offset, table, id });
  }
  const collected = collectRefs(buf); // generic walker, used only for the census
  const ambiguous = collected.ambiguous.map((entry) => {
    const owner = rows.find((row) => entry.pos >= row.offset && entry.pos < row.offset + row.table.osize);
    const field = owner && owner.table.fields.find((f) => f.at === entry.pos);
    const startsAfterInsert = entry.pos >= vector.insertAt;
    const targetAfterInsert = entry.target >= vector.insertAt;
    const straddles = startsAfterInsert !== targetAfterInsert;
    const reading = new Map();
    for (const kind of entry.candidates) {
      if (kind !== 'string') continue;
      const length = u32(buf, entry.target);
      if (length >= 0 && entry.target + 4 + length <= buf.length) {
        reading.set('string', buf.subarray(entry.target + 4, entry.target + 4 + length).toString('latin1'));
      }
    }
    let vectorReading = null;
    if (entry.candidates.includes('vector')) {
      const count = u32(buf, entry.target);
      const slots = [];
      for (let i = 0; i < count && i < 8; i++) {
        const slot = entry.target + 4 + i * 4;
        const rel = slot + 4 <= buf.length ? u32(buf, slot) : null;
        slots.push({ slot, rel, target: rel === null ? null : slot + rel });
      }
      vectorReading = { count, slots };
    }
    return {
      pos: entry.pos,
      target: entry.target,
      candidates: entry.candidates,
      ownerRowIndex: owner ? owner.index : null,
      ownerRowId: owner ? owner.id : null,
      field: field ? field.field : null,
      fieldRel: field ? field.rel : null,
      straddlesInsertionPoint: straddles,
      resolution: straddles ? null : (entry.candidates.includes('string') ? 'string' : entry.candidates[0]),
      stringReading: reading.get('string') ?? null,
      vectorReading,
    };
  });
  // Field-level census for the ambiguous fields so the resolution is not a guess.
  const fieldCensus = new Map();
  for (const row of rows) {
    const key = shapeKey(row.table);
    for (const f of row.table.fields) {
      if (f.size !== 4) continue;
      const censusKey = key + ':' + f.field;
      if (!fieldCensus.has(censusKey)) fieldCensus.set(censusKey, { shape: key, field: f.field, kinds: {}, rows: 0 });
      const rec = fieldCensus.get(censusKey);
      rec.rows++;
      const d = describeTarget(buf, row.table, f);
      const kind = d.kind === 'ambiguous' ? 'ambiguous(' + d.candidates.join('|') + ')' : d.kind;
      rec.kinds[kind] = (rec.kinds[kind] || 0) + 1;
    }
  }
  for (const entry of ambiguous) {
    const census = entry.field === null ? null : fieldCensus.get(shapeKey(rows[entry.ownerRowIndex].table) + ':' + entry.field);
    entry.fieldCensus = census ? { rows: census.rows, kinds: census.kinds } : null;
  }
  return {
    ident: header.ident,
    bytes: buf.length,
    sha256: sha256(buf),
    vector,
    rows,
    shapes: Object.fromEntries([...shapes].sort((a, b) => b[1] - a[1])),
    idField,
    ids: { count: ids.size, min: Math.min(...ids), max: Math.max(...ids) },
    ambiguous,
    payload,
  };
}

// Field typing for one shape, decided from every row of that shape instead of
// from a single instance:
//
//   pointer  every non-zero instance is 4-byte aligned, in range and starts at
//            or after the end of its own table. A uoffset must satisfy all
//            three, so one violation proves the field holds plain data.
//   scalar   at least one instance violates the uoffset rules.
//
// The classification only decides which bytes must travel with the clone; raw
// field bytes are copied verbatim in either case. It is deliberately biased
// towards `pointer`: a scalar wrongly included just grows the block, while a
// pointer wrongly excluded would leave the clone with a dangling offset. For
// that reason the template row is additionally checked: a scalar-classified
// field whose value still resolves to a string/table/vector is refused.
function classifyShapeFields(buf, rows) {
  const fields = new Map();
  for (const row of rows) {
    const { table } = row;
    for (const f of table.fields) {
      if (f.size !== 4) continue;
      if (!fields.has(f.field)) fields.set(f.field, { field: f.field, instances: 0, violations: 0, zero: 0 });
      const rec = fields.get(f.field);
      const raw = u32(buf, f.at);
      if (raw === 0) { rec.zero++; rec.instances++; continue; }
      rec.instances++;
      const target = f.at + raw;
      const aligned = raw % 4 === 0;
      const inRange = target + 4 <= buf.length;
      const outsideObject = target >= table.table + table.osize;
      if (!aligned || !inRange || !outsideObject) rec.violations++;
    }
  }
  const types = new Map();
  for (const [id, rec] of fields) {
    types.set(id, rec.violations === 0 && rec.instances - rec.zero > 0 ? 'pointer' : 'scalar');
  }
  return types;
}

// Copying a row's local block is only position-invariant when every byte the
// row's pointer fields can reach is inside that block.
function measureBlock(buf, rowOffset, rowsOfShape) {
  const table = tableAt(buf, rowOffset);
  const types = classifyShapeFields(buf, rowsOfShape);
  let end = rowOffset + table.osize;
  const reach = [];
  for (const f of table.fields) {
    if (f.size !== 4) continue;
    const raw = u32(buf, f.at);
    if (!raw) continue;
    const target = f.at + raw;
    const type = types.get(f.field);
    if (type === 'scalar') {
      // Plain data, but if the value still happens to land on a plausible
      // object the clone carries those bytes too: a verbatim copy keeps the
      // value valid either way, and this cannot dangle a real reference.
      const local = target >= rowOffset && target - rowOffset <= MAX_BLOCK_BYTES;
      const forward = target > f.at;
      const length = local && forward ? belongsToString(buf, target) : null;
      const nested = length === null && local && forward ? tableAt(buf, target) : null;
      const vector = length === null && !nested && local && forward ? looksLikeVector(buf, target) : null;
      let extent = 0;
      if (length !== null) extent = align4(4 + length + 1); // include the NUL terminator
      else if (nested) extent = align4(nested.osize);
      else if (vector) extent = align4(4 + 4 * u32(buf, target));
      reach.push({ field: f.field, raw, target, extent, type });
      if (extent) end = Math.max(end, target + extent);
      continue;
    }
    if (target < rowOffset) {
      throw new Error(`gm-stars-append: row field ${f.field} points before its table (${target} < ${rowOffset})`);
    }
    if (target - rowOffset > MAX_BLOCK_BYTES) {
      throw new Error(`gm-stars-append: row field ${f.field} points outside the local block (${target})`);
    }
    let extent = 4;
    const length = belongsToString(buf, target);
    if (length !== null) extent = align4(4 + length + 1); // include the NUL terminator
    else {
      const nested = tableAt(buf, target);
      if (nested) extent = align4(nested.osize);
      else if (looksLikeVector(buf, target)) extent = align4(4 + 4 * u32(buf, target));
      else extent = 4;
    }
    reach.push({ field: f.field, raw, target, extent, type });
    end = Math.max(end, target + extent);
  }
  let span = align4(end - rowOffset);
  // A vtable that starts inside the block must be copied whole, or the clone
  // would carry a truncated field-offset table.
  const vtableRel = table.vtable - rowOffset;
  let vtableInside = false;
  if (vtableRel >= 0 && vtableRel < span) {
    span = align4(Math.max(span, vtableRel + table.vsize));
    vtableInside = true;
  }
  if (rowOffset + span > buf.length) {
    throw new Error('gm-stars-append: row block overruns the file');
  }
  return { table, span, reach, vtableInside, fieldTypes: types };
}

function belongsToString(buf, target) {
  if (target + 4 > buf.length) return null;
  const length = u32(buf, target);
  if (length > 4096) return null;
  if (target + 4 + length >= buf.length) return null;
  if (buf[target + 4 + length] !== 0) return null;
  for (let i = 0; i < length; i++) {
    const c = buf[target + 4 + i];
    if (c < 0x20 || c > 0x7e) return null;
  }
  return length;
}

function looksLikeVector(buf, target) {
  if (target + 4 > buf.length) return false;
  const count = u32(buf, target);
  if (!count || count > 4096) return false;
  if (target + 4 + count * 4 > buf.length) return false;
  for (let i = 0; i < count; i++) {
    const slot = target + 4 + i * 4;
    const rel = u32(buf, slot);
    if (!rel) continue;
    const elem = slot + rel;
    if (elem <= slot || elem + 4 > buf.length) return false;
  }
  return true;
}

// Every printable, NUL-terminated length-prefixed string in the file. Used to
// prove that no existing string changed and that only the clone added copies.
function scanStrings(buf) {
  const found = [];
  for (let p = 0; p + 5 <= buf.length; p += 4) {
    const length = u32(buf, p);
    if (length === 0 || length > 4096) continue;
    if (p + 4 + length >= buf.length) continue;
    if (buf[p + 4 + length] !== 0) continue;
    let ok = true;
    for (let i = 0; i < length; i++) {
      const c = buf[p + 4 + i];
      if (c < 0x20 || c > 0x7e) { ok = false; break; }
    }
    if (ok) found.push({ pos: p, length, value: buf.subarray(p + 4, p + 4 + length).toString('latin1') });
  }
  return found;
}

function appendRow(buf, options = {}) {
  const templateIndex = options.templateIndex === undefined ? 0 : options.templateIndex;
  const analysis = analyze(buf);
  const { vector } = analysis;
  if (!Number.isInteger(templateIndex) || templateIndex < 0 || templateIndex >= vector.count) {
    throw new Error('gm-stars-append: template row index out of range');
  }
  if (analysis.idField.widthBytes !== 2) {
    throw new Error('gm-stars-append: only a 2-byte identity field is supported by this writer');
  }
  const straddling = analysis.ambiguous.filter((entry) => entry.straddlesInsertionPoint);
  if (straddling.length) {
    throw new Error(
      `gm-stars-append: ambiguous reference at ${straddling[0].pos} straddles the insertion point ` +
      `(candidates: ${straddling[0].candidates.join(', ')}); refusing to shift a file where the field's type matters`,
    );
  }
  const newId = options.newId === undefined ? analysis.ids.max + 1 : options.newId;
  if (!Number.isInteger(newId) || newId < 0 || newId > 0xffff) {
    throw new Error('gm-stars-append: new id must be an integer in 0..65535');
  }
  if (analysis.rows.some((row) => row.id === newId)) {
    throw new Error('gm-stars-append: id ' + newId + ' already exists');
  }

  const template = analysis.rows[templateIndex];
  const rowsOfShape = analysis.rows.filter((row) => shapeKey(row.table) === shapeKey(template.table));
  const block = measureBlock(buf, template.offset, rowsOfShape);
  const blockLen = block.span;
  const vtableBytes = align4(block.table.vsize);
  const chunkSize = blockLen + (block.vtableInside ? 0 : vtableBytes);
  const delta = 4 + chunkSize;
  const insertAt = vector.insertAt;
  const chunkPos = insertAt + 4;
  const out = Buffer.alloc(buf.length + delta);

  // head: everything before the slot-array end, unchanged
  buf.copy(out, 0, 0, insertAt);
  // new count
  out.writeUInt32LE(vector.count + 1, vector.countOff);
  // every existing slot is a structural uoffset into the shifted tail
  for (let i = 0; i < vector.count; i++) {
    const slot = vector.slotsOff + i * 4;
    out.writeUInt32LE(u32(buf, slot) + delta, slot);
  }
  // tail: byte-identical, shifted
  buf.copy(out, insertAt + delta, insertAt, buf.length);
  // clone block (table bytes + every reachable local byte)
  buf.copy(out, chunkPos, template.offset, template.offset + blockLen);
  let vtableAt = null;
  if (!block.vtableInside) {
    vtableAt = chunkPos + blockLen;
    buf.copy(out, vtableAt, block.table.vtable, block.table.vtable + block.table.vsize);
    out.writeInt32LE(chunkPos - vtableAt, chunkPos);
  }
  // identity field, same width as the template
  const idField = fieldByIndex(block.table, ID_FIELD);
  out.writeUInt16LE(newId, chunkPos + idField.rel);
  // new slot
  out.writeUInt32LE(chunkPos - insertAt, insertAt);

  const report = verifyAppend(buf, out, {
    analysis, template, block, blockLen, chunkSize, chunkPos, delta, insertAt, vtableAt, newId,
  });
  report.schema = 'aurora-forge-gm-stars-append/v1';
  report.bytesBefore = buf.length;
  report.bytesAfter = out.length;
  report.sha256Before = analysis.sha256;
  report.sha256After = sha256(out);
  return { buffer: out, report };
}

function verifyAppend(before, after, ctx) {
  const { analysis, template, block, blockLen, chunkSize, chunkPos, delta, insertAt, vtableAt, newId } = ctx;
  const { vector } = analysis;
  const checks = {};

  // Independent reconstruction of the expected output.
  const expected = Buffer.concat([
    Buffer.from(before.subarray(0, insertAt)),
    Buffer.alloc(delta, 0),
    Buffer.from(before.subarray(insertAt)),
  ]);
  expected.writeUInt32LE(vector.count + 1, vector.countOff);
  for (let i = 0; i < vector.count; i++) {
    const slot = vector.slotsOff + i * 4;
    expected.writeUInt32LE(u32(before, slot) + delta, slot);
  }
  before.copy(expected, chunkPos, template.offset, template.offset + blockLen);
  if (vtableAt !== null) {
    before.copy(expected, vtableAt, block.table.vtable, block.table.vtable + block.table.vsize);
    expected.writeInt32LE(chunkPos - vtableAt, chunkPos);
  }
  expected.writeUInt16LE(newId, chunkPos + fieldByIndex(block.table, ID_FIELD).rel);
  expected.writeUInt32LE(chunkPos - insertAt, insertAt);
  if (expected.length !== after.length) throw new Error('gm-stars-append: verify length mismatch');
  let firstDiff = -1;
  for (let i = 0; i < expected.length; i++) {
    if (expected[i] !== after[i]) { firstDiff = i; break; }
  }
  if (firstDiff !== -1) {
    throw new Error(`gm-stars-append: output differs from the independently reconstructed expectation at ${firstDiff}`);
  }
  checks.byteExactReconstruction = true;

  // (e) tail byte-identical to the source tail.
  if (!after.subarray(insertAt + delta).equals(before.subarray(insertAt))) {
    throw new Error('gm-stars-append: bytes after the inserted chunk changed');
  }
  checks.tailByteIdentical = before.length - insertAt;
  // (e) head byte-identical except the count word and the rebased slot array.
  const head = before.subarray(0, insertAt);
  const outHead = after.subarray(0, insertAt);
  for (let i = 0; i < head.length; i++) {
    if (i >= vector.countOff) continue; // count word + slot array are checked above
    if (outHead[i] !== head[i]) throw new Error('gm-stars-append: head byte changed at ' + i);
  }
  checks.headByteIdenticalExceptCountAndSlots = vector.countOff;

  // (a) count +1 and structural slots.
  const afterVector = readVector(after, vector.offset);
  if (afterVector.count !== vector.count + 1) {
    throw new Error(`gm-stars-append: record count ${afterVector.count} !== ${vector.count + 1}`);
  }
  checks.countBefore = vector.count;
  checks.countAfter = afterVector.count;
  for (let i = 0; i < vector.count; i++) {
    const slot = vector.slotsOff + i * 4;
    if (u32(after, slot) !== u32(before, slot) + delta) {
      throw new Error('gm-stars-append: slot ' + i + ' was not rebased by delta');
    }
  }
  if (afterVector.targets[vector.count] !== chunkPos) {
    throw new Error('gm-stars-append: the new slot does not point at the clone');
  }
  checks.slotsRebased = vector.count;

  // (b) all pre-existing rows re-read with the same shape and field values.
  let comparedFields = 0;
  for (let i = 0; i < vector.count; i++) {
    const beforeTable = tableAt(before, vector.targets[i]);
    const afterTable = tableAt(after, vector.targets[i] + delta);
    if (!afterTable) throw new Error('gm-stars-append: row ' + i + ' no longer resolves as a table');
    if (afterTable.vtable !== beforeTable.vtable + delta) {
      throw new Error('gm-stars-append: row ' + i + ' vtable did not shift');
    }
    if (beforeTable.vsize !== afterTable.vsize || beforeTable.osize !== afterTable.osize) {
      throw new Error('gm-stars-append: row ' + i + ' shape changed');
    }
    for (const f of beforeTable.fields) {
      const g = fieldByIndex(afterTable, f.field);
      if (!g || g.size !== f.size) throw new Error('gm-stars-append: row ' + i + ' field ' + f.field + ' changed width');
      const a = readFieldValue(before, beforeTable, f);
      const b = readFieldValue(after, afterTable, g);
      if (a !== b) throw new Error(`gm-stars-append: row ${i} field ${f.field} changed (${a} -> ${b})`);
      comparedFields++;
    }
  }
  checks.preExistingRowsIdentical = vector.count;
  checks.preExistingFieldsCompared = comparedFields;

  // (c) every reference still resolves; table count grows by one.
  const walkBefore = collectRefs(before);
  const walkAfter = collectRefs(after);
  if (walkAfter.ambiguous.length !== walkBefore.ambiguous.length) {
    throw new Error('gm-stars-append: ambiguity count changed');
  }
  for (const entry of walkAfter.ambiguous) {
    if (entry.pos < chunkPos || entry.pos >= chunkPos + chunkSize + 4) {
      // must be a shifted copy of the original ambiguity
      const original = walkBefore.ambiguous.find((x) => x.pos + delta === entry.pos);
      if (!original) throw new Error('gm-stars-append: unexpected ambiguity at ' + entry.pos);
    }
  }
  for (const ref of walkAfter.refs) {
    const resolve = ref.kind === 'soff'
      ? ref.pos - after.readInt32LE(ref.pos)
      : ref.pos + after.readUInt32LE(ref.pos);
    if (resolve !== ref.target) throw new Error('gm-stars-append: unresolved ref at ' + ref.pos);
  }
  for (const slot of afterVector.targets) {
    if (slot < 0 || slot + 4 > after.length || !tableAt(after, slot)) {
      throw new Error('gm-stars-append: row slot ' + slot + ' does not resolve to a table');
    }
  }
  checks.referencesResolved = walkAfter.refs.length;
  checks.tablesBefore = walkBefore.tables.size;
  checks.tablesAfter = walkAfter.tables.size;
  if (walkAfter.tables.size !== walkBefore.tables.size + 1) {
    throw new Error('gm-stars-append: reachable table count did not grow by exactly one');
  }

  // clone re-read: same shape, same raw field bytes except the identity field
  const clone = tableAt(after, chunkPos);
  if (!clone) throw new Error('gm-stars-append: clone is not a table');
  if (clone.vsize !== block.table.vsize || clone.osize !== block.table.osize) {
    throw new Error('gm-stars-append: clone shape differs from the template');
  }
  let cloneFieldDiffs = 0;
  for (const f of block.table.fields) {
    const g = fieldByIndex(clone, f.field);
    if (!g || g.size !== f.size) throw new Error('gm-stars-append: clone field ' + f.field + ' changed width');
    const beforeValue = readFieldValue(before, block.table, f);
    const afterValue = readFieldValue(after, clone, g);
    if (f.field === ID_FIELD) {
      if (afterValue !== newId) throw new Error('gm-stars-append: clone identity is not ' + newId);
    } else if (beforeValue !== afterValue) {
      cloneFieldDiffs++;
      throw new Error(`gm-stars-append: clone field ${f.field} was rewritten (${beforeValue} -> ${afterValue})`);
    }
  }
  checks.cloneShape = `${clone.vsize}/${clone.osize}`;
  checks.cloneFieldsIdenticalToTemplate = cloneFieldDiffs === 0;
  checks.cloneIdentity = newId;
  checks.cloneBlockBytes = blockLen;
  checks.cloneBlockOffset = chunkPos;
  // Every pointer-typed field of the clone must resolve inside the copied
  // block; that is what makes the verbatim copy position-invariant.
  let containedPointers = 0;
  for (const reach of block.reach) {
    if (!reach.extent) continue;
    const g = fieldByIndex(clone, reach.field);
    const target = g.at + u32(after, g.at);
    if (target < chunkPos || target >= chunkPos + chunkSize) {
      throw new Error(`gm-stars-append: clone field ${reach.field} resolves outside the copied block`);
    }
    if (reach.extent > 4) {
      const templateLength = belongsToString(before, reach.target);
      const cloneLength = belongsToString(after, target);
      if (templateLength !== cloneLength) {
        throw new Error(`gm-stars-append: clone field ${reach.field} string length changed`);
      }
      if (templateLength !== null) {
        const a = before.subarray(reach.target + 4, reach.target + 4 + templateLength).toString('latin1');
        const b = after.subarray(target + 4, target + 4 + cloneLength).toString('latin1');
        if (a !== b) throw new Error(`gm-stars-append: clone field ${reach.field} string changed`);
      }
    }
    containedPointers++;
  }
  checks.cloneReferencedObjectsInsideBlock = containedPointers;

  // (d) strings: every pre-existing string is identical at +delta, and the only
  // additional strings live inside the cloned block.
  const stringsBefore = scanStrings(before);
  const stringsAfter = scanStrings(after);
  const afterByPos = new Map(stringsAfter.map((s) => [s.pos, s]));
  let shiftedStrings = 0;
  for (const s of stringsBefore) {
    const moved = afterByPos.get(s.pos + delta);
    if (!moved || moved.length !== s.length || moved.value !== s.value) {
      throw new Error('gm-stars-append: string at ' + s.pos + ' did not survive the shift intact');
    }
    shiftedStrings++;
  }
  const chunkStrings = stringsAfter.filter((s) => s.pos >= chunkPos && s.pos < chunkPos + chunkSize);
  const beforePositions = new Set(stringsBefore.map((s) => s.pos + delta));
  let extraStrings = 0;
  for (const s of stringsAfter) {
    if (beforePositions.has(s.pos)) continue;
    if (s.pos < chunkPos || s.pos >= chunkPos + chunkSize) {
      throw new Error('gm-stars-append: unexpected new string at ' + s.pos + ' outside the cloned block');
    }
    extraStrings++;
  }
  if (extraStrings !== chunkStrings.length) {
    throw new Error('gm-stars-append: cloned-block string accounting does not add up');
  }
  checks.stringsBefore = stringsBefore.length;
  checks.stringsShifted = shiftedStrings;
  checks.stringsInCloneBlock = extraStrings;
  checks.cloneStringValues = chunkStrings.map((s) => s.value);

  // the ambiguous field must still read the same way after the write
  const ambiguity = analysis.ambiguous.map((entry) => {
    const movedPos = entry.pos + delta;
    const movedTarget = entry.target + delta;
    const movedTable = tableAt(after, (entry.ownerRowIndex === null
      ? 0
      : afterVector.targets[entry.ownerRowIndex]));
    const movedField = movedTable && movedTable.fields.find((f) => f.at === movedPos);
    if (!movedField) throw new Error('gm-stars-append: ambiguous field disappeared after the write');
    const movedRead = describeTarget(after, movedTable, movedField);
    if (u32(after, movedPos) !== u32(before, entry.pos)) {
      throw new Error('gm-stars-append: ambiguous field value changed');
    }
    if (entry.resolution === 'string') {
      const length = u32(after, movedTarget);
      const text = after.subarray(movedTarget + 4, movedTarget + 4 + length).toString('latin1');
      if (text !== entry.stringReading) {
        throw new Error('gm-stars-append: string reading of the ambiguous field changed');
      }
    }
    return {
      posBefore: entry.pos,
      posAfter: movedPos,
      targetBefore: entry.target,
      targetAfter: movedTarget,
      resolution: entry.resolution,
      reReadKind: movedRead.kind,
      reReadString: entry.stringReading,
    };
  });
  checks.ambiguousFieldsReRead = ambiguity;

  return {
    checks,
    vector: { offset: vector.offset, countBefore: vector.count, countAfter: afterVector.count, insertAt },
    identity: { field: ID_FIELD, widthBytes: analysis.idField.widthBytes, newId, existing: analysis.ids },
    templateRow: {
      index: ctx.template.index,
      offset: ctx.template.offset,
      id: ctx.template.id,
      shape: `${block.table.vsize}/${block.table.osize}`,
      blockBytes: blockLen,
      vtableInsideBlock: block.vtableInside,
      fieldTypes: Object.fromEntries(block.fieldTypes),
      reach: block.reach,
    },
    chunk: { offset: chunkPos, size: chunkSize, delta, vtableAt, vtableBytes: block.vtableInside ? 0 : align4(block.table.vsize) },
    ambiguity,
  };
}

// Read-only identity profile. Used to answer "can this table use the same
// append path?" for the other two field-only Modes tables. It reports every
// root-level record vector with its row count and identity width, so a file
// without a single obvious record vector is visible instead of guessed.
function profileTable(buf) {
  const header = readHeader(buf);
  const vectors = [];
  for (const f of header.rootTable.fields) {
    if (f.size !== 4) continue;
    const d = describeTarget(buf, header.rootTable, f);
    if (d.kind !== 'vector') continue;
    const v = readVector(buf, d.target);
    const ids = [];
    const widths = {};
    const shapes = {};
    for (const offset of v.targets) {
      const table = tableAt(buf, offset);
      if (!table) continue;
      const f0 = fieldByIndex(table, ID_FIELD);
      if (!f0) continue;
      widths[f0.size] = (widths[f0.size] || 0) + 1;
      ids.push(readFieldValue(buf, table, f0));
      const key = shapeKey(table);
      shapes[key] = (shapes[key] || 0) + 1;
    }
    vectors.push({
      rootField: f.field,
      offset: d.target,
      insertAt: v.slotsOff + v.count * 4,
      count: v.count,
      rowTables: v.targets.filter((x) => tableAt(buf, x)).length,
      identityWidths: widths,
      ids: ids.length
        ? { count: ids.length, unique: new Set(ids).size, min: Math.min(...ids), max: Math.max(...ids), sample: ids.slice(0, 8) }
        : null,
      shapes,
    });
  }
  return { ident: header.ident, bytes: buf.length, sha256: sha256(buf), rootVectors: vectors };
}

function main(argv) {
  const [input, output, ...rest] = argv;
  if (!input || !output) {
    console.error('usage: node gm-stars-append.js <input.jsfb> <output.jsfb> [--id N] [--template I] [--profile]');
    return 2;
  }
  const resolvedIn = path.resolve(input);
  const resolvedOut = path.resolve(output);
  if (resolvedIn === resolvedOut) {
    console.error('gm-stars-append: refusing to overwrite the input file in place');
    return 2;
  }
  const buf = fs.readFileSync(resolvedIn);
  if (rest.includes('--profile')) {
    console.log(JSON.stringify(profileTable(buf), null, 2));
    return 0;
  }
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--id') opts.newId = Number(rest[++i]);
    else if (rest[i] === '--template') opts.templateIndex = Number(rest[++i]);
  }
  const { buffer, report } = appendRow(buf, opts);
  fs.writeFileSync(resolvedOut, buffer);
  if (sha256(fs.readFileSync(resolvedIn)) !== report.sha256Before) {
    console.error('gm-stars-append: input file changed while writing');
    return 3;
  }
  report.input = resolvedIn;
  report.output = resolvedOut;
  console.log(JSON.stringify(report, null, 2));
  return 0;
}

module.exports = { analyze, appendRow, profileTable, measureBlock, scanStrings, locateRecordVector };

if (require.main === module) {
  process.exit(main(process.argv.slice(2)));
}
