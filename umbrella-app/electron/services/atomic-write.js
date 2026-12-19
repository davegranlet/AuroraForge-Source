'use strict';

// Atomic file replacement helpers.
//
// Every write stages the new bytes in the target directory, verifies the staged
// bytes, then displaces the previous file with a rename before renaming the new
// file into place. The old file is never unlinked first: a crash leaves either
// the old file, the new file, or a clearly named .aurora-displaced-* copy that
// can be restored manually. Callers get the temporary/displaced names back so
// they can log evidence.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function suffix() {
  return process.pid + '-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex');
}

function writeBufferAtomic(target, buffer, options = {}) {
  const resolved = path.resolve(String(target));
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const temporary = resolved + '.aurora-tmp-' + suffix();
  const displaced = resolved + '.aurora-displaced-' + suffix();
  fs.writeFileSync(temporary, buffer, { flag: 'wx' });
  let hadTarget = false;
  try {
    const staged = fs.readFileSync(temporary);
    if (staged.length !== buffer.length) throw new Error('The staged file did not read back at full length: ' + path.basename(resolved));
    if (typeof options.verify === 'function') options.verify(staged);
    hadTarget = fs.existsSync(resolved);
    if (hadTarget) {
      const stat = fs.lstatSync(resolved);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('The existing target is not a regular file: ' + path.basename(resolved));
      fs.renameSync(resolved, displaced);
    }
    fs.renameSync(temporary, resolved);
  } catch (error) {
    try {
      if (!fs.existsSync(resolved) && hadTarget && fs.existsSync(displaced)) fs.renameSync(displaced, resolved);
    } catch (_restoreError) { /* preserve the original failure */ }
    try { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); } catch (_cleanup) { /* leave evidence */ }
    throw error;
  }
  if (hadTarget && fs.existsSync(displaced)) {
    try { fs.unlinkSync(displaced); } catch (_cleanup) { /* leave evidence */ }
  }
  return { target: resolved, temporary, displaced: hadTarget ? displaced : '', replaced: hadTarget };
}

function writeJsonAtomic(target, value) {
  return writeBufferAtomic(target, Buffer.from(JSON.stringify(value, null, 2) + '\n', 'utf8'));
}

function replaceFileAtomic(target, source) {
  const sourceBytes = fs.readFileSync(source);
  return writeBufferAtomic(target, sourceBytes, {
    verify: (staged) => {
      const expected = crypto.createHash('sha256').update(sourceBytes).digest('hex').toUpperCase();
      const actual = crypto.createHash('sha256').update(staged).digest('hex').toUpperCase();
      if (actual !== expected) throw new Error('The replacement copy did not verify: ' + path.basename(target));
    }
  });
}

module.exports = { writeBufferAtomic, writeJsonAtomic, replaceFileAtomic };
