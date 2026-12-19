'use strict';

// Mod-set applier. This is the only module in this item that writes, and it
// fails closed:
//
//   * refuses while the game process is running (process name only, no
//     injection, no window titles);
//   * re-reads manifest.json / mod-selection.json at apply time and compares
//     them with the plan's baseline hashes before touching anything;
//   * writes only inside the game directory it was given, never through a
//     symlink, and never outside the explicit targets;
//   * backs up both files first and rolls back if any step fails.
//
// The reference tool moves .cak files between mods/ and mods_off/. This
// applier does not move anything: it writes the loader's own state files.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { serializeSelection } = require('./modsets');

const GAME_PROCESS_FRAGMENT = 'wwe2k26';
const JOURNAL_SCHEMA = 'aurora-forge-mod-set-journal/v1';

function sha256Text(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

// Process names only. A failure to enumerate processes is treated as "game
// may be running": we refuse rather than guess.
function defaultProcessLister() {
  if (process.platform !== 'win32') return [];
  const output = execFileSync('tasklist.exe', ['/FO', 'CSV', '/NH'], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15000,
  });
  const names = [];
  for (const line of output.split(/\r?\n/)) {
    const match = /^"([^"]*)"/.exec(line.trim());
    if (match) names.push(match[1]);
  }
  return names;
}

function assertGameNotRunning(processLister = defaultProcessLister) {
  let names;
  try {
    names = processLister();
  } catch (error) {
    throw new Error(`could not list processes; refusing to apply (${error.message})`);
  }
  if (!Array.isArray(names)) {
    throw new Error('process lister returned an unexpected shape; refusing to apply');
  }
  const running = names.filter((name) =>
    String(name).replace(/\s+/g, '').toLowerCase().includes(GAME_PROCESS_FRAGMENT));
  if (running.length > 0) {
    throw new Error(`the game is running (${running.join(', ')}); refusing to apply`);
  }
}

// Resolve target and refuse anything that escapes root or crosses a link.
function assertInside(root, target) {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(target);
  const relative = path.relative(resolvedRoot, resolved);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error(`refusing to write outside ${resolvedRoot}: ${target}`);
  }
  let current = resolvedRoot;
  for (const part of relative.split(path.sep)) {
    if (!part || part === '.') continue;
    current = path.join(current, part);
    let stat;
    try {
      stat = fs.lstatSync(current);
    } catch {
      break;
    }
    if (stat.isSymbolicLink()) {
      throw new Error(`refusing to write through a link: ${current}`);
    }
  }
  return resolved;
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function writeAtomic(target, text) {
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, text, 'utf8');
  try {
    fs.renameSync(tmp, target);
  } catch (error) {
    if (error.code !== 'EPERM' && error.code !== 'EEXIST' && error.code !== 'ENOTEMPTY') throw error;
    fs.rmSync(target, { force: true });
    fs.renameSync(tmp, target);
  }
}

