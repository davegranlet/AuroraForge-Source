'use strict';
// IPC module owned by the JSFB structural-writer work. Keep every handler for that feature
// in this file so parallel work cannot collide in electron/main.js.
const { createJsfbEditorService } = require('../services/jsfb-editor-service');

let serviceCache = null;

module.exports = {
  register(handleIpc, helpers) {
    const { dialog, path } = helpers;
    const appRoot = path.join(__dirname, '..', '..', 'app');

    function service() {
      if (!serviceCache) {
        serviceCache = createJsfbEditorService({ appRoot, bundledToolPath: helpers.bundledToolPath });
      }
      return serviceCache;
    }

    async function chooseOutput(file, provided, suffix) {
      if (provided) return provided;
      const source = path.resolve(String(file || ''));
      const base = path.basename(source, path.extname(source));
      const result = await dialog.showSaveDialog({
        title: 'Save the duplicated JSFB copy',
        defaultPath: path.join(path.dirname(source), base + '-' + suffix + '.jsfb'),
        filters: [{ name: 'JSFB table', extensions: ['jsfb'] }]
      });
      if (result.canceled || !result.filePath) return '';
      return result.filePath;
    }

    handleIpc('desktop:jsfb-structure-targets', (_event, payload) => {
      const file = payload && payload.file;
      if (!file) throw new Error('Open a JSFB file before listing duplicate targets.');
      return { ok: true, targets: service().listDuplicateTargets(file) };
    });

    handleIpc('desktop:jsfb-structure-duplicate-record', async (_event, payload) => {
      const source = payload && payload.file;
      if (!source) throw new Error('Open a JSFB file before duplicating a record.');
      const output = await chooseOutput(source, payload && payload.output, 'duplicated');
      if (!output) return { ok: false, canceled: true };
      const report = service().duplicateRecord(source, output, payload || {});
      return { ok: true, ...report };
    });

    handleIpc('desktop:jsfb-structure-duplicate-struct', async (_event, payload) => {
      const source = payload && payload.file;
      if (!source) throw new Error('Open a JSFB file before duplicating a struct entry.');
      const output = await chooseOutput(source, payload && payload.output, 'duplicated');
      if (!output) return { ok: false, canceled: true };
      const report = service().duplicateStructRecord(source, output, payload || {});
      return { ok: true, ...report };
    });
  }
};
