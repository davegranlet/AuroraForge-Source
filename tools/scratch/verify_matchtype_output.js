'use strict';
// Independent verification of the appended match type.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { indexRecords } = require('./animation/tools/sdb-2k26.js');

const W = 'C:/nt100-codebasemain/inventory/matchtype-work';
const OUT = W + '/out3';
const TMP = 'C:/Users/dgran/AppData/Local/Temp/opencode';
const DEC = 'C:/nt100-codebasemain/animation/tools/inspect-jsfb-graph-fast.js';

const pairs = [
  ['Rules/GameTypeData.jsfb', 24],
  ['Rules/TagRuleData.jsfb', 24],
  ['MatchCreator/MatchCreatorTables.jsfb', 6396],
];

for (const [rel, vec] of pairs) {
  const src = W + '/' + rel;
  const out = OUT + '/' + rel;
  const a = TMP + '/v-a.json';
  const b = TMP + '/v-b.json';
  execFileSync(process.execPath, [DEC, src, a], { stdio: 'ignore' });
  execFileSync(process.execPath, [DEC, out, b], { stdio: 'ignore' });
  const ra = JSON.parse(fs.readFileSync(a, 'utf8')); const rb = JSON.parse(fs.readFileSync(b, 'utf8'));
  const A = ra.reader_output || ra, B = rb.reader_output || rb;
  console.log(rel + ': tables ' + A.tableCount + ' -> ' + B.tableCount + '  truncated=' + B.truncated);
}

// names of the new row in GameTypeData
const sdb = indexRecords(fs.readFileSync(OUT + '/ENG.sdb'));
const b = fs.readFileSync(OUT + '/Rules/GameTypeData.jsfb');
const { tableAt, readVector, fieldByIndex } = require('./animation/tools/jsfb-append-lib.js');
const vi = readVector(b, 24);
const row = vi.tables[vi.count - 1];
const t = tableAt(b, row);
console.log('\nnew GameTypeData row @' + row + ' count ' + vi.count);
for (const id of [0, 4, 5, 9, 10, 12, 13, 14]) {
  const f = fieldByIndex(t, id);
  if (!f) { console.log('  f' + id + ': absent'); continue; }
  const v = f.size === 1 ? b.readUInt8(f.at) : f.size === 2 ? b.readUInt16LE(f.at) : b.readUInt32LE(f.at);
  let name = '';
  if (f.size === 4) { const r = sdb.get(v >>> 0); if (r) name = ' -> ' + JSON.stringify(r.text); }
  console.log('  f' + id + ' = ' + v + name);
}
