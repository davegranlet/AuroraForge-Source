#!/usr/bin/env node
'use strict';
// Aurora Forge — ArenaFX lights .jsfb named-parameter codec.
//
// Reads a WWE 2K26 arena lights FlatBuffer (identifier "Game") into named
// parameters using the proven field map (inventory/6th-tools/
// arenafx-lights-field-map.json) and writes named edits back in place.
//
// Clean-room: this module is Aurora-owned code. It does not load, call, copy
// or ship FXEngine.dll, and it contains no code from the add-on's Python
// sources. The field map it consumes was derived and verified independently by
// animation/tools/arenafx-lights-map.js; this module only applies it.
//
// Byte-exact contract:
//   * read + write with no edits  -> output is byte-identical to the input.
//   * read + write with edits     -> only the addressed field bytes change;
//                                    the module asserts this and re-reads.
//   * string edits must be the same byte length, because FlatBuffer offsets
//     never move. Adding/removing fields or changing a string length is out of
//     scope (that would require a FlatBuffer builder, not an in-place codec).
//
// Usage:
//   node lights-codec.js read        <file.jsfb> --map <map.json> [--out report.json]
//   node lights-codec.js edit        <file.jsfb> <out.jsfb> --map <map.json> --edit <edit.json>
//   node lights-codec.js roundtrip   <file.jsfb> <out.jsfb> --map <map.json>
//   node lights-codec.js rewrite-all <file.jsfb> <out.jsfb> --map <map.json>
//
// Edit JSON is an array of:
//   { "table": <record table offset>, "type": "Tbl_6", "key": "brightness",
//     "value": 123.5 }
// or, instead of "table", { "id": <record id>, "occurrence": 0, ... }.
// The write mode is derived from the field kind in the map (f32 -> float,
// u8/u16/u32/u64 -> int, string -> same-length string).

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const { tableAt } = require(path.join(ROOT, 'animation', 'tools', 'jsfb-append-lib.js'));
const { walkTables } = require(path.join(ROOT, 'animation', 'tools', 'jsfb-field-editor.js'));
const { slotVector } = require(path.join(ROOT, 'animation', 'tools', 'arenafx-lights-map.js'));

const SCHEMA = 'aurora-forge/arenafx-lights-codec/v1';
const IDENTIFIER = 'Game';

// Field kinds, derived from the field-map note (inventory/6th-tools/
// arenafx-lights-field-map.md), the oracle schema snapshot
// (inventory/6th-tools/arenafx-lights-schema.json) and a measurement of the
// checked-in fixture. The table exists because a FlatBuffer table's trailing
// padding can make the inferred field span wider than the real scalar (three
// fields in the fixture report a 6-byte span for a 4-byte scalar). The declared
// width is validated against the inferred span on every read and write.
const FIELD_KINDS = {
  Location_table: {
    'location.x': 'f32', 'location.y': 'f32', 'location.z': 'f32',
    'rotation.x': 'f32', 'rotation.y': 'f32', 'rotation.z': 'f32',
    'scale.x': 'f32', 'scale.y': 'f32', 'scale.z': 'f32',
  },
  Tbl_5: {
    surface_projection: 'u8', light_on_ent: 'u8', unk_1: 'u8',
    beam_on_match: 'u8', beam_on_entrance: 'u8', moving_spot_1: 'u8', moving_spot: 'u8',
  },
  Tbl_6: {
    brightness: 'f32', color_group: 'u8', unk_3: 'u8', unk_2: 'f32',
    'color.g': 'u8', 'color.b': 'u8', 'color.r': 'u8', unk_1: 'f32',
  },
  Tbl_9: { unk_1: 'f32', unk_2: 'f32', unk_3: 'f32', unk_4: 'f32', unk_5: 'f32' },
  Tbl_12: {
    anim: 'u32', unk_6: 'u8', 'unk_7.x': 'f32', unk_8: 'u32',
    'unk_7.z': 'f32', 'unk_7.y': 'f32', spot_1: 'u8',
  },
  Tbl_8: { 'identifier.type': 'string', unk_1: 'u32' },
  Tbl_2: { 'unk_1.x': 'f32', 'identifier.type': 'string', 'unk_1.z': 'f32', 'unk_1.y': 'f32' },
  Tbl_4: { unk_1: 'string' },
  Tbl_13: { lense_flare: 'u8' },
  Area_Light: { unk_3: 'u8' },
  Tbl_Spot: { param1: 'f32', param2: 'f32' },
  Spot_Light: { type: 'u8' },
};

