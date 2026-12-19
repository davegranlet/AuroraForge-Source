'use strict';

// Pure build-contract helpers for the generated CAK import scanner.
// Kept separate from sync-current-tools so tests can verify the contract
// without running the full tool sync side effect.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SCANNER_REQUIRED_MARKERS = [
  'function findCakCandidates',
  'function setStockPathGuard',
  'stockPathHits'
];

function validateScannerSource(text, label) {
  const missing = SCANNER_REQUIRED_MARKERS.filter((marker) => !String(text).includes(marker));
  if (missing.length) {
    throw new Error((label || 'cak-import-scan.js') + ' is missing required fixed scanner markers: ' + missing.join(', '));
  }
  return true;
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function scannerPaths(repoRoot) {
  const repo = path.resolve(repoRoot || path.join(__dirname, '..', '..'));
  return {
    repo,
    canonical: path.join(repo, 'animation', 'tools', 'cak-import-scan.js'),
    generated: path.join(repo, 'umbrella-app', 'app', 'tools', 'entry-studio', 'tools', 'cak-import-scan.js'),
    receipt: path.join(repo, 'umbrella-app', 'app', 'data', 'current-tool-sources.json')
  };
}

function assertStagedScanner(repoRoot, stagingRoot) {
  const copies = assertScannerCopiesMatch(repoRoot);
  const staged = path.join(stagingRoot, 'app', 'tools', 'entry-studio', 'tools', 'cak-import-scan.js');
  if (!fs.existsSync(staged)) throw new Error('The staged scanner is missing: ' + staged);
  const stagedText = fs.readFileSync(staged, 'utf8');
  validateScannerSource(stagedText, staged);
  const stagedHash = sha256File(staged);
  if (copies.canonicalHash !== stagedHash) throw new Error('The staged scanner does not match the fixed canonical scanner.');
  return { canonicalHash: copies.canonicalHash, stagedHash, staged };
}

function assertScannerCopiesMatch(repoRoot) {
  const paths = scannerPaths(repoRoot);
  const canonicalText = fs.readFileSync(paths.canonical, 'utf8');
  const generatedText = fs.readFileSync(paths.generated, 'utf8');
  validateScannerSource(canonicalText, paths.canonical);
  validateScannerSource(generatedText, paths.generated);
  const canonicalHash = sha256File(paths.canonical);
  const generatedHash = sha256File(paths.generated);
  if (canonicalHash !== generatedHash) {
    throw new Error('The generated cak-import-scan.js does not match the canonical animation/tools copy. Re-run the controlled sync before packaging.');
  }
  const receipt = JSON.parse(fs.readFileSync(paths.receipt, 'utf8'));
  const record = (receipt.records || []).find((entry) => String(entry.destination || '').replace(/\\/g, '/').endsWith('app/tools/entry-studio/tools/cak-import-scan.js'));
  if (!record || String(record.sha256).toLowerCase() !== canonicalHash.toLowerCase()) {
    throw new Error('The current-tool receipt does not match the fixed cak-import-scan.js hash.');
  }
  return { canonicalHash, generatedHash, record };
}

module.exports = {
  SCANNER_REQUIRED_MARKERS,
  validateScannerSource,
  scannerPaths,
  assertScannerCopiesMatch,
  assertStagedScanner
};
