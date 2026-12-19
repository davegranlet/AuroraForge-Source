'use strict';
// Corrected: MatchTypeData nested entries are {1-byte kind, 4-byte id}.
// Locate the appended (kind,id) pairs in the companion tables.
const fs = require('fs');
const TMP = 'C:/Users/dgran/AppData/Local/Temp/opencode';

function load(name) {
  const j = JSON.parse(fs.readFileSync(TMP + '/mt-' + name + '.json', 'utf8'));
  const ro = j.reader_output || j;
  return { ro, by: new Map(ro.tables.map(t => [t.offset, t])) };
}
const S = {
  gameType: load('gameType'),
  tagRule: load('tagRule'),
  matchCreator: load('matchCreator'),
  matchType: load('matchType'),
};

const appended = [
  { record: 5, kind: 0x12, id: 0x79100C6E },
  { record: 5, kind: 0x60, id: 0xD25CC47F },
  { record: 11, kind: 0x68, id: 0x44B5BC13 },
  { record: 11, kind: 0x69, id: 0xFD204F29 },
  { record: 11, kind: 0x6A, id: 0xA6BA5D36 },
  { record: 13, kind: 0x92, id: 0x475AEA48 },
];

for (const k of Object.keys(S)) {
  const idx = new Map();
  for (const t of S[k].ro.tables) for (const f of t.fields) {
    if (f.present === false || f.ref) continue;
    if (typeof f.u32 !== 'number') continue;
    if (!idx.has(f.u32)) idx.set(f.u32, []);
    idx.get(f.u32).push({ table: t.offset, field: f.id, width: f.storageWidth });
  }
  S[k].idx = idx;
}

for (const a of appended) {
  const line = [];
  for (const k of Object.keys(S)) {
    const h = S[k].idx.get(a.id);
    if (h) line.push(k + ' x' + h.length + ' (' + h.slice(0, 2).map(x => '@' + x.table + '.f' + x.field + '/w' + x.width).join(', ') + ')');
  }
  console.log('record ' + a.record + '  kind=0x' + a.kind.toString(16).toUpperCase() + '  id=0x' + a.id.toString(16).toUpperCase() + ' (' + a.id + ')');
  console.log('   ' + (line.join(' | ') || 'not found as a scalar in companion tables'));
}

// Show the GameTypeData tables that hold a matched id, with their full field sets.
console.log('\n=== GameTypeData rows containing appended ids ===');
const gt = S.gameType;
const targetIds = new Set(appended.map(a => a.id));
const seen = new Set();
for (const t of gt.ro.tables) {
  for (const f of t.fields) {
    if (f.present === false || f.ref) continue;
    if (!targetIds.has(f.u32)) continue;
    if (seen.has(t.offset)) continue;
    seen.add(t.offset);
    const parts = [];
    for (const g of t.fields) {
      if (g.present === false) continue;
      if (g.ref && g.ref.kind === 'string') parts.push('f' + g.id + '=' + JSON.stringify(g.ref.value));
      else if (g.ref && g.ref.kind === 'vector') parts.push('f' + g.id + '=v(' + g.ref.count + ')');
      else if (g.ref && g.ref.kind === 'table') parts.push('f' + g.id + '=@' + g.ref.target);
      else parts.push('f' + g.id + '=' + g.u32 + '(w' + g.storageWidth + ')');
    }
    console.log('  @' + t.offset + ' vt=' + t.vtableBytes + ' os=' + t.objectBytes + '  ' + parts.join(' '));
  }
}
