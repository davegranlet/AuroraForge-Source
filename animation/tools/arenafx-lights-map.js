#!/usr/bin/env node
'use strict';
// Aurora Forge - ArenaFX lights field-map solver/verifier.
//
// The ArenaFX add-on's FXEngine.dll is used as an independent reference oracle
// (see arenafx-oracle.py). This module turns oracle JSON dumps plus their
// source .jsfb into a proven mapping of oracle key -> JSFB field path, and
// re-checks a declared mapping against any lights file.
//
// Structure discovered by value matching (2026-11-07):
//   * A lights .jsfb is an array of light records. Every record starts at a
//     table whose field 0 is an id hash (the oracle node `id`).
//   * Record field 3 is a uoffset to a vector of property slots.
//   * Each slot points at a wrapper table: f1 = property name id (u16),
//     f2 = uoffset to the property payload table.
//   * The oracle emits one entry per slot, in slot order, so entry i <-> slot i.
//   * Keys map to payload field paths; sub-structs are one more uoffset hop
//     (e.g. Location_table.location.x = payload f0 -> table f0).
//
// Commands:
//   node arenafx-lights-map.js solve  <file.jsfb> <oracle.json> [...]
//   node arenafx-lights-map.js verify <file.jsfb> <oracle.json> --map <map.json>
//
// solve prints the derived mapping (evidence generator); verify exits non-zero
// on any mismatch.

const fs = require('fs');
const { tableAt } = require('./jsfb-append-lib.js');

const EPS = 1e-3;

// ---------------------------------------------------------------- primitives

function printable(buf) {
  if (buf.length === 0) return true; // zero-length string is valid
  return /^[\x20-\x7e]*$/.test(buf.toString('latin1'));
}

function stringAt(buf, off) {
  if (off < 0 || off + 4 > buf.length) return null;
  const len = buf.readUInt32LE(off);
  if (len > 300 || off + 4 + len > buf.length) return null;
  const s = buf.subarray(off + 4, off + 4 + len);
  if (!printable(s)) return null;
  return s.toString('latin1');
}

function fieldValue(buf, f) {
  const out = { field: f.field, size: f.size };
  if (f.size === 1) { out.int = buf.readUInt8(f.at); out.flt = out.int; }
  else if (f.size === 2) { out.int = buf.readUInt16LE(f.at); out.flt = out.int; }
  else if (f.size >= 4 && f.size < 8) { out.int = buf.readUInt32LE(f.at); out.flt = buf.readFloatLE(f.at); }
  else if (f.size === 8) { out.int = Number(buf.readBigUInt64LE(f.at) & 0xffffffffn); out.flt = NaN; }
  return out;
}

function collectPaths(buf, table, depth, prefix, out) {
  const t = tableAt(buf, table);
  if (!t || depth > 3) return out;
  for (const f of t.fields) {
    const path = prefix + 'f' + f.field;
    if (f.size >= 4 && f.size < 8) {
      const u = buf.readUInt32LE(f.at);
      const tgt = f.at + u;
      if (u && tgt > 0 && tgt < buf.length) {
        const s = stringAt(buf, tgt);
        if (s !== null) {
          out.push({ path: path + '#str', kind: 'text', text: s });
          const v0 = fieldValue(buf, f);
          out.push({ path, kind: 'num', int: v0.int, flt: v0.flt });
          continue;
        }
        if (tableAt(buf, tgt)) {
          // The same 4 bytes can be a stored scalar that happens to land on a
          // table, or a genuine uoffset. Emit both readings and let evidence
          // decide which one the oracle used.
          collectPaths(buf, tgt, depth + 1, path + '.', out);
          const v0 = fieldValue(buf, f);
          out.push({ path, kind: 'num', int: v0.int, flt: v0.flt });
          continue;
        }
      }
    }
    const v = fieldValue(buf, f);
    if (f.size <= 7) out.push({ path, kind: 'num', int: v.int, flt: v.flt });
  }
  return out;
}

function matches(o, v) {
  if (o.kind === 'text') return v.kind === 'text' && v.text === o.value;
  if (v.kind !== 'num') return false;
  const n = o.value;
  if (Number.isInteger(n) && Math.abs(n) <= 0xffffffff && v.int === n) return true;
  return Number.isFinite(v.flt) && Math.abs(v.flt - n) <= EPS * Math.max(1, Math.abs(n));
}

