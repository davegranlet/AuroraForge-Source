'use strict';

// Aurora Forge — BakeMe pipeline tests (clean-room). All fixtures are
// synthetic; no game directory, input-set file or installed mod is read.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pipeline = require('../src/bakeme-pipeline.js');
const fx = require('./helpers/make-fixture.js');

function codes(result) {
  return result.errors.map((line) => line.split(':')[0]);
}

test('validate accepts a complete synthetic host root', () => {
  const dir = fx.tmpDir('bakeme-validate-ok-');
  const { root } = fx.makeHostRoot(dir);
  const result = pipeline.validate(root);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.errors.length, 0);
  assert.equal(result.counts.vanillaFiles, fx.VANILLA_FILES.length);
  assert.equal(result.counts.missingFromBakeMe, 0);
  assert.equal(result.counts.extraInBakeMe, fx.BAKEME_EXTRA.length);
  assert.equal(result.counts.jsfbChecked, fx.VANILLA_FILES.length + 1);
  assert.equal(result.counts.jsfbValid, result.counts.jsfbChecked);
  assert.equal(result.config.measured.PATHS.GamePath, 'C:\\\\Synthetic\\\\Game');
  assert.equal(result.config.measured.LABELS.LabelColor, 'FF00AA80');
  assert.equal(result.backups.nextFree, 1);
});

test('validate reports a missing vanilla file', () => {
  const dir = fx.tmpDir('bakeme-validate-missing-');
  const { root, bakeMe } = fx.makeHostRoot(dir);
  fs.unlinkSync(path.join(bakeMe, 'Roster', 'RefereeSelect.jsfb'));
  const result = pipeline.validate(root);
  assert.equal(result.ok, false);
  assert.deepEqual(result.completeness.missing, ['Roster/RefereeSelect.jsfb']);
  assert.ok(codes(result).includes('MISSING_FROM_BAKEME'));
});

test('validate reports missing required structure with distinct codes', () => {
  const empty = fx.tmpDir('bakeme-validate-empty-');
  const result = pipeline.validate(empty);
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('BAKEME_NOT_FOUND'));
  assert.ok(codes(result).includes('BACKUP_DATA_NOT_FOUND'));
  assert.ok(codes(result).includes('CONFIG_NOT_FOUND'));

  const noConfig = fx.tmpDir('bakeme-validate-noconfig-');
  fx.makeHostRoot(noConfig, { config: null });
  const withoutConfig = pipeline.validate(noConfig);
  assert.equal(withoutConfig.ok, false);
  assert.ok(codes(withoutConfig).includes('CONFIG_NOT_FOUND'));
  assert.equal(withoutConfig.counts.missingFromBakeMe, 0);
});

test('validate refuses a nonexistent root and throws ROOT_NOT_FOUND', () => {
  assert.throws(() => pipeline.validate(path.join(fx.tmpDir('bakeme-validate-noroot-'), 'absent')), (error) => {
    assert.equal(error.code, 'ROOT_NOT_FOUND');
    return true;
  });
});

test('validate detects the protected entitlement file', () => {
  const dir = fx.tmpDir('bakeme-validate-protected-');
  const { root, bakeMe } = fx.makeHostRoot(dir);
  fx.writeFile(path.join(bakeMe, 'Hide', 'HideCtrlData.hidelink.jsfb'), 'entitlement');
  const result = pipeline.validate(root);
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('PROTECTED_FILE_PRESENT'));
});

test('validate reports a corrupt JSFB file', () => {
  const dir = fx.tmpDir('bakeme-validate-corrupt-');
  const { root, bakeMe } = fx.makeHostRoot(dir);
  fx.writeFile(path.join(bakeMe, 'Roster', 'RefereeSelect.jsfb'), fx.makeCorruptJsfb());
  const result = pipeline.validate(root);
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('JSFB_INVALID'));
  assert.equal(result.counts.jsfbValid, result.counts.jsfbChecked - 1);
});

