'use strict';
// Clean-room WWE 2K25/2K26 SDB reader: u32 version, u32 record count, then
// 12-byte (offset,length,id) records over either the legacy rolling-XOR pool
// or the WWE 2K26 offset-keyed pool:
//   key = (offset & 0xff) ^ 0xcd; out[i] = raw[i] ^ prev; prev = raw[i].
// Records may alias one deduplicated payload. Returns records in table order:
// [{ index, offset, length, id, text }]. Throws on structural violations.
const fs = require('fs');
const { transform: transform26 } = require('./sdb-2k26');

function initialKey(offset) { return (offset & 0xff) ^ 0xcd; }
function decode(bytes, offset) {
  const out = Buffer.alloc(bytes.length);
  let previous = initialKey(offset);
  for (let i = 0; i < bytes.length; i++) { out[i] = bytes[i] ^ previous; previous = bytes[i]; }
  return out;
}
function readSdbRecords(buffer) {
  if (buffer.length < 8) throw new Error('readSdbRecords: buffer too short');
  const version = buffer.readUInt32LE(0);
  const count = buffer.readUInt32LE(4);
  const tableEnd = 8 + count * 12;
  if (tableEnd > buffer.length) throw new Error('readSdbRecords: record table exceeds buffer');
  const records = [];
  for (let index = 0; index < count; index++) {
    const at = 8 + index * 12;
    const record = {
      index,
      offset: buffer.readUInt32LE(at),
      length: buffer.readUInt32LE(at + 4),
      id: buffer.readUInt32LE(at + 8),
    };
    if (record.offset < tableEnd || record.offset + record.length > buffer.length) {
      throw new Error(`readSdbRecords: invalid record ${index}`);
    }
    const payload = buffer.subarray(record.offset, record.offset + record.length);
    record.text = (version === 256 ? transform26(payload, record.offset) : decode(payload, record.offset)).toString('utf8');
    records.push(record);
  }
  return records;
}

// WWE 2K26 ships two string pools that both declare version 256: the current
// offset-keyed pool (sdb-2k26.transform) and an older rolling-XOR pool. The
// codec is chosen by sampling printable text, exactly like
// team-editor-service.readEngSdb; an unreadable file is an error, never a guess.
function readSdbRecordsAuto(buffer) {
  if (buffer.length < 8) throw new Error('readSdbRecordsAuto: buffer too short');
  const version = buffer.readUInt32LE(0);
  const count = buffer.readUInt32LE(4);
  const tableEnd = 8 + count * 12;
  if (tableEnd > buffer.length) throw new Error('readSdbRecordsAuto: record table exceeds buffer');
  if (!count) return { encoding: 'empty', quality: 0, records: [] };

  const records = [];
  for (let index = 0; index < count; index++) {
    const at = 8 + index * 12;
    const record = {
      index,
      offset: buffer.readUInt32LE(at),
      length: buffer.readUInt32LE(at + 4),
      id: buffer.readUInt32LE(at + 8) >>> 0,
    };
    if (record.offset < tableEnd || record.offset + record.length > buffer.length) {
      throw new Error(`readSdbRecordsAuto: invalid record ${index}`);
    }
    records.push(record);
  }

  const decodeRecord = (record, mode) => {
    const payload = buffer.subarray(record.offset, record.offset + record.length);
    return (mode === 'legacy' ? decode(payload, record.offset) : transform26(payload, record.offset)).toString('utf8');
  };
  const candidates = version === 256
    ? [{ mode: '2k26', encoding: '2k26-offset-keyed' }, { mode: 'legacy', encoding: 'legacy-rolling-xor' }]
    : [{ mode: 'legacy', encoding: 'legacy-rolling-xor' }];
  const step = Math.max(1, Math.floor(records.length / 200));
  let chosen = null;
  for (const candidate of candidates) {
    let seen = 0;
    let good = 0;
    for (let index = 0; index < records.length; index += step) {
      const text = decodeRecord(records[index], candidate.mode);
      if (!text) continue;
      seen += 1;
      if (!text.includes('\uFFFD') && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text) && /[A-Za-z]/.test(text)) good += 1;
    }
    const quality = seen ? good / seen : 0;
    if (!chosen || quality > chosen.quality) chosen = { ...candidate, quality };
  }
  if (!chosen || chosen.quality < 0.9) {
    throw new Error(`readSdbRecordsAuto: could not decode the string pool (best sample match ${chosen ? chosen.quality.toFixed(2) : '0.00'}); no name was read.`);
  }
  for (const record of records) record.text = decodeRecord(record, chosen.mode);
  return { encoding: chosen.encoding, quality: chosen.quality, records };
}

function findSdbRecord(buffer, id) {
  return readSdbRecords(buffer).find((record) => record.id === (id >>> 0)) || null;
}
function isPrintableSdbText(text) {
  return [...Buffer.from(text, 'utf8')].every((char) => char === 0 || (char >= 0x20 && char < 0x7f));
}
function summarizeSdb(buffer) {
  const records = readSdbRecords(buffer);
  const decodable = records.filter((record) => isPrintableSdbText(record.text)).length;
  return {
    bytes: buffer.length,
    count: records.length,
    decodable,
    lastId: records.length ? records[records.length - 1].id : null,
  };
}

module.exports = { initialKey, decode, readSdbRecords, readSdbRecordsAuto, findSdbRecord, isPrintableSdbText, summarizeSdb };

if (require.main === module) {
  const file = process.argv[2];
  const want = process.argv[3] === undefined ? null : Number(process.argv[3]);
  if (!file) {
    console.error('Usage: node sdb-read.js <input.sdb> [id]');
    process.exit(2);
  }
  const buffer = fs.readFileSync(file);
  const records = readSdbRecords(buffer);
  if (want === null) {
    console.log(JSON.stringify(summarizeSdb(buffer)));
  } else {
    console.log(JSON.stringify(findSdbRecord(buffer, want)));
  }
}
