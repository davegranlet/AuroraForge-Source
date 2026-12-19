'use strict';
// Prove the clone-append primitive on the real GameTypeData table:
//   156 -> 157 rows, existing 156 identical, new row readable.
const fs = require('fs');
const path = require('path');
const { appendClone } = require('./animation/tools/jsfb-clone-append.js');
const { execFileSync } = require('child_process');

const SRC = 'D:/forge-files/tmp-full-v116-extract-fast/Rules/GameTypeData.jsfb';
const TMP = 'C:/Users/dgran/AppData/Local/Temp/opencode';
const OUT = path.join(TMP, 'GameTypeData-clone.jsfb');
const DEC = 'C:/nt100-codebasemain/animation/tools/inspect-jsfb-graph-fast.js';

const buf = fs.readFileSync(SRC);
// record vector at 24 for this file (verified by probe)
const res = appendClone(buf, {
  vectorOffset: 24,
  templateIndex: 19,          // ONE ON ONE + FALLS COUNT ANYWHERE
  newId: 157,
  patches: { 4: 1600218304, 9: 1600218304 }, // keep composition = ONE ON ONE
});
fs.writeFileSync(OUT, res.buffer);
console.log('wrote', OUT, 'bytes', buf.length, '->', res.buffer.length, 'delta', res.delta);

// decode both
const A = path.join(TMP, 'gt-stock.json');
const B = path.join(TMP, 'gt-clone.json');
execFileSync(process.execPath, [DEC, SRC, A], { stdio: 'ignore' });
execFileSync(process.execPath, [DEC, OUT, B], { stdio: 'ignore' });
const ra = JSON.parse(fs.readFileSync(A, 'utf8'));
const rb = JSON.parse(fs.readFileSync(B, 'utf8'));
const a = ra.reader_output || ra;
const b = rb.reader_output || rb;
console.log('tables', a.tableCount, '->', b.tableCount);
console.log('truncated', b.truncated);

function rowJson(ro, off) {
  const t = ro.tables.find(x => x.offset === off);
  if (!t) return null;
  return JSON.stringify(t.fields.map(f => f.present === false ? null : [f.id, f.u32, f.storageBytes, f.ref ? f.ref.kind : null]));
}
// find record vector in each
function findVec(ro) {
  const by = new Map(ro.tables.map(t => [t.offset, t]));
  for (const t of ro.tables) {
    for (const f of t.fields) {
      if (f.present === false || !f.ref || f.ref.kind !== 'vector' || !f.ref.targets) continue;
      if (f.ref.count >= 100 && f.ref.count <= 1000) return f.ref.targets;
    }
  }
  return null;
}
const va = findVec(a), vb = findVec(b);
console.log('record vectors found:', va && va.length, vb && vb.length);
let same = 0, diff = [];
for (let i = 0; i < va.length; i++) {
  const ja = rowJson(a, va[i]);
  const jb = rowJson(b, vb[i]);
  if (ja === jb) same++; else diff.push(i);
}
console.log('existing records identical:', same, '/', va.length, 'diff:', diff.slice(0, 5));
const last = vb[vb.length - 1];
const lt = b.tables.find(x => x.offset === last);
console.log('new record @' + last + ' fields:' + (lt ? lt.fields.length : '?'));
if (lt) console.log('  f0 =', lt.fields.find(f => f.id === 0).u32, '(expect 157)');
console.log('RESULT:', (vb.length === 157 && same === 156) ? 'PASS' : 'FAIL');
