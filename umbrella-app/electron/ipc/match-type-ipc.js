'use strict';
// IPC for the match-type catalogue. Read-only tables; the only write is an
// explicit report the user saves through a system dialog.
const { createMatchTypeService } = require('../services/match-type-service');

let serviceCache = null;

module.exports = {
  register(handleIpc, helpers) {
    const { dialog, path, fs } = helpers;
    const appRoot = path.join(__dirname, '..', '..', 'app');

    function service() {
      if (!serviceCache) {
        serviceCache = createMatchTypeService({
          appRoot,
          bundledToolPath: helpers.bundledToolPath,
          getModsRoot: helpers.getModsRoot || helpers.modsDefaultPath
        });
      }
      return serviceCache;
    }

    handleIpc('desktop:match-type-inspect', (_event, payload) => service().inspect(payload || {}));

    handleIpc('desktop:match-type-choose-root', async () => {
      const result = await dialog.showOpenDialog({
        title: 'Choose the folder that contains MatchCreator and Rules',
        properties: ['openDirectory']
      });
      if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
      return { ok: true, root: result.filePaths[0] };
    });

    handleIpc('desktop:match-type-write-field', async (_event, payload) => {
      const request = payload || {};
      if (!request.root) throw new Error('Load a match-type folder before editing a field.');
      if (!request.tableFile) throw new Error('Choose the table that holds the field.');
      const source = path.resolve(request.root, ...String(request.tableFile).split('/'));
      const base = path.basename(source, path.extname(source));
      const saved = await dialog.showSaveDialog({
        title: 'Save the edited match-type table copy',
        defaultPath: path.join(path.dirname(source), base + '-edited.jsfb'),
        filters: [{ name: 'JSFB table', extensions: ['jsfb'] }]
      });
      if (saved.canceled || !saved.filePath) return { ok: false, canceled: true };
      return service().writeField({ ...request, output: saved.filePath });
    });

    handleIpc('desktop:match-type-append', async (_event, payload) => {
      const request = payload || {};
      if (!request.root) throw new Error('Load a match-type folder before adding a match type.');
      const picked = await dialog.showOpenDialog({
        title: 'Choose an empty output folder for the new match type',
        properties: ['openDirectory', 'createDirectory']
      });
      if (picked.canceled || !picked.filePaths.length) return { ok: false, canceled: true };
      return service().appendMatchType({ ...request, outputDir: picked.filePaths[0] });
    });

    handleIpc('desktop:match-type-export', async (_event, payload) => {
      const report = service().inspect(payload || {});
      const saved = await dialog.showSaveDialog({
        title: 'Save the match-type catalogue report',
        filters: [{ name: 'JSON report', extensions: ['json'] }]
      });
      if (saved.canceled || !saved.filePath) return { ok: false, canceled: true };
      const output = path.resolve(saved.filePath);
      if (fs.existsSync(output)) throw new Error('Refusing to overwrite an existing report.');
      fs.writeFileSync(output, JSON.stringify(report, null, 1), { encoding: 'utf8', flag: 'wx' });
      return { ok: true, output, matchTypes: report.matchTypes.length };
    });
  }
};
