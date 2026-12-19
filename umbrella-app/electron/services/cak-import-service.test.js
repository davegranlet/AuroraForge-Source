'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createCakImportService } = require('./cak-import-service');

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function setup(t, options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-cak-import-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  const mods = path.join(game, 'mods');
  const imports = path.join(game, 'imports');
  fs.mkdirSync(mods, { recursive: true });
  fs.mkdirSync(imports, { recursive: true });
  if (options.primary) {
    fs.writeFileSync(path.join(mods, 'manifest.json'), JSON.stringify({ version: 1, cakOrder: options.primary, packageOrder: [] }));
  }
  if (options.imported) {
    fs.writeFileSync(path.join(mods, 'manifest.imported.json'), JSON.stringify({ version: 1, cakOrder: options.imported, packageOrder: [] }));
  }
  for (const name of options.mods || []) fs.writeFileSync(path.join(mods, name), Buffer.from('existing:' + name));
  for (const name of options.imports || []) fs.writeFileSync(path.join(imports, name), Buffer.from('incoming:' + name));

  const scanner = options.scanner || {
    scanImport: () => {
      const entries = (options.imports || []).map((name) => ({
        file: name,
        path: path.join(imports, name),
        bytes: fs.statSync(path.join(imports, name)).size,
        sha256: sha256(path.join(imports, name)),
        entryCount: 1,
        archiveKey: 1
      }));
      return { imported: entries, rejected: [], counts: { candidates: entries.length }, warnings: [], manifest: { cakOrder: entries.map((entry) => entry.file) } };
    }
  };
  const collisions = options.collisions || (() => {
    const filesByArchive = {};
    for (const root of [mods, imports]) {
      if (!fs.existsSync(root)) continue;
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (entry.isFile() && !entry.isSymbolicLink() && /\.cak$/i.test(entry.name)) filesByArchive[entry.name] = [];
      }
    }
    return {
      found: true,
      report: { sdbCollisions: [], collisions: [], filesByArchive, hideProviders: [], musicProviders: [] },
      errors: []
    };
  });
  const service = createCakImportService({
    getGameRoot: () => game,
    getModsRoot: () => mods,
    isGameRunning: () => false,
    scanCakCollisions: collisions,
    getBackupsRoot: () => path.join(root, 'backups'),
    getRollbackRoot: () => path.join(root, 'rollback'),
    getJournal: () => null,
    scanner,
    fixes: {},
    copyFile: options.copyFile,
    removeFile: options.removeFile,
    openArchive: () => ({ files: [] }),
    readDictionary: () => ({}),
    log: () => {}
  });
  return { root, game, mods, imports, service };
}

test('mode "add" keeps existing imported entries and copies the new CAK into mods', (t) => {
  const { mods, imports, service } = setup(t, {
    imported: ['old.cak'],
    mods: ['old.cak'],
    imports: ['new.cak']
  });
  const scan = service.scan({ folder: imports, mode: 'add' });
  const result = service.commit({ scanId: scan.scanId, cakOrder: ['new.cak'] });

  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(mods, 'manifest.imported.json'), 'utf8')).cakOrder, ['old.cak', 'new.cak']);
  assert.ok(fs.existsSync(path.join(mods, 'new.cak')), 'the accepted CAK is physically copied into mods');
  assert.equal(result.copied.length, 1);
  assert.equal(result.copied[0].file, 'new.cak');
  assert.equal(result.limits.unionMount, 2);
});

test('mode "replace" writes exactly the selected scan result', (t) => {
  const { mods, imports, service } = setup(t, {
    imported: ['old.cak'],
    mods: ['old.cak'],
    imports: ['new.cak']
  });
  const scan = service.scan({ folder: imports, mode: 'replace' });
  service.commit({ scanId: scan.scanId, cakOrder: ['new.cak'] });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(mods, 'manifest.imported.json'), 'utf8')).cakOrder, ['new.cak']);
});

test('the 32-CAK union limit counts primary plus imported entries', (t) => {
  const primary = Array.from({ length: 32 }, (_, index) => 'primary-' + String(index).padStart(2, '0') + '.cak');
  const { mods, imports, service } = setup(t, { primary, imports: ['new.cak'] });
  const scan = service.scan({ folder: imports, mode: 'add' });
  assert.throws(() => service.commit({ scanId: scan.scanId, cakOrder: ['new.cak'] }), /more than 32 CAKs|loader limit/);
  assert.equal(fs.existsSync(path.join(mods, 'new.cak')), false, 'nothing is copied when the union limit fails');
});

