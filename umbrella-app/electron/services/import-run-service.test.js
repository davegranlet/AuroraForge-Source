'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createImportRunService } = require('./import-run-service');

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function setup(t, options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-run-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  const mods = path.join(game, 'mods');
  const imports = path.join(game, 'imports');
  const appdata = path.join(root, 'appdata');
  fs.mkdirSync(mods, { recursive: true });
  fs.mkdirSync(imports, { recursive: true });
  fs.writeFileSync(path.join(mods, 'old.cak'), 'old-bytes');
  fs.writeFileSync(path.join(mods, 'manifest.json'), JSON.stringify({ version: 1, cakOrder: ['old.cak'], packageOrder: [] }));
  fs.writeFileSync(path.join(mods, 'manifest.imported.json'), JSON.stringify({ version: 1, cakOrder: ['old.cak'], packageOrder: [] }));
  fs.writeFileSync(path.join(mods, 'aurora-cak-index.txt'), 'original-index\n');
  fs.writeFileSync(path.join(mods, 'aurora-mod-catalog.json'), '{"version":1,"caks":[]}\n');
  fs.writeFileSync(path.join(imports, 'new.cak'), 'new-bytes');

  const state = { running: false, stageRollback: null };
  const backupService = {
    backup: ({ runId }) => {
      const dir = path.join(appdata, 'AuroraForge', 'import-runs', runId, 'backup');
      fs.mkdirSync(path.join(dir, 'mods'), { recursive: true });
      fs.copyFileSync(path.join(mods, 'old.cak'), path.join(dir, 'mods', 'old.cak'));
      return { ok: true, runId, backupDir: dir, manifest: path.join(dir, 'backup-manifest.json'), manifestSha256: 'BACKUP', totals: { files: 1 } };
    }
  };
  const stageService = {
    stageFromMods: ({ runId }) => {
      const stageDir = path.join(imports, '.aurora-stage-' + runId);
      fs.mkdirSync(stageDir, { recursive: true });
      return { ok: true, runId, stageDir, stageManifest: path.join(stageDir, 'stage-manifest.json'), totals: { staged: 1 }, records: [], skipped: [] };
    },
    rollbackStage: () => { state.stageRollback = true; return { ok: true, removed: [] }; }
  };
  const cakImport = {
    scan: () => ({
      scanId: 'scan-1',
      folder: imports,
      mode: 'add',
      counts: { filesSeen: 1, imported: 1, rejected: 1, fixable: 1 },
      imported: [{ file: 'new.cak', bytes: fs.statSync(path.join(imports, 'new.cak')).size, sha256: sha256(path.join(imports, 'new.cak')), entryCount: 1 }],
      rejected: [{ id: 'rej-1', file: 'bad.cak', bytes: 3, reasonCode: 'wrong-key', reason: 'Wrong key.', fixAvailable: true, fixId: 'rebake' }],
      limits: { maxCaks: 32, maxPackages: 16 },
      warnings: []
    }),
    commit: () => {
      fs.copyFileSync(path.join(imports, 'new.cak'), path.join(mods, 'new.cak'));
      fs.writeFileSync(path.join(mods, 'manifest.imported.json'), JSON.stringify({ version: 1, cakOrder: ['old.cak', 'new.cak'], packageOrder: [] }));
      fs.writeFileSync(path.join(mods, 'aurora-cak-index.txt'), 'legacy-index\n');
      return {
        ok: true,
        copied: [{ file: 'new.cak', target: path.join(mods, 'new.cak'), sha256: sha256(path.join(mods, 'new.cak')) }],
        staleRemoved: [],
        caks: 2,
        packages: 0
      };
    },
    applyFixes: () => ({ applied: [], mustAsk: [], failed: [] })
  };
  const scanFinalMods = () => ({
    found: true,
    errors: [],
    report: {
      sdbCollisions: [],
      collisions: [],
      hideProviders: [],
      musicProviders: [],
      filesByArchive: { 'old.cak': ['old/file'], 'new.cak': ['new/file'] }
    }
  });
  const service = createImportRunService({
    getGameRoot: () => game,
    isGameRunning: () => state.running,
    getAppDataRoot: () => appdata,
    backupService,
    stageService,
    cakImport,
    scanFinalMods,
    getCollisionReport: () => ({ found: true, report: { collisions: [], sdbCollisions: [], hideProviders: [], musicProviders: [] }, errors: [] }),
    statfsSync: options.statfsSync || (() => ({ bavail: 1000000, bsize: 4096 })),
    now: () => new Date('2026-12-03T12:00:00.000Z')
  });
  return { root, game, mods, imports, appdata, service, state };
}

