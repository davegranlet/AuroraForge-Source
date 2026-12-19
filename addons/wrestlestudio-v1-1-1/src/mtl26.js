#!/usr/bin/env node
'use strict';
// Aurora Forge — 2K26 material library codec (.mtls, "MTLs" v6, "MTL!" v4).
//
// Independent implementation from the measured container layout. A library is a
// global material-name table, a table of contents (one u64 key + one u16 name
// offset per material) and one "MTL!" block per material. Each block carries a
// local string table (shader, technique, parameter names, texture names), a
// 20-byte head, a descriptor run (name offset / name hash / type per parameter),
// a 16-byte-aligned data area and a trailing value run.
//
// Parameter types: 0 int, 2 float, 3 vec2, 4 vec3, 5 vec4, 6 texture name,
// 7 texture path hash. Type 6 and 7 come in pairs for a map slot.
//
// The reader stores the per-parameter name hash and the raw head words, so a
// parsed file re-emits byte-identically without any external hash table. A
// parameter added to a new document needs an explicit hash (parse one first, or
// pass `hashTable`); the writer refuses to guess one.

const fs = require('node:fs');

const FILE_MAGIC = 0x734c544d; // "MTLs"
const BLOCK_MAGIC = 0x214c544d; // "MTL!"
const FILE_VERSION = 6;
const BLOCK_VERSION = 4;

const TYPE_FLOATS = { 3: 2, 4: 3, 5: 4 };
const TYPE_NAMES = {
  0: 'int',
  1: 'bool',
  2: 'float',
  3: 'vec2',
  4: 'vec3',
  5: 'vec4',
  6: 'texture',
  7: 'texture-hash',
};

const align4 = (n) => (n + 3) & ~3;
const align16 = (n) => (n + 15) & ~15;

function fail(message) {
  throw new Error(`mtl26: ${message}`);
}

function u16(buffer, offset) {
  if (offset + 2 > buffer.length) fail(`u16 at ${offset} is past the end`);
  return buffer.readUInt16LE(offset);
}

function u32(buffer, offset) {
  if (offset + 4 > buffer.length) fail(`u32 at ${offset} is past the end`);
  return buffer.readUInt32LE(offset);
}

function i32(buffer, offset) {
  if (offset + 4 > buffer.length) fail(`i32 at ${offset} is past the end`);
  return buffer.readInt32LE(offset);
}

function f32(buffer, offset) {
  if (offset + 4 > buffer.length) fail(`f32 at ${offset} is past the end`);
  return buffer.readFloatLE(offset);
}

function u64(buffer, offset) {
  if (offset + 8 > buffer.length) fail(`u64 at ${offset} is past the end`);
  return buffer.readBigUInt64LE(offset);
}

function cstring(table, offset, what) {
  if (!Number.isInteger(offset) || offset < 0) fail(`${what} offset ${offset} is invalid`);
  if (offset > table.length) fail(`${what} offset ${offset} is past its string table (${table.length} bytes)`);
  if (offset === table.length) return '';
  let end = table.indexOf(0, offset);
  if (end < 0) end = table.length;
  return table.subarray(offset, end).toString('latin1');
}

function floatBits(value) {
  const b = Buffer.allocUnsafe(4);
  b.writeFloatLE(value, 0);
  return b.readUInt32LE(0);
}

function bitsFloat(bits) {
  const b = Buffer.allocUnsafe(4);
  b.writeUInt32LE(bits >>> 0, 0);
  return b.readFloatLE(0);
}

const FNV_OFFSET_BASIS = 0xCBF29CE484222325n;
const FNV_PRIME = 0x100000001B3n;
const U64_MASK = (1n << 64n) - 1n;

// FNV-1a 64-bit over the lowercased text, byte by byte. This is the hash the
// game uses for the table-of-contents key of a reference-based material: the
// virtual path "<game root>/<...>/Materials/<name>.jmtl" in lower case.
function fnv1a64Lower(text) {
  let hash = FNV_OFFSET_BASIS;
  for (const ch of String(text).toLowerCase()) {
    hash ^= BigInt(ch.charCodeAt(0) & 0xff);
    hash = (hash * FNV_PRIME) & U64_MASK;
  }
  return hash;
}