test('collision validation is asked to include imports and blocks cross-folder providers', (t) => {
  const calls = [];
  const { mods, imports, service } = setup(t, {
    primary: ['primary.cak'],
    imports: ['new.cak'],
    collisions: (request) => {
      calls.push(request);
      return {
        found: true,
        errors: [],
        report: {
          sdbCollisions: [],
          hideProviders: [],
          musicProviders: [],
          filesByArchive: {},
          collisions: [{
            virtualPath: 'Audio/MusicList.jsfb',
            providers: [{ archive: 'primary.cak' }, { archive: 'new.cak' }]
          }]
        }
      };
    }
  });
  const scan = service.scan({ folder: imports, mode: 'add' });
  assert.throws(() => service.commit({ scanId: scan.scanId, cakOrder: ['new.cak'] }), /supplied by more than one enabled CAK/);
  assert.deepEqual(calls[0], { includeImports: true });
  assert.equal(fs.existsSync(path.join(mods, 'new.cak')), false, 'validation runs before any copy');
});

test('a same-name destination with different bytes is refused without overwrite or rename', (t) => {
  const { mods, imports, service } = setup(t, { mods: ['new.cak'], imports: ['new.cak'] });
  const before = fs.readFileSync(path.join(mods, 'new.cak'), 'utf8');
  const scan = service.scan({ folder: imports, mode: 'add' });
  assert.throws(() => service.commit({ scanId: scan.scanId, cakOrder: ['new.cak'] }), /already exists in mods with different bytes/);
  assert.equal(fs.readFileSync(path.join(mods, 'new.cak'), 'utf8'), before);
  assert.equal(fs.existsSync(path.join(mods, 'new-2.cak')), false);
});

test('a source file changed after the scan is refused before any write', (t) => {
  const { mods, imports, service } = setup(t, { imports: ['new.cak'] });
  const scan = service.scan({ folder: imports, mode: 'add' });
  fs.writeFileSync(path.join(imports, 'new.cak'), Buffer.from('changed-after-scan'));
  assert.throws(() => service.commit({ scanId: scan.scanId, cakOrder: ['new.cak'] }), /changed after the scan/);
  assert.equal(fs.existsSync(path.join(mods, 'new.cak')), false);
});

test('a failed copy rolls back every file this commit created', (t) => {
  let calls = 0;
  const { mods, imports, service } = setup(t, {
    imported: ['old.cak'],
    mods: ['old.cak'],
    imports: ['a.cak', 'b.cak'],
    copyFile: (source, target, mode) => {
      calls += 1;
      if (calls === 2) throw new Error('simulated disk failure');
      fs.copyFileSync(source, target, mode);
    }
  });
  const before = fs.readFileSync(path.join(mods, 'manifest.imported.json'), 'utf8');
  const scan = service.scan({ folder: imports, mode: 'add' });
  assert.throws(() => service.commit({ scanId: scan.scanId, cakOrder: ['a.cak', 'b.cak'] }), /simulated disk failure/);
  assert.equal(fs.existsSync(path.join(mods, 'a.cak')), false, 'the first created copy is removed');
  assert.equal(fs.existsSync(path.join(mods, 'b.cak')), false);
  assert.equal(fs.readFileSync(path.join(mods, 'manifest.imported.json'), 'utf8'), before);
});

test('real repairs are returned as must-ask, and rename is never executable', (t) => {
  const { imports } = setup(t, { imports: ['bad.cak'] });
  fs.writeFileSync(path.join(imports, 'bad.cak'), Buffer.from('not-a-cak'));
  const scanner = {
    scanImport: () => ({
      imported: [],
      rejected: [{
        file: 'bad.cak',
        path: path.join(imports, 'bad.cak'),
        bytes: 9,
        scanCode: 'wrong-key',
        code: 'wrong-key',
        reason: 'key mismatch',
        fixable: true,
        fix: { id: 'rename', summary: 'Rename the file' }
      }],
      counts: { candidates: 1 },
      warnings: [],
      manifest: { cakOrder: [] }
    })
  };
  const service = createCakImportService({
    getGameRoot: () => path.join(imports, '..'),
    getModsRoot: () => path.join(imports, '..', 'mods'),
    isGameRunning: () => false,
    scanCakCollisions: () => ({ found: true, report: { sdbCollisions: [], collisions: [], filesByArchive: [] }, errors: [] }),
    getBackupsRoot: () => path.join(imports, '..', 'backups'),
    getRollbackRoot: () => path.join(imports, '..', 'rollback'),
    getJournal: () => null,
    scanner,
    fixes: {},
    log: () => {}
  });
  const scan = service.scan({ folder: imports, mode: 'add' });
  const plan = service.planFixes({ scanId: scan.scanId });
  assert.equal(plan.planned[0].executable, false);
  assert.equal(plan.planned[0].mustAsk, true);

  const applied = service.applyFixes({ scanId: scan.scanId, approve: true });
  assert.equal(applied.applied.length, 0);
  assert.equal(applied.mustAsk.length, 1);
  assert.match(applied.mustAsk[0].reason, /will not do it automatically/);
  assert.ok(fs.existsSync(path.join(imports, 'bad.cak')), 'the rejected file is untouched');
  assert.equal(fs.existsSync(path.join(imports, 'bad-2.cak')), false);
});

