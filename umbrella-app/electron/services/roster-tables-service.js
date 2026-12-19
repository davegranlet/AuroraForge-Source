'use strict';
// Roster registration tables owned by the Roster and Registration Editors:
// LocationsData and RefereeSelect. Reads, verified same-width field copies and
// row duplication through the existing generic JSFB writer. Rows without an
// identity field 0 (sentinel/empty slots) are refused explicitly.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createJsfbEditorService } = require('./jsfb-editor-service');

const TABLE_FILES = ['Roster/LocationsData.jsfb', 'Roster/RefereeSelect.jsfb'];

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function createRosterTablesService({ appRoot, bundledToolPath, getModsRoot }) {
  let jsfbCache = null;

  function jsfb() {
    if (!jsfbCache) {
      const resolveBundled = typeof bundledToolPath === 'function' ? bundledToolPath : () => '';
      jsfbCache = createJsfbEditorService({ appRoot, bundledToolPath: resolveBundled });
    }
    return jsfbCache;
  }

  function validRoot(root) {
    const requested = String(root || '');
    if (!requested) throw new Error('Choose the mods folder or BakeMe folder that contains Roster/LocationsData.jsfb.');
    const resolved = path.resolve(requested);
    if (!fs.existsSync(resolved)) throw new Error('Roster folder does not exist: ' + resolved);
    const stat = fs.lstatSync(resolved);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Choose a real folder, not a file or link: ' + resolved);
    if (!TABLE_FILES.some((rel) => fs.existsSync(path.join(resolved, ...rel.split('/'))))) {
      throw new Error('That folder contains neither Roster/LocationsData.jsfb nor Roster/RefereeSelect.jsfb.');
    }
    return resolved;
  }

  function inspectRosterTables(payload) {
    const root = validRoot(payload && payload.root);
    const result = { ok: true, root, tables: {} };
    for (const rel of TABLE_FILES) {
      const file = path.join(root, ...rel.split('/'));
      if (!fs.existsSync(file)) {
        result.tables[rel] = { file: rel, present: false, count: 0, rows: [] };
        continue;
      }
      const targets = jsfb().listDuplicateTargets(file);
      const vector = targets.vectors.reduce((best, item) => (!best || item.count > best.count ? item : best), null);
      const grouped = new Map();
      for (const field of jsfb().listFields(file).fields) {
        if (!grouped.has(field.table)) grouped.set(field.table, []);
        grouped.get(field.table).push({ field: field.field, size: field.width, value: field.value });
      }
      const rows = (vector ? vector.records : []).map((record) => ({
        index: record.index,
        table: record.offset,
        supported: Boolean(record.idField),
        identity: record.idField ? record.idField.value : null,
        fields: record.offset == null ? [] : (grouped.get(record.offset) || [])
      }));
      result.tables[rel] = { file: rel, present: true, bytes: fs.statSync(file).size, count: vector ? vector.count : rows.length, vectorOffset: vector ? vector.vectorOffset : null, rows };
    }
    return result;
  }

  function writeRosterField(payload) {
    const input = payload || {};
    const root = validRoot(input.root);
    const tableFile = String(input.tableFile || '').replace(/\\/g, '/');
    if (!TABLE_FILES.includes(tableFile)) throw new Error('Choose Roster/LocationsData.jsfb or Roster/RefereeSelect.jsfb.');
    if (!Number.isInteger(input.table) || !Number.isInteger(input.field)) throw new Error('A field edit needs the table offset and field id.');
    if (input.float === undefined && input.value === undefined) throw new Error('Enter a new value for the field.');
    const source = path.join(root, ...tableFile.split('/'));
    if (!fs.existsSync(source)) throw new Error('That roster table is not present: ' + tableFile);
    const output = path.resolve(String(input.output || ''));
    if (!input.output) throw new Error('Choose where to save the edited copy.');
    if (output === source) throw new Error('Choose a different output file; the source table is never overwritten.');
    if (fs.existsSync(output)) throw new Error('Refusing to overwrite an existing output file.');
    const before = sha256(source);
    const patch = { table: input.table, field: input.field };
    if (input.float !== undefined) patch.float = Number(input.float);
    else patch.value = Number(input.value);
    const result = jsfb().writeFields(source, output, [patch]);
    const readBack = jsfb().listFields(output).fields.find((row) => row.table === input.table && row.field === input.field) || null;
    const readBackMatches = Boolean(readBack) && (patch.float !== undefined
      ? Math.fround(readBack.f32) === Math.fround(patch.float)
      : readBack.value === (Number(patch.value) >>> 0));
    return {
      ok: true,
      input: source,
      output,
      tableFile,
      bytesBefore: fs.statSync(source).size,
      bytesAfter: fs.statSync(output).size,
      sha256Before: result.sha256Before,
      sha256After: result.sha256After,
      originalUnchanged: before === sha256(source),
      readBack,
      readBackMatches
    };
  }

  function duplicateRosterRow(payload) {
    const input = payload || {};
    const root = validRoot(input.root);
    const tableFile = String(input.tableFile || '').replace(/\\/g, '/');
    if (!TABLE_FILES.includes(tableFile)) throw new Error('Choose Roster/LocationsData.jsfb or Roster/RefereeSelect.jsfb.');
    if (!Number.isInteger(input.vectorOffset) || !Number.isInteger(input.recordIndex)) throw new Error('Choose a row from the table first.');
    if (!Number.isInteger(input.newId) || input.newId < 1) throw new Error('Enter a whole-number identity value.');
    const source = path.join(root, ...tableFile.split('/'));
    if (!fs.existsSync(source)) throw new Error('That roster table is not present: ' + tableFile);
    const targets = jsfb().listDuplicateTargets(source);
    const vector = targets.vectors.find((item) => item.vectorOffset === input.vectorOffset);
    const record = vector && vector.records.find((item) => item.index === input.recordIndex);
    if (!record || !record.idField) {
      throw new Error('Row ' + input.recordIndex + ' has no identity field 0 (sentinel or empty slot); choose a row marked supported.');
    }
    const output = path.resolve(String(input.output || ''));
    if (!input.output) throw new Error('Choose where to save the duplicated copy.');
    if (output === source) throw new Error('Choose a different output file; the source table is never overwritten.');
    if (fs.existsSync(output)) throw new Error('Refusing to overwrite an existing output file.');
    const before = sha256(source);
    const report = jsfb().duplicateRecord(source, output, { vectorOffset: input.vectorOffset, recordIndex: input.recordIndex, idField: 0, newId: input.newId });
    return { ok: true, tableFile, originalUnchanged: before === sha256(source), ...report };
  }

  return { inspectRosterTables, writeRosterField, duplicateRosterRow, validRoot };
}

module.exports = { createRosterTablesService };
