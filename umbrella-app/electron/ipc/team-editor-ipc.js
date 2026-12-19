'use strict';

// IPC module owned by the team/stable editor work.
// Channels: desktop:team-editor-open, -inspect, -create, -members, -rename,
// -delete, -sdb-open.

const path = require('path');
const { createTeamEditorService } = require('../services/team-editor-service');

let serviceCache = null;

function service(bundledToolPath) {
  if (!serviceCache) {
    serviceCache = createTeamEditorService({
      appRoot: path.join(__dirname, '..', '..', 'app'),
      bundledToolPath
    });
  }
  return serviceCache;
}

function requireJsbf(candidate) {
  const raw = String(candidate || '').trim();
  if (!raw) throw new Error('Open a TeamsTable.jsfb file first.');
  return path.resolve(raw);
}

function inspectPayload(payload) {
  if (typeof payload === 'string') return { file: payload, engSdb: '' };
  const input = payload || {};
  return { file: input.file, engSdb: input.engSdb };
}

module.exports = {
  register(handleIpc, helpers) {
    const { dialog, bundledToolPath } = helpers;
    const defaultFolder = () => (typeof helpers.modsDefaultPath === 'function' ? helpers.modsDefaultPath() : undefined);
    const api = () => service(bundledToolPath);

    // The shared-SDB setting is the same one the roster/audio editors use, but
    // the page may also pass an explicit ENG.sdb chosen for this session.
    function sharedEngSdb() {
      try {
        if (typeof helpers.app !== 'object' || !helpers.app || typeof helpers.app.getPath !== 'function') return '';
        const { createSharedSdbService } = require('../services/shared-sdb-service');
        return createSharedSdbService({ userDataDir: helpers.app.getPath('userData') }).getEngSdbPath({ required: false });
      } catch (_error) {
        return '';
      }
    }

    function engSdbFor(input) {
      const supplied = String((input && input.engSdb) || '').trim();
      if (supplied) return path.resolve(supplied);
      const shared = String(sharedEngSdb() || '').trim();
      if (shared) return shared;
      throw new Error('Choose the matching Sdb/ENG.sdb. Team names are ENG.sdb string ids, so the editor cannot read or rename a team without that file.');
    }

    handleIpc('desktop:team-editor-open', async () => {
      const result = await dialog.showOpenDialog({
        title: 'Open Stable/TeamsTable.jsfb',
        defaultPath: defaultFolder(),
        properties: ['openFile'],
        filters: [{ name: 'Team tables', extensions: ['jsfb'] }, { name: 'All files', extensions: ['*'] }]
      });
      if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
      const file = result.filePaths[0];
      return { ok: true, file, inspection: api().inspect(file) };
    });

    handleIpc('desktop:team-editor-sdb-open', async () => {
      const result = await dialog.showOpenDialog({
        title: 'Open the matching Sdb/ENG.sdb',
        defaultPath: defaultFolder(),
        properties: ['openFile'],
        filters: [{ name: 'English SDB', extensions: ['sdb'] }, { name: 'All files', extensions: ['*'] }]
      });
      if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
      return { ok: true, file: result.filePaths[0] };
    });

    handleIpc('desktop:team-editor-inspect', (_event, payload) => {
      const input = inspectPayload(payload);
      const target = requireJsbf(input.file);
      const engSdb = String(input.engSdb || '').trim();
      return { ok: true, file: target, inspection: api().inspect(target, engSdb ? { engSdb } : {}) };
    });

    handleIpc('desktop:team-editor-create', async (_event, payload) => {
      const input = payload || {};
      const file = requireJsbf(input.file);
      const base = path.basename(file, path.extname(file));
      const suffix = Number.isInteger(Number(input.newTeamId)) ? `-team-${Number(input.newTeamId)}` : '-team';
      const result = await dialog.showSaveDialog({
        title: 'Save the cloned team table as a new file',
        defaultPath: path.join(path.dirname(file), `${base}${suffix}.jsfb`),
        filters: [{ name: 'Team tables', extensions: ['jsfb'] }]
      });
      if (result.canceled || !result.filePath) return { ok: false, canceled: true };
      const written = api().createTeam({ ...input, file, output: result.filePath });
      return { ok: true, ...written, inspection: api().inspect(written.output, { engSdb: input.engSdb }) };
    });

    handleIpc('desktop:team-editor-members', async (_event, payload) => {
      const input = payload || {};
      const file = requireJsbf(input.file);
      const base = path.basename(file, path.extname(file));
      const suffix = Number.isInteger(Number(input.teamId)) ? `-team-${Number(input.teamId)}` : '-team';
      const result = await dialog.showSaveDialog({
        title: 'Save the team table with the member change as a new file',
        defaultPath: path.join(path.dirname(file), `${base}${suffix}-members.jsfb`),
        filters: [{ name: 'Team tables', extensions: ['jsfb'] }]
      });
      if (result.canceled || !result.filePath) return { ok: false, canceled: true };
      const written = api().changeMembers({ ...input, file, output: result.filePath });
      return { ok: true, ...written, inspection: api().inspect(written.output, { engSdb: input.engSdb }) };
    });

    handleIpc('desktop:team-editor-rename', async (_event, payload) => {
      const input = payload || {};
      const file = requireJsbf(input.file);
      const base = path.basename(file, path.extname(file));
      const suffix = Number.isInteger(Number(input.teamId)) ? `-team-${Number(input.teamId)}` : '-team';
      const result = await dialog.showSaveDialog({
        title: 'Save the renamed team table as a new file',
        defaultPath: path.join(path.dirname(file), `${base}${suffix}-renamed.jsfb`),
        filters: [{ name: 'Team tables', extensions: ['jsfb'] }]
      });
      if (result.canceled || !result.filePath) return { ok: false, canceled: true };
      const engSdb = engSdbFor(input);
      const written = api().renameTeam({ ...input, file, engSdb, output: result.filePath });
      return { ok: true, ...written, inspection: api().inspect(written.output, { engSdb }) };
    });

    handleIpc('desktop:team-editor-delete', async (_event, payload) => {
      const input = payload || {};
      const file = requireJsbf(input.file);
      const base = path.basename(file, path.extname(file));
      const suffix = Number.isInteger(Number(input.teamId)) ? `-team-${Number(input.teamId)}` : '-team';
      const result = await dialog.showSaveDialog({
        title: 'Save the team table without the deleted team as a new file',
        defaultPath: path.join(path.dirname(file), `${base}${suffix}-deleted.jsfb`),
        filters: [{ name: 'Team tables', extensions: ['jsfb'] }]
      });
      if (result.canceled || !result.filePath) return { ok: false, canceled: true };
      const written = api().deleteTeam({ ...input, file, output: result.filePath });
      return { ok: true, ...written, inspection: api().inspect(written.output, { engSdb: input.engSdb }) };
    });
    handleIpc('desktop:team-editor-stable-choose-root', async () => {
      const result = await dialog.showOpenDialog({
        title: 'Choose the folder that contains Stable/StableAnnounceStrings.jsfb',
        properties: ['openDirectory']
      });
      if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
      return { ok: true, root: result.filePaths[0] };
    });

    handleIpc('desktop:team-editor-stable-inspect', (_event, payload) => api().inspectStableTables(payload || {}));

    handleIpc('desktop:team-editor-stable-write-field', async (_event, payload) => {
      const request = payload || {};
      if (!request.root || !request.tableFile) throw new Error('Load the stable tables and select a field first.');
      const source = path.resolve(request.root, ...String(request.tableFile).split('/'));
      const base = path.basename(source, path.extname(source));
      const saved = await dialog.showSaveDialog({
        title: 'Save the edited stable table copy',
        defaultPath: path.join(path.dirname(source), base + '-edited.jsfb'),
        filters: [{ name: 'JSFB table', extensions: ['jsfb'] }]
      });
      if (saved.canceled || !saved.filePath) return { ok: false, canceled: true };
      return api().writeStableField({ ...request, output: saved.filePath });
    });

    handleIpc('desktop:team-editor-stable-duplicate-row', async (_event, payload) => {
      const request = payload || {};
      if (!request.root || !request.tableFile) throw new Error('Load the stable tables and select a row first.');
      const source = path.resolve(request.root, ...String(request.tableFile).split('/'));
      const base = path.basename(source, path.extname(source));
      const saved = await dialog.showSaveDialog({
        title: 'Save the duplicated stable table copy',
        defaultPath: path.join(path.dirname(source), base + '-duplicated.jsfb'),
        filters: [{ name: 'JSFB table', extensions: ['jsfb'] }]
      });
      if (saved.canceled || !saved.filePath) return { ok: false, canceled: true };
      return api().duplicateStableRow({ ...request, output: saved.filePath });
    });
  }
};