const KIND_WIDTH = { u8: 1, u16: 2, u32: 4, u64: 8, f32: 4 };
const KIND_MODE = { u8: 'int', u16: 'int', u32: 'int', u64: 'int', f32: 'float', string: 'string' };

// The map JSON records Spot_Light with nameId null; the reference file and the
// companion field-map note both use 16. Keep the override here so the codec is
// self-contained and the discrepancy is explicit.
const NAME_ID_OVERRIDES = { 16: 'Spot_Light' };

function sha256(buf) {
  return require('node:crypto').createHash('sha256').update(buf).digest('hex').toUpperCase();
}

function loadMap(mapPath) {
  const resolved = path.resolve(String(mapPath || ''));
  if (!fs.existsSync(resolved)) throw new Error('field map not found: ' + resolved);
  const map = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  if (!map || !map.types) throw new Error('field map has no types: ' + resolved);
  const nameIdToType = new Map();
  for (const [type, spec] of Object.entries(map.types)) {
    if (spec && spec.nameId !== null && spec.nameId !== undefined) nameIdToType.set(spec.nameId, type);
  }
  for (const [id, type] of Object.entries(NAME_ID_OVERRIDES)) {
    if (!nameIdToType.has(Number(id))) nameIdToType.set(Number(id), type);
  }
  return { map, nameIdToType, mapPath: resolved };
}

function lookupKind(type, key) {
  const decl = FIELD_KINDS[type] && FIELD_KINDS[type][key];
  return decl || null;
}

