'use strict';

// Aurora Forge - read-only reader for Wwise audio query and event catalogs.
//
// The reference "SoundFactory" application describes its commentary, ring
// announcer, superstar VO, and crowd-chant categories in a bank_config.audioquery
// file and ships a plain-text Wwise event-name list. Those two files are a
// documented contract, so Aurora reads them directly instead of depending on
// that application. Nothing is executed and no third-party asset is bundled.
//
// bank_config.audioquery is JSON with unquoted keys, tab indentation, and
// trailing commas. A tiny recursive-descent reader accepts that subset without
// eval, so an untrusted file can never run code.
//
// CLI:
//   node audio-query-reader.js --query bank_config.audioquery
//   node audio-query-reader.js --events wwise_event_names.txt
//   node audio-query-reader.js --query <file> --events <file> --out report.json
//   node audio-query-reader.js --selftest

const fs = require('node:fs');
const path = require('node:path');

const QUERY_SCHEMA = 'aurora-forge-audio-query/v1';
const EVENT_SCHEMA = 'aurora-forge-audio-event-index/v1';
const LAYOUT_SCHEMA = 'aurora-forge-audio-layout/v1';

// ---------------------------------------------------------------- tolerant JSON

function parseTolerantJson(text) {
  const source = String(text == null ? '' : text);
  let index = 0;
  let line = 1;
  let column = 1;

  function fail(message) {
    return { ok: false, error: `${message} at line ${line} column ${column}`, value: null };
  }
  function peek(offset) {
    return source[index + (offset || 0)];
  }
  function advance() {
    const character = source[index];
    index += 1;
    if (character === '\n') {
      line += 1;
      column = 1;
    } else {
      column += 1;
    }
    return character;
  }
  function skipWhitespace() {
    for (;;) {
      const character = peek();
      if (character === ' ' || character === '\t' || character === '\r' || character === '\n' || character === '\f' || character === '\v') {
        advance();
        continue;
      }
      if (character === '/' && peek(1) === '/') {
        while (index < source.length && peek() !== '\n') advance();
        continue;
      }
      if (character === '/' && peek(1) === '*') {
        advance();
        advance();
        while (index < source.length && !(peek() === '*' && peek(1) === '/')) advance();
        if (index < source.length) {
          advance();
          advance();
        }
        continue;
      }
      return;
    }
  }
  function parseString() {
    const quote = advance();
    let value = '';
    for (;;) {
      const character = peek();
      if (character === undefined) return fail('unterminated string');
      if (character === quote) {
        advance();
        return { ok: true, value };
      }
      if (character === '\\') {
        advance();
        const escape = peek();
        if (escape === 'u') {
          let code = '';
          for (let i = 0; i < 4; i += 1) {
            advance();
            const digit = peek();
            if (digit === undefined || !/[0-9a-fA-F]/.test(digit)) return fail('invalid unicode escape');
            code += digit;
          }
          advance();
          value += String.fromCharCode(parseInt(code, 16));
          continue;
        }
        advance();
        const map = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '0': '\0' };
        value += map[escape] !== undefined ? map[escape] : escape;
        continue;
      }
      value += advance();
    }
  }
  function parseNumber() {
    const start = index;
    if (peek() === '-' || peek() === '+') advance();
    while (peek() !== undefined && /[0-9]/.test(peek())) advance();
    if (peek() === '.') {
      advance();
      while (peek() !== undefined && /[0-9]/.test(peek())) advance();
    }
    if (peek() === 'e' || peek() === 'E') {
      advance();
      if (peek() === '+' || peek() === '-') advance();
      while (peek() !== undefined && /[0-9]/.test(peek())) advance();
    }
    const raw = source.slice(start, index);
    if (!raw || raw === '-' || raw === '+' || !Number.isFinite(Number(raw))) return fail(`invalid number "${raw}"`);
    return { ok: true, value: Number(raw) };
  }
  function parseKeyword() {
    const start = index;
    while (peek() !== undefined && /[A-Za-z]/.test(peek())) advance();
    const word = source.slice(start, index);
    if (word === 'true') return { ok: true, value: true };
    if (word === 'false') return { ok: true, value: false };
    if (word === 'null') return { ok: true, value: null };
    return fail(`unexpected token "${word || peek() || 'end of input'}"`);
  }
  function parseKey() {
    skipWhitespace();
    const character = peek();
    if (character === '"' || character === "'") return parseString();
    const start = index;
    while (peek() !== undefined && /[A-Za-z0-9_$]/.test(peek())) advance();
    if (index === start) return fail('expected an object key');
    return { ok: true, value: source.slice(start, index) };
  }
  function parseArray() {
    advance();
    const value = [];
    skipWhitespace();
    if (peek() === ']') {
      advance();
      return { ok: true, value };
    }
    for (;;) {
      const item = parseValue();
      if (!item.ok) return item;
      value.push(item.value);
      skipWhitespace();
      const separator = peek();
      if (separator === ',') {
        advance();
        skipWhitespace();
        if (peek() === ']') {
          advance();
          return { ok: true, value };
        }
        continue;
      }
      if (separator === ']') {
        advance();
        return { ok: true, value };
      }
      return fail("expected ',' or ']' in array");
    }
  }
  function parseObject() {
    advance();
    const value = {};
    skipWhitespace();
    if (peek() === '}') {
      advance();
      return { ok: true, value };
    }
    for (;;) {
      const key = parseKey();
      if (!key.ok) return key;
      skipWhitespace();
      if (peek() !== ':') return fail("expected ':' after an object key");
      advance();
      const item = parseValue();
      if (!item.ok) return item;
      value[key.value] = item.value;
      skipWhitespace();
      const separator = peek();
      if (separator === ',') {
        advance();
        skipWhitespace();
        if (peek() === '}') {
          advance();
          return { ok: true, value };
        }
        continue;
      }
      if (separator === '}') {
        advance();
        return { ok: true, value };
      }
      return fail("expected ',' or '}' in object");
    }
  }
  function parseValue() {
    skipWhitespace();
    const character = peek();
    if (character === undefined) return fail('unexpected end of input');
    if (character === '{') return parseObject();
    if (character === '[') return parseArray();
    if (character === '"' || character === "'") return parseString();
    if (character === '-' || character === '+' || (character >= '0' && character <= '9')) return parseNumber();
    return parseKeyword();
  }

  const parsed = parseValue();
  if (!parsed.ok) return parsed;
  skipWhitespace();
  if (index < source.length) return fail(`unexpected trailing content "${source.slice(index, index + 24)}"`);
  return { ok: true, value: parsed.value, error: null };
}

