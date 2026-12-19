'use strict';
// Identify the ids Tribute appends inside MatchTypeData records by locating them
// in the companion rule tables.
const fs = require('fs');
const { execFileSync } = require('child_process');
const TOOL = 'C:/nt100-codebasemain/animation/tools/inspect-jsfb-graph-fast.js';

const SRC = 'D:/forge-files/tmp-full-v116-extract-fast';
const TMP = 'C:/Users/dgran/AppData/Local/Temp/opencode';

const files = {
  gameType: SRC + '/Rules/GameTypeData.jsfb',
  tagRule: SRC + '/Rules/TagRuleData.jsfb',
  matchCreator: SRC + '/MatchCreator/MatchCreatorTables.jsfb',
  matchType: SRC + '/SharedGameplay/MatchTypeData.jsfb',
};

const added = [
  ['record5', 1846284409, 2143575250],
  ['record11', 331134276, 693051645, 912112294],
  ['record13', 1223318087],
];

const loaded = {};
for (const [k, p] of Object.entries(files)) {
  const out = TMP + '/mt-' + k + '.json';
  execFileSync(process.execPath, [TOOL, p, out], { stdio: 'ignore' });
  const j = JSON.parse(fs.readFileSync(out, 'utf8'));
  const ro = j.reader_output || j;
  loaded[k] = { ro, by: new Map(ro.tables.map(t => [t.offset, t])) };
  console.log(k + ': bytes ' + ro.bytes + ' ident ' + ro.identifier + ' tables ' + ro.tableCount);
}

// index every 4-byte scalar field value -> location
for (const k of Object.keys(loaded)) {
  const S = loaded[k];
  const index = new Map();
  for (const t of S.ro.tables) {
    for (const f of t.fields) {
      if (f.present === false) continue;
      if (f.ref) continue;
      if ((f.storageWidth || 0) !== 4 && (f.storageWidth || 0) !== 1) continue;
      const v = f.u32;
      if (typeof v !== 'number') continue;
      if (!index.has(v)) index.set(v, []);
      index.get(v).push({ table: t.offset, field: f.id });
    }
  }
  S.index = index;
}

console.log('\n=== where the appended ids appear ===');
for (const row of added) {
  const [label, ...ids] = row;
  console.log('\n' + label);
  for (const id of ids) {
    const where = [];
    for (const k of Object.keys(loaded)) {
      const hit = loaded[k].index.get(id);
      if (hit) where.push(k + ' x' + hit.length + ' (' + hit.slice(0, 3).map(h => '@' + h.table + '.f' + h.field).join(', ') + ')');
    }
    console.log('  id ' + id + ' (0x' + (id >>> 0).toString(16).toUpperCase() + '): ' + (where.join(' | ') || 'not found as a scalar'));
  }
}
