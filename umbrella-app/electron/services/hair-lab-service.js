'use strict';

// Hair Lab service. Wraps the bundled Hair Lab core so the renderer never
// touches the file system directly. The core is self-contained under
// app/tools/entry-studio/tools/hair-lab.

const fs = require('fs');
const path = require('path');

const CONFIG_FILE = 'hair-lab-config.json';
const DEFAULT_SETTINGS = {
  radiusScale: 1.1,
  marginCm: 0.5,
  iterations: 3,
  mesh: true,
  meshMarginCm: 0.5,
  friction: 0.2,
};

function createHairLabService({ userDataDir, bundledToolPath, core } = {}) {
  let loaded = core || null;

  function loadCore() {
    if (loaded) return loaded;
    const candidates = [];
    if (typeof bundledToolPath === 'function') {
      const bundled = bundledToolPath('entry-studio', 'tools', 'hair-lab', 'core.js');
      if (bundled) candidates.push(bundled);
    }
    candidates.push(path.join(__dirname, '..', '..', 'app', 'tools', 'entry-studio', 'tools', 'hair-lab', 'core.js'));
    const found = candidates.find((candidate) => fs.existsSync(candidate));
    if (!found) throw new Error('Hair Lab core is missing from this build.');
    loaded = require(found);
    return loaded;
  }

  function configPath() {
    if (!userDataDir) return null;
    return path.join(userDataDir, CONFIG_FILE);
  }

  function readConfig() {
    const file = configPath();
    let stored = {};
    if (file) {
      try {
        stored = JSON.parse(fs.readFileSync(file, 'utf8')) || {};
      } catch (_error) {
        stored = {};
      }
    }
    return {
      root: typeof stored.root === 'string' ? stored.root : '',
      settings: { ...DEFAULT_SETTINGS, ...(stored.settings || {}) },
      overrides: stored.overrides && typeof stored.overrides === 'object' ? stored.overrides : {},
    };
  }

  function saveConfig(patch = {}) {
    const file = configPath();
    if (!file) return readConfig();
    const current = readConfig();
    const next = {
      ...current,
      ...patch,
      settings: { ...current.settings, ...(patch.settings || {}) },
      overrides: patch.overrides && typeof patch.overrides === 'object' ? patch.overrides : current.overrides,
    };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(next, null, 2));
    return next;
  }

  async function scan(folder) {
    const result = await loadCore().scanFolder(folder);
    saveConfig({ root: result.root });
    return result;
  }

  async function apply(payload = {}) {
    const root = String(payload.root || '');
    const ids = Array.isArray(payload.ids) ? payload.ids : [];
    if (!root) throw new Error('Scan a Characters folder before applying.');
    if (!ids.length) throw new Error('Select at least one hair YCL.');
    const result = await loadCore().applyBatch(
      root,
      ids,
      payload.settings || {},
      payload.overrides || {},
      { dryRun: Boolean(payload.dryRun) },
    );
    if (!result.dryRun) {
      saveConfig({ overrides: payload.overrides || {}, settings: payload.settings || {} });
    }
    return result;
  }

  async function exportProfiles(payload = {}) {
    const root = String(payload.root || '');
    const ids = Array.isArray(payload.ids) ? payload.ids : [];
    const outputDir = String(payload.outputDir || '');
    if (!root) throw new Error('Scan a Characters folder before exporting.');
    if (!ids.length) throw new Error('Select at least one hair YCL.');
    if (!outputDir) throw new Error('Choose a folder for the Blender profiles.');
    return await loadCore().exportProfiles(
      root,
      ids,
      payload.settings || {},
      payload.overrides || {},
      outputDir,
    );
  }

  return {
    getConfig: readConfig,
    saveConfig,
    scan,
    apply,
    exportProfiles,
    defaults: DEFAULT_SETTINGS,
  };
}

module.exports = { createHairLabService, DEFAULT_SETTINGS };
