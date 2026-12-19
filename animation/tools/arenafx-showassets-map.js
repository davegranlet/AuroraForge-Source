#!/usr/bin/env node
'use strict';
// Aurora Forge - ArenaFX show-asset field-map solver/verifier.
//
// Sibling of arenafx-lights-map.js and arenafx-propset-map.js. Show assets are
// a recursive *tree*, not a record vector, so this module carries its own tree
// reader, a recursive candidate enumerator and a child-vector alignment rule.
//
// Structure (derived by value matching, 2026-11-08):
//
//   * A show-asset .jsfb has identifier `Scre`. The root table holds
//       f2 = `nothing` (an empty table, the oracle's `nothing` group)
//       f3 = uoffset -> vector of project nodes (oracle `project_show_assets`)
//   * Every node is a table. A node's children are the vector of tables at
//     `f55` (oracle `show_assets`) and its asset details the vector of tables
//     at `f56` (oracle `asset_details`). Both are in vector order, so the
//     oracle tree and the JSFB tree are the same pre-order walk.
//   * A node's `f1` is the identifier string; it is checked on EVERY node, so
//     a structural drift fails loudly instead of silently offsetting values.
//   * Node groups (`location`, `dimension`, `scale`, `rotation`, `skew`,
//     `color`, ...) are uoffset -> sub-table of scalars. The oracle omits the
//     key when the field is absent and emits `{}` when the sub-table is empty,
//     so group presence is itself verifiable evidence.
//   * An asset-detail entry (`f56` element) is a small table: `f1` = u16
//     data-type enum, `f2` = uoffset -> payload table. Payload layout depends
//     on the data type (the `data` object), so payload fields are solved per
//     data type.
//
// The DLL oracle (arenafx-oracle.py --fn Deserialize_ShowAssets_26) omits
// values equal to the FlatBuffer default and omits absent fields entirely.
// The solver therefore requires BOTH value equality AND an identical
// present/absent vector for every mapped key; keys that no path covers exactly
// are reported as unresolved rather than guessed.
//
// Two things the oracle prints as text are proven by *bijection*, not by a
// hard-coded name table: enum fields (asset_type, data_type, text_alignment)
// and byte-vector strings (`fN#bytes`). A numeric candidate is accepted as the
// source of a text key only when distinct integers map 1:1 onto the distinct
// oracle strings over every observed row.
//
// Commands:
//   node arenafx-showassets-map.js tree    <file.jsfb> [--depth N]
//   node arenafx-showassets-map.js solve   <file.jsfb> <oracle.json> [...]
//   node arenafx-showassets-map.js verify  <file.jsfb> <oracle.json> --map <map.json>
//   node arenafx-showassets-map.js fixture <file.jsfb> <oracle.json> <out.json>
//
// `solve` prints the derived mapping (evidence generator); `verify` exits
// non-zero on any mismatch; `fixture` writes a provenance-checked oracle dump
// for the repo fixtures. Nothing here needs the DLL at runtime.

const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const { tableAt } = require('./jsfb-append-lib.js');

const FN = 'Deserialize_ShowAssets_26';
const IDENT = 'Scre';
const REL_EPS = 1e-6;
const MAX_VECTOR = 200000;
const MAX_DEPTH = 12;

// ---------------------------------------------------------------- primitives

// JSON.parse turns 64-bit integers into lossy doubles. The DLL prints them as
// exact decimal integers, so quote any integer literal that is not a safe
// JavaScript integer before parsing; such values stay decimal strings and are
// compared against BigInt readings.
function quoteLossyIntegers(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length) {
        if (text[j] === '\\') j += 2;
        else if (text[j] === '"') { j++; break; }
        else j++;
      }
      out += text.slice(i, j);
      i = j;
      continue;
    }
    if (c === '-' || (c >= '0' && c <= '9')) {
      let j = i;
      if (text[j] === '-') j++;
      while (j < text.length && /[0-9eE+.\-]/.test(text[j])) j++;
      const tok = text.slice(i, j);
      if (/^-?\d+$/.test(tok) && !Number.isSafeInteger(Number(tok))) out += '"' + tok + '"';
      else out += tok;
      i = j;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

function readOracle(oraclePath) {
  const raw = JSON.parse(quoteLossyIntegers(fs.readFileSync(oraclePath, 'utf8')));
  if (!raw || !Array.isArray(raw.project_show_assets)) {
    throw new Error('oracle JSON has no project_show_assets array: ' + oraclePath);
  }
  return raw;
}

// Decimal string -> canonical decimal string (strip redundant leading zeros).
function canonicalBig(value) {
  return value.replace(/^(-?)0+(?=\d)/, '$1');
}

function isBigDecimal(value) {
  return typeof value === 'string' && /^-?\d+$/.test(value) && !Number.isSafeInteger(Number(value));
}

function vecAt(buf, off) {
  if (off < 0 || off + 4 > buf.length) return null;
  const n = buf.readUInt32LE(off);
  if (n > MAX_VECTOR || off + 4 + n * 4 > buf.length) return null;
  const slots = [];
  for (let i = 0; i < n; i++) slots.push(off + 4 + i * 4);
  return { vec: off, count: n, slots };
}

function vectorOfTables(buf, off) {
  const v = vecAt(buf, off);
  if (!v) return null;
  const tables = [];
  for (const slot of v.slots) {
    const rel = buf.readUInt32LE(slot);
    const target = rel ? slot + rel : 0;
    if (!target || !tableAt(buf, target)) return null;
    tables.push(target);
  }
  return { count: v.count, tables };
}

function stringAt(buf, off) {
  if (off < 0 || off + 4 > buf.length) return null;
  const n = buf.readUInt32LE(off);
  if (n > 4096 || off + 4 + n > buf.length) return null;
  return buf.subarray(off + 4, off + 4 + n).toString('latin1');
}

// A byte vector is a u32 count followed by raw bytes (the DLL prints it as a
// string). Distinguishing it from a vector of uoffsets matters: offsets are
// 4-byte aligned and land inside the parent object, byte vectors usually do
// not. `#bytes` candidates are only trusted when they match the oracle text.
function bytesAt(buf, off) {
  if (off < 0 || off + 4 > buf.length) return null;
  const n = buf.readUInt32LE(off);
  if (n > 4096 || off + 4 + n > buf.length) return null;
  return buf.subarray(off + 4, off + 4 + n).toString('latin1');
}

function readings(buf, at, size) {
  const out = {};
  if (size === 1) out.u8 = buf.readUInt8(at);
  if (size === 2) out.u16 = buf.readUInt16LE(at);
  if (size >= 4) {
    out.u32 = buf.readUInt32LE(at);
    out.f32 = buf.readFloatLE(at);
  }
  if (size >= 8) out.u64 = buf.readBigUInt64LE(at);
  return out;
}
function isOffsetField(f) { return f.size >= 4 && f.size < 8; }
function readingsOf(buf, field) {
  return readings(buf, field.at, field.size);
}

// ---------------------------------------------------------------- tree model

function readShowAssets(buf) {
  if (buf.length < 8) throw new Error('not a jsfb: file too short');
  const ident = buf.subarray(4, 8).toString('ascii');
  if (ident !== IDENT) throw new Error('not a show-asset jsfb: identifier "' + ident + '" != "' + IDENT + '"');
  const root = tableAt(buf, buf.readUInt32LE(0));
  if (!root) throw new Error('not a jsfb: root is not a table');
  const f2 = root.fields.find((f) => f.field === 2);
  const f3 = root.fields.find((f) => f.field === 3 && isOffsetField(f));
  if (!f3) throw new Error('show-asset root has no f3 project-node vector');
  const projects = vectorOfTables(buf, f3.at + buf.readUInt32LE(f3.at)) || { count: 0, tables: [] };
  const nothing = f2 ? tableAt(buf, f2.at + buf.readUInt32LE(f2.at)) : null;
  return { root, nothing, projects };
}

// Pre-order walk of the node tree. Returns [{ off, depth }].
function walkNodes(buf, parsed) {
  const out = [];
  const walk = (off, depth) => {
    out.push({ off, depth });
    const t = tableAt(buf, off);
    const f55 = t && t.fields.find((f) => f.field === 55 && isOffsetField(f));
    if (!f55) return;
    const u = buf.readUInt32LE(f55.at);
    if (!u) return;
    const children = vectorOfTables(buf, f55.at + u);
    if (!children) throw new Error('node f55 is not a vector of tables at ' + off);
    for (const child of children.tables) walk(child, depth + 1);
  };
  for (const off of parsed.projects.tables) walk(off, 0);
  return out;
}

function detailsOf(buf, nodeOff) {
  const t = tableAt(buf, nodeOff);
  if (!t) return null;
  const f56 = t.fields.find((f) => f.field === 56 && isOffsetField(f));
  if (!f56) return null;
  const u = buf.readUInt32LE(f56.at);
  if (!u) return null;
  return vectorOfTables(buf, f56.at + u);
}

// An asset-detail entry: { dataType, payload }.
function detailEntry(buf, off) {
  const t = tableAt(buf, off);
  if (!t) return null;
  const typeF = t.fields.find((f) => f.field === 1 && f.size === 2);
  const dataF = t.fields.find((f) => f.field === 2 && isOffsetField(f));
  const dataType = typeF ? buf.readUInt16LE(typeF.at) : null;
  let payload = null;
  if (dataF) {
    const p = dataF.at + buf.readUInt32LE(dataF.at);
    if (tableAt(buf, p)) payload = p;
  }
  return { dataType, payload };
}

// -------------------------------------------------- oracle flatten (recursive)

function flattenLeaves(obj, opts, prefix, out) {
  const skip = (opts && opts.skipKeys) || new Set();
  for (const [k, v] of Object.entries(obj || {})) {
    if (skip.has(k)) continue;
    const key = prefix ? prefix + '.' + k : k;
    if (v === null || v === undefined) continue;
    if (typeof v === 'boolean') out.push({ key, kind: 'bool', value: v });
    else if (typeof v === 'number') out.push({ key, kind: 'num', value: v });
    else if (typeof v === 'string') {
      if (isBigDecimal(v)) out.push({ key, kind: 'bignum', value: v });
      else out.push({ key, kind: 'text', value: v });
    } else if (Array.isArray(v)) {
      v.forEach((el, i) => {
        const ekey = key + '[' + i + ']';
        if (el === null || el === undefined) return;
        if (typeof el === 'number') out.push({ key: ekey, kind: 'num', value: el });
        else if (typeof el === 'string') out.push({ key: ekey, kind: isBigDecimal(el) ? 'bignum' : 'text', value: el });
        else if (Array.isArray(el)) flattenLeaves({ v: el }, opts, ekey, out); // nested arrays are not expected
        else flattenLeaves(el, opts, ekey, out);
      });
    } else flattenLeaves(v, opts, key, out);
  }
  return out;
}

function groupPresence(obj) {
  const out = [];
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === null) out.push({ group: k, present: false });
    else if (v && typeof v === 'object' && !Array.isArray(v)) out.push({ group: k, present: true });
  }
  return out;
}