// ------------------------------------------------------------------- query file

function normalizeKey(key) {
  return String(key == null ? '' : key).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function fieldMap(raw) {
  const map = {};
  for (const key of Object.keys(raw || {})) map[normalizeKey(key)] = raw[key];
  return map;
}

function asString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function asNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function normalizeFolder(raw, index) {
  const fields = fieldMap(raw);
  return {
    index,
    language: asString(fields.language),
    folderspec: asString(fields.folderspec) || asString(fields.folder) || asString(fields.path)
  };
}

function normalizeBank(raw, index, problems) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    problems.push(`bank ${index} is not an object`);
    return null;
  }
  // Reference files nest the description fields under "Indexing" and keep the
  // query beside it. Accept both that shape and a flat one.
  const fields = fieldMap(raw);
  const indexing = fields.indexing && typeof fields.indexing === 'object' && !Array.isArray(fields.indexing) ? fieldMap(fields.indexing) : null;
  const merged = Object.assign({}, indexing || {}, fields);
  const name = asString(merged.name);
  if (!name) {
    problems.push(`bank ${index} has no Name`);
    return null;
  }
  const folders = Array.isArray(merged.folders)
    ? merged.folders.map((folder, folderIndex) => normalizeFolder(folder, folderIndex)).filter(Boolean)
    : [];
  const query = merged.query && typeof merged.query === 'object' && !Array.isArray(merged.query) ? fieldMap(merged.query) : null;
  const known = new Set(['name', 'description', 'indexorder', 'folders', 'indexes', 'query', 'indexing']);
  return {
    index,
    name,
    description: asString(merged.description),
    indexOrder: asNumber(merged.indexorder),
    folders,
    indexes: merged.indexes === undefined ? null : merged.indexes,
    query: query ? { type: asString(query.querytype), resultCache: query.resultcache === true || query.resultcache === 'true' } : null,
    unknownFields: Object.keys(merged).filter((key) => !known.has(key)).sort()
  };
}

