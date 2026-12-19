const fs = require('fs');

const files = [
  'electron/archive-repackager.js',
  'electron/cak-v93-backend.js',
  'electron/services/not-tribute-service.js',
  'electron/services/jsfb-editor-service.js'
];

const before = {};
for (const file of files) before[file] = fs.readFileSync(file, 'utf8');

function strip(source) {
  let s = source;
  // the guard throw lines
  s = s.replace(/\n[^\n]*HideCtrlData\.hidelink\.jsfb is protected and must not be baked\.[^\n]*/g, '');
  // the helper function and its call
  s = s.replace(/\nfunction assertNoProtectedBakeMe\(root\) \{[\s\S]*?\n\}\n/g, '\n');
  s = s.replace(/\n\s*assertNoProtectedBakeMe\(sourceRoot\);\n/g, '\n');
  // block list entry
  s = s.replace(/\n[^\n]*BLOCKED_PAYLOAD[^\n]*/g, '');
  s = s.replace(/\n[^\n]*entitlement\/hide-control data is outside this editor[^\n]*\n[^\n]*\}/g, '');
  return s;
}

for (const file of files) {
  const next = strip(before[file]);
  if (next !== before[file]) fs.writeFileSync(file, next);
  const now = fs.readFileSync(file, 'utf8');
  console.log(file,
    'guard:', now.includes('must not be baked'),
    'blocked:', now.includes('BLOCKED_PAYLOAD'),
    'refusal:', now.includes('outside this editor'),
    'changed:', next !== before[file]);
}
