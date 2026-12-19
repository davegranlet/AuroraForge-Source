'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createModsWorkspaceService } = require('./mods-workspace-service');

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-mods-workspace-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const userDataPath = path.join(base, 'userData');
  const documentsPath = path.join(base, 'Documents');
  fs.mkdirSync(userDataPath, { recursive: true });
  fs.mkdirSync(documentsPath, { recursive: true });
  return { base, userDataPath, documentsPath };
}

test('an unconfigured app points at one default mods folder, not a project', (t) => {
  const { userDataPath, documentsPath } = fixture(t);
  const service = createModsWorkspaceService({ userDataPath, documentsPath });
  const state = service.getState();
  assert.equal(state.configured, false);
  assert.equal(state.defaultRoot, path.join(documentsPath, 'AuroraForge NT100', 'ModsGoHere'));
  assert.equal(state.modsGoHere, null);
});

test('choosing a folder stores it once with backups kept beside it', (t) => {
  const { base, userDataPath, documentsPath } = fixture(t);
  const mods = path.join(base, 'ModsGoHere');
  fs.mkdirSync(mods);
  const service = createModsWorkspaceService({ userDataPath, documentsPath });

  const state = service.setRoot(mods);
  assert.equal(state.configured, true);
  assert.equal(state.modsGoHere, mods);
  assert.equal(state.backupsRoot, path.join(base, 'AuroraForge-Backups'));
  assert.ok(!state.backupsRoot.startsWith(mods), 'backups must never live inside the payload root');
  assert.equal(service.getState().modsGoHere, mods, 'the choice survives a reload');
});

test('a legacy project folder is adopted by using the ModsGoHere inside it', (t) => {
  const { base, userDataPath, documentsPath } = fixture(t);
  const project = path.join(base, 'My Project');
  fs.mkdirSync(path.join(project, 'ModsGoHere'), { recursive: true });
  const service = createModsWorkspaceService({ userDataPath, documentsPath });

  const state = service.setRoot(project);
  assert.equal(state.modsGoHere, path.join(project, 'ModsGoHere'));
});

test('any chosen folder is used directly as the mods root', (t) => {
  const { base, userDataPath, documentsPath } = fixture(t);
  const plain = path.join(base, 'game-mods');
  fs.mkdirSync(plain);
  const service = createModsWorkspaceService({ userDataPath, documentsPath });
  assert.equal(service.setRoot(plain).modsGoHere, plain);
});

test('a missing folder is refused instead of silently created', (t) => {
  const { base, userDataPath, documentsPath } = fixture(t);
  const service = createModsWorkspaceService({ userDataPath, documentsPath });
  assert.throws(() => service.setRoot(path.join(base, 'nope')), /does not exist/);
});

test('ensure creates the folder the app will write to', (t) => {
  const { userDataPath, documentsPath } = fixture(t);
  const service = createModsWorkspaceService({ userDataPath, documentsPath });
  const state = service.ensure();
  assert.equal(state.configured, true);
  assert.ok(fs.existsSync(state.modsGoHere));
  assert.ok(fs.existsSync(state.backupsRoot));
});

test('saving a stale or broken config is treated as unconfigured', (t) => {
  const { userDataPath, documentsPath } = fixture(t);
  fs.writeFileSync(path.join(userDataPath, 'mods-workspace.json'), '{not json', 'utf8');
  const service = createModsWorkspaceService({ userDataPath, documentsPath });
  assert.equal(service.getState().configured, false);
  assert.throws(() => service.requireRoot(), /Choose your mods folder/);
});