function readAudioQuery(filePath) {
  const resolved = path.resolve(String(filePath || ''));
  const report = {
    schema: QUERY_SCHEMA,
    source: resolved,
    sourceFolder: path.basename(path.dirname(resolved)),
    bytes: 0,
    valid: false,
    error: null,
    banks: [],
    problems: [],
    summary: null
  };
  let text = '';
  try {
    text = fs.readFileSync(resolved, 'utf8');
  } catch (error) {
    report.error = `could not read the query file: ${error.message}`;
    return report;
  }
  report.bytes = Buffer.byteLength(text);
  const parsed = parseTolerantJson(text);
  if (!parsed.ok) {
    report.error = parsed.error;
    return report;
  }
  const root = fieldMap(parsed.value);
  const rawBanks = Array.isArray(root.banks) ? root.banks : [];
  if (!rawBanks.length) report.problems.push('no Banks array was found');
  const banks = rawBanks.map((raw, index) => normalizeBank(raw, index, report.problems)).filter(Boolean);
  banks.sort((a, b) => {
    const left = a.indexOrder === null ? Number.MAX_SAFE_INTEGER : a.indexOrder;
    const right = b.indexOrder === null ? Number.MAX_SAFE_INTEGER : b.indexOrder;
    return left - right || a.name.localeCompare(b.name, undefined, { numeric: true });
  });
  report.banks = banks;
  report.summary = summarizeBanks(banks);
  report.valid = report.problems.length === 0 && banks.length > 0;
  if (!report.valid && !report.error) report.error = report.problems.join('; ') || 'no usable bank entries';
  return report;
}

function summarizeBanks(banks) {
  const folders = new Map();
  const languages = new Set();
  for (const bank of banks) {
    for (const folder of bank.folders) {
      const key = folder.folderspec || '';
      if (!folders.has(key)) folders.set(key, { folderspec: key, languages: new Set(), banks: [] });
      const entry = folders.get(key);
      if (folder.language) {
        entry.languages.add(folder.language);
        languages.add(folder.language);
      }
      entry.banks.push(bank.name);
    }
  }
  const byText = (a, b) => a.localeCompare(b, undefined, { numeric: true });
  return {
    bankCount: banks.length,
    languages: Array.from(languages).sort(byText),
    folderCount: folders.size,
    folders: Array.from(folders.values())
      .map((entry) => ({ folderspec: entry.folderspec, languages: Array.from(entry.languages).sort(byText), banks: entry.banks.slice().sort(byText) }))
      .sort((a, b) => byText(a.folderspec, b.folderspec)),
    categories: banks.map((bank) => ({
      name: bank.name,
      description: bank.description,
      indexOrder: bank.indexOrder,
      folderspecs: bank.folders.map((folder) => folder.folderspec).filter(Boolean),
      languages: bank.folders.map((folder) => folder.language).filter(Boolean)
    }))
  };
}

// ---------------------------------------------------------------- event catalog

function readEventNames(filePath) {
  const resolved = path.resolve(String(filePath || ''));
  const report = {
    schema: EVENT_SCHEMA,
    source: resolved,
    bytes: 0,
    valid: false,
    error: null,
    count: 0,
    names: [],
    duplicates: [],
    families: [],
    groups: []
  };
  let text = '';
  try {
    text = fs.readFileSync(resolved, 'utf8');
  } catch (error) {
    report.error = `could not read the event list: ${error.message}`;
    return report;
  }
  report.bytes = Buffer.byteLength(text);
  const lines = text.split(/\r?\n/);
  const seen = new Map();
  const names = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;
    names.push(trimmed);
    seen.set(trimmed, (seen.get(trimmed) || 0) + 1);
  }
  report.names = names.slice().sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  report.count = names.length;
  report.duplicates = Array.from(seen.entries()).filter((entry) => entry[1] > 1).map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
  const familyCounts = new Map();
  const groupCounts = new Map();
  for (const name of names) {
    const parts = name.split('_');
    const family = parts[0] || '';
    const group = parts.length > 1 ? `${parts[0]}_${parts[1]}` : family;
    familyCounts.set(family, (familyCounts.get(family) || 0) + 1);
    groupCounts.set(group, (groupCounts.get(group) || 0) + 1);
  }
  const toList = (map) => Array.from(map.entries()).map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, undefined, { numeric: true }));
  report.families = toList(familyCounts);
  report.groups = toList(groupCounts);
  report.valid = names.length > 0;
  if (!report.valid && !report.error) report.error = 'no event names were found';
  return report;
}

// --------------------------------------------------------------------- combined

function readAudioLayout(files = {}) {
  const query = files.query ? readAudioQuery(files.query) : null;
  const events = files.events ? readEventNames(files.events) : null;
  return {
    schema: LAYOUT_SCHEMA,
    query,
    events,
    valid: Boolean((query && query.valid) || (events && events.valid))
  };
}