// Resolve a map field path ("f0", "f0.f1", "f0#str", "f0.f0#str") against a
// payload table offset. Returns { field, kind, width, stringTarget, stringLength }.
function resolvePath(buf, tableOff, fieldPath, type, key) {
  const isString = /#str$/.test(fieldPath);
  const parts = String(fieldPath).replace(/#str$/, '').split('.');
  let t = tableAt(buf, tableOff);
  if (!t) return null;
  for (let i = 0; i < parts.length - 1; i++) {
    const id = Number(parts[i].replace(/^f/, ''));
    const f = t.fields.find((x) => x.field === id);
    if (!f || f.size !== 4) return null;
    const next = f.at + buf.readUInt32LE(f.at);
    t = tableAt(buf, next);
    if (!t) return null;
  }
  const last = Number(parts[parts.length - 1].replace(/^f/, ''));
  const field = t.fields.find((x) => x.field === last);
  if (!field) return null;
  if (isString) {
    if (field.size !== 4) return null;
    const target = field.at + buf.readUInt32LE(field.at);
    if (target <= 0 || target + 4 > buf.length) return null;
    const len = buf.readUInt32LE(target);
    if (len > 300 || target + 4 + len > buf.length) return null;
    return { field, kind: 'string', width: len, stringTarget: target + 4, stringLength: len };
  }
  const decl = lookupKind(type, key);
  if (decl) {
    const width = KIND_WIDTH[decl];
    if (!width) throw new Error(`unknown field kind ${JSON.stringify(decl)} for ${type}.${key}`);
    if (width > field.size) {
      throw new Error(`declared width ${width} for ${type}.${key} exceeds the inferred field span ${field.size}`);
    }
    return { field, kind: decl, width };
  }
  // No declared kind: fall back to the inferred span.
  if (field.size === 1) return { field, kind: 'u8', width: 1 };
  if (field.size === 2) return { field, kind: 'u16', width: 2 };
  if (field.size === 4) return { field, kind: 'u32', width: 4 };
  if (field.size === 8) return { field, kind: 'u64', width: 8 };
  return { field, kind: 'bytes', width: field.size };
}

function readValue(buf, resolved) {
  const at = resolved.field.at;
  switch (resolved.kind) {
    case 'string':
      return {
        kind: 'string', text: buf.toString('latin1', resolved.stringTarget, resolved.stringTarget + resolved.stringLength),
        at: resolved.stringTarget, size: resolved.stringLength,
      };
    case 'u8': return { kind: 'u8', int: buf.readUInt8(at), at, size: 1 };
    case 'u16': return { kind: 'u16', int: buf.readUInt16LE(at), at, size: 2 };
    case 'u32': return { kind: 'u32', int: buf.readUInt32LE(at), at, size: 4 };
    case 'u64': return { kind: 'u64', int: '0x' + Buffer.from(buf.subarray(at, at + 8)).reverse().toString('hex'), at, size: 8 };
    case 'f32': return { kind: 'f32', flt: buf.readFloatLE(at), at, size: 4 };
    default: return { kind: 'bytes', hex: buf.subarray(at, at + resolved.width).toString('hex'), at, size: resolved.width };
  }
}

function writeValue(out, resolved, value, mode) {
  mode = mode || KIND_MODE[resolved.kind];
  if (resolved.kind === 'string') {
    if (mode !== 'string') throw new Error('string field requires mode "string"');
    if (typeof value !== 'string') throw new Error('string field requires a string value');
    const bytes = Buffer.from(value, 'latin1');
    if (bytes.length !== resolved.stringLength) {
      throw new Error(`string length ${bytes.length} != field length ${resolved.stringLength}; FlatBuffer offsets cannot move`);
    }
    bytes.copy(out, resolved.stringTarget);
    return { at: resolved.stringTarget, size: bytes.length, mode: 'string', to: value };
  }
  const at = resolved.field.at;
  if (mode === 'float') {
    if (resolved.width !== 4) throw new Error(`float mode needs a 4-byte field, got ${resolved.width}`);
    const num = Number(value);
    if (!Number.isFinite(num)) throw new Error('float value must be finite');
    out.writeFloatLE(num, at);
    return { at, size: 4, mode: 'float', to: num };
  }
  if (mode === 'int') {
    const num = Number(value);
    if (!Number.isInteger(num) || num < 0) throw new Error('int value must be a non-negative integer');
    if (resolved.width === 1) { if (num > 0xff) throw new Error('u8 overflow'); out.writeUInt8(num, at); }
    else if (resolved.width === 2) { if (num > 0xffff) throw new Error('u16 overflow'); out.writeUInt16LE(num, at); }
    else if (resolved.width === 4) { if (num > 0xffffffff) throw new Error('u32 overflow'); out.writeUInt32LE(num >>> 0, at); }
    else if (resolved.width === 8) { if (num > 0xffffffffffffffffn) throw new Error('u64 overflow'); out.writeBigUInt64LE(BigInt(num), at); }
    else throw new Error(`int mode needs a 1/2/4/8-byte field, got ${resolved.width}`);
    return { at, size: resolved.width, mode: 'int', to: num };
  }
  throw new Error(`unsupported mode ${JSON.stringify(mode)} for a ${resolved.width}-byte field`);
}

// Identify light records structurally: a table with f0 (u32 id) and f3 (uoffset
// to a slot vector) whose slots carry at least one mapped property name id.
// This needs no oracle; the oracle-driven animation/tools/arenafx-lights-map.js
// remains the independent verifier for the map itself.
function parseRecords(buf, map, nameIdToType) {
  const records = [];
  const unmapped = [];
  let entries = 0;
  let values = 0;
  for (const t of walkTables(buf)) {
    const f0 = t.fields.find((f) => f.field === 0);
    const f3 = t.fields.find((f) => f.field === 3);
    if (!f0 || !f3 || f0.size !== 4 || f3.size !== 4) continue;
    const slots = slotVector(buf, t);
    if (!slots) continue;
    const known = slots.filter((s) => s && nameIdToType.has(s.nameId));
    if (!known.length) continue;
    const id = buf.readUInt32LE(f0.at);
    const rec = { table: t.table, id, entries: [] };
    for (const s of slots) {
      if (!s) continue;
      const type = nameIdToType.get(s.nameId);
      if (!type || !s.payload) {
        unmapped.push({ table: t.table, id, nameId: s.nameId });
        continue;
      }
      const spec = map.types[type];
      const entry = { nameId: s.nameId, type, payload: s.payload, values: {} };
      for (const [key, fieldPath] of Object.entries(spec.fields || {})) {
        const resolved = resolvePath(buf, s.payload, fieldPath, type, key);
        if (!resolved) {
          entry.values[key] = { path: fieldPath, missing: true };
          continue;
        }
        const v = readValue(buf, resolved);
        entry.values[key] = { path: fieldPath, ...v };
        values++;
      }
      rec.entries.push(entry);
      entries++;
    }
    records.push(rec);
  }
  return { records, unmapped, entries, values };
}

function readLights(file, mapPath) {
  const resolved = path.resolve(String(file || ''));
  if (!fs.existsSync(resolved)) throw new Error('lights file not found: ' + resolved);
  const buf = fs.readFileSync(resolved);
  const { map, nameIdToType, mapPath: mp } = loadMap(mapPath);
  const identifier = buf.length >= 8 ? buf.toString('ascii', 4, 8) : null;
  const errors = [];
  if (identifier !== IDENTIFIER) {
    errors.push(`identifier is ${JSON.stringify(identifier)}, expected ${JSON.stringify(IDENTIFIER)}`);
  }
  const tables = walkTables(buf);
  const parsed = parseRecords(buf, map, nameIdToType);
  return {
    schema: SCHEMA,
    file: resolved,
    map: mp,
    bytes: buf.length,
    sha256: sha256(buf),
    identifier,
    valid: errors.length === 0,
    errors,
    records: parsed.records,
    unmapped: parsed.unmapped,
    stats: {
      tables: tables.length,
      records: parsed.records.length,
      entries: parsed.entries,
      values: parsed.values,
      unmappedSlots: parsed.unmapped.length,
    },
  };
}

function findRecord(read, edit) {
  if (edit.table !== undefined) {
    const rec = read.records.find((r) => r.table === edit.table);
    if (!rec) throw new Error('no record at table offset ' + edit.table);
    return rec;
  }
  if (edit.id !== undefined) {
    const matches = read.records.filter((r) => r.id === edit.id);
    if (!matches.length) throw new Error('no record with id ' + edit.id);
    if (matches.length > 1 && edit.occurrence === undefined) {
      throw new Error(`record id ${edit.id} is ambiguous (${matches.length} tables); pass table offset or occurrence`);
    }
    return matches[edit.occurrence || 0];
  }
  throw new Error('edit needs a table offset or an id');
}

function applyEdits(file, out, mapPath, edits) {
  const resolvedIn = path.resolve(String(file || ''));
  if (!fs.existsSync(resolvedIn)) throw new Error('lights file not found: ' + resolvedIn);
  if (!Array.isArray(edits)) throw new Error('edits must be an array');
  const src = fs.readFileSync(resolvedIn);
  const outBuf = Buffer.from(src);
  const { map, nameIdToType } = loadMap(mapPath);
  const parsed = parseRecords(src, map, nameIdToType);
  const read = { records: parsed.records };
  const applied = [];

  for (const edit of edits) {
    if (!edit || typeof edit !== 'object') throw new Error('edit must be an object');
    const rec = findRecord(read, edit);
    const entry = rec.entries.find((e) => e.type === edit.type);
    if (!entry) throw new Error(`record ${rec.table} (id ${rec.id}) has no ${edit.type} entry`);
    const fieldPath = map.types[edit.type] && map.types[edit.type].fields[edit.key];
    if (!fieldPath) throw new Error(`key ${edit.type}.${edit.key} is not in the field map`);
    const resolved = resolvePath(src, entry.payload, fieldPath, edit.type, edit.key);
    if (!resolved) throw new Error(`field ${edit.type}.${edit.key} (${fieldPath}) is absent in record ${rec.table}`);
    const before = readValue(src, resolved);
    const write = writeValue(outBuf, resolved, edit.value, edit.mode);
    applied.push({
      table: rec.table,
      id: rec.id,
      type: edit.type,
      key: edit.key,
      path: fieldPath,
      mode: write.mode,
      kind: resolved.kind,
      at: write.at,
      size: write.size,
      from: before.text !== undefined ? before.text : (before.flt !== undefined ? before.flt : before.int),
      to: write.to,
    });
  }

  // Verification 1: only the addressed field bytes may differ.
  const allowed = new Set();
  for (const a of applied) for (let i = a.at; i < a.at + a.size; i++) allowed.add(i);
  const outside = [];
  for (let i = 0; i < src.length; i++) if (src[i] !== outBuf[i] && !allowed.has(i)) outside.push(i);
  if (outside.length) {
    throw new Error('write touched bytes outside the requested fields: ' + outside.slice(0, 8).join(','));
  }

  // Verification 2: re-read the output and confirm every edited value.
  const reparsed = parseRecords(outBuf, map, nameIdToType);
  const reByTable = new Map(reparsed.records.map((r) => [r.table, r]));
  for (const a of applied) {
    const rec = reByTable.get(a.table);
    if (!rec) throw new Error('re-read lost record ' + a.table);
    const entry = rec.entries.find((e) => e.type === a.type);
    if (!entry) throw new Error('re-read lost entry ' + a.type);
    const v = entry.values[a.key];
    if (!v || v.missing) throw new Error('re-read lost key ' + a.type + '.' + a.key);
    if (a.mode === 'string') {
      if (v.text !== a.to) throw new Error(`re-read string mismatch for ${a.type}.${a.key}: ${JSON.stringify(v.text)} != ${JSON.stringify(a.to)}`);
    } else if (a.mode === 'float') {
      if (!Number.isFinite(v.flt) || Math.abs(v.flt - a.to) > Math.max(1e-3, Math.abs(a.to) * 1e-6)) {
        throw new Error(`re-read float mismatch for ${a.type}.${a.key}: ${v.flt} != ${a.to}`);
      }
    } else {
      if (Number(v.int) !== Number(a.to)) throw new Error(`re-read int mismatch for ${a.type}.${a.key}: ${v.int} != ${a.to}`);
    }
  }

  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, outBuf);
  const changedBytes = [];
  for (let i = 0; i < src.length; i++) if (src[i] !== outBuf[i]) changedBytes.push(i);
  return {
    schema: SCHEMA,
    input: resolvedIn,
    output: path.resolve(out),
    bytes: outBuf.length,
    sha256Before: sha256(src),
    sha256After: sha256(outBuf),
    edits: applied,
    changedBytes,
  };
}

