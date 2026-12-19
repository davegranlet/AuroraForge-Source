const fs = require('fs');
const path = require('path');
const lib = require('C:/nt100-codebasemain/animation/tools/jsfb-append-lib');
const sdbReader = require('C:/nt100-codebasemain/animation/tools/sdb-2k26');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
const sdbBuf = fs.readFileSync(ROOT + '/Sdb/ENG.sdb');
const ix = sdbReader.indexRecords(sdbBuf);
const count = sdbBuf.readUInt32LE(4);

const wanted = new Set();
for (let i = 0; i < count; i += 1) {
  const id = sdbBuf.readUInt32LE(8 + i * 12 + 8);
  const row = ix.get(id);
  if (!row || !row.text) continue;
  const t = row.text.trim();
  if (/^PSYCHO\s*SALLY$/i.test(t) || /^SALLY$/i.test(t)) wanted.add(id >>> 0);
}
console.log('name ids', [...wanted].join(','));

const u32 = (b, a) => (a >= 0 && a + 4 <= b.length ? b.readUInt32LE(a) : null);
const T = (b, o) => { try { return lib.tableAt(b, o); } catch (e) { return null; } };

function scanFile(file) {
  const b = fs.readFileSync(file);
  const hits = [];
  const header = (() => { try { return lib.readHeader(b); } catch (e) { return null; } })();
  if (!header) return hits;
  const root = T(b, header.root);
  if (!root) return hits;
  for (const rf of root.fields) {
    const child = T(b, rf.at + u32(b, rf.at));
    if (!child) continue;
    let vec = null;
    for (const cf of child.fields) {
      const t = cf.at + u32(b, cf.at);
      const c = u32(b, t);
      if (!c || c > 300000) continue;
      const r0 = u32(b, t + 4);
      if (r0 === null || !T(b, t + 4 + r0)) continue;
      vec = { at: t, count: c }; break;
    }
    if (!vec) continue;
    for (let i = 0; i < vec.count; i += 1) {
      const at = vec.at + 4 + i * 4;
      const row = T(b, at + u32(b, at));
      if (!row) continue;
      for (const f of row.fields) {
        if (f.size !== 4) continue;
        const v = u32(b, f.at);
        if (wanted.has(v >>> 0)) hits.push({ section: rf.field, row: i, field: f.field, value: v });
      }
    }
  }
  return hits;
}

const dirs = ['Roster', 'GMMode', 'Entrances', 'Movies', 'Characters', 'Stable'];
for (const dir of dirs) {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) continue;
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.jsfb$/i.test(entry.name)) continue;
    const hits = scanFile(path.join(full, entry.name));
    if (hits.length) console.log(dir + '/' + entry.name, JSON.stringify(hits.slice(0, 5)));
  }
}
console.log('done');
