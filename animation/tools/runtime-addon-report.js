'use strict';

// Aurora Forge - read-only report for third-party runtime add-ons found in a pack.
//
// The reference collection ships runtime pieces (Cakehook .dlp plug-ins, .asi
// hooks, a dinput8.dll proxy, standalone .exe patchers) plus plain INI and ID-list
// configuration. Aurora never installs, loads, or executes any of them. This
// module only classifies the files and reads their documented text configuration
// so a user can see what a pack expects before deciding anything.
//
// Configuration contracts read here:
//   - INI: sections, `;` comments, `key=value` pairs with optional trailing comments.
//   - ID list: comma or whitespace separated wrestler IDs.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const REPORT_SCHEMA = 'auroraforge-runtime-addon-report/v1';
const MAX_TEXT_BYTES = 256 * 1024;
const MAX_FILES = 4096;

const BINARY_KINDS = new Map([
  ['.dlp', 'cakehook-plugin'],
  ['.asi', 'asi-hook'],
  ['.dll', 'native-library'],
  ['.exe', 'standalone-executable'],
  ['.ftrib', 'loader-addon'],
  ['.luac', 'compiled-script'],
  ['.pyd', 'python-extension'],
  ['.so', 'native-library']
]);
const TEXT_KINDS = new Map([
  ['.ini', 'ini-config'],
  ['.txt', 'text-list']
]);

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

// Standard INI with `;` and `#` comments and optional trailing `; comment`.
function readIni(text) {
  const sections = [];
  const errors = [];
  let current = { name: '', entries: [] };
  sections.push(current);
  const lines = String(text || '').split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index];
    const line = raw.trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      current = { name: line.slice(1, -1).trim(), entries: [] };
      sections.push(current);
      continue;
    }
    const separator = line.indexOf('=');
    if (separator < 0) {
      errors.push(`line ${index + 1} is not a key=value pair`);
      continue;
    }
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1);
    // Strip a trailing comment that is separated from the value by whitespace.
    const comment = value.match(/\s;.*$/);
    if (comment) value = value.slice(0, comment.index);
    current.entries.push({ key, value: value.trim(), line: index + 1 });
  }
  return {
    sections: sections.filter((section) => section.name || section.entries.length),
    errors
  };
}

function readIdList(text) {
  const values = String(text || '')
    .split(/[\s,;]+/)
    .map((token) => token.trim())
    .filter(Boolean);
  const ids = [];
  const invalid = [];
  for (const token of values) {
    if (/^\d{1,6}$/.test(token)) ids.push(Number(token));
    else invalid.push(token);
  }
  const seen = new Map();
  for (const id of ids) seen.set(id, (seen.get(id) || 0) + 1);
  const duplicates = Array.from(seen.entries()).filter((entry) => entry[1] > 1).map(([id, count]) => ({ id, count })).sort((a, b) => a.id - b.id);
  return {
    count: ids.length,
    ids,
    min: ids.length ? Math.min(...ids) : null,
    max: ids.length ? Math.max(...ids) : null,
    duplicates,
    invalid: invalid.slice(0, 50)
  };
}

function classify(relativePath) {
  const extension = path.extname(relativePath).toLowerCase();
  if (BINARY_KINDS.has(extension)) return { kind: BINARY_KINDS.get(extension), text: false, installable: false };
  if (TEXT_KINDS.has(extension)) return { kind: TEXT_KINDS.get(extension), text: true, installable: false };
  return null;
}

function walk(root) {
  const files = [];
  const pending = [root];
  while (pending.length && files.length < MAX_FILES) {
    const current = pending.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch (_error) {
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) pending.push(full);
      else if (entry.isFile()) files.push(full);
      if (files.length >= MAX_FILES) break;
    }
  }
  return files;
}

function readRuntimeAddons(root) {
  const resolved = path.resolve(String(root || ''));
  const report = {
    schema: REPORT_SCHEMA,
    root: resolved,
    valid: false,
    errors: [],
    binaries: [],
    configs: [],
    idLists: [],
    summary: {
      binaryCount: 0,
      configCount: 0,
      idListCount: 0,
      totalIds: 0,
      installedByAurora: false
    },
    notes: ['Runtime add-ons are classified and never installed, loaded, or executed by Aurora. Their configuration is reported as text only.']
  };
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    report.errors.push('choose an existing extracted package folder');
    return report;
  }
  for (const file of walk(resolved)) {
    const relativePath = path.relative(resolved, file).split(path.sep).join('/');
    const classification = classify(relativePath);
    if (!classification) continue;
    const stats = fs.statSync(file);
    if (!classification.text) {
      report.binaries.push({
        relativePath,
        kind: classification.kind,
        bytes: stats.size,
        sha256: sha256(fs.readFileSync(file)),
        installable: false
      });
      continue;
    }
    if (stats.size > MAX_TEXT_BYTES) continue;
    const text = fs.readFileSync(file, 'utf8');
    if (path.extname(file).toLowerCase() === '.ini') {
      const parsed = readIni(text);
      report.configs.push({ relativePath, kind: 'ini-config', sections: parsed.sections, errors: parsed.errors });
    } else {
      const parsed = readIdList(text);
      // Only treat a .txt as an ID list when it is dominated by numbers.
      if (parsed.count >= 4 && parsed.invalid.length <= Math.max(2, parsed.count * 0.1)) {
        report.idLists.push({ relativePath, ...parsed });
      }
    }
  }
  report.summary.binaryCount = report.binaries.length;
  report.summary.configCount = report.configs.length;
  report.summary.idListCount = report.idLists.length;
  report.summary.totalIds = report.idLists.reduce((sum, list) => sum + list.count, 0);
  report.valid = report.errors.length === 0;
  return report;
}

module.exports = { readRuntimeAddons, readIni, readIdList, REPORT_SCHEMA };
