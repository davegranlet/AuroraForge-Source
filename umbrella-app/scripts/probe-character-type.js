const fs = require('fs');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const u = (b, a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (b, o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };

function vectorRows(b, rootFieldIndex = 0) {
  const root = T(b, lib.readHeader(b).root);
  const rf = root.fields[rootFieldIndex];
  const target = rf.at + u(b, rf.at);
  // target may be a vector or a table containing one
  let vec = null;
  const asTable = T(b, target);
  if (asTable) {
    for (const cf of asTable.fields) {
      const t = cf.at + u(b, cf.at);
      const c = u(b, t);
      if (!c || c > 200000) continue;
      const r0 = u(b, t + 4);
      if (r0 === null || !T(b, t + 4 + r0)) continue;
      vec = { at: t, count: c }; break;
    }
  }
  if (!vec) {
    const c = u(b, target);
    if (c && c < 200000) {
      const r0 = u(b, target + 4);
      if (r0 !== null && T(b, target + 4 + r0)) vec = { at: target, count: c };
    }
  }
  if (!vec) return { vec: null, rows: [] };
  const rows = [];
  for (let i = 0; i < vec.count; i += 1) {
    const at = vec.at + 4 + i * 4;
    const row = T(b, at + u(b, at));
    if (row) rows.push(row);
  }
  return { vec, rows };
}

// referees
const ref = fs.readFileSync(ROOT + '/Roster/RefereeSelect.jsfb');
const rr = vectorRows(ref);
console.log('RefereeSelect rows', rr.rows.length);
for (const row of rr.rows.slice(0, 6)) {
  console.log('  ref row', JSON.stringify(row.fields.map((f) => ({ f: f.field, w: f.size, v: f.size <= 4 ? u(ref, f.at) : null }))));
}

// profile table
const prof = fs.readFileSync(ROOT + '/Roster/CharProfileTable.jsfb');
const pr = vectorRows(prof);
console.log('CharProfileTable rows', pr.rows.length);
for (const row of pr.rows.slice(0, 4)) {
  console.log('  prof row', JSON.stringify(row.fields.map((f) => ({ f: f.field, w: f.size, v: f.size <= 4 ? u(prof, f.at) : null }))).slice(0, 300));
}
const w = pr.rows[0].fields.map((f) => f.size);
console.log('widths', JSON.stringify(w));
