#!/usr/bin/env node
'use strict';
// Read the three parallel WWE 2K26 match-type tables and resolve their name
// ids through the raw ENG.sdb. Read-only: this tool never writes a table.
//
//   node match-type-catalogue.js --root <BakeMe or mods folder> [--sdb <ENG.sdb>] [--out report.json]
//
// Tables (all keyed by the same row id, 156 rows in the v116 reference):
//   Rules/GameTypeData.jsfb               root.f0 -> record vector
//   Rules/TagRuleData.jsfb                root.f0 -> record vector
//   MatchCreator/MatchCreatorTables.jsfb  root.f2.f0 -> record vector
// Name ids are u32 ENG.sdb record ids on GameTypeData f4/f5/f9/f10/f12/f13/f14.
// The SDB codec is chosen by the documented sampler in sdb-read.js, because a
// version-256 2K26 file may carry either the offset-keyed or the rolling-XOR pool.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { tableAt, followChain } = require('./jsfb-append-lib');
const { readSdbRecordsAuto } = require('./sdb-read');

const FILES = {
  gameType: { file: 'Rules/GameTypeData.jsfb', chain: [0] },
  tagRule: { file: 'Rules/TagRuleData.jsfb', chain: [0] },
  matchCreator: { file: 'MatchCreator/MatchCreatorTables.jsfb', chain: [2, 0] }
};

const NAME_FIELDS = new Set([4, 5, 9, 10, 12, 13, 14]);

function arg(name, required) {
  const index = process.argv.indexOf('--' + name);
  if (index < 0) {
    if (required) { console.error('missing --' + name); process.exit(2); }
    return undefined;
  }
  return process.argv[index + 1];
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

function scalar(buffer, field) {
  if (field.size >= 8) return buffer.readBigUInt64LE(field.at).toString();
  if (field.size === 4) return buffer.readUInt32LE(field.at);
  if (field.size === 2) return buffer.readUInt16LE(field.at);
  if (field.size === 1) return buffer.readUInt8(field.at);
  return null;
}

function sdbIndex(file) {
  if (!file || !fs.existsSync(file)) return { file: '', encoding: '', records: 0, get: () => null };
  const parsed = readSdbRecordsAuto(fs.readFileSync(file));
  const byId = new Map(parsed.records.map((record) => [record.id >>> 0, record.text]));
  return { file, encoding: parsed.encoding, records: parsed.records.length, get: (id) => byId.get(id >>> 0) || null };
}

function rowFields(buffer, table, sdb) {
  const resolved = tableAt(buffer, table);
  if (!resolved) return { offset: table, fields: [] };
  return {
    offset: table,
    fields: resolved.fields.map((field) => {
      const entry = { field: field.field, size: field.size, value: scalar(buffer, field) };
      if (field.size === 4) {
        const text = sdb.get(entry.value);
        if (text && /^[\x20-\x7E]{1,120}$/.test(text)) entry.text = text;
      }
      return entry;
    })
  };
}

function textOf(row, fieldId) {
  const found = row && row.fields.find((field) => field.field === fieldId);
  return found && found.text ? found.text : '';
}

function catalogue({ root, sdbPath }) {
  const base = path.resolve(String(root || ''));
  if (!fs.existsSync(base)) throw new Error('Match-type root does not exist: ' + base);
  const resolvedSdb = sdbPath ? path.resolve(String(sdbPath)) : path.join(base, 'Sdb', 'ENG.sdb');
  const sdb = sdbIndex(resolvedSdb);

  const result = {
    schema: 'auroraforge-match-type-catalogue/v1',
    root: base,
    sdbPath: sdb.file,
    sdbEncoding: sdb.encoding,
    sdbRecords: sdb.records,
    tables: {},
    optionLeaves: [],
    matchTypes: []
  };

  const rowsByTable = {};
  for (const [key, spec] of Object.entries(FILES)) {
    const file = path.join(base, spec.file);
    if (!fs.existsSync(file)) throw new Error('Missing match-type table: ' + file);
    const buffer = fs.readFileSync(file);
    const vectorOffset = followChain(buffer, buffer.readUInt32LE(0), spec.chain);
    const count = buffer.readUInt32LE(vectorOffset);
    const rows = [];
    for (let index = 0; index < count; index += 1) {
      const slot = vectorOffset + 4 + index * 4;
      const rel = buffer.readUInt32LE(slot);
      rows.push(rel ? slot + rel : null);
    }
    rowsByTable[key] = { buffer, rows };
    result.tables[key] = { file: spec.file, bytes: buffer.length, sha256: sha256(buffer), vectorOffset, rows: count };
  }

  const count = Math.max(...Object.values(result.tables).map((table) => table.rows));
  for (let index = 0; index < count; index += 1) {
    const rows = {};
    for (const key of Object.keys(FILES)) {
      const source = rowsByTable[key];
      const table = source.rows[index];
      rows[key] = table === null ? { offset: null, fields: [] } : rowFields(source.buffer, table, sdb);
    }
    const idField = rows.gameType.fields.find((field) => field.field === 0);
    const names = [];
    for (const key of Object.keys(rows)) {
      for (const field of rows[key].fields) {
        if (!field.text) continue;
        if (key === 'gameType' && !NAME_FIELDS.has(field.field)) continue;
        names.push({ table: key, field: field.field, id: field.value, text: field.text });
      }
    }
    result.matchTypes.push({
      index,
      id: idField ? idField.value : null,
      composition: textOf(rows.gameType, 4),
      rule: textOf(rows.gameType, 5),
      names,
      rows
    });
  }

  const optionRoot = path.join(base, 'MatchCreator', 'DisabledSettings');
  if (fs.existsSync(optionRoot)) {
    const walk = (folder) => {
      for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        const full = path.join(folder, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.toLowerCase().endsWith('.jsfb')) {
          result.optionLeaves.push({ path: path.relative(base, full).replace(/\\/g, '/'), bytes: fs.statSync(full).size });
        }
      }
    };
    walk(optionRoot);
    result.optionLeaves.sort((a, b) => a.path.localeCompare(b.path));
  }

  return result;
}

if (require.main === module) {
  const root = arg('root', true);
  const sdbPath = arg('sdb', false);
  const out = arg('out', false);
  const report = catalogue({ root, sdbPath });
  const json = JSON.stringify(report, null, 1);
  if (out) {
    fs.writeFileSync(path.resolve(out), json, 'utf8');
    console.log('wrote ' + path.resolve(out) + ' (' + report.matchTypes.length + ' match types, ' + report.optionLeaves.length + ' option leaves)');
  } else {
    const named = report.matchTypes.filter((row) => row.composition || row.rule);
    console.log(report.matchTypes.length + ' match type rows; ' + named.length + ' with a resolved name; ' + report.optionLeaves.length + ' option leaves; SDB ' + report.sdbEncoding + ' (' + report.sdbRecords + ' records)');
    for (const row of named.slice(0, 20)) {
      console.log('  #' + row.index + ' id=' + row.id + '  ' + row.composition + ' / ' + row.rule);
    }
  }
}

module.exports = { catalogue, FILES, NAME_FIELDS };
