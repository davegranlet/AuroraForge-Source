'use strict';

const path = require('path');
const fs = require('fs');

// Reference packs document their own slot requirements in plain text, for
// example "856   Shawn Michaels - Zip Line   1 / Single". Aurora reports exactly
// what the pack documents and cross-checks it against the payload files that are
// actually present. Nothing is executed and no registration is written.

const SLOT_HEADER = /^\s*ID\s+\S+/i;
const SLOT_ENTRY = /^(\d{2,5})\s+(\S.*?)\s+(\d+)\s*\/\s*([A-Za-z][A-Za-z ]*)\s*$/;
const REPLACEMENT_ARROW = /^([A-Za-z0-9'&. -]{2,48}?)\s*>\s*(\S.*?)\s*$/;
const REPLACEMENT_TAGGED = /^([A-Za-z0-9'&. -]{2,48}?)\s*\[([^\]]+)\]\s*-\s*(\S.*?)\s*$/;
const SLOT_FILE_NAME = /(slot|register|id[\s_-]?list|setup)/i;

function readTextFiles(root) {
  const files = [];
  const pending = [root];
  while (pending.length) {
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
      else if (entry.isFile() && /\.(txt|md|nfo)$/i.test(entry.name) && fs.statSync(full).size <= 262144) files.push(full);
    }
  }
  return files;
}

function looksLikeSlotFile(text) {
  const lines = String(text || '').split(/\r?\n/);
  if (!lines.some((line) => SLOT_HEADER.test(line) && /entrance|slot|motion/i.test(line))) return false;
  return lines.some((line) => SLOT_ENTRY.test(line.trim()));
}

function readSlotTable(text) {
  const entries = [];
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = SLOT_ENTRY.exec(line);
    if (!match) continue;
    entries.push({
      id: Number(match[1]),
      name: match[2].trim(),
      characters: Number(match[3]),
      actorType: match[4].trim(),
      raw: line
    });
  }
  return entries;
}

function readReplacements(text) {
  const entries = [];
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /^[A-Z0-9 _-]+$/.test(line) || /^(known issues|install|note)/i.test(line)) continue;
    const tagged = REPLACEMENT_TAGGED.exec(line);
    if (tagged) {
      entries.push({ subject: tagged[1].trim(), sourceGame: tagged[2].trim(), target: tagged[3].trim(), raw: line });
      continue;
    }
    const arrow = REPLACEMENT_ARROW.exec(line);
    if (arrow && !/^\d+$/.test(arrow[1])) entries.push({ subject: arrow[1].trim(), sourceGame: null, target: arrow[2].trim(), raw: line });
  }
  return entries;
}

function readPackRegistration(root, motionIds) {
  const report = {
    schema: 'auroraforge-pack-registration-v1',
    slotTables: [],
    replacements: [],
    motionIds: Array.isArray(motionIds) ? motionIds.slice() : [],
    crossCheck: { documentedCount: 0, matches: [], documentedWithoutPayload: [], payloadWithoutDocumentation: [] }
  };
  const documentedIds = new Set();
  for (const file of readTextFiles(root)) {
    let text = '';
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (_error) {
      continue;
    }
    const relativePath = path.relative(root, file).split(path.sep).join('/');
    if (looksLikeSlotFile(text) || (SLOT_FILE_NAME.test(path.basename(file)) && readSlotTable(text).length)) {
      const entries = readSlotTable(text);
      if (entries.length) {
        report.slotTables.push({ source: relativePath, entries });
        for (const entry of entries) documentedIds.add(String(entry.id));
      }
    }
    const replacements = readReplacements(text);
    if (replacements.length >= 3) report.replacements.push({ source: relativePath, entries: replacements });
  }
  // Payload motion ids carry a numeric prefix (for example 1000856 for slot 856),
  // so a documented slot is considered present when a payload id ends with it.
  const payloadIds = report.motionIds.map(String);
  const matches = [];
  for (const id of Array.from(documentedIds).sort((a, b) => Number(a) - Number(b))) {
    const entry = report.slotTables.flatMap((table) => table.entries).find((row) => String(row.id) === id);
    const payloadMotionIds = payloadIds.filter((payloadId) => payloadId !== id && payloadId.endsWith(id));
    matches.push({
      id: Number(id),
      name: entry ? entry.name : null,
      characters: entry ? entry.characters : null,
      actorType: entry ? entry.actorType : null,
      payloadMotionIds,
      present: payloadMotionIds.length > 0
    });
  }
  const coveredPayloadIds = new Set(matches.flatMap((match) => match.payloadMotionIds));
  report.crossCheck = {
    documentedCount: documentedIds.size,
    matches,
    documentedWithoutPayload: matches.filter((match) => !match.present).map((match) => match.id),
    payloadWithoutDocumentation: payloadIds.filter((payloadId) => !coveredPayloadIds.has(payloadId)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  };
  return report;
}

function analyzeAnimationPayload(rows) {
  const files = Array.isArray(rows) ? rows : [];
  const clips = new Map();
  const adefs = new Map();
  const motionIds = new Set();
  const registries = [];
  const propFiles = [];

  for (const row of files) {
    const relativePath = String(row.relativePath || '').split('\\').join('/');
    const lower = relativePath.toLowerCase();
    const extension = path.posix.extname(lower);
    const key = extension === '.clips' || extension === '.adefs' ? lower.slice(0, -extension.length) : null;
    if (extension === '.clips') clips.set(key, relativePath);
    if (extension === '.adefs') adefs.set(key, relativePath);
    if (extension === '.clips' || extension === '.adefs') {
      const id = path.posix.basename(relativePath, extension);
      if (/^\d+$/.test(id)) motionIds.add(id);
    }
    if (/^(entrances|cutscene|sdb|movedata|roster|stable)\//i.test(relativePath) && extension === '.jsfb') registries.push(relativePath);
    if (/^(props|particle)\//i.test(relativePath)) propFiles.push(relativePath);
  }

  const pairs = [];
  const missingAdefs = [];
  const missingClips = [];
  for (const [key, file] of clips) {
    if (adefs.has(key)) pairs.push({ clips: file, adefs: adefs.get(key) });
    else missingAdefs.push(file);
  }
  for (const [key, file] of adefs) if (!clips.has(key)) missingClips.push(file);
  const byText = (a, b) => a.localeCompare(b, undefined, { numeric: true });
  pairs.sort((a, b) => byText(a.clips, b.clips));
  missingAdefs.sort(byText);
  missingClips.sort(byText);
  registries.sort(byText);
  propFiles.sort(byText);

  return {
    schema: 'auroraforge-animation-package-analysis-v1',
    motionIds: Array.from(motionIds).sort(byText),
    pairs,
    missingAdefs,
    missingClips,
    registries,
    propFiles,
    completePairs: pairs.length,
    warnings: missingAdefs.length + missingClips.length
  };
}

module.exports = { analyzeAnimationPayload, readPackRegistration };
