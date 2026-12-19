'use strict';
// Refresh generated app copies from canonical source before packaging.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const repo = path.resolve(__dirname, '../..');
const records = [];
const { SCANNER_REQUIRED_MARKERS, validateScannerSource } = require('./scanner-source-contract');
const receiptPath = path.join(repo, 'umbrella-app/app/data/current-tool-sources.json');
const priorReceipt = fs.existsSync(receiptPath) ? JSON.parse(fs.readFileSync(receiptPath, 'utf8')) : { records: [] };
const priorScanner = (priorReceipt.records || []).find((entry) => String(entry.destination || '').replace(/\\/g, '/').endsWith('app/tools/entry-studio/tools/cak-import-scan.js'));
const priorRepackager = (priorReceipt.records || []).find((entry) => String(entry.destination || '').replace(/\\/g, '/').endsWith('umbrella-app/electron/archive-repackager.js'));

// The packaged CAK writer is the one build artefact that must never be
// reverted by the generated-copy sync. These markers pin the reviewed atomic
// replacement contract (stage, verify, rename over the old file). A canonical
// copy that still unlinks the live output first is refused instead of shipped.
const ARCHIVE_REPACKAGER_REQUIRED_MARKERS = Object.freeze([
  'Rename over an existing CAK without unlinking first',
  'fs.renameSync(temporary, output)'
]);
const ARCHIVE_REPACKAGER_FORBIDDEN_MARKERS = Object.freeze([
  'fs.unlinkSync(output)'
]);

function validateRepackagerSource(text, label) {
  for (const marker of ARCHIVE_REPACKAGER_REQUIRED_MARKERS) {
    if (!text.includes(marker)) {
      throw new Error(label + ' is missing the reviewed atomic replacement marker "' + marker + '"; refusing to copy it over the generated repackager.');
    }
  }
  for (const marker of ARCHIVE_REPACKAGER_FORBIDDEN_MARKERS) {
    if (text.includes(marker)) {
      throw new Error(label + ' still contains the forbidden unlink-before-rename path "' + marker + '"; refusing to copy it over the generated repackager.');
    }
  }
}

function copy(source, target) {
  const bytes = fs.readFileSync(source);
  const hash = crypto.createHash('sha256').update(bytes).digest('hex');
  if (path.basename(source) === 'cak-import-scan.js') {
    const label = path.relative(repo, source);
    validateScannerSource(bytes.toString('utf8'), label);
    if (!priorScanner || !priorScanner.sha256) {
      throw new Error(label + ' is not pinned in the current-tool receipt; refusing to replace the generated scanner.');
    }
    if (String(priorScanner.sha256).toLowerCase() !== hash) {
      throw new Error(label + ' hash does not match the pinned receipt; refusing to replace the generated scanner. Update the receipt only after an explicit reviewed canonical change.');
    }
  }
  if (path.basename(source) === 'archive-repackager.js') {
    const label = path.relative(repo, source).replaceAll(path.sep, '/');
    validateRepackagerSource(bytes.toString('utf8'), label);
    if (!priorRepackager || !priorRepackager.sha256) {
      throw new Error(label + ' is not pinned in the current-tool receipt; refusing to replace the generated archive repackager.');
    }
    if (String(priorRepackager.sha256).toLowerCase() !== hash) {
      throw new Error(label + ' hash does not match the pinned receipt; refusing to replace the generated archive repackager. Update the receipt only after an explicit reviewed canonical change.');
    }
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (!fs.existsSync(target) || !fs.readFileSync(target).equals(bytes)) fs.writeFileSync(target, bytes);
  records.push({ source: path.relative(repo, source).replaceAll(path.sep, '/'), destination: path.relative(repo, target).replaceAll(path.sep, '/'), sha256: hash });
}
function walk(relative) {
  const directory = path.join(repo, 'animation/tools', relative);
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const rel = path.join(relative, entry.name);
    if (entry.isDirectory()) {
      if (!/^(bin|obj|node_modules|__pycache__|ghidra)$/.test(entry.name)) walk(rel);
    } else if (/\.(js|cjs|mjs|py|json)$/.test(entry.name) && !/hide-ctrl|hidectrldata|patreon/i.test(rel)) {
      copy(path.join(directory, entry.name), path.join(repo, 'umbrella-app/app/tools/entry-studio/tools', rel));
    }
  }
}
walk('');
for (const name of ['cak-reader.js', 'cak-v93-backend.js', 'archive-repackager.js', 'cak-v99-key.js']) {
  copy(path.join(repo, 'cak-foundry/electron', name), path.join(repo, 'umbrella-app/electron', name));
}
const receipt = path.join(repo, 'umbrella-app/app/data/current-tool-sources.json');
fs.writeFileSync(receipt, JSON.stringify({ schemaVersion: 1, records }, null, 2) + '\n');
console.log('Synchronized ' + records.length + ' current tool files');

module.exports = { SCANNER_REQUIRED_MARKERS, validateScannerSource };
