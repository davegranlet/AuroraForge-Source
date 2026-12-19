#!/usr/bin/env node
'use strict';
// Aurora Forge - ArenaFX prop-set field-map solver/verifier.
//
// Sibling of arenafx-lights-map.js. Propsets use a different record model than
// lights, so this module carries its own reader while reusing the same
// value-matching method and numeric comparison:
//
//   * A prop-set .jsfb root table has:
//       f0 = uoffset -> vector of prop records (slot i <-> oracle tables[i])
//       f1 = index id (u32, exactly the oracle top-level `index_id`)
//   * Each prop record table holds scalars plus uoffset sub-tables:
//       f0 propsset_id (u32), f1 unk_id (u32),
//       f2/f3/f4 uoffset -> struct table of floats f0/f1/f2 (x/y/z),
//       f5 prop_state (u16),
//       f6 uoffset -> vector of u32 event ids,
//       f7..f12 further scalar flags/ids.
//
// The DLL oracle (see arenafx-oracle.py --fn Deserialize_propset_26) emits one
// object per record, in vector order. It omits values that equal the FlatBuffer
// default and drops the whole sub-struct ("location": null) when empty, so the
// solver requires BOTH value equality AND an identical present/absent vector
// for every record. That presence rule is what separates equally-valued flags
// (e.g. several 0/1 bytes) without guessing.
//
// Commands:
//   node arenafx-propset-map.js solve  <file.jsfb> <oracle.json> [...]
//   node arenafx-propset-map.js verify <file.jsfb> <oracle.json> --map <map.json>
//   node arenafx-propset-map.js fixture <file.jsfb> <oracle.json> <out.json>
//
// `solve` prints the derived mapping (evidence generator); `verify` exits
// non-zero on any mismatch; `fixture` writes a provenance-checked oracle dump
// for the repo test. Nothing here needs the DLL at runtime.

const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const { tableAt } = require('./jsfb-append-lib.js');
const { matches } = require('./arenafx-lights-map.js');

const FN = 'Deserialize_propset_26';
const EPS = 1e-3;
const MAX_VECTOR = 4096;

// ---------------------------------------------------------------- primitives

function numReading(buf, at, size) {
  if (size === 1) {
    const v = buf.readUInt8(at);
    return { int: v, flt: v };
  }
  if (size === 2) {
    const v = buf.readUInt16LE(at);
    return { int: v, flt: v };
  }
  if (size >= 4 && size < 8) {
    return { int: buf.readUInt32LE(at), flt: buf.readFloatLE(at) };
  }
  if (size === 8) {
    return { int: Number(buf.readBigUInt64LE(at) & 0xffffffffn), flt: NaN };
  }
  return null;
}

// Read a u32-count + u32 values vector at absolute `vec`. Returns null when the
// bytes are not a plausible vector.
function u32VectorAt(buf, vec) {
  if (vec <= 0 || vec + 4 > buf.length) return null;
  const n = buf.readUInt32LE(vec);
  if (n > MAX_VECTOR || vec + 4 + n * 4 > buf.length) return null;
  const out = [];
  for (let i = 0; i < n; i++) out.push(buf.readUInt32LE(vec + 4 + i * 4));
  return out;
}

// Candidate leaf paths for one prop record. Path syntax:
//   fN          scalar field N
//   fN.fM       field N is a uoffset to a struct table; scalar field M
//   fN[]        field N is a uoffset to a u32 vector
function propCandidates(buf, recordOff) {
  const t = tableAt(buf, recordOff);
  if (!t) return new Map();
  const out = new Map();
  for (const f of t.fields) {
    const p = 'f' + f.field;
    const num = numReading(buf, f.at, f.size);
    if (num) out.set(p, { path: p, kind: 'num', int: num.int, flt: num.flt });
    if (f.size >= 4 && f.size < 8) {
      const u = buf.readUInt32LE(f.at);
      const tgt = f.at + u;
      if (!u || tgt <= 0 || tgt >= buf.length) continue;
      const child = tableAt(buf, tgt);
      if (child) {
        for (const cf of child.fields) {
          const cp = p + '.f' + cf.field;
          const cv = numReading(buf, cf.at, cf.size);
          if (cv) out.set(cp, { path: cp, kind: 'num', int: cv.int, flt: cv.flt });
        }
        continue;
      }
      const vec = u32VectorAt(buf, tgt);
      if (vec) out.set(p + '[]', { path: p + '[]', kind: 'list', values: vec });
    }
  }
  return out;
}