// -------------------------------------------------------- candidate walking
//
// Path grammar:
//   fN            scalar (u8/u16/u32/f32/u64 readings are all exposed)
//   fN#str        uoffset -> length-prefixed string
//   fN#bytes      uoffset -> byte vector printed as text
//   fN[]          uoffset -> vector (structural; element offsets)
//   fN[i]         i-th element offset of a vector of tables
//   fN.fM...      nested table steps
//
// Every field also emits its scalar reading even when its bytes also happen to
// resolve as a table/vector/string; evidence decides which reading the oracle
// used, and an unclaimed reading never affects a mapped key.

function enumerate(buf, tableOff, prefix, depth, out) {
  const t = tableAt(buf, tableOff);
  if (!t || depth > MAX_DEPTH) return out;
  for (const f of t.fields) {
    const p = prefix + 'f' + f.field;
    if (!out.has(p)) out.set(p, { path: p, kind: 'num', readings: readingsOf(buf, f) });
    if (!isOffsetField(f)) continue;
    const u = buf.readUInt32LE(f.at);
    if (!u) continue;
    const tgt = f.at + u;
    // A board of readings, not a decision tree: the same four bytes can parse
    // as a sub-table, a table vector, a length-prefixed string and a byte
    // vector. The bytes are not self-describing, so expose every reading and
    // let exact presence+value matching choose. (Skipping the scalar/string
    // reading when a table parse happens to succeed mis-identified nodes whose
    // identifier bytes also looked like a vtable.)
    const child = tableAt(buf, tgt);
    if (child) {
      const entry = out.get(p);
      // f0/f1/f2 are asset_path/identifier/asset_type, never group owners; a
      // child-table false positive on their bytes must not become a group.
      if (entry && f.field >= 3) entry.tableTarget = tgt;
      enumerate(buf, tgt, p + '.', depth + 1, out);
    }
    const tables = vectorOfTables(buf, tgt);
    if (tables) {
      out.set(p + '[]', { path: p + '[]', kind: 'vecTables', count: tables.count });
      tables.tables.forEach((off, i) => {
        out.set(p + '[' + i + ']', { path: p + '[' + i + ']', kind: 'tableRef' });
        enumerate(buf, off, p + '[' + i + '].', depth + 1, out);
      });
    }
    const str = stringAt(buf, tgt);
    if (str !== null) out.set(p + '#str', { path: p + '#str', kind: 'text', text: str });
    const bytes = bytesAt(buf, tgt);
    if (bytes !== null && bytes.length) out.set(p + '#bytes', { path: p + '#bytes', kind: 'text', text: bytes });
  }
  return out;
}