test('backup uses the first free slot, never overwrites, and refuses when full', () => {
  const dir = fx.tmpDir('bakeme-backup-numbering-');
  const { root } = fx.makeHostRoot(dir, { backups: [1, 3] });
  const sentinel = path.join(root, 'BACKUP_01.dat');
  const before = fs.readFileSync(sentinel);

  const result = pipeline.backup(root);
  assert.equal(result.ok, true);
  assert.equal(result.backupNumber, 2);
  assert.equal(path.basename(result.file), 'BACKUP_02.dat');
  assert.equal(fs.readFileSync(sentinel).equals(before), true, 'an existing backup was overwritten');
  assert.equal(result.verified, true);
  assert.equal(result.nextFree, 4);

  const full = fx.tmpDir('bakeme-backup-full-');
  fx.makeHostRoot(full);
  const numbers = [];
  for (let n = 1; n <= pipeline.MAX_BACKUPS; n += 1) numbers.push(n);
  fx.makeHostRoot(full, { backups: numbers });
  assert.throws(() => pipeline.backup(full), (error) => {
    assert.equal(error.code, 'BACKUP_EXHAUSTED');
    return true;
  });
  const validated = pipeline.validate(full);
  assert.equal(validated.backups.exhausted, true);
  assert.equal(validated.backups.nextFree, 0);
});

test('backup and restore round-trip byte-identically', () => {
  const dir = fx.tmpDir('bakeme-roundtrip-');
  const { root, bakeMe } = fx.makeHostRoot(dir);
  const before = fx.snapshotTree(bakeMe);

  const backedUp = pipeline.backup(root);
  assert.equal(backedUp.files, fx.VANILLA_FILES.length + fx.BAKEME_EXTRA.length);

  // Damage the live tree, then restore.
  fx.writeFile(path.join(bakeMe, 'Roster', 'RefereeSelect.jsfb'), 'damaged');
  fx.writeFile(path.join(bakeMe, 'Entrances', 'EntranceListData.jsfb'), 'damaged');

  const restored = pipeline.restore(root, backedUp.backupNumber);
  assert.equal(restored.ok, true);
  assert.equal(restored.restored, backedUp.files);
  assert.equal(restored.verified, true);
  assert.deepEqual(fx.snapshotTree(bakeMe), before);
});

test('restore creates a pre-restore snapshot that captures the damaged tree', () => {
  const dir = fx.tmpDir('bakeme-snapshot-');
  const { root, bakeMe } = fx.makeHostRoot(dir);
  const backedUp = pipeline.backup(root);

  const damaged = 'damaged-before-restore';
  fx.writeFile(path.join(bakeMe, 'Roster', 'RefereeSelect.jsfb'), damaged);
  const restored = pipeline.restore(root, backedUp.backupNumber);
  assert.equal(restored.ok, true);
  assert.ok(restored.snapshot && fs.existsSync(restored.snapshot), 'snapshot was not written');
  assert.match(path.basename(restored.snapshot), /^RESTORE_SNAPSHOT_.*\.dat$/);
  assert.equal(path.dirname(restored.snapshot), root, 'snapshot was written outside the root');

  const archive = require('../src/bakeme-archive.js');
  const entries = archive.readArchive(fs.readFileSync(restored.snapshot));
  const hit = entries.find((entry) => entry.name === 'Roster/RefereeSelect.jsfb');
  assert.equal(hit.data.toString('utf8'), damaged);
});

test('restore validates the backup number and the backup file', () => {
  const dir = fx.tmpDir('bakeme-restore-errors-');
  const { root } = fx.makeHostRoot(dir);
  for (const bad of [0, 100, -1, 'abc', '']) {
    assert.throws(() => pipeline.restore(root, bad), (error) => {
      assert.equal(error.code, 'INVALID_BACKUP_NUMBER');
      return true;
    });
  }
  assert.throws(() => pipeline.restore(root, 7), (error) => {
    assert.equal(error.code, 'BACKUP_NOT_FOUND');
    return true;
  });
});

test('apply stages the overlay into the target tree with byte parity', () => {
  const dir = fx.tmpDir('bakeme-apply-ok-');
  const target = fx.makeTargetTree(path.join(dir, 'game')).root;
  const overlay = fx.makeOverlay(path.join(dir, 'overlay'));
  const before = fx.snapshotTree(overlay.root);

  const result = pipeline.apply(target, overlay.root);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.written, fx.VANILLA_FILES.length);
  assert.equal(result.planned, fx.VANILLA_FILES.length);

  for (const rel of fx.VANILLA_FILES) {
    assert.ok(fs.readFileSync(path.join(target, ...rel.split('/')))
      .equals(fs.readFileSync(path.join(overlay.root, ...rel.split('/')))), rel);
  }
  assert.deepEqual(fx.snapshotTree(overlay.root), before);
});