// ------------------------------------------------------------------- records

function slotVector(buf, record) {
  const f3 = record.fields.find((f) => f.field === 3);
  if (!f3 || f3.size !== 4) return null;
  const vec = f3.at + buf.readUInt32LE(f3.at);
  if (vec <= 0 || vec + 4 > buf.length) return null;
  const n = buf.readUInt32LE(vec);
  if (!n || n > 4096 || vec + 4 + n * 4 > buf.length) return null;
  const slots = [];
  for (let i = 0; i < n; i++) {
    const slot = vec + 4 + i * 4;
    const rel = buf.readUInt32LE(slot);
    if (!rel) { slots.push(null); continue; }
    const wrapper = tableAt(buf, slot + rel);
    if (!wrapper) { slots.push(null); continue; }
    const nameF = wrapper.fields.find((f) => f.field === 1 && f.size === 2);
    const payloadF = wrapper.fields.find((f) => f.field === 2 && f.size === 4);
    const nameId = nameF ? buf.readUInt16LE(nameF.at) : null;
    let payload = null;
    if (payloadF) {
      const p = payloadF.at + buf.readUInt32LE(payloadF.at);
      if (tableAt(buf, p)) payload = p;
    }
    slots.push({ wrapper: wrapper.table, nameId, payload });
  }
  return slots;
}

function buildF0(buf) {
  const seen = new Set();
  const byF0 = new Map();
  const queue = [buf.readUInt32LE(0)];
  while (queue.length) {
    const off = queue.shift();
    if (seen.has(off)) continue;
    const t = tableAt(buf, off);
    if (!t) continue;
    seen.add(off);
    const f0 = t.fields.find((f) => f.field === 0);
    if (f0 && f0.size === 4) {
      const v = buf.readUInt32LE(f0.at);
      if (!byF0.has(v)) byF0.set(v, []);
      byF0.get(v).push(off);
    }
    for (const f of t.fields) {
      if (f.size !== 4) continue;
      const u = buf.readUInt32LE(f.at);
      const tgt = f.at + u;
      if (tgt <= 0 || tgt + 4 > buf.length) continue;
      if (tableAt(buf, tgt)) { queue.push(tgt); continue; }
      const n = buf.readUInt32LE(tgt);
      if (n > 0 && n < 500000 && tgt + 4 + n * 4 <= buf.length) {
        let tabular = 0;
        for (let i = 0; i < Math.min(n, 64); i++) {
          const slot = tgt + 4 + i * 4;
          const rel = buf.readUInt32LE(slot);
          if (rel && tableAt(buf, slot + rel)) tabular++;
        }
        if (tabular > 0) {
          for (let i = 0; i < n; i++) {
            const slot = tgt + 4 + i * 4;
            const rel = buf.readUInt32LE(slot);
            if (rel) queue.push(slot + rel);
          }
        }
      }
    }
  }
  return byF0;
}

// --------------------------------------------------------------- oracle walk

function oracleScalars(data, prefix) {
  const out = [];
  for (const [k, v] of Object.entries(data || {})) {
    const key = prefix ? prefix + '.' + k : k;
    if (typeof v === 'boolean') out.push({ key, kind: 'num', value: v ? 1 : 0 });
    else if (typeof v === 'number') out.push({ key, kind: 'num', value: v });
    else if (typeof v === 'string') out.push({ key, kind: 'text', value: v });
    else if (v && typeof v === 'object' && !Array.isArray(v)) out.push(...oracleScalars(v, key));
  }
  return out;
}

function flattenOracle(oracle) {
  if (Array.isArray(oracle.nodes)) {
    return oracle.nodes.map((n) => ({
      id: n.id,
      depth: n.depth === undefined ? 0 : n.depth,
      entries: (n.entries || []).map((e) => ({ type: e.data_type, data: e.data })),
    }));
  }
  const out = [];
  (function walk(node, depth) {
    out.push({ id: node.id, depth, entries: (node.entries || []).map((e) => ({ type: e.data_type, data: e.data })) });
    for (const c of node.children || []) walk(c, depth + 1);
  })(oracle, 0);
  return out;
}

// ---------------------------------------------------------------- analysis

