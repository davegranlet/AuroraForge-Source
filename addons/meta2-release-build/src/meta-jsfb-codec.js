'use strict';

// Generic FlatBuffers .jsfb reader/writer driven by the .fbs schema IR (SPEC 3.3 / B3).
//
// The reader resolves the root table, its vtables (negative-soff aware), vectors,
// strings, structs, enums and unions using the schema, and records the exact
// byte layout of every node. The writer replays that layout, so parsing an
// unchanged file and writing it again is byte-identical. Bytes the schema does
// not describe (padding, unknown payload) are preserved as raw spans.
//
// FlatBuffers primitives (tableAt / readVector / negative-soff handling) come
// from the shared animation/tools/jsfb-append-lib.js.

const lib = require('../../../animation/tools/jsfb-append-lib.js');

function scalarSpec(type) {
  if (!type) throw new Error('jsfb-codec: missing type');
  if (type.kind === 'enum' || type.kind === 'union') return type.base;
  if (type.kind === 'scalar') return type;
  return null;
}

function readScalar(buf, at, type) {
  const spec = scalarSpec(type);
  if (!spec) throw new Error(`jsfb-codec: cannot read ${type.kind} as a scalar`);
  switch (spec.name) {
    case 'bool': return buf.readUInt8(at) !== 0;
    case 'byte':
    case 'int8': return buf.readInt8(at);
    case 'ubyte':
    case 'uint8': return buf.readUInt8(at);
    case 'short':
    case 'int16': return buf.readInt16LE(at);
    case 'ushort':
    case 'uint16': return buf.readUInt16LE(at);
    case 'int':
    case 'int32': return buf.readInt32LE(at);
    case 'uint':
    case 'uint32': return buf.readUInt32LE(at);
    case 'long':
    case 'int64': return buf.readBigInt64LE(at);
    case 'ulong':
    case 'uint64': return buf.readBigUInt64LE(at);
    case 'float':
    case 'float32': return buf.readFloatLE(at);
    case 'double':
    case 'float64': return buf.readDoubleLE(at);
    default: throw new Error(`jsfb-codec: unsupported scalar type '${spec.name}'`);
  }
}

function writeScalar(buf, at, value, type) {
  const spec = scalarSpec(type);
  if (!spec) throw new Error(`jsfb-codec: cannot write ${type.kind} as a scalar`);
  if (typeof value === 'bigint') {
    if (!spec.signed && value < 0n) throw new Error(`jsfb-codec: negative value for unsigned scalar ${spec.name}`);
    if (spec.name === 'long' || spec.name === 'int64') {
      if (value < -(2n ** 63n) || value > 2n ** 63n - 1n) throw new Error('jsfb-codec: int64 overflow');
      buf.writeBigInt64LE(value, at);
    } else if (spec.name === 'ulong' || spec.name === 'uint64') {
      if (value > 2n ** 64n - 1n) throw new Error('jsfb-codec: uint64 overflow');
      buf.writeBigUInt64LE(value, at);
    } else {
      throw new Error(`jsfb-codec: bigint value for non-64-bit scalar ${spec.name}`);
    }
    return;
  }
  if (typeof value === 'boolean') {
    buf.writeUInt8(value ? 1 : 0, at);
    return;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`jsfb-codec: expected a finite number for ${spec.name}, got ${value}`);
  }
  switch (spec.name) {
    case 'bool': buf.writeUInt8(value ? 1 : 0, at); break;
    case 'byte':
    case 'int8': buf.writeInt8(value, at); break;
    case 'ubyte':
    case 'uint8': buf.writeUInt8(value, at); break;
    case 'short':
    case 'int16': buf.writeInt16LE(value, at); break;
    case 'ushort':
    case 'uint16': buf.writeUInt16LE(value, at); break;
    case 'int':
    case 'int32': buf.writeInt32LE(value, at); break;
    case 'uint':
    case 'uint32': buf.writeUInt32LE(value, at); break;
    case 'long':
    case 'int64': buf.writeBigInt64LE(BigInt(value), at); break;
    case 'ulong':
    case 'uint64': buf.writeBigUInt64LE(BigInt(value), at); break;
    case 'float':
    case 'float32': buf.writeFloatLE(value, at); break;
    case 'double':
    case 'float64': buf.writeDoubleLE(value, at); break;
    default: throw new Error(`jsfb-codec: unsupported scalar type '${spec.name}'`);
  }
}