test('apply fails closed when a target file is missing and writes nothing', () => {
  const dir = fx.tmpDir('bakeme-apply-missing-');
  const target = fx.makeTargetTree(path.join(dir, 'game')).root;
  fs.unlinkSync(path.join(target, 'Roster', 'RefereeSelect.jsfb'));
  const overlay = fx.makeOverlay(path.join(dir, 'overlay'));
  const before = fx.snapshotTree(target);

  const result = pipeline.apply(target, overlay.root);
  assert.equal(result.ok, false);
  assert.deepEqual(result.missing, ['Roster/RefereeSelect.jsfb']);
  assert.equal(result.written, 0);
  assert.deepEqual(fx.snapshotTree(target), before, 'apply wrote despite a missing target');
});

test('apply --allow-new creates missing destinations inside the target only', () => {
  const dir = fx.tmpDir('bakeme-apply-new-');
  const target = fx.makeTargetTree(path.join(dir, 'game')).root;
  fs.unlinkSync(path.join(target, 'Roster', 'RefereeSelect.jsfb'));
  const overlay = fx.makeOverlay(path.join(dir, 'overlay'), ['Roster/RefereeSelect.jsfb']);

  const result = pipeline.apply(target, overlay.root, { allowNew: true });
  assert.equal(result.ok, true);
  assert.equal(result.written, 1);
  assert.ok(fs.existsSync(path.join(target, 'Roster', 'RefereeSelect.jsfb')));
});

test('apply refuses an overlay that lives inside the target tree', () => {
  const dir = fx.tmpDir('bakeme-apply-inside-');
  const target = fx.makeTargetTree(path.join(dir, 'game')).root;
  const inside = fx.makeOverlay(path.join(target, 'overlay'));
  assert.throws(() => pipeline.apply(target, inside.root), (error) => {
    assert.equal(error.code, 'OVERLAY_INSIDE_TARGET');
    return true;
  });
});

test('apply refuses an overlay containing the protected file', () => {
  const dir = fx.tmpDir('bakeme-apply-protected-');
  const target = fx.makeTargetTree(path.join(dir, 'game')).root;
  const overlay = fx.makeOverlay(path.join(dir, 'overlay'), ['Characters/CharacterMapping.jsfb']);
  fx.writeFile(path.join(overlay.root, 'Hide', 'HideCtrlData.hidelink.jsfb'), 'entitlement');
  assert.throws(() => pipeline.apply(target, overlay.root), (error) => {
    assert.equal(error.code, 'PROTECTED_FILE_PRESENT');
    return true;
  });
});

test('apply writes nothing outside the target tree and leaves no temporaries', () => {
  const dir = fx.tmpDir('bakeme-apply-scope-');
  const target = fx.makeTargetTree(path.join(dir, 'game')).root;
  const overlay = fx.makeOverlay(path.join(dir, 'overlay'));
  const overlayBefore = fx.snapshotTree(overlay.root);
  const canary = fx.writeFile(path.join(dir, 'canary.txt'), 'outside-target');
  const canaryBefore = fs.readFileSync(canary);

  const result = pipeline.apply(target, overlay.root);
  assert.equal(result.ok, true);
  assert.equal(fs.readFileSync(canary).equals(canaryBefore), true, 'a file outside the target changed');
  assert.equal(fs.readFileSync(canary).toString('utf8'), 'outside-target');
  assert.deepEqual(fx.snapshotTree(overlay.root), overlayBefore, 'the overlay was modified');

  const leftovers = [];
  const walk = (abs) => {
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const child = path.join(abs, entry.name);
      if (entry.isDirectory()) walk(child);
      else if (entry.name.includes('.tmp-')) leftovers.push(entry.name);
    }
  };
  walk(target);
  assert.deepEqual(leftovers, []);
});

test('apply --dry-run plans without writing', () => {
  const dir = fx.tmpDir('bakeme-apply-dry-');
  const target = fx.makeTargetTree(path.join(dir, 'game')).root;
  const overlay = fx.makeOverlay(path.join(dir, 'overlay'));
  const before = fx.snapshotTree(target);
  const result = pipeline.apply(target, overlay.root, { dryRun: true });
  assert.equal(result.ok, true);
  assert.equal(result.dryRun, true);
  assert.equal(result.written, 0);
  assert.equal(result.planned, fx.VANILLA_FILES.length);
  assert.deepEqual(fx.snapshotTree(target), before);
});

test('isInside rejects traversal and equality', () => {
  assert.equal(pipeline.isInside('C:/root', 'C:/root/a'), true);
  assert.equal(pipeline.isInside('C:/root', 'C:/root/a/b'), true);
  assert.equal(pipeline.isInside('C:/root', 'C:/root'), false);
  assert.equal(pipeline.isInside('C:/root', 'C:/root/../evil'), false);
  assert.equal(pipeline.isInside('C:/root', 'C:/elsewhere'), false);
});

