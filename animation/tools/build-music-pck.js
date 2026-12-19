#!/usr/bin/env node
'use strict';

// Aurora Forge - custom music package builder.
// Builds the Wwise AKPK package the AuroraForge.CustomMusicLoader addon
// registers from <game>/sound/<name>.pck. The loader rebuilds the stock music
// bank with 2,500 custom slots: slot i uses WEM source id 1080000000 + i and is
// triggered by the bank event Play_MUS_ID_<3000 + i>.
//
// Package layout (proven against the captured Custom_Music.pck manifest):
//   "AKPK" | header_size | flags | languages_size | banks_size | sounds_size
//   externals_size | language section (20 bytes) | bank table (count 0)
//   sound table (count n, 20-byte entries) | external table (count 0)
//   payloads block-aligned to 4096; entry.start_block = offset / 4096
//
// CLI:
//   node build-music-pck.js --out Custom_Music.pck file1.wem file2.wem
//   node build-music-pck.js --out Custom_Music.pck --start-id 1080000000 a.wem b.wem
//   node build-music-pck.js --out Custom_Music.pck --map 1080000000=a.wem --map 1080000001=b.wem
//   node build-music-pck.js --inspect Custom_Music.pck
//   node build-music-pck.js --selftest
//
// --inspect is read-only: it reports the AKPK header, language list, and every
// bank/sound/external entry with its id, size, and payload offset. Only the
// header region is read, so multi-gigabyte packages are inspected without
// loading their payloads.

const fs = require('node:fs');
const path = require('node:path');

const BLOCK_SIZE = 4096;
const FLAGS = 1;
const DEFAULT_LANGUAGE_SECTION = Buffer.from('010000000c000000000000007300660078000000', 'hex');

const MAX_SECTION_ENTRIES = 100000;
const MAX_HEADER_REGION = 64 * 1024 * 1024;
const AKPK_FIXED_HEADER = 28;
const LANGUAGE_ENTRY_SIZE = 8;

function readU32(buffer, offset) {
  if (offset + 4 > buffer.length) throw new Error(`truncated u32 at 0x${offset.toString(16)}`);
  return buffer.readUInt32LE(offset);
}

// AKPK layout, proven against the supplied Wwise packages and the Aurora builder:
//   "AKPK" | header_size | flags | languages_size | banks_size | sounds_size
//   | externals_size | language section | bank table | sound table | external table | payloads
// Section sizes cover only their own bytes, so the fixed header is always 28 bytes
// and the payload area starts at 28 + languages + banks + sounds + externals.
// 20-byte entries: id | block_size | size | start_block | language_id
// 24-byte entries: id | block_size | size_lo | size_hi | start_block | language_id
function parseEntryTable(buffer, cursor, sectionSize, label, totalBytes, errors) {
  const table = { label, sectionSize, cursor, count: 0, entries: [], entrySize: null };
  const limit = Math.min(buffer.length, totalBytes);
  if (sectionSize === 0) {
    table.empty = true;
    return { table, cursor };
  }
  if (sectionSize < 4 || cursor + sectionSize > limit) {
    errors.push(`${label} table exceeds the package`);
    return { table, cursor: cursor + sectionSize };
  }
  const count = buffer.readUInt32LE(cursor);
  table.count = count;
  if (count === 0) {
    table.empty = true;
    return { table, cursor: cursor + sectionSize };
  }
  if (count > MAX_SECTION_ENTRIES) {
    errors.push(`${label} table count ${count} exceeds the ${MAX_SECTION_ENTRIES} entry limit`);
    return { table, cursor: cursor + sectionSize };
  }
  const payloadSize = sectionSize - 4;
  if (payloadSize % count) {
    errors.push(`${label} table size is not divisible by count`);
    return { table, cursor: cursor + sectionSize };
  }
  const entrySize = payloadSize / count;
  table.entrySize = entrySize;
  if (entrySize !== 20 && entrySize !== 24) {
    errors.push(`unsupported ${label} entry size ${entrySize}`);
    return { table, cursor: cursor + sectionSize };
  }
  let entry = cursor + 4;
  for (let index = 0; index < count; index += 1, entry += entrySize) {
    const id = buffer.readUInt32LE(entry);
    const blockSize = buffer.readUInt32LE(entry + 4);
    const sizeLo = buffer.readUInt32LE(entry + 8);
    const sizeHi = entrySize === 24 ? buffer.readUInt32LE(entry + 12) : 0;
    const startBlock = buffer.readUInt32LE(entry + (entrySize === 24 ? 16 : 12));
    const languageId = buffer.readUInt32LE(entry + (entrySize === 24 ? 20 : 16));
    const size = sizeLo + sizeHi * 0x100000000;
    const offset = blockSize ? startBlock * blockSize : startBlock;
    const record = { index, id, blockSize, size, startBlock, offset, languageId };
    if (offset > totalBytes || size > totalBytes - offset) errors.push(`${label} entry ${index} points outside the package`);
    table.entries.push(record);
  }
  return { table, cursor: cursor + sectionSize };
}

