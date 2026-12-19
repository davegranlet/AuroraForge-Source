'use strict';
// Aurora Forge - one workspace, not a project tree.
//
// The app used to ask for a "project" folder that contained ModsGoHere. Users found
// that confusing: the only folder that matters is the one the game loads mods from.
// This service owns that single choice, remembers it, and derives everything else
// (backup location, reports) from it.
//
// Ground rules:
//   * One configured ModsGoHere root for the whole app.
//   * Backups live beside it, never inside it, because ModsGoHere must mirror only
//     the paths the game loads.
//   * The chosen folder is validated (exists, real directory, not a link).
//   * Legacy project folders are still accepted: a project containing ModsGoHere is
//     adopted by pointing at the nested folder.

const fs = require('fs');
const path = require('path');

const SCHEMA = 'auroraforge-mods-workspace/v1';
const CONFIG_NAME = 'mods-workspace.json';
const BACKUP_FOLDER_NAME = 'AuroraForge-Backups';

function createModsWorkspaceService(options = {}) {
  const userDataPath = options.userDataPath;
  if (!userDataPath) throw new Error('mods-workspace: userDataPath is required');
  const documentsPath = options.documentsPath || userDataPath;
  const log = options.log || (() => {});
  const configPath = path.join(userDataPath, CONFIG_NAME);

  function defaultModsRoot() {
    return path.join(documentsPath, 'AuroraForge NT100', 'ModsGoHere');
  }

  function readConfig() {
    try {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (!parsed || parsed.schema !== SCHEMA || typeof parsed.modsGoHere !== 'string') return null;
      return parsed;
    } catch (_error) {
      return null;
    }
  }

  function isRealDirectory(candidate) {
    try {
      const stat = fs.lstatSync(candidate);
      return stat.isDirectory() && !stat.isSymbolicLink();
    } catch (_error) {
      return false;
    }
  }

  function countFiles(root, limit = 20000) {
    let count = 0;
    let caks = 0;
    const queue = [root];
    while (queue.length && count < limit) {
      const current = queue.shift();
      let entries;
      try {
        entries = fs.readdirSync(current, { withFileTypes: true });
      } catch (_error) {
        continue;
      }
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          queue.push(full);
          continue;
        }
        count += 1;
        if (/\.cak$/i.test(entry.name)) caks += 1;
      }
    }
    return { files: count, caks };
  }

  function backupsRootFor(modsGoHere) {
    return path.join(path.dirname(modsGoHere), BACKUP_FOLDER_NAME);
  }

  // Accept the ModsGoHere folder itself, a legacy project folder that contains one,
  // or any chosen folder to use directly as the payload root.
  function normalizeRoot(selectedPath) {
    const selected = path.resolve(String(selectedPath || ''));
    if (!selected) throw new Error('Choose a folder for your mods.');
    if (!isRealDirectory(selected)) throw new Error('That folder does not exist, or it is a link. Choose a real folder.');

    if (path.basename(selected).toLowerCase() === 'modsgohere') return selected;

    const nested = path.join(selected, 'ModsGoHere');
    if (isRealDirectory(nested)) return nested;

    return selected;
  }

  function setRoot(selectedPath) {
    const modsGoHere = normalizeRoot(selectedPath);
    const record = {
      schema: SCHEMA,
      modsGoHere,
      backupsRoot: backupsRootFor(modsGoHere),
      configuredAt: new Date().toISOString()
    };
    fs.mkdirSync(userDataPath, { recursive: true });
    const temporary = `${configPath}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(record, null, 2) + '\n', 'utf8');
    fs.renameSync(temporary, configPath);
    log('mods-workspace: using ' + modsGoHere);
    return getState();
  }

  function getState() {
    const config = readConfig();
    const defaultRoot = defaultModsRoot();
    if (!config) {
      return {
        configured: false,
        modsGoHere: null,
        backupsRoot: null,
        defaultRoot,
        defaultExists: isRealDirectory(defaultRoot),
        exists: false,
        files: 0,
        caks: 0
      };
    }
    const exists = isRealDirectory(config.modsGoHere);
    const counts = exists ? countFiles(config.modsGoHere) : { files: 0, caks: 0 };
    return {
      configured: true,
      modsGoHere: config.modsGoHere,
      // The parent folder is the legacy "workspace" root that older services expect.
      workspaceRoot: path.dirname(config.modsGoHere),
      backupsRoot: config.backupsRoot || backupsRootFor(config.modsGoHere),
      defaultRoot,
      defaultExists: isRealDirectory(defaultRoot),
      configuredAt: config.configuredAt || null,
      exists,
      files: counts.files,
      caks: counts.caks
    };
  }

  function requireRoot() {
    const state = getState();
    if (!state.configured) throw new Error('Choose your mods folder in Setup first. Everything the app writes goes there.');
    if (!state.exists) throw new Error('Your mods folder is missing: ' + state.modsGoHere + '. Choose it again in Setup.');
    return state;
  }

  function ensure() {
    const state = getState();
    if (!state.configured) {
      fs.mkdirSync(defaultModsRoot(), { recursive: true });
      const configured = setRoot(defaultModsRoot());
      fs.mkdirSync(configured.backupsRoot, { recursive: true });
      return getState();
    }
    fs.mkdirSync(state.modsGoHere, { recursive: true });
    fs.mkdirSync(state.backupsRoot, { recursive: true });
    return getState();
  }

  return { configPath, defaultModsRoot, getState, setRoot, requireRoot, ensure, normalizeRoot };
}

module.exports = { createModsWorkspaceService, SCHEMA, CONFIG_NAME, BACKUP_FOLDER_NAME };
