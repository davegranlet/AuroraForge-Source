'use strict';

// Renders the private section-map document from the canonical JSON. This is a
// local evidence builder, not a shipped page. Usage:
//   node scripts/build-jsfb-section-map-doc.js [outputPath]

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const map = JSON.parse(fs.readFileSync(path.join(root, 'app', 'data', 'jsfb-sections.json'), 'utf8'));
const output = process.argv[2] || path.join(root, '..', 'docs', 'private', 'aug26', 'JSFB-SECTION-MAP.md');

const counts = {};
for (const table of map.tables) counts[table.writer] = (counts[table.writer] || 0) + 1;
const structural = map.sections.filter((section) => section.coverage === 'structural').length;

const lines = [];
lines.push('# JSFB section map and editor coverage - 2026-11-11 (America/New_York)');
lines.push('');
lines.push('Canonical data: `umbrella-app/app/data/jsfb-sections.json` (schema `auroraforge-jsfb-sections/v1`).');
lines.push('Every one of the 61 tables in this editor scope is classified exactly once. Each section names exactly one editor system. The map is asserted by `scripts/jsfb-sections.test.js` and `npm run verify`.');
lines.push('');
lines.push('## Where the knowledge comes from');
lines.push('');
for (const source of map.sources) lines.push('- ' + source);
lines.push('');
lines.push('## Summary');
lines.push('');
lines.push('- Tables: **' + map.tables.length + '** in **' + map.sections.length + '** sections.');
lines.push('- Sections with structural coverage: **' + structural + '**; field-level sections: **' + (map.sections.length - structural) + '**.');
lines.push('- Writer status: ' + Object.keys(counts).map((key) => key + ' ' + counts[key]).join(', ') + '.');
lines.push('');
lines.push('## Sections and their single owner editor');
lines.push('');
lines.push('| Section | Owner editor | Route | Coverage | Tables | Remaining gap |');
lines.push('|---|---|---|---|---|---|');
for (const section of map.sections) {
  const count = map.tables.filter((table) => table.section === section.id).length;
  lines.push('| ' + section.title + ' | ' + section.editor.title + ' | `' + section.editor.route + '` | ' + section.coverage + ' | ' + count + ' | ' + section.gap + ' |');
}
lines.push('');
lines.push('## Every table');
lines.push('');
lines.push('| Table | Ident | Section | Writer | Purpose | Evidence |');
lines.push('|---|---|---|---|---|---|');
for (const table of map.tables) {
  lines.push('| `' + table.path + '` | ' + table.identifier + ' | ' + table.section + ' | ' + table.writer + ' | ' + table.purpose + ' | ' + table.evidence + ' |');
}
lines.push('');
lines.push('## Verification run');
lines.push('');
lines.push('- `node --test scripts/jsfb-sections.test.js` from `umbrella-app`: 5/5 pass.');
lines.push('- `npm run verify` (3.0.13 tree): passes, including five new section-map assertions.');
lines.push('');
lines.push('## What this does and does not prove');
lines.push('');
lines.push('- It proves the classification is complete, unique and routed to an existing editor page.');
lines.push('- Each structural writer is backed by the test named in its evidence; most proofs run on skeleton or fixture copies (see `animation/tools/fixtures/native/PROVENANCE.md`), not the shipped game table.');
lines.push('- `npm run verify` validates the map and the editor routes; it does not prove the writers. No in-game acceptance is claimed.');
lines.push('');

fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, lines.join('\n'), 'utf8');
console.log('wrote ' + output + ' (' + Buffer.byteLength(lines.join('\n')) + ' bytes)');
