#!/usr/bin/env node
'use strict';
// Append name strings to a WWE 2K26 ENG.sdb (SDBEditor-compatible format).
// The 2K26 pool is encrypted with an offset-keyed stream cipher (see sdb-2k26.js);
// inserting records shifts the pool, so every existing string is decoded with its
// old offset and re-encoded with its new offset. Verified against the SDBEditor
// reference implementation and the owner's Tribute 26 v1.7.0 SDB.
const fs = require('fs');
const path = require('path');
const { transform } = require('./sdb-2k26');

function appendSdbStrings(input, entries, options = {}) {
  const source = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (!Array.isArray(entries) || entries.length === 0) throw new Error('No entries to append');
  if (source.length < 8) throw new Error('SDB header is truncated');
  const version = source.readUInt32LE(0);
  const count = source.readUInt32LE(4);
  if (version !== 256 && version !== 0) throw new Error(`Unexpected SDB version ${version}`);
  const tableEnd = 8 + count * 12;
  if (tableEnd > source.length) throw new Error('SDB record table exceeds file size');

  const records = [];
  const existing = new Map();
  for (let i = 0; i < count; i += 1) {
    const at = 8 + i * 12;
    const record = { id: source.readUInt32LE(at + 8), offset: source.readUInt32LE(at), length: source.readUInt32LE(at + 4) };
    if (record.offset < tableEnd || record.length > source.length - record.offset) throw new Error(`SDB record ${i} exceeds the string pool`);
    if (existing.has(record.id)) throw new Error(`Duplicate SDB id ${record.id}`);
    records.push(record);
    existing.set(record.id, record);
  }

  // Decode each unique payload span once. Empty SDB records can alias the same
  // pool offset as a non-empty record, so offset alone is not a payload identity.
  const decoded = new Map();
  for (const record of records) {
    const payloadKey = `${record.offset}:${record.length}`;
    if (!decoded.has(payloadKey)) {
      decoded.set(payloadKey, transform(source.subarray(record.offset, record.offset + record.length), record.offset));
    }
  }

  const additions = [];
  const replacement = new Map();
  const skipped = [];
  const inputIds = new Set();
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') throw new Error(`Bad SDB entry: ${JSON.stringify(entry)}`);
    const id = Number(entry.id);
    if (!Number.isInteger(id) || id < 0 || id > 0xffffffff) throw new Error(`Bad SDB entry id: ${JSON.stringify(entry)}`);
    if (inputIds.has(id)) throw new Error(`Duplicate SDB id in requested entries: ${id}`);
    inputIds.add(id);
    if (typeof entry.text !== 'string' || !entry.text.length) throw new Error(`SDB text for ${id} must be a non-empty string`);
    const text = entry.text;
    if (existing.has(id)) {
      if (options.replace === true) replacement.set(id, text);
      else skipped.push(id);
      continue;
    }
    additions.push({ id, text });
  }
  if (!additions.length && !replacement.size) throw new Error('Nothing to append or replace');

  const merged = records.concat(additions);
  const sorted = merged.slice().sort((a, b) => a.id - b.id);
  const newTableEnd = 8 + sorted.length * 12;
  const pool = [];
  let cursor = newTableEnd;
  const byText = new Map();
  function place(text) {
    const hit = byText.get(text);
    if (hit) return hit;
    const plain = Buffer.from(text, 'utf8');
    const encoded = transform(plain, cursor);
    const record = { offset: cursor, length: plain.length };
    byText.set(text, record);
    pool.push(encoded);
    cursor += encoded.length;
    return record;
  }
  const placed = sorted.map((record) => {
    if (record.text !== undefined) return { id: record.id, ...place(record.text) };
    if (replacement.has(record.id)) return { id: record.id, ...place(replacement.get(record.id)) };
    const old = decoded.get(`${record.offset}:${record.length}`);
    return { id: record.id, ...place(old.toString('utf8')) };
  });

  const header = Buffer.alloc(8 + placed.length * 12);
  header.writeUInt32LE(version === 0 ? 256 : version, 0);
  header.writeUInt32LE(placed.length, 4);
  placed.forEach((record, i) => {
    const at = 8 + i * 12;
    header.writeUInt32LE(record.offset, at);
    header.writeUInt32LE(record.length, at + 4);
    header.writeUInt32LE(record.id, at + 8);
  });
  const buffer = Buffer.concat([header, ...pool]);
  return {
    buffer,
    stats: { sourceBytes: source.length, bytes: buffer.length, records: placed.length, appended: additions.length, replaced: replacement.size, skipped, uniqueStrings: byText.size },
  };
}

function die(message) { console.error(message); process.exit(2); }
const [input, output] = process.argv.slice(2, 4);
function option(name) { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; }
if (require.main === module && (!input || !output)) die('Usage: node append_2k26_sdb_string.js <in> <out> --entries <entries.json> | --id N --text "..."');

if (require.main === module) {
  try {
    let entries;
    const entriesPath = option('--entries');
    if (entriesPath) {
      if (!fs.existsSync(entriesPath)) die('Missing --entries <entries.json>');
      entries = JSON.parse(fs.readFileSync(entriesPath, 'utf8'));
    } else {
      entries = [];
      for (let i = 0; i < process.argv.length; i += 1) {
        if (process.argv[i] === '--id') {
          const id = Number(process.argv[i + 1]);
          const textAt = process.argv.indexOf('--text', i);
          if (!Number.isInteger(id) || textAt < 0 || process.argv[textAt + 1] === undefined) die('Each --id needs a following --text');
          entries.push({ id, text: process.argv[textAt + 1] });
        }
      }
    }
    const { buffer, stats } = appendSdbStrings(fs.readFileSync(input), entries, { replace: process.argv.includes('--replace') });
    for (const id of stats.skipped) console.error(`skip ${id}: id already exists`);
    fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
    fs.writeFileSync(output, buffer);
    console.log(JSON.stringify({ output: path.resolve(output), ...stats }, null, 2));
  } catch (error) {
    die(error.message);
  }
}

module.exports = { appendSdbStrings };
