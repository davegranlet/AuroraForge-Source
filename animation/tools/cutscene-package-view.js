'use strict';

// Aurora Forge - read-only ADefs/Cutscene package view.
//
// For an extracted animation pack this reports, per motion ID:
//   - which companion payload files are present and which are missing;
//   - which records inside the pack's own JSFB tables carry that motion ID.
//
// It reads only what the pack contains. It assigns no field names and never
// claims a registration row is correct; it only reports that a value appears in
// a specific table, record, and field.

const fs = require('node:fs');
const path = require('node:path');

const VIEW_SCHEMA = 'auroraforge-cutscene-package-view/v1';
const EXPECTED_COMPANIONS = ['.clips', '.adefs', '.jsfb'];
const MAX_REFERENCE_HITS = 20000;

function normalize(value) {
  return String(value == null ? '' : value).split('\\').join('/');
}

function numericForms(id) {
  const text = String(id);
  const forms = new Set([text]);
  // Payload files are named with a leading family digit and a zero-padded slot
  // (1001472 = family 1, slot 001472). Report the full form plus the unpadded
  // slot form, and label which one matched, instead of assuming either is the
  // real ID.
  if (/^[1-4]0\d{5}$/.test(text)) {
    const slot = text.slice(1).replace(/^0+/, '');
    if (slot) forms.add(slot);
  }
  return Array.from(forms);
}

function companionView(motionIds, files) {
  const rows = Array.isArray(files) ? files : [];
  const byMotion = new Map();
  for (const id of motionIds || []) {
    byMotion.set(String(id), { motionId: String(id), files: [], present: new Set(), missing: [] });
  }
  for (const row of rows) {
    const relativePath = normalize(row.relativePath || row.source || '');
    const base = path.posix.basename(relativePath);
    const stem = base.replace(/\.[^.]*$/, '');
    const extension = path.posix.extname(base).toLowerCase();
    const entry = byMotion.get(stem);
    if (!entry) continue;
    if (!EXPECTED_COMPANIONS.includes(extension)) continue;
    entry.files.push(relativePath);
    entry.present.add(extension);
  }
  const motions = [];
  for (const entry of byMotion.values()) {
    entry.files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    entry.missing = EXPECTED_COMPANIONS.filter((extension) => !entry.present.has(extension));
    motions.push({
      motionId: entry.motionId,
      files: entry.files,
      present: Array.from(entry.present).sort(),
      missing: entry.missing.slice(),
      complete: entry.missing.length === 0
    });
  }
  motions.sort((a, b) => a.motionId.localeCompare(b.motionId, undefined, { numeric: true }));
  return {
    motions,
    completeCount: motions.filter((motion) => motion.complete).length,
    incompleteCount: motions.filter((motion) => !motion.complete).length
  };
}

function readJsfbReferences(file, forms, limit) {
  const { inspect } = require('./inspect-jsfb-graph');
  const report = inspect(file, 20000, 8192);
  const wanted = new Map();
  for (const [id, list] of forms) for (const form of list) wanted.set(Number(form), { id, form: String(form) });
  // A record is any table that a vector points at. Collect every vector target
  // first so the check does not depend on walk order.
  const recordOffsets = new Set();
  for (const table of report.tables) {
    for (const field of table.fields) {
      if (field.ref && field.ref.kind === 'vector' && Array.isArray(field.ref.targets)) {
        for (const target of field.ref.targets) recordOffsets.add(target);
      }
    }
  }
  const hits = [];
  let recordIndex = -1;
  for (const table of report.tables) {
    const isRecord = recordOffsets.has(table.offset);
    if (isRecord) recordIndex += 1;
    for (const field of table.fields) {
      if (field.u32 === null || field.u32 === undefined) continue;
      const match = wanted.get(field.u32);
      if (!match) continue;
      hits.push({
        file,
        recordIndex: isRecord ? recordIndex : null,
        tableOffset: table.offset,
        field: field.id,
        value: field.u32,
        matchedMotionId: match.id,
        matchedForm: match.form,
        exact: match.form === match.id
      });
      if (hits.length >= limit) return { hits, truncated: true, tableCount: report.tableCount, identifier: report.identifier };
    }
  }
  return { hits, truncated: false, tableCount: report.tableCount, identifier: report.identifier };
}

function registrationReferences(root, motionIds, options = {}) {
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : MAX_REFERENCE_HITS;
  const forms = new Map();
  for (const id of motionIds || []) forms.set(String(id), numericForms(id));
  const byMotion = new Map();
  for (const id of motionIds || []) byMotion.set(String(id), []);
  const files = [];
  const pending = [path.resolve(String(root || ''))];
  while (pending.length) {
    const current = pending.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch (_error) {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) pending.push(full);
      else if (entry.isFile() && /\.jsfb$/i.test(entry.name)) files.push(full);
    }
  }
  files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const references = [];
  let truncated = false;
  let tablesScanned = 0;
  for (const file of files) {
    let result;
    try {
      result = readJsfbReferences(file, forms, limit - references.length);
    } catch (_error) {
      continue;
    }
    tablesScanned += result.tableCount;
    if (result.truncated) truncated = true;
    for (const hit of result.hits) {
      references.push(hit);
      if (!byMotion.has(hit.matchedMotionId)) byMotion.set(hit.matchedMotionId, []);
      byMotion.get(hit.matchedMotionId).push(hit);
    }
    if (references.length >= limit) {
      truncated = true;
      break;
    }
  }
  const perMotion = Array.from(byMotion.entries()).map(([motionId, hits]) => ({
    motionId,
    referenceCount: hits.length,
    files: Array.from(new Set(hits.map((hit) => hit.file))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  })).sort((a, b) => a.motionId.localeCompare(b.motionId, undefined, { numeric: true }));
  return {
    schema: VIEW_SCHEMA,
    root: path.resolve(String(root || '')),
    jsfbFilesScanned: files.length,
    tablesScanned,
    referenceCount: references.length,
    truncated,
    references: references.slice(0, limit),
    perMotion,
    motionsWithoutReferences: perMotion.filter((entry) => entry.referenceCount === 0).map((entry) => entry.motionId)
  };
}

function readCutscenePackageView(root, motionIds, files, options = {}) {
  const companions = companionView(motionIds, files);
  const registration = registrationReferences(root, motionIds, options);
  return {
    schema: VIEW_SCHEMA,
    root: path.resolve(String(root || '')),
    companions,
    registration: {
      jsfbFilesScanned: registration.jsfbFilesScanned,
      tablesScanned: registration.tablesScanned,
      referenceCount: registration.referenceCount,
      truncated: registration.truncated,
      perMotion: registration.perMotion,
      motionsWithoutReferences: registration.motionsWithoutReferences
    },
    summary: {
      motionCount: companions.motions.length,
      completeCompanions: companions.completeCount,
      incompleteCompanions: companions.incompleteCount,
      motionsWithRegistrationReferences: registration.perMotion.filter((entry) => entry.referenceCount > 0).length,
      motionsWithoutRegistrationReferences: registration.motionsWithoutReferences.length,
      registrationReferenceCount: registration.referenceCount
    }
  };
}

module.exports = { readCutscenePackageView, companionView, registrationReferences, numericForms, VIEW_SCHEMA };
