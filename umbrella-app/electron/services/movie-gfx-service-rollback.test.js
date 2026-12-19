'use strict';

// Fault-injection coverage for the Movie GFX service failure paths. Every file
// here is a TEMP copy of a tracked repository fixture; no shared ModsGoHere and
// no game installation is touched. The real writer module stays loaded; only its
// exported functions are wrapped so one specific post-commit step can fail.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createMovieGfxService } = require('./movie-gfx-service');

const repoRoot = path.resolve(__dirname, '../../..');
const fixtureRoot = path.join(repoRoot, 'umbrella-app', 'app', 'skeletons', '14000-base', 'BakeMe');
const writerPath = require.resolve('../../../animation/tools/append-movie-gfx-records');
const realWriter = require(writerPath);

function requireFixtures(t) {
  const templateMovie = path.join(fixtureRoot, 'Movies', 'MovieDataTable.jsfb');
  const templateSdb = path.join(fixtureRoot, 'Sdb', 'ENG.sdb');
  if (!fs.existsSync(templateMovie) || !fs.existsSync(templateSdb)) {
    t.skip('repository MovieDataTable/ENG.sdb fixtures are unavailable');
    return null;
  }
  return { templateMovie, templateSdb };
}

function makeTempMods(t) {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'movie-gfx-rollback-test-'));
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }));
  const modsGoHere = path.join(tempRoot, 'ModsGoHere');
  const movieFile = path.join(modsGoHere, 'Movies', 'MovieDataTable.jsfb');
  const sdbFile = path.join(modsGoHere, 'Sdb', 'ENG.sdb');
  fs.mkdirSync(path.dirname(movieFile), { recursive: true });
  fs.mkdirSync(path.dirname(sdbFile), { recursive: true });
  return { tempRoot, modsGoHere, movieFile, sdbFile };
}

// Swap the cached module exports for a wrapper, restoring the real exports after
// the test so no other test file observes the instrumentation.
function instrumentWriter(t, wrapper) {
  const cached = require.cache[writerPath];
  assert.ok(cached, 'writer module must already be loaded');
  const exports = { ...realWriter, ...wrapper };
  const original = cached.exports;
  cached.exports = exports;
  t.after(() => { cached.exports = original; });
}

function listTemporaries(directory) {
  return fs.readdirSync(directory).filter((name) => name.endsWith('.tmp'));
}

test('GFX save rolls both files back when the post-commit reopen fails', (t) => {
  const fixtures = requireFixtures(t);
  if (!fixtures) return;
  const { tempRoot, movieFile, sdbFile } = makeTempMods(t);
  fs.copyFileSync(fixtures.templateMovie, movieFile);
  fs.copyFileSync(fixtures.templateSdb, sdbFile);
  const originalMovie = fs.readFileSync(movieFile);
  const originalSdb = fs.readFileSync(sdbFile);

  const committedMovie = [];
  let parseGraphCalls = 0;
  instrumentWriter(t, {
    parseGraph: (buffer) => {
      parseGraphCalls += 1;
      committedMovie.push(Buffer.from(buffer));
      // Call 1 validates the staged temp copy; call 2 is the on-disk reopen that
      // happens only after both files have already been replaced.
      if (parseGraphCalls === 2) throw new Error('injected post-commit reopen failure');
      return realWriter.parseGraph(buffer);
    }
  });

  const service = createMovieGfxService({
    userDataDir: path.join(tempRoot, 'user-data'),
    sharedSdbService: {
      getState: () => ({ configured: true, modsGoHere: path.dirname(path.dirname(sdbFile)) }),
      getEngSdbPath: () => sdbFile
    }
  });
  const mediaId = realWriter.getNextAvailableIds(originalMovie)[0];

  assert.throws(
    () => service.save({ name: 'ROLLBACK PROBE', titantron: { mediaId, bk2Hash: '' } }),
    /injected post-commit reopen failure/
  );

  assert.equal(parseGraphCalls, 2, 'failure happened after the commit');
  assert.notDeepEqual(committedMovie[1], originalMovie, 'the second read really was the replaced file');
  assert.deepEqual(fs.readFileSync(movieFile), originalMovie, 'MovieDataTable was restored');
  assert.deepEqual(fs.readFileSync(sdbFile), originalSdb, 'ENG.sdb was restored');

  const backupRoot = path.join(tempRoot, 'user-data', 'movie-gfx-backups');
  const backupDirs = fs.existsSync(backupRoot) ? fs.readdirSync(backupRoot) : [];
  assert.equal(backupDirs.length, 1, 'exactly one external backup set was written');
  const backupDir = path.join(backupRoot, backupDirs[0]);
  assert.deepEqual(fs.readFileSync(path.join(backupDir, 'MovieDataTable.jsfb')), originalMovie);
  assert.deepEqual(fs.readFileSync(path.join(backupDir, 'ENG.sdb')), originalSdb);

  assert.deepEqual(listTemporaries(path.dirname(movieFile)), [], 'staged MovieDataTable temp removed');
  assert.deepEqual(listTemporaries(path.dirname(sdbFile)), [], 'staged ENG.sdb temp removed');
});