// --------------------------------------------------------------- oracle walk

// Flatten one oracle record into leaf values. Groups that are null produce no
// leaves (and are reported separately by `groupPresence`).
function propValues(entry) {
  const out = [];
  (function walk(o, prefix) {
    for (const [k, v] of Object.entries(o || {})) {
      const key = prefix ? prefix + '.' + k : k;
      if (v === null || v === undefined) continue;
      if (typeof v === 'boolean') out.push({ key, kind: 'num', value: v ? 1 : 0 });
      else if (typeof v === 'number') out.push({ key, kind: 'num', value: v });
      else if (typeof v === 'string') out.push({ key, kind: 'text', value: v });
      else if (Array.isArray(v)) {
        if (v.every((x) => typeof x === 'number')) out.push({ key, kind: 'list', values: v.slice() });
      } else if (typeof v === 'object') walk(v, key);
    }
  })(entry, '');
  return out;
}

// Top-level object groups (location/rotation/scale/...) and whether they are
// present. Used to prove which uoffset field owns which component group.
function groupPresence(entry) {
  const out = [];
  for (const [k, v] of Object.entries(entry || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v)) out.push({ group: k, present: true });
    else if (v === null) out.push({ group: k, present: false });
  }
  return out;
}

function propMatch(o, c) {
  if (!c) return false;
  if (o.kind === 'text') return c.kind === 'text' && c.text === o.value;
  if (o.kind === 'list') {
    return c.kind === 'list' && Array.isArray(c.values) && c.values.length === o.values.length &&
      c.values.every((v, i) => v === o.values[i]);
  }
  if (c.kind !== 'num') return false;
  return matches({ kind: 'num', value: o.value }, { kind: 'num', int: c.int, flt: c.flt });
}

// ---------------------------------------------------------------- file model

function readOracle(oraclePath) {
  const j = JSON.parse(fs.readFileSync(oraclePath, 'utf8'));
  if (!j || !Array.isArray(j.tables)) {
    throw new Error('oracle JSON has no `tables` array: ' + oraclePath);
  }
  return { indexId: j.index_id, tables: j.tables, function: j.function || FN };
}

// Resolve the record vector of a prop-set file. Throws instead of skipping on
// any structural surprise so a wrong family fails loudly.
function propRecords(buf) {
  if (buf.length < 8) throw new Error('not a jsfb: file too short');
  const root = buf.readUInt32LE(0);
  const rootTable = tableAt(buf, root);
  if (!rootTable) throw new Error('not a jsfb: root is not a table');
  const f0 = rootTable.fields.find((f) => f.field === 0 && f.size === 4);
  if (!f0) throw new Error('prop-set root has no f0 record vector');
  const vec = f0.at + buf.readUInt32LE(f0.at);
  if (vec + 4 > buf.length) throw new Error('record vector out of bounds');
  const n = buf.readUInt32LE(vec);
  // Some propsets are valid but empty (PropsSetEmpty, PropsSet_69, ...): the
  // oracle reports zero tables. Anything else is a structural error.
  if (n > 100000 || vec + 4 + n * 4 > buf.length) {
    throw new Error('record vector count implausible: ' + n);
  }
  const records = [];
  for (let i = 0; i < n; i++) {
    const slot = vec + 4 + i * 4;
    const rel = buf.readUInt32LE(slot);
    const off = rel ? slot + rel : 0;
    const t = off ? tableAt(buf, off) : null;
    if (!t) throw new Error('record ' + i + ' is not a table');
    records.push({ index: i, off, table: t });
  }
  const idField = rootTable.fields.find((f) => f.field === 1 && f.size === 4);
  const indexId = idField ? buf.readUInt32LE(idField.at) : undefined;
  return { records, indexId };
}