// ------------------------------------------------------------------------- CLI

const SYNTHETIC_QUERY = `{
\t"Banks":
\t\t[
\t\t\t{
\t\t\t\t"Indexing": {
\t\t\t\t\t"Name"\t\t\t: "LINES",
\t\t\t\t\t"Description"\t: "Booth Commentary",
\t\t\t\t\t"Index Order"\t: 0,
\t\t\t\t\t"Folders"\t\t: [ { "Language": "English", "Folderspec": "audio/lines" } ],
\t\t\t\t\t"Indexes"\t\t: [ "V", [ "A", "V" ] ]
\t\t\t\t},
\t\t\t\t"Query": { "Query Type": "filespec", "Result Cache": true },
\t\t\t},
\t\t\t{
\t\t\t\t"Indexing": {
\t\t\t\t\t"Name"\t\t\t: "RA_LINES_HS",
\t\t\t\t\t"Description"\t: "Hometown-Specific Ring Announcer",
\t\t\t\t\t"Index Order"\t: 15,
\t\t\t\t\t"Folders"\t\t: [ { "Language": "English", "Folderspec": "audio/ra_lines_hs" } ]
\t\t\t\t},
\t\t\t\t"Query": { "Query Type": "filespec", "Result Cache": true },
\t\t\t},
\t\t]
}`;

function selftest() {
  const parsed = parseTolerantJson(SYNTHETIC_QUERY);
  if (!parsed.ok) throw new Error(`synthetic query did not parse: ${parsed.error}`);
  const root = fieldMap(parsed.value);
  if (!Array.isArray(root.banks) || root.banks.length !== 2) throw new Error('synthetic bank count mismatch');
  const banks = root.banks.map((raw, index) => normalizeBank(raw, index, [])).filter(Boolean);
  const first = banks.find((bank) => bank.name === 'LINES');
  if (!first || first.description !== 'Booth Commentary' || first.indexOrder !== 0) throw new Error('synthetic LINES bank mismatch');
  if (!first.folders.length || first.folders[0].folderspec !== 'audio/lines') throw new Error('synthetic folderspec mismatch');
  if (!first.query || first.query.type !== 'filespec' || first.query.resultCache !== true) throw new Error('synthetic query mismatch');
  const sorted = banks.slice().sort((a, b) => a.indexOrder - b.indexOrder);
  if (sorted[0].name !== 'LINES' || sorted[1].name !== 'RA_LINES_HS') throw new Error('index order sort mismatch');
  const events = readEventNames({ path: '' });
  if (events.error === null) throw new Error('an empty path must report an error');
  const invalid = parseTolerantJson('{ "Name": ');
  if (invalid.ok) throw new Error('truncated JSON must fail');
  const trailing = parseTolerantJson('{"a":1} extra');
  if (trailing.ok) throw new Error('trailing content must fail');
  console.log('selftest passed');
  return 0;
}

function parseArgs(argv) {
  const options = { query: null, events: null, out: null, selftest: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--query') options.query = argv[++i];
    else if (arg === '--events') options.events = argv[++i];
    else if (arg === '--out') options.out = argv[++i];
    else if (arg === '--selftest') options.selftest = true;
    else if (arg.startsWith('--')) throw new Error(`unknown option ${arg}`);
    else throw new Error(`unexpected argument ${arg}`);
  }
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.selftest) return selftest();
  if (!options.query && !options.events) throw new Error('pass --query <bank_config.audioquery> and/or --events <event list>');
  const layout = readAudioLayout({ query: options.query, events: options.events });
  const text = JSON.stringify(layout, null, 2) + '\n';
  if (options.out) {
    fs.mkdirSync(path.dirname(path.resolve(options.out)), { recursive: true });
    fs.writeFileSync(path.resolve(options.out), text, 'utf8');
    console.log(`wrote ${options.out}`);
  } else {
    process.stdout.write(text);
  }
  return layout.valid ? 0 : 1;
}

module.exports = {
  QUERY_SCHEMA,
  EVENT_SCHEMA,
  LAYOUT_SCHEMA,
  parseTolerantJson,
  readAudioQuery,
  readEventNames,
  readAudioLayout,
  summarizeBanks,
  normalizeBank
};

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(String(error && error.message ? error.message : error));
    process.exitCode = 2;
  }
}
