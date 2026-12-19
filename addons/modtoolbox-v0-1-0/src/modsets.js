'use strict';

// Mod-set model and clash detector.
//
// The state model is the Aurora Forge loader's own state, not the reference
// tool's mods/mods_off folders:
//
//   <game>/mods/manifest.json       { version, cakOrder, packageOrder }  order + explicit disables
//   <game>/mods/mod-selection.json  { version, mods:[{name, enabled}] }  enable flags (wins)
//
// A named set is a plain map of package name -> boolean. Applying a set means
// writing those two files; nothing is moved. The loader's semantics, taken
// from loaders/Secure-DataCtrlLink-WWE2K26/src/shared/{mod_manifest,mod_selection}.cpp:
//
//   * manifest cakOrder is the mount order; a CAK present in mods/ but not
//     listed is auto-enabled and appended after the listed order (sorted).
//   * a CAK disabled in mod-selection.json is skipped whether or not it is
//     listed in the manifest.
//   * custom packages are only mounted when listed in manifest packageOrder,
//     and selection can still disable a listed package.
//   * later mounts replace earlier ones for the same virtual path, so the
//     later package in effective order is the clash winner.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const CAK_LIMIT = 32;
const PACKAGE_LIMIT = 16;
const SELECTION_LIMIT = 128;
const MANIFEST_LIMIT_BYTES = 64 * 1024;
const SELECTION_LIMIT_BYTES = 64 * 1024;

const PLAN_SCHEMA = 'aurora-forge-mod-set-plan/v1';

