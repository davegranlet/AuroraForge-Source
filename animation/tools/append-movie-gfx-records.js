'use strict';

// Append schema-confirmed MovieDataTable GFXList rows without rebuilding the
// FlatBuffer. Existing table/vtable bytes are retained; only the selected
// vector, its count, and references crossing the insertion point are changed.
// Field indexes follow the read-only Tribute 26 v1.7.0 IL trace recorded in
// docs/private/aug26/CURRENT-STATE.md (2026-11-07).

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const fb = require('./jsfb-append-lib');

const GFX_INSERTION_ORDER = [1, 2, 4, 3, 5];
const CATEGORY_TEMPLATE_MEDIA_IDS = { 1: 100, 2: 101, 3: 103, 4: 102, 5: 104 };
const CATEGORY_NAMES = Object.freeze({
  1: 'Titantron',
  2: 'Banner',
  3: 'Stage',
  4: 'Apron',
  5: 'Barricade'
});

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();

function readPointer(buffer, tableOffset, fieldIndex, label) {
  const table = fb.tableAt(buffer, tableOffset);
  const field = table && fb.fieldByIndex(table, fieldIndex);
  if (!field || field.size < 4) throw new Error(`MovieDataTable: missing ${label} pointer`);
  const target = field.at + fb.u32(buffer, field.at);
  if (target <= field.at || target >= buffer.length) throw new Error(`MovieDataTable: invalid ${label} pointer`);
  return { field, target };
}

function parseGraph(buffer) {
  const header = fb.readHeader(buffer, 'Movi');
  const rootTable = fb.tableAt(buffer, header.root);
  if (!rootTable) throw new Error('MovieDataTable: invalid root table');

  const containers = [];
  const vectors = [];
  const tables = [header.root];
  const uoffsetRefs = [];
  for (const [fieldIndex, label] of [[0, 'GFXList'], [1, 'Superstar'], [2, 'Arena']]) {
    const containerRef = readPointer(buffer, header.root, fieldIndex, `${label} table`);
    const container = fb.tableAt(buffer, containerRef.target);
    if (!container) throw new Error(`MovieDataTable: ${label} link is not a table`);
    containers.push(containerRef.target);
    tables.push(containerRef.target);
    uoffsetRefs.push(fb.uoffsetRef(buffer, containerRef.field.at));

    const vectorRef = readPointer(buffer, containerRef.target, 0, `${label} vector`);
    const vector = fb.readVector(buffer, vectorRef.target);
    if (vector.count < 1) throw new Error(`MovieDataTable: ${label} vector is empty`);
    for (const target of vector.tables) {
      if (target === null || !fb.tableAt(buffer, target)) {
        throw new Error(`MovieDataTable: ${label} vector contains an invalid row`);
      }
      tables.push(target);
    }
    vectors.push({ label, ...vector });
    uoffsetRefs.push(fb.uoffsetRef(buffer, vectorRef.field.at));
  }

  // The MovieDataTable has three table vectors. Its existing row fields are
  // scalar fields (not nested offsets); enumerate every table soff and every
  // vector slot so append repairs references across the insertion point.
  const refs = [
    ...fb.collectRootSoff(buffer, header.root),
    ...fb.collectSoffs(buffer, tables),
    ...uoffsetRefs
  ];
  for (const vector of vectors) refs.push(...fb.collectSlots(buffer, vector));

  return { root: header.root, containers, vectors, tables, refs };
}

function getNextAvailableIds(buffer) {
  const graph = parseGraph(buffer);
  let highest = 0;
  for (const offset of graph.vectors[0].tables) {
    const table = fb.tableAt(buffer, offset);
    const idField = table && fb.fieldByIndex(table, 0);
    if (!idField || idField.size < 4) throw new Error('MovieDataTable: GFX row has no media ID field');
    const id = fb.u32(buffer, idField.at);
    // Tribute's GetHighestGFXID compares the first MovieTable_GFXList field
    // and ignores IDs >= 70000, as seen in its v1.7.0 IL.
    if (id > highest && id < 70000) highest = id;
  }
  const first = highest >= 13000 ? highest + 1 : 13000;
  if (first + 5 > 0xFFFFFFFF) throw new Error('No consecutive GFX IDs remain in the uint32 range');
  return Array.from({ length: 6 }, (_unused, index) => first + index);
}

