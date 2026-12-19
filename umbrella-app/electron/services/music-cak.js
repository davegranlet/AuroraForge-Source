'use strict';

const fs = require('fs');

// A music CAK can carry more than one file (the live one also carries _textures.tdb), so select the
// entry by its stored name and verify the JSFB identifier instead of assuming files[0] is the table.
function readMusicListFromCak(deps, cakPath) {
  const { openArchive, recoverPayload, derivePayloadKey } = deps || {};
  if (typeof openArchive !== 'function' || typeof recoverPayload !== 'function' || typeof derivePayloadKey !== 'function') return null;
  if (!cakPath || !fs.existsSync(cakPath)) return null;
  const session = openArchive(cakPath, {});
  const files = (session.files || []).slice();
  if (!files.length) return null;
  const norm = (file) => String((file && file.name) || '').replace(/\\/g, '/').toLowerCase();
  const named = files.filter((file) => norm(file) === 'audio/musiclist.jsfb');
  const ordered = named.concat(files.filter((file) => !named.includes(file)));
  const fd = fs.openSync(cakPath, 'r');
  try {
    for (const file of ordered) {
      if (!file || !file.storedSize) continue;
      const stored = Buffer.alloc(file.storedSize);
      fs.readSync(fd, stored, 0, stored.length, Number(file.offset));
      let recovered;
      try {
        recovered = recoverPayload(stored, derivePayloadKey(session.key, file.storedSize, file.offset));
      } catch (_error) {
        continue;
      }
      if (!recovered || recovered.length < 16) continue;
      if (recovered.subarray(4, 8).toString('latin1') !== 'Musi') continue;
      return recovered;
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = { readMusicListFromCak };