function analyse(jsfbPath, oraclePath) {
  const buf = fs.readFileSync(jsfbPath);
  const oracle = JSON.parse(fs.readFileSync(oraclePath, 'utf8'));
  const nodes = flattenOracle(oracle);
  const byF0 = buildF0(buf);

  const samples = []; // {type, nameId, payload, data, id, slot}
  const typeNameIds = new Map(); // type -> Map(nameId -> count)
  let records = 0;
  for (const n of nodes) {
    if (!n.entries.length) continue;
    const hits = byF0.get(n.id);
    if (!hits || hits.length !== 1) continue;
    const rec = tableAt(buf, hits[0]);
    if (!rec) continue;
    const slots = slotVector(buf, rec);
    if (!slots || slots.length !== n.entries.length) continue;
    records++;
    n.entries.forEach((e, i) => {
      const s = slots[i];
      if (!s || !s.payload) return;
      samples.push({ type: e.type, nameId: s.nameId, payload: s.payload, data: e.data, id: n.id, slot: i });
      if (!typeNameIds.has(e.type)) typeNameIds.set(e.type, new Map());
      const m = typeNameIds.get(e.type);
      m.set(s.nameId, (m.get(s.nameId) || 0) + 1);
    });
  }
  return { buf, samples, typeNameIds, records, nodes };
}

// Sort field paths by numeric field id sequence: f0 < f1 < f0.f0 < f0.f1 ...
function pathOrder(a, b) {
  const ai = a.split('.').map((s) => Number(s.slice(1)));
  const bi = b.split('.').map((s) => Number(s.slice(1)));
  const len = Math.min(ai.length, bi.length);
  for (let i = 0; i < len; i++) if (ai[i] !== bi[i]) return ai[i] - bi[i];
  return ai.length - bi.length;
}

// Solve one entry type: find field paths that reproduce every oracle value.
function solveType(buf, samples) {
  const keyInfo = new Map();
  for (const s of samples) for (const o of oracleScalars(s.data)) {
    if (!keyInfo.has(o.key)) keyInfo.set(o.key, { kind: o.kind, present: 0 });
    keyInfo.get(o.key).present++;
  }
  const acc = new Map(); // key -> Map(path -> hits)
  for (const s of samples) {
    const paths = collectPaths(buf, s.payload, 0, '', []);
    for (const o of oracleScalars(s.data)) {
      if (!acc.has(o.key)) acc.set(o.key, new Map());
      const m = acc.get(o.key);
      for (const p of paths) if (matches(o, p)) m.set(p.path, (m.get(p.path) || 0) + 1);
    }
  }
  const fields = {};
  const notes = [];
  // Full-coverage candidate paths per key, then a greedy bijection in oracle
  // key order so a key never steals the field already explained for another.
  const keyOrder = [...keyInfo.keys()];
  const cand = new Map();
  for (const key of keyOrder) {
    const info = keyInfo.get(key);
    const m = acc.get(key) || new Map();
    const full = [...m.entries()].filter(([, hits]) => hits === info.present).map(([path]) => path);
    cand.set(key, full.sort(pathOrder));
    if (!full.length) {
      const ranked = [...m.entries()].sort((a, b) => b[1] - a[1]);
      notes.push(key + ': no full-coverage path (best ' + (ranked[0] ? ranked[0][0] + ' ' + ranked[0][1] + '/' + info.present : 'none') + ')');
    }
  }
  const used = new Set();
  for (const key of keyOrder) {
    const options = cand.get(key) || [];
    if (!options.length) continue;
    // Sibling affinity: keys like unk_7.x/unk_7.y should resolve under the same
    // parent table when a sibling was already assigned (f9.f0 -> f9.f1).
    const dot = key.lastIndexOf('.');
    let prefer = null;
    if (dot > 0) {
      const sibPrefix = key.slice(0, dot) + '.';
      for (const [k2, p2] of Object.entries(fields)) {
        if (k2.startsWith(sibPrefix)) { prefer = p2.slice(0, p2.lastIndexOf('.') + 1); break; }
      }
    }
    let pick = prefer ? options.find((p) => !used.has(p) && p.startsWith(prefer)) : undefined;
    if (!pick) pick = options.find((p) => !used.has(p));
    if (!pick) { notes.push(key + ': every matching path already claimed (' + options.join(',') + ')'); continue; }
    used.add(pick);
    fields[key] = pick;
  }
  return { fields, notes, n: samples.length };
}

