#!/usr/bin/env node
'use strict';
// Add a new match type by APPENDING rows; every existing row is preserved.
//
//   node append-2k26-matchtype-entry.js --workdir DIR --outdir DIR \
//        --template 19 --id 157 --composition "ONE ON ONE" --rule "MY NEW MODE" \
//        --sdb <ENG.sdb>
//
// The three tables are parallel 156-row vectors indexed by the same id:
//   Rules/GameTypeData.jsfb          root.f0 -> vector@24      (names in f4/f5/f9/f10/f12/f13/f14)
//   Rules/TagRuleData.jsfb           root.f0 -> vector@24
//   MatchCreator/MatchCreatorTables.jsfb  root.f2.f0 -> vector (offset found structurally)
//
// Names are ENG.sdb record ids. An existing exact string is reused; a new string
// is appended through the project's 2K26 SDB tool (offset-keyed cipher, raw).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { appendClone } = require('./jsfb-clone-append');
const { tableAt, readVector, fieldByIndex } = require('./jsfb-append-lib');
const { indexRecords } = require('./sdb-2k26');

function arg(name, required = true) {
  const i = process.argv.indexOf('--' + name);
  if (i < 0) { if (required) { console.error('missing --' + name); process.exit(2); } return undefined; }
  return process.argv[i + 1];
}
const workdir = arg('workdir');
const outdir = arg('outdir');
const template = Number(arg('template'));
const newId = Number(arg('id'));
const composition = arg('composition');
const rule = arg('rule');
const sdbPath = arg('sdb');

const FILES = {
  gameType: { file: 'Rules/GameTypeData.jsfb', chain: [0] },
  tagRule: { file: 'Rules/TagRuleData.jsfb', chain: [0] },
  matchCreator: { file: 'MatchCreator/MatchCreatorTables.jsfb', chain: [2, 0] },
};

// Resolve the record vector through an explicit field chain so the three
// look-alike 156-row vectors in MatchCreatorTables cannot be confused.
function recordVector(buf, chain) {
  let table = buf.readUInt32LE(0);
  for (const f of chain) {
    const t = tableAt(buf, table);
    if (!t) throw new Error('not a table at ' + table);
    const field = fieldByIndex(t, f);
    if (!field) throw new Error('field ' + f + ' absent at ' + table);
    table = field.at + buf.readUInt32LE(field.at);
  }
  const count = buf.readUInt32LE(table);
  return { vec: table, count };
}

// --- locate the record vector per file -------------------------------------
function findRecordVector(buf) {
  const root = buf.readUInt32LE(0);
  const seen = new Set([root]);
  const queue = [root];
  while (queue.length) {
    const off = queue.shift();
    const t = tableAt(buf, off);
    if (!t) continue;
    for (const f of t.fields) {
      if (f.size < 4) continue;
      const target = f.at + buf.readUInt32LE(f.at);
      if (target + 4 > buf.length) continue;
      const n = buf.readUInt32LE(target);
      if (n > 10 && n < 5000 && target + 4 + n * 4 <= buf.length) {
        const slot = target + 4;
        const rel = buf.readUInt32LE(slot);
        if (rel) {
          const t0 = slot + rel;
          const tt = tableAt(buf, t0);
          if (tt && tt.fields.length >= 1) return { vec: target, count: n };
        }
      }
      if (!seen.has(target)) { seen.add(target); queue.push(target); }
    }
  }
  throw new Error('record vector not found');
}

function readRows(buf, vec, count) {
  const rows = [];
  for (let i = 0; i < count; i++) {
    const slot = vec + 4 + i * 4;
    const rel = buf.readUInt32LE(slot);
    rows.push(rel ? slot + rel : null);
  }
  return rows;
}

function rowId(buf, row) {
  const t = tableAt(buf, row);
  const f = fieldByIndex(t, 0);
  if (!f) return null;
  return f.size === 1 ? buf.readUInt8(f.at) : buf.readUInt32LE(f.at);
}

// --- SDB name resolution ---------------------------------------------------
const sdbBuf = fs.readFileSync(sdbPath);
const sdb = indexRecords(sdbBuf);
const sdbCount = sdbBuf.readUInt32LE(4);
const textToId = new Map();
const usedIds = new Set();
for (let i = 0; i < sdbCount; i++) {
  const id = sdbBuf.readUInt32LE(8 + i * 12 + 8) >>> 0;
  usedIds.add(id);
  let t;
  try { t = sdb.get(id).text; } catch (e) { continue; }
  if (t && !textToId.has(t)) textToId.set(t, id);
}

const toAdd = [];
function resolveName(text) {
  if (textToId.has(text)) return textToId.get(text);
  let id = 0xFE000000;
  while (usedIds.has(id)) id++;
  usedIds.add(id);
  textToId.set(text, id);
  toAdd.push({ id, text });
  return id;
}
const compositionId = resolveName(composition);
const ruleId = resolveName(rule);
console.log('composition "' + composition + '" -> sdb ' + compositionId);
console.log('rule "' + rule + '" -> sdb ' + ruleId);

