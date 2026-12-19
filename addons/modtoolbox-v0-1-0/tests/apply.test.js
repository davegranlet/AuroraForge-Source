'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { mock } = require('node:test');

const modsets = require('../src/modsets');
const apply = require('../src/apply');

function tempDir(label) {
  return fs.mkdtempSync(path.join(process.env.AURORA_TEST_TEMP || os.tmpdir(), `aurora-${label}-`));
}

function writeFile(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function makeGame() {
  const gameDir = tempDir('game');
  writeFile(path.join(gameDir, 'mods', 'a.cak'), 'a');
  writeFile(path.join(gameDir, 'mods', 'b.cak'), 'b');
  writeFile(path.join(gameDir, 'sound', 'Custom_A.pck'), 'p');
  writeFile(path.join(gameDir, 'mods', 'manifest.json'),
    '{"version":1,"cakOrder":["a.cak","b.cak"],"packageOrder":["Custom_A.pck"]}');
  writeFile(path.join(gameDir, 'mods', 'mod-selection.json'),
    '{"version":1,"mods":[{"name":"b.cak","enabled":false}]}');
  return gameDir;
}

function makePlan(gameDir, set) {
  const manifestText = fs.readFileSync(path.join(gameDir, 'mods', 'manifest.json'), 'utf8');
  const selectionText = fs.readFileSync(path.join(gameDir, 'mods', 'mod-selection.json'), 'utf8');
  const manifest = modsets.parseManifest(manifestText);
  const selection = modsets.parseSelection(selectionText);
  const discovered = modsets.discoverPackages({ gameDir });
  return modsets.planFromState({ manifest, selection, discovered, set, options: { manifestText, selectionText } });
}

test('assertGameNotRunning matches process names with spaces removed', () => {
  assert.doesNotThrow(() => apply.assertGameNotRunning(() => ['WWE2K25_x64.exe', 'explorer.exe']));
  assert.throws(() => apply.assertGameNotRunning(() => ['WWE 2K26 x64.exe']), /game is running/);
  assert.throws(() => apply.assertGameNotRunning(() => { throw new Error('tasklist missing'); }),
    /could not list processes/);
  assert.throws(() => apply.assertGameNotRunning(() => 'not-an-array'), /unexpected shape/);
});

test('assertInside refuses escapes and symlinked components', () => {
  const root = tempDir('inside');
  try {
    assert.equal(apply.assertInside(root, path.join(root, 'mods', 'manifest.json')),
      path.join(root, 'mods', 'manifest.json'));
    assert.throws(() => apply.assertInside(root, path.join(root, '..', 'outside.json')), /outside/);
    fs.mkdirSync(path.join(root, 'real'));
    fs.symlinkSync(root, path.join(root, 'real', 'link'), 'dir');
    assert.throws(() => apply.assertInside(root, path.join(root, 'real', 'link', 'x.json')), /link/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('applyPlan writes the loader state files and records a journal', () => {
  const gameDir = makeGame();
  try {
    const plan = makePlan(gameDir, { 'b.cak': true });
    const result = apply.applyPlan({ gameDir, plan, processLister: () => [] });
    assert.equal(result.changed, 1);
    const selection = readJson(path.join(gameDir, 'mods', 'mod-selection.json'));
    assert.equal(selection.mods.find((entry) => entry.name === 'b.cak').enabled, true);
    const manifest = readJson(path.join(gameDir, 'mods', 'manifest.json'));
    assert.deepEqual(manifest.cakOrder, ['a.cak', 'b.cak']);
    const journal = readJson(path.join(gameDir, '.aurora-modtoolbox', 'last_switch.json'));
    assert.equal(journal.moves.length, 1);
    assert.equal(journal.moves[0].name, 'b.cak');
    assert.equal(journal.previous.selectionText.includes('"enabled":false'), true);
  } finally {
    fs.rmSync(gameDir, { recursive: true, force: true });
  }
});

test('applyPlan refuses while the game is running and changes nothing', () => {
  const gameDir = makeGame();
  try {
    const plan = makePlan(gameDir, { 'b.cak': true });
    assert.throws(() => apply.applyPlan({ gameDir, plan, processLister: () => ['WWE2K26_x64.exe'] }),
      /game is running/);
    const selection = readJson(path.join(gameDir, 'mods', 'mod-selection.json'));
    assert.equal(selection.mods.find((entry) => entry.name === 'b.cak').enabled, false);
  } finally {
    fs.rmSync(gameDir, { recursive: true, force: true });
  }
});

test('applyPlan refuses when the state changed after planning', () => {
  const gameDir = makeGame();
  try {
    const plan = makePlan(gameDir, { 'b.cak': true });
    writeFile(path.join(gameDir, 'mods', 'manifest.json'),
      '{"version":1,"cakOrder":["b.cak","a.cak"],"packageOrder":["Custom_A.pck"]}');
    assert.throws(() => apply.applyPlan({ gameDir, plan, processLister: () => [] }),
      /manifest.json changed since the plan was made/);
    const selection = readJson(path.join(gameDir, 'mods', 'mod-selection.json'));
    assert.equal(selection.mods.find((entry) => entry.name === 'b.cak').enabled, false);
  } finally {
    fs.rmSync(gameDir, { recursive: true, force: true });
  }
});

test('applyPlan rolls back a partial write', () => {
  const gameDir = makeGame();
  try {
    const plan = makePlan(gameDir, { 'b.cak': true });
    const original = fs.renameSync;
    let calls = 0;
    mock.method(fs, 'renameSync', (tmp, target) => {
      calls += 1;
      if (calls === 2) throw new Error('injected failure');
      return original(tmp, target);
    });
    assert.throws(() => apply.applyPlan({ gameDir, plan, processLister: () => [] }), /rolled back/);
    mock.restoreAll();
    const manifest = readJson(path.join(gameDir, 'mods', 'manifest.json'));
    assert.deepEqual(manifest.cakOrder, ['a.cak', 'b.cak']);
    const selection = readJson(path.join(gameDir, 'mods', 'mod-selection.json'));
    assert.equal(selection.mods.find((entry) => entry.name === 'b.cak').enabled, false);
  } finally {
    mock.restoreAll();
    fs.rmSync(gameDir, { recursive: true, force: true });
  }
});

test('applyPlan with nothing to change writes nothing', () => {
  const gameDir = makeGame();
  try {
    const plan = makePlan(gameDir, {});
    const result = apply.applyPlan({ gameDir, plan, processLister: () => [] });
    assert.equal(result.changed, 0);
    assert.equal(fs.existsSync(path.join(gameDir, '.aurora-modtoolbox', 'last_switch.json')), false);
  } finally {
    fs.rmSync(gameDir, { recursive: true, force: true });
  }
});

test('revertLast restores the previous state and refuses while the game runs', () => {
  const gameDir = makeGame();
  try {
    const plan = makePlan(gameDir, { 'b.cak': true });
    apply.applyPlan({ gameDir, plan, processLister: () => [] });
    assert.throws(() => apply.revertLast({ gameDir, processLister: () => ['WWE2K26_x64.exe'] }),
      /game is running/);
    const result = apply.revertLast({ gameDir, processLister: () => [] });
    assert.equal(result.reverted, 1);
    const selection = readJson(path.join(gameDir, 'mods', 'mod-selection.json'));
    assert.equal(selection.mods.find((entry) => entry.name === 'b.cak').enabled, false);
    const journal = readJson(path.join(gameDir, '.aurora-modtoolbox', 'last_switch.json'));
    assert.deepEqual(journal.moves, []);
  } finally {
    fs.rmSync(gameDir, { recursive: true, force: true });
  }
});

test('revertLast refuses when the state changed after the switch', () => {
  const gameDir = makeGame();
  try {
    const plan = makePlan(gameDir, { 'b.cak': true });
    apply.applyPlan({ gameDir, plan, processLister: () => [] });
    writeFile(path.join(gameDir, 'mods', 'mod-selection.json'), '{"version":1,"mods":[]}');
    assert.throws(() => apply.revertLast({ gameDir, processLister: () => [] }),
      /changed since the switch/);
  } finally {
    fs.rmSync(gameDir, { recursive: true, force: true });
  }
});

test('applyPlan never writes outside the game directory', () => {
  const gameDir = makeGame();
  try {
    const plan = makePlan(gameDir, { 'b.cak': true });
    assert.throws(() => apply.applyPlan({
      gameDir,
      plan,
      processLister: () => [],
      stateDir: path.join(gameDir, '..', 'escape'),
    }), /outside/);
  } finally {
    fs.rmSync(gameDir, { recursive: true, force: true });
  }
});
