'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { buildCollisionReport, createCakCollisionService } = require('./cak-collision-service');
const { createGameInstallRegistry } = require('./game-install-registry');

test('collision report isolates duplicate SDB paths for shared database policy', () => {
  const report = buildCollisionReport([
    { archiveName: 'Aurora-Core.cak', files: [{ nameResolved: true, name: 'Sdb/ENG.sdb', hash: 'a' }] },
    { archiveName: 'Other-Mod.cak', files: [{ nameResolved: true, name: 'SDB/eng.SDB', hash: 'b' }] },
    { archiveName: 'Language-Pack.cak', files: [{ nameResolved: true, name: 'Sdb/FRA.sdb', hash: 'c' }] }
  ]);

  assert.equal(report.totals.sdbCollisions, 1);
  assert.equal(report.sdbCollisions.length, 1);
  assert.equal(report.sdbCollisions[0].virtualPath, 'Sdb/ENG.sdb');
  assert.deepEqual(report.sdbCollisions[0].providers.map((provider) => provider.archive), ['Aurora-Core.cak', 'Other-Mod.cak']);
  assert.ok(report.warnings.some((warning) => warning.includes('shared SDB path')));
});

test('shared _textures.tdb is metadata, not a content conflict', () => {
  const report = buildCollisionReport([
    { archiveName: 'A.cak', files: [{ nameResolved: true, name: '_textures.tdb', hash: 'a' }] },
    { archiveName: 'B.cak', files: [{ nameResolved: true, name: '_textures.tdb', hash: 'b' }] }
  ]);
  assert.equal(report.collisions.length, 0);
  assert.ok(report.warnings.some((warning) => warning.includes('_textures.tdb')));
  assert.equal(report.totals.collisionLimitReached, false, 'a filtered metadata warning must not look like a full result list');
});

function collidingSessions(count, { textures = false } = {}) {
  const filesA = [];
  const filesB = [];
  for (let index = 0; index < count; index += 1) {
    const virtualPath = `Content/File${String(index).padStart(5, '0')}.jsfb`;
    filesA.push({ nameResolved: true, name: virtualPath, hash: `a${index}` });
    filesB.push({ nameResolved: true, name: virtualPath, hash: `b${index}` });
  }
  if (textures) {
    filesA.push({ nameResolved: true, name: '_textures.tdb', hash: 'ta' });
    filesB.push({ nameResolved: true, name: '_textures.tdb', hash: 'tb' });
  }
  return [{ archiveName: 'A.cak', files: filesA }, { archiveName: 'B.cak', files: filesB }];
}

test('collisionLimitReached is false for the owner real case: one textures warning plus one true collision', () => {
  const report = buildCollisionReport(collidingSessions(1, { textures: true }));
  assert.equal(report.totals.exactCollisions, 2);
  assert.equal(report.totals.collisionsReturned, 1);
  assert.equal(report.totals.collisionLimitReached, false, '2 collisions are nowhere near the 2000 limit');
});

test('collisionLimitReached is true only when the 2000-collision limit actually cuts results', () => {
  const over = buildCollisionReport(collidingSessions(2003));
  assert.equal(over.totals.exactCollisions, 2003);
  assert.equal(over.totals.collisionsReturned, 2000);
  assert.equal(over.totals.collisionLimitReached, true);

  const exact = buildCollisionReport(collidingSessions(2000));
  assert.equal(exact.totals.collisionsReturned, 2000);
  assert.equal(exact.totals.collisionLimitReached, false, 'a list that exactly fills the limit was not cut short');
});

function collisionSetup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-collision-imports-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  fs.mkdirSync(path.join(game, 'mods'), { recursive: true });
  fs.mkdirSync(path.join(game, 'imports'), { recursive: true });
  const registry = createGameInstallRegistry(path.join(root, 'config.json'));
  registry.set('wwe2k26', game);
  const service = createCakCollisionService({
    installRegistry: registry,
    readDictionary: () => ({}),
    openArchive: (file) => {
      const name = path.basename(file).toLowerCase();
      if (name === 'imported.cak') {
        return { files: [{ nameResolved: true, name: 'Audio/MusicList.jsfb', hash: 'b' }] };
      }
      if (name === 'hide.cak') {
        return { files: [{ nameResolved: true, name: 'Hide/HideCtrlData.hidelink.jsfb', hash: 'h' }] };
      }
      return { files: [{ nameResolved: true, name: 'Audio/MusicList.jsfb', hash: 'a' }] };
    }
  });
  return { game, service };
}

test('collision scan includes imports and reports cross-folder providers', (t) => {
  const { game, service } = collisionSetup(t);
  fs.writeFileSync(path.join(game, 'mods', 'primary.cak'), 'a');
  fs.writeFileSync(path.join(game, 'imports', 'imported.cak'), 'b');
  const result = service.scan({ includeImports: true });
  assert.equal(result.found, true);
  assert.equal(result.report.collisions.length, 1);
  assert.deepEqual(result.report.collisions[0].providers.map((provider) => provider.archive), ['imported.cak', 'primary.cak']);
  assert.deepEqual(result.report.archiveSources, { 'imported.cak': 'imports', 'primary.cak': 'mods' });
});

test('collision scan reports Hide providers without treating the file as a normal conflict', (t) => {
  const { game, service } = collisionSetup(t);
  fs.writeFileSync(path.join(game, 'mods', 'primary.cak'), 'a');
  fs.writeFileSync(path.join(game, 'imports', 'hide.cak'), 'h');
  const result = service.scan({ includeImports: true });
  assert.deepEqual(result.report.hideProviders, ['hide.cak']);
  assert.equal(result.report.collisions.length, 0);
});

test('a duplicate basename in mods and imports is counted once, with mods winning', (t) => {
  const { game, service } = collisionSetup(t);
  fs.writeFileSync(path.join(game, 'mods', 'same.cak'), 'a');
  fs.writeFileSync(path.join(game, 'imports', 'same.cak'), 'b');
  const result = service.scan({ includeImports: true });
  assert.equal(result.report.totals.archives, 1);
  assert.deepEqual(result.duplicateArchives, [{ name: 'same.cak', keptFrom: 'mods', ignoredFrom: 'imports' }]);
});

test('the default scan still reads only mods', (t) => {
  const { game, service } = collisionSetup(t);
  fs.writeFileSync(path.join(game, 'mods', 'primary.cak'), 'a');
  fs.writeFileSync(path.join(game, 'imports', 'imported.cak'), 'b');
  const result = service.scan();
  assert.equal(result.report.totals.archives, 1);
  assert.equal(result.report.archiveSources['primary.cak'], 'mods');
});
