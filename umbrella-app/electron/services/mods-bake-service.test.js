'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { createModsBakeService, SHARED_CAK_NAME } = require('./mods-bake-service');

function workspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-bake-'));
  const modsGoHere = path.join(root, 'ModsGoHere');
  const mods = path.join(root, 'game', 'mods');
  fs.mkdirSync(path.join(modsGoHere, 'Audio'), { recursive: true });
  fs.mkdirSync(path.join(modsGoHere, 'Entrances'), { recursive: true });
  fs.mkdirSync(mods, { recursive: true });
  fs.writeFileSync(path.join(modsGoHere, 'Audio', 'MusicList.jsfb'), 'list');
  fs.writeFileSync(path.join(modsGoHere, 'Entrances', 'EntranceListData.jsfb'), 'entrances');
  fs.writeFileSync(path.join(modsGoHere, '_textures.tdb'), 'tdb');
  return { root, modsGoHere, mods };
}

function service(env, overrides = {}) {
  const manifest = { cakOrder: [], packageOrder: [] };
  return {
    manifest,
    instance: createModsBakeService({
      getModsGoHere: () => env.modsGoHere,
      getModsFolder: () => env.mods,
      buildCak: (source, output) => {
        assert.equal(source, env.modsGoHere);
        fs.writeFileSync(output, 'cak-bytes');
        return { outputPath: output };
      },
      openArchive: () => ({ files: [] }),
      readDictionary: () => ({}),
      readManifest: () => manifest,
      saveManifest: (request) => { manifest.cakOrder = request.cakOrder; manifest.packageOrder = request.packageOrder; return { saved: true }; },
      ...overrides
    })
  };
}

test('bakes the whole ModsGoHere folder into the shared CAK and enables it', () => {
  const env = workspace();
  const { instance, manifest } = service(env);
  const result = instance.bake({ confirm: true });
  assert.equal(result.ok, true);
  assert.equal(path.basename(result.output), SHARED_CAK_NAME);
  assert.equal(result.files, 3);
  assert.equal(fs.readFileSync(result.output, 'utf8'), 'cak-bytes');
  assert.deepEqual(manifest.cakOrder, [SHARED_CAK_NAME]);
  fs.rmSync(env.root, { recursive: true, force: true });
});

test('refuses a bake that would duplicate a file another CAK provides, and writes nothing', () => {
  const env = workspace();
  const { instance } = service(env, {
    openArchive: () => ({ files: [{ name: 'Audio/MusicList.jsfb', nameResolved: true }] })
  });
  fs.writeFileSync(path.join(env.mods, 'other.cak'), 'existing');
  const result = instance.bake({ confirm: true });
  assert.equal(result.ok, false);
  assert.equal(result.refused, true);
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].file, 'Audio/MusicList.jsfb');
  assert.deepEqual(result.conflicts[0].archives, ['other.cak']);
  assert.equal(fs.existsSync(path.join(env.mods, SHARED_CAK_NAME)), false);
  fs.rmSync(env.root, { recursive: true, force: true });
});

test('_textures.tdb never counts as a conflict, because every CAK carries one', () => {
  const env = workspace();
  const { instance } = service(env, {
    openArchive: () => ({ files: [{ name: '_textures.tdb', nameResolved: true }] })
  });
  fs.writeFileSync(path.join(env.mods, 'other.cak'), 'existing');
  const result = instance.bake({ confirm: true });
  assert.equal(result.ok, true);
  assert.equal(result.conflicts.length, 0);
  fs.rmSync(env.root, { recursive: true, force: true });
});

test('a single-editor bake carries only the named files, under its own name', () => {
  const env = workspace();
  const { instance, manifest } = service(env);
  const result = instance.bake({ confirm: true, only: ['Audio/MusicList.jsfb'], name: 'music-only.cak' });
  assert.equal(result.ok, true);
  assert.equal(result.files, 1);
  assert.equal(path.basename(result.output), 'music-only.cak');
  assert.deepEqual(manifest.cakOrder, ['music-only.cak']);
  fs.rmSync(env.root, { recursive: true, force: true });
});

test('refuses without confirmation, and while the game is running', () => {
  const env = workspace();
  const plain = service(env).instance;
  assert.throws(() => plain.bake({}), /confirmation/i);
  const running = service(env, { isGameRunning: () => true }).instance;
  assert.throws(() => running.bake({ confirm: true }), /Close WWE 2K26/i);
  fs.rmSync(env.root, { recursive: true, force: true });
});

test('replacing the shared CAK reports the previous size', () => {
  const env = workspace();
  const { instance } = service(env);
  instance.bake({ confirm: true });
  const again = instance.bake({ confirm: true });
  assert.equal(again.ok, true);
  assert.equal(again.replaced, true);
  assert.ok(again.previousBytes > 0);
  fs.rmSync(env.root, { recursive: true, force: true });
});
