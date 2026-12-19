'use strict';

// Read-only ownership classifier for a game's `mods` folder.
//
// The import/backup feature must never touch files the app, the loader or the
// user still needs. This module answers one question per file: what is it, and
// may a backup/import operation copy or move it?
//
// Classes (audit CODE-AUDIT-IMPORT.md section 5.3):
//   app-shared-bake  -> app-editor-BAKEME.cak (one shared bake, replaced on every bake)
//   app-music        -> CustomMusic.cak or an archive carrying Audio/MusicList.jsfb /
//                       Audio/RingAnnouncer.jsfb (paired with sound\Custom*.pck)
//   app-generated    -> known Aurora editor output names (aurora-*.cak)
//   hide-required    -> archive carries Hide/HideCtrlData.hidelink.jsfb
//   user-enabled     -> listed in the owner's primary manifest.json cakOrder
//   user-disabled    -> physically present but disabled by mod-selection.json, or
//                       not listed in either manifest
//   imported         -> listed in manifest.imported.json
//   third-party      -> a readable CAK that is none of the above
//   unknown          -> unreadable/non-regular/link archive
//
// Non-CAK loader state and binaries are reported too, because a "move every
// file" implementation would destroy the mount list:
//   loader-state     -> manifest.json, manifest.imported.json, index, catalog, selection
//   loader-binary    -> dinput8.dll, plugins\*
//   package-paired   -> sound\Custom*.pck
//
// Nothing here writes, renames or deletes. It only reads metadata and opens
// archives through the injected reader.

const fs = require('node:fs');
const path = require('node:path');

const SHARED_BAKE = 'app-editor-BAKEME.cak';
const MUSIC_CAK = 'CustomMusic.cak';
const HIDE_TABLE = 'Hide/HideCtrlData.hidelink.jsfb';
const MUSIC_TABLES = new Set(['audio/musiclist.jsfb', 'audio/ringannouncer.jsfb']);
const LOADER_STATE_FILES = new Set([
  'manifest.json',
  'manifest.imported.json',
  'aurora-cak-index.txt',
  'aurora-mod-catalog.json',
  'mod-selection.json',
  'import-scan-report.json'
]);
const APP_GENERATED_RE = /^aurora-.*\.cak$/i;

const PROTECTED = new Set([
  'app-shared-bake',
  'app-music',
  'app-generated',
  'hide-required',
  'user-disabled',
  'unknown',
  'loader-state',
  'loader-binary',
  'package-paired'
]);

function lower(value) {
  return String(value || '').toLowerCase();
}

function readJson(file) {
  if (!file || !fs.existsSync(file)) return { present: false, valid: false, value: null, error: '' };
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 64 * 1024) {
      return { present: true, valid: false, value: null, error: 'not a regular file or larger than 64 KiB' };
    }
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { present: true, valid: false, value: null, error: 'not a JSON object' };
    }
    return { present: true, valid: true, value: parsed, error: '' };
  } catch (error) {
    return { present: true, valid: false, value: null, error: String(error.message || error) };
  }
}

function manifestOrder(file) {
  const read = readJson(file);
  if (!read.present) return { present: false, valid: false, order: [], error: '' };
  if (!read.valid || read.value.version !== 1 || !Array.isArray(read.value.cakOrder)) {
    return { present: true, valid: false, order: [], error: read.error || 'expected version 1 with a cakOrder array' };
  }
  return { present: true, valid: true, order: read.value.cakOrder.map(String), error: '' };
}

function selectionState(file) {
  const read = readJson(file);
  if (!read.present) return { present: false, valid: false, byName: new Map(), error: '' };
  if (!read.valid) return { present: true, valid: false, byName: new Map(), error: read.error };
  const value = read.value;
  const list = Array.isArray(value) ? value : (Array.isArray(value.mods) ? value.mods : (Array.isArray(value.entries) ? value.entries : []));
  const byName = new Map();
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const name = String(entry.name || entry.file || '').trim();
    if (!name || typeof entry.enabled !== 'boolean') continue;
    byName.set(lower(name), entry.enabled);
  }
  return { present: true, valid: true, byName, error: '' };
}

function contentsOf(session) {
  const paths = new Set();
  for (const file of (session && session.files) || []) {
    if (!file || !file.nameResolved || !file.name) continue;
    paths.add(lower(String(file.name).replace(/\\/g, '/')));
  }
  return {
    hideTable: paths.has(lower(HIDE_TABLE)),
    musicList: paths.has('audio/musiclist.jsfb'),
    ringAnnouncer: paths.has('audio/ringannouncer.jsfb'),
    sdbPaths: [...paths].filter((item) => /^sdb\/.+\.sdb$/.test(item)),
    textureTable: paths.has('_textures.tdb')
  };
}