// TOC key for a material in a reference-based (.jmtl) library.
function jmtlPathKey(relativeDir, materialName) {
  const dir = String(relativeDir).replace(/\\/g, '/').replace(/\/+$/, '');
  return fnv1a64Lower(`${dir}/Materials/${materialName}.jmtl`);
}

function readMaterialBlock(buffer, start, materialName, globalNames, nameOffset) {
  if (start + 12 > buffer.length) fail(`material ${materialName} block is truncated`);
  if (buffer.readUInt32LE(start) !== BLOCK_MAGIC) fail(`material ${materialName} is missing the MTL! magic`);
  const blockVersion = u32(buffer, start + 4);
  const stringBytes = u32(buffer, start + 8);
  if (blockVersion !== BLOCK_VERSION) fail(`material ${materialName} has MTL! version ${blockVersion}, expected ${BLOCK_VERSION}`);
  const stringsStart = start + 12;
  if (stringsStart + stringBytes > buffer.length) fail(`material ${materialName} string table exceeds the file`);
  const strings = buffer.subarray(stringsStart, stringsStart + stringBytes);

  const headAt = align4(stringsStart + stringBytes);
  if (headAt + 20 > buffer.length) fail(`material ${materialName} head is truncated`);
  const a = u32(buffer, headAt);
  const b = u32(buffer, headAt + 4);
  const c = u32(buffer, headAt + 8);
  const paramCount = u32(buffer, headAt + 12);
  const dataBytes = u32(buffer, headAt + 16);
  const base = headAt + 20;

  if (paramCount > 65536) fail(`material ${materialName} declares ${paramCount} parameters`);
  if (base + dataBytes > buffer.length) fail(`material ${materialName} data area exceeds the file`);

  const descriptorBytes = paramCount * 9;
  if (base + descriptorBytes > buffer.length) fail(`material ${materialName} descriptors are truncated`);
  const nameOffsets = [];
  const nameHashes = [];
  const types = [];
  for (let i = 0; i < paramCount; i += 1) nameOffsets.push(u32(buffer, base + i * 4));
  for (let i = 0; i < paramCount; i += 1) nameHashes.push(u32(buffer, base + paramCount * 4 + i * 4));
  for (let i = 0; i < paramCount; i += 1) types.push(buffer.readUInt8(base + paramCount * 8 + i));

  const end = base + dataBytes;
  if (end < paramCount * 4) fail(`material ${materialName} value run is truncated`);
  const valuesAt = end - paramCount * 4;

  const shader = cstring(strings, 0, `${materialName} shader`);
  const technique = cstring(strings, shader.length + 1, `${materialName} technique`);
  const params = [];
  for (let i = 0; i < paramCount; i += 1) {
    const type = types[i];
    const raw = u32(buffer, valuesAt + i * 4);
    const name = cstring(strings, nameOffsets[i], `${materialName} parameter name`);
    const hash = nameHashes[i];
    let value;
    if (type === 0) value = raw >>> 0;
    else if (type === 2) value = bitsFloat(raw);
    else if (type === 6) value = cstring(strings, raw, `${materialName} texture name`);
    else if (type === 7) {
      if (base + raw + 8 > buffer.length) fail(`${materialName}.${name} texture hash is past the end`);
      value = u64(buffer, base + raw);
    } else if (TYPE_FLOATS[type]) {
      const count = TYPE_FLOATS[type];
      if (base + raw + count * 4 > buffer.length) fail(`${materialName}.${name} vector is past the end`);
      value = Array.from({ length: count }, (_, k) => f32(buffer, base + raw + k * 4));
    } else {
      fail(`${materialName}.${name} has unknown parameter type ${type}`);
    }
    params.push({ name, type, hash, value });
  }

  const material = {
    name: cstring(globalNames, nameOffset, 'material name'),
    shader,
    technique,
    head: [a, b, c],
    params,
  };
  return { material, next: align4(end) };
}

