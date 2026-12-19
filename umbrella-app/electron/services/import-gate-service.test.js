'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createImportGateService } = require('./import-gate-service');

function setup(t, options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-gate-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  fs.mkdirSync(path.join(game, 'mods'), { recursive: true });
  const gate = createImportGateService({
    getGameRoot: () => game,
    getAppDataRoot: () => path.join(root, 'appdata'),
    verifyBackupManifest: options.verifyBackupManifest
  });
  return { root, game, gate };
}

test('no CAKs skips the gate and allows install', (t) => {
  const { game, gate } = setup(t);
  const preflight = gate.preflight('wwe2k26');
  assert.equal(preflight.hasCaks, false);
  assert.equal(preflight.needsDecision, false);
  assert.equal(gate.assertInstallAllowed('wwe2k26').ok, true);
});

test('CAKs require an explicit skip or completed import decision', (t) => {
  const { game, gate } = setup(t);
  fs.writeFileSync(path.join(game, 'mods', 'old.cak'), 'cak');
  const preflight = gate.preflight('wwe2k26');
  assert.equal(preflight.hasCaks, true);
  assert.equal(preflight.needsDecision, true);
  assert.throws(() => gate.assertInstallAllowed('wwe2k26'), /Run the backup and import decision/);

  const skipped = gate.decide({ gameId: 'wwe2k26', decision: 'skip' });
  assert.equal(skipped.gate.status, 'skipped');
  assert.equal(gate.assertInstallAllowed('wwe2k26', skipped.gate.gateId).skipped, true);
  assert.throws(() => gate.assertInstallAllowed('wwe2k26', 'wrong-gate'), /does not match/);
});

test('a backup decision blocks install until the import completes', (t) => {
  const manifestSha256 = 'A'.repeat(64);
  const verified = [];
  const { game, gate } = setup(t, { verifyBackupManifest: (request) => { verified.push(request); return request.backupManifestSha256 === manifestSha256; } });
  fs.writeFileSync(path.join(game, 'mods', 'old.cak'), 'cak');
  const decided = gate.decide({ gameId: 'wwe2k26', decision: 'backup' });
  assert.equal(decided.gate.status, 'backup-started');
  assert.throws(() => gate.assertInstallAllowed('wwe2k26', decided.gate.gateId), /Finish or skip/);
  gate.complete({ gameId: 'wwe2k26', gateId: decided.gate.gateId, runId: 'run-1', backupManifestSha256: manifestSha256 });
  const allowed = gate.assertInstallAllowed('wwe2k26', decided.gate.gateId);
  assert.equal(allowed.skipped, false);
  assert.equal(allowed.gate.status, 'completed');
  assert.ok(verified.length >= 1, 'the completed decision is checked against the main-side verifier');
  assert.equal(verified[0].backupManifestSha256, manifestSha256);
});