function classifyName(name, input) {
  const value = input || {};
  const basename = String(name || '');
  const folded = lower(basename);
  const contents = value.contents || {};
  const manifest = value.manifest || {};
  const selectionEnabled = typeof value.selectionEnabled === 'boolean' ? value.selectionEnabled : null;

  if (value.regular === false || value.symlink === true) {
    return { ownership: 'unknown', protected: true, reason: 'Not a regular file or a link/reparse point.' };
  }
  if (contents.hideTable) {
    return { ownership: 'hide-required', protected: true, reason: 'Provides Hide/HideCtrlData.hidelink.jsfb; the active Hide CAK must never move.' };
  }
  if (folded === lower(SHARED_BAKE)) {
    return { ownership: 'app-shared-bake', protected: true, reason: 'The shared ModsGoHere bake; every bake replaces this same file.' };
  }
  if (folded === lower(MUSIC_CAK) || contents.musicList || contents.ringAnnouncer) {
    return { ownership: 'app-music', protected: true, reason: 'Audio Studio music CAK; keep it paired with sound\\Custom*.pck.' };
  }
  if (APP_GENERATED_RE.test(basename)) {
    return { ownership: 'app-generated', protected: true, reason: 'Aurora editor output name (aurora-*.cak); ask before touching it.' };
  }
  if (selectionEnabled === false) {
    return { ownership: 'user-disabled', protected: true, reason: 'Disabled in mod-selection.json; preserve the disabled state.' };
  }
  if (manifest.primary) {
    return { ownership: 'user-enabled', protected: false, reason: 'Listed in the owner primary manifest.json cakOrder.' };
  }
  if (manifest.imported) {
    return { ownership: 'imported', protected: false, reason: 'Listed in manifest.imported.json; an import candidate that preserves order.' };
  }
  if (manifest.primaryPresent || manifest.importedPresent) {
    return { ownership: 'user-disabled', protected: true, reason: 'Present on disk but absent from both manifests; treat as disabled.' };
  }
  return { ownership: 'third-party', protected: false, reason: 'Readable CAK not listed in either manifest.' };
}