function validateEntry(entry, index) {
  if (!entry || typeof entry !== 'object') throw new Error(`GFX row ${index + 1}: expected an object`);
  for (const key of ['mediaId', 'nameId']) {
    if (!Number.isInteger(entry[key]) || entry[key] < 0 || entry[key] > 0xFFFFFFFF) {
      throw new Error(`GFX row ${index + 1}: ${key} must be a uint32`);
    }
  }
  if (!Object.hasOwn(CATEGORY_NAMES, entry.category)) {
    throw new Error(`GFX row ${index + 1}: category must be 1..5`);
  }
  let hash;
  try {
    hash = typeof entry.bk2Hash === 'bigint'
      ? entry.bk2Hash
      : BigInt(typeof entry.bk2Hash === 'string' && /^0x/i.test(entry.bk2Hash)
        ? entry.bk2Hash
        : `0x${String(entry.bk2Hash)}`);
  } catch (_error) {
    throw new Error(`GFX row ${index + 1}: bk2Hash must be hexadecimal`);
  }
  if (hash < 0n || hash > 0xFFFFFFFFFFFFFFFFn) throw new Error(`GFX row ${index + 1}: bk2Hash exceeds uint64`);
  return { mediaId: entry.mediaId, category: entry.category, nameId: entry.nameId, bk2Hash: hash };
}

function templateFieldsForCategory(input, vector, category) {
  if (vector.tables.length === 0) throw new Error('MovieDataTable has no GFX seed row to clone');
  const seedMediaId = CATEGORY_TEMPLATE_MEDIA_IDS[category];
  const seedOffset = vector.tables.find((offset) => {
    const table = fb.tableAt(input, offset);
    const field = table && fb.fieldByIndex(table, 0);
    return field && field.size >= 4 && fb.u32(input, field.at) === seedMediaId;
  }) || vector.tables[0];
  const table = fb.tableAt(input, seedOffset);
  if (!table) throw new Error(`MovieDataTable GFX seed row ${seedMediaId} could not be read`);
  const readByte = (index) => {
    const field = fb.fieldByIndex(table, index);
    return field && field.size >= 1 ? input.readUInt8(field.at) : 0;
  };
  const readU64 = (index) => {
    const field = fb.fieldByIndex(table, index);
    return field && field.size >= 8 ? input.readBigUInt64LE(field.at) : 0n;
  };
  return { field2: readByte(2), field5: readU64(5), field6: readU64(6), seedMediaId, seedOffset };
}

function encodeRecord(entry, templateFields) {
  // FlatBuffer MovieTable_GFXList fields confirmed from the Tribute serializer:
  // 0:uint32, 1:uint8, 2:uint8, 3:uint32, 4:uint64, 5:uint64, 6:uint64.
  // Tribute clones a 40-byte seed record (media IDs 100..104, falling back to
  // the first row when a seed is absent), then overwrites fields 0, 1, 3, and 4.
  // Preserve the seed's remaining fields 2, 5, and 6 in the appended table.
  const vtableBytes = Buffer.alloc(20);
  vtableBytes.writeUInt16LE(18, 0); // vtable size: 4-byte header + 7 entries
  const offsets = [4, 8, templateFields.field2 ? 9 : 0, 12, 16, templateFields.field5 ? 24 : 0, templateFields.field6 ? 32 : 0];
  const objectSize = templateFields.field6 ? 40 : templateFields.field5 ? 32 : 24;
  vtableBytes.writeUInt16LE(objectSize, 2);
  offsets.forEach((offset, field) => vtableBytes.writeUInt16LE(offset, 4 + field * 2));

  const object = Buffer.alloc(objectSize);
  // Object begins 20 bytes after the vtable. FlatBuffer table soff is positive.
  object.writeInt32LE(20, 0);
  object.writeUInt32LE(entry.mediaId, 4);
  object.writeUInt8(entry.category, 8);
  if (templateFields.field2) object.writeUInt8(templateFields.field2, 9);
  object.writeUInt32LE(entry.nameId, 12);
  object.writeBigUInt64LE(entry.bk2Hash, 16);
  if (templateFields.field5) object.writeBigUInt64LE(templateFields.field5, 24);
  if (templateFields.field6) object.writeBigUInt64LE(templateFields.field6, 32);
  return Buffer.concat([vtableBytes, object]);
}

