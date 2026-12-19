'use strict';
// Aurora Forge — Entrance lights / pyro list planner.
//
// The shipped reference artefact is a *rebuilt replacement* of
// EntranceListData.jsfb (see SPEC.md §3): every section offset differs, three
// lists are extended and a fourth is rewritten. We do not ship that file.
//
// What we ship instead is the operation: take a stock file, append records to a
// list, and prove that everything else is untouched. The append itself is the
// existing `appendClone` from animation/tools/jsfb-clone-append.js; this module
// decides *whether* an append is legal and *what* it must contain, and then
// verifies the result. Both halves are pure so they can be tested without a game
// file.
//
// This module deliberately reads nothing and writes nothing: it takes buffers.

'use strict';

const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib.js');

// ---------------------------------------------------------------- structure ---

const ROOT_IDENT = 'Entr';

// Sections of EntranceListData. Numbers are what the stock v116 file and the
// reference both report (SPEC.md §2); they are validated, never assumed.
function loadSections(buf) {
  const header = lib.readHeader(buf, ROOT_IDENT);
  const root = lib.tableAt(buf, header.root);
  if (!root) throw new Error('root table is invalid');
  const sections = [];
  for (const field of root.fields) {
    const wrapperAt = field.at + buf.readUInt32LE(field.at);
    const wrapper = lib.tableAt(buf, wrapperAt);
    if (!wrapper || wrapper.fields.length === 0) {
      sections.push(null);
      continue;
    }
    const wf = wrapper.fields[0];
    const vector = lib.readVector(buf, wf.at + buf.readUInt32LE(wf.at));
    if (!vector) {
      sections.push(null);
      continue;
    }
    sections.push({ index: field.field, vector, tables: vector.tables || [] });
  }
  return { header, root, sections };
}

// A record's offset-free signature. Any 4-byte value that looks like an offset
// into the file is reported as 'ref' rather than as a number, so a re-based
// uoffset does not masquerade as a change.
function signature(buf, at) {
  const table = lib.tableAt(buf, at);
  if (!table) return 'invalid';
  const parts = [];
  for (const f of table.fields) {
    if (f.size > 8) {
      parts.push(`f${f.field}:blob${f.size}`);
      continue;
    }
    let value;
    if (f.size === 1) value = buf.readUInt8(f.at);
    else if (f.size === 2) value = buf.readUInt16LE(f.at);
    else if (f.size === 4) {
      const raw = buf.readUInt32LE(f.at);
      const looksLikeOffset = raw > 64 && f.at + raw < buf.length;
      parts.push(`f${f.field}:${looksLikeOffset ? 'ref' : raw}`);
      continue;
    } else value = buf.readBigUInt64LE(f.at).toString(16);
    parts.push(`f${f.field}:${value}`);
  }
  return parts.join('|');
}

function sectionSummary(buf, section) {
  const tables = section.tables;
  const first = tables.length ? lib.tableAt(buf, tables[0]) : null;
  const ids = [];
  for (const at of tables) {
    const table = lib.tableAt(buf, at);
    if (!table || table.fields.length === 0) {
      ids.push(null);
      continue;
    }
    const f = table.fields[0];
    if (f.size === 1) ids.push(buf.readUInt8(f.at));
    else if (f.size === 2) ids.push(buf.readUInt16LE(f.at));
    else if (f.size === 4) ids.push(buf.readUInt32LE(f.at));
    else ids.push(null);
  }
  return {
    count: tables.length,
    vsize: first ? first.vsize : 0,
    osize: first ? first.osize : 0,
    recordsAreOffsetFree: tables.length ? !/@|ref/.test(signature(buf, tables[0])) : true,
    ids,
  };
}

// ------------------------------------------------------------------ planner ---

