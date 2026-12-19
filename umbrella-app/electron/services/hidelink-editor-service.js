'use strict';

// Hide/Unlock editor engine.
// Reads a .hidelink.jsfb into a section/entry JSON a person can edit, and writes it back
// through the same width-preserving writer the JSFB editors use. Values only: structure
// (references) is read-only, so a round trip with no edits is byte-identical.

const fs = require('fs');
const { loadBundledTool } = require('./bundled-tool-path');

const MAX_ENTRIES_PER_SECTION = 50000;

function lib() {
  const mod = loadBundledTool('jsfb-append-lib');
  if (!mod) throw new Error('The JSFB reader is not available in this build.');
  return mod;
}

function readBuffer(file) {
  const resolved = path_resolve(file);
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) throw new Error('That is not a file: ' + resolved);
  if (stat.size > 256 * 1024 * 1024) throw new Error('That file is larger than the 256 MB limit for this editor.');
  return { file: resolved, buffer: fs.readFileSync(resolved) };
}

function path_resolve(file) {
  return require('path').resolve(String(file || ''));
}

function u32(buffer, at) {
  return Number.isInteger(at) && at >= 0 && at + 4 <= buffer.length ? buffer.readUInt32LE(at) : null;
}

function safeTable(buffer, offset) {
  if (!Number.isInteger(offset) || offset <= 4 || offset + 8 > buffer.length) return null;
  try { return lib().tableAt(buffer, offset); } catch (_error) { return null; }
}

// Reads through the universal JSFB editor service, not a private walker.
// The bounded reader is used because this container holds ~165,000 tables.
function read(file, options = {}) {
  const editor = options.editor;
  if (!editor || typeof editor.listFieldsBounded !== 'function') {
    throw new Error('The Hide screen needs the universal JSFB editor service.');
  }
  const resolved = path_resolve(file);
  const maxTables = Number(options.maxTables) > 0 ? Number(options.maxTables) : 4000;
  const result = editor.listFieldsBounded(resolved, { maxTables });
  const rows = result.fields || [];
  const byTable = new Map();
  for (const row of rows) {
    if (!byTable.has(row.table)) byTable.set(row.table, []);
    byTable.get(row.table).push(row);
  }
  const tables = [...byTable.keys()].sort((a, b) => a - b);
  const perSection = Number(options.tablesPerSection) > 0 ? Number(options.tablesPerSection) : 200;

  const sections = [];
  for (let start = 0; start < tables.length; start += perSection) {
    const slice = tables.slice(start, start + perSection);
    const entries = slice.map((table, offsetInSlice) => ({
      index: start + offsetInSlice,
      offset: table,
      values: byTable.get(table)
        .filter((row) => !row.structural && row.width <= 4 && Number.isInteger(row.value))
        .map((row) => ({ field: row.field, at: row.at, width: row.width, value: row.value })),
      references: []
    })).filter((entry) => entry.values.length > 0);
    if (!entries.length) continue;
    sections.push({
      rootField: start / perSection,
      label: 'tables ' + slice[0] + '–' + slice[slice.length - 1],
      entries: entries.length,
      total: slice.length,
      entriesShown: entries
    });
  }

  const header = lib().readHeader(fs.readFileSync(resolved));
  return {
    schema: 'aurora-forge/hidelink-editor/v2',
    file: resolved,
    bytes: fs.statSync(resolved).size,
    identifier: header.ident,
    root: header.root,
    truncated: Boolean(result.truncated),
    tables: tables.length,
    sections
  };
}

// Fast path: a patch that carries "at" and "width" is written straight into a copy of
// the file. The graph walk costs 55 minutes on a 165k-table container, and an offset write
// is exact by construction: same byte position, same width, nothing moved.
function writeAtOffset(file, output, patches) {
  const resolvedIn = path_resolve(file);
  const resolvedOut = path_resolve(output);
  if (resolvedIn.toLowerCase() === resolvedOut.toLowerCase()) {
    throw new Error('Choose a different output file; the original is never overwritten.');
  }
  const buffer = Buffer.from(fs.readFileSync(resolvedIn));
  const touched = [];
  for (const patch of patches) {
    const at = Number(patch.at);
    const width = Number(patch.width) || 4;
    const value = Number(patch.value);
    if (!Number.isInteger(at) || at < 0 || at + width > buffer.length) throw new Error('Patch offset is outside the file.');
    if (!Number.isInteger(value) || value < 0) throw new Error('Patch value must be a non-negative integer.');
    const before = width === 1 ? buffer.readUInt8(at) : width === 2 ? buffer.readUInt16LE(at) : buffer.readUInt32LE(at);
    if (width === 1) buffer.writeUInt8(value & 0xff, at);
    else if (width === 2) buffer.writeUInt16LE(value & 0xffff, at);
    else buffer.writeUInt32LE(value >>> 0, at);
    touched.push({ at, width, from: before, to: value });
  }
  fs.writeFileSync(resolvedOut, buffer);
  const crypto = require('crypto');
  const sha = (data) => crypto.createHash('sha256').update(data).digest('hex').toUpperCase();
  const before = sha(fs.readFileSync(resolvedIn));
  const after = sha(fs.readFileSync(resolvedOut));
  return { ok: true, output: resolvedOut, bytes: buffer.length, tables: 0, touched, sha256Before: before, sha256After: after, unchanged: before === after };
}