function parseLanguageSection(buffer, cursor, sectionSize, errors) {
  const table = { sectionSize, cursor, count: 0, languages: [], strings: [] };
  if (sectionSize === 0) {
    table.empty = true;
    return table;
  }
  if (sectionSize < 4 || cursor + sectionSize > buffer.length) {
    errors.push('language section exceeds the package');
    return table;
  }
  const count = buffer.readUInt32LE(cursor);
  table.count = count;
  if (count === 0 || count > MAX_SECTION_ENTRIES || sectionSize < 4 + count * LANGUAGE_ENTRY_SIZE) {
    if (count !== 0) errors.push('language section is too small for its language count');
    return table;
  }
  for (let index = 0; index < count; index += 1) {
    const entry = cursor + 4 + index * LANGUAGE_ENTRY_SIZE;
    const stringOffset = buffer.readUInt32LE(entry);
    const languageId = buffer.readUInt32LE(entry + 4);
    const language = { index, stringOffset, languageId, name: null };
    if (stringOffset < sectionSize && stringOffset + cursor < buffer.length) {
      const absolute = cursor + stringOffset;
      let end = absolute;
      while (end + 1 < cursor + sectionSize && end + 1 < buffer.length && !(buffer[end] === 0 && buffer[end + 1] === 0)) end += 2;
      language.name = buffer.toString('utf16le', absolute, Math.min(end + 2, cursor + sectionSize, buffer.length)).replace(/\0+$/, '');
    } else {
      errors.push(`language entry ${index} points outside the language section`);
    }
    table.languages.push(language);
  }
  return table;
}

function inspectAkpk(buffer, options = {}) {
  const totalBytes = Number.isFinite(options.totalBytes) && options.totalBytes >= buffer.length ? options.totalBytes : buffer.length;
  const errors = [];
  const inventory = {
    schema: 'aurora-forge-akpk-inventory/v1',
    file: options.file || null,
    bytes: totalBytes,
    headerBytes: buffer.length,
    valid: false,
    errors,
    header: null,
    languages: [],
    languageCount: 0,
    banks: [],
    sounds: [],
    externals: [],
    totals: { banks: 0, sounds: 0, externals: 0, payloadBytes: 0, firstOffset: null, lastEnd: null }
  };
  if (buffer.length < AKPK_FIXED_HEADER || buffer.subarray(0, 4).toString('latin1') !== 'AKPK') {
    errors.push('invalid AKPK package');
    return inventory;
  }
  const headerSize = buffer.readUInt32LE(4);
  const flags = buffer.readUInt32LE(8);
  const languagesSize = buffer.readUInt32LE(12);
  const banksSize = buffer.readUInt32LE(16);
  const soundsSize = buffer.readUInt32LE(20);
  const externalsSize = buffer.readUInt32LE(24);
  const dataOffset = AKPK_FIXED_HEADER + languagesSize + banksSize + soundsSize + externalsSize;
  inventory.header = { headerSize, flags, languagesSize, banksSize, soundsSize, externalsSize, dataOffset };
  if (!headerSize) errors.push('header size is zero');
  if (!languagesSize) errors.push('language section size is zero');
  if (!banksSize) errors.push('bank section size is zero');
  if (!soundsSize) errors.push('sound section size is zero');
  const computedHeaderSize = 24 + languagesSize + banksSize + soundsSize;
  if (headerSize !== computedHeaderSize) {
    errors.push(`header size ${headerSize} does not match the section sizes (${computedHeaderSize})`);
  }
  if (dataOffset > totalBytes) {
    errors.push('header sections exceed the package');
    return inventory;
  }

  let cursor = AKPK_FIXED_HEADER;
  const languageTable = parseLanguageSection(buffer, cursor, languagesSize, errors);
  inventory.languageCount = languageTable.count;
  inventory.languages = languageTable.languages;
  cursor += languagesSize;
  const bankTable = parseEntryTable(buffer, cursor, banksSize, 'bank', totalBytes, errors);
  const soundTable = parseEntryTable(buffer, cursor + banksSize, soundsSize, 'sound', totalBytes, errors);
  const externalTable = parseEntryTable(buffer, cursor + banksSize + soundsSize, externalsSize, 'external', totalBytes, errors);
  inventory.banks = bankTable.table.entries;
  inventory.sounds = soundTable.table.entries;
  inventory.externals = externalTable.table.entries;
  inventory.tables = {
    bank: { count: bankTable.table.count, entrySize: bankTable.table.entrySize, empty: Boolean(bankTable.table.empty) },
    sound: { count: soundTable.table.count, entrySize: soundTable.table.entrySize, empty: Boolean(soundTable.table.empty) },
    external: { count: externalTable.table.count, entrySize: externalTable.table.entrySize, empty: Boolean(externalTable.table.empty) }
  };

  let payloadBytes = 0;
  let firstOffset = null;
  let lastEnd = null;
  for (const entry of inventory.banks.concat(inventory.sounds, inventory.externals)) {
    payloadBytes += entry.size;
    if (firstOffset === null || entry.offset < firstOffset) firstOffset = entry.offset;
    if (lastEnd === null || entry.offset + entry.size > lastEnd) lastEnd = entry.offset + entry.size;
  }
  inventory.totals = {
    banks: inventory.banks.length,
    sounds: inventory.sounds.length,
    externals: inventory.externals.length,
    payloadBytes,
    firstOffset,
    lastEnd,
    entryCount: inventory.banks.length + inventory.sounds.length + inventory.externals.length
  };
  if (lastEnd !== null && lastEnd > totalBytes) errors.push('entry payloads extend past the end of the package');
  inventory.valid = errors.length === 0;
  return inventory;
}