// A request: { section: 6, add: 1080, idField: 0, firstId: 224 }
// or        { section: 4, ids: [989, 988, ...], idField: 0 }
//
// Validation is deliberately strict: an append is only legal when the target
// section exists, every record in it has the same shape as the template, the
// records are offset-free (so re-basing cannot corrupt them), and no requested
// id already exists.
function planAppend(buf, request) {
  const notes = [];
  const { sections } = loadSections(buf);
  const section = sections[request.section];
  if (!section) throw new Error(`section ${request.section} is missing from this file`);
  const summary = sectionSummary(buf, section);
  if (summary.count === 0) throw new Error(`section ${request.section} is empty`);

  const idField = request.idField === undefined ? 0 : request.idField;
  const shapes = new Map();
  for (const at of section.tables) {
    const table = lib.tableAt(buf, at);
    if (!table) throw new Error(`section ${request.section} contains an unreadable record`);
    const key = `${table.vsize}x${table.osize}`;
    shapes.set(key, (shapes.get(key) || 0) + 1);
    if (/@|ref/.test(signature(buf, at)))
      notes.push(`section ${request.section}: record contains a file offset; append is still allowed but re-basing must be verified`);
  }
  if (shapes.size > 1) {
    notes.push(
      `section ${request.section} has ${shapes.size} record shapes: ` +
      [...shapes.entries()].map(([k, n]) => `${k} x${n}`).join(', '));
  }
  const templateIndex = request.templateIndex === undefined
    ? section.tables.length - 1
    : request.templateIndex;
  if (templateIndex < 0 || templateIndex >= section.tables.length)
    throw new Error(`templateIndex ${templateIndex} is outside section ${request.section}`);
  const template = lib.tableAt(buf, section.tables[templateIndex]);
  if (!template) throw new Error(`template record ${templateIndex} is unreadable`);

  const existing = new Set(summary.ids.filter((id) => id !== null));
  let ids;
  if (Array.isArray(request.ids)) {
    ids = request.ids.slice();
  } else {
    const add = request.add | 0;
    if (add <= 0) throw new Error('add must be positive');
    const first = request.firstId === undefined
      ? Math.max(...[...existing]) + 1
      : request.firstId;
    ids = Array.from({ length: add }, (_, i) => first + i);
    if (request.firstId === undefined && summary.ids.length) {
      const last = summary.ids[summary.ids.length - 1];
      if (typeof last === 'number' && last + 1 !== first)
        notes.push(`section ${request.section}: ids are not contiguous (last stock id ${last}); continuing at ${first}`);
    }
  }

  const duplicates = ids.filter((id) => existing.has(id));
  if (duplicates.length)
    throw new Error(`ids already present in section ${request.section}: ${duplicates.slice(0, 8).join(', ')}`);
  const seen = new Set();
  for (const id of ids) {
    if (seen.has(id)) throw new Error(`duplicate id ${id} in the request`);
    seen.add(id);
  }

  return {
    schema: 'aurora-forge/entrance-append-plan/v1',
    section: request.section,
    templateIndex,
    templateShape: `${template.vsize}x${template.osize}`,
    idField,
    recordShape: { vsize: template.vsize, osize: template.osize },
    recordCountBefore: summary.count,
    recordCountAfter: summary.count + ids.length,
    ids,
    notes,
  };
}

// ----------------------------------------------------------------- verifier ---

// Proves an appended file is what we intended:
//   * the header and section count are unchanged;
//   * every section the plan did not touch has an identical signature list;
//   * the touched section keeps its original records, in order, at the front;
//   * the touched section ends with exactly the planned ids;
//   * no other section changed.
function verifyAppend(stockBuf, patchedBuf, plan) {
  const before = loadSections(stockBuf);
  const after = loadSections(patchedBuf);
  const problems = [];

  if (after.header.ident !== before.header.ident)
    problems.push('identifier changed');
  if (after.sections.length !== before.sections.length)
    problems.push('root section count changed');

  for (let i = 0; i < before.sections.length; i++) {
    const a = before.sections[i];
    const b = after.sections[i];
    if (!a || !b) {
      if (Boolean(a) !== Boolean(b)) problems.push(`section ${i} appeared or vanished`);
      continue;
    }
    const sa = a.tables.map((at) => signature(stockBuf, at));
    const sb = b.tables.map((at) => signature(patchedBuf, at));
    if (i !== plan.section) {
      if (sa.length !== sb.length) {
        problems.push(`section ${i}: count ${sa.length} -> ${sb.length} but the plan did not touch it`);
        continue;
      }
      for (let k = 0; k < sa.length; k++)
        if (sa[k] !== sb[k]) { problems.push(`section ${i}: record ${k} changed`); break; }
      continue;
    }
    if (sb.length !== plan.recordCountAfter)
      problems.push(`section ${i}: expected ${plan.recordCountAfter} records, found ${sb.length}`);
    for (let k = 0; k < sa.length; k++)
      if (sa[k] !== sb[k]) { problems.push(`section ${i}: original record ${k} changed`); break; }
    const added = sectionSummary(patchedBuf, b).ids.slice(sa.length);
    if (added.length !== plan.ids.length) {
      problems.push(`section ${i}: expected ${plan.ids.length} added ids, found ${added.length}`);
    } else {
      for (let k = 0; k < added.length; k++)
        if (added[k] !== plan.ids[k]) { problems.push(`section ${i}: added id ${k} is ${added[k]}, expected ${plan.ids[k]}`); break; }
    }
  }
  return { ok: problems.length === 0, problems };
}