function createModOwnershipClassifier(options = {}) {
  const openArchive = options.openArchive;
  const readDictionary = options.readDictionary;
  const log = typeof options.log === 'function' ? options.log : () => {};
  const inspect = typeof options.inspectArchive === 'function'
    ? options.inspectArchive
    : (filePath, dictionary) => openArchive(filePath, dictionary);

  function classifyFolder(gameRoot) {
    const root = path.resolve(String(gameRoot || ''));
    if (!root) throw new Error('Choose the WWE 2K26 game folder first.');
    const modsRoot = path.join(root, 'mods');
    if (!fs.existsSync(modsRoot) || !fs.statSync(modsRoot).isDirectory()) {
      throw new Error('The game has no mods folder.');
    }
    const primary = manifestOrder(path.join(modsRoot, 'manifest.json'));
    const imported = manifestOrder(path.join(modsRoot, 'manifest.imported.json'));
    const selection = selectionState(path.join(modsRoot, 'mod-selection.json'));
    const primaryByKey = new Map(primary.order.map((name, index) => [lower(name), index]));
    const importedByKey = new Map(imported.order.map((name, index) => [lower(name), index]));
    const dictionary = typeof readDictionary === 'function' ? readDictionary() : {};
    const files = [];
    const hideProviders = [];

    for (const entry of fs.readdirSync(modsRoot, { withFileTypes: true })) {
      const full = path.join(modsRoot, entry.name);
      const symlink = entry.isSymbolicLink();
      const regular = entry.isFile() && !symlink;
      const isCak = /\.cak$/i.test(entry.name);
      const base = {
        name: entry.name,
        path: full,
        regular,
        symlink,
        isCak,
        bytes: 0,
        mtimeMs: 0
      };
      try {
        const stat = fs.lstatSync(full);
        base.bytes = stat.size;
        base.mtimeMs = Math.round(stat.mtimeMs);
      } catch (_error) {
        base.regular = false;
      }

      if (!isCak) {
        if (regular && LOADER_STATE_FILES.has(lower(entry.name))) {
          files.push({ ...base, ownership: 'loader-state', protected: true, reason: 'Loader state; never move or rewrite as part of an import.' });
        } else if (regular && /\.(dll|ftrib|dlp)$/i.test(entry.name)) {
          files.push({ ...base, ownership: 'loader-binary', protected: true, reason: 'Loader binary; never move.' });
        } else {
          files.push({ ...base, ownership: 'unknown', protected: true, reason: 'Not a CAK; left untouched.' });
        }
        continue;
      }

      let contents = {};
      let readable = true;
      let readError = '';
      if (regular) {
        try {
          const session = inspect(full, dictionary);
          contents = contentsOf(session);
        } catch (error) {
          readable = false;
          readError = String(error.message || error).slice(0, 300);
          log('classifier: could not open ' + entry.name + ' (' + readError + ')');
        }
      }
      const key = lower(entry.name);
      const manifest = {
        primary: primaryByKey.has(key),
        primaryOrder: primaryByKey.has(key) ? primaryByKey.get(key) : null,
        imported: importedByKey.has(key),
        importedOrder: importedByKey.has(key) ? importedByKey.get(key) : null,
        primaryPresent: primary.present,
        importedPresent: imported.present
      };
      const selectionEnabled = selection.byName.has(key) ? selection.byName.get(key) : null;
      const result = readable
        ? classifyName(entry.name, { contents, manifest, selectionEnabled, regular, symlink })
        : { ownership: 'unknown', protected: true, reason: 'The archive could not be opened: ' + readError };
      const file = { ...base, contents, manifest, selectionEnabled, ...result, readable };
      files.push(file);
      if (contents.hideTable) hideProviders.push(entry.name);
    }

    // sound\Custom*.pck: paired with a music CAK; never moved with it.
    const soundRoot = path.join(root, 'sound');
    const packages = [];
    if (fs.existsSync(soundRoot) && fs.statSync(soundRoot).isDirectory()) {
      for (const entry of fs.readdirSync(soundRoot, { withFileTypes: true })) {
        if (!entry.isFile() || entry.isSymbolicLink()) continue;
        if (!/^custom.*\.pck$/i.test(entry.name)) continue;
        packages.push({
          name: entry.name,
          path: path.join(soundRoot, entry.name),
          ownership: 'package-paired',
          protected: true,
          reason: 'Sound package paired with a music CAK; keep it in sound\\ and packageOrder.'
        });
      }
    }

    const counts = {};
    for (const file of files) counts[file.ownership] = (counts[file.ownership] || 0) + 1;

    // Loader-owned files live outside mods. They are never backup/import input,
    // but the inventory names them so a future "move everything" step cannot
    // mistake them for mod payload.
    const loaderFiles = [];
    for (const name of ['dinput8.dll', 'DataCtrlLink.log']) {
      const file = path.join(root, name);
      if (fs.existsSync(file) && fs.statSync(file).isFile()) {
        loaderFiles.push({ name, path: file, ownership: 'loader-binary', protected: true, reason: 'Loader-owned file in the game root; never move or copy as a mod.' });
      }
    }
    const pluginsRoot = path.join(root, 'plugins');
    if (fs.existsSync(pluginsRoot) && fs.statSync(pluginsRoot).isDirectory()) {
      for (const entry of fs.readdirSync(pluginsRoot, { withFileTypes: true })) {
        if (!entry.isFile() || entry.isSymbolicLink()) continue;
        loaderFiles.push({
          name: 'plugins/' + entry.name,
          path: path.join(pluginsRoot, entry.name),
          ownership: 'loader-binary',
          protected: true,
          reason: 'Loader/plugin file; never move or copy as a mod.'
        });
      }
    }

    const protectedFiles = files.filter((file) => file.protected);
    return {
      gameRoot: root,
      modsRoot,
      primary: { present: primary.present, valid: primary.valid, order: primary.order, error: primary.error },
      imported: { present: imported.present, valid: imported.valid, order: imported.order, error: imported.error },
      selection: { present: selection.present, valid: selection.valid, error: selection.error },
      files,
      packages,
      loaderFiles,
      hideProviders,
      counts,
      protectedCount: protectedFiles.length,
      protected: protectedFiles.map((file) => ({ name: file.name, ownership: file.ownership, reason: file.reason }))
    };
  }

  return { classifyFolder, classifyName, SHARED_BAKE, MUSIC_CAK, HIDE_TABLE };
}

module.exports = {
  createModOwnershipClassifier,
  classifyName,
  contentsOf,
  manifestOrder,
  selectionState,
  PROTECTED,
  SHARED_BAKE,
  MUSIC_CAK,
  HIDE_TABLE,
  LOADER_STATE_FILES
};
