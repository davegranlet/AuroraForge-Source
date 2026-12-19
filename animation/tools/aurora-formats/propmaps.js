'use strict';

const fs = require('node:fs');
const flat = require('../jsfb-append-lib');

const IDENTIFIER = 'Asse';

// Field positions are recovered from Tribute 26's generated PropAssetMap
// accessors and its EditPropMaps save handler. Tribute is a behavior/schema
// reference only; Aurora reads these names independently and does not reuse its
// implementation. Trailing fields still have no established meaning.
const RECORD_FIELD_NAMES = Object.freeze([
  'prop_id',
  'anim_set',
  'prop_name',
  'state',
  'mdl',
  'mtls',
  'prop_config',
  'ycl',
  'textures',
  'havok',
  'sdb_name',
  'render_hash1',
  'render_hash2',
  'unk_14',
  'unk_15',
]);

// Field types are confirmed by the generated FlatBuffer accessors and
// PropAssetBuilder.AddElement calls in the read-only Tribute 26 IL trace.
// Names do not imply known game semantics: unk_14 and unk_15 stay opaque.
const RECORD_FIELD_TYPES = Object.freeze([
  'u32', 'u8', 'string', 'u8', 'u64', 'u64', 'u64', 'u64', 'u64', 'u64',
  'u32', 'u64', 'u64', 'u32', 'u64',
]);

const FIELD_WIDTHS = Object.freeze({ u8: 1, u32: 4, u64: 8, string: 4 });
const FIELD_ALIGNMENTS = Object.freeze({ u8: 1, u32: 4, u64: 8, string: 4 });

function hex(bytes) {
  return Buffer.from(bytes).toString('hex').toUpperCase();
}

function hex64(value) {
  return `0x${BigInt(value).toString(16).toUpperCase().padStart(16, '0')}`;
}

function readFlatString(buffer, fieldOffset) {
  if (fieldOffset < 0 || fieldOffset + 4 > buffer.length) return null;
  const relative = buffer.readUInt32LE(fieldOffset);
  if (relative < 4) return null;
  const target = fieldOffset + relative;
  if (target < 0 || target + 4 > buffer.length) return null;
  const length = buffer.readUInt32LE(target);
  const start = target + 4;
  const end = start + length;
  if (end >= buffer.length || buffer[end] !== 0) return null;
  const bytes = buffer.subarray(start, end);
  // A referenced FlatBuffer string is useful only when it is valid UTF-8 and
  // contains no control characters. This avoids presenting arbitrary scalar
  // fields as strings merely because they happen to point inside the file.
  const value = bytes.toString('utf8');
  if (!Buffer.from(value, 'utf8').equals(bytes)) return null;
  if (/[^\x20-\x7E]/.test(value)) return null;
  return { target, length, value };
}

function describeField(buffer, field) {
  const raw = buffer.subarray(field.at, field.at + field.size);
  const schemaType = RECORD_FIELD_TYPES[field.field] || null;
  if (schemaType && field.size < FIELD_WIDTHS[schemaType]) {
    throw new Error(`propmaps: schema field ${field.field} is shorter than its ${schemaType} encoding`);
  }
  const result = {
    index: field.field,
    schemaName: RECORD_FIELD_NAMES[field.field] || null,
    schemaType,
    offset: field.at,
    bytes: field.size,
    rawHex: hex(raw),
    interpretation: 'unknown',
  };

  if (field.size === 1) result.unsigned8 = buffer.readUInt8(field.at);
  if (field.size >= 2) result.unsigned16 = buffer.readUInt16LE(field.at);
  if (field.size >= 4) {
    result.unsigned32 = buffer.readUInt32LE(field.at);
    const string = readFlatString(buffer, field.at);
    if (string) {
      result.interpretation = 'flatbuffer-string-reference';
      result.string = string;
    }
  }
  if (field.size >= 8) result.unsigned64 = hex64(buffer.readBigUInt64LE(field.at));
  if (result.schemaType) result.value = readTypedField(buffer, field.at, result.schemaType);
  return result;
}

function readTypedField(buffer, at, type) {
  const width = FIELD_WIDTHS[type];
  if (!width || at < 0 || at + width > buffer.length) throw new Error(`propmaps: ${type} field is out of bounds`);
  if (type === 'u8') return buffer.readUInt8(at);
  if (type === 'u32') return buffer.readUInt32LE(at);
  if (type === 'u64') return hex64(buffer.readBigUInt64LE(at));
  const relative = buffer.readUInt32LE(at);
  if (relative === 0) return null;
  const target = at + relative;
  if (target < 0 || target + 4 > buffer.length) throw new Error('propmaps: string reference is out of bounds');
  const length = buffer.readUInt32LE(target);
  const start = target + 4;
  const end = start + length;
  if (end >= buffer.length || buffer[end] !== 0) throw new Error('propmaps: string is not null-terminated within the file');
  const bytes = buffer.subarray(start, end);
  const value = bytes.toString('utf8');
  if (!Buffer.from(value, 'utf8').equals(bytes) || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(value)) {
    throw new Error('propmaps: string is not valid printable UTF-8');
  }
  return value;
}

