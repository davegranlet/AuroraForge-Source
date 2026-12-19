'use strict';
// Validate the streaming unlimited decoder against an existing fast-decoder
// report for the same file (structural deep-equality, key sets included).
const fs = require('node:fs');
const path = require('node:path');
const { streamTo } = require('C:/nt100-codebasemain/animation/tools/inspect-jsfb-graph-unlimited.js');

const SRC = 'D:/forge-files/tmp-full-v116-extract-fast';
const OUT = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/outputs';

function deepEqual(a, b, p, diffs) {
  if (a === b) return true;
  if (typeof a !== typeof b) { diffs.push(p + ' typeof ' + typeof a + ' vs ' + typeof b); return false; }
  if (a === null || b === null || typeof a !== 'object') { diffs.push(p + ' ' + JSON.stringify(a) + ' vs ' + JSON.stringify(b)); return false; }
  if (Array.isArray(a) !== Array.isArray(b)) { diffs.push(p + ' array-ness'); return false; }
  if (Array.isArray(a)) {
    if (a.length !== b.length) { diffs.push(p + ' length ' + a.length + ' vs ' + b.length); return false; }
    let ok = true;
    for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i], p + '[' + i + ']', diffs)) ok = false;
    return ok;
  }
  const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
  if (ka.join(',') !== kb.join(',')) { diffs.push(p + ' keys ' + ka.join(',') + ' vs ' + kb.join(',')); return false; }
  let ok = true;
  for (const k of ka) if (!deepEqual(a[k], b[k], p + '.' + k, diffs)) ok = false;
  return ok;
}

const rel = process.argv[2];
const existing = process.argv[3];
const srcPath = path.join(SRC, rel.split('/').join(path.sep));
const tmp = 'C:/nt100-codebasemain/animation/workflows/forge-v116-jsfb-decode-20261106/results/_validate_tmp.json';

const t0 = Date.now();
const { count } = streamTo(srcPath, tmp);
const ms = Date.now() - t0;
const mine = JSON.parse(fs.readFileSync(tmp, 'utf8'));
const theirs = JSON.parse(fs.readFileSync(existing, 'utf8')).reader_output;
fs.unlinkSync(tmp);

const diffs = [];
const same = deepEqual(mine, theirs, '$', diffs);
console.log('file:', rel);
console.log('streamed tables:', count, 'in', ms, 'ms');
console.log('existing tables:', theirs.tableCount);
console.log('STRUCTURAL MATCH:', same);
if (!same) for (const d of diffs.slice(0, 20)) console.log('  diff', d);
process.exit(same ? 0 : 1);