function asciiLower(value) {
  return String(value).replace(/[A-Z]/g, (ch) => ch.toLowerCase());
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// ---------------------------------------------------------------------------
// Strict JSON reader.
//
// The loader uses a small strict parser: no \u escapes, no duplicate keys, no
// unknown fields, no trailing content, JSON whitespace only. JSON.parse alone
// would silently accept duplicate keys and unknown fields, so this reader
// mirrors the loader's acceptance set instead of trusting JSON.parse.

function readJson(text) {
  if (typeof text !== 'string') throw new Error('input is not text');
  let at = 0;
  const whitespace = (ch) => ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
  const fail = (message) => { throw new Error(message); };
  const skip = () => { while (at < text.length && whitespace(text[at])) at += 1; };
  const parseString = () => {
    skip();
    if (text[at] !== '"') fail('expected JSON string');
    at += 1;
    let out = '';
    while (at < text.length) {
      const code = text.charCodeAt(at);
      at += 1;
      if (code === 0x22) return out;
      if (code < 0x20) fail('control character in string');
      if (code !== 0x5c) { out += text[at - 1]; continue; }
      if (at >= text.length) fail('truncated string escape');
      const escaped = text[at];
      at += 1;
      if (escaped === '"' || escaped === '\\' || escaped === '/') out += escaped;
      else if (escaped === 'b') out += '\b';
      else if (escaped === 'f') out += '\f';
      else if (escaped === 'n') out += '\n';
      else if (escaped === 'r') out += '\r';
      else if (escaped === 't') out += '\t';
      else fail('unsupported or invalid string escape');
    }
    fail('unterminated string');
  };
  const parseNumber = () => {
    skip();
    const start = at;
    if (text[at] === '-') at += 1;
    if (text[at] !== '0') {
      while (at < text.length && text[at] >= '0' && text[at] <= '9') at += 1;
    } else {
      at += 1;
    }
    if (text[at] === '.') {
      at += 1;
      while (at < text.length && text[at] >= '0' && text[at] <= '9') at += 1;
    }
    if (text[at] === 'e' || text[at] === 'E') {
      at += 1;
      if (text[at] === '+' || text[at] === '-') at += 1;
      while (at < text.length && text[at] >= '0' && text[at] <= '9') at += 1;
    }
    if (at === start) fail('expected JSON value');
    return Number(text.slice(start, at));
  };
  const parseValue = () => {
    skip();
    const ch = text[at];
    if (ch === '{') {
      at += 1;
      const object = {};
      const seen = new Set();
      skip();
      if (text[at] === '}') { at += 1; return object; }
      while (true) {
        const key = parseString();
        if (seen.has(key)) fail('duplicate object key');
        seen.add(key);
        skip();
        if (text[at] !== ':') fail('expected colon in object');
        at += 1;
        object[key] = parseValue();
        skip();
        if (text[at] === '}') { at += 1; return object; }
        if (text[at] !== ',') fail('expected comma in object');
        at += 1;
      }
    }
    if (ch === '[') {
      at += 1;
      const array = [];
      skip();
      if (text[at] === ']') { at += 1; return array; }
      while (true) {
        array.push(parseValue());
        skip();
        if (text[at] === ']') { at += 1; return array; }
        if (text[at] !== ',') fail('expected comma in array');
        at += 1;
      }
    }
    if (ch === '"') return parseString();
    if (text.startsWith('true', at)) { at += 4; return true; }
    if (text.startsWith('false', at)) { at += 5; return false; }
    if (text.startsWith('null', at)) { at += 4; return null; }
    return parseNumber();
  };
  const value = parseValue();
  skip();
  if (at !== text.length) fail('trailing content after JSON value');
  return value;
}

// ---------------------------------------------------------------------------
// Manifest and selection parsing (loader-compatible).

function safeCakName(name) {
  if (typeof name !== 'string' || name === '' || name === '.' || name === '..') return false;
  if (/[\\/:]/.test(name)) return false;
  return asciiLower(name).endsWith('.cak');
}

function safePackageName(name) {
  if (typeof name !== 'string' || name === '' || name === '.' || name === '..') return false;
  if (/[\\/:]/.test(name)) return false;
  const folded = asciiLower(name);
  return folded.startsWith('custom') && folded.endsWith('.pck');
}

function safeSelectionName(name) {
  if (typeof name !== 'string' || name === '' || name === '.' || name === '..') return false;
  if (/[\\/:]/.test(name)) return false;
  const folded = asciiLower(name);
  if (folded.endsWith('.cak')) return true;
  if (folded.endsWith('.pck')) return true;
  return false;
}

function parseManifest(text) {
  const result = { present: true, valid: false, cakOrder: [], packageOrder: [], error: '' };
  let root;
  try {
    root = readJson(text);
  } catch (error) {
    result.error = error.message;
    return result;
  }
  if (!isPlainObject(root)) { result.error = 'expected JSON object'; return result; }
  for (const key of Object.keys(root)) {
    if (key !== 'version' && key !== 'cakOrder' && key !== 'packageOrder') {
      result.error = 'unknown manifest field';
      return result;
    }
  }
  if (root.version !== 1) { result.error = 'version must be 1'; return result; }
  if (!Array.isArray(root.cakOrder) || !Array.isArray(root.packageOrder)) {
    result.error = 'cakOrder and packageOrder must be arrays';
    return result;
  }
  const seenCaks = new Set();
  const seenPackages = new Set();
  for (const name of root.cakOrder) {
    if (!safeCakName(name)) { result.error = 'CAK entries must end in .cak'; return result; }
    if (root.cakOrder.length > CAK_LIMIT) { result.error = 'manifest entry limit exceeded'; return result; }
    const folded = asciiLower(name);
    if (seenCaks.has(folded)) { result.error = 'duplicate manifest entry'; return result; }
    seenCaks.add(folded);
  }
  for (const name of root.packageOrder) {
    if (!safePackageName(name)) { result.error = 'package entries must match Custom*.pck'; return result; }
    if (root.packageOrder.length > PACKAGE_LIMIT) { result.error = 'manifest entry limit exceeded'; return result; }
    const folded = asciiLower(name);
    if (seenPackages.has(folded)) { result.error = 'duplicate manifest entry'; return result; }
    seenPackages.add(folded);
  }
  result.valid = true;
  result.cakOrder = [...root.cakOrder];
  result.packageOrder = [...root.packageOrder];
  return result;
}

function parseSelection(text) {
  const result = { present: true, valid: false, entries: [], error: '' };
  let root;
  try {
    root = readJson(text);
  } catch (error) {
    result.error = error.message;
    return result;
  }
  if (!isPlainObject(root)) { result.error = 'expected JSON object'; return result; }
  for (const key of Object.keys(root)) {
    if (key !== 'version' && key !== 'mods') { result.error = 'unknown selection field'; return result; }
  }
  if (root.version !== 1) { result.error = 'version must be 1'; return result; }
  if (!Array.isArray(root.mods)) { result.error = 'mods must be an array'; return result; }
  if (root.mods.length > SELECTION_LIMIT) { result.error = 'selection entry limit exceeded'; return result; }
  const entries = [];
  for (const item of root.mods) {
    if (!isPlainObject(item)) { result.error = 'expected mod object'; return result; }
    for (const key of Object.keys(item)) {
      if (key !== 'name' && key !== 'enabled') { result.error = 'unknown mod field'; return result; }
    }
    if (typeof item.name !== 'string' || typeof item.enabled !== 'boolean') {
      result.error = 'mod entries require name and enabled';
      return result;
    }
    if (!safeSelectionName(item.name)) { result.error = 'entries must end in .cak or .pck'; return result; }
    entries.push({ name: item.name, enabled: item.enabled, package: asciiLower(item.name).endsWith('.pck') });
  }
  result.valid = true;
  result.entries = entries;
  return result;
}

function readFileIfPresent(file, limit) {
  let stat;
  try {
    stat = fs.lstatSync(file);
  } catch {
    return { present: false, text: '', error: '' };
  }
  if (!stat.isFile() || stat.isSymbolicLink()) {
    return { present: true, text: '', error: 'file must be a regular non-link file' };
  }
  if (stat.size === 0 || stat.size > limit) {
    return { present: true, text: '', error: 'file is empty or exceeds the size limit' };
  }
  try {
    const text = fs.readFileSync(file, 'utf8');
    if (text.length !== stat.size) return { present: true, text: '', error: 'short file read' };
    return { present: true, text, error: '' };
  } catch (error) {
    return { present: true, text: '', error: error.message };
  }
}

function loadManifest(gameDir) {
  const file = path.join(gameDir, 'mods', 'manifest.json');
  const { present, text, error } = readFileIfPresent(file, MANIFEST_LIMIT_BYTES);
  if (!present) return { present: false, valid: false, cakOrder: [], packageOrder: [], error: '' };
  const parsed = parseManifest(text);
  if (!parsed.valid && !parsed.error) parsed.error = error;
  return parsed;
}

function loadSelection(gameDir) {
  const file = path.join(gameDir, 'mods', 'mod-selection.json');
  const { present, text, error } = readFileIfPresent(file, SELECTION_LIMIT_BYTES);
  if (!present) return { present: false, valid: false, entries: [], error: '' };
  const parsed = parseSelection(text);
  if (!parsed.valid && !parsed.error) parsed.error = error;
  return parsed;
}

// First entry wins, matching the loader's unordered_map emplace.
function selectionMap(selection) {
  const map = new Map();
  if (!selection || !selection.valid) return map;
  for (const entry of selection.entries) {
    const key = asciiLower(entry.name);
    if (!map.has(key)) map.set(key, entry);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Discovery.

function listEntries(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function isRealFile(entry) {
  return entry.isFile() && !entry.isSymbolicLink();
}

function isRealDirectory(entry) {
  return entry.isDirectory() && !entry.isSymbolicLink();
}

function discoverPackages({ gameDir, rootPath } = {}) {
  const caks = [];
  const packages = [];
  const bakeTrees = [];
  if (gameDir) {
    for (const entry of listEntries(path.join(gameDir, 'mods'))) {
      if (!isRealFile(entry)) continue;
      if (asciiLower(entry.name).endsWith('.cak')) {
        caks.push({ name: entry.name, path: path.join(gameDir, 'mods', entry.name) });
      }
    }
    for (const entry of listEntries(path.join(gameDir, 'sound'))) {
      if (!isRealFile(entry)) continue;
      const folded = asciiLower(entry.name);
      if (folded.startsWith('custom') && folded.endsWith('.pck')) {
        packages.push({ name: entry.name, path: path.join(gameDir, 'sound', entry.name) });
      }
    }
  }
  if (rootPath) {
    for (const entry of listEntries(rootPath)) {
      if (!isRealDirectory(entry)) continue;
      if (!/^bakeme/i.test(entry.name)) continue;
      bakeTrees.push({ name: entry.name, path: path.join(rootPath, entry.name) });
    }
  }
  const byName = (a, b) => (asciiLower(a.name) < asciiLower(b.name) ? -1 : asciiLower(a.name) > asciiLower(b.name) ? 1 : 0);
  caks.sort(byName);
  packages.sort(byName);
  bakeTrees.sort(byName);
  return { caks, packages, bakeTrees };
}

// ---------------------------------------------------------------------------
// Effective order and enabled flags.

function effectiveOrder({ manifest, selection, discovered }) {
  const selectionEntries = selectionMap(selection);
  const known = new Map();
  const notes = [];
  for (const cak of discovered.caks) {
    known.set(asciiLower(cak.name), { name: cak.name, kind: 'cak', path: cak.path, missing: false });
  }
  for (const pkg of discovered.packages) {
    known.set(asciiLower(pkg.name), { name: pkg.name, kind: 'pck', path: pkg.path, missing: false });
  }
  const listedCaks = new Set();
  const listedPackages = new Set();
  if (manifest && manifest.valid) {
    for (const name of manifest.cakOrder) {
      listedCaks.add(asciiLower(name));
      if (!known.has(asciiLower(name))) {
        known.set(asciiLower(name), { name, kind: 'cak', path: null, missing: true });
        notes.push(`${name} is listed in manifest.json but is not present in mods/`);
      }
    }
    for (const name of manifest.packageOrder) {
      listedPackages.add(asciiLower(name));
      if (!known.has(asciiLower(name))) {
        known.set(asciiLower(name), { name, kind: 'pck', path: null, missing: true });
        notes.push(`${name} is listed in manifest.json but is not present in sound/`);
      }
    }
  }

  const enabledMap = new Map();
  for (const [key, pkg] of known) {
    const stored = selectionEntries.get(key);
    let enabled;
    if (stored) enabled = stored.enabled;
    else if (pkg.kind === 'cak') enabled = true;              // auto-enabled when unlisted
    else if (pkg.missing) enabled = listedPackages.has(key);  // listed package, no stored flag
    else enabled = listedPackages.has(key);                   // unlisted packages are not mounted
    enabledMap.set(key, enabled);
  }

  const caksInOrder = [];
  const packagesInOrder = [];
  const disabled = [];
  if (manifest && manifest.valid) {
    for (const name of manifest.cakOrder) {
      const key = asciiLower(name);
      const pkg = known.get(key);
      if (!pkg) continue;
      if (!enabledMap.get(key) || pkg.missing) { disabled.push({ ...pkg, enabled: false }); continue; }
      caksInOrder.push(pkg);
    }
    for (const name of manifest.packageOrder) {
      const key = asciiLower(name);
      const pkg = known.get(key);
      if (!pkg) continue;
      if (!enabledMap.get(key) || pkg.missing) { disabled.push({ ...pkg, enabled: false }); continue; }
      packagesInOrder.push(pkg);
    }
  }
  const unlistedCaks = [...known.values()]
    .filter((pkg) => pkg.kind === 'cak' && !pkg.missing && !listedCaks.has(asciiLower(pkg.name)))
    .sort((a, b) => (asciiLower(a.name) < asciiLower(b.name) ? -1 : 1));
  for (const pkg of unlistedCaks) {
    if (enabledMap.get(asciiLower(pkg.name))) caksInOrder.push(pkg);
    else disabled.push({ ...pkg, enabled: false });
  }
  for (const pkg of known.values()) {
    if (pkg.kind !== 'pck' || listedPackages.has(asciiLower(pkg.name))) continue;
    disabled.push({ ...pkg, enabled: false });
  }

  return { caks: caksInOrder, packages: packagesInOrder, disabled, enabledMap, known, notes, unlistedCaks };
}

// ---------------------------------------------------------------------------
// Path collection and clash detection.

function walkFiles(root) {
  const files = [];
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!entry.isSymbolicLink()) stack.push(full);
      } else if (entry.isFile() && !entry.isSymbolicLink()) {
        files.push(full);
      }
    }
  }
  return files;
}