// Resolve a mapped path against one table. Returns null when any step is
// absent; `{kind:'num'}` / `{kind:'text'}` otherwise.
function resolvePath(buf, tableOff, p) {
  const re = /f(\d+)(?:\[(\d+)\])?(?:(#str)|(#bytes))?/y;
  let off = tableOff;
  let i = 0;
  while (i < p.length) {
    re.lastIndex = i;
    const m = re.exec(p);
    if (!m) throw new Error('unsupported path syntax at "' + p.slice(i) + '" in ' + p);
    i = re.lastIndex;
    const t = tableAt(buf, off);
    if (!t) return null;
    const field = t.fields.find((f) => f.field === Number(m[1]));
    if (!field) return null;
    if (m[2] !== undefined) {
      if (!isOffsetField(field)) return null;
      const v = vecAt(buf, field.at + buf.readUInt32LE(field.at));
      if (!v) return null;
      const idx = Number(m[2]);
      if (idx >= v.count) return null;
      const rel = buf.readUInt32LE(v.slots[idx]);
      const target = rel ? v.slots[idx] + rel : 0;
      if (!target || !tableAt(buf, target)) return null;
      off = target;
      if (i < p.length && p[i] !== '.') return null;
      if (i < p.length) i++; // consume the dot
      continue;
    }
    if (m[3] || m[4]) {
      if (!isOffsetField(field)) return null;
      const tgt = field.at + buf.readUInt32LE(field.at);
      const text = m[3] ? stringAt(buf, tgt) : bytesAt(buf, tgt);
      return text === null ? null : { kind: 'text', text };
    }
    if (i >= p.length) return { kind: 'num', readings: readingsOf(buf, field) };
    if (p[i] !== '.') return null;
    i++;
    if (!isOffsetField(field)) return null;
    const tgt = field.at + buf.readUInt32LE(field.at);
    if (!tableAt(buf, tgt)) return null;
    off = tgt;
  }
  return null;
}

// ------------------------------------------------------------- value matching

function numMatches(oracle, r) {
  if (!r) return false;
  if (oracle.kind === 'bignum') {
    return r.u64 !== undefined && r.u64.toString() === canonicalBig(oracle.value);
  }
  const n = oracle.value;
  if (Number.isInteger(n) && Math.abs(n) <= 0xffffffff) {
    if (r.u8 === n || r.u16 === n || r.u32 === n) return true;
    if (r.f32 !== undefined && Number.isFinite(r.f32) && r.f32 === n) return true;
    if (r.u64 !== undefined && Number.isSafeInteger(n) && Number(r.u64) === n) return true;
    return false;
  }
  if (r.f32 === undefined || !Number.isFinite(r.f32)) return false;
  if (r.f32 === n) return true;
  // Relative-only tolerance: an absolute epsilon would accept any denormal
  // (~1e-38) as equal to a different denormal or to zero. The DLL prints the
  // exact f32, so a relative comparison is both stricter and still safe.
  const scale = Math.max(Math.abs(r.f32), Math.abs(n));
  return scale > 0 && Math.abs(r.f32 - n) <= REL_EPS * scale;
}

function valueMatches(oracle, cand) {
  if (!cand) return false;
  if (oracle.kind === 'bool') {
    if (cand.kind !== 'num') return false;
    const r = cand.readings;
    const any = r.u8 || r.u16 || r.u32 || (r.u64 !== undefined ? Number(r.u64) : 0);
    return oracle.value ? any !== 0 : any === 0;
  }
  if (oracle.kind === 'text') {
    return cand.kind === 'text' && cand.text === oracle.value;
  }
  if (cand.kind !== 'num') return false;
  return numMatches(oracle, cand.readings);
}

function primaryNumber(cand) {
  const r = cand.readings || {};
  if (r.u8 !== undefined) return r.u8;
  if (r.u16 !== undefined) return r.u16;
  if (r.u32 !== undefined) return r.u32;
  return r.u64 !== undefined ? Number(r.u64) : null;
}

// Enum fields in this format are u8/u16. Restricting inference to those widths
// stops every 4-byte scalar from being "bijective" with a one-value text key.
function enumNumber(cand) {
  const r = cand.readings || {};
  if (r.u8 !== undefined) return r.u8;
  if (r.u16 !== undefined) return r.u16;
  return null;
}

// ---------------------------------------------------------------- file model

function readFile(jsfb, label) {
  const buf = fs.readFileSync(jsfb);
  const parsed = readShowAssets(buf);
  const nodes = walkNodes(buf, parsed);
  const rows = nodes.map((n, i) => {
    const cands = enumerate(buf, n.off, '', 0, new Map());
    const idCand = cands.get('f1#str');
    return { index: i, off: n.off, depth: n.depth, cands, identifier: idCand ? idCand.text : null };
  });
  return { buf, parsed, nodes, rows, label: label || path.basename(jsfb) };
}

function oracleRows(oracle) {
  const out = [];
  (function walk(nodes, depth) {
    for (const node of nodes || []) {
      out.push({ node, depth });
      walk(node.show_assets, depth + 1);
    }
  })(oracle.project_show_assets, 0);
  return out;
}

function align(file, oracle) {
  const orows = oracleRows(oracle);
  if (orows.length !== file.rows.length) {
    throw new Error(file.label + ': node count mismatch: jsfb ' + file.rows.length + ' vs oracle ' + orows.length);
  }
  for (let i = 0; i < orows.length; i++) {
    const oid = orows[i].node.identifier;
    const sid = file.rows[i].identifier;
    if (typeof oid === 'string' && oid !== sid) {
      throw new Error(file.label + ' node ' + i + ': identifier mismatch "' + sid + '" vs oracle "' + oid + '"');
    }
  }
  return orows;
}

// ------------------------------------------------------------- enum inference

// Build a proven value<->name table from rows: every row where the text key is
// present must have the numeric candidate present, and the mapping must be a
// bijection. Anything less is not a mapping, it is a coincidence.
function inferEnum(rows, key, path) {
  const numToName = new Map();
  const nameToNum = new Map();
  let checks = 0;
  for (const row of rows) {
    const o = row.leaf.get(key);
    const c = row.cands.get(path);
    if (!o) {
      if (c) return null; // presence must match exactly
      continue;
    }
    if (o.kind === 'text') {
      if (!c || c.kind !== 'num') return null;
    } else if (o.kind === 'num') {
      // A mixed key: the oracle prints the name when it knows it and the raw
      // integer when the enum table has no entry (e.g. asset_type 6).
      if (!c || c.kind !== 'num' || !Number.isInteger(o.value)) return null;
    } else return null;
    const n = enumNumber(c);
    if (n === null) return null;
    if (o.kind === 'num' && n !== o.value) return null;
    const label = o.value;
    if (numToName.has(n) && numToName.get(n) !== label) return null;
    if (typeof label === 'string') {
      if (nameToNum.has(label) && nameToNum.get(label) !== n) return null;
      nameToNum.set(label, n);
    }
    numToName.set(n, label);
    checks++;
  }
  if (!checks) return null;
  return { path, values: Object.fromEntries([...numToName.entries()].sort((a, b) => a[0] - b[0])), checks };
}

// ------------------------------------------------------------------- solving

function pathOrder(a, b) {
  const split = (p) => p.split(/[.[\]]/).filter(Boolean).map((s) => (/^f\d+$/.test(s) ? Number(s.slice(1)) : Number(s)));
  const ai = split(a);
  const bi = split(b);
  for (let i = 0; i < Math.min(ai.length, bi.length); i++) if (ai[i] !== bi[i]) return ai[i] - bi[i];
  return ai.length - bi.length;
}

// Solve one row set (nodes or one asset-detail payload type).
function solveRows(rows, extraSkip) {
  const skip = new Set(['show_assets', 'asset_details', ...(extraSkip || [])]);
  for (const row of rows) {
    row.leaf = new Map();
    for (const l of flattenLeaves(row.oracle, { skipKeys: skip }, '', [])) row.leaf.set(l.key, l);
  }
  const keyOrder = [];
  const keyKind = new Map();
  const keyHasText = new Set();
  for (const row of rows) {
    for (const [k, v] of row.leaf) {
      if (!keyKind.has(k)) { keyKind.set(k, v.kind); keyOrder.push(k); }
      if (v.kind === 'text') keyHasText.add(k);
    }
  }
  const paths = new Set();
  for (const row of rows) for (const p of row.cands.keys()) paths.add(p);

  // Phase 1: exact presence+value candidates per key, plus enum bijections.
  const cand = new Map();
  const enums = {};
  const notes = [];
  const unresolved = [];
  for (const key of keyOrder) {
    const kind = keyKind.get(key);
    const full = [];
    for (const p of paths) {
      let ok = true;
      let checks = 0;
      for (const row of rows) {
        const o = row.leaf.get(key);
        const c = row.cands.get(p);
        if (!o) { if (c) { ok = false; break; } continue; }
        if (!c || !valueMatches(o, c)) { ok = false; break; }
        checks++;
      }
      if (ok && checks > 0) full.push({ path: p, checks });
    }
    if (full.length) {
      cand.set(key, full.map((x) => x.path));
      continue;
    }
    if (keyHasText.has(key)) {
      const enumOptions = [];
      for (const p of paths) {
        const e = inferEnum(rows, key, p);
        if (e) enumOptions.push(e);
      }
      if (enumOptions.length) {
        enumOptions.sort((a, b) => b.checks - a.checks || pathOrder(a.path, b.path));
        cand.set(key, enumOptions.map((e) => e.path));
        enums[key] = { path: enumOptions[0].path, values: enumOptions[0].values, checks: enumOptions[0].checks };
        if (enumOptions.length > 1) notes.push(key + ': enum bijection satisfied by ' + enumOptions.map((e) => e.path).join(','));
        continue;
      }
    }
    let best = null;
    for (const p of paths) {
      let checks = 0;
      let valOk = true;
      let presOk = true;
      for (const row of rows) {
        const o = row.leaf.get(key);
        const c = row.cands.get(p);
        if (!o) { if (c) presOk = false; continue; }
        if (!c) { presOk = false; continue; }
        checks++;
        if (!valueMatches(o, c)) valOk = false;
      }
      if (checks && (!best || checks > best.checks)) best = { path: p, checks, valOk, presOk };
    }
    notes.push(key + ': no path with exact presence+value coverage' +
      (best ? ' (best ' + best.path + ' checks=' + best.checks + ' valueOk=' + best.valOk + ' presenceOk=' + best.presOk + ')' : ''));
    unresolved.push(key);
  }

  // Phase 2: greedy bijection. Keys are assigned in oracle (schema) order; a
  // sibling key prefers the same parent table so x/y/z stay together, and an
  // enum key prefers a field no other key has claimed.
  const fields = {};
  const evidence = {};
  const used = new Set();
  for (const key of keyOrder) {
    const options = (cand.get(key) || []).slice().sort(pathOrder);
    if (!options.length) continue;
    const enumPath = enums[key] ? enums[key].path : null;
    const dot = key.lastIndexOf('.');
    let prefer = null;
    if (dot > 0) {
      const sib = key.slice(0, dot) + '.';
      for (const [k2, p2] of Object.entries(fields)) {
        if (k2.startsWith(sib)) { prefer = p2.slice(0, p2.lastIndexOf('.') + 1); break; }
      }
    }
    let pick = prefer ? options.find((p) => !used.has(p) && p.startsWith(prefer)) : undefined;
    if (!pick && enumPath && !used.has(enumPath)) pick = enumPath;
    if (!pick) pick = options.find((p) => !used.has(p));
    if (!pick) { notes.push(key + ': every matching path is already claimed (' + options.join(',') + ')'); continue; }
    used.add(pick);
    fields[key] = pick;
    evidence[key] = countsFor(rows, key, pick);
    if (enums[key] && enums[key].path !== pick) delete enums[key];
  }
  return { fields, evidence, enums, notes, unresolved, keys: keyOrder.length, rows: rows.length };
}

function countsFor(rows, key, p) {
  let checks = 0;
  for (const row of rows) {
    if (!row.leaf.has(key)) continue;
    const c = row.cands.get(p);
    if (!c) continue;
    checks++;
  }
  return checks;
}

// Group-only keys (`skew`, `unk_26`, `nothing`, ...): the oracle emits `{}` when
// the sub-table exists and omits the key when the field is absent, so presence
// of the field is the whole evidence. A group that owns leaf keys is pinned to
// the common parent of those leaves; only leaf-less groups fall back to
// presence matching, and then only against fields that really are uoffset ->
// table (never against a plain scalar that happens to share presence).
function solveGroups(rows, sampleGroups, solvedFields) {
  const groups = [...sampleGroups].sort();
  const out = {};
  const evidence = {};
  const derived = {};
  const candidates = {};
  const leafParents = {};
  const notes = [];
  for (const g of groups) {
    const present = rows.map((row) => {
      const gp = groupPresence(row.oracle).find((x) => x.group === g);
      return gp ? gp.present : false;
    });
    // 1) Group with leaves: derive the parent table from the solved leaves.
    const leafKeys = Object.keys(solvedFields).filter((k) => k.startsWith(g + '.'));
    if (leafKeys.length) {
      const prefixes = new Set();
      for (const k of leafKeys) {
        const p = solvedFields[k];
        const dot = p.lastIndexOf('.');
        if (dot > 0) prefixes.add(p.slice(0, dot));
      }
      if (prefixes.size === 1) {
        const p = [...prefixes][0];
        leafParents[g] = p;
        const have = rows.map((row) => {
          const c = row.cands.get(p);
          return !!(c && c.tableTarget !== undefined);
        });
        if (have.every((h, i) => h === present[i])) {
          out[g] = p;
          evidence[g] = present.filter(Boolean).length;
          derived[g] = 'leaves';
          continue;
        }
        notes.push('group ' + g + ': leaf parent ' + p + ' presence does not match (' +
          have.filter(Boolean).length + ' vs ' + present.filter(Boolean).length + ')');
      } else {
        notes.push('group ' + g + ': leaves resolve under multiple parents ' + [...prefixes].join(','));
      }
    }
    // 2) Leaf-less group: presence match against real sub-table fields only.
    const hits = [];
    const tableFields = new Set();
    for (const row of rows) for (const [p, c] of row.cands) if (c.kind === 'num' && c.tableTarget !== undefined) tableFields.add(p);
    for (const p of [...tableFields].sort(pathOrder)) {
      const have = rows.map((row) => {
        const c = row.cands.get(p);
        return !!(c && c.tableTarget !== undefined);
      });
      if (have.every((h, i) => h === present[i])) hits.push(p);
    }
    candidates[g] = hits;
    const claimed = Object.values(out);
    const pick = hits.find((p) => !claimed.includes(p));
    if (!pick) {
      notes.push('group ' + g + ': no unclaimed sub-table field has matching presence (' + (hits.join(',') || 'none') + ')');
      continue;
    }
    out[g] = pick;
    evidence[g] = present.filter(Boolean).length;
    derived[g] = 'presence';
  }
  return { groups: out, evidence, derived, candidates, leafParents, notes };
}

function solveFile(file, oracle) {
  const orows = align(file, oracle);
  const rows = file.rows.map((row, i) => ({ oracle: orows[i].node, cands: row.cands, off: row.off, identifier: row.identifier, depth: row.depth }));
  const node = solveRows(rows);
  const sampleGroups = new Set();
  for (const r of rows) for (const g of groupPresence(r.oracle)) sampleGroups.add(g.group);
  const groups = solveGroups(rows, sampleGroups, node.fields);

  // Asset details: envelope + per-data-type payloads.
  const detailRows = [];
  const payloadRows = new Map();
  for (let i = 0; i < file.rows.length; i++) {
    const details = detailsOf(file.buf, file.rows[i].off);
    const oracleDetails = orows[i].node.asset_details || [];
    const tables = details ? details.tables : [];
    if (tables.length !== oracleDetails.length) {
      throw new Error(file.label + ' node ' + i + ': asset_details count ' + tables.length + ' vs oracle ' + oracleDetails.length);
    }
    for (let k = 0; k < tables.length; k++) {
      const entry = detailEntry(file.buf, tables[k]);
      const od = oracleDetails[k] || {};
      const cands = enumerate(file.buf, tables[k], '', 0, new Map());
      detailRows.push({ oracle: od, cands, dataType: entry.dataType });
      if (entry.payload && od.data && typeof od.data === 'object' && !Array.isArray(od.data)) {
        if (!payloadRows.has(entry.dataType)) payloadRows.set(entry.dataType, []);
        payloadRows.get(entry.dataType).push({
          oracle: od.data,
          cands: enumerate(file.buf, entry.payload, '', 0, new Map()),
        });
      }
    }
  }
  const detail = detailRows.length ? solveRows(detailRows, ['data']) : null;
  const payloads = {};
  for (const [dt, rowsForType] of payloadRows) {
    const solved = solveRows(rowsForType);
    payloads[String(dt)] = solved;
  }
  return {
    label: file.label,
    nodes: rows.length,
    maxDepth: rows.reduce((m, r) => Math.max(m, r.depth), 0),
    node,
    groups,
    detail,
    payloads,
    details: detailRows.length,
  };
}

// ------------------------------------------------------------------ consensus

// Merge solved row-sets (node rows, detail envelope rows, or per-type payload
// rows) across files. A path wins on file coverage, then on total checks.
// Enum tables merge per path and must agree on every observed integer; a
// disagreement is a conflict, never an overwrite.
function mergeSolved(list) {
  if (!list || !list.length) return null;
  const byKey = new Map();
  const enumList = new Map();
  let rows = 0;
  const notes = [];
  const unresolved = new Set();
  for (const f of list) {
    rows += f.rows;
    for (const n of f.notes || []) notes.push(n);
    for (const u of f.unresolved || []) unresolved.add(u);
    for (const [k, p] of Object.entries(f.fields)) {
      if (!byKey.has(k)) byKey.set(k, new Map());
      const m = byKey.get(k);
      if (!m.has(p)) m.set(p, { files: 0, checks: 0 });
      const e = m.get(p);
      e.files++;
      e.checks += f.evidence[k] || 0;
    }
    for (const [k, e] of Object.entries(f.enums || {})) {
      if (!enumList.has(k)) enumList.set(k, new Map());
      const m = enumList.get(k);
      if (!m.has(e.path)) m.set(e.path, { files: 0, checks: 0, values: {} });
      const acc = m.get(e.path);
      acc.files++;
      acc.checks += e.checks;
      for (const [num, name] of Object.entries(e.values)) {
        if (acc.values[num] !== undefined && acc.values[num] !== name) acc.conflict = true;
        acc.values[num] = name;
      }
    }
  }
  const fields = {};
  const evidence = {};
  const conflicts = [];
  for (const [k, m] of byKey) {
    const ranked = [...m.entries()].sort((a, b) => b[1].files - a[1].files || b[1].checks - a[1].checks);
    if (ranked.length > 1) conflicts.push({ key: k, paths: ranked.map(([p, e]) => ({ path: p, files: e.files, checks: e.checks })) });
    fields[k] = ranked[0][0];
    evidence[k] = ranked[0][1];
  }
  const enums = {};
  for (const [k, m] of enumList) {
    const ranked = [...m.entries()].filter(([p]) => p === fields[k]).sort((a, b) => b[1].files - a[1].files || b[1].checks - a[1].checks);
    if (!ranked.length) {
      notes.push('enum ' + k + ': inferred path does not match the field path (' + fields[k] + ')');
      continue;
    }
    const [p, acc] = ranked[0];
    const nums = Object.keys(acc.values).map(Number).sort((a, b) => a - b);
    enums[k] = {
      path: p,
      values: Object.fromEntries(nums.map((n) => [n, acc.values[n]])),
      files: acc.files,
      checks: acc.checks,
    };
    if (acc.conflict) conflicts.push({ key: k, kind: 'enum-values', paths: [{ path: p }] });
  }
  return { rows, keys: Object.keys(fields).length, fields, evidence, enums, conflicts, notes, unresolved: [...unresolved] };
}

function consensus(perFile) {
  const node = mergeSolved(perFile.map((f) => f.node));

  // Groups: a mapping derived from mapped leaf keys beats one inferred from
  // bare presence (an all-empty group is otherwise indistinguishable from any
  // other always-present table). Leaf-derived groups are assigned first and a
  // field can belong to one group only; leaf-less groups then vote across all
  // files using every presence-exact candidate, not one file's arbitrary pick.
  const leafVotes = new Map();
  const candVotes = new Map();
  const groupEvidence = {};
  for (const f of perFile) {
    for (const [g, p] of Object.entries(f.groups.leafParents || {})) {
      if (!leafVotes.has(g)) leafVotes.set(g, new Map());
      const m = leafVotes.get(g);
      m.set(p, (m.get(p) || 0) + 1);
    }
    for (const [g, list] of Object.entries(f.groups.candidates || {})) {
      if (!candVotes.has(g)) candVotes.set(g, new Map());
      for (const p of list) candVotes.get(g).set(p, (candVotes.get(g).get(p) || 0) + 1);
    }
  }
  const groups = {};
  const usedGroupFields = new Set();
  const groupOrder = [...new Set([...leafVotes.keys(), ...candVotes.keys()])].sort();
  for (const g of groupOrder) {
    const m = leafVotes.get(g);
    if (!m) continue;
    const ranked = [...m.entries()].sort((a, b) => b[1] - a[1]);
    const pick = ranked.find(([p]) => !usedGroupFields.has(p)) || ranked[0];
    groups[g] = pick[0];
    usedGroupFields.add(pick[0]);
    groupEvidence[g] = { files: pick[1], derived: 'leaves' };
  }
  for (const g of groupOrder) {
    if (groups[g]) continue;
    const m = candVotes.get(g);
    if (!m) continue;
    const ranked = [...m.entries()].sort((a, b) => b[1] - a[1]);
    const pick = ranked.find(([p]) => !usedGroupFields.has(p)) || ranked[0];
    groups[g] = pick[0];
    usedGroupFields.add(pick[0]);
    groupEvidence[g] = { files: pick[1], derived: 'presence' };
  }
  const conflicts = [];
  for (const g of groupOrder) {
    const votes = new Map();
    for (const [p, n] of (leafVotes.get(g) || new Map())) votes.set(p, (votes.get(p) || 0) + n * 1000);
    for (const [p, n] of (candVotes.get(g) || new Map())) votes.set(p, (votes.get(p) || 0) + n);
    const ranked = [...votes.entries()].sort((a, b) => b[1] - a[1]);
    if (ranked.length > 1 && ranked[0][1] === ranked[1][1] && !usedGroupFields.has(ranked[1][0])) {
      conflicts.push({ key: g, kind: 'group', paths: ranked.map(([p, n]) => ({ path: p, votes: n })) });
    }
  }

  const detail = mergeSolved(perFile.map((f) => f.detail).filter(Boolean));
  const payloads = {};
  const typeNames = new Set();
  for (const f of perFile) for (const t of Object.keys(f.payloads)) typeNames.add(t);
  for (const t of [...typeNames].sort((a, b) => Number(a) - Number(b))) {
    const solved = mergeSolved(perFile.map((f) => f.payloads[t]).filter(Boolean));
    if (solved) payloads[t] = solved;
  }
  return { node, groups, groupEvidence, detail, payloads, conflicts: [...node.conflicts, ...conflicts] };
}

// The shipped map document. Everything in `types` is consumed by verify; the
// rest is provenance and the record model a writer needs. Shape mirrors
// arenafx-propset-field-map.json: fields[key] = { path, evidence, enum? }.
function fieldsWithEvidence(fields, evidence, enums) {
  const out = {};
  for (const [key, p] of Object.entries(fields || {})) {
    const e = { path: p, evidence: evidence[key] || { files: 0, checks: 0 } };
    if (enums && enums[key]) e.enum = enums[key].values;
    out[key] = e;
  }
  return out;
}

function buildMapDocument(c, perFile) {
  const dataset = {
    files: perFile.length,
    nodes: perFile.reduce((n, f) => n + f.nodes, 0),
    assetDetails: perFile.reduce((n, f) => n + f.details, 0),
    maxDepth: perFile.reduce((n, f) => Math.max(n, f.maxDepth), 0),
  };
  const nodeSpec = {
    oracle: 'project_show_assets[i] / show_assets[i] (pre-order; vector order)',
    fields: fieldsWithEvidence(c.node.fields, c.node.evidence, c.node.enums),
    groups: Object.fromEntries(Object.entries(c.groups).map(([g, p]) => [g, {
      path: p,
      evidence: { files: c.groupEvidence[g].files },
      derived: c.groupEvidence[g].derived,
    }])),
    unresolved: c.node.unresolved,
  };
  const detailSpec = {
    oracle: 'asset_details[i] (envelope)',
    payloadField: 2,
    payloadPath: 'f2',
    fields: fieldsWithEvidence(
      c.detail ? c.detail.fields : {},
      c.detail ? c.detail.evidence : {},
      c.detail ? c.detail.enums : {}
    ),
    unresolved: c.detail ? c.detail.unresolved : [],
  };
  const payloadSpecs = {};
  for (const [type, solved] of Object.entries(c.payloads || {})) {
    payloadSpecs[type] = {
      oracle: 'asset_details[i].data (payload of data_type ' + type + ')',
      rows: solved.rows,
      fields: fieldsWithEvidence(solved.fields, solved.evidence, solved.enums),
      unresolved: solved.unresolved,
    };
  }
  return {
    schema: 'auroraforge-arenafx-showassets-field-map/v1',
    family: 'showassets',
    version: 1,
    generated: new Date().toISOString().slice(0, 10),
    generatedBy: 'animation/tools/arenafx-showassets-map.js solve',
    function: FN,
    ident: IDENT,
    source: 'UI/Projects/ShowAssets/**/*.jsfb (v116 extract)',
    recordModel: {
      root: { nothingField: 2, projectNodesField: 3 },
      node: {
        identifierField: 1,
        assetPathField: 0,
        assetTypeField: 2,
        childrenField: 55,
        detailsField: 56,
        maxDepthObserved: dataset.maxDepth,
      },
      assetDetail: { dataTypeField: 1, payloadField: 2 },
      ordering: 'pre-order walk; f55/f56 vector order equals the oracle array order; identifier checked on every node',
      pathSyntax: 'fN scalar; fN.fM nested table; fN#str length-prefixed string; fN#bytes byte vector printed as text; fN[i] i-th vector-of-tables element; fN[i].fM nested under that element',
      presenceRule: 'the oracle omits absent fields and omits values equal to the FlatBuffer default; a mapped path must be present exactly when the oracle emits the key',
      enumRule: 'a text key is mapped to a u8/u16 field only when distinct integers map 1:1 onto distinct oracle strings across every observed row (asset_type also carries raw integers for entries missing from the enum table)',
    },
    dataset,
    types: {
      node_entry: nodeSpec,
      asset_detail: detailSpec,
      asset_detail_data: payloadSpecs,
    },
    conflicts: c.conflicts,
    unresolved: {
      node: c.node.unresolved,
      assetDetail: detailSpec.unresolved,
      payloads: Object.fromEntries(Object.entries(payloadSpecs).map(([t, s]) => [t, s.unresolved])),
    },
  };
}
// ----------------------------------------------------------------- verifying

function enumNameOf(e, cand) {
  const n = primaryNumber(cand);
  if (n === null) return null;
  const v = e.values[n];
  return v === undefined ? null : v;
}

// Map an enum value table ({ "1": "Font", ... }) onto one numeric reading.
function enumValueOf(values, cand) {
  const n = enumNumber(cand);
  if (n === null) return undefined;
  return values[String(n)];
}

function verifyNodeRows(file, orows, spec) {
  let checks = 0;
  const byKey = {};
  const failures = [];
  const unmapped = {};
  for (let i = 0; i < file.rows.length; i++) {
    const row = file.rows[i];
    const node = orows[i].node;
    const leaves = flattenLeaves(node, { skipKeys: new Set(['show_assets', 'asset_details']) }, '', []);
    const leafMap = new Map(leaves.map((l) => [l.key, l]));
    for (const key of Object.keys(spec.fields)) {
      const entry = spec.fields[key];
      const p = entry.path;
      const o = leafMap.get(key);
      const c = resolvePath(file.buf, row.off, p);
      if (!o) {
        if (c) failures.push(file.label + ' node ' + i + ' (' + row.identifier + ') ' + key + ': key absent but ' + p + ' present');
        continue;
      }
      checks++;
      byKey[key] = (byKey[key] || 0) + 1;
      const ok = entry.enum ? (c && c.kind === 'num' && enumValueOf(entry.enum, c) === o.value) : valueMatches(o, c);
      if (!ok) failures.push(file.label + ' node ' + i + ' (' + row.identifier + ') ' + key + ' -> ' + p + ' expected ' + JSON.stringify(o.value));
    }
    for (const l of leaves) if (!spec.fields[l.key]) unmapped[l.key] = (unmapped[l.key] || 0) + 1;
    // Group presence (skew/unk_26/...): the sub-table field exists exactly when
    // the oracle emits the group, including when it emits `{}`.
    for (const [g, gspec] of Object.entries(spec.groups || {})) {
      const p = typeof gspec === 'string' ? gspec : gspec.path;
      const gp = groupPresence(node).find((x) => x.group === g);
      const present = gp ? gp.present : false;
      const field = tableAt(file.buf, row.off).fields.find((f) => 'f' + f.field === p);
      const fieldExists = !!field;
      checks++;
      byKey['group:' + g] = (byKey['group:' + g] || 0) + 1;
      if (fieldExists !== present) {
        failures.push(file.label + ' node ' + i + ' (' + row.identifier + ') group ' + g + ' presence ' + fieldExists + ' != oracle ' + present);
      }
    }
  }
  return { checks, byKey, failures, unmapped };
}

function verifyDetailRows(file, orows, types) {
  const spec = types.asset_detail || { fields: {} };
  const payloads = types.asset_detail_data || {};
  let checks = 0;
  const byKey = {};
  const failures = [];
  const unmapped = {};
  let rowIndex = 0;
  for (let i = 0; i < file.rows.length; i++) {
    const details = detailsOf(file.buf, file.rows[i].off);
    const tables = details ? details.tables : [];
    const oracleDetails = orows[i].node.asset_details || [];
    if (tables.length !== oracleDetails.length) {
      failures.push(file.label + ' node ' + i + ': asset_details count ' + tables.length + ' != ' + oracleDetails.length);
      continue;
    }
    for (let k = 0; k < tables.length; k++) {
      const entry = detailEntry(file.buf, tables[k]);
      const od = oracleDetails[k] || {};
      const leaves = flattenLeaves(od, { skipKeys: new Set(['data']) }, '', []);
      const leafMap = new Map(leaves.map((l) => [l.key, l]));
      for (const key of Object.keys(spec.fields)) {
        const entry = spec.fields[key];
        const p = entry.path;
        const o = leafMap.get(key);
        const c = resolvePath(file.buf, tables[k], p);
        if (!o) { if (c) failures.push(file.label + ' detail ' + rowIndex + ' ' + key + ': key absent but ' + p + ' present'); continue; }
        checks++;
        byKey[key] = (byKey[key] || 0) + 1;
        const ok = entry.enum ? (c && c.kind === 'num' && enumValueOf(entry.enum, c) === o.value) : valueMatches(o, c);
        if (!ok) failures.push(file.label + ' detail ' + rowIndex + ' ' + key + ' -> ' + p + ' expected ' + JSON.stringify(o.value));
      }
      for (const l of leaves) if (!spec.fields[l.key]) unmapped['detail:' + l.key] = (unmapped['detail:' + l.key] || 0) + 1;
      // payload presence + per-type payload fields
      const payloadSpec = payloads[String(entry.dataType)];
      if (od.data !== undefined) {
        checks++;
        byKey['detail:data'] = (byKey['detail:data'] || 0) + 1;
        if (!entry.payload) failures.push(file.label + ' detail ' + rowIndex + ': oracle data present but payload missing');
        else if (payloadSpec) {
          const pl = flattenLeaves(od.data, {}, '', []);
          for (const leaf of pl) {
            const pe = payloadSpec.fields[leaf.key];
            if (!pe) { unmapped['data[' + entry.dataType + ']:' + leaf.key] = (unmapped['data[' + entry.dataType + ']:' + leaf.key] || 0) + 1; continue; }
            const p = pe.path;
            checks++;
            byKey['data.' + leaf.key] = (byKey['data.' + leaf.key] || 0) + 1;
            const c = resolvePath(file.buf, entry.payload, p);
            const ok = pe.enum ? (c && c.kind === 'num' && enumValueOf(pe.enum, c) === leaf.value) : valueMatches(leaf, c);
            if (!ok) failures.push(file.label + ' detail ' + rowIndex + ' data.' + leaf.key + ' -> ' + p + ' expected ' + JSON.stringify(leaf.value));
          }
        } else {
          unmapped['data-type:' + entry.dataType] = (unmapped['data-type:' + entry.dataType] || 0) + 1;
        }
      } else if (entry.payload) {
        failures.push(file.label + ' detail ' + rowIndex + ': payload present but oracle data absent');
      }
      rowIndex++;
    }
  }
  return { checks, byKey, failures, unmapped };
}

function verifyFile(jsfb, oraclePath, types) {
  const oracle = oraclePath && typeof oraclePath === 'object' ? oraclePath : readOracle(oraclePath);
  const file = readFile(jsfb);
  const orows = align(file, oracle);
  const root = verifyRoot(file, oracle, orows);
  const node = verifyNodeRows(file, orows, types.node_entry);
  const detail = verifyDetailRows(file, orows, types);
  const checks = root.checks + node.checks + detail.checks;
  const byKey = { ...root.byKey, ...node.byKey, ...detail.byKey };
  return {
    nodes: file.rows.length, checks, byKey,
    failures: [...root.failures, ...node.failures, ...detail.failures],
    unmapped: { ...node.unmapped, ...detail.unmapped },
  };
}

// Root-level model: `nothing` (root f2) and the project-node vector (root f3).
// Also counts the per-node identifier equality as a check, because it is the
// alignment evidence the whole map depends on.
function verifyRoot(file, oracle, orows) {
  let checks = 0;
  const byKey = {};
  const failures = [];
  checks++;
  byKey['root:nothing'] = 1;
  const nothingPresent = !!file.parsed.nothing;
  const oracleNothing = oracle.nothing !== undefined;
  if (nothingPresent !== oracleNothing) failures.push(file.label + ' root nothing presence ' + nothingPresent + ' != oracle ' + oracleNothing);
  checks++;
  byKey['root:project_show_assets'] = 1;
  if (file.parsed.projects.count !== oracle.project_show_assets.length) {
    failures.push(file.label + ' root project node count ' + file.parsed.projects.count + ' != oracle ' + oracle.project_show_assets.length);
  }
  for (let i = 0; i < Math.min(file.rows.length, orows.length); i++) {
    checks++;
    byKey['align:identifier'] = (byKey['align:identifier'] || 0) + 1;
    if (file.rows[i].identifier !== orows[i].node.identifier) {
      failures.push(file.label + ' node ' + i + ' identifier ' + file.rows[i].identifier + ' != ' + orows[i].node.identifier);
    }
  }
  return { checks, byKey, failures };
}

function verify(jsfb, oraclePath, mapPath, quiet) {
  const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  if (!map.types || !map.types.node_entry) throw new Error('map has no types.node_entry');
  const r = verifyFile(jsfb, oraclePath, map.types);
  if (!quiet) {
    console.log(path.basename(jsfb) + ': nodes=' + r.nodes + ' checks=' + r.checks + ' failures=' + r.failures.length);
    for (const f of r.failures.slice(0, 20)) console.log('  ' + f);
  }
  return { checks: r.checks, failures: r.failures.length, ok: r.failures.length === 0, nodes: r.nodes, byKey: r.byKey };
}

// ------------------------------------------------------------------ commands

function pairs(argv) {
  const out = [];
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i + 1]) throw new Error('solve needs <file.jsfb> <oracle.json> pairs');
    out.push({ jsfb: argv[i], oracle: argv[i + 1] });
  }
  return out;
}

