'use strict';

// App-side wrapper around the previous-year mod importer.
//
// The importer itself lives in `animation/tools/import-previous-year-mod.js` and is
// bundled into the packaged app. This service only adds the file pickers, input
// validation and the report shape the renderer expects.

const fs = require('node:fs');
const path = require('node:path');

function createModImportService(options) {
  const dialog = options.dialog;
  const resolveToolPath = options.resolveToolPath;
  const loadTool = options.loadTool || ((toolPath) => require(toolPath));
  const log = options.log || (() => {});

  async function chooseCak() {
    const result = await dialog.showOpenDialog({
      title: 'Choose a modded CAK to import',
      properties: ['openFile'],
      filters: [{ name: 'CAK archives', extensions: ['cak'] }]
    });
    if (result.canceled || !result.filePaths.length) return { ok: false };
    return { ok: true, path: result.filePaths[0] };
  }

  async function chooseSourceFolder() {
    const result = await dialog.showOpenDialog({
      title: 'Choose a folder of CAK archives (or an extracted mod folder)',
      properties: ['openDirectory']
    });
    if (result.canceled || !result.filePaths.length) return { ok: false };
    return { ok: true, path: result.filePaths[0] };
  }

  async function chooseOutputFolder() {
    const result = await dialog.showOpenDialog({
      title: 'Choose where to write the imported CAK files',
      properties: ['openDirectory', 'createDirectory']
    });
    if (result.canceled || !result.filePaths.length) return { ok: false };
    return { ok: true, path: result.filePaths[0] };
  }

  function tool() {
    const toolPath = resolveToolPath();
    if (!toolPath || !fs.existsSync(toolPath)) {
      throw new Error('The previous-year importer is missing from this build (expected app/tools/entry-studio/tools/import-previous-year-mod.js).');
    }
    return loadTool(toolPath);
  }

  function validate(payload) {
    const source = String((payload && payload.source) || '').trim();
    const out = String((payload && payload.out) || '').trim();
    if (!source) throw new Error('Choose a CAK file or a folder first.');
    if (!fs.existsSync(source)) throw new Error(`Source not found: ${source}`);
    if (!out) throw new Error('Choose an output folder first.');
    const stat = fs.statSync(source);
    if (stat.isDirectory() && path.resolve(out).startsWith(path.resolve(source) + path.sep)) {
      throw new Error('Write the imported files outside the source folder.');
    }
    return { source: path.resolve(source), out: path.resolve(out), isFile: stat.isFile(), isDirectory: stat.isDirectory() };
  }

  // Summary only: what would be carried or refused, without writing anything.
  function classify(payload) {
    const checked = validate(payload);
    const plan = tool().classifyAny(checked.source, { allowMotion: payload.allowMotion === true });
    return {
      ok: true,
      sourceType: plan.sourceType,
      carried: plan.carried,
      refused: plan.refused,
      byClass: plan.byClass,
      refusedFiles: plan.files.filter((file) => !file.carry).slice(0, 50).map((file) => ({
        relative: file.relative,
        class: file.class,
        reason: file.reason
      }))
    };
  }

  function run(payload) {
    const checked = validate(payload);
    const library = tool();
    const options = { allowMotion: payload.allowMotion === true };
    log(`mod-import: ${checked.isFile ? 'cak' : 'folder'} -> ${checked.out}${payload.batch ? ' (batch)' : ''}`);

    if (payload.batch) {
      const report = library.importBatch(checked.source, checked.out, {
        ...options,
        recursive: payload.recursive === true,
        force: payload.force === true
      });
      return {
        ok: report.failed === 0,
        batch: true,
        total: report.total,
        imported: report.imported,
        skipped: report.skipped,
        failed: report.failed,
        results: report.results.map((row) => ({
          name: path.basename(row.source),
          status: row.status,
          bytes: row.bytes || 0,
          sha256: row.sha256 || '',
          carried: row.carried || 0,
          refused: row.refused || 0,
          verified: row.verified === true,
          error: row.error || '',
          reason: row.reason || ''
        }))
      };
    }

    const result = library.importAny(checked.source, checked.out, options);
    return {
      ok: true,
      batch: false,
      output: result.output,
      bytes: result.bytes,
      sha256: result.sha256,
      entries: result.entries,
      verified: result.verified === true,
      carried: result.plan.carried,
      refused: result.plan.refused,
      byClass: result.plan.byClass,
      warnings: result.warnings || []
    };
  }

  return { chooseCak, chooseSourceFolder, chooseOutputFolder, classify, run };
}

module.exports = { createModImportService };