function parse(buffer) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
  if (buffer.length < 12) fail('file is shorter than the 12-byte MTLs header');
  if (buffer.readUInt32LE(0) !== FILE_MAGIC) fail('not an MTLs material library');
  const version = u32(buffer, 4);
  if (version !== FILE_VERSION) fail(`MTLs version ${version}, expected ${FILE_VERSION}`);
  const nameBytes = u32(buffer, 8);
  if (12 + nameBytes > buffer.length) fail('global name table exceeds the file');
  const globalNames = buffer.subarray(12, 12 + nameBytes);

  let offset = align4(12 + nameBytes);
  const count = u32(buffer, offset);
  offset += 4;
  if (count > 100000) fail(`material count ${count} is implausible`);
  if (offset + count * 10 > buffer.length) fail('table of contents exceeds the file');
  const keys = [];
  for (let i = 0; i < count; i += 1) keys.push(u64(buffer, offset + i * 8));
  offset += count * 8;
  const nameOffsets = [];
  for (let i = 0; i < count; i += 1) nameOffsets.push(u16(buffer, offset + i * 2));
  offset = align4(offset + count * 2);

  const materials = [];
  for (let i = 0; i < count; i += 1) {
    const { material, next } = readMaterialBlock(buffer, offset, `material ${i}`, globalNames, nameOffsets[i]);
    material.key = keys[i];
    materials.push(material);
    offset = next;
  }
  if (offset > buffer.length) fail('material blocks overrun the file');
  return { version, names: [...new Set(materials.map((m) => m.name))], materials };
}

function buildBlock(material, hashFor) {
  const n = material.params.length;
  const chunks = [];
  let blobLength = 0;
  const at = new Map();
  const add = (text, reuse) => {
    if (reuse && at.has(text)) return at.get(text);
    const offset = blobLength;
    const piece = Buffer.from(text, 'latin1');
    chunks.push(piece, Buffer.from([0]));
    blobLength += piece.length + 1;
    at.set(text, offset);
    return offset;
  };

  const shaderOffset = add(material.shader, false);
  if (material.shader || n > 0) add(material.technique, false);
  const nameOffsets = material.params.map((p) => add(p.name, false));
  const textureOffsets = new Map();
  for (const p of material.params) {
    if (p.type === 6 && !textureOffsets.has(p.value)) textureOffsets.set(p.value, add(p.value, false));
  }

  const headAt = 12 + align4(blobLength);
  const dataStart = align16(n * 9);
  const dataChunks = [];
  let dataLength = 0;
  const where = new Array(n).fill(0);
  for (const group of [5, 7, 4, 3]) {
    for (let i = 0; i < n; i += 1) {
      const p = material.params[i];
      if (p.type !== group) continue;
      where[i] = dataStart + dataLength;
      if (group === 7) {
        const b = Buffer.allocUnsafe(8);
        b.writeBigUInt64LE(BigInt(p.value), 0);
        dataChunks.push(b);
        dataLength += 8;
      } else {
        const count = TYPE_FLOATS[group];
        const b = Buffer.allocUnsafe(count * 4);
        for (let k = 0; k < count; k += 1) b.writeFloatLE(p.value[k], k * 4);
        dataChunks.push(b);
        dataLength += count * 4;
      }
    }
  }

  const values = [];
  for (let i = 0; i < n; i += 1) {
    const p = material.params[i];
    if (p.type === 2) values.push(floatBits(p.value));
    else if (p.type === 0) values.push(p.value >>> 0);
    else if (p.type === 6) values.push(textureOffsets.get(p.value));
    else values.push(where[i]);
  }

  const hashes = material.params.map((p) => {
    const hash = p.hash !== undefined ? p.hash : hashFor(p.name);
    if (hash === undefined || hash === null) {
      fail(`no name hash known for parameter "${p.name}"; parse a library first or pass a hash table`);
    }
    return Number(hash) >>> 0;
  });

  const body = Buffer.alloc(dataStart + dataLength + n * 4);
  let cursor = 0;
  for (const v of nameOffsets) { body.writeUInt32LE(v >>> 0, cursor); cursor += 4; }
  for (const v of hashes) { body.writeUInt32LE(v >>> 0, cursor); cursor += 4; }
  for (const p of material.params) { body.writeUInt8(p.type & 0xff, cursor); cursor += 1; }
  cursor = dataStart;
  for (const chunk of dataChunks) { chunk.copy(body, cursor); cursor += chunk.length; }
  for (const v of values) { body.writeUInt32LE(v >>> 0, cursor); cursor += 4; }

  const head = Buffer.alloc(20);
  head.writeUInt32LE(material.head[0] >>> 0, 0);
  head.writeUInt32LE(material.head[1] >>> 0, 4);
  head.writeUInt32LE(material.head[2] >>> 0, 8);
  head.writeUInt32LE(n >>> 0, 12);
  head.writeUInt32LE(body.length >>> 0, 16);

  const block = Buffer.alloc(headAt + 20 + body.length);
  block.write('MTL!', 0, 'latin1');
  block.writeUInt32LE(BLOCK_VERSION, 4);
  block.writeUInt32LE(blobLength, 8);
  let at2 = 12;
  for (const chunk of chunks) { chunk.copy(block, at2); at2 += chunk.length; }
  at2 = headAt;
  head.copy(block, at2); at2 += 20;
  body.copy(block, at2);
  return block;
}

