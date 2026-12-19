'use strict';

// Movie GFX field editing. The table holds titantron, banner, apron, stage and barricade rows;
// this proves one field can be written, read back, and that the movie graph is untouched.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createMovieGfxService } = require('./movie-gfx-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const skeleton = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe');

function harness() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-gfx-field-'));
  const mods = path.join(root, 'ModsGoHere');
  fs.mkdirSync(path.join(mods, 'Movies'), { recursive: true });
  fs.mkdirSync(path.join(mods, 'Sdb'), { recursive: true });
  fs.copyFileSync(path.join(skeleton, 'Movies', 'MovieDataTable.jsfb'), path.join(mods, 'Movies', 'MovieDataTable.jsfb'));
  fs.copyFileSync(path.join(skeleton, 'Sdb', 'ENG.sdb'), path.join(mods, 'Sdb', 'ENG.sdb'));
  const sharedSdbService = {
    getState: () => ({ configured: true, modsGoHere: mods }),
    getEngSdbPath: () => path.join(mods, 'Sdb', 'ENG.sdb')
  };
  const service = createMovieGfxService({
    userDataDir: path.join(root, 'user'),
    sharedSdbService,
    appRoot,
    bundledToolPath: () => path.join(appRoot, 'tools')
  });
  return { root, mods, service };
}

test('a MovieDataTable field is written, read back, and leaves the movie graph unchanged', () => {
  const { root, mods, service } = harness();
  try {
    const movieFile = path.join(mods, 'Movies', 'MovieDataTable.jsfb');
    const listing = service.listMovieFields();
    assert.ok(listing.count > 20000, 'the whole table must be listed: ' + listing.count);

    const pick = listing.fields.find((row) => row.width === 4 && !row.structural && row.value !== 0 && row.value !== 0xFFFFFFFF);
    assert.ok(pick, 'no plain 4-byte data field found');

    const next = (pick.value + 1) >>> 0;
    const result = service.writeMovieField({ table: pick.table, field: pick.field, value: next });

    assert.strictEqual(result.readBackMatches, true);
    assert.strictEqual(result.readBack.value, next);
    assert.deepStrictEqual(result.counts.before, result.counts.after, 'movie/superstar/arena counts must not move');
    assert.ok(result.backup && fs.existsSync(result.backup), 'a backup must be kept');

    const reopened = service.listMovieFields().fields.find((row) => row.table === pick.table && row.field === pick.field);
    assert.strictEqual(reopened.value, next, 'the workspace copy must hold the new value');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a write that would repoint the movie graph is refused', () => {
  const { root, mods, service } = harness();
  try {
    const movieFile = path.join(mods, 'Movies', 'MovieDataTable.jsfb');
    const before = fs.readFileSync(movieFile);
    const listing = service.listMovieFields();
    const reference = listing.fields.find((row) => row.structural && row.width === 4);
    assert.ok(reference, 'the table must contain a structural reference');

    assert.throws(
      () => service.writeMovieField({ table: reference.table, field: reference.field, value: 0 }),
      /graph|structure/i
    );
    assert.ok(fs.readFileSync(movieFile).equals(before), 'the source must be untouched when a write is refused');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