function folderKeys(pkg) {
  return walkFiles(pkg.path)
    .map((file) => asciiLower(path.relative(pkg.path, file).split(path.sep).join('/')))
    .sort();
}

function createCakPathResolver() {
  const cache = new Map();
  return function cakKeys(pkg) {
    if (cache.has(pkg.path)) return cache.get(pkg.path);
    let keys = [];
    try {
      const cak = require('../../../animation/tools/aurora-formats/cak.js');
      const archive = cak.openArchive(pkg.path);
      keys = archive.files
        .filter((file) => file.nameResolved && (file.extractable || file.externalPayload))
        .map((file) => asciiLower(file.name))
        .sort();
    } catch (error) {
      keys = [];
    }
    cache.set(pkg.path, keys);
    return keys;
  };
}

let sharedCakResolver = null;
function defaultResolver(pkg) {
  if (pkg.kind === 'cak') {
    if (!sharedCakResolver) sharedCakResolver = createCakPathResolver();
    return sharedCakResolver(pkg);
  }
  if (pkg.kind === 'folder') return folderKeys(pkg);
  return [];
}

// packages: [{name, kind, path, enabled}]
// options.order: array of names in effective load order (later wins).
// options.resolver: (pkg) => iterable of lower-case path keys.
function detectClashes(packages, options = {}) {
  const resolver = options.resolver || defaultResolver;
  const order = options.order || packages.map((pkg) => pkg.name);
  const orderIndex = new Map(order.map((name, index) => [asciiLower(name), index]));
  const claims = new Map();
  for (const pkg of packages) {
    if (!pkg.enabled) continue;
    let keys;
    try {
      keys = resolver(pkg);
    } catch {
      keys = [];
    }
    if (!Array.isArray(keys)) keys = [];
    const seen = new Set();
    for (const key of keys) {
      const folded = asciiLower(key);
      if (!folded || seen.has(folded)) continue;
      seen.add(folded);
      if (!claims.has(folded)) claims.set(folded, []);
      claims.get(folded).push({ name: pkg.name, kind: pkg.kind });
    }
  }
  const clashes = [];
  for (const [key, claimants] of claims) {
    const unique = [...new Map(claimants.map((c) => [asciiLower(c.name), c])).values()];
    if (unique.length < 2) continue;
    unique.sort((a, b) => {
      const ai = orderIndex.has(asciiLower(a.name)) ? orderIndex.get(asciiLower(a.name)) : Number.MAX_SAFE_INTEGER;
      const bi = orderIndex.has(asciiLower(b.name)) ? orderIndex.get(asciiLower(b.name)) : Number.MAX_SAFE_INTEGER;
      return ai - bi;
    });
    clashes.push({ path: key, packages: unique.map((c) => c.name), winner: unique[unique.length - 1].name });
  }
  clashes.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return clashes;
}

