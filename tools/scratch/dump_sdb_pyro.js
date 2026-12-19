const fs = require('fs');
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');
const sdb = indexRecords(fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb'));
const buf = fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb');
const count = buf.readUInt32LE(4);
const out = [];
const re = /pyro|firework|fireball|smoke|smk|fog|laser|flame|spark|torch|candle/i;
for (let i = 0; i < count; i++) {
  const at = 8 + i * 12;
  const id = buf.readUInt32LE(at + 8);
  let t;
  try { t = sdb.get(id).text; } catch (e) { continue; }
  if (!t || t.length > 80) continue;
  if (re.test(t)) out.push({ id: id >>> 0, text: t });
}
fs.writeFileSync('C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/results/sdb-pyro-labels.json', JSON.stringify(out, null, 2));
console.log('pyro-ish labels:', out.length);
const uniq = new Set(out.map(x => x.id));
console.log('unique ids:', uniq.size);
