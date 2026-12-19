'use strict';
// IPC for the audio tables owned by the Audio Studio.
const { createAudioTablesService } = require('../services/audio-tables-service');

let serviceCache = null;

module.exports = {
  register(handleIpc, helpers) {
    const { dialog, path } = helpers;
    const appRoot = path.join(__dirname, '..', '..', 'app');

    function service() {
      if (!serviceCache) {
        serviceCache = createAudioTablesService({
          appRoot,
          bundledToolPath: helpers.bundledToolPath,
          getModsRoot: helpers.getModsRoot || helpers.modsDefaultPath
        });
      }
      return serviceCache;
    }

    handleIpc('desktop:audio-tables-choose-root', async () => {
      const result = await dialog.showOpenDialog({
        title: 'Choose the folder that contains Audio/MusicList.jsfb',
        properties: ['openDirectory']
      });
      if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
      return { ok: true, root: result.filePaths[0] };
    });

    handleIpc('desktop:audio-tables-inspect', (_event, payload) => service().inspectAudioTables(payload || {}));

    handleIpc('desktop:audio-tables-write-field', async (_event, payload) => {
      const request = payload || {};
      if (!request.root || !request.tableFile) throw new Error('Load the audio tables and select a field first.');
      const source = path.resolve(request.root, ...String(request.tableFile).split('/'));
      const base = path.basename(source, path.extname(source));
      const saved = await dialog.showSaveDialog({
        title: 'Save the edited audio table copy',
        defaultPath: path.join(path.dirname(source), base + '-edited.jsfb'),
        filters: [{ name: 'JSFB table', extensions: ['jsfb'] }]
      });
      if (saved.canceled || !saved.filePath) return { ok: false, canceled: true };
      return service().writeAudioField({ ...request, output: saved.filePath });
    });

    handleIpc('desktop:audio-tables-duplicate-row', async (_event, payload) => {
      const request = payload || {};
      if (!request.root || !request.tableFile) throw new Error('Load the audio tables and select a row first.');
      const source = path.resolve(request.root, ...String(request.tableFile).split('/'));
      const base = path.basename(source, path.extname(source));
      const saved = await dialog.showSaveDialog({
        title: 'Save the duplicated audio table copy',
        defaultPath: path.join(path.dirname(source), base + '-duplicated.jsfb'),
        filters: [{ name: 'JSFB table', extensions: ['jsfb'] }]
      });
      if (saved.canceled || !saved.filePath) return { ok: false, canceled: true };
      return service().duplicateAudioRow({ ...request, output: saved.filePath });
    });
  }
};