function emit(document, options = {}) {
  if (!document || !Array.isArray(document.materials)) fail('document has no materials array');
  const hashFor = typeof options.hashFor === 'function'
    ? options.hashFor
    : (name) => (options.hashTable && options.hashTable[name]);

  const nameParts = [];
  const nameOffsets = [];
  let nameBytes = 0;
  for (const material of document.materials) {
    nameOffsets.push(nameBytes);
    const piece = Buffer.from(material.name, 'latin1');
    nameParts.push(piece, Buffer.from([0]));
    nameBytes += piece.length + 1;
  }

  const headParts = [];
  let headBytes = 0;
  const push = (piece) => { headParts.push(piece); headBytes += piece.length; };
  const padTo = (boundary) => {
    const remainder = headBytes % boundary;
    if (remainder !== 0) push(Buffer.alloc(boundary - remainder));
  };
  const word = (value) => { const b = Buffer.allocUnsafe(4); b.writeUInt32LE(value >>> 0, 0); return b; };

  push(Buffer.from('MTLs', 'latin1'));
  push(word(FILE_VERSION));
  push(word(nameBytes));
  for (const piece of nameParts) push(piece);
  padTo(4);
  push(word(document.materials.length));
  for (const material of document.materials) {
    const b = Buffer.allocUnsafe(8);
    b.writeBigUInt64LE(BigInt(material.key || 0), 0);
    push(b);
  }
  for (const offset of nameOffsets) {
    const b = Buffer.allocUnsafe(2);
    b.writeUInt16LE(offset & 0xffff, 0);
    push(b);
  }
  padTo(4);

  const parts = [Buffer.concat(headParts, headBytes)];
  for (const material of document.materials) {
    parts.push(buildBlock(material, hashFor));
  }
  return Buffer.concat(parts);
}

function inspect(buffer) {
  const doc = parse(buffer);
  return {
    version: doc.version,
    materialCount: doc.materials.length,
    materials: doc.materials.map((m) => ({
      name: m.name,
      key: `0x${BigInt(m.key).toString(16)}`,
      shader: m.shader,
      technique: m.technique,
      head: m.head,
      parameters: m.params.map((p) => ({
        name: p.name,
        type: p.type,
        typeName: TYPE_NAMES[p.type] || `unknown(${p.type})`,
        nameHash: `0x${p.hash.toString(16).padStart(8, '0')}`,
        value: typeof p.value === 'bigint' ? `0x${p.value.toString(16).padStart(16, '0')}` : p.value,
      })),
    })),
  };
}

function roundtrip(buffer) {
  const doc = parse(buffer);
  const out = emit(doc);
  return { bytes: buffer.length, outBytes: out.length, identical: Buffer.compare(out, buffer) === 0, out };
}

module.exports = {
  FILE_MAGIC,
  BLOCK_MAGIC,
  FILE_VERSION,
  BLOCK_VERSION,
  TYPE_NAMES,
  parse,
  emit,
  inspect,
  roundtrip,
  fnv1a64Lower,
  jmtlPathKey,
  align4,
  align16,
};

if (require.main === module) {
  const [command, input, output] = process.argv.slice(2);
  if (command === 'inspect' && input) {
    process.stdout.write(`${JSON.stringify(inspect(fs.readFileSync(input)), null, 2)}\n`);
  } else if (command === 'roundtrip' && input && output) {
    const result = roundtrip(fs.readFileSync(input));
    fs.writeFileSync(output, result.out);
    process.stdout.write(`bytes ${result.bytes} -> ${result.outBytes} ${result.identical ? 'identical' : 'DIFFERENT'}\n`);
    if (!result.identical) process.exitCode = 1;
  } else {
    process.stderr.write('usage: node mtl26.js inspect <file> | roundtrip <in> <out>\n');
    process.exitCode = 2;
  }
}
