'use strict';

const fs = require('node:fs');
const path = require('node:path');
function repoRoot(start) {
  let current = path.resolve(start);
  while (current !== path.dirname(current)) {
    if (fs.existsSync(path.join(current, 'AGENTS.md'))) return current;
    current = path.dirname(current);
  }
  throw new Error('Aurora Forge repository root was not found');
}
const foundry = path.join(repoRoot(__dirname), 'cak-foundry', 'electron');
const reader = require(path.join(foundry, 'cak-reader.js'));
const backend = require(path.join(foundry, 'cak-v93-backend.js'));
const repack = require(path.join(foundry, 'archive-repackager.js'));

function inspect(file) {
  const archive = reader.openArchive(file);
  return reader.publicSummary(archive);
}

function fdirVersion(file) {
  try {
    return backend.detectFdirVersion(path.resolve(file));
  } catch {
    return null;
  }
}

// A second argument used to be the FDIR 9.3 backend tool path. Accept that, a
// named option, or the reader's own `{ dictionary }` without guessing wrong.
function optionsFor(value) {
  if (typeof value === 'string') return { backendToolPath: value };
  return value && typeof value === 'object' ? value : {};
}

/**
 * Open a CAK with the reader that matches its FDIR generation.
 *
 * The spread order used to leave the FDIR 9.3 backend's `openArchive` shadowing
 * the JavaScript reader, so every other generation was rejected with
 * "FDIR vX.Y is not yet supported by the backend" even though the JavaScript
 * reader parses the same catalog. FDIR 9.9 is what WWE 2K26 and this
 * repository's own writer produce, so that rejection made the shared entry
 * point unusable.
 *
 * Dispatch, in order:
 *   FDIR 9.3 + a backend tool path -> the 9.3 backend (needs the external tool)
 *   FDIR 9.3 without one           -> the JavaScript reader (same catalog)
 *   FDIR 8.3                       -> the 8.3 view, as before
 *   anything else                  -> the JavaScript reader, which fails closed
 *                                     on a file whose catalog it cannot parse
 */
function openArchive(file, options) {
  const settings = optionsFor(options);
  const tool = settings.backendToolPath || settings.toolPath || '';
  const version = fdirVersion(file);
  if (version && version.major === 9 && version.minor === 3 && tool) {
    return backend.openArchive(file, tool);
  }
  if (version && version.major === 8 && version.minor === 3) {
    return backend.openArchive(file);
  }
  return reader.openArchive(file, settings.dictionary || {});
}

module.exports = {
  ...reader,
  ...backend,
  ...repack,
  inspect,
  // Declared after the spreads so the dispatcher cannot be shadowed again.
  openArchive,
  openArchiveReader: reader.openArchive,
  openArchiveBackend: backend.openArchive,
  detectFdirVersion: backend.detectFdirVersion,
};
