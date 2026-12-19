'use strict';

// Read-only adversarial dry run for C:\mods-2k26\imports.
// Writes only PHASE3-DRYRUN.json under outputs/import-feature-20261203.

const fs = require('node:fs');
const path = require('node:path');
const { detectImportSource } = require(path.join(__dirname, '..', 'electron', 'services', 'import-detectors'));

const SOURCE = 'C:\\mods-2k26\\imports';
const OUTPUT_DIR = 'C:\\nt100-codebasemain\\outputs\\import-feature-20261203';
const OUTPUT = path.join(OUTPUT_DIR, 'PHASE3-DRYRUN.json');

function treeSignature(root) {
  const rows = [];
  const queue = [root];
  while (queue.length) {
    const current = queue.shift();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      const rel = path.relative(root, full).replace(/\\/g, '/');
      const stat = fs.lstatSync(full);
      if (entry.isDirectory()) { queue.push(full); rows.push({ path: rel, type: 'dir' }); continue; }
      rows.push({ path: rel, type: entry.isSymbolicLink() ? 'link' : 'file', bytes: stat.size, mtimeMs: Math.round(stat.mtimeMs) });
    }
  }
  return rows.sort((left, right) => left.path.localeCompare(right.path));
}

function main() {
  if (!fs.existsSync(SOURCE)) throw new Error('Dry-run source is missing: ' + SOURCE);
  const before = treeSignature(SOURCE);
  const folders = fs.readdirSync(SOURCE, { withFileTypes: true }).filter((entry) => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name));
  const results = [];
  const totals = { folders: 0, files: 0, accepted: 0, quarantined: 0, mustAsk: 0, bytes: 0, kinds: {}, warnings: 0 };
  for (const folder of folders) {
    const plan = detectImportSource(path.join(SOURCE, folder.name));
    totals.folders += 1;
    totals.files += plan.counts.total;
    totals.accepted += plan.counts.accepted;
    totals.quarantined += plan.counts.quarantined;
    totals.mustAsk += plan.counts.mustAsk;
    totals.bytes += plan.counts.bytes;
    totals.kinds[plan.kind] = (totals.kinds[plan.kind] || 0) + 1;
    totals.warnings += plan.warnings.length;
    results.push({
      folder: folder.name,
      kind: plan.kind,
      markers: plan.markers,
      counts: plan.counts,
      warnings: plan.warnings,
      accepted: plan.items.filter((item) => item.status === 'accepted').map((item) => ({ path: item.relative, reason: item.reason })),
      mustAsk: plan.items.filter((item) => item.status === 'must-ask').map((item) => ({ path: item.relative, reason: item.reason })),
      quarantined: plan.items.filter((item) => item.status === 'quarantined').map((item) => ({ path: item.relative, reason: item.reason }))
    });
  }
  const after = treeSignature(SOURCE);
  const zeroWrite = JSON.stringify(before) === JSON.stringify(after);
  const report = {
    schema: 'auroraforge/import-dryrun/v1',
    createdAt: new Date().toISOString(),
    source: SOURCE,
    planOnly: true,
    imported: false,
    zeroWrite,
    sourceFilesBefore: before.length,
    sourceFilesAfter: after.length,
    totals,
    folders: results
  };
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log('dry run: ' + totals.folders + ' folders, ' + totals.files + ' files, accepted ' + totals.accepted + ', must-ask ' + totals.mustAsk + ', quarantined ' + totals.quarantined + ', zeroWrite=' + zeroWrite);
  console.log(OUTPUT);
}

main();