// --- append rows -----------------------------------------------------------
fs.mkdirSync(outdir, { recursive: true });
const receipt = { tool: 'append-2k26-matchtype-entry', template, newId, composition, rule, sdbIn: sdbPath, tables: {}, sdb: null };

const patchesByFile = {
  gameType: { 4: compositionId, 9: compositionId, 5: ruleId, 10: ruleId, 12: ruleId, 13: ruleId, 14: ruleId },
  tagRule: {},
  matchCreator: {},
};

for (const [key, spec] of Object.entries(FILES)) {
  const rel = spec.file;
  const src = path.join(workdir, rel);
  const buf = fs.readFileSync(src);
  const { vec, count } = recordVector(buf, spec.chain);
  const rows = readRows(buf, vec, count);
  if (template < 0 || template >= count) throw new Error(rel + ': template out of range');
  // Some tables index rows positionally and carry no id field, and even within
  // one table the id field is optional on some rows. Probe the template row.
  const templateRow = rows[template];
  const probe = templateRow === null ? null : tableAt(buf, templateRow);
  const idField = probe ? fieldByIndex(probe, 0) : null;
  const hasIdField = Boolean(idField && idField.size === 1);
  if (hasIdField) {
    for (const r of rows) {
      if (r === null) continue;
      if (rowId(buf, r) === newId) throw new Error(rel + ': id ' + newId + ' already exists');
    }
  }
  const res = appendClone(buf, {
    vectorOffset: vec,
    templateIndex: template,
    newId: hasIdField ? newId : undefined,
    patches: patchesByFile[key],
  });
  const outRel = rel;
  const outPath = path.join(outdir, outRel);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, res.buffer);

  // verify: count +1, every pre-existing row unchanged, new row id correct
  const after = fs.readFileSync(outPath);
  const vi2 = readVector(after, vec + res.delta - res.delta); // same offset, count grew in place
  const newCount = after.readUInt32LE(vec);
  const rows2 = readRows(after, vec, newCount);

  let same = 0;
  for (let i = 0; i < count; i++) {
    const t = tableAt(buf, rows[i]);
    const s = tableAt(after, rows2[i]);
    if (!t || !s) continue;
    let identical = t.fields.length === s.fields.length;
    if (identical) {
      for (const f of t.fields) {
        const g = fieldByIndex(s, f.field);
        if (!g || g.size !== f.size) { identical = false; break; }
        if (f.size === 1 && buf.readUInt8(f.at) !== after.readUInt8(g.at)) { identical = false; break; }
        if (f.size === 2 && buf.readUInt16LE(f.at) !== after.readUInt16LE(g.at)) { identical = false; break; }
        if (f.size === 4 && buf.readUInt32LE(f.at) !== after.readUInt32LE(g.at)) { identical = false; break; }
      }
    }
    if (identical) same++;
  }
  const lastRow = rows2[rows2.length - 1];
  const gotId = hasIdField ? rowId(after, lastRow) : null;
  const ok = newCount === count + 1 && same === count && (!hasIdField || gotId === newId);

  receipt.tables[key] = {
    file: rel,
    bytesBefore: buf.length,
    bytesAfter: after.length,
    countBefore: count,
    countAfter: newCount,
    rowsIdentical: same,
    newRowId: gotId,
    sha256Before: require('crypto').createHash('sha256').update(buf).digest('hex').toUpperCase(),
    sha256After: require('crypto').createHash('sha256').update(after).digest('hex').toUpperCase(),
    pass: ok,
  };
  console.log((ok ? 'PASS ' : 'FAIL ') + rel + '  ' + count + '->' + newCount + '  identical ' + same + '/' + count + '  newId ' + gotId);
  if (!ok) { fs.writeFileSync(path.join(outdir, 'RECEIPT.json'), JSON.stringify(receipt, null, 2)); process.exit(1); }
  void vi2;
}

// --- SDB names -------------------------------------------------------------
if (toAdd.length) {
  const entriesPath = path.join(outdir, 'sdb-entries.json');
  fs.writeFileSync(entriesPath, JSON.stringify(toAdd, null, 2));
  const sdbOut = path.join(outdir, path.basename(sdbPath));
  execFileSync(process.execPath, [path.join(__dirname, 'append_2k26_sdb_string.js'), sdbPath, sdbOut, '--entries', entriesPath], { stdio: 'inherit' });
  const check = indexRecords(fs.readFileSync(sdbOut));
  for (const e of toAdd) {
    const rec = check.get(e.id);
    if (!rec || rec.text !== e.text) throw new Error('SDB verification failed for ' + e.id);
  }
  receipt.sdb = {
    source: sdbPath,
    output: sdbOut,
    appended: toAdd,
    sha256After: require('crypto').createHash('sha256').update(fs.readFileSync(sdbOut)).digest('hex').toUpperCase(),
    verified: true,
  };
  console.log('PASS ENG.sdb names appended and verified (' + toAdd.length + ')');
}

fs.writeFileSync(path.join(outdir, 'RECEIPT.json'), JSON.stringify(receipt, null, 2));
console.log('receipt -> ' + path.join(outdir, 'RECEIPT.json'));
