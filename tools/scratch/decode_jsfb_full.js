const fs = require('fs');
const { inspect } = require('C:/nt100-codebasemain/animation/tools/inspect-jsfb-graph.js');
const file = process.argv[2];
const out = process.argv[3];
const maxTables = Number(process.argv[4] || 200000);
const maxVec = Number(process.argv[5] || 200000);
const report = inspect(file, maxTables, maxVec);
fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n', 'utf8');
process.stderr.write('tables=' + report.tableCount + ' truncated=' + report.truncated + ' bytes=' + report.bytes + '\n');
