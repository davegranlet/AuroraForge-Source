const fs = require('fs');

const html = fs.readFileSync('app/roster-editors.html', 'utf8');
console.log('=== page headings');
for (const m of html.matchAll(/<h([23])[^>]*>([\s\S]*?)<\/h\1>/g)) {
  const text = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  console.log('h' + m[1] + ': ' + text);
}

console.log('\n=== panel/section ids');
const ids = [...html.matchAll(/id="([A-Za-z0-9_-]+)"/g)].map((m) => m[1]);
console.log([...new Set(ids)].join(', '));

console.log('\n=== buttons');
for (const m of html.matchAll(/<button[^>]*id="([A-Za-z0-9_-]+)"[^>]*>([\s\S]*?)<\/button>/g)) {
  console.log(m[1] + ' — ' + m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

const svc = fs.readFileSync('electron/services/roster-editor-service.js', 'utf8');
console.log('\n=== service functions');
const fns = [...svc.matchAll(/^function ([A-Za-z0-9_]+)\(/gm)].map((m) => m[1]);
console.log(fns.join(', '));
console.log('\n=== returned API');
const ret = svc.match(/return \{[\s\S]*?\n  \};/);
if (ret) console.log(ret[0].slice(0, 1500));
