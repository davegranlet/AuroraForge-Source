'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { scanImportChildren } = require('./import-child-scan');
const { detectImportSource } = require('./import-detectors');
const { classifyMod } = require('./additive-entrance-converter');
const { createImportRunService } = require('./import-run-service');
const { createStockCsaVariantReader } = require('./stock-csa-variant');

const STOCK_CSA = path.join(__dirname, '..', '..', 'app', 'skeletons', '14000-base', 'BakeMe', 'Cutscene', 'CsaDatabase.jsfb');
const stockCsaVariant = createStockCsaVariantReader(STOCK_CSA);
const singleVariant = () => ({ variant: 'Single', group: 'Default' });

function temp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-child-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function write(root, rel, content) {
  const file = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function phaseFiles(root, id, exts = ['adefs', 'clips', 'jsfb']) {
  const phases = ['10', '11', '12', '13', '14'];
  for (const phase of phases) {
    const pair = `${phase}${String(id).padStart(5, '0')}`;
    if (exts.includes('adefs')) write(root, `Animation/CaeAdvanced/${pair}.adefs`, `${phase}-adefs`);
    if (exts.includes('clips')) write(root, `Animation/CaeAdvanced/${pair}.clips`, `${phase}-clips`);
    if (exts.includes('jsfb')) write(root, `Cutscene/CaeAdvanced/${pair}.jsfb`, `${phase}-jsfb`);
  }
}

function scan(root, options = {}) {
  return scanImportChildren(root, {
    detectImportSource,
    classifyAdditive: classifyMod,
    stockCsaVariant,
    scan: { imported: [], rejected: [] },
    ...options
  });
}

function serviceFor(game, appdata) {
  const imports = path.join(game, 'imports');
  fs.mkdirSync(path.join(game, 'mods'), { recursive: true });
  fs.mkdirSync(imports, { recursive: true });
  fs.writeFileSync(path.join(game, 'mods', 'old.cak'), 'old-bytes');
  fs.writeFileSync(path.join(game, 'mods', 'manifest.json'), JSON.stringify({ version: 1, cakOrder: ['old.cak'], packageOrder: [] }));
  fs.writeFileSync(path.join(game, 'mods', 'manifest.imported.json'), JSON.stringify({ version: 1, cakOrder: ['old.cak'], packageOrder: [] }));
  const backupService = { backup: ({ runId }) => ({ ok: true, runId, backupDir: path.join(appdata, 'backup-' + runId), manifest: path.join(appdata, 'backup-' + runId, 'manifest.json'), manifestSha256: 'BACKUP', totals: { files: 1 } }) };
  const stageService = { stageFromMods: ({ runId }) => ({ ok: true, runId, stageDir: path.join(appdata, 'stage-' + runId), stageManifest: path.join(appdata, 'stage-' + runId, 'manifest.json'), totals: { staged: 1 }, records: [], skipped: [] }) };
  const cakImport = {
    scan: () => {
      const imported = fs.existsSync(path.join(imports, 'new.cak'))
        ? [{ file: 'new.cak', bytes: fs.statSync(path.join(imports, 'new.cak')).size, sha256: sha256(path.join(imports, 'new.cak')), entryCount: 1 }]
        : [];
      return { scanId: 'scan-1', folder: imports, mode: 'add', counts: { filesSeen: imported.length, imported: imported.length, rejected: 0, fixable: 0 }, imported, rejected: [], limits: { maxCaks: 32, maxPackages: 16 }, warnings: [] };
    },
    commit: () => ({ ok: true, copied: [], staleRemoved: [], caks: 1, packages: 0 }),
    applyFixes: () => ({ applied: [], mustAsk: [], failed: [] })
  };
  return createImportRunService({
    getGameRoot: () => game,
    getAppDataRoot: () => appdata,
    backupService,
    stageService,
    cakImport,
    additiveConverter: { classifyMod, stockCsaVariant },
    stockCsaVariant,
    scanFinalMods: () => ({ found: true, errors: [], report: { sdbCollisions: [], collisions: [], hideProviders: [], musicProviders: [], filesByArchive: { 'old.cak': [] } } }),
    getCollisionReport: () => ({ found: true, report: { collisions: [], sdbCollisions: [], hideProviders: [], musicProviders: [] }, errors: [] }),
    statfsSync: () => ({ bavail: 1000000, bsize: 4096 }),
    now: () => new Date('2026-12-04T12:00:00.000Z')
  });
}

test('direct-child scan classifies a loose Tribute CAE child as convertible-additive', (t) => {
  const root = temp(t);
  const loose = path.join(root, 'Tribute Loose');
  phaseFiles(loose, 100);
  const result = scan(root);
  assert.equal(result.children.length, 1);
  assert.equal(result.children[0].name, 'Tribute Loose');
  assert.equal(result.children[0].status, 'convertible-additive');
  assert.equal(result.children[0].additive.stockVariant, 'Single');
  assert.equal(result.hasImportable, true);
  assert.equal(result.noWrites, true);
});

test('mixed CAK + loose children are reported separately', (t) => {
  const root = temp(t);
  write(root, 'new.cak', 'cak-bytes');
  phaseFiles(path.join(root, 'Tribute Loose'), 100);
  const scanData = { imported: [{ file: 'new.cak', bytes: 9, sha256: 'A'.repeat(64), entryCount: 1 }], rejected: [] };
  const result = scan(root, { scan: scanData });
  assert.equal(result.children.length, 2);
  assert.equal(result.children.find((child) => child.name === 'new.cak').status, 'accepted');
  assert.equal(result.children.find((child) => child.name === 'Tribute Loose').status, 'convertible-additive');
});

test('nested RAR/ZIP direct children are extract-archive', (t) => {
  const root = temp(t);
  write(root, 'pack.zip', 'zip');
  write(root, 'pack.rar', 'rar');
  write(root, 'nested', 'x');
  fs.mkdirSync(path.join(root, 'folder-with-archive'));
  write(root, 'folder-with-archive/pack.zip', 'zip');
  const result = scan(root);
  assert.equal(result.children.find((child) => child.name === 'pack.zip').status, 'extract-archive');
  assert.equal(result.children.find((child) => child.name === 'pack.rar').status, 'extract-archive');
  const folder = result.children.find((child) => child.name === 'folder-with-archive');
  assert.equal(folder.status, 'extract-archive');
  assert.equal(folder.counts.extractArchive, 1);
  assert.equal(folder.counts.total, 1);
  assert.match(folder.reason, /pack\.zip/);
});

test('complete animation-only CAE in the stock Single band stays convertible; Hangman partial is must-ask', (t) => {
  const root = temp(t);
  const okada = path.join(root, 'Okada');
  const hangman = path.join(root, 'Hangman Adam Page');
  phaseFiles(okada, 100);
  write(hangman, 'Animation/CaeAdvanced/1100329.clips', 'only-phase-110');
  assert.equal(classifyMod(okada).status, 'yes');
  assert.equal(classifyMod(hangman).status, 'must-ask');
  assert.match(classifyMod(hangman).reason, /Missing phase file/);
  const result = scan(root);
  assert.equal(result.children.find((child) => child.name === 'Okada').status, 'convertible-additive');
  assert.equal(result.children.find((child) => child.name === 'Hangman Adam Page').status, 'must-ask');
});

test('stock Csa variant is enforced in the production scan: 1317 Tag is must-ask, 100 Single is convertible', (t) => {
  const root = temp(t);
  const tag = path.join(root, 'Hardy_Boyz_2K14_Entrance_Fix');
  const single = path.join(root, 'Okada');
  phaseFiles(tag, 1317);
  phaseFiles(single, 100);
  const result = scan(root);
  const tagChild = result.children.find((child) => child.name === 'Hardy_Boyz_2K14_Entrance_Fix');
  assert.equal(tagChild.status, 'must-ask');
  assert.equal(tagChild.additive.sourceId, 1317);
  assert.equal(tagChild.additive.stockVariant, 'Tag');
  assert.match(tagChild.reason, /Csa variant=Tag/);
  assert.match(tagChild.reason, /tag registration is not implemented/);
  const singleChild = result.children.find((child) => child.name === 'Okada');
  assert.equal(singleChild.status, 'convertible-additive');
  assert.equal(singleChild.additive.stockVariant, 'Single');
});

test('a complete CAE whose stock Csa row is missing fails closed', (t) => {
  const root = temp(t);
  const folder = path.join(root, 'No Stock Row');
  phaseFiles(folder, 43210);
  const result = scan(root, { stockCsaVariant: () => null });
  assert.equal(result.children[0].status, 'must-ask');
  assert.match(result.children[0].reason, /CsaDatabase row .* missing|missing/);
});

test('complete five-phase CAE with Particle/ and Props/ extras is must-ask, never convertible', (t) => {
  const root = temp(t);
  const folder = path.join(root, 'Mixed CAE');
  phaseFiles(folder, 100);
  write(folder, 'Particle/Superstar/0330.jsfb', 'particle');
  write(folder, 'Props/9294_Mug_A/9294_Mug_A.mcd', 'prop');
  const plan = classifyMod(folder);
  assert.notEqual(plan.status, 'yes');
  assert.match(plan.reason, /non-phase payload/);
  assert.ok(plan.extras.some((relative) => /Particle\/Superstar\/0330\.jsfb/.test(relative)));
  assert.ok(plan.extras.some((relative) => /Props\/9294_Mug_A/.test(relative)));
  const result = scan(root);
  assert.equal(result.children[0].status, 'must-ask');
  assert.match(result.children[0].reason, /non-phase payload/);
});

test('clips-only five-phase set is incomplete and must-ask', (t) => {
  const root = temp(t);
  const folder = path.join(root, 'Clips Only');
  phaseFiles(folder, 100, ['clips']);
  const plan = classifyMod(folder);
  assert.notEqual(plan.status, 'yes');
  assert.match(plan.reason, /Missing phase file/);
  const result = scan(root);
  assert.equal(result.children[0].status, 'must-ask');
});

test('legitimate ALT Ramp Cam adefs/clips stay allowed on the animation-only path', (t) => {
  const root = temp(t);
  const folder = path.join(root, 'Alt Ramp Cam');
  phaseFiles(folder, 100);
  write(folder, 'Animation/CaeAdvanced/ALT Ramp Cam/1200100.adefs', 'alt-adefs');
  write(folder, 'Animation/CaeAdvanced/ALT Ramp Cam/1200100.clips', 'alt-clips');
  const plan = classifyMod(folder);
  assert.equal(plan.status, 'yes');
  assert.deepEqual(plan.extras, []);
  const result = scan(root);
  assert.equal(result.children[0].status, 'convertible-additive');
});

test('a real 10-YES flat CAE with legitimate ALT adefs/clips (AJ Lee 645) stays convertible', (t) => {
  const root = temp(t);
  const folder = path.join(root, 'AJ Lee [2K15]');
  phaseFiles(folder, 645);
  write(folder, 'Animation/CaeAdvanced/ALT Ramp Cam/1200645.adefs', 'alt-adefs');
  write(folder, 'Animation/CaeAdvanced/ALT Ramp Cam/1200645.clips', 'alt-clips');
  const plan = classifyMod(folder);
  assert.equal(plan.status, 'yes');
  assert.deepEqual(plan.extras, []);
  const result = scan(root);
  assert.equal(result.children[0].status, 'convertible-additive');
  assert.equal(result.children[0].additive.stockVariant, 'Single');
});

test('a lone ALT Ramp Cam .adefs or .clips is must-ask, never convertible', (t) => {
  const root = temp(t);
  for (const [name, options] of [
    ['Lone ALT Adefs', { adefs: true, clips: false }],
    ['Lone ALT Clips', { adefs: false, clips: true }]
  ]) {
    const folder = path.join(root, name);
    phaseFiles(folder, 100);
    if (options.adefs) write(folder, 'Animation/CaeAdvanced/ALT Ramp Cam/1200100.adefs', 'alt-adefs');
    if (options.clips) write(folder, 'Animation/CaeAdvanced/ALT Ramp Cam/1200100.clips', 'alt-clips');
    const plan = classifyMod(folder);
    assert.equal(plan.status, 'must-ask', name);
    assert.match(plan.reason, /Incomplete ALT Ramp Cam pair/, name);
  }
  const result = scan(root);
  assert.equal(result.children.find((child) => child.name === 'Lone ALT Adefs').status, 'must-ask');
  assert.equal(result.children.find((child) => child.name === 'Lone ALT Clips').status, 'must-ask');
});

test('an ALT pair does not mask a missing real phase 120 in the production scan', (t) => {
  const root = temp(t);
  const folder = path.join(root, 'ALT Masks Missing 120');
  phaseFiles(folder, 100);
  for (const phase of ['adefs', 'clips']) fs.unlinkSync(path.join(folder, 'Animation', 'CaeAdvanced', `1200100.${phase}`));
  fs.unlinkSync(path.join(folder, 'Cutscene', 'CaeAdvanced', '1200100.jsfb'));
  write(folder, 'Animation/CaeAdvanced/ALT Ramp Cam/1200100.adefs', 'alt-adefs');
  write(folder, 'Animation/CaeAdvanced/ALT Ramp Cam/1200100.clips', 'alt-clips');
  const plan = classifyMod(folder);
  assert.equal(plan.status, 'must-ask');
  assert.match(plan.reason, /Missing phase file/);
  assert.match(plan.reason, /120\(adefs\/clips\/jsfb\)/);
  assert.deepEqual(plan.extras, []);
  const phase120 = plan.phases.find((entry) => entry.phase === 120);
  assert.deepEqual(phase120, { phase: 120, adefs: false, clips: false, jsfb: false });
  const result = scan(root);
  assert.equal(result.children[0].status, 'must-ask');
  assert.match(result.children[0].reason, /Missing phase file/);
});

test('a phase-shaped Particle payload beside a complete CAE is a named extra and must-ask', (t) => {
  const root = temp(t);
  const folder = path.join(root, 'Particle Phase Extra');
  phaseFiles(folder, 100);
  write(folder, 'Particle/Superstar/1000100.jsfb', 'particle');
  const plan = classifyMod(folder);
  assert.equal(plan.status, 'must-ask');
  assert.match(plan.reason, /non-phase payload/);
  assert.deepEqual(plan.extras, ['Particle/Superstar/1000100.jsfb']);
  const result = scan(root);
  assert.equal(result.children[0].status, 'must-ask');
  assert.match(result.children[0].reason, /Particle\/Superstar\/1000100\.jsfb/);
});

test('an ALT Ramp Cam jsfb is an extra even though its basename is phase-shaped', (t) => {
  const root = temp(t);
  const folder = path.join(root, 'ALT Jsfb Extra');
  phaseFiles(folder, 100);
  write(folder, 'Animation/CaeAdvanced/ALT Ramp Cam/1200100.jsfb', 'alt-jsfb');
  const plan = classifyMod(folder);
  assert.equal(plan.status, 'must-ask');
  assert.match(plan.reason, /non-phase payload/);
  assert.deepEqual(plan.extras, ['Animation/CaeAdvanced/ALT Ramp Cam/1200100.jsfb']);
  const result = scan(root);
  assert.equal(result.children[0].status, 'must-ask');
});

test('a BakeMe/-wrapped complete CAE is must-ask instead of falsely convertible', (t) => {
  const root = temp(t);
  const folder = path.join(root, 'Wrapped CAE');
  for (const phase of ['10', '11', '12', '13', '14']) {
    const pair = `${phase}00100`;
    write(folder, `BakeMe/Animation/CaeAdvanced/${pair}.adefs`, `${phase}-adefs`);
    write(folder, `BakeMe/Animation/CaeAdvanced/${pair}.clips`, `${phase}-clips`);
    write(folder, `BakeMe/Cutscene/CaeAdvanced/${pair}.jsfb`, `${phase}-jsfb`);
  }
  const plan = classifyMod(folder);
  assert.equal(plan.status, 'must-ask');
  assert.match(plan.reason, /BakeMe\//);
  const result = scan(root);
  assert.equal(result.children[0].status, 'must-ask');
  assert.match(result.children[0].reason, /BakeMe\//);
});

test('model, attire and prop payloads are unsupported-adapter with a named adapter', (t) => {
  const model = temp(t);
  write(model, 'characters/cas/foo/foo.jsfb', 'model');
  const modelPlan = detectImportSource(model);
  assert.equal(modelPlan.kind, 'unsupported-adapter');
  assert.equal(modelPlan.items[0].status, 'unsupported-adapter');
  assert.match(modelPlan.items[0].missingAdapter, /character model/);

  const attire = temp(t);
  write(attire, 'characters/cas/foo/attire/foo.mtls', 'attire');
  const attirePlan = detectImportSource(attire);
  assert.equal(attirePlan.kind, 'unsupported-adapter');
  assert.match(attirePlan.items[0].missingAdapter, /attire/);

  const prop = temp(t);
  write(prop, 'props/chair/chair.jsfb', 'prop');
  const propPlan = detectImportSource(prop);
  assert.equal(propPlan.kind, 'unsupported-adapter');
  assert.match(propPlan.items[0].missingAdapter, /prop/);
});

test('real Grix/Paul Wight shapes get prop and model/attire labels, not character-model guesses', (t) => {
  const weapon = temp(t);
  write(weapon, '201001_Golden_Chair/201001_Golden_Chair.mcd', 'mcd');
  write(weapon, '201001_Golden_Chair/201001_Golden_Chair.mtls', 'mtls');
  write(weapon, '201001_Golden_Chair/201001_PropConfig.jsfb', 'jsfb');
  write(weapon, '201001_Golden_Chair/profile.json', JSON.stringify({ Type: 2, PropData: { prop_id: 201001 }, WeaponData: { weapon_id: 201001 } }));
  write(weapon, '201001_Golden_Chair/havok/Chair.hkt', 'hkt');
  write(weapon, '201001_Golden_Chair/Textures/design_color.dds', 'dds');
  const propPlan = detectImportSource(weapon);
  assert.equal(propPlan.kind, 'unsupported-adapter');
  assert.equal(propPlan.payloadClass, 'prop-weapon-package');
  assert.match(propPlan.items[0].missingAdapter, /prop\/weapon/);
  assert.match(propPlan.items[0].reason, /201001/);

  const model = temp(t);
  write(model, 'XXX_Paul_Wight_Announcer/BaseModel/baseModel.mcd', 'mcd');
  write(model, 'XXX_Paul_Wight_Announcer/BaseModel/baseModel.mtls', 'mtls');
  write(model, 'XXX_Paul_Wight_Announcer/Announcer_Attire/Attire.mcd', 'mcd');
  write(model, 'XXX_Paul_Wight_Announcer/Announcer_Attire/Materials/Jacket.jmtl', 'jmtl');
  write(model, 'XXX_Paul_Wight_Announcer/Announcer_Attire/Textures/Jacket_color.dds', 'dds');
  const modelPlan = detectImportSource(model);
  assert.equal(modelPlan.kind, 'unsupported-adapter');
  assert.equal(modelPlan.payloadClass, 'model-attire-payload');
  assert.match(modelPlan.items[0].reason, /not audio/);
  assert.match(modelPlan.items[0].reason, /0 audio files/);
});

test('archive-only child is extract-archive with the archive names in the reason', (t) => {
  const root = temp(t);
  const folder = path.join(root, 'Grix - The Young Bucks (Full Gear)');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'Matt.rar'), 'matt');
  fs.writeFileSync(path.join(folder, 'Nick.rar'), 'nick');
  const plan = detectImportSource(folder);
  assert.equal(plan.kind, 'archive-payload');
  assert.equal(plan.counts.extractArchive, 2);
  assert.match(plan.items[0].reason, /Matt\.rar/);
  const result = scan(root);
  assert.equal(result.children[0].status, 'extract-archive');
  assert.equal(result.children[0].counts.extractArchive, 2);
});

test('a folder with a CAK and a RAR reports both instead of silently dropping the archive', (t) => {
  const root = temp(t);
  write(root, 'mixed/drop.cak', 'cak-bytes');
  write(root, 'mixed/pack.rar', 'rar-bytes');
  const scanData = { imported: [{ file: 'mixed/drop.cak', bytes: 9, sha256: 'B'.repeat(64), entryCount: 1 }], rejected: [] };
  const result = scan(root, { scan: scanData });
  const child = result.children.find((entry) => entry.name === 'mixed');
  assert.equal(child.kind, 'cak-archive-folder');
  assert.equal(child.status, 'must-ask');
  assert.equal(child.counts.extractArchive, 1);
  assert.ok(child.archives.includes('pack.rar'));
  assert.match(child.reason, /pack\.rar/);
});

test('archives deeper than four folders and mixed folders are reported, not skipped', (t) => {
  const root = temp(t);
  write(root, 'deep-only/a/b/c/d/e/f/pack.zip', 'zip');
  write(root, 'deep-mixed/readme.txt', 'readme');
  write(root, 'deep-mixed/a/b/c/d/e/f/pack.zip', 'zip');
  const result = scan(root);
  const only = result.children.find((child) => child.name === 'deep-only');
  assert.equal(only.status, 'extract-archive');
  assert.equal(only.counts.extractArchive, 1);
  const mixed = result.children.find((child) => child.name === 'deep-mixed');
  assert.equal(mixed.kind, 'archive-folder');
  assert.equal(mixed.status, 'extract-archive');
  assert.equal(mixed.counts.extractArchive, 1);
  assert.equal(mixed.counts.total, 1);
});

test('real start() wires loose children into the report and writes nothing in imports', (t) => {
  const root = temp(t);
  const game = path.join(root, 'game');
  const appdata = path.join(root, 'appdata');
  const imports = path.join(game, 'imports');
  fs.mkdirSync(imports, { recursive: true });
  phaseFiles(path.join(imports, 'Tribute Loose'), 100);
  write(imports, 'new.cak', 'cak-bytes');
  const before = new Map();
  for (const child of fs.readdirSync(imports)) {
    const full = path.join(imports, child);
    if (fs.statSync(full).isDirectory()) {
      for (const nested of fs.readdirSync(full, { recursive: true })) {
        const file = path.join(full, nested);
        if (fs.statSync(file).isFile()) before.set(path.join(child, nested), sha256(file));
      }
    } else before.set(child, sha256(full));
  }
  const service = serviceFor(game, appdata);
  const run = service.start({});
  assert.equal(run.state, 'awaiting-decision');
  assert.ok(run.report);
  assert.equal(run.report.children.length, 2);
  const loose = run.report.children.find((child) => child.name === 'Tribute Loose');
  assert.equal(loose.status, 'convertible-additive');
  assert.equal(run.report.counts.hasImportableChildren, true);
  const reportText = fs.readFileSync(path.join(appdata, 'AuroraForge', 'import-runs', run.runId, 'report.txt'), 'utf8');
  assert.match(reportText, /CHILD Tribute Loose \[convertible-additive\]/);
  for (const [rel, hash] of before) {
    assert.equal(sha256(path.join(imports, rel)), hash, 'scan must not change ' + rel);
  }
});
