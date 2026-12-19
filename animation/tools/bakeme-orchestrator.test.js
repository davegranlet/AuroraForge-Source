'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { applyBakeMeConfig } = require('./bakeme-orchestrator');

test('bakeme-orchestrator refuses its legacy independent SDB writer for 2K26', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-bakeme-orchestrator-'));
  const sourceBakeMe = path.join(temp, 'BakeMe');
  const outputBakeMe = path.join(temp, 'OutBakeMe');
  fs.mkdirSync(sourceBakeMe, { recursive: true });
  assert.throws(() => applyBakeMeConfig({
    sourceBakeMe,
    outputBakeMe,
    sdb: { relativePath: 'Sdb/ENG.sdb', id: 14000, text: 'Test 14000' },
  }), /legacy BakeMe SDB operation is not allowed for WWE 2K26.*shared ModsGoHere\/Sdb\/ENG\.sdb/);
  assert.equal(fs.existsSync(outputBakeMe), false, 'refusal happens before creating a secondary workspace');
});

test('bakeme-orchestrator applies the extended registration writers', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-bakeme-reg-'));
  const sourceBakeMe = path.join(temp, 'BakeMe');
  const outputBakeMe = path.join(temp, 'OutBakeMe');
  const oracleRoot = path.join(__dirname, '..', '..', 'umbrella-app', 'app', 'skeletons', '14000-base', 'BakeMe');
  fs.mkdirSync(path.join(sourceBakeMe, 'Stable'), { recursive: true });
  fs.copyFileSync(
    path.join(oracleRoot, 'Stable', 'TeamsTable.jsfb'),
    path.join(sourceBakeMe, 'Stable', 'TeamsTable.jsfb'),
  );

  const proof = applyBakeMeConfig({
    sourceBakeMe,
    outputBakeMe,
    teams: { relativePath: path.join('Stable', 'TeamsTable.jsfb'), templateTeamId: 100, newTeamId: 14000 },
  });

  const types = proof.operations.map((op) => op.type);
  assert.ok(types.includes('teams'));
  assert.ok(types.includes('teams-verify'));
  const verify = proof.operations.find((op) => op.type === 'teams-verify');
  assert.strictEqual(verify.report.found, true);
  assert.strictEqual(verify.report.index, 50);
  assert.ok(proof.changedFiles.some((file) => file.relative === 'Stable/TeamsTable.jsfb' && file.status === 'modified'));
});
