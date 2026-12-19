'use strict';
// Tests for recording editor saves on the active prompt project.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { recordStudioSave, SHARED_SDB } = require('./studio-project-record');

function tempProject(project) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-studio-record-'));
  const file = path.join(dir, 'project.json');
  fs.writeFileSync(file, JSON.stringify(project, null, 2), 'utf8');
  return { dir, file };
}

function baseProject(overrides = {}) {
  return {
    schema: 'auroraforge-not-tribute-project-v1',
    game: 'WWE 2K26',
    workflow: {
      editor_results: [],
      editor_route: { status: 'planned', shared_sdb: SHARED_SDB, steps: ['brief', 'editor-save'] },
      package_verification: { status: 'not-run', evidence: [] },
      game_verification: { status: 'not-run', owner_observation_required: true, evidence: [] },
      package_verified: false,
      game_verified: false,
      ...overrides,
    },
  };
}

test('no active project: the editor result is returned untouched', () => {
  const result = { ok: true, root: 'C:/out.cak', sha256: 'ABC' };
  const returned = recordStudioSave({ projectFile: null, operation: 'cak-bake', result });
  assert.strictEqual(returned, result);
  assert.strictEqual(returned.studioProjectRecorded, undefined);
});

test('active project: a bake appends a receipt and keeps acceptance flags false', () => {
  const { file } = tempProject(baseProject());
  const returned = recordStudioSave({
    projectFile: file,
    operation: 'cak-bake',
    wrestlerId: null,
    result: {
      ok: true,
      outputPath: 'C:/Builds/MyMod.cak',
      root: 'C:/Builds/MyMod.cak',
      sha256: 'DEADBEEF'.repeat(8),
      receipt: { bytes: 1234, fileCount: 3, verified: true, payloadVerified: true },
    },
    now: () => '2026-11-08T00:00:00.000Z',
  });
  assert.strictEqual(returned.studioProjectRecorded, true);
  assert.strictEqual(returned.ok, true);

  const project = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.strictEqual(project.workflow.editor_results.length, 1);
  const entry = project.workflow.editor_results[0];
  assert.strictEqual(entry.operation, 'cak-bake');
  assert.strictEqual(entry.wrestlerId, null);
  assert.strictEqual(entry.saved_at, '2026-11-08T00:00:00.000Z');
  assert.strictEqual(entry.root, 'C:/Builds/MyMod.cak');
  assert.strictEqual(entry.sha256, 'DEADBEEF'.repeat(8));
  assert.deepStrictEqual(entry.receipt, { bytes: 1234, fileCount: 3, verified: true, payloadVerified: true });
  assert.strictEqual(project.workflow.package_verified, false);
  assert.strictEqual(project.workflow.game_verified, false);
  assert.strictEqual(project.workflow.package_verification.status, 'not-run');
  assert.strictEqual(project.workflow.game_verification.status, 'not-run');
});

test('a workshop manifest receipt is appended and still claims no acceptance', () => {
  const { file } = tempProject(baseProject());
  const returned = recordStudioSave({
    projectFile: file,
    operation: 'workshop-save-manifest',
    result: {
      ok: true,
      operation: { id: 'op-1', target: 'C:/Game/mods/manifest.json', previousSha256: 'AA', installedSha256: 'BB' },
      manifest: { present: true, valid: true, caks: [], packages: [] },
      root: 'C:/Game/mods/manifest.json',
      sha256: 'BB',
      receipt: {
        manifestPath: 'C:/Game/mods/manifest.json',
        caks: 2,
        packages: 1,
        previousSha256: 'AA',
        backup: 'C:/rollback/manifest.json',
        operationId: 'op-1'
      }
    },
    now: () => '2026-11-08T01:00:00.000Z',
  });
  assert.strictEqual(returned.studioProjectRecorded, true);
  assert.deepStrictEqual(returned.manifest, { present: true, valid: true, caks: [], packages: [] });

  const project = JSON.parse(fs.readFileSync(file, 'utf8'));
  const entry = project.workflow.editor_results[0];
  assert.strictEqual(entry.operation, 'workshop-save-manifest');
  assert.strictEqual(entry.saved_at, '2026-11-08T01:00:00.000Z');
  assert.strictEqual(entry.root, 'C:/Game/mods/manifest.json');
  assert.strictEqual(entry.sha256, 'BB');
  assert.deepStrictEqual(entry.receipt, {
    manifestPath: 'C:/Game/mods/manifest.json',
    caks: 2,
    packages: 1,
    previousSha256: 'AA',
    backup: 'C:/rollback/manifest.json',
    operationId: 'op-1'
  });
  assert.strictEqual(project.workflow.package_verified, false);
  assert.strictEqual(project.workflow.game_verified, false);
  assert.strictEqual(project.workflow.package_verification.status, 'not-run');
  assert.strictEqual(project.workflow.game_verification.status, 'not-run');
});

test('a later save invalidates earlier acceptance without rewriting evidence', () => {
  const { file } = tempProject(baseProject({ package_verified: true, game_verified: true }));
  recordStudioSave({ projectFile: file, operation: 'dds-converter', result: { root: 'C:/tex' } });
  const project = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.strictEqual(project.workflow.package_verified, false);
  assert.strictEqual(project.workflow.game_verified, false);
  assert.strictEqual(project.workflow.editor_results.length, 1);
});

test('legacy project without workflow planning fields is upgraded in place', () => {
  const { file } = tempProject({ schema: 'legacy', workflow: { editor_results: [] } });
  recordStudioSave({ projectFile: file, operation: 'entry-write', wrestlerId: 14002, result: { root: 'C:/x' } });
  const project = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.strictEqual(project.workflow.editor_route.shared_sdb, SHARED_SDB);
  assert.strictEqual(project.workflow.package_verification.status, 'not-run');
  assert.strictEqual(project.workflow.game_verification.owner_observation_required, true);
  assert.strictEqual(project.workflow.editor_results[0].wrestlerId, 14002);
});

test('the shared SDB path stays singular and is never duplicated', () => {
  const { file } = tempProject(baseProject());
  recordStudioSave({ projectFile: file, operation: 'cak-bake', result: {} });
  recordStudioSave({ projectFile: file, operation: 'audio-package-build', result: {} });
  const project = JSON.parse(fs.readFileSync(file, 'utf8'));
  const serialized = JSON.stringify(project.workflow.editor_route);
  assert.strictEqual(project.workflow.editor_route.shared_sdb, SHARED_SDB);
  assert.strictEqual((serialized.match(/ModsGoHere\/Sdb\/ENG\.sdb/g) || []).length, 1);
});

test('an unreadable project record returns a warning instead of losing the save result', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-studio-bad-'));
  const file = path.join(dir, 'project.json');
  fs.writeFileSync(file, '{ not json', 'utf8');
  const returned = recordStudioSave({ projectFile: file, operation: 'cak-bake', result: { ok: true, root: 'C:/x.cak' } });
  assert.strictEqual(returned.studioProjectRecorded, false);
  assert.match(returned.studioProjectWarning, /could not be updated/);
  assert.strictEqual(returned.ok, true);
  assert.strictEqual(returned.root, 'C:/x.cak');
  assert.strictEqual(fs.readFileSync(file, 'utf8'), '{ not json', 'the broken file must not be overwritten');
});