function normalizeSuperstarTemplate(template) {
  if (!template || typeof template !== 'object') throw new Error('Superstar GFX template must be an object');
  const values = [
    ['wrestlerId', template.wrestlerId, 0xFFFF],
    ['titantronId', template.titantronId, 0xFFFFFFFF],
    ['bannerId', template.bannerId, 0xFFFFFFFF],
    ['stageId', template.stageId, 0xFFFFFFFF],
    ['apronId', template.apronId, 0xFFFFFFFF],
    ['barricadeId', template.barricadeId, 0xFFFFFFFF]
  ];
  for (const [key, value, max] of values) {
    if (!Number.isInteger(value) || value < 0 || value > max) {
      throw new Error(`Superstar GFX template ${key} must be an unsigned ${max === 0xFFFF ? '16' : '32'}-bit integer`);
    }
  }
  return Object.fromEntries(values.map(([key, value]) => [key, value]));
}

function encodeSuperstarTemplate(template) {
  const value = normalizeSuperstarTemplate(template);
  // MovieTable_Superstar's six fields are: uint16 wrestler ID, then five
  // uint32 media IDs. The table uses the observed field layout at rels
  // [6, 8, 12, 16, 20, 24], with two bytes of alignment after field 0.
  const vtable = Buffer.alloc(16);
  vtable.writeUInt16LE(16, 0);
  vtable.writeUInt16LE(28, 2);
  [6, 8, 12, 16, 20, 24].forEach((offset, field) => vtable.writeUInt16LE(offset, 4 + field * 2));
  const object = Buffer.alloc(28);
  object.writeInt32LE(16, 0);
  object.writeUInt16LE(value.wrestlerId, 6);
  [value.titantronId, value.bannerId, value.stageId, value.apronId, value.barricadeId]
    .forEach((id, index) => object.writeUInt32LE(id, 8 + index * 4));
  return Buffer.concat([vtable, object]);
}

function readSuperstarTemplate(buffer, tableOffset) {
  const table = fb.tableAt(buffer, tableOffset);
  if (!table) throw new Error(`MovieDataTable: invalid Superstar row at ${tableOffset}`);
  const fields = Array.from({ length: 6 }, (_unused, index) => fb.fieldByIndex(table, index));
  if (!fields[0] || fields[0].size < 2 || fields.slice(1).some((field) => !field || field.size < 4)) {
    throw new Error(`MovieDataTable: Superstar row at ${tableOffset} has an incomplete GFX template layout`);
  }
  return {
    wrestlerId: buffer.readUInt16LE(fields[0].at),
    titantronId: fb.u32(buffer, fields[1].at),
    bannerId: fb.u32(buffer, fields[2].at),
    stageId: fb.u32(buffer, fields[3].at),
    apronId: fb.u32(buffer, fields[4].at),
    barricadeId: fb.u32(buffer, fields[5].at)
  };
}

