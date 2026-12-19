'use strict';
// (a) Does EntranceListData's wrestler_id line up with Particle/Superstar/<id>.jsfb?
// (b) What exactly is inside an interactive entrance Sequence file?
const fs = require('fs');
const path = require('path');
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');

const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';
const sdb = indexRecords(fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb'));

function findReport(rel) {
  for (const part of fs.readdirSync(ROOT)) {
    const p = path.join(ROOT, part, rel);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

// ---- (a) wrestler_id vs Superstar file ids
const ent = JSON.parse(fs.readFileSync('C:/Users/dgran/Downloads/EntranceListData.json', 'utf8'));
const templates = ent.entrance_templates.data;
console.log('entrance templates:', templates.length);

const superstarIds = new Set();
for (const part of fs.readdirSync(ROOT)) {
  const d = path.join(ROOT, part, 'Particle', 'Superstar');
  if (!fs.existsSync(d)) continue;
  for (const f of fs.readdirSync(d)) {
    const m = /^(\d+)\.json$/.exec(f);
    if (m) superstarIds.add(parseInt(m[1], 10));
  }
}
console.log('Superstar slot-list ids:', superstarIds.size);

const wrestlerIds = templates.map(t => t.wrestler_id).filter(x => typeof x === 'number');
const overlap = wrestlerIds.filter(w => superstarIds.has(w));
console.log('wrestler ids:', new Set(wrestlerIds).size, '| overlap with Superstar files:', new Set(overlap).size, 'of', wrestlerIds.length, 'rows');

function name(sdbId) {
  const r = sdb.get(sdbId >>> 0);
  return r ? r.text : null;
}
console.log('\nsample wrestler_id -> entrance name + does Superstar/<id>.jsfb exist');
for (const id of [1, 101, 102, 103, 107, 296, 298, 399, 406, 876, 348]) {
  const row = templates.find(t => t.wrestler_id === id);
  console.log('  ' + String(id).padStart(4) + '  ' + (row ? JSON.stringify(name(row.entrance_name_sdb)) : '(no template row)') +
    '  superstar=' + (superstarIds.has(id) ? 'yes' : 'no'));
}

// ---- (b) interactive sequence dump
const seqRel = process.argv[2] || 'Cutscene/Sequences/RingFireworkLarge.json';
const sp = findReport(seqRel);
const ro = JSON.parse(fs.readFileSync(sp, 'utf8')).reader_output;
console.log('\n=== ' + seqRel + ' ===');
console.log('bytes', ro.bytes, 'ident', ro.identifier, 'tables', ro.tableCount);
const byOff = new Map(ro.tables.map(t => [t.offset, t]));
for (const t of ro.tables) {
  const parts = [];
  for (const f of t.fields) {
    if (f.present === false) { parts.push('f' + f.id + ':-'); continue; }
    let d = 'f' + f.id + '=';
    if (f.ref && f.ref.kind === 'string') d += JSON.stringify(f.ref.value);
    else if (f.ref && f.ref.kind === 'vector') d += 'vec(n=' + f.ref.count + ')';
    else if (f.ref && f.ref.kind === 'table') d += '@' + f.ref.target;
    else d += String(f.u32) + (typeof f.f32 === 'number' && Number.isFinite(f.f32) ? '/' + Number(f.f32.toFixed(3)) : '');
    parts.push(d);
  }
  console.log('  @' + t.offset + ' vt=' + t.vtableBytes + ' os=' + t.objectBytes + '  ' + parts.join('  '));
}
