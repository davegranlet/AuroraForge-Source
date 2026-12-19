'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Per-test scratch directory under the approved temp root.
function tempDir(prefix = 'tribute-w27-') {
  const base = path.join(os.tmpdir(), 'opencode');
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, prefix));
}

module.exports = { tempDir };
