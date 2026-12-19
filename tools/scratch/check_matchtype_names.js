'use strict';
// Are match-type display names present in ENG.sdb, and do their ids appear in
// the match-type tables?
const fs = require('fs');
const path = require('path');
const { indexRecords } = require('C:/nt100-codebasemain/animation/tools/sdb-2k26.js');
const buf = fs.readFileSync('D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Sdb/ENG.sdb');
const sdb = indexRecords(buf);
const count = buf.readUInt32LE(4);

const wanted = /^(SINGLES|TAG TEAM|TRIPLE THREAT|FATAL 4|HELL IN A CELL|INFERNO|LADDER|TLC|CAGE|CHAMBER|ROYAL RUMBLE|EXTREME RULES|FALLS COUNT|LAST MAN STANDING|SUBMISSION|IRON MAN|BACKSTAGE|NO HOLDS BARRED|STEEL CAGE|WAR GAMES|UNDERGROUND|GAUNTLET|BATTLE ROYAL)\b/i;
const hits = [];
for (let i = 0; i < count; i++) {
  const id = buf.readUInt32LE(8 + i * 12 + 8);
  let t;
  try { t = sdb.get(id).text; } catch (e) { continue; }
  if (!t || t.length > 60) continue;
  if (wanted.test(t)) hits.push({ id: id >>> 0, text: t });
}
console.log('match-name-like SDB strings:', hits.length);
for (const h of hits.slice(0, 60)) console.log('  ' + h.id + '  ' + JSON.stringify(h.text));

// do any of these ids appear in the match tables' decoded JSON?
const ROOT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';
function findReport(rel) {
  for (const part of fs.readdirSync(ROOT)) {
    const p = path.join(ROOT, part, rel);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
for (const rel of ['Gameplay/MatchTypes/MatchTypeGroup.json', 'MatchCreator/MatchCreatorTables.json', 'Arena/Match_types/ArenaMatchData.json']) {
  const p = findReport(rel);
  if (!p) { console.log('\n' + rel + ': missing'); continue; }
  const text = fs.readFileSync(p, 'utf8');
  let n = 0;
  const found = [];
  for (const h of hits) {
    if (text.includes('"u32": ' + h.id + ',')) { n++; if (found.length < 8) found.push(h.text); }
  }
  console.log('\n' + rel + ': ' + n + ' of ' + hits.length + ' match-name ids present' + (found.length ? ' e.g. ' + JSON.stringify(found) : ''));
}
