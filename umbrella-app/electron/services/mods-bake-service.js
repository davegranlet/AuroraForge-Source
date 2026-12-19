'use strict';

// Shared ModsGoHere bake.
//
// Owner-stated model (AGENTS.md, 2026-11-15):
//   * every editor edits the one ModsGoHere folder;
//   * one bake packs that whole folder into one CAK in the game's mods\ folder and replaces it each time;
//   * optionally a second CAK can carry only one editor's files;
//   * two enabled CAKs must never provide the same file — the bake refuses and reports the conflict,
//     because Tribute-made CAKs can also be imported and no loader may mount an ambiguous set.
//
// `_textures.tdb` is excluded from conflict comparison on purpose: every CAK carries one, and the
// existing collision report already warns that its merge behaviour is unproven.

const fs = require('node:fs');
const path = require('node:path');

const SHARED_CAK_NAME = 'app-editor-BAKEME.cak';
const TEXTURE_TABLE = '_textures.tdb';
const MAX_FILES = 250000;

function listFiles(root) {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error(`${path.join(dir, entry.name)} is a symbolic link; ModsGoHere must contain regular files only.`);
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        files.push(path.relative(root, full).split(path.sep).join('/'));
        if (files.length > MAX_FILES) throw new Error(`ModsGoHere holds more than ${MAX_FILES} files; the loader cannot mount that.`);
      }
    }
  };
  if (!fs.existsSync(root)) throw new Error('The ModsGoHere folder does not exist yet.');
  walk(root);
  return files;
}

function createModsBakeService(options = {}) {
  const getModsGoHere = options.getModsGoHere;
  const getModsFolder = options.getModsFolder;
  const buildCak = options.buildCak;
  const openArchive = options.openArchive;
  const readDictionary = options.readDictionary;
  const isGameRunning = options.isGameRunning || (() => false);
  const readManifest = options.readManifest;   // () => ({ cakOrder, packageOrder })
  const saveManifest = options.saveManifest;   // (request) => saved
  const log = typeof options.log === 'function' ? options.log : () => {};

  if (typeof getModsGoHere !== 'function') throw new Error('mods-bake-service needs getModsGoHere');
  if (typeof getModsFolder !== 'function') throw new Error('mods-bake-service needs getModsFolder');
  if (typeof buildCak !== 'function') throw new Error('mods-bake-service needs buildCak');

  // Every file provided by every other CAK in mods\, keyed by lowercased virtual path.
  function existingProviders(modsFolder, excludeName) {
    const providers = new Map();
    const errors = [];
    const dictionary = typeof readDictionary === 'function' ? readDictionary() : {};
    for (const entry of fs.readdirSync(modsFolder, { withFileTypes: true })) {
      if (!entry.isFile() || !/\.cak$/i.test(entry.name)) continue;
      if (excludeName && entry.name.toLowerCase() === excludeName.toLowerCase()) continue;
      try {
        const archive = openArchive(path.join(modsFolder, entry.name), dictionary);
        for (const file of archive.files || []) {
          const name = file.nameResolved && file.name ? String(file.name) : '';
          if (!name) continue;
          const key = name.replace(/\\/g, '/').toLowerCase();
          if (key === TEXTURE_TABLE) continue;
          if (!providers.has(key)) providers.set(key, []);
          providers.get(key).push(entry.name);
        }
      } catch (error) {
        errors.push({ archive: entry.name, error: String(error.message || error) });
      }
    }
    return { providers, errors };
  }

  function plan(request = {}) {
    const modsGoHere = getModsGoHere();
    const modsFolder = getModsFolder();
    if (!modsGoHere) throw new Error('Set the ModsGoHere folder first.');
    if (!modsFolder || !fs.existsSync(modsFolder)) throw new Error('The game mods folder is not available.');
    const all = listFiles(modsGoHere);
    const only = Array.isArray(request.only) && request.only.length ? request.only.map((item) => String(item).replace(/\\/g, '/')) : null;
    const selected = only ? all.filter((file) => only.includes(file)) : all;
    if (!selected.length) throw new Error('Nothing to bake: ModsGoHere has no files (or none of the selected files).');
    if (only) {
      const missing = only.filter((file) => !all.includes(file));
      if (missing.length) throw new Error(`Selected file(s) are not in ModsGoHere: ${missing.slice(0, 5).join(', ')}`);
    }
    const name = String(request.name || (only ? '' : SHARED_CAK_NAME)).replace(/[^A-Za-z0-9_.-]/g, '_');
    if (!name) throw new Error('Give the CAK a file name.');
    const output = path.join(modsFolder, name.toLowerCase().endsWith('.cak') ? name : `${name}.cak`);
    if (path.resolve(output) === path.resolve(modsGoHere)) throw new Error('The CAK cannot be written into ModsGoHere.');

    const { providers, errors } = existingProviders(modsFolder, path.basename(output));
    const conflicts = [];
    for (const file of selected) {
      if (file.toLowerCase() === TEXTURE_TABLE) continue;
      const owners = providers.get(file.toLowerCase());
      if (owners && owners.length) conflicts.push({ file, archives: [...new Set(owners)] });
    }
    return { modsGoHere, modsFolder, output, name: path.basename(output), files: selected.length, fileList: selected, conflicts, unreadableArchives: errors };
  }

  function bake(request = {}) {
    if (request.confirm !== true) throw new Error('Baking needs your confirmation.');
    if (isGameRunning()) throw new Error('Close WWE 2K26 before baking a mod CAK.');
    const planResult = plan(request);
    if (planResult.conflicts.length) {
      return { ok: false, refused: true, reason: 'conflict', ...planResult };
    }
    const previous = fs.existsSync(planResult.output) ? fs.statSync(planResult.output).size : 0;
    const built = buildCak(planResult.modsGoHere, planResult.output);
    const output = (built && built.outputPath) || planResult.output;
    if (!fs.existsSync(output)) throw new Error('The CAK was not written.');

    let manifest = null;
    if (typeof readManifest === 'function' && typeof saveManifest === 'function') {
      const current = readManifest() || { cakOrder: [], packageOrder: [] };
      const cakOrder = Array.isArray(current.cakOrder) ? current.cakOrder.slice() : [];
      if (!cakOrder.includes(path.basename(output))) cakOrder.push(path.basename(output));
      manifest = saveManifest({ cakOrder, packageOrder: Array.isArray(current.packageOrder) ? current.packageOrder : [] });
    }
    const report = {
      ok: true,
      output,
      name: path.basename(output),
      files: planResult.files,
      bytes: fs.statSync(output).size,
      previousBytes: previous,
      replaced: previous > 0,
      conflicts: planResult.conflicts,
      unreadableArchives: planResult.unreadableArchives,
      manifest
    };
    log(`mods bake: ${report.name} ${report.bytes} bytes from ${report.files} file(s)`);
    return report;
  }

  return { plan, bake, SHARED_CAK_NAME };
}

module.exports = { createModsBakeService, listFiles, SHARED_CAK_NAME, TEXTURE_TABLE };