function roundTrip(file, out, mapPath) {
  const resolvedIn = path.resolve(String(file || ''));
  const buf = fs.readFileSync(resolvedIn);
  readLights(resolvedIn, mapPath); // validate the file and map
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, buf);
  const after = fs.readFileSync(path.resolve(out));
  const identical = sha256(buf) === sha256(after);
  if (!identical) throw new Error('round-trip is not byte-identical');
  return {
    schema: SCHEMA,
    input: resolvedIn,
    output: path.resolve(out),
    bytes: buf.length,
    sha256: sha256(buf),
    identical,
  };
}

// Strong round-trip: read every mapped value and write it back. The output must
// be byte-identical to the input, proving the read/write path is lossless for
// every scalar and string the map covers.
function rewriteAll(file, out, mapPath) {
  const resolvedIn = path.resolve(String(file || ''));
  const read = readLights(resolvedIn, mapPath);
  const edits = [];
  for (const rec of read.records) {
    for (const entry of rec.entries) {
      for (const [key, v] of Object.entries(entry.values)) {
        if (v.missing) continue;
        let value;
        if (v.kind === 'string') value = v.text;
        else if (v.kind === 'f32') value = v.flt;
        else if (v.kind === 'u8' || v.kind === 'u16' || v.kind === 'u32' || v.kind === 'u64') value = v.int;
        else continue;
        edits.push({ table: rec.table, type: entry.type, key, value });
      }
    }
  }
  const result = applyEdits(resolvedIn, out, mapPath, edits);
  if (result.sha256Before !== result.sha256After) {
    throw new Error('rewrite-all is not byte-identical: ' + result.changedBytes.length + ' bytes changed');
  }
  return { ...result, editsApplied: edits.length, byteIdentical: true };
}

