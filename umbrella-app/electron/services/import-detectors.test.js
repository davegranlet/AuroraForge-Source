'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { detectImportSource, POSITIONAL_ENTRANCE_IDS } = require('./import-detectors');
const { createImportRunService } = require('./import-run-service');

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

function temp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-detect-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function write(root, rel, content) {
  const file = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

test('Tribute shape: additive ids accepted, replacement ids and entitlement must-ask/quarantined', (t) => {
  const root = temp(t);
  write(root, 'BakeMe/Animation/CaeAdvanced/1014006.adefs', 'new');
  write(root, 'BakeMe/Animation/CaeAdvanced/1000645.adefs', 'old');
  write(root, 'BakeMe/Hide/HideCtrlData.hidelink.jsfb', 'entitlement');
  write(root, 'Config.ini', 'CakeviewPath=C:\\CakeView.exe');
  write(root, 'BACKUP_DATA/VANILLA/Animation/old.jsfb', 'reference');
  const plan = detectImportSource(root);
  assert.equal(plan.kind, 'tribute');
  assert.ok(plan.markers.includes('BakeMe'));
  const byPath = new Map(plan.items.map((item) => [item.relative.replace(/\\/g, '/'), item]));
  assert.equal(byPath.get('BakeMe/Animation/CaeAdvanced/1014006.adefs').status, 'accepted');
  assert.equal(byPath.get('BakeMe/Animation/CaeAdvanced/1000645.adefs').status, 'must-ask');
  assert.equal(byPath.get('BakeMe/Hide/HideCtrlData.hidelink.jsfb').status, 'quarantined');
  assert.equal(byPath.get('Config.ini').status, 'quarantined');
  assert.equal(byPath.get('BACKUP_DATA/VANILLA/Animation/old.jsfb').status, 'quarantined');
  assert.equal(plan.counts.accepted, 1);
  assert.ok(plan.counts.mustAsk >= 1);
  assert.equal(plan.planOnly, true);
});

test('Gorilla payload checks verify SHA-256 and positional entrance ids are must-ask', (t) => {
  const root = temp(t);
  const payload = Buffer.from('payload-bytes');
  write(root, 'Data/Payload/BakeMe/Animation/CaeAdvanced/1000856.adefs', payload);
  write(root, 'Manual Install/BakeMe/Animation/CaeAdvanced/1000856.adefs', payload);
  write(root, 'Data/entrances.json', JSON.stringify([{ id: 856, name: 'MURPHY' }]));
  write(root, 'Data/payload_checks.json', JSON.stringify([{ path: 'Animation/CaeAdvanced/1000856.adefs', sha256: sha256(payload) }]));
  write(root, 'installer.cmd', 'do not run');
  const plan = detectImportSource(root);
  assert.equal(plan.kind, 'gorilla');
  const payloadRow = plan.items.find((item) => item.relative.replace(/\\/g, '/') === 'Data/Payload/BakeMe/Animation/CaeAdvanced/1000856.adefs');
  assert.equal(payloadRow.status, 'must-ask');
  assert.match(payloadRow.reason, /Positional stock entrance index 856.*MURPHY/);
  assert.equal(POSITIONAL_ENTRANCE_IDS.get(856), 'MURPHY');
  assert.equal(plan.items.find((item) => item.relative === 'installer.cmd').status, 'quarantined');
});

test('Gorilla hash mismatch and malformed manifest are quarantined', (t) => {
  const root = temp(t);
  write(root, 'Data/Payload/BakeMe/Animation/CaeAdvanced/1014006.adefs', 'real');
  write(root, 'Data/payload_checks.json', JSON.stringify([{ path: 'Animation/CaeAdvanced/1014006.adefs', sha256: '0'.repeat(64) }]));
  const mismatch = detectImportSource(root);
  const row = mismatch.items.find((item) => item.relative.replace(/\\/g, '/').endsWith('1014006.adefs'));
  assert.equal(row.status, 'quarantined');
  assert.match(row.reason, /does not match payload_checks/);

  const bad = temp(t);
  write(bad, 'Data/payload_checks.json', '{broken');
  write(bad, 'Data/Payload/BakeMe/x.jsfb', 'x');
  const malformed = detectImportSource(bad);
  assert.equal(malformed.kind, 'gorilla-invalid');
  assert.ok(malformed.items.every((item) => item.status === 'quarantined'));
});

test('Discovery data is recognized; extracted tree and scripts are quarantined', (t) => {
  const data = temp(t);
  write(data, 'discovery data/UI/Menu.jsfb', 'ui');
  write(data, 'discovery data/scripts/run.ps1', 'script');
  const plan = detectImportSource(data);
  assert.equal(plan.kind, 'discovery');
  assert.equal(plan.items.find((item) => item.relative.replace(/\\/g, '/').endsWith('UI/Menu.jsfb')).status, 'must-ask');
  assert.equal(plan.items.find((item) => item.relative.replace(/\\/g, '/').includes('scripts')).status, 'quarantined');

  const extractedParent = temp(t);
  const extracted = path.join(extractedParent, 'discovery');
  write(extracted, 'Audio/foo.jsfb', 'x');
  write(extracted, 'Characters/foo.jsfb', 'y');
  const tree = detectImportSource(extracted);
  assert.equal(tree.kind, 'discovery-extracted-tree');
  assert.equal(tree.items.every((item) => item.status === 'quarantined'), true);
});

test('unknown/malformed sources are quarantined with no accepted files', (t) => {
  const root = temp(t);
  write(root, 'random.txt', 'hello');
  write(root, 'image.png', 'not a mod');
  const plan = detectImportSource(root);
  assert.equal(plan.kind, 'unknown');
  assert.equal(plan.counts.accepted, 0);
  assert.equal(plan.counts.quarantined, 2);
  assert.equal(plan.items.every((item) => item.status === 'quarantined'), true);
});

test('prop/weapon detection uses Type=2 and does not mislabel malformed, bare or mixed payloads', (t) => {
  const type2 = temp(t);
  write(type2, '201050_Chair/profile.json', JSON.stringify({ Type: 2 }));
  write(type2, '201050_Chair/201050_Chair.mcd', 'mcd');
  const type2Plan = detectImportSource(type2);
  assert.equal(type2Plan.payloadClass, 'prop-weapon-package');
  assert.match(type2Plan.items[0].reason, /Type=2/);

  const malformed = temp(t);
  write(malformed, 'broken/profile.json', '{not json');
  write(malformed, 'broken/broken.mcd', 'mcd');
  write(malformed, 'broken/broken.mtls', 'mtls');
  const malformedPlan = detectImportSource(malformed);
  assert.notEqual(malformedPlan.payloadClass, 'character-model-payload');
  assert.equal(malformedPlan.payloadClass, 'unverified-model-prop-payload');
  assert.doesNotMatch(malformedPlan.items[0].missingAdapter, /^character model$/);

  const bare = temp(t);
  write(bare, '201050_Chair/201050_Chair.mcd', 'mcd');
  const barePlan = detectImportSource(bare);
  assert.equal(barePlan.payloadClass, 'unverified-model-prop-payload');
  assert.notEqual(barePlan.payloadClass, 'character-model-payload');

  const mixed = temp(t);
  write(mixed, 'model/BaseModel/baseModel.mcd', 'mcd');
  write(mixed, 'model/Default_Attire/Attire.mcd', 'mcd');
  write(mixed, 'model/profile.json', JSON.stringify({ Type: 2, WeaponData: { weapon_id: 201001 } }));
  const mixedPlan = detectImportSource(mixed);
  assert.equal(mixedPlan.payloadClass, 'mixed-model-prop-payload');
  assert.notEqual(mixedPlan.payloadClass, 'prop-weapon-package');
  assert.match(mixedPlan.items[0].reason, /Mixed/);
});

test('run service planSource returns the dry-run plan without creating a run or writing', (t) => {  const root = temp(t);
  const game = path.join(root, 'game');
  const appdata = path.join(root, 'appdata');
  fs.mkdirSync(path.join(game, 'mods'), { recursive: true });
  write(root, 'source/BakeMe/Animation/CaeAdvanced/1014006.adefs', 'new');
  const service = createImportRunService({
    getGameRoot: () => game,
    getAppDataRoot: () => appdata,
    backupService: {}, stageService: {}, cakImport: {},
    log: () => {}
  });
  const plan = service.planSource({ sourcePath: path.join(root, 'source') });
  assert.equal(plan.planOnly, true);
  assert.equal(plan.noWrites, true);
  assert.equal(plan.kind, 'tribute');
  assert.equal(fs.existsSync(path.join(appdata, 'AuroraForge')), false, 'dry-run creates no run folder');
  assert.equal(fs.readFileSync(path.join(root, 'source', 'BakeMe', 'Animation', 'CaeAdvanced', '1014006.adefs'), 'utf8'), 'new');
});
