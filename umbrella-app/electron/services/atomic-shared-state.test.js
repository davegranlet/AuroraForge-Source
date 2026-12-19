'use strict';

// Round-3 regression guards for shared-state writes. All fixtures are temp;
// no live appdata, mods, save or game file is touched.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createSharedSdbProvider } = require('./shared-sdb-provider-service');

const APP = path.join(__dirname, '..', '..');
const SKELETON = path.join(APP, 'app', 'skeletons', '14000-base', 'BakeMe');
const SDB = path.join(SKELETON, 'Sdb', 'ENG.sdb');

function temp(t, label) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-atomic-' + label + '-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function providerFor(root) {
  return createSharedSdbProvider({
    getBaseSdbPath: () => SDB,
    accumulatedPath: path.join(root, 'appdata', 'shared-sdb', 'Sdb', 'ENG.sdb'),
    baseTables: {
      entranceListData: path.join(SKELETON, 'Entrances', 'EntranceListData.jsfb'),
      csaDatabase: path.join(SKELETON, 'Cutscene', 'CsaDatabase.jsfb'),
      cdefDatabase: path.join(SKELETON, 'Cutscene', 'CdefDatabase.jsfb'),
      cutsceneNoRegistry: path.join(SKELETON, 'Cutscene', 'CutsceneNoRegistry.jsfb')
    },
    log: () => {}
  });
}

function fileHashes(root) {
  const out = {};
  function walk(dir, prefix) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const relative = prefix ? prefix + '/' + entry.name : entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, relative);
      else if (entry.isFile() && !/\.tmp-|\.aurora-displaced-|\.aurora-restore-/.test(entry.name)) out[relative] = sha256(full);
    }
  }
  if (fs.existsSync(root)) walk(root, '');
  return out;
}

function seeded(root, name) {
  const provider = providerFor(root);
  provider.tablePaths();
  provider.accumulate([name]);
  provider.markTablesCommitted();
  return provider;
}

test('accumulate keeps the previous SDB bytes when the final rename is injected to fail', (t) => {
  const root = temp(t, 'accumulate');
  const provider = seeded(root, 'OLD NAME');
  const sdb = provider.accumulatedPath;
  const before = fs.readFileSync(sdb);
  const originalRename = fs.renameSync;
  let injected = 0;
  fs.renameSync = function (from, to) {
    if (String(from).includes('.tmp-') && path.resolve(String(to)) === path.resolve(sdb)) {
      injected += 1;
      throw new Error('injected accumulate rename failure');
    }
    return originalRename.apply(this, arguments);
  };
  try {
    assert.throws(() => provider.accumulate(['NEW NAME']), /injected accumulate rename failure/);
  } finally {
    fs.renameSync = originalRename;
  }
  assert.equal(injected, 1, 'the verified replacement rename was attempted');
  assert.deepEqual(fs.readFileSync(sdb), before, 'the previous accumulated SDB survived the failed rename');
  assert.deepEqual(fileHashes(provider.providerRoot)['Sdb/ENG.sdb'], crypto.createHash('sha256').update(before).digest('hex'));
});

test('restore refuses a corrupted snapshot and leaves the live provider intact', (t) => {
  const root = temp(t, 'restore-corrupt');
  const provider = seeded(root, 'OLD NAME');
  const beforeHashes = fileHashes(provider.providerRoot);
  const beforeSdb = fs.readFileSync(provider.accumulatedPath);
  const snapshot = provider.snapshot();
  const manifest = JSON.parse(fs.readFileSync(path.join(snapshot, 'aurora-provider-snapshot.json'), 'utf8'));
  assert.equal(manifest.schema, 'auroraforge/shared-data-provider-snapshot/v1');
  const corrupted = Object.keys(manifest.files)[0];
  fs.writeFileSync(path.join(snapshot, ...corrupted.split('/')), 'corrupted snapshot bytes');
  assert.throws(() => provider.restore(snapshot), /refusing an unverified restore/);
  assert.deepEqual(fileHashes(provider.providerRoot), beforeHashes, 'the live provider was not replaced by the corrupted snapshot');
  assert.deepEqual(fs.readFileSync(provider.accumulatedPath), beforeSdb);

  const good = provider.snapshot();
  fs.writeFileSync(provider.accumulatedPath, Buffer.concat([beforeSdb, Buffer.from('damage')]));
  provider.restore(good);
  assert.deepEqual(fileHashes(provider.providerRoot), beforeHashes, 'a verified restore reproduces every provider byte');
});

test('restore is atomic: an injected final rename failure leaves the prior provider intact', (t) => {
  const root = temp(t, 'restore-atomic');
  const provider = seeded(root, 'OLD NAME');
  const beforeHashes = fileHashes(provider.providerRoot);
  const snapshot = provider.snapshot();
  const originalRename = fs.renameSync;
  let injected = 0;
  fs.renameSync = function (from, to) {
    if (String(from).includes('.aurora-restore-')) {
      injected += 1;
      throw new Error('injected restore rename failure');
    }
    return originalRename.apply(this, arguments);
  };
  try {
    assert.throws(() => provider.restore(snapshot), /injected restore rename failure/);
  } finally {
    fs.renameSync = originalRename;
  }
  assert.equal(injected, 1);
  assert.deepEqual(fileHashes(provider.providerRoot), beforeHashes, 'the previous provider files were displaced back after the failure');
});
