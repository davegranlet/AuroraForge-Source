'use strict';
// Compare the nested vectors inside the four changed MatchTypeData records.
const fs = require('fs');
const { execFileSync } = require('child_process');
const TOOL = 'C:/nt100-codebasemain/animation/tools/inspect-jsfb-graph-fast.js';

const diff = JSON.parse(fs.readFileSync('C:/Users/dgran/AppData/Local/Temp/opencode/mtd-diff.json', 'utf8'));
const A = 'D:/forge-files/tmp-full-v116-extract-fast/SharedGameplay/MatchTypeData.jsfb';
const B = 'D:/WWE2k26-resources/6th/TRIBUTE - New Match Types Mod/I QUIT HIAC ONLY - KEEP UNDERGROUND HANDICAP/BakeMe/SharedGameplay/MatchTypeData.jsfb';
const TA = 'C:/Users/dgran/AppData/Local/Temp/opencode/mtd-a.json';
const TB = 'C:/Users/dgran/AppData/Local/Temp/opencode/mtd-b.json';
execFileSync(process.execPath, [TOOL, A, TA], { stdio: 'ignore' });
execFileSync(process.execPath, [TOOL, B, TB], { stdio: 'ignore' });

function load(p) {
  const ro = JSON.parse(fs.readFileSync(p, 'utf8'));
  return { ro: ro.reader_output || ro, by: new Map((ro.reader_output || ro).tables.map(t => [t.offset, t])) };
}
const a = load(TA), b = load(TB);

function vecList(S, tableOff, fieldId) {
  const t = S.by.get(tableOff);
  if (!t) return null;
  const f = t.fields.find(x => x.id === fieldId && x.present !== false);
  if (!f || !f.ref || f.ref.kind !== 'vector') return null;
  return f.ref.targets || [];
}
function describe(S, off) {
  const t = S.by.get(off);
  if (!t) return '@' + off + ' (not walked)';
  const parts = [];
  for (const f of t.fields) {
    if (f.present === false) continue;
    if (f.ref && f.ref.kind === 'string') parts.push('f' + f.id + '=' + JSON.stringify(f.ref.value));
    else if (f.ref && f.ref.kind === 'table') parts.push('f' + f.id + '=@' + f.ref.target);
    else if (f.ref && f.ref.kind === 'vector') parts.push('f' + f.id + '=v(' + f.ref.count + ')');
    else parts.push('f' + f.id + '=' + f.u32 + '(' + (f.storageBytes || '') + ')');
  }
  return parts.join(' ');
}

for (const r of diff.records) {
  if (r.status === 'same') continue;
  console.log('\n================ record index ' + r.index + '  (' + r.status + ')');
  const offA = r.a.tableOffset, offB = r.b.tableOffset;
  console.log('  record A @' + offA + ': ' + describe(a, offA));
  console.log('  record B @' + offB + ': ' + describe(b, offB));
  const vA = vecList(a, offA, 4) || [];
  const vB = vecList(b, offB, 4) || [];
  console.log('  nested vector: ' + vA.length + ' -> ' + vB.length);
  console.log('  --- A entries ---');
  for (const o of vA) console.log('    ' + describe(a, o));
  console.log('  --- B entries ---');
  for (const o of vB) console.log('    ' + describe(b, o));
}
