'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createModsWorkspaceService } = require('./mods-workspace-service');
const { createModsBackupService } = require('./mods-backup-service');

function setup(t, options = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-mods-backup-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const mods = path.join(base, 'ModsGoHere');
  fs.mkdirSync(path.join(mods, 'pac', 'entrance'), { recursive: true });
  fs.writeFileSync(path.join(mods, 'pac', 'entrance', '273.pac'), Buffer.from('original-pac'));
  fs.writeFileSync(path.join(mods, 'aurora-mod.cak'), Buffer.from('original-cak'));
  const workspace = createModsWorkspaceService({ userDataPath: path.join(base, 'userData'), documentsPath: path.join(base, 'Documents') });
  workspace.setRoot(mods);
  const backup = createModsBackupService({ workspace, keep: options.keep || 20, maxAutoBytes: options.maxAutoBytes });
  return { base, mods, workspace, backup };
}

test('a snapshot records the whole folder and stores each file once', (t) => {
  const { backup } = setup(t);
  const first = backup.snapshot({ reason: 'manual' });
  assert.equal(first.totals.files, 2);
  assert.ok(first.totals.bytes > 0);

  const second = backup.snapshot({ reason: 'manual' });
  assert.equal(second.totals.blobsStored, 0, 'unchanged files are reused, not copied again');
  assert.equal(second.totals.blobsReused, 2);

  const list = backup.list();
  assert.equal(list.length, 2);
  assert.equal(list[0].id, second.id, 'newest first');
});

test('restoring puts the previous bytes back and keeps a way to undo the restore', (t) => {
  const { mods, backup } = setup(t);
  const taken = backup.snapshot({ reason: 'manual' });
  fs.writeFileSync(path.join(mods, 'aurora-mod.cak'), Buffer.from('broken-edit'));

  const result = backup.restore(taken.id, { confirm: true });
  assert.equal(result.restored, 1);
  assert.equal(result.unchanged, 1);
  assert.equal(fs.readFileSync(path.join(mods, 'aurora-mod.cak'), 'utf8'), 'original-cak');
  assert.ok(result.safetySnapshot, 'the restore itself is undoable');

  const safety = backup.readManifest(result.safetySnapshot);
  assert.equal(safety.reason, 'before-restore');
});

test('restore refuses to run without explicit confirmation', (t) => {
  const { backup } = setup(t);
  const taken = backup.snapshot({ reason: 'manual' });
  assert.throws(() => backup.restore(taken.id, {}), /explicit confirmation/);
});

test('files added after a snapshot are reported, never deleted', (t) => {
  const { mods, backup } = setup(t);
  const taken = backup.snapshot({ reason: 'manual' });
  fs.writeFileSync(path.join(mods, 'new-mod.cak'), Buffer.from('new'));

  const result = backup.restore(taken.id, { confirm: true });
  assert.deepEqual(result.untracked, ['new-mod.cak']);
  assert.ok(fs.existsSync(path.join(mods, 'new-mod.cak')), 'the new file survives the restore');
});

test('a damaged backup refuses to restore instead of writing bad data', (t) => {
  const { base, mods, backup } = setup(t);
  const taken = backup.snapshot({ reason: 'manual' });
  const manifest = backup.readManifest(taken.id);
  const blob = path.join(base, 'AuroraForge-Backups', 'blobs', manifest.files.find((file) => file.path === 'aurora-mod.cak').sha256.toLowerCase());
  fs.writeFileSync(blob, 'tampered');
  fs.writeFileSync(path.join(mods, 'aurora-mod.cak'), 'current');

  assert.throws(() => backup.restore(taken.id, { confirm: true }), /damaged/);
});

test('pruning keeps the newest snapshots and drops unreferenced data', (t) => {
  const { base, mods, backup } = setup(t, { keep: 2 });
  fs.writeFileSync(path.join(mods, 'only-old.cak'), 'unique-to-the-first-snapshot');
  const ids = [];
  ids.push(backup.snapshot({ reason: 'manual' }).id);

  fs.rmSync(path.join(mods, 'only-old.cak'));
  fs.writeFileSync(path.join(mods, 'second.cak'), 'two');
  ids.push(backup.snapshot({ reason: 'manual' }).id);
  fs.writeFileSync(path.join(mods, 'third.cak'), 'three');
  ids.push(backup.snapshot({ reason: 'manual' }).id);

  const list = backup.list();
  assert.equal(list.length, 2, 'only the retention window is kept');
  assert.equal(list[0].id, ids[2]);

  const blobDir = path.join(base, 'AuroraForge-Backups', 'blobs');
  const remaining = fs.readdirSync(blobDir);
  const orphanHash = require('node:crypto').createHash('sha256').update('unique-to-the-first-snapshot').digest('hex');
  assert.ok(!remaining.includes(orphanHash), 'data used only by a pruned snapshot is removed');
});

test('the automatic restore point is created once and only again after a real change', (t) => {
  const { mods, backup } = setup(t);
  const first = backup.autoSnapshotIfChanged();
  assert.equal(first.created, true);

  const second = backup.autoSnapshotIfChanged();
  assert.equal(second.created, false, 'no new snapshot when nothing changed');

  fs.writeFileSync(path.join(mods, 'aurora-mod.cak'), 'changed');
  const third = backup.autoSnapshotIfChanged();
  assert.equal(third.created, true);
  assert.equal(backup.list()[0].reason, 'automatic');
});

test('a library larger than the automatic limit is left alone instead of freezing startup', (t) => {
  const { backup } = setup(t, { maxAutoBytes: 4 });
  const result = backup.autoSnapshotIfChanged();
  assert.equal(result.created, false);
  assert.equal(result.skipped, 'too-large');
  assert.ok(result.bytes > 4);
  assert.equal(backup.list().length, 0, 'no snapshot was written');
});