class FlatBufferWriter {
  constructor(initial = 256) {
    this.buffer = Buffer.alloc(initial);
    this.length = 0;
  }
  ensure(bytes) {
    const needed = this.length + bytes;
    if (needed <= this.buffer.length) return;
    let size = this.buffer.length;
    while (size < needed) size *= 2;
    const next = Buffer.alloc(size);
    this.buffer.copy(next, 0, 0, this.length);
    this.buffer = next;
  }
  align(alignment) {
    while (this.length % alignment) this.writeU8(0);
  }
  reserve(bytes) {
    this.ensure(bytes);
    const at = this.length;
    this.buffer.fill(0, at, at + bytes);
    this.length += bytes;
    return at;
  }
  writeU8(value) { const at = this.reserve(1); this.buffer.writeUInt8(value, at); return at; }
  writeU16(value) { const at = this.reserve(2); this.buffer.writeUInt16LE(value, at); return at; }
  writeU32(value) { const at = this.reserve(4); this.buffer.writeUInt32LE(value, at); return at; }
  writeI32(value) { const at = this.reserve(4); this.buffer.writeInt32LE(value, at); return at; }
  writeU64(value) { const at = this.reserve(8); this.buffer.writeBigUInt64LE(value, at); return at; }
  patchU32(at, value) { this.buffer.writeUInt32LE(value, at); }
  patchI32(at, value) { this.buffer.writeInt32LE(value, at); }
  patchU16(at, value) { this.buffer.writeUInt16LE(value, at); }
  writeBytes(bytes) { const at = this.reserve(bytes.length); bytes.copy(this.buffer, at); return at; }
  finish() { return this.buffer.subarray(0, this.length); }
}

function parseScalar(value, type, label) {
  if (type === 'string') {
    if (value === null || value === undefined) return null;
    if (typeof value !== 'string' || value.includes('\u0000')) throw new Error(`propmaps: ${label} must be a string or null`);
    return value;
  }
  if (type === 'u64') {
    let parsed;
    try { parsed = BigInt(value); } catch { throw new Error(`propmaps: ${label} must be an unsigned 64-bit integer`); }
    if (parsed < 0n || parsed > 0xFFFFFFFFFFFFFFFFn) throw new Error(`propmaps: ${label} is outside the unsigned 64-bit range`);
    return parsed;
  }
  const parsed = Number(value);
  const max = type === 'u8' ? 0xFF : 0xFFFFFFFF;
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > max) throw new Error(`propmaps: ${label} must be an unsigned ${type.slice(1)}-bit integer`);
  return parsed;
}