// Align oracle tables to records and fail on any drift.
function align(buf, oracle, label) {
  const { records, indexId } = propRecords(buf);
  if (oracle.tables.length !== records.length) {
    throw new Error((label || '') + ' record/oracle count mismatch: ' + records.length + ' vs ' + oracle.tables.length);
  }
  const rows = records.map((r, i) => {
    const entry = oracle.tables[i];
    const cands = propCandidates(buf, r.off);
    const id = cands.get('f0');
    if (entry.propsset_id !== undefined && id && id.int !== entry.propsset_id) {
      throw new Error((label || '') + ' record ' + i + ' propsset_id mismatch: ' + id.int + ' vs ' + entry.propsset_id);
    }
    return { index: i, entry, cands };
  });
  return { rows, indexId };
}

// ------------------------------------------------------------------- solving

function pathOrder(a, b) {
  const ai = a.replace('[]', '').split('.').map((s) => Number(s.slice(1)));
  const bi = b.replace('[]', '').split('.').map((s) => Number(s.slice(1)));
  const len = Math.min(ai.length, bi.length);
  for (let i = 0; i < len; i++) if (ai[i] !== bi[i]) return ai[i] - bi[i];
  return ai.length - bi.length;
}

// Solve one file. Presence vectors are computed over all rows, so a key is only
// accepted when its path is present exactly when the oracle emits the key.
function solveRows(rows) {
  const keys = [];
  const keyInfo = new Map();
  const rowVals = rows.map((row) => {
    const m = new Map();
    for (const o of propValues(row.entry)) m.set(o.key, o);
    return m;
  });
  for (const vals of rowVals) {
    for (const key of vals.keys()) {
      if (!keyInfo.has(key)) {
        keyInfo.set(key, { kind: vals.get(key).kind, order: keys.length });
        keys.push(key);
      }
    }
  }
  // Candidate paths seen anywhere in the file.
  const paths = new Set();
  for (const row of rows) for (const p of row.cands.keys()) paths.add(p);

  const fields = {};
  const notes = [];
  const evidence = {};
  const used = new Set();

  for (const key of keys) {
    const info = keyInfo.get(key);
    const full = [];
    for (const p of paths) {
      let ok = true;
      let checks = 0;
      for (let i = 0; i < rows.length; i++) {
        const o = rowVals[i].get(key);
        const c = rows[i].cands.get(p);
        if (!o) { if (c) { ok = false; break; } continue; }
        if (!c || !propMatch(o, c)) { ok = false; break; }
        checks++;
      }
      if (ok && checks > 0) full.push({ path: p, checks });
    }
    if (!full.length) {
      const partial = [];
      for (const p of paths) {
        let checks = 0;
        let valueOk = true;
        let presenceOk = true;
        for (let i = 0; i < rows.length; i++) {
          const o = rowVals[i].get(key);
          const c = rows[i].cands.get(p);
          if (!o) { if (c) presenceOk = false; continue; }
          if (!c) { presenceOk = false; continue; }
          checks++;
          if (!propMatch(o, c)) valueOk = false;
        }
        if (checks) partial.push({ path: p, checks, valueOk, presenceOk });
      }
      partial.sort((a, b) => b.checks - a.checks);
      notes.push(key + ': no path with exact presence+value coverage (best ' +
        (partial[0] ? partial[0].path + ' ' + partial[0].checks + ' value-checks' : 'none') + ')');
      continue;
    }
    full.sort((a, b) => pathOrder(a.path, b.path));
    // A record field cannot be a scalar and a vector/sub-table at the same
    // time. Track how each root field is used: 'scalar' (fN or fN[]) or 'sub'
    // (fN.fM). Scalar use blocks every path on that root; sub use only blocks
    // further scalar readings, sibling axes still share the root.
    const rootOf = (p) => (p.match(/^f\d+/) || [p])[0];
    const rootUsage = new Map();
    for (const u of used) {
      const r = rootOf(u);
      const isSub = u !== r && u !== r + '[]';
      if (!isSub) rootUsage.set(r, 'scalar');
      else if (!rootUsage.has(r)) rootUsage.set(r, 'sub');
    }
    const allowed = (p) => {
      const usage = rootUsage.get(rootOf(p));
      if (!usage) return true;
      if (usage === 'scalar') return false;
      return p !== rootOf(p) && p !== rootOf(p) + '[]';
    };
    const options = full.filter((c) => allowed(c.path));
    // Sibling affinity: rotation.x/y/z should share the same parent field.
    const dot = key.lastIndexOf('.');
    let prefer = null;
    if (dot > 0) {
      const sib = key.slice(0, dot) + '.';
      for (const [k2, p2] of Object.entries(fields)) {
        if (k2.startsWith(sib)) { prefer = p2.slice(0, p2.lastIndexOf('.') + 1); break; }
      }
    }
    let pick = prefer ? options.find((c) => !used.has(c.path) && c.path.startsWith(prefer)) : undefined;
    if (!pick) pick = options.find((c) => !used.has(c.path));
    if (!pick) { notes.push(key + ': every matching path already claimed'); continue; }
    used.add(pick.path);
    fields[key] = pick.path;
    evidence[key] = pick.checks;
  }
  return { fields, notes, evidence, keys };
}