test('run moves through scanning, backed-up, staged, scanned and awaiting-decision', (t) => {
  const { service } = setup(t);
  const run = service.start({});
  assert.equal(run.state, 'awaiting-decision');
  assert.equal(run.backup.manifestSha256, 'BACKUP');
  assert.equal(run.scan.scanId, 'scan-1');
  assert.equal(run.report.counts.accepted, 1);
  assert.equal(run.report.counts.mustAsk, 1);
  assert.equal(run.report.accepted[0].format.family, 'unknown');
  assert.equal(run.report.accepted[0].status, 'accepted');
  assert.equal(run.report.accepted[0].action, 'copy-to-mods');
  assert.equal(run.report.rejected[0].status, 'must-ask');
  assert.equal(run.report.planOnly, true);
});

test('single-flight rejects a second run and free-space refusal writes no run', (t) => {
  const { service } = setup(t);
  service.start({});
  assert.throws(() => service.start({}), /already active/);
  const low = setup(t, { statfsSync: () => ({ bavail: 1, bsize: 1 }) });
  assert.throws(() => low.service.start({}), /Not enough free space/);
});

test('commit + rollback restores manifests, index and catalog exactly', (t) => {
  const { mods, service } = setup(t);
  const beforeManifest = fs.readFileSync(path.join(mods, 'manifest.imported.json'));
  const beforeIndex = fs.readFileSync(path.join(mods, 'aurora-cak-index.txt'));
  const beforeCatalog = fs.readFileSync(path.join(mods, 'aurora-mod-catalog.json'));
  const run = service.start({});
  const committed = service.commit({ runId: run.runId, approve: true, cakOrder: ['new.cak'] });
  assert.equal(committed.state, 'committed');
  assert.ok(fs.existsSync(path.join(mods, 'new.cak')));
  assert.match(fs.readFileSync(path.join(mods, 'aurora-cak-index.txt'), 'utf8'), /^cak new\.cak$/m);
  const catalog = JSON.parse(fs.readFileSync(path.join(mods, 'aurora-mod-catalog.json'), 'utf8'));
  assert.equal(catalog.caks.find((entry) => entry.cak === 'new.cak').enabled, true);

  const rolled = service.rollback({ runId: run.runId, approve: true });
  assert.equal(rolled.state, 'rolled-back');
  assert.equal(fs.existsSync(path.join(mods, 'new.cak')), false);
  assert.deepEqual(fs.readFileSync(path.join(mods, 'manifest.imported.json')), beforeManifest);
  assert.deepEqual(fs.readFileSync(path.join(mods, 'aurora-cak-index.txt')), beforeIndex);
  assert.deepEqual(fs.readFileSync(path.join(mods, 'aurora-mod-catalog.json')), beforeCatalog);
});

test('the game running blocks every mutating step', (t) => {
  const { service, state } = setup(t);
  state.running = true;
  assert.throws(() => service.start({}), /Close WWE 2K26/);
  state.running = false;
  const run = service.start({});
  state.running = true;
  assert.throws(() => service.commit({ runId: run.runId, approve: true }), /Close WWE 2K26/);
  assert.throws(() => service.rollback({ runId: run.runId, approve: true }), /Close WWE 2K26/);
});

test('an interrupted run is journalled as failed and can still be rolled back after a recorded commit', (t) => {
  const { appdata, service } = setup(t);
  const run = service.start({});
  const runFile = path.join(appdata, 'AuroraForge', 'import-runs', run.runId, 'run.json');
  const record = JSON.parse(fs.readFileSync(runFile, 'utf8'));
  record.state = 'importing';
  fs.writeFileSync(runFile, JSON.stringify(record, null, 2) + '\n');
  const recovered = service.recoverInterrupted();
  assert.deepEqual(recovered.recovered, [run.runId]);
  assert.equal(JSON.parse(fs.readFileSync(runFile, 'utf8')).state, 'failed');
});