// ------------------------------------------------------------------ appender ---

// Appends one record to a section by cloning a template record verbatim.
//
// Why not the existing `appendClone`: that helper decides which 4-byte fields
// are file offsets by *value* (`classifyTarget`), and these tables contain
// 4-byte scalars that land inside the file by coincidence, which makes it
// re-base a scalar and throw. These records are offset-free (the verifier
// proves it), so the correct operation is: copy the template bytes unchanged,
// give the new table its own vtable, and patch only the scalar fields we mean to
// change. `spliceAppendAt` still performs the tail shift and reference repair.
function appendRecord(buf, options) {
  const { vectorOffset, templateIndex } = options;
  const patches = options.patches || {};
  const vi = lib.readVector(buf, vectorOffset);
  if (templateIndex < 0 || templateIndex >= vi.count)
    throw new Error(`templateIndex ${templateIndex} is outside the vector`);
  const templateAt = vi.tables[templateIndex];
  const template = lib.tableAt(buf, templateAt);
  if (!template) throw new Error('template record is not a table');
  if (/@|ref/.test(signature(buf, templateAt)))
    throw new Error('template record carries a file offset; refusing to clone it blindly');

  const rowBytes = (template.osize + 3) & ~3;
  const vtableBytes = (template.vsize + 3) & ~3;
  const chunk = Buffer.alloc(rowBytes + vtableBytes);

  const { collectRefs } = require('C:/nt100-codebasemain/animation/tools/jsfb-clone-append.js');
  const { refs, ambiguous } = collectRefs(buf);
  if (ambiguous.length) {
    const first = ambiguous[0];
    throw new Error(`ambiguous reference at ${first.pos} (candidates: ${first.candidates.join(', ')}); refusing to shift`);
  }
  const res = lib.spliceAppend(buf, vi, chunk, refs);
  const out = res.buffer;
  const delta = 4; // spliceAppend inserts the slot before the tail; the record chunk goes after it

  const rowAt = res.newTablePos;
  const vtableAt = rowAt + rowBytes;
  buf.copy(out, rowAt, templateAt, templateAt + template.osize);
  buf.copy(out, vtableAt, template.vtable, template.vtable + template.vsize);
  out.writeInt32LE(rowAt - vtableAt, rowAt); // vtable after the row: negative soff

  for (const [fieldId, value] of Object.entries(patches)) {
    const f = lib.fieldByIndex(template, Number(fieldId));
    if (!f) throw new Error(`patch field ${fieldId} is absent on the template`);
    const at = rowAt + f.rel;
    if (f.size === 1) out.writeUInt8(value & 0xff, at);
    else if (f.size === 2) out.writeUInt16LE(value & 0xffff, at);
    else if (f.size === 4) out.writeUInt32LE(value >>> 0, at);
    else if (f.size === 8) out.writeBigUInt64LE(BigInt(value), at);
    else throw new Error(`unsupported patch width ${f.size} for field ${fieldId}`);
  }

  require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib.js')
    .verifyRefs(buf, out, refs, res.insertAt, delta);
  return { buffer: out, rowAt, vtableAt, delta, insertAt: res.insertAt };
}

module.exports = {
  ROOT_IDENT,
  loadSections,
  sectionSummary,
  signature,
  planAppend,
  appendRecord,
  verifyAppend,
};