// Structural check: the oracle's null/non-null groups must match the presence
// of a uoffset-to-struct field (fN) with float children. Returns candidates.
function structuralGroups(buf, rows) {
  const groups = new Set();
  for (const row of rows) for (const g of groupPresence(row.entry)) groups.add(g.group);
  const out = {};
  for (const g of groups) {
    const present = [];
    for (const row of rows) {
      const gp = groupPresence(row.entry).find((x) => x.group === g);
      present.push(gp ? gp.present : false);
    }
    const fields = new Set();
    for (const row of rows) for (const p of row.cands.keys()) if (/^f\d+\.f\d+$/.test(p)) fields.add(p.split('.')[0]);
    const matchesGroup = [];
    for (const f of fields) {
      const have = rows.map((row) => [...row.cands.keys()].some((p) => p.startsWith(f + '.')));
      if (have.every((h, i) => h === present[i])) matchesGroup.push(f);
    }
    out[g] = { presentCount: present.filter(Boolean).length, candidateFields: matchesGroup.sort(pathOrder) };
  }
  return out;
}

function solveFile(buf, oracle, label) {
  const { rows, indexId } = align(buf, oracle, label);
  const solved = solveRows(rows);
  const groups = structuralGroups(buf, rows);
  return { ...solved, groups, indexId, records: rows.length };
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

function solve(filePairs) {
  const perFile = [];
  for (const p of filePairs) {
    const buf = fs.readFileSync(p.jsfb);
    const oracle = readOracle(p.oracle);
    const r = solveFile(buf, oracle, p.jsfb);
    perFile.push({ jsfb: p.jsfb, ...r });
    console.log('== ' + path.basename(p.jsfb) + '  records=' + r.records + '  index_id=' + r.indexId);
    for (const [k, v] of Object.entries(r.fields)) console.log('   ' + k.padEnd(16) + ' -> ' + v.padEnd(8) + ' ' + r.evidence[k] + '/' + r.records);
    for (const n of r.notes) console.log('   ! ' + n);
    for (const [g, info] of Object.entries(r.groups)) {
      console.log('   group ' + g.padEnd(10) + ' present=' + info.presentCount + '/' + r.records + ' field=' + (info.candidateFields.join(',') || 'none'));
    }
  }
  // Consensus: same key must resolve to the same path in every file where it
  // was solved. Keys that only one file proves are kept but flagged.
  const types = {};
  const byKey = new Map();
  for (const f of perFile) {
    for (const [k, p] of Object.entries(f.fields)) {
      if (!byKey.has(k)) byKey.set(k, new Map());
      const m = byKey.get(k);
      if (!m.has(p)) m.set(p, { files: 0, checks: 0 });
      const e = m.get(p);
      e.files++;
      e.checks += f.evidence[k];
    }
  }
  const fields = {};
  const evidence = {};
  const conflicts = [];
  for (const [k, m] of byKey) {
    const ranked = [...m.entries()].sort((a, b) => b[1].files - a[1].files || b[1].checks - a[1].checks);
    if (ranked.length > 1) conflicts.push({ key: k, paths: [...m.keys()] });
    fields[k] = ranked[0][0];
    evidence[k] = { files: ranked[0][1].files, checks: ranked[0][1].checks };
  }
  const keys = Object.keys(fields).sort();
  types.prop_entry = {
    oracle: 'tables[i]',
    fields: Object.fromEntries(keys.map((k) => [k, fields[k]])),
    evidence: Object.fromEntries(keys.map((k) => [k, evidence[k]])),
    conflicts,
  };
  console.log('\n== consensus  keys=' + keys.length + '  conflicts=' + conflicts.length);
  for (const k of keys) console.log('   ' + k.padEnd(16) + ' -> ' + fields[k].padEnd(8) + ' files=' + evidence[k].files + ' checks=' + evidence[k].checks);
  for (const c of conflicts) console.log('   ! CONFLICT ' + c.key + ': ' + c.paths.join(' / '));
  return { types };
}

// Verify one file against a map spec. Returns per-key counts so the shipped
// map's evidence block is measured, not asserted.
function verifyFile(jsfbPath, oracle, spec, wantIndexId) {
  const buf = fs.readFileSync(jsfbPath);
  const { rows, indexId } = align(buf, oracle, jsfbPath);
  let checks = 0;
  const checksByKey = {};
  const failures = [];
  for (const row of rows) {
    for (const o of propValues(row.entry)) {
      const entry = spec.fields[o.key];
      if (!entry) continue;
      const p = typeof entry === 'string' ? entry : entry.path;
      if (!p) continue;
      checks++;
      checksByKey[o.key] = (checksByKey[o.key] || 0) + 1;
      const c = row.cands.get(p);
      if (!propMatch(o, c)) failures.push(path.basename(jsfbPath) + '@' + row.index + ' ' + o.key + ' -> ' + p);
    }
  }
  if (wantIndexId && indexId !== undefined && oracle.indexId !== undefined) {
    checks++;
    if (indexId !== oracle.indexId) failures.push(path.basename(jsfbPath) + ' index_id ' + indexId + ' != oracle ' + oracle.indexId);
  }
  return { checks, checksByKey, failures, records: rows.length };
}

function verify(jsfbPath, oraclePath, mapPath) {
  const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  const spec = map.types && map.types.prop_entry;
  if (!spec) throw new Error('map has no types.prop_entry');
  const wantIndexId = !!(map.recordModel && map.recordModel.indexIdField === 1);
  const r = verifyFile(jsfbPath, readOracle(oraclePath), spec, wantIndexId);
  console.log(path.basename(jsfbPath) + ': verified checks=' + r.checks + ' failures=' + r.failures.length);
  for (const f of r.failures.slice(0, 20)) console.log('  ' + f);
  return { checks: r.checks, failures: r.failures.length, ok: r.failures.length === 0 };
}

// Resolve a mapped path against one record. Returns the absolute byte offset,
// width and kind, or throws when the path does not resolve.
function resolvePath(buf, recordOff, p) {
  const t = tableAt(buf, recordOff);
  if (!t) throw new Error('record is not a table');
  const m = p.match(/^f(\d+)(?:(\.)f(\d+)|(\[\])|\s*)$/);
  if (!m) throw new Error('unsupported path syntax: ' + p);
  const base = t.fields.find((f) => f.field === Number(m[1]));
  if (!base) throw new Error('field f' + m[1] + ' absent in this record');
  if (m[4]) {
    const vec = base.at + buf.readUInt32LE(base.at);
    if (!u32VectorAt(buf, vec)) throw new Error(p + ' is not a u32 vector here');
    return { kind: 'vector', at: vec };
  }
  if (m[2]) {
    const child = tableAt(buf, base.at + buf.readUInt32LE(base.at));
    if (!child) throw new Error('f' + m[1] + ' is not a sub-table here');
    const cf = child.fields.find((f) => f.field === Number(m[3]));
    if (!cf) throw new Error(p + ' leaf absent in this record');
    return { kind: 'scalar', at: cf.at, size: cf.size };
  }
  return { kind: 'scalar', at: base.at, size: base.size };
}

// Evidence-only demo: patch ONE mapped scalar on a COPY and report the exact
// byte range. The caller can then re-run the oracle on the copy. This proves
// the map addresses the intended bytes; it is not a production writer.
function probeEdit(jsfbPath, oraclePath, mapPath, recordIndex, key, value, type, outPath) {
  const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  const spec = map.types.prop_entry;
  const entry = spec.fields[key];
  if (!entry) throw new Error('map has no key ' + key);
  const p = typeof entry === 'string' ? entry : entry.path;
  const buf = Buffer.from(fs.readFileSync(jsfbPath));
  const oracle = readOracle(oraclePath);
  const { records } = propRecords(buf);
  if (records.length !== oracle.tables.length) throw new Error('record/oracle count mismatch');
  const rec = records[recordIndex];
  if (!rec) throw new Error('record index out of range');
  const target = resolvePath(buf, rec.off, p);
  if (target.kind !== 'scalar') throw new Error('probe-edit only supports scalar paths, got ' + p);
  const n = Number(value);
  let width;
  if (type === 'u8') { width = 1; buf.writeUInt8(n & 0xff, target.at); }
  else if (type === 'u16') { width = 2; buf.writeUInt16LE(n & 0xffff, target.at); }
  else if (type === 'u32') { width = 4; buf.writeUInt32LE(n >>> 0, target.at); }
  else if (type === 'f32') { width = 4; buf.writeFloatLE(n, target.at); }
  else throw new Error('type must be u8|u16|u32|f32');
  if (target.size < width) throw new Error('field is only ' + target.size + ' bytes, cannot write ' + type);
  fs.writeFileSync(outPath, buf);
  const before = oracle.tables[recordIndex];
  console.log('record', recordIndex, 'key', key, 'path', p, 'offset', target.at, 'bytes', width);
  console.log('oracle before:', JSON.stringify(before[key] === undefined ? before : before[key]));
  console.log('wrote', n, 'as', type, '->', outPath);
  return { offset: target.at, width, path: p };
}

function makeFixture(jsfbPath, oraclePath, outPath) {
  const oracle = readOracle(oraclePath);
  const raw = JSON.parse(fs.readFileSync(oraclePath, 'utf8'));
  const sha = crypto.createHash('sha256').update(fs.readFileSync(jsfbPath)).digest('hex').toUpperCase();
  const doc = {
    source: jsfbPath.split(path.sep).join('/'),
    sourceSha256: sha,
    function: FN,
    oracle: 'FXEngine.dll !' + FN + ' (reference only)',
    index_id: oracle.indexId,
    tables: raw.tables,
  };
  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(doc, null, 1) + '\n');
  console.log('fixture:', outPath, 'records:', doc.tables.length, 'sha256:', sha);
  return doc;
}