// Fields the reference tool removes, per section and child field:
// the vtable slot for that field id is cleared, so the table no longer exposes
// the field while no byte offsets move. Measured from the CAK-produced file.
const REMOVALS = {
  1: { 3: [7] },
  4: { 3: [7] },
  7: { 3: [5] },
  9: { 6: [7, 12, 13] },
  11: { 4: [5] },
  14: { 4: [7, 5] },
  17: { 3: [5] },
  18: { 3: [5] },
  21: { 4: [5] },
  28: { 3: [12, 13] },
  30: { 3: [7, 11, 12, 13] },
  33: { 4: [11, 12, 13] }
};

// Applies the unlock: sets the "type" field of every entry's child table to 0
// and clears the vtable slot of every field the reference tool removes.
function unlock(file, output, options = {}) {
  const resolvedIn = path_resolve(file);
  const resolvedOut = path_resolve(output);
  if (resolvedIn.toLowerCase() === resolvedOut.toLowerCase()) {
    throw new Error('Choose a different output file; the original is never overwritten.');
  }
  const buffer = Buffer.from(fs.readFileSync(resolvedIn));
  const header = lib().readHeader(buffer);
  const root = safeTable(buffer, header.root);
  if (!root) throw new Error('This file has no readable root table.');

  let zeroed = 0;
  let fieldsRemoved = 0;
  const sections = [];

  // Collect section plans first: vector plus the entry fields that point at child tables.
  const plans = [];
  for (const rootField of root.fields) {
    const refTarget = u32(buffer, rootField.at);
    if (refTarget === null) continue;
    const child = safeTable(buffer, rootField.at + refTarget);
    if (!child) continue;

    let vector = null;
    for (const childField of child.fields) {
      const raw = u32(buffer, childField.at);
      if (raw === null) continue;
      const target = childField.at + raw;
      const count = u32(buffer, target);
      if (count === null || count <= 0 || count > 500000) continue;
      const firstRel = u32(buffer, target + 4);
      if (firstRel === null || !safeTable(buffer, target + 4 + firstRel)) continue;
      vector = { at: target, count };
      break;
    }
    if (!vector) continue;

    const childIds = new Set();
    const sample = Math.min(vector.count, 64);
    for (let index = 0; index < sample; index += 1) {
      const rel = u32(buffer, vector.at + 4 + index * 4);
      if (rel === null) break;
      const entry = safeTable(buffer, vector.at + 4 + index * 4 + rel);
      if (!entry) continue;
      for (const field of entry.fields) {
        if (field.size !== 4) continue;
        const raw = u32(buffer, field.at);
        if (raw === null) continue;
        if (safeTable(buffer, field.at + raw)) childIds.add(field.field);
      }
    }
    if (!childIds.size) continue;
    plans.push({ rootField: rootField.field, vector, childIds, sectionZeroed: 0 });
  }

  // Pass 1 (every section): clear type fields while every vtable is untouched.
  for (const plan of plans) {
    for (let index = 0; index < plan.vector.count; index += 1) {
      const rel = u32(buffer, plan.vector.at + 4 + index * 4);
      if (rel === null) break;
      const entry = safeTable(buffer, plan.vector.at + 4 + index * 4 + rel);
      if (!entry) continue;
      for (const field of entry.fields) {
        if (field.size !== 4 || !plan.childIds.has(field.field)) continue;
        const raw = u32(buffer, field.at);
        if (raw === null) continue;
        const sub = safeTable(buffer, field.at + raw);
        if (!sub) continue;
        const typeField = sub.fields.find((candidate) => candidate.field === 0 && candidate.size <= 2);
        if (!typeField) continue;
        const value = typeField.size === 2 ? buffer.readUInt16LE(typeField.at) : buffer.readUInt8(typeField.at);
        if (!value) continue;
        if (typeField.size === 2) buffer.writeUInt16LE(0, typeField.at);
        else buffer.writeUInt8(0, typeField.at);
        zeroed += 1;
        plan.sectionZeroed += 1;
      }
    }
  }

  // Pass 2 (every section): rebuild each affected table without the removed
  // fields, compacted so every kept field keeps its exact width and sits
  // contiguously, then repoint the parent entry at the rebuilt table. Nothing
  // existing moves: the rebuilt table and its vtable are appended at the end.
  const blocks = [];
  const blockCache = new Map();
  const repoints = [];
  if (options.structural === true) for (const plan of plans) {
    const sectionRemovals = REMOVALS[plan.rootField];
    if (!sectionRemovals) continue;
    for (let index = 0; index < plan.vector.count; index += 1) {
      const rel = u32(buffer, plan.vector.at + 4 + index * 4);
      if (rel === null) break;
      const entry = safeTable(buffer, plan.vector.at + 4 + index * 4 + rel);
      if (!entry) continue;
      for (const field of entry.fields) {
        if (field.size !== 4 || !plan.childIds.has(field.field)) continue;
        const removeIds = sectionRemovals[field.field];
        if (!removeIds) continue;
        const raw = u32(buffer, field.at);
        if (raw === null) continue;
        const sub = safeTable(buffer, field.at + raw);
        if (!sub) continue;
        const fieldCount = (sub.vsize - 4) / 2;
        const ids = removeIds.filter((id) => Number.isInteger(id) && id >= 0 && id < fieldCount);
        if (!ids.length) continue;

        const cacheKey = sub.table + ':' + ids.join(',');
        let slot = blockCache.get(cacheKey);
        if (slot === undefined) {
          const kept = sub.fields
            .filter((candidate) => !ids.includes(candidate.field))
            .sort((a, b) => a.rel - b.rel);
          const objectLength = kept.reduce((total, candidate) => total + candidate.size, 0);
          const block = Buffer.alloc(4 + objectLength + sub.vsize);
          // object bytes, contiguous, same widths as the originals
          let cursor = 4;
          for (const candidate of kept) {
            buffer.copy(block, cursor, candidate.at, candidate.at + candidate.size);
            cursor += candidate.size;
          }
          // vtable: same size, removed slots zero, kept slots point at their new offset
          block.writeUInt16LE(sub.vsize, 4 + objectLength);
          block.writeUInt16LE(4 + objectLength, 6 + objectLength);
          let offset = 4;
          for (const candidate of kept) {
            block.writeUInt16LE(offset, 4 + objectLength + 4 + candidate.field * 2);
            offset += candidate.size;
          }
          // soff: table (block start) minus vtable offset, negative because the vtable is appended after
          block.writeInt32LE(-(4 + objectLength), 0);
          slot = blocks.length;
          blocks.push(block);
          blockCache.set(cacheKey, slot);
        }
        repoints.push({ at: field.at, slot });
      }
    }
  }

  let out = buffer;
  if (blocks.length) {
    const offsets = [];
    let cursor = buffer.length;
    for (const block of blocks) { offsets.push(cursor); cursor += block.length; }
    out = Buffer.concat([buffer, ...blocks]);
    for (const { at, slot } of repoints) out.writeUInt32LE((offsets[slot] - at) >>> 0, at);
  }
  fieldsRemoved = repoints.length;

  for (const plan of plans) {
    sections.push({ rootField: plan.rootField, entries: plan.vector.count, typeFieldsZeroed: plan.sectionZeroed });
  }

  fs.writeFileSync(resolvedOut, out);
  const crypto = require('crypto');
  const sha = (data) => crypto.createHash('sha256').update(data).digest('hex').toUpperCase();
  const before = sha(fs.readFileSync(resolvedIn));
  const after = sha(fs.readFileSync(resolvedOut));
  return {
    ok: true,
    output: resolvedOut,
    bytes: out.length,
    typeFieldsZeroed: zeroed,
    fieldsRemoved,
    sections,
    sha256Before: before,
    sha256After: after,
    unchanged: before === after
  };
}