function solve(filePairs, outPath) {
  const perFile = [];
  for (const p of filePairs) {
    const file = readFile(p.jsfb);
    const oracle = readOracle(p.oracle);
    const r = solveFile(file, oracle);
    perFile.push(r);
    console.log('== ' + r.label + '  nodes=' + r.nodes + '  details=' + r.details);
    for (const [k, v] of Object.entries(r.node.fields)) {
      const ev = r.node.evidence[k];
      console.log('   ' + k.padEnd(30) + ' -> ' + v.padEnd(12) + ' ' + ev + '/' + r.nodes);
    }
    for (const [k, e] of Object.entries(r.node.enums)) {
      console.log('   ' + k.padEnd(30) + ' -> ' + e.path.padEnd(12) + ' enum ' + JSON.stringify(e.values) + ' ' + e.checks + '/' + r.nodes);
    }
    for (const n of r.node.notes) console.log('   ! ' + n);
    for (const [g, p] of Object.entries(r.groups.groups)) console.log('   group ' + g.padEnd(24) + ' -> ' + p + ' present=' + r.groups.evidence[g]);
    for (const n of r.groups.notes) console.log('   ! ' + n);
    if (r.detail) {
      console.log('   -- asset details (' + r.details + ')');
      for (const [k, v] of Object.entries(r.detail.fields)) console.log('     ' + k.padEnd(28) + ' -> ' + v + ' ' + r.detail.evidence[k] + '/' + r.detail.rows);
      for (const n of r.detail.notes) console.log('     ! ' + n);
    }
    for (const [dt, solved] of Object.entries(r.payloads)) {
      console.log('   -- data type ' + dt + ' rows=' + solved.rows + ' keys=' + solved.keys);
      for (const [k, v] of Object.entries(solved.fields)) console.log('     ' + k.padEnd(28) + ' -> ' + v + ' ' + solved.evidence[k] + '/' + solved.rows);
      for (const n of solved.notes) console.log('     ! ' + n);
    }
  }
  const c = consensus(perFile);
  console.log('\n== consensus');
  for (const key of Object.keys(c.node.fields).sort()) {
    const ev = c.node.evidence[key];
    console.log('   ' + key.padEnd(30) + ' -> ' + c.node.fields[key].padEnd(12) + ' files=' + ev.files + ' checks=' + ev.checks);
  }
  for (const [k, e] of Object.entries(c.node.enums)) console.log('   enum ' + k.padEnd(27) + ' -> ' + e.path + ' ' + JSON.stringify(e.values) + ' files=' + e.files + ' checks=' + e.checks);
  for (const [g, p] of Object.entries(c.groups)) console.log('   group ' + g.padEnd(24) + ' -> ' + p + ' files=' + c.groupEvidence[g].files + ' derived=' + c.groupEvidence[g].derived);
  if (c.detail) {
    console.log('   -- asset_detail envelope rows=' + c.detail.rows);
    for (const k of Object.keys(c.detail.fields).sort()) console.log('     ' + k.padEnd(28) + ' -> ' + c.detail.fields[k] + ' files=' + c.detail.evidence[k].files + ' checks=' + c.detail.evidence[k].checks);
    for (const [k, e] of Object.entries(c.detail.enums)) console.log('     enum ' + k.padEnd(24) + ' -> ' + e.path + ' ' + JSON.stringify(e.values));
  }
  for (const [dt, solved] of Object.entries(c.payloads)) {
    console.log('   -- data type ' + dt + ' rows=' + solved.rows);
    for (const k of Object.keys(solved.fields).sort()) console.log('     ' + k.padEnd(28) + ' -> ' + solved.fields[k] + ' files=' + solved.evidence[k].files + ' checks=' + solved.evidence[k].checks);
    for (const n of solved.notes) console.log('     ! ' + n);
  }
  for (const n of c.conflicts) console.log('   ! CONFLICT ' + (n.kind || 'key') + ' ' + n.key + ': ' + JSON.stringify(n.paths));
  const doc = buildMapDocument(c, perFile);
  if (outPath) {
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(doc, null, 2) + '\n');
    console.log('\nwrote ' + outPath + '  node keys=' + Object.keys(doc.types.node_entry.fields).length +
      '  payload types=' + Object.keys(doc.types.asset_detail_data).length);
  }
  return { doc, consensus: c };
}

