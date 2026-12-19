'use strict';
// IPC for the roster registration tables (LocationsData, RefereeSelect).
const { createRosterTablesService } = require('../services/roster-tables-service');

let serviceCache = null;

module.exports = {
  register(handleIpc, helpers) {
    const { dialog, path } = helpers;
    const appRoot = path.join(__dirname, '..', '..', 'app');

    function service() {
      if (!serviceCache) {
        serviceCache = createRosterTablesService({
          appRoot,
          bundledToolPath: helpers.bundledToolPath,
          getModsRoot: helpers.getModsRoot || helpers.modsDefaultPath
        });
      }
      return serviceCache;
    }

    handleIpc('desktop:roster-tables-choose-root', async () => {
      const result = await dialog.showOpenDialog({
        title: 'Choose the folder that contains Roster/LocationsData.jsfb',
        properties: ['openDirectory']
      });
      if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
      return { ok: true, root: result.filePaths[0] };
    });

    handleIpc('desktop:roster-tables-inspect', (_event, payload) => service().inspectRosterTables(payload || {}));

    handleIpc('desktop:roster-tables-write-field', async (_event, payload) => {
      const request = payload || {};
      if (!request.root || !request.tableFile) throw new Error('Load the roster tables and select a field first.');
      const source = path.resolve(request.root, ...String(request.tableFile).split('/'));
      const base = path.basename(source, path.extname(source));
      const saved = await dialog.showSaveDialog({
        title: 'Save the edited roster table copy',
        defaultPath: path.join(path.dirname(source), base + '-edited.jsfb'),
        filters: [{ name: 'JSFB table', extensions: ['jsfb'] }]
      });
      if (saved.canceled || !saved.filePath) return { ok: false, canceled: true };
      return service().writeRosterField({ ...request, output: saved.filePath });
    });

    handleIpc('desktop:roster-tables-duplicate-row', async (_event, payload) => {
      const request = payload || {};
      if (!request.root || !request.tableFile) throw new Error('Load the roster tables and select a row first.');
      const source = path.resolve(request.root, ...String(request.tableFile).split('/'));
      const base = path.basename(source, path.extname(source));
      const saved = await dialog.showSaveDialog({
        title: 'Save the duplicated roster table copy',
        defaultPath: path.join(path.dirname(source), base + '-duplicated.jsfb'),
        filters: [{ name: 'JSFB table', extensions: ['jsfb'] }]
      });
      if (saved.canceled || !saved.filePath) return { ok: false, canceled: true };
      return service().duplicateRosterRow({ ...request, output: saved.filePath });
    });
  }
};
