const fs = require('fs');
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');
const buf = fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb');
const sdb = indexRecords(buf);
const count = buf.readUInt32LE(4);

const hits = [];
for (let i = 0; i < count; i++) {
  const id = buf.readUInt32LE(8 + i * 12 + 8);
  let t;
  try { t = sdb.get(id).text; } catch (e) { continue; }
  if (!t || t.length > 300) continue;
  if (/entrance/i.test(t) && /pyro|firework|flame|smoke/i.test(t)) hits.push({ id, text: t });
  else if (/only assign|sections of your/i.test(t)) hits.push({ id, text: t });
}
console.log('CAE entrance+pyro help strings:', hits.length);
for (const h of hits) console.log('  ' + h.id + '  ' + JSON.stringify(h.text));

// broader: any string mentioning pyro/firework with a help/limit verb
console.log('\n--- limit/help style strings mentioning pyro/firework ---');
const hits2 = [];
for (let i = 0; i < count; i++) {
  const id = buf.readUInt32LE(8 + i * 12 + 8);
  let t;
  try { t = sdb.get(id).text; } catch (e) { continue; }
  if (!t || t.length > 240) continue;
  if (/pyro|firework/i.test(t) && /(only|limit|cannot|can't|assign|select|choose|section|available)/i.test(t)) hits2.push({ id, text: t });
}
console.log('count:', hits2.length);
for (const h of hits2.slice(0, 40)) console.log('  ' + h.id + '  ' + JSON.stringify(h.text));