test('manifest normalization only repairs encoding and refuses to change meaning', (t) => {
  const { mods, service } = setup(t, { imported: ['old.cak'] });
  const manifest = path.join(mods, 'manifest.imported.json');
  fs.writeFileSync(manifest, '\uFEFF' + JSON.stringify({ version: 1, cakOrder: ['old.cak'], packageOrder: [] }), 'utf8');
  const result = service.normalizeImportedManifest({ approve: true });
  assert.equal(result.changed, true);
  const raw = fs.readFileSync(manifest, 'utf8');
  assert.equal(raw.charCodeAt(0) === 0xFEFF, false, 'no BOM');
  assert.deepEqual(JSON.parse(raw), { version: 1, cakOrder: ['old.cak'], packageOrder: [] });

  const broken = path.join(mods, 'manifest.imported.json');
  fs.writeFileSync(broken, '{not json', 'utf8');
  assert.throws(() => service.normalizeImportedManifest({ approve: true }), /not valid JSON/);
  assert.equal(fs.readFileSync(broken, 'utf8'), '{not json');
});

test('commit refuses a protected CAK even when it is outside the game manifests', (t) => {
  const { mods, imports, service } = setup(t, { imports: ['app-editor-BAKEME.cak'] });
  const scan = service.scan({ folder: imports, mode: 'add' });
  assert.throws(() => service.commit({ scanId: scan.scanId, cakOrder: ['app-editor-BAKEME.cak'] }), /classified "app-shared-bake"/);
  assert.equal(fs.existsSync(path.join(mods, 'app-editor-BAKEME.cak')), false);
});

test('commit refuses to import from the game mods folder itself', (t) => {
  const { mods, service } = setup(t, { mods: ['old.cak'] });
  const scan = service.scan({ folder: mods, mode: 'add' });
  assert.throws(() => service.commit({ scanId: scan.scanId, cakOrder: ['old.cak'] }), /outside the game mods folder/);
});

test('mode "add" removes stale imported entries that no longer exist and reports them', (t) => {
  const { mods, imports, service } = setup(t, {
    imported: ['stale.cak', 'old.cak'],
    mods: ['old.cak'],
    imports: ['new.cak']
  });
  const scan = service.scan({ folder: imports, mode: 'add' });
  const result = service.commit({ scanId: scan.scanId, cakOrder: ['new.cak'] });
  assert.deepEqual(result.staleRemoved, ['stale.cak']);
  const manifest = JSON.parse(fs.readFileSync(path.join(mods, 'manifest.imported.json'), 'utf8'));
  assert.deepEqual(manifest.cakOrder, ['old.cak', 'new.cak']);
  assert.ok(result.warnings.some((warning) => warning.includes('stale')));
});

test('case/Unicode-equivalent manifest names are refused before any write', (t) => {
  const { imports, service } = setup(t, {
    imported: ['Same.cak', 'same.cak'],
    mods: ['Same.cak'],
    imports: ['new.cak']
  });
  const scan = service.scan({ folder: imports, mode: 'add' });
  assert.throws(() => service.commit({ scanId: scan.scanId, cakOrder: ['new.cak'] }), /case\/Unicode collision/);
});

test('an unreadable imported manifest is refused instead of overwritten', (t) => {
  const { mods, imports, service } = setup(t, { imports: ['new.cak'] });
  const manifest = path.join(mods, 'manifest.imported.json');
  fs.writeFileSync(manifest, '{broken');
  const scan = service.scan({ folder: imports, mode: 'add' });
  assert.throws(() => service.commit({ scanId: scan.scanId, cakOrder: ['new.cak'] }), /not valid JSON/);
  assert.equal(fs.readFileSync(manifest, 'utf8'), '{broken');
  assert.equal(fs.existsSync(path.join(mods, 'new.cak')), false);
});
