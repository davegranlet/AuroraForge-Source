'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createMovieGfxService } = require('./movie-gfx-service');
const gfxWriter = require('../../../animation/tools/append-movie-gfx-records');
const fb = require('../../../animation/tools/jsfb-append-lib');
const sdbReader = require('../../../animation/tools/sdb-read');

const repoRoot = path.resolve(__dirname, '../../..');
const fixtureRoot = path.join(repoRoot, 'umbrella-app', 'app', 'skeletons', '14000-base', 'BakeMe');

test('GFX service commits selected MovieDataTable categories and one name to shared ENG.sdb with external rollback copies', (t) => {
  const templateMovie = path.join(fixtureRoot, 'Movies', 'MovieDataTable.jsfb');
  const templateSdb = path.join(fixtureRoot, 'Sdb', 'ENG.sdb');
  if (!fs.existsSync(templateMovie) || !fs.existsSync(templateSdb)) return t.skip('repository GFX and SDB fixtures are unavailable');

  const tempRoot = fs.mkdtempSync(path.join(repoRoot, '.local', 'movie-gfx-service-test-'));
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }));
  const modsGoHere = path.join(tempRoot, 'ModsGoHere');
  const movieFile = path.join(modsGoHere, 'Movies', 'MovieDataTable.jsfb');
  const sdbFile = path.join(modsGoHere, 'Sdb', 'ENG.sdb');
  fs.mkdirSync(path.dirname(movieFile), { recursive: true });
  fs.mkdirSync(path.dirname(sdbFile), { recursive: true });
  fs.copyFileSync(templateMovie, movieFile);
  fs.copyFileSync(templateSdb, sdbFile);
  const originalMovie = fs.readFileSync(movieFile);
  const originalSdb = fs.readFileSync(sdbFile);
  const sharedSdbService = {
    getState: () => ({ configured: true, modsGoHere, engSdb: sdbFile, exists: true }),
    getEngSdbPath: () => sdbFile
  };
  const service = createMovieGfxService({ userDataDir: path.join(tempRoot, 'user-data'), sharedSdbService });
  const initial = service.status();
  assert.equal(initial.counts.gfx, 3975);
  assert.equal(initial.counts.superstar, 604);
  assert.equal(initial.counts.arena, 118);
  assert.equal(initial.nextIds.length, 6);
  assert.throws(() => service.save({ name: 'NO MEDIA IDS' }), /at least one media ID/);
  assert.deepEqual(fs.readFileSync(movieFile), originalMovie, 'empty input does not modify MovieDataTable');
  assert.deepEqual(fs.readFileSync(sdbFile), originalSdb, 'empty input does not modify the shared SDB');

  const result = service.save({
    name: 'AURORA TEST GFX',
    titantron: { mediaId: initial.nextIds[0], bk2Hash: '' },
    superstarTemplate: {
      wrestlerId: 60000,
      titantronId: initial.nextIds[0],
      bannerId: 0,
      stageId: 0,
      apronId: 0,
      barricadeId: 0
    }
  });

  assert.equal(result.name, 'AURORA TEST GFX');
  assert.deepEqual(result.counts, { gfx: 3976, superstar: 605, arena: 118 });
  assert.deepEqual(result.addedCategories, ['Titantron']);
  assert.equal(result.superstarTemplate.operation, 'appended');
  assert.equal(result.operations.length, 2);
  assert.ok(result.operations.every((operation) => fs.existsSync(operation.backup)));
  assert.ok(result.operations.every((operation) => !operation.backup.startsWith(modsGoHere)));

  const afterMovie = fs.readFileSync(movieFile);
  const graph = gfxWriter.parseGraph(afterMovie);
  assert.equal(graph.vectors[0].count, 3976);
  assert.equal(graph.vectors[1].count, 605);
  const titantronRowOffset = graph.vectors[0].tables.find((offset) => {
    const table = fb.tableAt(afterMovie, offset);
    const field = table && fb.fieldByIndex(table, 0);
    return field && afterMovie.readUInt32LE(field.at) === initial.nextIds[0];
  });
  const titantronRow = fb.tableAt(afterMovie, titantronRowOffset);
  const titantronHashField = fb.fieldByIndex(titantronRow, 4);
  assert.equal(afterMovie.readBigUInt64LE(titantronHashField.at), 0n, 'blank optional hash is stored as zero');
  const superstarOffset = graph.vectors[1].tables.find((offset) => {
    const table = fb.tableAt(afterMovie, offset);
    const field = table && fb.fieldByIndex(table, 0);
    return field && field.size >= 2 && afterMovie.readUInt16LE(field.at) === 60000;
  });
  const superstar = gfxWriter.readSuperstarTemplate(afterMovie, superstarOffset);
  assert.deepEqual(superstar, result.superstarTemplate.wrestler);
  const afterSdb = fs.readFileSync(sdbFile);
  const row = sdbReader.findSdbRecord(afterSdb, result.nameId);
  assert.equal(row.text, 'AURORA TEST GFX');
  assert.notEqual(afterMovie.length, originalMovie.length);
  assert.notEqual(afterSdb.length, originalSdb.length);
  assert.deepEqual(service.status().counts, { gfx: 3976, superstar: 605, arena: 118 });
});

test('GFX service refuses to save when the shared MovieDataTable is absent', (t) => {
  const tempRoot = fs.mkdtempSync(path.join(repoRoot, '.local', 'movie-gfx-missing-test-'));
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }));
  const modsGoHere = path.join(tempRoot, 'ModsGoHere');
  fs.mkdirSync(path.join(modsGoHere, 'Sdb'), { recursive: true });
  fs.writeFileSync(path.join(modsGoHere, 'Sdb', 'ENG.sdb'), Buffer.alloc(8));
  const service = createMovieGfxService({
    userDataDir: path.join(tempRoot, 'user-data'),
    sharedSdbService: {
      getState: () => ({ configured: true, modsGoHere, exists: true }),
      getEngSdbPath: () => path.join(modsGoHere, 'Sdb', 'ENG.sdb')
    }
  });
  assert.throws(() => service.save({ name: 'NO TABLE' }), /MovieDataTable.jsfb is required/);
});