function readRegion(fd, length, position) {
  const buffer = Buffer.alloc(length);
  let read = 0;
  while (read < length) {
    const bytes = fs.readSync(fd, buffer, read, length - read, position + read);
    if (!bytes) break;
    read += bytes;
  }
  return read === length ? buffer : buffer.subarray(0, read);
}

function inspectAkpkFile(filePath) {
  const resolved = path.resolve(String(filePath || ''));
  const stats = fs.statSync(resolved);
  const inventory = {
    schema: 'aurora-forge-akpk-inventory/v1',
    file: resolved,
    bytes: stats.size,
    headerBytes: 0,
    valid: false,
    errors: [],
    header: null,
    languages: [],
    languageCount: 0,
    banks: [],
    sounds: [],
    externals: [],
    totals: { banks: 0, sounds: 0, externals: 0, payloadBytes: 0, firstOffset: null, lastEnd: null }
  };
  if (!stats.isFile()) {
    inventory.errors.push('not a regular file');
    return inventory;
  }
  if (stats.size < AKPK_FIXED_HEADER) {
    inventory.errors.push('invalid AKPK package');
    return inventory;
  }
  const fd = fs.openSync(resolved, 'r');
  try {
    const fixed = readRegion(fd, AKPK_FIXED_HEADER, 0);
    if (fixed.length !== AKPK_FIXED_HEADER || fixed.subarray(0, 4).toString('latin1') !== 'AKPK') {
      inventory.errors.push('invalid AKPK package');
      return inventory;
    }
    const languagesSize = fixed.readUInt32LE(12);
    const banksSize = fixed.readUInt32LE(16);
    const soundsSize = fixed.readUInt32LE(20);
    const externalsSize = fixed.readUInt32LE(24);
    const regionLength = AKPK_FIXED_HEADER + languagesSize + banksSize + soundsSize + externalsSize;
    if (regionLength > stats.size) {
      inventory.errors.push('header sections exceed the package');
      return inventory;
    }
    if (regionLength > MAX_HEADER_REGION) {
      inventory.errors.push(`header region ${regionLength} bytes exceeds the ${MAX_HEADER_REGION} byte inspection limit`);
      return inventory;
    }
    const region = readRegion(fd, regionLength, 0);
    if (region.length !== regionLength) {
      inventory.errors.push('could not read the package header region');
      return inventory;
    }
    return inspectAkpk(region, { file: resolved, totalBytes: stats.size });
  } finally {
    fs.closeSync(fd);
  }
}

