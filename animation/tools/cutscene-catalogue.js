#!/usr/bin/env node
'use strict';
// Read the cutscene registry and its two list tables. Read-only.
//
//   node cutscene-catalogue.js --root <BakeMe or mods folder> [--sdb <ENG.sdb>] [--out report.json]
//
// Tables:
//   Cutscene/CutsceneNoRegistry.jsfb          registry rows (id @ table+8, name id @ table+12)
//   Cutscene/ListData/CutsceneCastData.jsfb   cast list (largest root record vector)
//   Cutscene/ListData/CutsceneFallbackData.jsfb fallback list (largest root record vector)
// Name ids resolve through ENG.sdb with the documented dual-codec reader.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { tableAt } = require('./jsfb-append-lib');
const { locateCutsceneVector } = require('./clips-codec/locate-cutscene-vector');
const { readSdbRecordsAuto } = require('./sdb-read');

const FILES = {
  registry: 'Cutscene/CutsceneNoRegistry.jsfb',
  cast: 'Cutscene/ListData/CutsceneCastData.jsfb',
  fallback: 'Cutscene/ListData/CutsceneFallbackData.jsfb'
};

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

function fieldsOf(buffer, table) {
  const resolved = tableAt(buffer, table);
  if (!resolved) return [];
  return resolved.fields.map((field) => ({ field: field.field, size: field.size, value: scalar(buffer, field) }));
}

function readSlotTable(buffer, slot) {
  const rel = buffer.readUInt32LE(slot);
  if (!rel) return null;
  const table = slot + rel;
  return tableAt(buffer, table) ? table : null;
}

function largestRecordVector(buffer) {
  const root = buffer.readUInt32LE(0);
  const visited = new Set();
  const queue = [{ table: root, depth: 0 }];
  let best = null;
  while (queue.length) {
    const { table, depth } = queue.shift();
    if (visited.has(table) || depth > 4) continue;
    visited.add(table);
    const resolved = tableAt(buffer, table);
    if (!resolved) continue;
    for (const field of resolved.fields) {
      if (field.size < 4) continue;
      const target = field.at + buffer.readUInt32LE(field.at);
      if (target + 4 > buffer.length) continue;
      const count = buffer.readUInt32LE(target);
      if (count > 0 && count < 20000 && target + 4 + count * 4 <= buffer.length) {
        let first = null;
        for (let index = 0; index < Math.min(count, 5) && !first; index += 1) first = readSlotTable(buffer, target + 4 + index * 4);
        if (first && (!best || count > best.count)) best = { vectorOffset: target, count };
      }
      if (tableAt(buffer, target)) queue.push({ table: target, depth: depth + 1 });
    }
  }
  return best;
}

function listRows(buffer, sdb) {
  const vector = largestRecordVector(buffer);
  if (!vector) return { vectorOffset: null, rows: [] };
  const rows = [];
  for (let index = 0; index < vector.count; index += 1) {
    const table = readSlotTable(buffer, vector.vectorOffset + 4 + index * 4);
    if (!table) { rows.push({ index, table: null, fields: [] }); continue; }
    const nameId = buffer.readUInt32LE(table + 12);
    const text = sdb.get(nameId);
    rows.push({ index, table, nameId, name: text && /^[\x20-\x7E]{1,120}$/.test(text) ? text : '', fields: fieldsOf(buffer, table) });
  }
  return { vectorOffset: vector.vectorOffset, rows };
}

function registryRows(buffer, sdb) {
  const { count, slotsOffset } = locateCutsceneVector(buffer);
  const rows = [];
  for (let index = 0; index < count; index += 1) {
    const table = readSlotTable(buffer, slotsOffset + 4 * index);
    if (!table) { rows.push({ index, table: null, fields: [] }); continue; }
    const id = buffer.readUInt32LE(table + 8);
    const nameId = buffer.readUInt32LE(table + 12);
    const text = sdb.get(nameId);
    rows.push({ index, table, id, nameId, name: text && /^[\x20-\x7E]{1,120}$/.test(text) ? text : '', fields: fieldsOf(buffer, table) });
  }
  return rows;
}

function sdbIndex(file) {
  if (!file || !fs.existsSync(file)) return { file: '', encoding: '', records: 0, get: () => null };
  const parsed = readSdbRecordsAuto(fs.readFileSync(file));
  const byId = new Map(parsed.records.map((record) => [record.id >>> 0, record.text]));
  return { file, encoding: parsed.encoding, records: parsed.records.length, get: (id) => byId.get(id >>> 0) || null };
}

function catalogue({ root, sdbPath }) {
  const base = path.resolve(String(root || ''));
  if (!fs.existsSync(base)) throw new Error('Cutscene root does not exist: ' + base);
  let resolvedSdb = sdbPath ? path.resolve(String(sdbPath)) : path.join(base, 'Sdb', 'ENG.sdb');
  if (!fs.existsSync(resolvedSdb) && !sdbPath && fs.existsSync(path.join(base, 'ENG.sdb'))) resolvedSdb = path.join(base, 'ENG.sdb');
  const sdb = sdbIndex(resolvedSdb);
  const result = { schema: 'auroraforge-cutscene-catalogue/v1', root: base, sdbPath: sdb.file, sdbEncoding: sdb.encoding, sdbRecords: sdb.records, tables: {} };

  for (const [key, rel] of Object.entries(FILES)) {
    const file = path.join(base, ...rel.split('/'));
    if (!fs.existsSync(file)) {
      if (key === 'fallback') { result.tables[key] = { file: rel, present: false, rows: [] }; continue; }
      throw new Error('Missing cutscene table: ' + file);
    }
    const buffer = fs.readFileSync(file);
    const listing = key === 'registry' ? { rows: registryRows(buffer, sdb), vectorOffset: null } : listRows(buffer, sdb);
    const rows = listing.rows;
    result.tables[key] = {
      file: rel,
      present: true,
      bytes: buffer.length,
      sha256: sha256(buffer),
      vectorOffset: listing.vectorOffset,
      count: rows.length,
      rows
    };
  }
  return result;
}

if (require.main === module) {
  const root = arg('root', true);
  const sdbPath = arg('sdb', false);
  const out = arg('out', false);
  const report = catalogue({ root, sdbPath });
  if (out) {
    fs.writeFileSync(path.resolve(out), JSON.stringify(report, null, 1), 'utf8');
    console.log('wrote ' + path.resolve(out));
  } else {
    console.log('registry ' + report.tables.registry.count + ' rows · cast ' + report.tables.cast.count + ' · fallback ' + (report.tables.fallback.present ? report.tables.fallback.count : 'absent') + ' · SDB ' + (report.sdbEncoding || 'none'));
    for (const row of report.tables.registry.rows.slice(0, 10)) console.log('  #' + row.index + ' id=' + row.id + ' nameId=' + row.nameId + ' ' + row.name);
  }
}

module.exports = { catalogue, FILES, largestRecordVector };