function ensureDirectory(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function backup(file, stateDir) {
  if (!fs.existsSync(file)) return null;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const destination = path.join(stateDir, `${path.basename(file)}.${stamp}.bak`);
  fs.copyFileSync(file, destination);
  return destination;
}

function restorePrevious(target, text) {
  if (text === null || text === undefined) {
    fs.rmSync(target, { force: true });
    return;
  }
  writeAtomic(target, text);
}

function restoreFromBackup(backupFile, target) {
  if (backupFile && fs.existsSync(backupFile)) {
    fs.copyFileSync(backupFile, target);
    return;
  }
  fs.rmSync(target, { force: true });
}

function defaultStateDir(gameDir) {
  return path.join(gameDir, '.aurora-modtoolbox');
}

// plan comes from modsets.planFromState / createPlan.
function applyPlan({ gameDir, plan, processLister = defaultProcessLister, stateDir = defaultStateDir(gameDir) } = {}) {
  assertGameNotRunning(processLister);
  if (!plan || plan.schema !== 'aurora-forge-mod-set-plan/v1') {
    throw new Error('applyPlan requires a plan from modsets.planFromState');
  }

  const manifestPath = assertInside(gameDir, path.join(gameDir, 'mods', 'manifest.json'));
  const selectionPath = assertInside(gameDir, path.join(gameDir, 'mods', 'mod-selection.json'));
  assertInside(gameDir, stateDir);
  ensureDirectory(stateDir);

  // Re-read and compare before mutating: the plan is only valid for the state
  // it was computed from.
  const currentManifestText = readText(manifestPath);
  const currentSelectionText = readText(selectionPath);
  if (plan.baseline.manifestHash === null) {
    if (currentManifestText !== null) {
      throw new Error('mods/manifest.json appeared since the plan was made - re-plan before applying');
    }
  } else {
    const actual = currentManifestText === null ? null : sha256Text(currentManifestText);
    if (actual !== plan.baseline.manifestHash) {
      throw new Error('mods/manifest.json changed since the plan was made - re-plan before applying');
    }
  }
  if (plan.baseline.selectionHash === null) {
    if (currentSelectionText !== null) {
      throw new Error('mods/mod-selection.json appeared since the plan was made - re-plan before applying');
    }
  } else {
    const actual = currentSelectionText === null ? null : sha256Text(currentSelectionText);
    if (actual !== plan.baseline.selectionHash) {
      throw new Error('mods/mod-selection.json changed since the plan was made - re-plan before applying');
    }
  }

  if (plan.blockers && plan.blockers.length > 0) {
    throw new Error(plan.blockers.join('; '));
  }
  if (plan.noop) {
    return { changed: 0, writes: [], journal: null };
  }

  const nextManifestText = `${JSON.stringify(plan.manifest, null, 2)}\n`;
  const nextSelectionText = serializeSelection(plan.selection);
  const manifestChanged = currentManifestText !== nextManifestText;
  const selectionChanged = currentSelectionText !== nextSelectionText;
  if (!manifestChanged && !selectionChanged) {
    return { changed: 0, writes: [], journal: null };
  }

  const manifestBackup = backup(manifestPath, stateDir);
  const selectionBackup = backup(selectionPath, stateDir);
  const writes = [];
  try {
    if (manifestChanged) {
      assertInside(gameDir, manifestPath);
      writeAtomic(manifestPath, nextManifestText);
      writes.push(manifestPath);
    }
    if (selectionChanged) {
      assertInside(gameDir, selectionPath);
      writeAtomic(selectionPath, nextSelectionText);
      writes.push(selectionPath);
    }
  } catch (error) {
    for (const file of writes) {
      const isManifest = file === manifestPath;
      restoreFromBackup(isManifest ? manifestBackup : selectionBackup, file);
    }
    throw new Error(`apply failed and was rolled back: ${error.message}`);
  }

  const journal = {
    schema: JOURNAL_SCHEMA,
    at: new Date().toISOString(),
    moves: plan.changes.map((change) => ({ name: change.name, from: change.from, to: change.to })),
    previous: { manifestText: currentManifestText, selectionText: currentSelectionText },
    nextManifestHash: manifestChanged ? sha256Text(nextManifestText) : (currentManifestText === null ? null : sha256Text(currentManifestText)),
    nextSelectionHash: selectionChanged ? sha256Text(nextSelectionText) : (currentSelectionText === null ? null : sha256Text(currentSelectionText)),
  };
  const journalPath = assertInside(gameDir, path.join(stateDir, 'last_switch.json'));
  try {
    writeAtomic(journalPath, `${JSON.stringify(journal, null, 2)}\n`);
  } catch (error) {
    // The state files are only usable if the journal can undo them.
    restoreFromBackup(manifestBackup, manifestPath);
    restoreFromBackup(selectionBackup, selectionPath);
    throw new Error(`apply failed at the journal and was rolled back: ${error.message}`);
  }
  return { changed: plan.changes.length, writes, journal };
}

// Undo the last applied set by restoring the previous state files.
function revertLast({ gameDir, processLister = defaultProcessLister, stateDir = defaultStateDir(gameDir) } = {}) {
  assertGameNotRunning(processLister);
  const journalPath = assertInside(gameDir, path.join(stateDir, 'last_switch.json'));
  let journal;
  try {
    journal = JSON.parse(fs.readFileSync(journalPath, 'utf8'));
  } catch (error) {
    throw new Error(`no readable switch journal: ${error.message}`);
  }
  if (!Array.isArray(journal.moves) || journal.moves.length === 0) {
    return { reverted: 0 };
  }
  if (!journal.previous || typeof journal.previous.manifestText !== 'string' || typeof journal.previous.selectionText !== 'string') {
    throw new Error('journal has no previous state; refusing to undo');
  }

  const manifestPath = assertInside(gameDir, path.join(gameDir, 'mods', 'manifest.json'));
  const selectionPath = assertInside(gameDir, path.join(gameDir, 'mods', 'mod-selection.json'));
  const currentManifestText = readText(manifestPath);
  const currentSelectionText = readText(selectionPath);
  if (currentManifestText !== null && journal.nextManifestHash && sha256Text(currentManifestText) !== journal.nextManifestHash) {
    throw new Error('manifest.json changed since the switch; refusing to undo');
  }
  if (currentSelectionText !== null && journal.nextSelectionHash && sha256Text(currentSelectionText) !== journal.nextSelectionHash) {
    throw new Error('mod-selection.json changed since the switch; refusing to undo');
  }

  const manifestBackup = backup(manifestPath, stateDir);
  const selectionBackup = backup(selectionPath, stateDir);
  try {
    restorePrevious(manifestPath, journal.previous.manifestText);
    restorePrevious(selectionPath, journal.previous.selectionText);
  } catch (error) {
    restoreFromBackup(manifestBackup, manifestPath);
    restoreFromBackup(selectionBackup, selectionPath);
    throw new Error(`undo failed and was rolled back: ${error.message}`);
  }
  writeAtomic(journalPath, `${JSON.stringify({ schema: JOURNAL_SCHEMA, at: new Date().toISOString(), moves: [] }, null, 2)}\n`);
  return { reverted: journal.moves.length };
}

module.exports = {
  GAME_PROCESS_FRAGMENT,
  JOURNAL_SCHEMA,
  defaultProcessLister,
  assertGameNotRunning,
  assertInside,
  applyPlan,
  revertLast,
};
