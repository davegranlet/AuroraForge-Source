'use strict';
// IPC for the cutscene editor. Reads are free; every write targets a new file
// chosen through a system dialog.
const { createCutsceneService } = require('../services/cutscene-service');

let serviceCache = null;

module.exports = {
  register(handleIpc, helpers) {
    const { dialog, path } = helpers;
    const appRoot = path.join(__dirname, '..', '..', 'app');

    function service() {
      if (!serviceCache) {
        serviceCache = createCutsceneService({
          appRoot,
          bundledToolPath: helpers.bundledToolPath,
          getModsRoot: helpers.getModsRoot || helpers.modsDefaultPath
        });
      }
      return serviceCache;
    }

    handleIpc('desktop:cutscene-inspect', (_event, payload) => service().inspect(payload || {}));

    handleIpc('desktop:cutscene-choose-root', async () => {
      const result = await dialog.showOpenDialog({
        title: 'Choose the folder that contains Cutscene/CutsceneNoRegistry.jsfb',
        properties: ['openDirectory']
      });
      if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
      return { ok: true, root: result.filePaths[0] };
    });

    async function save(title, defaultPath) {
      const result = await dialog.showSaveDialog({ title, defaultPath, filters: [{ name: 'JSFB table', extensions: ['jsfb'] }] });
      if (result.canceled || !result.filePath) return '';
      return result.filePath;
    }

    handleIpc('desktop:cutscene-write-field', async (_event, payload) => {
      const request = payload || {};
      if (!request.root || !request.tableFile) throw new Error('Load a cutscene folder and select a field first.');
      const source = path.resolve(request.root, ...String(request.tableFile).split('/'));
      const base = path.basename(source, path.extname(source));
      const output = await save('Save the edited cutscene table copy', path.join(path.dirname(source), base + '-edited.jsfb'));
      if (!output) return { ok: false, canceled: true };
      return service().writeField({ ...request, output });
    });

    handleIpc('desktop:cutscene-append-registry', async (_event, payload) => {
      const request = payload || {};
      if (!request.root) throw new Error('Load a cutscene folder before appending a row.');
      const output = await save('Save the new CutsceneNoRegistry table', path.join(request.root, 'Cutscene', 'CutsceneNoRegistry-new.jsfb'));
      if (!output) return { ok: false, canceled: true };
      return service().appendRegistry({ ...request, output });
    });

    handleIpc('desktop:cutscene-duplicate-row', async (_event, payload) => {
      const request = payload || {};
      if (!request.root || !request.tableFile) throw new Error('Select a cast or fallback row first.');
      const source = path.resolve(request.root, ...String(request.tableFile).split('/'));
      const base = path.basename(source, path.extname(source));
      const output = await save('Save the duplicated cutscene list copy', path.join(path.dirname(source), base + '-duplicated.jsfb'));
      if (!output) return { ok: false, canceled: true };
      return service().duplicateRow({ ...request, output });
    });
  }
};
