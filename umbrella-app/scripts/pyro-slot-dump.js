'use strict';
// Focused dump: per entry — slot id, pkfx u64, and the second 8-byte field next to it.
// Read-only. Used to decide whether a same-size pkfx swap needs a second field updated.
//   node scripts/pyro-slot-dump.js <file.jsfb> [more files...]

const fs = require('fs');

function table(b, T) {
  if (T < 4 || T + 4 > b.length) return null;
  const s = b.readInt32LE(T);
  const vt = T - s;
  if (vt < 0 || vt + 4 > b.length) return null;
  const vs = b.readUInt16LE(vt);
  const os = b.readUInt16LE(vt + 2);
  if (!vs || vs < 4 || vs % 2 || vs > 512 || !os || os < 4 || os > 8192) return null;
  if (vt + vs > b.length || T + os > b.length) return null;
  const fields = new Map();
  for (let p = vt + 4, id = 0; p < vt + vs; p += 2, id += 1) {
    const rel = b.readUInt16LE(p);
    if (rel && rel <= os) fields.set(id, T + rel);
  }
  return { T, fields };
}

function slots(b) {
  const root = b.readUInt32LE(0);
  const r = table(b, root);
  if (!r) throw new Error('root is not a table');
  const vecAt = r.fields.get(0) + b.readUInt32LE(r.fields.get(0));
  const count = b.readUInt32LE(vecAt);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const slot = vecAt + 4 + i * 4;
    const entryAt = slot + b.readUInt32LE(slot);
    const entry = table(b, entryAt);
    if (!entry) continue;
    const slotId = entry.fields.has(1) ? b.readUInt32LE(entry.fields.get(1)) : null;
    const detailAt = entry.fields.has(3) ? entry.fields.get(3) + b.readUInt32LE(entry.fields.get(3)) : null;
    const detail = detailAt ? table(b, detailAt) : null;
    const row = { index: i, entryAt, slotId };
    if (detail) {
      row.detailAt = detail.T;
      if (detail.fields.has(0)) {
        row.pkfxAt = detail.fields.get(0);
        row.pkfx = b.readBigUInt64LE(row.pkfxAt).toString(16).padStart(16, '0');
      }
      if (detail.fields.has(7)) {
        row.auxAt = detail.fields.get(7);
        row.aux = b.readBigUInt64LE(row.auxAt).toString(16).padStart(16, '0');
        row.auxLow32 = row.aux.slice(8);
        row.auxHigh32 = row.aux.slice(0, 8);
      }
    }
    out.push(row);
  }
  return out;
}

for (const file of process.argv.slice(2)) {
  const b = fs.readFileSync(file);
  const rows = slots(b);
  console.log(`\n=== ${file}  ${b.length} B  ${rows.length} entries`);
  for (const r of rows) {
    const same = r.pkfx && r.auxLow32 ? (r.pkfx.slice(8) === r.auxLow32 ? 'low32-match' : 'LOW32-DIFF') : '';
    console.log(
      `#${String(r.index).padStart(2)} slot=${String(r.slotId).padStart(3)} pkfx=${r.pkfx}@${r.pkfxAt} ` +
      `aux=${r.aux}@${r.auxAt} hi32=${r.auxHigh32} ${same} ` +
      `d(aux-pkfx)=${r.auxAt - r.pkfxAt}`
    );
  }
}