// ------------------------------------------------------------------ commands

function solve(pairs) {
  const all = [];
  for (const p of pairs) {
    const a = analyse(p.jsfb, p.oracle);
    const byType = new Map();
    for (const s of a.samples) {
      if (!byType.has(s.type)) byType.set(s.type, []);
      byType.get(s.type).push(s);
    }
    console.log('== ' + p.jsfb + '  records=' + a.records + '  samples=' + a.samples.length);
    const fileResult = {};
    for (const [type, samples] of byType) {
      if (samples.length < 2) continue;
      const solved = solveType(a.buf, samples);
      const ids = a.typeNameIds.get(type);
      const idList = [...ids.entries()].sort((x, y) => y[1] - x[1]).map(([id, n]) => id + 'x' + n).join(',');
      console.log('  ' + type.padEnd(16) + ' n=' + String(samples.length).padStart(4) + ' nameIds=' + idList);
      for (const [k, v] of Object.entries(solved.fields)) console.log('     ' + k.padEnd(22) + ' -> ' + v + '  ' + samples.length + '/' + samples.length);
      for (const note of solved.notes) console.log('     ! ' + note);
      fileResult[type] = { nameIds: [...ids.keys()], fields: solved.fields, unproven: solved.notes };
    }
    all.push({ jsfb: p.jsfb, result: fileResult });
  }
  // consensus across files
  const consensus = {};
  const types = new Set(all.flatMap((a) => Object.keys(a.result)));
  for (const type of types) {
    const maps = all.map((a) => a.result[type]).filter(Boolean);
    const keys = new Set(maps.flatMap((m) => Object.keys(m.fields)));
    const out = {};
    for (const k of keys) {
      const vals = maps.map((m) => m.fields[k]).filter((v) => v !== undefined);
      const uniq = [...new Set(vals)];
      out[k] = uniq.length === 1 ? uniq[0] : null;
    }
    consensus[type] = out;
  }
  console.log('\n== consensus');
  for (const [type, fields] of Object.entries(consensus)) {
    console.log('  ' + type);
    for (const [k, v] of Object.entries(fields)) console.log('     ' + k.padEnd(22) + ' -> ' + (v || 'CONFLICT'));
  }
  return { files: all, consensus };
}

function verify(jsfbPath, oraclePath, mapPath) {
  const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  const a = analyse(jsfbPath, oraclePath);
  let checks = 0;
  const failures = [];
  for (const s of a.samples) {
    const spec = map.types[s.type];
    if (!spec) continue;
    const paths = collectPaths(a.buf, s.payload, 0, '', []);
    for (const o of oracleScalars(s.data)) {
      const path = spec.fields[o.key];
      if (!path) continue;
      const v = paths.find((p) => p.path === path);
      checks++;
      if (!v || !matches(o, v)) failures.push(s.type + '@' + s.id + ' ' + o.key + ' -> ' + path);
    }
  }
  console.log('verified checks:', checks, 'failures:', failures.length);
  for (const f of failures.slice(0, 20)) console.log('  ' + f);
  return failures.length === 0;
}

if (require.main === module) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'solve') {
    const pairs = [];
    for (let i = 0; i < rest.length; i += 2) {
      if (!rest[i + 1]) throw new Error('solve needs <file.jsfb> <oracle.json> pairs');
      pairs.push({ jsfb: rest[i], oracle: rest[i + 1] });
    }
    const out = solve(pairs);
    if (process.env.ARENAFX_MAP_OUT) {
      fs.writeFileSync(process.env.ARENAFX_MAP_OUT, JSON.stringify(out, null, 2));
      console.log('wrote ' + process.env.ARENAFX_MAP_OUT);
    }
  } else if (cmd === 'verify') {
    const mi = rest.indexOf('--map');
    if (mi < 0) throw new Error('verify needs --map <map.json>');
    process.exit(verify(rest[0], rest[1], rest[mi + 1]) ? 0 : 1);
  } else {
    console.error('usage: solve <jsfb> <oracle> [...] | verify <jsfb> <oracle> --map <map.json>');
    process.exit(2);
  }
}

module.exports = { analyse, solveType, oracleScalars, collectPaths, slotVector, matches, verify };