test('GFX save refuses a shared SDB that sits outside the configured ModsGoHere folder', (t) => {
  const fixtures = requireFixtures(t);
  if (!fixtures) return;
  const { tempRoot, modsGoHere, movieFile, sdbFile } = makeTempMods(t);
  fs.copyFileSync(fixtures.templateMovie, movieFile);
  const outsideSdb = path.join(tempRoot, 'elsewhere', 'Sdb', 'ENG.sdb');
  fs.mkdirSync(path.dirname(outsideSdb), { recursive: true });
  fs.copyFileSync(fixtures.templateSdb, outsideSdb);
  const originalMovie = fs.readFileSync(movieFile);
  const originalSdb = fs.readFileSync(outsideSdb);

  const service = createMovieGfxService({
    userDataDir: path.join(tempRoot, 'user-data'),
    sharedSdbService: {
      getState: () => ({ configured: true, modsGoHere }),
      getEngSdbPath: () => outsideSdb
    }
  });

  assert.throws(
    () => service.save({ name: 'PATH PROBE', titantron: { mediaId: 13000, bk2Hash: '' } }),
    /outside the selected ModsGoHere folder/
  );
  assert.deepEqual(fs.readFileSync(movieFile), originalMovie);
  assert.deepEqual(fs.readFileSync(outsideSdb), originalSdb);
  assert.equal(fs.existsSync(path.join(tempRoot, 'user-data', 'movie-gfx-backups')), false);
});

test('GFX save refuses to commit when the source changes mid-operation', (t) => {
  const fixtures = requireFixtures(t);
  if (!fixtures) return;
  const { tempRoot, movieFile, sdbFile } = makeTempMods(t);
  fs.copyFileSync(fixtures.templateMovie, movieFile);
  fs.copyFileSync(fixtures.templateSdb, sdbFile);
  const originalMovie = fs.readFileSync(movieFile);
  const originalSdb = fs.readFileSync(sdbFile);

  // Simulate another process appending to the shared table between the read and
  // the commit. The service must notice and commit nothing.
  let mutated = false;
  instrumentWriter(t, {
    appendMovieGfxRecords: (buffer, entries) => {
      if (!mutated) {
        mutated = true;
        fs.appendFileSync(movieFile, Buffer.from([0x00]));
      }
      return realWriter.appendMovieGfxRecords(buffer, entries);
    }
  });

  const service = createMovieGfxService({
    userDataDir: path.join(tempRoot, 'user-data'),
    sharedSdbService: {
      getState: () => ({ configured: true, modsGoHere: path.dirname(path.dirname(sdbFile)) }),
      getEngSdbPath: () => sdbFile
    }
  });
  const mediaId = realWriter.getNextAvailableIds(originalMovie)[0];

  assert.throws(
    () => service.save({ name: 'CONCURRENT PROBE', titantron: { mediaId, bk2Hash: '' } }),
    /changed during the operation; no files were committed/
  );
  assert.ok(mutated, 'the concurrent write was injected');
  assert.deepEqual(fs.readFileSync(sdbFile), originalSdb, 'ENG.sdb kept its original bytes');
  assert.equal(
    fs.readFileSync(movieFile).length,
    originalMovie.length + 1,
    'only the injected byte is present; the service wrote nothing'
  );
  assert.equal(
    fs.existsSync(path.join(tempRoot, 'user-data', 'movie-gfx-backups')),
    false,
    'no backup set is created before the commit point'
  );
  assert.deepEqual(listTemporaries(path.dirname(movieFile)), []);
  assert.deepEqual(listTemporaries(path.dirname(sdbFile)), []);
});
