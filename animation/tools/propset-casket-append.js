'use strict';

// Aurora-owned, schema-declared append writer for the 156-byte CASKET props set
// (`Environment/PropsSet/PropsSet_Gameplay_Casket.jsfb`, and its identical-shape
// sibling `PropsSet_Casket.jsfb`).
//
// WHY A DEDICATED WRITER
// ----------------------
// The generic duplicator refuses these files with
//
//     ambiguous reference at 20 (candidates: vector, string)
//
// Offset 20 is root field 0 of the `Prop` root table. Its uoffset (8) lands on
// 28, whose bytes are
//
//     01 00 00 00 | 20 00 00 00        count = 1, slot0 = +32 -> 64
//
// As a FlatBuffers vector that is one row pointer. As a length-prefixed string
// it is a one-character string " " (0x20 at 32, NUL at 33). Both parses are
// byte-valid, so the bytes alone cannot decide; the decision has to come from
// the schema. This module therefore declares the schema explicitly, proves the
// declaration against the tracked Prop corpus in its test, and then fails
// closed unless the row-vector reading is fully consistent.
//
//     table Prop    { rows: [PropRow]; tail: uint }     // identifier "Prop"
//     table PropRow { id: uint; ... }                   // field 0 = identity
//
// Evidence that root field 0 is a vector<PropRow> and not a string:
//   * all 81 `PropsSet_*.jsfb` files reachable in this repo (skeleton, load-order
//     audit tree, v116 decode extracts, imported Tribute probes) share ident
//     "Prop" and root vsize 8 / osize 12 with field 0 at rel 4 and field 1 at
//     rel 8; wherever field 0 resolves it resolves to a row vector (empty
//     vectors included). The test pins the 20 files in the two tracked trees;
//   * no tracked Prop file contains a FlatBuffers string at all, so the "string"
//     candidate has no support in the schema;
//   * the string reading needs count == 1 plus a printable low byte and a zero
//     second byte in slot 0 - a generic collision class, not a property of this
//     table. `PropsSet_Ambulance.jsfb` has the same field at the same offset
//     with slot0 = 24 and reads as a vector only;
//   * the element at 64 is a well-formed Prop row whose 7 fields resolve inside
//     the file and whose sub-tables terminate exactly at EOF; the string reading
//     would orphan that entire graph.
//
// The ambiguity is NOT resolved by disabling a guard. The row-vector reading is
// accepted only when every slot resolves forward to a table (see
// resolveRowVector) and the post-write re-walk re-verifies every reachable
// table, vector and string (see inspectPropSet + verifyAppend).
//
// EDIT STRATEGY
// -------------
// Insert 4 bytes for a new slot at the end of the row vector, then a chunk that
// holds the cloned row and its (copied) vtable, i.e. the file tail shifts by
// `delta = 4 + chunk`. The shifted tail is copied verbatim: no byte inside it is
// rewritten, so every offset internal to it keeps its relative value and the
// game's own row graph stays byte-identical (PropsSet_17.jsfb already ships rows
// whose vtable sits after the row, so the negative soff produced here is not
// novel). Only two kinds of bytes outside the chunk may change:
//   * the vector count;
//   * the existing row-vector slot, which must move with its target.
// A reference that would need any other repair makes the writer refuse.
//
// The one field that keeps a raw value across the shift is root field 1, the
// u32 scalar tail field. It is safe to leave alone only because it is a scalar
// in every tracked Prop file (tested), so its raw value is never a pointer into
// the moved region.
//
// SCOPE: structural only. Nothing here proves game or runtime acceptance.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const fb = require('./jsfb-append-lib');
const { describeTarget } = require('./jsfb-clone-append');

const SCHEMA = 'aurora-forge/propset-casket-append/v1';

// Declared schema. Changing any of this requires re-running the corpus test.
const DECLARED = Object.freeze({
  identifier: 'Prop',
  rootVSize: 8,
  rootOSize: 12,
  rootRowVectorField: 0,
  rootTailField: 1,
  identityField: 0,
  identityWidths: Object.freeze([1, 2, 4]),
});