function main() {
  const [cmd, a, b] = process.argv.slice(2);
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i < 0 ? undefined : process.argv[i + 1]; };
  const map = arg('map');
  if (!map) { console.error('usage: lights-codec.js <read|edit|roundtrip|rewrite-all> ... --map <map.json>'); process.exit(2); }
  if (cmd === 'read') {
    const report = readLights(a, map);
    const out = arg('out');
    if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2));
    console.log(JSON.stringify({
      schema: report.schema, file: report.file, bytes: report.bytes, sha256: report.sha256,
      identifier: report.identifier, valid: report.valid, errors: report.errors,
      stats: report.stats, unmapped: report.unmapped,
    }, null, 2));
    process.exit(report.valid ? 0 : 1);
  } else if (cmd === 'edit') {
    const editPath = arg('edit');
    if (!editPath) throw new Error('edit needs --edit <edit.json>');
    const edits = JSON.parse(fs.readFileSync(editPath, 'utf8'));
    const result = applyEdits(a, b, map, edits);
    console.log(JSON.stringify({ ...result, edits: result.edits.length, changedBytes: result.changedBytes.length }, null, 2));
  } else if (cmd === 'roundtrip') {
    console.log(JSON.stringify(roundTrip(a, b, map), null, 2));
  } else if (cmd === 'rewrite-all') {
    const result = rewriteAll(a, b, map);
    console.log(JSON.stringify({ ...result, edits: result.edits.length, changedBytes: result.changedBytes.length }, null, 2));
  } else {
    console.error('usage: lights-codec.js <read|edit|roundtrip|rewrite-all> ... --map <map.json>');
    process.exit(2);
  }
}

module.exports = {
  SCHEMA,
  IDENTIFIER,
  FIELD_KINDS,
  KIND_WIDTH,
  NAME_ID_OVERRIDES,
  loadMap,
  lookupKind,
  resolvePath,
  readValue,
  writeValue,
  parseRecords,
  readLights,
  applyEdits,
  roundTrip,
  rewriteAll,
  sha256,
};

if (require.main === module) main();
