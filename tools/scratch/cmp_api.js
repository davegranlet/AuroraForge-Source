const path = require('path');
const orig = require('C:/nt100-codebasemain/animation/tools/inspect-jsfb-graph.js');
const fast = require('C:/nt100-codebasemain/animation/tools/inspect-jsfb-graph-fast.js');
const files = process.argv.slice(2);
for (const f of files) {
  const t0 = Date.now();
  const a = orig.inspect(f, 200000, 200000);
  const t1 = Date.now();
  const b = fast.inspect(f, 200000, 200000);
  const t2 = Date.now();
  const sa = JSON.stringify(a), sb = JSON.stringify(b);
  console.log((sa === sb ? 'IDENTICAL' : 'DIFFERENT') + ' tables=' + a.tableCount + ' orig=' + (t1-t0) + 'ms fast=' + (t2-t1) + 'ms  ' + f.split(/[\\/]/).slice(-2).join('/'));
  if (sa !== sb) {
    // find first diff
    let i = 0; while (i < sa.length && sa[i] === sb[i]) i++;
    console.log('  first diff at', i, 'orig:', JSON.stringify(sa.slice(i-60, i+120)), 'fast:', JSON.stringify(sb.slice(i-60, i+120)));
  }
}