const LIMITATIONS = Object.freeze([
  'Structural verification only: this proves the table graph re-reads with one more row; it does not prove game, loader or runtime acceptance.',
  'The cloned row shares its child tables (scale, prop data) with the template; they are re-based onto the shifted existing targets, not duplicated.',
  'Field 0 is treated as the row identity by convention, matching the generic duplicator and environment-tables.test.js. Tracked propsets such as PropsSet_17.jsfb contain two rows sharing field 0, so a unique identity is not proven by the corpus.',
  'The human meaning of each PropRow field (identity, name hash, placement, flags) is not established here; numeric bytes remain authoritative.',
]);

function fail(message) {
  throw new Error('propset-casket-append: ' + message);
}

function align4(value) {
  return (value + 3) & ~3;
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

function readScalar(buffer, at, width) {
  if (width === 1) return buffer.readUInt8(at);
  if (width === 2) return buffer.readUInt16LE(at);
  if (width === 4) return buffer.readUInt32LE(at);
  fail('unsupported scalar width ' + width + ' at ' + at);
}

function writeScalar(buffer, at, width, value) {
  if (width === 1) buffer.writeUInt8(value & 0xff, at);
  else if (width === 2) buffer.writeUInt16LE(value & 0xffff, at);
  else if (width === 4) buffer.writeUInt32LE(value >>> 0, at);
  else fail('unsupported scalar width ' + width + ' at ' + at);
}

// Same rule the generic duplicator uses for "this could also be a string", kept
// here only to *report* the collision that blocks the generic writer.
function stringCandidate(buffer, target) {
  if (!Number.isInteger(target) || target <= 0 || target + 4 > buffer.length) return null;
  const length = buffer.readUInt32LE(target);
  if (length === 0 || length >= 65536) return null;
  if (target + 4 + length >= buffer.length) return null;
  if (buffer[target + 4 + length] !== 0) return null;
  for (let index = 0; index < length; index += 1) {
    const code = buffer[target + 4 + index];
    if (code < 0x20 || code > 0x7e) return null;
  }
  return { length, text: buffer.subarray(target + 4, target + 4 + length).toString('latin1') };
}

// Resolve root field 0 as the declared vector<PropRow>.
//
// This is the replacement for the ambiguous byte test, and it is deliberately
// narrower than "describeTarget says vector": the reading is accepted only when
// the count is consistent with the file and *every* slot resolves forward to a
// real table. A one-character string can never satisfy that, so the string
// reading is excluded by construction rather than by preference.
function resolveRowVector(buffer, rootField) {
  const raw = buffer.readUInt32LE(rootField.at);
  if (raw === 0) fail('root field ' + DECLARED.rootRowVectorField + ' at ' + rootField.at + ' is absent');
  const target = rootField.at + raw;
  if (target <= rootField.at || target + 4 > buffer.length) {
    fail('root field ' + DECLARED.rootRowVectorField + ' at ' + rootField.at + ' does not resolve forward inside the file');
  }
  const count = buffer.readUInt32LE(target);
  if (target + 4 + count * 4 > buffer.length) {
    fail('root row vector at ' + target + ' claims ' + count + ' slots but overruns the file');
  }
  const slots = [];
  for (let index = 0; index < count; index += 1) {
    const slotPos = target + 4 + index * 4;
    const rel = buffer.readUInt32LE(slotPos);
    if (rel === 0) fail('root row vector slot ' + index + ' is null; the element shape cannot be established');
    const element = slotPos + rel;
    if (element <= slotPos || element + 4 > buffer.length) {
      fail('root row vector slot ' + index + ' at ' + slotPos + ' does not resolve forward inside the file');
    }
    if (!fb.tableAt(buffer, element)) {
      fail('root row vector slot ' + index + ' at ' + slotPos + ' points at ' + element + ', which is not a table');
    }
    slots.push({ index, slotPos, rel, element });
  }
  return {
    offset: target,
    count,
    countOff: target,
    slotsOff: target + 4,
    elements: slots.map((entry) => entry.element),
    slotPositions: slots.map((entry) => entry.slotPos),
    slots,
    stringCandidate: stringCandidate(buffer, target),
  };
}

// Full structural re-read. Every reachable table is walked; the only field with
// a declared interpretation is root field 0. Anything else that reads as more
// than one kind is refused instead of guessed.
function inspectPropSet(input) {
  const buffer = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const header = fb.readHeader(buffer, DECLARED.identifier);
  const rootTable = fb.tableAt(buffer, header.root);
  if (!rootTable) fail('root offset ' + header.root + ' is not a table');
  if (rootTable.vsize !== DECLARED.rootVSize || rootTable.osize !== DECLARED.rootOSize) {
    fail('root table shape is vsize=' + rootTable.vsize + '/osize=' + rootTable.osize +
      '; the declared Prop root is vsize=' + DECLARED.rootVSize + '/osize=' + DECLARED.rootOSize);
  }
  const rowField = fb.fieldByIndex(rootTable, DECLARED.rootRowVectorField);
  if (!rowField || rowField.size !== 4) fail('root field ' + DECLARED.rootRowVectorField + ' is missing or not 4 bytes wide');
  const tailField = fb.fieldByIndex(rootTable, DECLARED.rootTailField);
  if (!tailField || tailField.size !== 4) fail('root field ' + DECLARED.rootTailField + ' is missing or not 4 bytes wide');

  const vector = resolveRowVector(buffer, rowField);

  const graph = {
    tables: [],
    vectors: [],
    strings: [],
    refs: [],
    fields: [],
    ambiguous: [],
  };
  const seenTables = new Set();
  const seenVectors = new Set();
  const queue = [{ offset: header.root, table: rootTable }];

  while (queue.length) {
    const { offset, table } = queue.shift();
    if (seenTables.has(offset)) continue;
    seenTables.add(offset);
    graph.tables.push({ offset, objectBytes: table.osize, vtableBytes: table.vsize });
    graph.refs.push({ pos: offset, target: table.vtable, kind: 'soff' });

    for (const field of table.fields) {
      if (field.size !== 4) continue;
      const isDeclaredRowVector = offset === header.root && field.field === DECLARED.rootRowVectorField;
      const description = isDeclaredRowVector
        ? { kind: 'vector', target: vector.offset }
        : describeTarget(buffer, table, field);
      if (description.kind === 'ambiguous') {
        graph.ambiguous.push({ owner: offset, field: field.field, pos: field.at, candidates: description.candidates });
        fail('field ' + field.field + ' of the table at ' + offset + ' (offset ' + field.at + ') is ambiguous (' +
          description.candidates.join(', ') + ') and is outside the declared schema');
      }
      graph.fields.push({ owner: offset, field: field.field, at: field.at, kind: description.kind, target: description.target });
      if (description.kind === 'scalar') continue;
      graph.refs.push({ pos: field.at, target: description.target, kind: 'uoffset' });
      if (description.kind === 'string') {
        graph.strings.push({ owner: offset, field: field.field, offset: description.target, text: stringCandidate(buffer, description.target) });
        continue;
      }
      if (description.kind === 'table') {
        queue.push({ offset: description.target, table: fb.tableAt(buffer, description.target) });
        continue;
      }
      // vector
      if (seenVectors.has(description.target)) continue;
      seenVectors.add(description.target);
      const info = fb.readVector(buffer, description.target);
      graph.vectors.push({ offset: description.target, count: info.count, countOff: info.countOff, slotsOff: info.slotsOff, elements: info.tables });
      for (let index = 0; index < info.count; index += 1) {
        const slotPos = info.slotsOff + index * 4;
        const element = info.tables[index];
        if (element === null) continue;
        graph.refs.push({ pos: slotPos, target: element, kind: 'uoffset' });
        if (fb.tableAt(buffer, element)) queue.push({ offset: element, table: fb.tableAt(buffer, element) });
      }
    }
  }

  const rows = vector.elements.map((tableOffset, index) => {
    const resolved = fb.tableAt(buffer, tableOffset);
    const idField = fb.fieldByIndex(resolved, DECLARED.identityField);
    if (!idField || !DECLARED.identityWidths.includes(idField.size)) {
      fail('row ' + index + ' at ' + tableOffset + ' has no usable ' + DECLARED.identityWidths.join('/') + '-byte identity field');
    }
    return {
      index,
      offset: tableOffset,
      resolved,
      idField,
      identity: { width: idField.size, value: readScalar(buffer, idField.at, idField.size) },
    };
  });

  return {
    buffer,
    header,
    rootTable,
    rowField,
    vector,
    rows,
    graph,
    bytes: buffer.length,
  };
}

function nextIdentity(rows) {
  const used = new Set(rows.map((row) => row.identity.value));
  let candidate = rows.length ? Math.max(...used) + 1 : 1;
  while (used.has(candidate)) candidate += 1;
  return candidate;
}

// Which references may change when the tail moves by `delta`?
//   * both ends kept, or both ends shifted -> relative distance is preserved and
//     the bytes must NOT be rewritten;
//   * kept pointer, shifted target -> only a row-vector slot may do that, and it
//     must be re-based;
//   * shifted pointer, kept target -> would break, refuse.
function planShift(inspection, insertAt) {
  const slotPositions = new Set(inspection.vector.slotPositions);
  const rebase = [];
  for (const ref of inspection.graph.refs) {
    const posMoves = ref.pos >= insertAt;
    const targetMoves = ref.target >= insertAt;
    if (posMoves === targetMoves) continue;
    if (!posMoves && targetMoves) {
      if (!slotPositions.has(ref.pos)) {
        fail('the ' + ref.kind + ' reference at ' + ref.pos + ' points into the shifted tail but is not a row-vector slot; refusing this layout');
      }
      rebase.push(ref);
      continue;
    }
    fail('the ' + ref.kind + ' reference at ' + ref.pos + ' points back into the kept head from the shifted tail; refusing this layout');
  }
  return rebase;
}

function appendPropRow(input, options = {}) {
  const sourcePath = Buffer.isBuffer(input) ? null : path.resolve(String(input));
  const buffer = Buffer.isBuffer(input) ? input : fs.readFileSync(sourcePath);
  const before = inspectPropSet(buffer);

  if (before.vector.count < 1) {
    fail('the props set has no row to clone (' + before.vector.count + ' rows)');
  }
  const templateIndex = options.templateIndex === undefined || options.templateIndex === null
    ? before.vector.count - 1
    : Number(options.templateIndex);
  if (!Number.isInteger(templateIndex) || templateIndex < 0 || templateIndex >= before.vector.count) {
    fail('template index ' + templateIndex + ' is outside the ' + before.vector.count + '-row vector');
  }
  const template = before.rows[templateIndex];
  const width = template.identity.width;
  const cap = width === 1 ? 0xff : width === 2 ? 0xffff : 0xffffffff;

  let newId;
  if (options.newId === undefined || options.newId === null || options.newId === 'auto') {
    newId = nextIdentity(before.rows);
  } else {
    newId = Number(options.newId);
  }
  if (!Number.isInteger(newId) || newId < 0) fail('newId must be a non-negative integer');
  if (newId > cap) fail('newId ' + newId + ' does not fit in the ' + width + '-byte identity field');
  const clash = before.rows.find((row) => row.identity.width === width && row.identity.value === newId);
  if (clash) fail('identity ' + newId + ' already exists at row ' + clash.index);

  // Clone geometry: row object first, then a copy of its vtable, as the generic
  // appendClone does, so the same layout family is reused.
  const objectBytes = template.resolved.osize;
  const vtableBytes = template.resolved.vsize;
  const rowBytes = align4(objectBytes);
  const vtablePadded = align4(vtableBytes);
  const chunkSize = rowBytes + vtablePadded;
  const insertAt = before.vector.slotsOff + before.vector.count * 4;
  const delta = 4 + chunkSize;

  const rebase = planShift(before, insertAt);

  const spliced = fb.spliceAppendAt(buffer, before.vector, chunkSize, []);
  const out = spliced.buffer;
  if (spliced.insertAt !== insertAt || spliced.delta !== delta) {
    fail('internal splice geometry mismatch (insertAt ' + spliced.insertAt + '/' + insertAt + ', delta ' + spliced.delta + '/' + delta + ')');
  }
  const rowAt = spliced.chunkPos;
  const vtableAt = rowAt + rowBytes;

  out.writeUInt32LE(rowAt - spliced.newSlotPos, spliced.newSlotPos);
  buffer.copy(out, rowAt, template.offset, template.offset + objectBytes);
  buffer.copy(out, vtableAt, template.resolved.vtable, template.resolved.vtable + vtableBytes);
  out.writeInt32LE(rowAt - vtableAt, rowAt);

  const templatePointers = [];
  for (const field of template.resolved.fields) {
    if (field.size !== 4) continue;
    const description = describeTarget(buffer, template.resolved, field);
    if (description.kind === 'ambiguous') {
      fail('template row field ' + field.field + ' is ambiguous; refusing to clone it');
    }
    if (description.kind === 'scalar') continue;
    templatePointers.push({ field: field.field, rel: field.rel, kind: description.kind, target: description.target });
    out.writeUInt32LE(description.target + delta - (rowAt + field.rel), rowAt + field.rel);
  }
  writeScalar(out, rowAt + template.idField.rel, width, newId);

  for (const ref of rebase) out.writeUInt32LE(ref.target + delta - ref.pos, ref.pos);

  const verification = verifyAppend(before, buffer, out, {
    delta,
    insertAt,
    template,
    templatePointers,
    newId,
    width,
    rowAt,
    vtableAt,
  });

  return {
    buffer: out,
    report: {
      schema: SCHEMA,
      identifier: before.header.ident,
      bytesBefore: before.bytes,
      bytesAfter: out.length,
      bytesDelta: delta,
      sha256Before: sha256(buffer),
      sha256After: sha256(out),
      countBefore: before.vector.count,
      countAfter: before.vector.count + 1,
      vector: {
        offset: before.vector.offset,
        countOffset: before.vector.countOff,
        slotsOffset: before.vector.slotsOff,
        insertedAt: insertAt,
      },
      chunk: { rowAt, vtableAt, objectBytes, vtableBytes, chunkSize },
      template: {
        index: templateIndex,
        offset: template.offset,
        identity: template.identity.value,
        objectBytes,
        vtableBytes,
        pointers: templatePointers.map((entry) => ({ field: entry.field, kind: entry.kind, targetBefore: entry.target, targetAfter: entry.target + delta })),
      },
      appended: {
        index: before.vector.count,
        offset: rowAt,
        identity: newId,
        identityWidth: width,
        vtableSoff: rowAt - vtableAt,
      },
      rootField0: {
        fieldAt: before.rowField.at,
        raw: buffer.readUInt32LE(before.rowField.at),
        vectorOffset: before.vector.offset,
        count: before.vector.count,
        slots: before.vector.elements,
        genericWriterVerdict: 'ambiguous (vector, string)',
        declaredReading: 'vector<PropRow>',
        stringCollision: before.vector.stringCandidate,
        whyStringIsRejected: [
          'every slot resolves forward to a well-formed Prop row table',
          'no tracked Prop file contains a string, and the string reading would orphan the entire 92-byte row graph',
          'the same field at the same offset in PropsSet_Ambulance.jsfb resolves to a vector only',
        ],
      },
      verification,
      limitations: LIMITATIONS.slice(),
    },
  };
}

function verifyAppend(before, beforeBuffer, out, context) {
  const { delta, insertAt, template, templatePointers, newId, width, rowAt } = context;
  const countOff = before.vector.countOff;

  if (out.length !== before.bytes + delta) {
    fail('output length ' + out.length + ' is not ' + (before.bytes + delta));
  }
  if (!out.subarray(0, countOff).equals(beforeBuffer.subarray(0, countOff))) {
    fail('bytes before the row-vector count changed');
  }
  if (out.readUInt32LE(countOff) !== before.vector.count + 1) {
    fail('row-vector count is ' + out.readUInt32LE(countOff) + ', expected ' + (before.vector.count + 1));
  }
  // Bytes between the count and the insertion point must be untouched except
  // for the old slots that move with their targets; the byte accounting at the
  // end of this function proves that fully, so only the non-slot span is
  // asserted here.
  const oldSlots = new Set(before.vector.slotPositions);
  const untouchedSpan = Buffer.from(beforeBuffer.subarray(countOff + 4, insertAt));
  for (const slotPos of oldSlots) {
    if (slotPos >= insertAt) continue;
    untouchedSpan.fill(0, slotPos - (countOff + 4), slotPos - (countOff + 4) + 4);
  }
  const seenSpan = Buffer.from(out.subarray(countOff + 4, insertAt));
  for (const slotPos of oldSlots) {
    if (slotPos >= insertAt) continue;
    seenSpan.fill(0, slotPos - (countOff + 4), slotPos - (countOff + 4) + 4);
  }
  if (!seenSpan.equals(untouchedSpan)) fail('non-slot bytes between the row-vector count and the insertion point changed');
  // The strongest preservation statement available: the whole shifted region is
  // a verbatim copy, so no reference inside it was rewritten.
  if (!out.subarray(insertAt + delta).equals(beforeBuffer.subarray(insertAt))) {
    fail('the shifted region is not byte-identical to the original tail');
  }

  const after = inspectPropSet(out);
  if (after.header.root !== before.header.root) fail('root offset changed');
  if (after.header.ident !== before.header.ident) fail('identifier changed');
  if (after.vector.count !== before.vector.count + 1) {
    fail('re-read found ' + after.vector.count + ' rows, expected ' + (before.vector.count + 1));
  }

  // Existing rows: same table bytes, same vtable bytes, same identity, moved by delta.
  let existingRowsIdentical = 0;
  for (let index = 0; index < before.vector.count; index += 1) {
    const oldRow = before.rows[index];
    const newRow = after.rows[index];
    if (!newRow) fail('re-read lost row ' + index);
    if (newRow.offset !== oldRow.offset + delta) {
      fail('row ' + index + ' moved to ' + newRow.offset + ', expected ' + (oldRow.offset + delta));
    }
    if (!out.subarray(newRow.offset + 4, newRow.offset + newRow.resolved.osize)
      .equals(beforeBuffer.subarray(oldRow.offset + 4, oldRow.offset + oldRow.resolved.osize))) {
      fail('row ' + index + ' object bytes changed');
    }
    if (!out.subarray(newRow.resolved.vtable, newRow.resolved.vtable + newRow.resolved.vsize)
      .equals(beforeBuffer.subarray(oldRow.resolved.vtable, oldRow.resolved.vtable + oldRow.resolved.vsize))) {
      fail('row ' + index + ' vtable bytes changed');
    }
    if (newRow.identity.value !== oldRow.identity.value || newRow.identity.width !== oldRow.identity.width) {
      fail('row ' + index + ' identity changed');
    }
    existingRowsIdentical += 1;
  }

  // Appended row: same shape as the template, only the identity and the
  // re-based pointers may differ.
  const appended = after.rows[before.vector.count];
  if (!appended) fail('re-read could not resolve the appended row');
  if (appended.offset !== rowAt) fail('appended row is at ' + appended.offset + ', expected ' + rowAt);
  if (appended.resolved.osize !== template.resolved.osize
    || appended.resolved.vsize !== template.resolved.vsize
    || appended.resolved.fields.length !== template.resolved.fields.length) {
    fail('appended row shape differs from the template');
  }
  if (appended.identity.value !== newId || appended.identity.width !== width) {
    fail('appended row identity is ' + appended.identity.value + '/' + appended.identity.width +
      ', expected ' + newId + '/' + width);
  }
  const pointerFields = new Set(templatePointers.map((entry) => entry.field));
  for (const field of template.resolved.fields) {
    const mirror = fb.fieldByIndex(appended.resolved, field.field);
    if (!mirror || mirror.rel !== field.rel || mirror.size !== field.size) {
      fail('appended row field ' + field.field + ' changed shape');
    }
    if (field.field === DECLARED.identityField) continue;
    if (pointerFields.has(field.field)) {
      const pointer = templatePointers.find((entry) => entry.field === field.field);
      const description = describeTarget(out, appended.resolved, mirror);
      if (description.kind !== pointer.kind || description.target !== pointer.target + delta) {
        fail('appended row field ' + field.field + ' resolves to ' + description.kind + '@' + description.target +
          ', expected ' + pointer.kind + '@' + (pointer.target + delta));
      }
      continue;
    }
    if (!out.subarray(mirror.at, mirror.at + mirror.size).equals(beforeBuffer.subarray(field.at, field.at + field.size))) {
      fail('appended row field ' + field.field + ' does not match the template');
    }
  }

  // Every reachable table survives exactly once.
  if (after.graph.tables.length !== before.graph.tables.length + 1) {
    fail('re-read found ' + after.graph.tables.length + ' reachable tables, expected ' + (before.graph.tables.length + 1));
  }
  const afterTables = new Set(after.graph.tables.map((entry) => entry.offset));
  for (const table of before.graph.tables) {
    const mapped = table.offset >= insertAt ? table.offset + delta : table.offset;
    if (!afterTables.has(mapped)) fail('table ' + table.offset + ' is missing at ' + mapped);
    const expected = beforeBuffer.subarray(table.offset, table.offset + table.objectBytes);
    if (!out.subarray(mapped, mapped + table.objectBytes).equals(expected)) {
      fail('table ' + table.offset + ' object bytes changed at ' + mapped);
    }
  }
  if (!afterTables.has(rowAt)) fail('the appended row is not reachable');

  // Every 4-byte field keeps its classification and its (shifted) target.
  for (const field of before.graph.fields) {
    const ownerMapped = field.owner >= insertAt ? field.owner + delta : field.owner;
    const at = field.at >= insertAt ? field.at + delta : field.at;
    const target = field.target >= insertAt ? field.target + delta : field.target;
    const match = after.graph.fields.find((entry) => entry.owner === ownerMapped && entry.field === field.field);
    if (!match) fail('field ' + field.field + ' of table ' + ownerMapped + ' disappeared');
    if (match.kind !== field.kind) {
      fail('field ' + field.field + ' of table ' + ownerMapped + ' changed class ' + field.kind + ' -> ' + match.kind);
    }
    if (match.at !== at) fail('field ' + field.field + ' of table ' + ownerMapped + ' moved to ' + match.at + ', expected ' + at);
    if (field.kind === 'scalar') continue; // scalar raw bytes are covered by the table-byte check above
    if (match.target !== target) {
      fail('field ' + field.field + ' of table ' + ownerMapped + ' now resolves to ' + match.target + ', expected ' + target);
    }
  }

  // Vectors: same inventory (mapped), same counts, same elements.
  if (after.graph.vectors.length !== before.graph.vectors.length) {
    fail('re-read found ' + after.graph.vectors.length + ' vectors, expected ' + before.graph.vectors.length);
  }
  for (const vector of before.graph.vectors) {
    const mapped = vector.offset >= insertAt ? vector.offset + delta : vector.offset;
    const match = after.graph.vectors.find((entry) => entry.offset === mapped);
    if (!match) fail('vector ' + vector.offset + ' is missing at ' + mapped);
    const expectedCount = vector.offset === before.vector.offset ? vector.count + 1 : vector.count;
    if (match.count !== expectedCount) {
      fail('vector ' + vector.offset + ' has ' + match.count + ' elements, expected ' + expectedCount);
    }
    for (let index = 0; index < vector.count; index += 1) {
      const want = vector.elements[index] === null ? null : vector.elements[index] + delta;
      if (match.elements[index] !== want) {
        fail('vector ' + vector.offset + ' element ' + index + ' is ' + match.elements[index] + ', expected ' + want);
      }
    }
  }

  // Strings: identical inventory (none in this family), each one still valid.
  if (after.graph.strings.length !== before.graph.strings.length) {
    fail('re-read found ' + after.graph.strings.length + ' strings, expected ' + before.graph.strings.length);
  }
  for (let index = 0; index < before.graph.strings.length; index += 1) {
    const oldString = before.graph.strings[index];
    const newString = after.graph.strings[index];
    const mapped = oldString.offset >= insertAt ? oldString.offset + delta : oldString.offset;
    if (newString.offset !== mapped) fail('string at ' + oldString.offset + ' moved to ' + newString.offset);
    if (!newString.text || !oldString.text || newString.text.text !== oldString.text.text) {
      fail('string at ' + oldString.offset + ' changed');
    }
  }

  // Identity uniqueness across the reopened rows.
  const identities = new Map();
  for (const row of after.rows) {
    if (identities.has(row.identity.value)) {
      fail('identity ' + row.identity.value + ' is duplicated by rows ' + identities.get(row.identity.value) + ' and ' + row.index);
    }
    identities.set(row.identity.value, row.index);
  }

  // Byte-level accounting: nothing before the insertion point may differ except
  // the count and the moved slot.
  const expectedChanges = [countOff];
  for (const slotPos of before.vector.slotPositions) if (slotPos < insertAt) expectedChanges.push(slotPos);
  const changedBeforeInsert = [];
  for (let index = 0; index < insertAt; index += 1) {
    if (out[index] !== beforeBuffer[index]) changedBeforeInsert.push(index);
  }
  const unexpected = changedBeforeInsert.filter((position) => !expectedChanges.includes(position));
  if (unexpected.length) fail('unexpected byte changes at ' + unexpected.join(', '));

  return {
    countBefore: before.vector.count,
    countAfter: after.vector.count,
    existingRowsIdentical,
    appendedRowPresent: true,
    appendedIdentityVerified: true,
    shiftsWithoutRepairWrites: true,
    tailPreservedVerbatim: true,
    tablesBefore: before.graph.tables.length,
    tablesAfter: after.graph.tables.length,
    referencesResolved: before.graph.refs.length,
    vectorsVerified: before.graph.vectors.length,
    stringsBefore: before.graph.strings.length,
    stringsAfter: after.graph.strings.length,
    stringsIntact: true,
    fieldsVerified: before.graph.fields.length,
    identitiesUnique: true,
    changedBytesBeforeInsert: changedBeforeInsert,
    insertedRange: [insertAt, insertAt + delta - 1],
    reindexedSlot: before.vector.slotPositions.filter((slotPos) => slotPos < insertAt).map((slotPos) => ({
      position: slotPos,
      before: beforeBuffer.readUInt32LE(slotPos),
      after: out.readUInt32LE(slotPos),
    })),
  };
}

function writeOutputFile(target, buffer) {
  const resolved = path.resolve(target);
  try {
    fs.writeFileSync(resolved, buffer, { flag: 'wx' });
  } catch (error) {
    if (error && error.code === 'EEXIST') fail('output ' + resolved + ' already exists; choose a new file name');
    throw error;
  }
  return resolved;
}

module.exports = {
  SCHEMA,
  DECLARED,
  LIMITATIONS,
  inspectPropSet,
  resolveRowVector,
  stringCandidate,
  appendPropRow,
  nextIdentity,
  writeOutputFile,
};

if (require.main === module) {
  const [source, output, idText] = process.argv.slice(2);
  if (!source || !output) {
    console.error('Usage: node propset-casket-append.js <source.jsfb> <output.jsfb> [new-id|auto]');
    process.exit(2);
  }
  try {
    const sourcePath = path.resolve(source);
    const outputPath = path.resolve(output);
    if (sourcePath.toLowerCase() === outputPath.toLowerCase()) {
      fail('output must be a different file from the source');
    }
    const result = appendPropRow(sourcePath, { newId: idText === undefined ? 'auto' : idText });
    const written = writeOutputFile(outputPath, result.buffer);
    console.log(JSON.stringify({ ...result.report, input: sourcePath, output: written }, null, 2));
  } catch (error) {
    console.error(error && error.message ? error.message : String(error));
    process.exit(1);
  }
}
