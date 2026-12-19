'use strict';

// Headless CAK entry extraction through AuroraCakHelper.exe.
//
// Used by the stock-asset cache, provider migration and tests. The source CAK
// is read only; every output goes under a caller-supplied temp/cache folder.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function oneLine(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim();
}

function isRegularFile(file) {
  try { const stat = fs.lstatSync(file); return stat.isFile() && !stat.isSymbolicLink(); }
  catch (_error) { return false; }
}

function createCakEntryExtractor(options = {}) {
  const openArchive = options.openArchive;
  const getHelperPath = typeof options.getHelperPath === 'function' ? options.getHelperPath : () => options.helperPath || '';
  const getOodlePath = typeof options.getOodlePath === 'function' ? options.getOodlePath : () => options.oodlePath || '';
  const spawn = typeof options.spawnSync === 'function' ? options.spawnSync : spawnSync;

  function extract(archivePath, relativePaths, outputRoot) {
    if (typeof openArchive !== 'function') throw new Error('The CAK reader is not configured for extraction.');
    if (!isRegularFile(archivePath)) throw new Error('The CAK archive is missing: ' + archivePath);
    const helper = String(getHelperPath() || '').trim();
    if (!helper || !isRegularFile(helper)) throw new Error('AuroraCakHelper.exe is not available; the CAK cannot be read.');
    const oodle = String(getOodlePath() || '').trim();
    if (!oodle || !isRegularFile(oodle)) throw new Error('oo2core_9_win64.dll is not available; the CAK cannot be read.');
    const session = openArchive(archivePath, {});
    const wanted = (Array.isArray(relativePaths) ? relativePaths : [relativePaths])
      .map((value) => String(value || '').replace(/\\/g, '/').toLowerCase())
      .filter(Boolean);
    const byName = new Map((session.files || []).map((file) => [String(file.name || '').replace(/\\/g, '/').toLowerCase(), file]));
    const entries = [];
    for (const name of wanted) {
      const entry = byName.get(name);
      if (!entry) throw new Error('The CAK entry was not found: ' + name);
      if (!entry.extractable) throw new Error('The CAK entry has no local payload: ' + name);
      entries.push({
        id: entry.id,
        offset: Number(entry.offset),
        storedSize: entry.storedSize,
        expandedSize: entry.expandedSize,
        compressed: Boolean(entry.compressed),
        protected: Boolean(entry.protected),
        relativePath: String(entry.name).replace(/\\/g, '/'),
        chunks: entry.chunks
      });
    }
    const requestDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-cak-extract-'));
    const requestPath = path.join(requestDir, 'request.json');
    fs.mkdirSync(outputRoot, { recursive: true });
    try {
      fs.writeFileSync(requestPath, JSON.stringify({
        archivePath,
        oodlePath: oodle,
        outputRoot,
        archiveKey: session.key,
        overwrite: false,
        entries
      }, null, 2) + '\n', 'utf8');
      const run = spawn(helper, [requestPath], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
      if (run.error || run.status !== 0) {
        throw new Error('AuroraCakHelper could not extract ' + path.basename(archivePath) + ': ' + oneLine(run.stderr || run.stdout || (run.error && run.error.message)));
      }
      return entries.map((entry) => {
        const output = path.join(outputRoot, ...entry.relativePath.split('/'));
        if (!isRegularFile(output)) throw new Error('The CAK extraction did not produce ' + output);
        return { name: entry.relativePath, path: output, bytes: fs.statSync(output).size };
      });
    } finally {
      try { fs.rmSync(requestDir, { recursive: true, force: true }); } catch (_cleanup) { /* leave evidence */ }
    }
  }

  function extractAll(archivePath, outputRoot) {
    if (typeof openArchive !== 'function') throw new Error('The CAK reader is not configured for extraction.');
    const session = openArchive(archivePath, {});
    const names = (session.files || []).filter((file) => file.extractable).map((file) => file.name);
    if (!names.length) throw new Error('The CAK has no local payload to extract.');
    return extract(archivePath, names, outputRoot);
  }

  return { extract, extractAll };
}

module.exports = { createCakEntryExtractor };