function upsertMovieSuperstarTemplate(input, template) {
  if (!Buffer.isBuffer(input)) throw new Error('MovieDataTable input must be a Buffer');
  const normalized = normalizeSuperstarTemplate(template);
  const beforeHash = sha256(input);
  const graph = parseGraph(input);
  const matches = [];
  for (const offset of graph.vectors[1].tables) {
    const table = fb.tableAt(input, offset);
    const wrestlerField = table && fb.fieldByIndex(table, 0);
    if (wrestlerField && wrestlerField.size >= 2 && input.readUInt16LE(wrestlerField.at) === normalized.wrestlerId) {
      matches.push({ offset, table });
    }
  }
  if (matches.length > 1) throw new Error(`MovieDataTable has duplicate Superstar rows for wrestler ID ${normalized.wrestlerId}`);

  let output = Buffer.from(input);
  let operation;
  let rowOffset;
  if (matches.length === 1) {
    const { offset, table } = matches[0];
    const values = [normalized.titantronId, normalized.bannerId, normalized.stageId, normalized.apronId, normalized.barricadeId];
    for (let fieldIndex = 1; fieldIndex <= 5; fieldIndex += 1) {
      const field = fb.fieldByIndex(table, fieldIndex);
      if (!field || field.size < 4) throw new Error(`MovieDataTable Superstar ${normalized.wrestlerId} is missing media-ID field ${fieldIndex}`);
      output.writeUInt32LE(values[fieldIndex - 1], field.at);
    }
    rowOffset = offset;
    operation = 'updated';
  } else {
    const current = parseGraph(output);
    const appended = fb.spliceAppend(output, current.vectors[1], encodeSuperstarTemplate(normalized), current.refs);
    rowOffset = appended.newTablePos + 16;
    appended.buffer.writeUInt32LE(rowOffset - appended.newSlotPos, appended.newSlotPos);
    output = appended.buffer;
    operation = 'appended';
  }

  const after = parseGraph(output);
  const row = after.vectors[1].tables.find((offset) => {
    const table = fb.tableAt(output, offset);
    const wrestlerField = table && fb.fieldByIndex(table, 0);
    return wrestlerField && wrestlerField.size >= 2 && output.readUInt16LE(wrestlerField.at) === normalized.wrestlerId;
  });
  if (row === undefined || JSON.stringify(readSuperstarTemplate(output, row)) !== JSON.stringify(normalized)) {
    throw new Error(`MovieDataTable Superstar template verification failed for wrestler ID ${normalized.wrestlerId}`);
  }
  if (after.vectors[0].count !== graph.vectors[0].count || after.vectors[2].count !== graph.vectors[2].count ||
      after.vectors[1].count !== graph.vectors[1].count + (operation === 'appended' ? 1 : 0)) {
    throw new Error('MovieDataTable Superstar template changed an unexpected vector count');
  }
  return {
    buffer: output,
    sourceSha256: beforeHash,
    outputSha256: sha256(output),
    operation,
    rowOffset: row,
    wrestler: normalized,
    beforeCounts: { gfx: graph.vectors[0].count, superstar: graph.vectors[1].count, arena: graph.vectors[2].count },
    afterCounts: { gfx: after.vectors[0].count, superstar: after.vectors[1].count, arena: after.vectors[2].count }
  };
}