test('Config.ini set preserves unknown keys, comments and unknown sections', () => {
  const dir = fx.tmpDir('bakeme-config-keep-');
  const { root, config } = fx.makeHostRoot(dir);
  const original = fs.readFileSync(config, 'utf8');

  const result = pipeline.setConfigValue(config, 'PATHS', 'GamePath', 'D:/NewGame');
  assert.equal(result.ok, true);
  assert.equal(result.before, 'C:\\\\Synthetic\\\\Game');
  assert.equal(result.value, 'D:/NewGame');

  const after = fs.readFileSync(config, 'utf8');
  assert.ok(after.includes('GamePath=D:/NewGame'));
  assert.ok(after.includes('; synthetic Config.ini'), 'comment was dropped');
  assert.ok(after.includes('[UNMEASURED]'), 'unknown section was dropped');
  assert.ok(after.includes('KeepMe=preserved'), 'unknown key was dropped');
  assert.ok(after.includes('CakeviewPath=C:\\\\Synthetic\\\\CakeView.exe'), 'sibling key was changed');
  assert.equal(after === original, false);

  const reread = pipeline.readConfig(config);
  assert.equal(reread.sections.UNMEASURED.KeepMe, 'preserved');
  assert.equal(reread.measured.PATHS.GamePath, 'D:/NewGame');
  // No temporary file is left behind.
  assert.deepEqual(fs.readdirSync(root).filter((name) => name.includes('.tmp-')), []);
});

test('Config.ini set validates LabelColor and rejects unknown keys', () => {
  const dir = fx.tmpDir('bakeme-config-validate-');
  const { config } = fx.makeHostRoot(dir);
  assert.throws(() => pipeline.setConfigValue(config, 'LABELS', 'LabelColor', 'XYZ'), (error) => {
    assert.equal(error.code, 'INVALID_LABEL_COLOR');
    return true;
  });
  assert.throws(() => pipeline.setConfigValue(config, 'PATHS', 'NotAKey', '1'), (error) => {
    assert.equal(error.code, 'UNKNOWN_KEY');
    return true;
  });
  assert.throws(() => pipeline.setConfigValue(config, 'NOPE', 'K', '1'), (error) => {
    assert.equal(error.code, 'UNKNOWN_SECTION');
    return true;
  });
  const allowed = pipeline.setConfigValue(config, 'NOPE', 'K', '1', { allowUnknown: true });
  assert.equal(allowed.ok, true);
  assert.equal(pipeline.readConfig(config).sections.NOPE.K, '1');
});

test('Config.ini set preserves a UTF-8 BOM', () => {
  const dir = fx.tmpDir('bakeme-config-bom-');
  const { config } = fx.makeHostRoot(dir);
  const withBom = '\uFEFF' + fs.readFileSync(config, 'utf8');
  fs.writeFileSync(config, withBom, 'utf8');
  pipeline.setConfigValue(config, 'SDB', 'Language', 'FRA');
  const raw = fs.readFileSync(config);
  assert.equal(raw[0], 0xef);
  assert.equal(raw[1], 0xbb);
  assert.equal(raw[2], 0xbf);
  assert.equal(pipeline.readConfig(config).bom, true);
  assert.equal(pipeline.readConfig(config).measured.SDB.Language, 'FRA');
});

test('Config.ini set creates a missing file', () => {
  const dir = fx.tmpDir('bakeme-config-create-');
  const { config } = fx.makeHostRoot(dir, { config: null });
  const result = pipeline.setConfigValue(config, 'PATHS', 'GamePath', 'E:/Game');
  assert.equal(result.ok, true);
  assert.equal(pipeline.readConfig(config).measured.PATHS.GamePath, 'E:/Game');
});

test('handoff is a plan only and writes nothing', () => {
  const dir = fx.tmpDir('bakeme-handoff-');
  const { root } = fx.makeHostRoot(dir);
  const before = fx.snapshotTree(root);
  const result = pipeline.handoff(root);
  assert.equal(result.ok, true);
  assert.equal(result.dryRun, true);
  assert.equal(result.source, path.join(root, 'BakeMe'));
  assert.ok(result.baker.script.endsWith(path.join('cak-foundry', 'scripts', 'bake-v93-cli.js')));
  assert.deepEqual(fx.snapshotTree(root), before);
});