function typeLabel(type) {
  if (!type) return 'unknown';
  if (type.kind === 'vector') return `[${typeLabel(type.elem)}]`;
  if (type.kind === 'array') return `[${typeLabel(type.elem)}:${type.length}]`;
  return type.name;
}

// ---------------------------------------------------------------- reader ---

class JsfbReader {
  constructor(buf, schema, opts = {}) {
    this.buf = buf;
    this.schema = schema;
    this.validate = Boolean(opts.validate);
    this.ranges = [];
    this.cache = new Map();
    this.stringCache = new Map();
    this.vectorCache = new Map();
    this.structCache = new Map();
    this.unionMemberByValue = new Map();
    for (const [name, union] of schema.unions) {
      const byValue = new Map();
      for (const [member, value] of union.values) byValue.set(value, member);
      this.unionMemberByValue.set(name, byValue);
    }
  }

  cover(start, end) {
    if (end > start && end <= this.buf.length) this.ranges.push([start, end]);
  }

  readValueAt(target, type) {
    if (type.kind === 'table') return this.readTable(target, this.schema.tables.get(type.name));
    if (type.kind === 'struct') return this.readStruct(target, type);
    throw new Error(`jsfb-codec: cannot read a value of kind ${type.kind} at ${target}`);
  }

  readTable(off, tableType) {
    if (!tableType) throw new Error(`jsfb-codec: no table type for offset ${off}`);
    const key = `${tableType.name}@${off}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const t = lib.tableAt(this.buf, off);
    if (!t) throw new Error(`jsfb-codec: expected table ${tableType.name} at ${off}`);
    const rels = [];
    for (let i = 0; i < (t.vsize - 4) / 2; i += 1) rels.push(lib.u16(this.buf, t.vtable + 4 + i * 2));
    const node = {
      $kind: 'table', $type: tableType.name, $offset: off,
      $vtable: t.vtable, $vsize: t.vsize, $osize: t.osize, $rels: rels,
      $fields: {},
    };
    this.cache.set(key, node);
    this.cover(off, off + 4);
    this.cover(t.vtable, t.vtable + t.vsize);
    for (const field of tableType.fields) {
      if (field.deprecated) { node.$fields[field.name] = null; continue; }
      if (field.union) {
        node.$fields[field.name] = field.type.kind === 'union'
          ? this.readUnionField(t, field)
          : this.readUnionVectorField(t, field);
        continue;
      }
      const resolved = t.fields.find((entry) => entry.field === field.id);
      if (!resolved) { node.$fields[field.name] = null; continue; }
      node.$fields[field.name] = this.readField(field, resolved.at);
    }
    if (this.validate) {
      const known = new Set();
      for (const f of tableType.fields) {
        known.add(f.id);
        if (f.union && f.valueId !== null) known.add(f.valueId);
      }
      for (const entry of t.fields) {
        if (!known.has(entry.field)) {
          throw new Error(`jsfb-codec: table ${tableType.name}@${off} has present vtable slot ${entry.field} with no matching schema field`);
        }
      }
    }
    return node;
  }

  readUnionField(t, field) {
    const typeResolved = t.fields.find((entry) => entry.field === field.typeId) || null;
    const valueResolved = t.fields.find((entry) => entry.field === field.valueId) || null;
    let typeValue = 0;
    if (typeResolved) {
      typeValue = readScalar(this.buf, typeResolved.at, field.type.base);
      this.cover(typeResolved.at, typeResolved.at + field.type.base.size);
    }
    let valueNode = null;
    if (valueResolved && typeValue !== 0) {
      this.cover(valueResolved.at, valueResolved.at + 4);
      const rel = lib.u32(this.buf, valueResolved.at);
      if (rel) {
        const memberName = this.unionMemberByValue.get(field.type.name).get(typeValue);
        const memberType = this.schema.tables.get(memberName) || this.schema.structs.get(memberName);
        if (!memberType) throw new Error(`jsfb-codec: union ${field.type.name} member '${memberName}' (type ${typeValue}) is not a table or struct`);
        valueNode = this.readValueAt(valueResolved.at + rel, memberType);
      }
    }
    return {
      $kind: 'field', $name: field.name, $id: field.id, $type: field.type,
      $at: typeResolved ? typeResolved.at : null, $size: field.type.base.size,
      $value: { $type: typeValue, $node: valueNode },
      $valueAt: valueResolved ? valueResolved.at : null,
    };
  }

  readUnionVectorField(t, field) {
    const unionType = field.type.elem;
    const typeResolved = t.fields.find((entry) => entry.field === field.typeId) || null;
    const valueResolved = t.fields.find((entry) => entry.field === field.valueId) || null;
    let typeVectorOffset = null;
    let valueVectorOffset = null;
    let count = 0;
    const typeValues = [];
    const valueNodes = [];
    if (typeResolved) {
      this.cover(typeResolved.at, typeResolved.at + 4);
      typeVectorOffset = typeResolved.at + lib.u32(this.buf, typeResolved.at);
      if (typeVectorOffset < 0 || typeVectorOffset + 4 > this.buf.length) throw new Error(`jsfb-codec: union type vector at ${typeVectorOffset} out of bounds`);
      count = lib.u32(this.buf, typeVectorOffset);
      this.cover(typeVectorOffset, typeVectorOffset + 4);
      if (count > 0) {
        if (typeVectorOffset + 4 + count * unionType.base.size > this.buf.length) throw new Error(`jsfb-codec: union type vector at ${typeVectorOffset} overruns buffer`);
        this.cover(typeVectorOffset + 4, typeVectorOffset + 4 + count * unionType.base.size);
        for (let i = 0; i < count; i += 1) typeValues.push(readScalar(this.buf, typeVectorOffset + 4 + i * unionType.base.size, unionType.base));
      }
    }
    if (valueResolved) {
      this.cover(valueResolved.at, valueResolved.at + 4);
      valueVectorOffset = valueResolved.at + lib.u32(this.buf, valueResolved.at);
      if (valueVectorOffset < 0 || valueVectorOffset + 4 > this.buf.length) throw new Error(`jsfb-codec: union value vector at ${valueVectorOffset} out of bounds`);
      const valueCount = lib.u32(this.buf, valueVectorOffset);
      this.cover(valueVectorOffset, valueVectorOffset + 4);
      if (valueCount > 0) {
        if (valueVectorOffset + 4 + valueCount * 4 > this.buf.length) throw new Error(`jsfb-codec: union value vector at ${valueVectorOffset} overruns buffer`);
        this.cover(valueVectorOffset + 4, valueVectorOffset + 4 + valueCount * 4);
      }
      count = Math.max(count, valueCount);
      for (let i = 0; i < valueCount; i += 1) {
        const slot = valueVectorOffset + 4 + i * 4;
        const rel = lib.u32(this.buf, slot);
        if (!rel) { valueNodes.push(null); continue; }
        const typeValue = typeValues[i] || 0;
        if (typeValue === 0) { valueNodes.push(null); continue; }
        const memberName = this.unionMemberByValue.get(unionType.name).get(typeValue);
        const memberType = this.schema.tables.get(memberName) || this.schema.structs.get(memberName);
        if (!memberType) throw new Error(`jsfb-codec: union ${unionType.name} member '${memberName}' (type ${typeValue}) is not a table or struct`);
        valueNodes.push(this.readValueAt(slot + rel, memberType));
      }
    }
    const node = {
      $kind: 'unionVector', $unionType: unionType, $offset: typeVectorOffset,
      $valueOffset: valueVectorOffset, $count: count, $items: [],
    };
    for (let i = 0; i < count; i += 1) node.$items.push({ $type: typeValues[i] || 0, $node: valueNodes[i] || null });
    return {
      $kind: 'field', $name: field.name, $id: field.id, $type: field.type,
      $at: typeResolved ? typeResolved.at : null, $size: 4,
      $value: node, $valueAt: valueResolved ? valueResolved.at : null,
    };
  }

  readField(field, at) {
    const type = field.type;
    if (type.kind === 'scalar' || type.kind === 'enum') {
      this.cover(at, at + type.size);
      return { $kind: 'field', $name: field.name, $id: field.id, $type: type, $at: at, $size: type.size, $value: readScalar(this.buf, at, type) };
    }
    if (type.kind === 'string') {
      this.cover(at, at + 4);
      const rel = lib.u32(this.buf, at);
      return { $kind: 'field', $name: field.name, $id: field.id, $type: type, $at: at, $size: 4, $value: rel ? this.readString(at + rel) : null };
    }
    if (type.kind === 'table') {
      this.cover(at, at + 4);
      const rel = lib.u32(this.buf, at);
      const tableType = this.schema.tables.get(type.name);
      if (!tableType) throw new Error(`jsfb-codec: unknown table type '${type.name}'`);
      return { $kind: 'field', $name: field.name, $id: field.id, $type: type, $at: at, $size: 4, $value: rel ? this.readTable(at + rel, tableType) : null };
    }
    if (type.kind === 'vector') {
      this.cover(at, at + 4);
      const rel = lib.u32(this.buf, at);
      return { $kind: 'field', $name: field.name, $id: field.id, $type: type, $at: at, $size: 4, $value: rel ? this.readVector(at + rel, type) : null };
    }
    if (type.kind === 'struct') {
      return { $kind: 'field', $name: field.name, $id: field.id, $type: type, $at: at, $size: type.size, $value: this.readStruct(at, type) };
    }
    if (type.kind === 'array') {
      return { $kind: 'field', $name: field.name, $id: field.id, $type: type, $at: at, $size: type.size, $value: this.readArray(at, type) };
    }
    throw new Error(`jsfb-codec: unsupported field type ${typeLabel(type)} for ${field.name}`);
  }

  readString(off) {
    if (off < 0 || off + 4 > this.buf.length) throw new Error(`jsfb-codec: string offset ${off} out of bounds`);
    const cached = this.stringCache.get(off);
    if (cached) return cached;
    const length = lib.u32(this.buf, off);
    if (off + 4 + length + 1 > this.buf.length) throw new Error(`jsfb-codec: string at ${off} overruns buffer`);
    this.cover(off, off + 4 + length + 1);
    const node = { $kind: 'string', $offset: off, $length: length, $value: this.buf.toString('utf8', off + 4, off + 4 + length) };
    this.stringCache.set(off, node);
    return node;
  }

  readVector(off, vectorType) {
    if (off < 0 || off + 4 > this.buf.length) throw new Error(`jsfb-codec: vector offset ${off} out of bounds`);
    const cached = this.vectorCache.get(off);
    if (cached) return cached;
    const count = lib.u32(this.buf, off);
    this.cover(off, off + 4);
    const elem = vectorType.elem;
    const node = { $kind: 'vector', $elemType: elem, $offset: off, $count: count, $items: [] };
    this.vectorCache.set(off, node);
    if (count === 0) return node;
    if (elem.kind === 'scalar' || elem.kind === 'enum') {
      if (off + 4 + count * elem.size > this.buf.length) throw new Error(`jsfb-codec: scalar vector at ${off} overruns buffer`);
      this.cover(off + 4, off + 4 + count * elem.size);
      for (let i = 0; i < count; i += 1) node.$items.push(readScalar(this.buf, off + 4 + i * elem.size, elem));
      return node;
    }
    if (elem.kind === 'struct') {
      if (off + 4 + count * elem.size > this.buf.length) throw new Error(`jsfb-codec: struct vector at ${off} overruns buffer`);
      this.cover(off + 4, off + 4 + count * elem.size);
      for (let i = 0; i < count; i += 1) node.$items.push(this.readStruct(off + 4 + i * elem.size, elem));
      return node;
    }
    if (elem.kind === 'string' || elem.kind === 'table') {
      if (off + 4 + count * 4 > this.buf.length) throw new Error(`jsfb-codec: offset vector at ${off} overruns buffer`);
      for (let i = 0; i < count; i += 1) {
        const slot = off + 4 + i * 4;
        this.cover(slot, slot + 4);
        const rel = lib.u32(this.buf, slot);
        if (!rel) { node.$items.push(null); continue; }
        const target = slot + rel;
        node.$items.push(elem.kind === 'string' ? this.readString(target) : this.readTable(target, this.schema.tables.get(elem.name)));
      }
      return node;
    }
    throw new Error(`jsfb-codec: unsupported vector element ${typeLabel(elem)}`);
  }

  readStruct(off, structType) {
    if (off < 0 || off + structType.size > this.buf.length) throw new Error(`jsfb-codec: struct ${structType.name} at ${off} overruns buffer`);
    const cacheKey = `${structType.name}@${off}`;
    const cached = this.structCache.get(cacheKey);
    if (cached) return cached;
    const node = { $kind: 'struct', $type: structType.name, $offset: off, $fields: {} };
    this.structCache.set(cacheKey, node);
    this.cover(off, off + structType.size);
    for (const field of structType.fields) {
      const at = off + field.offset;
      if (field.type.kind === 'scalar' || field.type.kind === 'enum') {
        this.cover(at, at + field.type.size);
        node.$fields[field.name] = { $kind: 'field', $name: field.name, $id: null, $type: field.type, $at: at, $size: field.type.size, $value: readScalar(this.buf, at, field.type) };
      } else if (field.type.kind === 'struct') {
        node.$fields[field.name] = { $kind: 'field', $name: field.name, $id: null, $type: field.type, $at: at, $size: field.type.size, $value: this.readStruct(at, field.type) };
      } else if (field.type.kind === 'array') {
        node.$fields[field.name] = { $kind: 'field', $name: field.name, $id: null, $type: field.type, $at: at, $size: field.type.size, $value: this.readArray(at, field.type) };
      } else {
        throw new Error(`jsfb-codec: struct ${structType.name}.${field.name} has unsupported type ${typeLabel(field.type)}`);
      }
    }
    return node;
  }

  readArray(off, type) {
    const node = { $kind: 'array', $elemType: type.elem, $offset: off, $length: type.length, $items: [] };
    this.cover(off, off + type.size);
    for (let i = 0; i < type.length; i += 1) {
      const at = off + i * type.elem.size;
      if (type.elem.kind === 'scalar' || type.elem.kind === 'enum') node.$items.push(readScalar(this.buf, at, type.elem));
      else if (type.elem.kind === 'struct') node.$items.push(this.readStruct(at, type.elem));
      else throw new Error(`jsfb-codec: unsupported array element ${typeLabel(type.elem)}`);
    }
    return node;
  }
}

function computeRawSpans(buf, ranges) {
  const sorted = ranges.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const spans = [];
  let pos = 0;
  for (const [start, end] of sorted) {
    if (start > pos) spans.push({ start: pos, end: start, bytes: Buffer.from(buf.subarray(pos, start)) });
    pos = Math.max(pos, end);
    if (pos >= buf.length) break;
  }
  if (pos < buf.length) spans.push({ start: pos, end: buf.length, bytes: Buffer.from(buf.subarray(pos)) });
  return spans;
}

function readJsfb(buf, schema, opts = {}) {
  if (!Buffer.isBuffer(buf)) throw new TypeError('readJsfb: expected a Buffer');
  const header = lib.readHeader(buf, null);
  if (schema.fileIdentifier && header.ident !== schema.fileIdentifier) {
    throw new Error(`jsfb-codec: schema file_identifier '${schema.fileIdentifier}' does not match file ident '${header.ident}'`);
  }
  if (opts.expectedIdent && header.ident !== opts.expectedIdent) {
    throw new Error(`jsfb-codec: expected ident '${opts.expectedIdent}', saw '${header.ident}'`);
  }
  const rootType = schema.tables.get(schema.rootType);
  if (!rootType) throw new Error(`jsfb-codec: root_type '${schema.rootType}' is not a table`);
  const reader = new JsfbReader(buf, schema, opts);
  reader.cover(0, 8);
  const root = reader.readTable(header.root, rootType);
  const rawSpans = computeRawSpans(buf, reader.ranges);
  return {
    ident: header.ident,
    rootOffset: header.root,
    length: buf.length,
    root,
    rawSpans,
    schema,
  };
}

// ---------------------------------------------------------------- writer ---

class JsfbWriter {
  constructor(buf, schema) {
    this.buf = buf;
    this.schema = schema;
    this.visited = new Set();
  }

  writeTable(node) {
    if (this.visited.has(node)) return;
    this.visited.add(node);
    this.buf.writeInt32LE(node.$offset - node.$vtable, node.$offset);
    this.buf.writeUInt16LE(node.$vsize, node.$vtable);
    this.buf.writeUInt16LE(node.$osize, node.$vtable + 2);
    for (let i = 0; i < node.$rels.length; i += 1) this.buf.writeUInt16LE(node.$rels[i], node.$vtable + 4 + i * 2);
    for (const name of Object.keys(node.$fields)) {
      const field = node.$fields[name];
      if (field) this.writeField(field);
    }
  }

  writeField(field) {
    const type = field.$type;
    if (type.kind === 'union') { this.writeUnionField(field); return; }
    if (type.kind === 'vector' && type.elem.kind === 'union') { this.writeUnionVectorField(field); return; }
    if (type.kind === 'scalar' || type.kind === 'enum') {
      writeScalar(this.buf, field.$at, field.$value, type);
      return;
    }
    const value = field.$value;
    if (type.kind === 'string' || type.kind === 'table' || type.kind === 'vector') {
      if (!value) {
        if (field.$at !== null) this.buf.writeUInt32LE(0, field.$at);
        return;
      }
      this.buf.writeUInt32LE(value.$offset - field.$at, field.$at);
      if (type.kind === 'string') this.writeString(value);
      else if (type.kind === 'table') this.writeTable(value);
      else this.writeVector(value);
      return;
    }
    if (type.kind === 'struct') {
      this.writeStruct(value);
      return;
    }
    if (type.kind === 'array') {
      for (let i = 0; i < type.length; i += 1) {
        const elemAt = value.$offset + i * type.elem.size;
        if (type.elem.kind === 'scalar' || type.elem.kind === 'enum') writeScalar(this.buf, elemAt, value.$items[i], type.elem);
        else if (type.elem.kind === 'struct') this.writeStruct(value.$items[i]);
        else throw new Error(`jsfb-codec: unsupported array element ${typeLabel(type.elem)}`);
      }
      return;
    }
    throw new Error(`jsfb-codec: cannot write field type ${typeLabel(type)}`);
  }

  writeUnionField(field) {
    if (field.$at !== null) writeScalar(this.buf, field.$at, field.$value.$type, field.$type.base);
    const node = field.$value.$node;
    if (field.$value.$type !== 0 && node && field.$valueAt !== null) {
      this.buf.writeUInt32LE(node.$offset - field.$valueAt, field.$valueAt);
      if (node.$kind === 'table') this.writeTable(node);
      else if (node.$kind === 'struct') this.writeStruct(node);
      else throw new Error(`jsfb-codec: union value node has kind ${node.$kind}`);
    }
  }

  writeUnionVectorField(field) {
    const node = field.$value;
    const unionType = node.$unionType;
    if (field.$at !== null) this.buf.writeUInt32LE(node.$offset - field.$at, field.$at);
    const typeVector = {
      $kind: 'vector', $elemType: unionType.base, $offset: node.$offset,
      $count: node.$count, $items: node.$items.map((item) => item.$type),
    };
    this.writeVector(typeVector);
    if (field.$valueAt !== null) this.buf.writeUInt32LE(node.$valueOffset - field.$valueAt, field.$valueAt);
    const valueVector = {
      $kind: 'vector', $elemType: { kind: 'table' }, $offset: node.$valueOffset,
      $count: node.$count, $items: node.$items.map((item) => item.$node),
    };
    this.writeVector(valueVector);
  }

  writeVector(node) {
    this.buf.writeUInt32LE(node.$count, node.$offset);
    const elem = node.$elemType;
    if (elem.kind === 'scalar' || elem.kind === 'enum') {
      for (let i = 0; i < node.$count; i += 1) writeScalar(this.buf, node.$offset + 4 + i * elem.size, node.$items[i], elem);
      return;
    }
    if (elem.kind === 'struct') {
      for (let i = 0; i < node.$count; i += 1) this.writeStruct(node.$items[i]);
      return;
    }
    if (elem.kind === 'string' || elem.kind === 'table') {
      for (let i = 0; i < node.$count; i += 1) {
        const slot = node.$offset + 4 + i * 4;
        const item = node.$items[i];
        if (!item) { this.buf.writeUInt32LE(0, slot); continue; }
        this.buf.writeUInt32LE(item.$offset - slot, slot);
        if (elem.kind === 'string') this.writeString(item);
        else this.writeTable(item);
      }
      return;
    }
    throw new Error(`jsfb-codec: cannot write vector of ${typeLabel(elem)}`);
  }

  writeString(node) {
    if (this.visited.has(node)) return;
    this.visited.add(node);
    this.buf.writeUInt32LE(node.$length, node.$offset);
    this.buf.write(node.$value, node.$offset + 4, node.$length, 'utf8');
    this.buf.writeUInt8(0, node.$offset + 4 + node.$length);
  }

  writeStruct(node) {
    if (this.visited.has(node)) return;
    this.visited.add(node);
    for (const name of Object.keys(node.$fields)) this.writeField(node.$fields[name]);
  }
}

function writeJsfb(model, schema, opts = {}) {
  const length = opts.length || model.length;
  const out = Buffer.alloc(length, 0);
  out.writeUInt32LE(model.rootOffset, 0);
  out.write(model.ident, 4, 'ascii');
  for (const span of model.rawSpans) span.bytes.copy(out, span.start);
  const writer = new JsfbWriter(out, schema);
  writer.writeTable(model.root);
  return out;
}

// ------------------------------------------------------------------ json ---

function jsonSafe(value) {
  if (typeof value === 'bigint') return value.toString();
  return value;
}

function fieldToJson(field) {
  if (!field) return null;
  const type = field.$type;
  if (type.kind === 'union') {
    const node = field.$value.$node;
    return {
      name: field.$name,
      type: typeLabel(type),
      at: field.$at,
      unionType: jsonSafe(field.$value.$type),
      value: node ? valueToJson(node) : null,
    };
  }
  if (type.kind === 'vector' && type.elem.kind === 'union') {
    const node = field.$value;
    return {
      name: field.$name,
      type: typeLabel(type),
      at: field.$at,
      unionVectorAt: node.$valueOffset,
      count: node.$count,
      items: node.$items.map((item) => ({
        unionType: jsonSafe(item.$type),
        value: item.$node ? valueToJson(item.$node) : null,
      })),
    };
  }
  return {
    name: field.$name,
    type: typeLabel(type),
    at: field.$at,
    value: valueToJson(field.$value),
  };
}

function valueToJson(node) {
  if (node === null || node === undefined) return null;
  if (typeof node === 'number' || typeof node === 'boolean' || typeof node === 'string') return jsonSafe(node);
  if (node.$kind === 'string') return { string: node.$value, at: node.$offset };
  if (node.$kind === 'table') {
    const fields = {};
    for (const name of Object.keys(node.$fields)) fields[name] = fieldToJson(node.$fields[name]);
    return { table: node.$type, at: node.$offset, fields };
  }
  if (node.$kind === 'struct') {
    const fields = {};
    for (const name of Object.keys(node.$fields)) fields[name] = fieldToJson(node.$fields[name]);
    return { struct: node.$type, at: node.$offset, fields };
  }
  if (node.$kind === 'vector') {
    return {
      vector: typeLabel(node.$elemType),
      at: node.$offset,
      count: node.$count,
      items: node.$items.map(valueToJson),
    };
  }
  if (node.$kind === 'array') {
    return {
      array: typeLabel(node.$elemType),
      at: node.$offset,
      items: node.$items.map(valueToJson),
    };
  }
  if (node.$kind === 'unionVector') {
    return {
      unionVector: node.$unionType.name,
      at: node.$offset,
      valueAt: node.$valueOffset,
      count: node.$count,
      items: node.$items.map((item) => ({
        unionType: jsonSafe(item.$type),
        value: item.$node ? valueToJson(item.$node) : null,
      })),
    };
  }
  throw new Error(`jsfb-codec: cannot serialize node kind ${node.$kind}`);
}

function modelToJson(model) {
  return {
    ident: model.ident,
    rootOffset: model.rootOffset,
    length: model.length,
    root: valueToJson(model.root),
  };
}

function modelToPrettyJson(model) {
  return JSON.stringify(modelToJson(model), null, 2);
}

// ------------------------------------------------------------------ edit ---

// Resolve a dotted/indexed path against the model. Returns the field node.
// Path syntax: root.<field>[.<field>...[<index>]]. Example:
//   root.entrance_motions.data[3].id
function resolvePath(model, path) {
  const parts = String(path).trim().split(/\.|(?=\[)/);
  if (parts[0] !== 'root') throw new Error(`edit: path must start with 'root', got '${parts[0]}'`);
  let node = model.root;
  let field = null;
  for (let i = 1; i < parts.length; i += 1) {
    const part = parts[i];
    const indexMatch = part.match(/^\[(\d+)\]$/);
    if (indexMatch) {
      if (!node || (node.$kind !== 'vector' && node.$kind !== 'unionVector' && node.$kind !== 'array')) {
        throw new Error(`edit: index into non-vector at '${part}'`);
      }
      const item = node.$items[Number(indexMatch[1])];
      if (!item) throw new Error(`edit: no item ${indexMatch[1]} in vector`);
      node = node.$kind === 'unionVector' ? item.$node : item;
      if (!node) throw new Error(`edit: union vector item ${indexMatch[1]} has no value`);
      continue;
    }
    if (!node || node.$kind !== 'table') throw new Error(`edit: cannot access field '${part}' on ${node ? node.$kind : 'nothing'}`);
    field = node.$fields[part];
    if (!field) throw new Error(`edit: field '${part}' is absent (default) at this table`);
    const value = field.$value;
    if (field.$type.kind === 'union') {
      if (value.$type === 0 || !value.$node) throw new Error(`edit: union field '${part}' has no value`);
      node = value.$node;
      continue;
    }
    node = value;
  }
  return { node, field };
}

function setPath(model, path, value) {
  const { node, field } = resolvePath(model, path);
  if (!field) throw new Error(`edit: path '${path}' does not resolve to a field`);
  const type = field.$type;
  if (type.kind === 'scalar' || type.kind === 'enum') {
    field.$value = value;
    return { kind: 'scalar', at: field.$at, size: field.$size };
  }
  if (type.kind === 'string') {
    const encoded = Buffer.from(String(value), 'utf8');
    if (encoded.length !== field.$value.$length) {
      throw new Error(`edit: string length change (${field.$value.$length} -> ${encoded.length}) requires a rebuild; in-place edit only`);
    }
    // Mutate the shared string node in place: several fields may reference the
    // same offset, and an in-place edit must change every reference.
    field.$value.$value = String(value);
    field.$value.$length = encoded.length;
    return { kind: 'string', at: field.$value.$offset, size: encoded.length };
  }
  throw new Error(`edit: cannot set ${typeLabel(type)} field '${path}' in place`);
}

module.exports = {
  readJsfb,
  writeJsfb,
  modelToJson,
  modelToPrettyJson,
  resolvePath,
  setPath,
  readScalar,
  writeScalar,
  typeLabel,
  JsfbReader,
  JsfbWriter,
};