function appendMovieGfxRecords(input, entries) {
  if (!Buffer.isBuffer(input)) throw new Error('MovieDataTable input must be a Buffer');
  if (!Array.isArray(entries) || entries.length !== 5) throw new Error('Exactly five category entries are required');
  const normalized = entries.map(validateEntry);
  const categories = normalized.map((entry) => entry.category);
  if (new Set(categories).size !== 5 || GFX_INSERTION_ORDER.some((category) => !categories.includes(category))) {
    throw new Error('GFX rows must include each category 1..5 exactly once');
  }
  normalized.sort((a, b) => GFX_INSERTION_ORDER.indexOf(a.category) - GFX_INSERTION_ORDER.indexOf(b.category));
  // Tribute keeps the five form fields optional and writes a category only
  // when its parsed media ID is greater than zero.
  const activeEntries = normalized.filter((entry) => entry.mediaId > 0);
  if (activeEntries.length === 0) throw new Error('At least one GFX media ID must be greater than zero');

  let output = Buffer.from(input);
  const beforeHash = sha256(input);
  const beforeGraph = parseGraph(input);
  const existingCounts = beforeGraph.vectors.map((vector) => vector.count);
  const usedIds = new Set();
  for (const offset of beforeGraph.vectors[0].tables) {
    const table = fb.tableAt(input, offset);
    const idField = table && fb.fieldByIndex(table, 0);
    if (!idField || idField.size < 4) throw new Error('MovieDataTable: existing GFX row has no media ID field');
    usedIds.add(fb.u32(input, idField.at));
  }
  for (const entry of activeEntries) {
    if (usedIds.has(entry.mediaId)) throw new Error(`GFX media ID ${entry.mediaId} is already registered`);
    usedIds.add(entry.mediaId);
  }
  for (const entry of activeEntries) {
    const graph = parseGraph(output);
    const gfxVector = graph.vectors[0];
    const templateFields = templateFieldsForCategory(input, beforeGraph.vectors[0], entry.category);
    const appended = fb.spliceAppend(output, gfxVector, encodeRecord(entry, templateFields), graph.refs);
    const actualTable = appended.newTablePos + 20;
    appended.buffer.writeUInt32LE(actualTable - appended.newSlotPos, appended.newSlotPos);
    const parsed = fb.tableAt(appended.buffer, actualTable);
    if (!parsed || parsed.fields.length < 4) throw new Error('MovieDataTable append produced an invalid GFX row');
    output = appended.buffer;
  }

  const afterGraph = parseGraph(output);
  const finalCounts = afterGraph.vectors.map((vector) => vector.count);
  if (finalCounts[0] !== existingCounts[0] + activeEntries.length || finalCounts[1] !== existingCounts[1] || finalCounts[2] !== existingCounts[2]) {
    throw new Error('MovieDataTable append changed an unexpected vector count');
  }
  const newOffsets = afterGraph.vectors[0].tables.slice(existingCounts[0]);
  if (newOffsets.length !== activeEntries.length) throw new Error('MovieDataTable append did not expose all new GFX rows');
  for (let index = 0; index < activeEntries.length; index += 1) {
    const table = fb.tableAt(output, newOffsets[index]);
    const values = new Map(table.fields.map((field) => [field.field, field]));
    const templateFields = templateFieldsForCategory(input, beforeGraph.vectors[0], activeEntries[index].category);
    const readByte = (field) => field && field.size >= 1 ? output.readUInt8(field.at) : 0;
    const readU64 = (field) => field && field.size >= 8 ? output.readBigUInt64LE(field.at) : 0n;
    if (output.readUInt32LE(values.get(0).at) !== activeEntries[index].mediaId ||
        output.readUInt8(values.get(1).at) !== activeEntries[index].category ||
        output.readUInt32LE(values.get(3).at) !== activeEntries[index].nameId ||
        output.readBigUInt64LE(values.get(4).at) !== activeEntries[index].bk2Hash ||
        readByte(values.get(2)) !== templateFields.field2 ||
        readU64(values.get(5)) !== templateFields.field5 ||
        readU64(values.get(6)) !== templateFields.field6) {
      throw new Error(`MovieDataTable append verification failed for ${CATEGORY_NAMES[activeEntries[index].category]}`);
    }
  }

  return {
    buffer: output,
    sourceSha256: beforeHash,
    outputSha256: sha256(output),
    beforeCounts: { gfx: existingCounts[0], superstar: existingCounts[1], arena: existingCounts[2] },
    afterCounts: { gfx: finalCounts[0], superstar: finalCounts[1], arena: finalCounts[2] },
    appended: activeEntries.map((entry, index) => ({ ...entry, bk2Hash: `0x${entry.bk2Hash.toString(16).padStart(16, '0')}`, offset: newOffsets[index] }))
  };
}

function appendFile(inputPath, outputPath, entries) {
  const input = path.resolve(inputPath);
  const output = path.resolve(outputPath);
  if (input === output) throw new Error('MovieDataTable append requires a separate output path');
  const source = fs.readFileSync(input);
  const result = appendMovieGfxRecords(source, entries);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, result.buffer, { flag: 'wx' });
  return { ...result, buffer: undefined, inputPath: input, outputPath: output };
}

module.exports = {
  CATEGORY_NAMES,
  GFX_INSERTION_ORDER,
  CATEGORY_TEMPLATE_MEDIA_IDS,
  appendMovieGfxRecords,
  appendFile,
  getNextAvailableIds,
  parseGraph,
  normalizeSuperstarTemplate,
  readSuperstarTemplate,
  upsertMovieSuperstarTemplate
};