function validateAkpk(buffer) {
  if (buffer.length < 24 || buffer.subarray(0, 4).toString('latin1') !== 'AKPK') return 'invalid AKPK package';
  const headerSize = readU32(buffer, 4);
  const langSize = readU32(buffer, 12);
  const bankSize = readU32(buffer, 16);
  const soundSize = readU32(buffer, 20);
  let cursor = 24;
  let externalSize = 0;
  const known = 16 + langSize + bankSize + soundSize;
  if (known < headerSize) {
    externalSize = readU32(buffer, cursor);
    cursor += 4;
  }
  const languagesEnd = cursor + langSize;
  if (languagesEnd > buffer.length) return 'language section exceeds package';
  cursor = languagesEnd;
  const parseTable = (sectionSize, label) => {
    const end = cursor + sectionSize;
    if (end > buffer.length) return `${label} table exceeds package`;
    if (sectionSize === 0) return null;
    const count = readU32(buffer, cursor);
    if (count === 0) { cursor = end; return null; }
    const payload = sectionSize - 4;
    if (payload % count) return `${label} table size is not divisible by count`;
    const entrySize = payload / count;
    if (entrySize !== 20 && entrySize !== 24) return `unsupported ${label} entry size ${entrySize}`;
    let entry = cursor + 4;
    for (let i = 0; i < count; i += 1, entry += entrySize) {
      const block = readU32(buffer, entry + 4);
      const sizeLo = readU32(buffer, entry + 8);
      const sizeHi = entrySize === 24 ? readU32(buffer, entry + 12) : 0;
      const start = readU32(buffer, entry + (entrySize === 24 ? 16 : 12));
      const size = sizeLo | (sizeHi * 0x100000000);
      const offset = block ? start * block : start;
      if (offset > buffer.length || size > buffer.length - offset) return `${label} entry points outside package`;
    }
    cursor = end;
    return null;
  };
  return parseTable(bankSize, 'bank') || parseTable(soundSize, 'sound') || parseTable(externalSize, 'external') || null;
}

function buildMusicPck(options) {
  const entries = options.entries || [];
  if (!entries.length) throw new Error('no WEM entries provided');
  for (const entry of entries) {
    if (!entry.path || !fs.existsSync(entry.path)) throw new Error(`missing WEM: ${entry.path}`);
    if (!Number.isSafeInteger(entry.id) || entry.id < 0) throw new Error(`invalid WEM id: ${entry.id}`);
  }
  const languageSection = options.languageSection || DEFAULT_LANGUAGE_SECTION;
  const soundsSize = 4 + entries.length * 20;
  const headerSize = 24 + languageSection.length + 4 + soundsSize;

  const chunks = [];
  const header = Buffer.alloc(28);
  header.write('AKPK', 0, 'latin1');
  header.writeUInt32LE(headerSize, 4);
  header.writeUInt32LE(FLAGS, 8);
  header.writeUInt32LE(languageSection.length, 12);
  header.writeUInt32LE(4, 16);
  header.writeUInt32LE(soundsSize, 20);
  header.writeUInt32LE(4, 24);
  chunks.push(header, languageSection);

  const bankTable = Buffer.alloc(4);
  chunks.push(bankTable);

  const soundTable = Buffer.alloc(4 + entries.length * 20);
  soundTable.writeUInt32LE(entries.length, 0);
  chunks.push(soundTable);

  const externalTable = Buffer.alloc(4);
  chunks.push(externalTable);

  let cursor = 28 + languageSection.length + 4 + soundsSize + 4;
  const padToBlock = () => {
    const remainder = cursor % BLOCK_SIZE;
    if (remainder === 0) return;
    const pad = Buffer.alloc(BLOCK_SIZE - remainder);
    chunks.push(pad);
    cursor += pad.length;
  };
  padToBlock();

  const manifestEntries = [];
  entries.forEach((entry, index) => {
    const payload = fs.readFileSync(entry.path);
    const startBlock = cursor / BLOCK_SIZE;
    soundTable.writeUInt32LE(entry.id, 4 + index * 20);
    soundTable.writeUInt32LE(BLOCK_SIZE, 4 + index * 20 + 4);
    soundTable.writeUInt32LE(payload.length, 4 + index * 20 + 8);
    soundTable.writeUInt32LE(startBlock, 4 + index * 20 + 12);
    soundTable.writeUInt32LE(0, 4 + index * 20 + 16);
    chunks.push(payload);
    cursor += payload.length;
    manifestEntries.push({ kind: 'sound', file_id: entry.id, block_size: BLOCK_SIZE, size: payload.length, start_block: startBlock, language_id: 0, offset: startBlock * BLOCK_SIZE });
    padToBlock();
  });

  const packageBuffer = Buffer.concat(chunks, cursor);
  const manifest = {
    package: {
      size: packageBuffer.length,
      header_size: headerSize,
      flags: FLAGS,
      languages_size: languageSection.length,
      banks_size: 4,
      sounds_size: soundsSize,
      externals_size: 4
    },
    entries: manifestEntries
  };
  return { buffer: packageBuffer, manifest };
}