// Applies {table, field, value} patches, writing a new file and reporting what changed.
function write(file, output, patches, options = {}) {
  const resolvedOut = path_resolve(output);
  if (path_resolve(file).toLowerCase() === resolvedOut.toLowerCase()) {
    throw new Error('Choose a different output file; the original is never overwritten.');
  }
  const list = Array.isArray(patches) ? patches : [];
  for (const patch of list) {
    const hasOffset = patch && Number.isInteger(Number(patch.at));
    const hasField = patch && Number.isInteger(patch.table) && Number.isInteger(patch.field);
    if (!hasOffset && !hasField) throw new Error('Every patch needs an offset, or an integer table and field.');
    if (!patch || !Number.isInteger(Number(patch.value))) throw new Error('Every patch needs an integer value.');
  }
  if (list.every((patch) => Number.isInteger(Number(patch.at)))) {
    return writeAtOffset(path_resolve(file), resolvedOut, list);
  }
  const editor = options.editor;
  if (!editor || typeof editor.writeFields !== 'function') {
    throw new Error('The Hide screen needs the universal JSFB editor service.');
  }
  const result = editor.writeFields(path_resolve(file), resolvedOut, list);
  return {
    ok: true,
    output: resolvedOut,
    bytes: result.bytes,
    tables: result.tables,
    touched: result.touched,
    sha256Before: result.sha256Before,
    sha256After: result.sha256After,
    unchanged: result.sha256Before === result.sha256After
  };
}

module.exports = { read, write, unlock };