if (require.main === module) {
  const [cmd, ...rest] = process.argv.slice(2);
  let code = 0;
  if (cmd === 'solve') {
    const out = solve(pairs(rest));
    if (process.env.ARENAFX_MAP_OUT) {
      fs.writeFileSync(process.env.ARENAFX_MAP_OUT, JSON.stringify(out, null, 2));
      console.log('wrote ' + process.env.ARENAFX_MAP_OUT);
    }
  } else if (cmd === 'verify') {
    const mi = rest.indexOf('--map');
    if (mi < 0) throw new Error('verify needs --map <map.json>');
    const r = verify(rest[0], rest[1], rest[mi + 1]);
    code = r.ok ? 0 : 1;
  } else if (cmd === 'fixture') {
    if (rest.length < 3) throw new Error('fixture needs <jsfb> <oracle.json> <out.json>');
    makeFixture(rest[0], rest[1], rest[2]);
  } else if (cmd === 'probe-edit') {
    // probe-edit <jsfb> <oracle> <record> <key> <value> <u8|u16|u32|f32> <out>
    //           --map <map.json>
    const mi = rest.indexOf('--map');
    if (mi < 0) throw new Error('probe-edit needs --map <map.json>');
    const a = rest.slice(0, mi);
    if (a.length < 7) throw new Error('probe-edit needs <jsfb> <oracle> <record> <key> <value> <type> <out>');
    probeEdit(a[0], a[1], rest[mi + 1], Number(a[2]), a[3], a[4], a[5], a[6]);
  } else {
    console.error('usage: solve <jsfb> <oracle> [...] | verify <jsfb> <oracle> --map <map> | fixture <jsfb> <oracle> <out> | probe-edit <jsfb> <oracle> <record> <key> <value> <u8|u16|u32|f32> <out> --map <map>');
    code = 2;
  }
  process.exit(code);
}

module.exports = {
  FN, propCandidates, propValues, groupPresence, propMatch, propRecords, readOracle,
  align, solveRows, structuralGroups, solveFile, solve, verifyFile, verify,
  resolvePath, probeEdit, makeFixture,
};
