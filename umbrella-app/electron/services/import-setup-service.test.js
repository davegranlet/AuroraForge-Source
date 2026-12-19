'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createImportSetupService } = require('./import-setup-service');
const { classifyMod } = require('./additive-entrance-converter');
const renderer = require('../../app/assets/js/setup-import-render.js');

function temp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-setup-import-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
function write(root, rel, content) {
  const file = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}
function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase(); }
function phaseFiles(root, id) {
  for (const phase of ['10', '11', '12', '13', '14']) {
    const pair = `${phase}${String(id).padStart(5, '0')}`;
    write(root, `Animation/CaeAdvanced/${pair}.adefs`, `${phase}-adefs`);
    write(root, `Animation/CaeAdvanced/${pair}.clips`, `${phase}-clips`);
    write(root, `Cutscene/CaeAdvanced/${pair}.jsfb`, `${phase}-jsfb`);
  }
}

test('Setup child scan returns loose CAE and CAK together, renders both, and writes nothing', (t) => {
  const root = temp(t);
  const game = path.join(root, 'game');
  const imports = path.join(game, 'imports');
  phaseFiles(path.join(imports, 'Tribute Loose'), 14006);
  write(imports, 'new.cak', 'cak-bytes');
  const before = new Map();
  for (const rel of ['Tribute Loose/Animation/CaeAdvanced/1014006.adefs', 'new.cak']) before.set(rel, sha256(path.join(imports, ...rel.split('/'))));
  const cakImport = {
    scan: () => ({ scanId: 'scan-setup-1', folder: imports, mode: 'add', counts: { imported: 1, rejected: 0 }, imported: [{ file: 'new.cak', bytes: 9, sha256: before.get('new.cak'), entryCount: 1 }], rejected: [], warnings: [] })
  };
  const additiveConverter = {
    classifyMod,
    stockCsaVariant: () => ({ variant: 'Single', group: 'Default' }),
    planMod: (sourcePath) => ({ status: 'yes', folder: path.basename(sourcePath), afName: 'AF- TRIBUTE LOOSE', derivedName: 'TRIBUTE LOOSE', missingPhases: [], reason: 'Complete five-phase animation-only CAE payload; derived name and additive id are used.' })
  };
  const service = createImportSetupService({ getGameRoot: () => game, cakImport, additiveConverter, log: () => {} });
  const result = service.scanChildren({ folder: imports });
  assert.equal(result.ok, true);
  assert.equal(result.scanId, 'scan-setup-1');
  assert.equal(result.children.length, 2);
  const loose = result.children.find((child) => child.name === 'Tribute Loose');
  assert.equal(loose.status, 'convertible-additive');
  assert.equal(result.children.find((child) => child.name === 'new.cak').status, 'accepted');
  assert.equal(result.hasImportable, true);
  const html = renderer.render(result);
  assert.match(html, /Tribute Loose/);
  assert.match(html, /convertible-additive/);
  assert.match(html, /data-additive-plan=/);
  assert.match(html, /data-import="new\.cak"/);
  assert.doesNotMatch(html, /Nothing importable/);
  const plan = service.planAdditive({ sourcePath: loose.path });
  assert.equal(plan.status, 'yes');
  assert.equal(plan.afName, 'AF- TRIBUTE LOOSE');
  for (const [rel, hash] of before) assert.equal(sha256(path.join(imports, ...rel.split('/'))), hash, 'scan must not change ' + rel);
});

test('Setup IPC/preload/renderer contract is wired to the child scan', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const preload = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  const setup = fs.readFileSync(path.join(__dirname, '..', '..', 'app', 'assets', 'js', 'setup.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'app', 'setup.html'), 'utf8');
  assert.match(main, /desktop:import-scan-children/);
  assert.match(main, /desktop:import-additive-plan/);
  assert.match(main, /desktop:import-overwrite-plan/);
  assert.match(main, /desktop:import-cak-commit-gated/);
  assert.match(preload, /scanChildren: \(request\) => ipcRenderer\.invoke\('desktop:import-scan-children'/);
  assert.match(preload, /planAdditive: \(request\) => ipcRenderer\.invoke\('desktop:import-additive-plan'/);
  assert.match(preload, /commitGated: \(request\) => ipcRenderer\.invoke\('desktop:import-cak-commit-gated'/);
  assert.match(setup, /bridge\.scanChildren/);
  assert.match(setup, /planAdditive/);
  assert.match(setup, /importMode/);
  assert.match(setup, /mode: 'additive'/);
  assert.match(setup, /AuroraImportRender/);
  assert.match(html, /setup-import-render\.js/);
  assert.match(html, /<option value="additive" selected>/);
  assert.match(html, /Import older CAKs or loose mod folders/);
  assert.doesNotMatch(html, /Import older CAKs into the game/);
});