// Bake trees whose folder name matches an enabled CAK basename are the
// reference tool's clash candidates. Callers may add more folder packages.
function bakeTreePackages({ bakeTrees, enabledCaks, extraFolders = [] }) {
  // A bake tree participates when its folder name is the enabled CAK's file
  // name, its stem, or the conventional BakeMe_<stem>. The reference tool
  // matched folder names to on-disk .cak basenames; this keeps that intent
  // without guessing partial-name matches.
  const enabledNames = new Set();
  for (const name of enabledCaks) {
    const folded = asciiLower(name);
    const stem = folded.replace(/\.cak$/, '');
    enabledNames.add(folded);
    enabledNames.add(stem);
    enabledNames.add(asciiLower(`BakeMe_${stem}`));
    enabledNames.add(asciiLower(`BakeMe_${folded}`));
  }
  const packages = [];
  for (const tree of bakeTrees || []) {
    if (!enabledNames.has(asciiLower(tree.name))) continue;
    packages.push({ name: tree.name, kind: 'folder', path: tree.path, enabled: true });
  }
  for (const folder of extraFolders) {
    packages.push({ name: folder.name, kind: 'folder', path: folder.path, enabled: true });
  }
  return packages;
}

// ---------------------------------------------------------------------------
// Plan construction (pure: reads nothing, writes nothing).