function treeModel(jsfbPath, maxDepth) {
  const file = readFile(jsfbPath);
  const out = [];
  for (const row of file.rows) {
    if (row.depth > maxDepth) continue;
    const t = tableAt(file.buf, row.off);
    const groups = t.fields
      .filter((f) => isOffsetField(f) && tableAt(file.buf, f.at + file.buf.readUInt32LE(f.at)))
      .map((f) => 'f' + f.field);
    const vectors = t.fields
      .filter((f) => isOffsetField(f) && vectorOfTables(file.buf, f.at + file.buf.readUInt32LE(f.at)))
      .map((f) => 'f' + f.field);
    const scalars = t.fields
      .filter((f) => !groups.includes('f' + f.field) && !vectors.includes('f' + f.field))
      .map((f) => 'f' + f.field + '(' + f.size + ')');
    out.push({
      index: row.index, depth: row.depth, offset: row.off, identifier: row.identifier,
      groups, vectors, scalars,
      details: (() => { const d = detailsOf(file.buf, row.off); return d ? d.tables.map((x) => detailEntry(file.buf, x)) : []; })(),
    });
  }
  return { label: file.label, nodes: file.rows.length, rows: out, nothing: !!file.parsed.nothing };
}

function makeFixture(jsfbPath, oraclePath, outPath) {
  const raw = JSON.parse(quoteLossyIntegers(fs.readFileSync(oraclePath, 'utf8')));
  const sha = crypto.createHash('sha256').update(fs.readFileSync(jsfbPath)).digest('hex').toUpperCase();
  const doc = {
    source: 'UI/Projects/ShowAssets/' + path.basename(path.dirname(jsfbPath)) + '/' + path.basename(jsfbPath),
    sourceSha256: sha,
    function: FN,
    oracle: 'FXEngine.dll !' + FN + ' (reference only)',
    project_show_assets: raw.project_show_assets,
    nothing: raw.nothing,
  };
  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(doc, null, 1) + '\n');
  console.log('fixture:', outPath, 'nodes:', JSON.stringify(doc.project_show_assets).length, 'sha256:', sha);
  return doc;
}