function parseArgs(argv) {
  const options = { out: null, startId: 1080000000, files: [], maps: [], inspect: null, selftest: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out') options.out = argv[++i];
    else if (arg === '--inspect') options.inspect = argv[++i];
    else if (arg === '--start-id') options.startId = Number(argv[++i]);
    else if (arg === '--map') options.maps.push(argv[++i]);
    else if (arg === '--selftest') options.selftest = true;
    else if (arg.startsWith('--')) throw new Error(`unknown option ${arg}`);
    else options.files.push(arg);
  }
  return options;
}

function selftest() {
  const sampleDir = 'D:/AuroraForge-Aug26/DataCtrlLink-MusicOnly/analysis/custom_music_pck';
  const first = path.join(sampleDir, '1080000000.wem');
  const second = path.join(sampleDir, '1080000001.wem');
  if (!fs.existsSync(first) || !fs.existsSync(second)) throw new Error('sample WEMs not found for selftest');
  const built = buildMusicPck({ entries: [{ id: 1080000000, path: first }, { id: 1080000001, path: second }] });
  const error = validateAkpk(built.buffer);
  if (error) throw new Error(`selftest validation failed: ${error}`);
  const m = built.manifest;
  if (m.package.header_size !== 24 + 20 + 4 + (4 + 2 * 20)) throw new Error('selftest header size mismatch');
  const expectedFirstBlock = Math.ceil((28 + 20 + 4 + (4 + 2 * 20) + 4) / BLOCK_SIZE);
  if (m.entries[0].start_block !== expectedFirstBlock) throw new Error(`selftest first start_block ${m.entries[0].start_block} != ${expectedFirstBlock}`);
  if (m.entries[1].offset !== Math.ceil((m.entries[0].offset + m.entries[0].size) / BLOCK_SIZE) * BLOCK_SIZE) throw new Error('selftest second offset not block aligned');
  const out = path.join(require('node:os').tmpdir(), 'aurora-music-selftest.pck');
  fs.writeFileSync(out, built.buffer);
  const reparsed = validateAkpk(fs.readFileSync(out));
  if (reparsed) throw new Error(`selftest reparse failed: ${reparsed}`);
  console.log('selftest passed');
  console.log('package:', out, built.buffer.length, 'bytes');
  console.log('manifest:', JSON.stringify(built.manifest.package));
  return 0;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.selftest) return selftest();
  if (options.inspect) {
    const inventory = inspectAkpkFile(options.inspect);
    console.log(JSON.stringify(inventory, null, 2));
    return inventory.valid ? 0 : 1;
  }
  if (!options.out) throw new Error('--out is required');
  const entries = [];
  for (const map of options.maps) {
    const [id, file] = map.split('=');
    entries.push({ id: Number(id), path: path.resolve(file) });
  }
  let next = options.startId;
  for (const file of options.files) {
    entries.push({ id: next, path: path.resolve(file) });
    next += 1;
  }
  const built = buildMusicPck({ entries });
  const error = validateAkpk(built.buffer);
  if (error) throw new Error(error);
  fs.mkdirSync(path.dirname(path.resolve(options.out)), { recursive: true });
  fs.writeFileSync(path.resolve(options.out), built.buffer);
  fs.writeFileSync(path.resolve(options.out) + '.manifest.json', JSON.stringify(built.manifest, null, 2) + '\n');
  console.log(`built ${options.out}: ${built.buffer.length} bytes, ${entries.length} sound entries`);
  return 0;
}

module.exports = { buildMusicPck, validateAkpk, inspectAkpk, inspectAkpkFile, DEFAULT_LANGUAGE_SECTION };

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(String(error && error.message ? error.message : error));
    process.exitCode = 2;
  }
}