function planFromState({ manifest, selection, discovered, set = null, resolver, extraFolders = [], options = {} }) {
  const current = effectiveOrder({ manifest, selection, discovered });
  const requested = new Map();
  const unknownSetEntries = [];
  if (set && isPlainObject(set)) {
    for (const [name, enabled] of Object.entries(set)) {
      if (typeof enabled !== 'boolean') {
        unknownSetEntries.push(`${name} has a non-boolean value and was ignored`);
        continue;
      }
      if (!current.known.has(asciiLower(name))) {
        unknownSetEntries.push(`${name} is not in the game any more`);
        continue;
      }
      requested.set(asciiLower(name), enabled);
    }
  }

  const desired = new Map();
  for (const [key, pkg] of current.known) {
    desired.set(key, requested.has(key) ? requested.get(key) : current.enabledMap.get(key));
  }

  // Enabled packages stay in effective order; packages the set turns on are
  // appended in name order so the manifest lists every enabled CAK and the
  // package order stays deterministic.
  const byName = (a, b) => (asciiLower(a.name) < asciiLower(b.name) ? -1 : asciiLower(a.name) > asciiLower(b.name) ? 1 : 0);
  const caksInOrder = current.caks.filter((pkg) => desired.get(asciiLower(pkg.name)))
    .concat(current.disabled
      .filter((pkg) => pkg.kind === 'cak' && !pkg.missing && desired.get(asciiLower(pkg.name)))
      .sort(byName));
  const packagesInOrder = current.packages.filter((pkg) => desired.get(asciiLower(pkg.name)))
    .concat(current.disabled
      .filter((pkg) => pkg.kind === 'pck' && !pkg.missing && desired.get(asciiLower(pkg.name)))
      .sort(byName));
  const changes = [];
  for (const [key, pkg] of current.known) {
    if (pkg.missing) continue;
    const from = current.enabledMap.get(key);
    const to = desired.get(key);
    if (from !== to) changes.push({ name: pkg.name, kind: pkg.kind, from, to });
  }

  const selectionOrder = [];
  const seenKeys = new Set();
  const pushKnown = (pkg) => {
    const key = asciiLower(pkg.name);
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    selectionOrder.push(pkg);
  };
  for (const pkg of current.caks) pushKnown(pkg);
  for (const pkg of current.packages) pushKnown(pkg);
  for (const pkg of current.disabled) pushKnown(pkg);
  const uniqueSelection = selectionOrder.map((pkg) => ({
    name: pkg.name,
    enabled: desired.get(asciiLower(pkg.name)),
    package: pkg.kind === 'pck',
  }));

  const manifestPatch = { version: 1, cakOrder: caksInOrder.map((pkg) => pkg.name), packageOrder: packagesInOrder.map((pkg) => pkg.name) };

  const enabledPackages = [];
  for (const pkg of caksInOrder) enabledPackages.push({ ...pkg, enabled: true });
  for (const pkg of packagesInOrder) enabledPackages.push({ ...pkg, enabled: true });
  enabledPackages.push(...bakeTreePackages({ bakeTrees: discovered.bakeTrees, enabledCaks: caksInOrder.map((p) => p.name), extraFolders }));
  const order = [...caksInOrder.map((p) => p.name), ...packagesInOrder.map((p) => p.name), ...enabledPackages.filter((p) => p.kind === 'folder').map((p) => p.name)];
  const clashes = detectClashes(enabledPackages, { resolver, order });

  const namesOf = (list) => list.map((pkg) => pkg.name);
  const sameOrder = (a, b) => a.length === b.length && a.every((name, index) => name === b[index]);
  // Nothing to change means the desired enabled set and effective load order
  // are already what the loader would do. Rows that are already in the desired
  // state are not rewritten.
  const noop = changes.length === 0
    && sameOrder(namesOf(current.caks), namesOf(caksInOrder))
    && sameOrder(namesOf(current.packages), namesOf(packagesInOrder));

  const blockers = [];
  if (manifest && manifest.present && !manifest.valid) {
    blockers.push(`mods/manifest.json is invalid (${manifest.error}); fix or remove it before applying a set`);
  }
  if (selection && selection.present && !selection.valid) {
    blockers.push(`mods/mod-selection.json is invalid (${selection.error}); fix or remove it before applying a set`);
  }

  const plan = {
    schema: PLAN_SCHEMA,
    changes,
    manifest: manifestPatch,
    selection: { version: 1, entries: uniqueSelection },
    clashes,
    unknownSetEntries,
    blockers,
    noop,
    notes: [...current.notes],
    baseline: {
      manifestHash: manifest && manifest.present ? sha256(options.manifestText ?? '') : null,
      selectionHash: selection && selection.present ? sha256(options.selectionText ?? '') : null,
    },
  };
  return plan;
}

