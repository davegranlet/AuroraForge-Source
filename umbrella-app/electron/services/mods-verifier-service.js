'use strict';
// Aurora Forge - mod folder checks.
//
// Two questions users actually ask: "did this mod actually land in the folder?" and
// "is this file a real CAK the game can load, or a broken download?"
//
// The verifier answers both from the folder itself:
//   * every .cak is opened with the same reader the editors use, so a file that
//     passes here is one Aurora can actually work with;
//   * a failed open is reported with the reason, not as a silent skip;
//   * two mods with the same filename in different places are reported as a
//     conflict, because only one can win when the loader mounts the folder;
//   * a CAK whose encoded key does not match its current filename is flagged as a
//     possible rename, which is where "my mod does nothing" usually comes from.

const fs = require('node:fs');
const path = require('node:path');

const MAX_FILES = 5000;
const MAX_DEPTH = 4;

function createModsVerifierService(options = {}) {
  const workspace = options.workspace;
  if (!workspace || typeof workspace.requireRoot !== 'function') throw new Error('mods-verifier: workspace is required');
  const openArchive = options.openArchive;
  if (typeof openArchive !== 'function') throw new Error('mods-verifier: openArchive is required');
  const deriveKey = typeof options.deriveKey === 'function' ? options.deriveKey : null;
  const log = options.log || (() => {});

  function collect(root) {
    const caks = [];
    const others = [];
    const queue = [{ dir: root, depth: 0 }];
    let seen = 0;
    while (queue.length) {
      const { dir, depth } = queue.shift();
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch (error) {
        log('mods-verifier: cannot read ' + dir + ' (' + String(error.message || error) + ')');
        continue;
      }
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (depth + 1 <= MAX_DEPTH) queue.push({ dir: full, depth: depth + 1 });
          continue;
        }
        seen += 1;
        if (seen > MAX_FILES) throw new Error('The mods folder contains more than ' + MAX_FILES + ' files. Verify a smaller folder.');
        if (/\.cak$/i.test(entry.name)) caks.push(full);
        else others.push(path.relative(root, full).replace(/\\/g, '/'));
      }
    }
    return { caks, others };
  }

  function verify() {
    const root = workspace.requireRoot();
    const { caks, others } = collect(root.modsGoHere);
    const items = [];
    const nameCounts = new Map();

    for (const file of caks) {
      const relative = path.relative(root.modsGoHere, file).replace(/\\/g, '/');
      const nameKey = path.basename(file).toLowerCase();
      nameCounts.set(nameKey, (nameCounts.get(nameKey) || 0) + 1);
      const size = fs.statSync(file).size;
      const item = { file: relative, name: path.basename(file), size, status: 'valid', message: null, entries: 0, keyMatch: null };
      if (size < 92) {
        item.status = 'invalid';
        item.message = 'Too small to be a CAK. The download is probably incomplete.';
        items.push(item);
        continue;
      }
      try {
        const session = openArchive(file);
        item.entries = Array.isArray(session.files) ? session.files.length : 0;
        if (!item.entries) {
          item.status = 'empty';
          item.message = 'The CAK opened but contains no files. It is probably a placeholder or a failed bake.';
        }
        if (deriveKey && Number.isInteger(session.key)) {
          item.keyMatch = (deriveKey(path.basename(file)) >>> 0) === (session.key >>> 0);
          if (!item.keyMatch) {
            item.status = 'renamed';
            item.message = 'This CAK was built under a different filename and was renamed afterwards. The game may ignore it.';
          }
        }
      } catch (error) {
        item.status = 'invalid';
        item.message = String(error.message || error);
      }
      items.push(item);
    }

    const conflicts = [];
    for (const [name, count] of nameCounts) {
      if (count < 2) continue;
      conflicts.push({
        name,
        files: items.filter((item) => item.name.toLowerCase() === name).map((item) => item.file),
        message: 'Two copies of the same mod filename are present. Only one can load.'
      });
    }

    const invalid = items.filter((item) => item.status === 'invalid').length;
    const renamed = items.filter((item) => item.status === 'renamed').length;
    const empty = items.filter((item) => item.status === 'empty').length;
    const valid = items.filter((item) => item.status === 'valid').length;

    log(`mods-verifier: ${items.length} CAK(s), ${valid} valid, ${invalid} invalid, ${renamed} renamed, ${empty} empty, ${conflicts.length} conflict(s)`);

    return {
      modsGoHere: root.modsGoHere,
      checkedAt: new Date().toISOString(),
      ok: items.length > 0 && invalid === 0 && empty === 0 && conflicts.length === 0,
      totals: { caks: items.length, valid, invalid, renamed, empty, conflicts: conflicts.length, otherFiles: others.length },
      items,
      conflicts,
      otherFiles: others.slice(0, 50)
    };
  }

  return { verify };
}

module.exports = { createModsVerifierService };