if (require.main === module) {
  const [cmd, ...rest] = process.argv.slice(2);
  let code = 0;
  if (cmd === 'solve') {
    const oi = rest.indexOf('--out');
    const outPath = oi >= 0 ? rest[oi + 1] : null;
    const fileArgs = oi >= 0 ? rest.slice(0, oi) : rest;
    solve(pairs(fileArgs), outPath);
  } else if (cmd === 'verify') {
    const mi = rest.indexOf('--map');
    if (mi < 0) throw new Error('verify needs --map <map.json>');
    const r = verify(rest[0], rest[1], rest[mi + 1]);
    code = r.ok ? 0 : 1;
  } else if (cmd === 'tree') {
    const di = rest.indexOf('--depth');
    const maxDepth = di >= 0 ? Number(rest[di + 1]) : 99;
    const file = rest[0];
    const m = treeModel(file, maxDepth);
    console.log(JSON.stringify(m, null, 1));
  } else if (cmd === 'fixture') {
    if (rest.length < 3) throw new Error('fixture needs <jsfb> <oracle.json> <out.json>');
    makeFixture(rest[0], rest[1], rest[2]);
  } else {
    console.error('usage: tree <jsfb> [--depth N] | solve <jsfb> <oracle> [...] | verify <jsfb> <oracle> --map <map> | fixture <jsfb> <oracle> <out>');
    code = 2;
  }
  process.exit(code);
}

module.exports = {
  FN, IDENT, quoteLossyIntegers, readOracle, canonicalBig, isBigDecimal,
  vecAt, vectorOfTables, stringAt, bytesAt, readings, readingsOf, isOffsetField,
  readShowAssets, walkNodes, detailsOf, detailEntry,
  flattenLeaves, groupPresence,
  enumerate, resolvePath, numMatches, valueMatches, primaryNumber, enumNumber,
  readFile, oracleRows, align, inferEnum,
  solveRows, solveGroups, solveFile, consensus, mergeSolved, buildMapDocument,
  enumNameOf, enumValueOf, verifyNodeRows, verifyDetailRows, verifyFile, verify,
  treeModel, makeFixture,
};