function readTextIfPresent(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

function createPlan({ gameDir, rootPath, set = null, resolver, extraFolders = [], manifestText = null, selectionText = null } = {}) {
  const manifest = loadManifest(gameDir);
  const selection = loadSelection(gameDir);
  const discovered = discoverPackages({ gameDir, rootPath });
  return planFromState({
    manifest,
    selection,
    discovered,
    set,
    resolver,
    extraFolders,
    options: {
      manifestText: manifestText ?? (manifest.present ? readTextIfPresent(path.join(gameDir, 'mods', 'manifest.json')) : ''),
      selectionText: selectionText ?? (selection.present ? readTextIfPresent(path.join(gameDir, 'mods', 'mod-selection.json')) : ''),
    },
  });
}

function serializeManifest(manifest) {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

function serializeSelection(selection) {
  const lines = ['{', '  "version": 1,', '  "mods": ['];
  selection.entries.forEach((entry, index) => {
    lines.push(`    {"name": ${JSON.stringify(entry.name)}, "enabled": ${entry.enabled ? 'true' : 'false'}}${index + 1 < selection.entries.length ? ',' : ''}`);
  });
  lines.push('  ]', '}', '');
  return lines.join('\n');
}

module.exports = {
  PLAN_SCHEMA,
  MANIFEST_LIMIT_BYTES,
  SELECTION_LIMIT_BYTES,
  asciiLower,
  readJson,
  parseManifest,
  parseSelection,
  loadManifest,
  loadSelection,
  selectionMap,
  discoverPackages,
  effectiveOrder,
  detectClashes,
  bakeTreePackages,
  planFromState,
  createPlan,
  serializeManifest,
  serializeSelection,
  walkFiles,
  createCakPathResolver,
  defaultResolver,
};