function encode(records) {
  if (!Array.isArray(records)) throw new Error('propmaps: records must be an array');
  const writer = new FlatBufferWriter();
  writer.writeU32(0); // root uoffset, patched after the root table is laid out
  writer.writeBytes(Buffer.from(IDENTIFIER, 'ascii'));

  writer.align(4);
  const rootTable = writer.length;
  writer.writeI32(0); // signed table-to-vtable soffset; points forward in this layout
  const rootVectorField = writer.writeU32(0);
  const rootVtable = writer.length;
  writer.writeU16(6);
  writer.writeU16(8);
  writer.writeU16(4);
  writer.patchI32(rootTable, rootTable - rootVtable);
  writer.patchU32(0, rootTable);

  writer.align(4);
  const vector = writer.length;
  writer.writeU32(records.length);
  const slots = records.map(() => writer.writeU32(0));
  writer.patchU32(rootVectorField, vector - rootVectorField);

  records.forEach((record, recordIndex) => {
    if (!record || record.nullRecord) return;
    const byIndex = new Map((record.fields || []).map((field) => [Number(field.index), field]));
    for (const index of byIndex.keys()) {
      if (!Number.isInteger(index) || index < 0 || index >= RECORD_FIELD_TYPES.length) throw new Error(`propmaps: record ${recordIndex} contains unsupported field ${index}`);
    }
    const present = [...byIndex.keys()].sort((a, b) => a - b);
    const maxAlign = present.reduce((max, index) => Math.max(max, FIELD_ALIGNMENTS[RECORD_FIELD_TYPES[index]]), 4);
    writer.align(maxAlign);
    const table = writer.length;
    const relativeFields = Array(RECORD_FIELD_TYPES.length).fill(0);
    const locations = new Map();
    let cursor = 4;
    for (const index of present) {
      const type = RECORD_FIELD_TYPES[index];
      const alignment = FIELD_ALIGNMENTS[type];
      cursor += (alignment - ((table + cursor) % alignment)) % alignment;
      relativeFields[index] = cursor;
      locations.set(index, table + cursor);
      cursor += FIELD_WIDTHS[type];
    }
    const objectSize = cursor + ((maxAlign - ((table + cursor) % maxAlign)) % maxAlign);
    writer.reserve(objectSize);
    const vtable = writer.length;
    const fieldCount = present.length ? Math.max(...present) + 1 : 0;
    const vtableSize = 4 + fieldCount * 2;
    writer.writeU16(vtableSize);
    writer.writeU16(objectSize);
    for (let index = 0; index < fieldCount; index += 1) writer.writeU16(relativeFields[index]);
    writer.patchI32(table, table - vtable);
    writer.patchU32(slots[recordIndex], table - slots[recordIndex]);

    const stringFields = [];
    for (const index of present) {
      const field = byIndex.get(index);
      const type = RECORD_FIELD_TYPES[index];
      if (field.schemaType && field.schemaType !== type) throw new Error(`propmaps: record ${recordIndex} field ${index} has an unexpected schema type`);
      const value = parseScalar(field.value, type, `record ${recordIndex} field ${index}`);
      const at = locations.get(index);
      if (type === 'u8') writer.buffer.writeUInt8(value, at);
      else if (type === 'u32') writer.buffer.writeUInt32LE(value, at);
      else if (type === 'u64') writer.buffer.writeBigUInt64LE(value, at);
      else if (type === 'string' && value !== null) stringFields.push({ at, value });
    }
    for (const field of stringFields) {
      writer.align(4);
      const target = writer.length;
      const bytes = Buffer.from(field.value, 'utf8');
      writer.writeU32(bytes.length);
      writer.writeBytes(bytes);
      writer.writeU8(0);
      writer.patchU32(field.at, target - field.at);
    }
  });
  const output = writer.finish();
  const check = inspect(output);
  if (check.count !== records.length) throw new Error('propmaps: output record count did not survive reopen validation');
  return output;
}

function inspect(buffer) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
  const header = flat.readHeader(buffer, IDENTIFIER);
  const root = flat.tableAt(buffer, header.root);
  if (!root) throw new Error('propmaps: root table is invalid');
  const vectorOffset = flat.followChain(buffer, header.root, [0]);
  const vector = flat.readVector(buffer, vectorOffset);
  const records = vector.tables.map((tableOffset, index) => {
    if (tableOffset === null) return { index, tableOffset: null, nullRecord: true, fields: [] };
    const table = flat.tableAt(buffer, tableOffset);
    if (!table) throw new Error(`propmaps: record ${index} table is invalid`);
    const fields = table.fields.map((field) => describeField(buffer, field));
    const strings = fields
      .filter((field) => field.interpretation === 'flatbuffer-string-reference')
      .map((field) => ({ field: field.index, ...field.string }));
    return {
      index,
      tableOffset,
      vtableOffset: table.vtable,
      vtableBytes: table.vsize,
      objectBytes: table.osize,
      presentFieldIndexes: fields.map((field) => field.index),
      strings,
      fields,
    };
  });
  return {
    schema: 'aurora-forge-propmaps-inspection/v1',
    mode: 'read-only',
    bytes: buffer.length,
    identifier: header.ident,
    rootOffset: header.root,
    vectorOffset,
    count: vector.count,
    records,
    fieldSemantics: {
      proven: [
        'The file is a FlatBuffer with identifier Asse.',
        'Root field 0 references the record vector.',
        'Record fields reported as flatbuffer-string-reference point to bounded, null-terminated UTF-8 strings.',
        'Record field indexes 0–14 use the names exposed by the reference PropAssetMap.PropAsset FlatBuffer accessors.',
      ],
      reference: 'Field names were mapped from a read-only inspection of the Tribute 26 reference executable; this does not establish Aurora/game acceptance.',
      unknown: 'The meanings of unk_14 and unk_15, numeric encodings, and runtime behavior remain unresolved.',
    },
  };
}

function inspectFile(file) {
  return inspect(fs.readFileSync(file));
}

function validate(buffer) {
  try {
    return { ok: true, ...inspect(buffer) };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

module.exports = {
  IDENTIFIER,
  RECORD_FIELD_NAMES,
  RECORD_FIELD_TYPES,
  inspect,
  inspectFile,
  validate,
  readFlatString,
  encode,
};
