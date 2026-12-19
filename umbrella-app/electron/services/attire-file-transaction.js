'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const digest = b => crypto.createHash('sha256').update(b).digest('hex');
const KEYS = ['costumes', 'mapping', 'profiles', 'sdb'];

// Synchronous, recoverable multi-file save. Atomic replacement is per file;
// the journal and hash-verified backups support recovery across the set.
function commitPreparedFiles({ keys = KEYS, files, inputs, prepared, backupRoot, assetRoot, label = 'add-attire' }, hooks = {}) {
  if(!Array.isArray(keys)||!keys.length||keys.length>16||new Set(keys).size!==keys.length||keys.some(key=>typeof key!=='string'||!(/^[a-z][a-z0-9-]{0,31}$/).test(key)))throw new Error('Invalid transaction member names');
  const entries = keys.map(key => {
    if (!files?.[key] || !Buffer.isBuffer(inputs?.[key]) || !Buffer.isBuffer(prepared?.outputs?.[key])) throw new Error(`Missing transaction member ${key}`);
    const file = path.resolve(files[key]);
    // Refuse redirects in every existing component of a writable target path.
    for (let current = file;; current = path.dirname(current)) {
      if (fs.lstatSync(current).isSymbolicLink()) throw new Error(`Linked transaction path: ${current}`);
      if (path.dirname(current) === current) break;
    }
    if (!fs.statSync(file).isFile()) throw new Error(`Not a regular file: ${file}`);
    const before = digest(inputs[key]), after = digest(prepared.outputs[key]);
    if (prepared.receipt?.files?.[key]?.beforeSha256 !== before || prepared.receipt?.files?.[key]?.afterSha256 !== after) throw new Error(`Prepared receipt mismatch: ${key}`);
    return { key, file, before, after };
  });
  const createdDirs = [];
  if (prepared.assetImports?.length) {
    if (!assetRoot) throw new Error('Asset destination root is required');
    const root = fs.realpathSync(assetRoot);
    const assets = prepared.assetImports.map((asset, index) => {
      if (typeof asset.relativePath !== 'string' || asset.relativePath.includes('\\') || asset.relativePath.split('/').some(p => !p || p === '.' || p === '..')) throw new Error('Invalid asset destination');
      const file = path.resolve(root, asset.relativePath);
      if (!file.startsWith(root + path.sep)) throw new Error('Asset destination escapes project');
      for (let at = file;; at = path.dirname(at)) {
        const stat = fs.lstatSync(at, { throwIfNoEntry: false });
        if (stat?.isSymbolicLink()) throw new Error('Linked asset destination refused');
        if (path.dirname(at) === at) break;
      }
      return { key: `asset-${index}`, file, before: null, after: asset.sha256, sourceSha256: asset.sourceSha256 || asset.sha256, relocations: asset.relocations || [], sourceFile: asset.sourceFile, relativePath: asset.relativePath, created: true };
    });
    entries.unshift(...assets);
  }
  if (new Set(entries.map(e => (e.created ? e.file : fs.realpathSync(e.file)).toLowerCase())).size !== entries.length) throw new Error('Transaction targets must be distinct');
  function checkOld(entry) {
    if (entry.created) {
      if (fs.lstatSync(entry.file, { throwIfNoEntry: false })) throw new Error(`Asset destination already exists: ${entry.relativePath}`);
      return;
    }
    if (digest(fs.readFileSync(entry.file)) !== entry.before) throw new Error(`${entry.key} changed since preparation; refresh before saving`);
  }
  entries.forEach(checkOld);
  fs.mkdirSync(backupRoot, { recursive: true });
  const backupDir = fs.mkdtempSync(path.join(backupRoot, `${label}-`));
  const journalFile = path.join(backupDir, 'transaction.json');
  const journal = { state: 'preparing', entries, operation: prepared.receipt };
  const saveJournal = () => fs.writeFileSync(journalFile, JSON.stringify(journal, null, 2) + '\n');
  const attempted = [];
  const temporaries = [];
  function stage(file, bytes) {
    const temporary = `${file}.aurora-attire-${crypto.randomBytes(10).toString('hex')}.tmp`;
    temporaries.push(temporary);
    const fd = fs.openSync(temporary, 'wx');
    try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    if (digest(fs.readFileSync(temporary)) !== digest(bytes)) throw new Error('Staged bytes failed verification');
    return temporary;
  }
  try {
    for (const entry of entries) {
      let bytes;
      if (entry.created) {
        bytes = fs.readFileSync(entry.sourceFile);
        if (digest(bytes) !== entry.sourceSha256) throw new Error(`Source asset changed: ${entry.relativePath}`);
        for(const edit of entry.relocations){
          if(!Number.isInteger(edit.offset)||edit.offset<0||edit.offset+8>bytes.length||bytes.readBigUInt64LE(edit.offset)!==BigInt(edit.from))throw new Error(`Material relocation source mismatch: ${entry.relativePath}`);
          bytes.writeBigUInt64LE(BigInt(edit.to),edit.offset);
        }
        if (digest(bytes) !== entry.after) throw new Error(`Source asset changed: ${entry.relativePath}`);
        const missing = [];
        for (let at = path.dirname(entry.file); !fs.existsSync(at); at = path.dirname(at)) missing.unshift(at);
        for (const at of missing) { fs.mkdirSync(at); createdDirs.push(at); }
      } else {
        entry.backup = path.join(backupDir, `${entry.key}.before`);
        fs.writeFileSync(entry.backup, inputs[entry.key], { flag: 'wx' });
        if (digest(fs.readFileSync(entry.backup)) !== entry.before) throw new Error(`Backup verification failed: ${entry.key}`);
        bytes = prepared.outputs[entry.key];
      }
      entry.temporary = stage(entry.file, bytes);
    }
    saveJournal();
    entries.forEach(checkOld);
    for (const entry of entries) {
      checkOld(entry);
      journal.state = 'writing'; journal.next = entry.key; saveJournal();
      attempted.push(entry);
      if (entry.created) (hooks.installNew || fs.linkSync)(entry.temporary, entry.file);
      else (hooks.renameSync || fs.renameSync)(entry.temporary, entry.file);
      if (digest(fs.readFileSync(entry.file)) !== entry.after) throw new Error(`Saved bytes failed verification: ${entry.key}`);
    }
    if (entries.some(e => digest(fs.readFileSync(e.file)) !== e.after)) throw new Error('Transaction changed during save');
    journal.state = 'committed'; delete journal.next; saveJournal();
    return { ...prepared.receipt, committed: true, backupDir, journalFile,
      assetCopies: entries.filter(e => e.created).map(e => ({ relativePath: e.relativePath, sha256: e.after, sourceSha256: e.sourceSha256, relocationCount: e.relocations.length, sourceFile: e.sourceFile })),
      limits: (prepared.receipt.limits || []).filter(value => value !== 'prepared buffers only') };
  } catch (error) {
    const failures = [];
    for (const entry of attempted.reverse()) {
      try {
        if (entry.created && !fs.existsSync(entry.file)) continue;
        const current = digest(fs.readFileSync(entry.file));
        if (current === entry.before) continue;
        if (current !== entry.after) throw new Error('concurrent modification preserved; restore backup manually');
        if (entry.created) { fs.unlinkSync(entry.file); continue; }
        const backup = fs.readFileSync(entry.backup);
        if (digest(backup) !== entry.before) throw new Error('backup hash mismatch');
        fs.renameSync(stage(entry.file, backup), entry.file);
        if (digest(fs.readFileSync(entry.file)) !== entry.before) throw new Error('restored hash mismatch');
      } catch (restoreError) { failures.push(`${entry.key}: ${restoreError.message}`); }
    }
    journal.state = failures.length ? 'recovery-required' : 'rolled-back';
    journal.error = error.message; journal.recoveryErrors = failures;
    try { saveJournal(); } catch (journalError) { failures.push(journalError.message); }
    throw new Error(`${error.message}. ${failures.length ? 'Recovery required: ' + failures.join('; ') : 'Original files preserved/restored'}. Backups: ${backupDir}`);
  } finally {
    for (const temporary of temporaries) if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    for (const directory of createdDirs.reverse()) {
      try { fs.rmdirSync(directory); } catch (error) { if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error; }
    }
  }
}

function commitAttireFiles(options,hooks){return commitPreparedFiles({...options,keys:KEYS},hooks);}
module.exports = { commitAttireFiles, commitPreparedFiles };
