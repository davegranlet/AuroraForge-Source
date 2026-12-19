'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createModOwnershipClassifier } = require('./mod-ownership-classifier');

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-ownership-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  const mods = path.join(game, 'mods');
  fs.mkdirSync(mods, { recursive: true });
  fs.mkdirSync(path.join(game, 'sound'), { recursive: true });
  for (const name of ['app-editor-BAKEME.cak', 'CustomMusic.cak', 'hide.cak', 'aurora-entry.cak', 'enabled.cak', 'imported.cak', 'disabled.cak', 'stray.cak', 'unreadable.cak']) {
    fs.writeFileSync(path.join(mods, name), name);
  }
  fs.writeFileSync(path.join(mods, 'manifest.json'), JSON.stringify({ version: 1, cakOrder: ['enabled.cak'], packageOrder: [] }));
  fs.writeFileSync(path.join(mods, 'manifest.imported.json'), JSON.stringify({ version: 1, cakOrder: ['imported.cak'], packageOrder: [] }));
  fs.writeFileSync(path.join(mods, 'mod-selection.json'), JSON.stringify({ version: 1, mods: [{ name: 'disabled.cak', enabled: false }] }));
  fs.writeFileSync(path.join(mods, 'aurora-cak-index.txt'), 'index');
  fs.writeFileSync(path.join(game, 'dinput8.dll'), 'loader');
  fs.mkdirSync(path.join(game, 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(game, 'plugins', 'AuroraForge.CAKModLoader.ftrib'), 'plugin');
  fs.writeFileSync(path.join(game, 'sound', 'CustomMusic.pck'), 'pck');

  const classifier = createModOwnershipClassifier({
    inspectArchive: (file) => {
      const name = path.basename(file).toLowerCase();
      if (name === 'unreadable.cak') throw new Error('catalog unreadable');
      if (name === 'hide.cak') return { files: [{ nameResolved: true, name: 'Hide/HideCtrlData.hidelink.jsfb' }] };
      if (name === 'custommusic.cak') return { files: [{ nameResolved: true, name: 'Audio/MusicList.jsfb' }] };
      return { files: [{ nameResolved: true, name: 'Roster/CharProfileTable.roster.jsfb' }] };
    }
  });
  return { root, game, mods, classifier };
}

test('classifier protects the shared bake, music, Hide, app output and disabled mods', (t) => {
  const { game, classifier } = setup(t);
  const inventory = classifier.classifyFolder(game);
  const byName = new Map(inventory.files.map((entry) => [entry.name, entry]));

  assert.equal(byName.get('app-editor-BAKEME.cak').ownership, 'app-shared-bake');
  assert.equal(byName.get('app-editor-BAKEME.cak').protected, true);
  assert.equal(byName.get('CustomMusic.cak').ownership, 'app-music');
  assert.equal(byName.get('CustomMusic.cak').protected, true);
  assert.equal(byName.get('hide.cak').ownership, 'hide-required');
  assert.equal(byName.get('hide.cak').protected, true);
  assert.deepEqual(inventory.hideProviders, ['hide.cak']);
  assert.equal(byName.get('aurora-entry.cak').ownership, 'app-generated');
  assert.equal(byName.get('aurora-entry.cak').protected, true);
  assert.equal(byName.get('enabled.cak').ownership, 'user-enabled');
  assert.equal(byName.get('enabled.cak').protected, false);
  assert.equal(byName.get('imported.cak').ownership, 'imported');
  assert.equal(byName.get('disabled.cak').ownership, 'user-disabled');
  assert.equal(byName.get('disabled.cak').protected, true);
  assert.equal(byName.get('stray.cak').ownership, 'user-disabled');
  assert.equal(byName.get('stray.cak').protected, true);
  assert.equal(byName.get('unreadable.cak').ownership, 'unknown');
  assert.equal(byName.get('unreadable.cak').protected, true);
  assert.equal(byName.get('manifest.json').ownership, 'loader-state');
  assert.equal(byName.get('manifest.imported.json').ownership, 'loader-state');
});

test('classifier reports loader binaries and music packages as never-move', (t) => {
  const { game, classifier } = setup(t);
  const inventory = classifier.classifyFolder(game);
  const names = inventory.files.map((entry) => entry.name);
  assert.ok(names.includes('aurora-cak-index.txt'), 'the loader index is inventoried');
  assert.equal(inventory.packages.length, 1);
  assert.equal(inventory.packages[0].name, 'CustomMusic.pck');
  assert.equal(inventory.packages[0].ownership, 'package-paired');
  assert.equal(inventory.packages[0].protected, true);
  assert.equal(inventory.counts['app-shared-bake'], 1);
  assert.equal(inventory.counts['hide-required'], 1);
  assert.equal(inventory.loaderFiles.length, 2);
  assert.ok(inventory.loaderFiles.some((file) => file.name === 'dinput8.dll'));
  assert.ok(inventory.loaderFiles.some((file) => file.name === 'plugins/AuroraForge.CAKModLoader.ftrib'));
});

test('classifier treats a missing manifest set as third-party candidates', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-ownership-empty-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  fs.mkdirSync(path.join(game, 'mods'), { recursive: true });
  fs.writeFileSync(path.join(game, 'mods', 'old-mod.cak'), 'cak');
  const classifier = createModOwnershipClassifier({ inspectArchive: () => ({ files: [] }) });
  const inventory = classifier.classifyFolder(game);
  const entry = inventory.files.find((file) => file.name === 'old-mod.cak');
  assert.equal(entry.ownership, 'third-party');
  assert.equal(entry.protected, false);
});
