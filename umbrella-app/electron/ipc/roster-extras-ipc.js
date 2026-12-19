'use strict';
// IPC module owned by the roster/attire editor work.
//
// The active project comes from the main process (the same state the main roster editor
// uses), never from the renderer, so a compromised page cannot redirect a destructive
// write into an arbitrary folder. The add-attire flow still reads the shared SDB setting
// from the same user-data config the main process uses.
const nodePath = require('node:path');
const { createRosterEditorService } = require('../services/roster-editor-service');
const { createSharedSdbService } = require('../services/shared-sdb-service');

module.exports = {
  register(handleIpc, helpers) {
    if (typeof handleIpc !== 'function') throw new Error('roster-extras IPC requires a handleIpc function.');
    const { app, fs, bundledToolPath, getRosterProjectRoot } = helpers || {};
    if (!app || !fs || typeof bundledToolPath !== 'function' || typeof getRosterProjectRoot !== 'function') {
      throw new Error('roster-extras IPC requires app, fs, bundledToolPath and getRosterProjectRoot helpers.');
    }
    const appRoot = nodePath.join(__dirname, '..', '..', 'app');

    function sharedSdbService() {
      return createSharedSdbService({ userDataDir: app.getPath('userData') });
    }

    let serviceCache = null;
    function rosterService() {
      if (!serviceCache) {
        serviceCache = createRosterEditorService({
          appRoot,
          bundledToolPath,
          sharedSdbService: sharedSdbService()
        });
      }
      return serviceCache;
    }

    // The folder is read from main-process state. A renderer-supplied path is ignored.
    function projectFolder(action) {
      const folder = String(getRosterProjectRoot() || '').trim();
      if (!folder) throw new Error(`Choose a project folder in the roster editor before ${action}.`);
      const resolved = nodePath.resolve(folder);
      if (!fs.existsSync(resolved)) throw new Error('The active project folder no longer exists.');
      const stat = fs.lstatSync(resolved);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('The active project folder must be a regular directory, not a link.');
      return resolved;
    }

    // Optional copy mode: work on a duplicate of the project so the original tables are
    // never touched, then report where the copy lives.
    function operatingRoot(input, action) {
      const root = projectFolder(action);
      if (!input || input.copyProject !== true) return { root, copyRoot: null };
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const copyRoot = `${root}-copy-${stamp}`;
      if (fs.existsSync(copyRoot)) throw new Error('A project copy with that name already exists. Try again.');
      fs.cpSync(root, copyRoot, { recursive: true });
      return { root: copyRoot, copyRoot };
    }

    handleIpc('desktop:roster-extras-assign-wrestler-slot', (_event, payload) => {
      const input = payload || {};
      const target = operatingRoot(input, 'assigning a wrestler slot');
      return { ...rosterService().assignWrestlerSlot(target.root, input), copyRoot: target.copyRoot };
    });

    handleIpc('desktop:roster-extras-duplicate-attire', (_event, payload) => {
      const input = payload || {};
      const target = operatingRoot(input, 'duplicating an attire');
      return { ...rosterService().duplicateAttire(target.root, input), copyRoot: target.copyRoot };
    });

    handleIpc('desktop:roster-extras-remove-attire', (_event, payload) => {
      const input = payload || {};
      const target = operatingRoot(input, 'removing an attire');
      return { ...rosterService().removeAttire(target.root, input), copyRoot: target.copyRoot };
    });

    handleIpc('desktop:roster-extras-delete-wrestler-slot', (_event, payload) => {
      const input = payload || {};
      const target = operatingRoot(input, 'deleting a wrestler slot');
      return { ...rosterService().deleteWrestlerSlot(target.root, input), copyRoot: target.copyRoot };
    });
  }
};
