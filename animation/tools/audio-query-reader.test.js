'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const reader = require('./audio-query-reader');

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
\t\t\t\t\t"Index Order"\t: 9,
\t\t\t\t\t"Folders"\t\t: [
\t\t\t\t\t\t{ "Language": "English", "Folderspec": "audio/ra_lines_hs" },
\t\t\t\t\t\t{ "Language": "French", "Folderspec": "audio/french/ra_lines_hs" },
\t\t\t\t\t]
\t\t\t\t},
\t\t\t\t"Query": { "Query Type": "filespec", "Result Cache": false },
\t\t\t},
\t\t]
}`;

function tempDir(label) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `aurora-audio-query-${label}-`));
}

test('reads the tolerant JSON subset used by audio query files', () => {
  const parsed = reader.parseTolerantJson(SYNTHETIC_QUERY);
  assert.strictEqual(parsed.ok, true);
  assert.strictEqual(parsed.error, null);
  assert.strictEqual(Array.isArray(parsed.value.Banks), true);
  assert.strictEqual(parsed.value.Banks.length, 2);
  assert.strictEqual(parsed.value.Banks[0].Indexing['Index Order'], 0);
  assert.strictEqual(parsed.value.Banks[1].Query['Result Cache'], false);
  assert.strictEqual(reader.parseTolerantJson('{ "Name": ').ok, false);
  assert.strictEqual(reader.parseTolerantJson('{"a":1} extra').ok, false);
  assert.strictEqual(reader.parseTolerantJson('{ a: 1, }').ok, true);
  assert.strictEqual(reader.parseTolerantJson('// comment\n[1,2,3] /* tail */').value.length, 3);
  assert.strictEqual(reader.parseTolerantJson('').ok, false);
});

test('normalizes bank records and sorts them by index order', () => {
  const dir = tempDir('banks');
  try {
    const file = path.join(dir, 'bank_config.audioquery');
    fs.writeFileSync(file, SYNTHETIC_QUERY, 'utf8');
    const report = reader.readAudioQuery(file);
    assert.strictEqual(report.valid, true);
    assert.strictEqual(report.error, null);
    assert.deepStrictEqual(report.problems, []);
    assert.strictEqual(report.bytes, Buffer.byteLength(SYNTHETIC_QUERY));
    assert.strictEqual(report.sourceFolder, path.basename(dir));
    assert.deepStrictEqual(report.banks.map((bank) => bank.name), ['LINES', 'RA_LINES_HS']);
    assert.strictEqual(report.banks[0].description, 'Booth Commentary');
    assert.strictEqual(report.banks[0].indexOrder, 0);
    assert.deepStrictEqual(report.banks[0].folders, [{ index: 0, language: 'English', folderspec: 'audio/lines' }]);
    assert.deepStrictEqual(report.banks[0].query, { type: 'filespec', resultCache: true });
    assert.deepStrictEqual(report.banks[0].indexes, ['V', ['A', 'V']]);
    assert.deepStrictEqual(report.banks[1].query, { type: 'filespec', resultCache: false });
    const summary = report.summary;
    assert.strictEqual(summary.bankCount, 2);
    assert.strictEqual(summary.folderCount, 3);
    assert.deepStrictEqual(summary.languages, ['English', 'French']);
    assert.deepStrictEqual(summary.folders.map((folder) => folder.folderspec), ['audio/french/ra_lines_hs', 'audio/lines', 'audio/ra_lines_hs']);
    assert.deepStrictEqual(summary.categories[1].folderspecs, ['audio/ra_lines_hs', 'audio/french/ra_lines_hs']);
    assert.strictEqual(reader.readAudioQuery(file).summary.bankCount, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('reports unreadable or unusable query files instead of guessing', () => {
  const dir = tempDir('bad');
  try {
    const missing = reader.readAudioQuery(path.join(dir, 'nope.audioquery'));
    assert.strictEqual(missing.valid, false);
    assert.match(missing.error, /could not read/);

    const truncated = path.join(dir, 'truncated.audioquery');
    fs.writeFileSync(truncated, '{ "Banks": [ { "Indexing": { "Name": ');
    const truncatedReport = reader.readAudioQuery(truncated);
    assert.strictEqual(truncatedReport.valid, false);
    assert.match(truncatedReport.error, /line \d+ column \d+/);

    const empty = path.join(dir, 'empty.audioquery');
    fs.writeFileSync(empty, '{ "SomethingElse": [] }');
    const emptyReport = reader.readAudioQuery(empty);
    assert.strictEqual(emptyReport.valid, false);
    assert.ok(emptyReport.problems.includes('no Banks array was found'));

    const nameless = path.join(dir, 'nameless.audioquery');
    fs.writeFileSync(nameless, '{ "Banks": [ { "Indexing": { "Description": "no name" } } ] }');
    const namelessReport = reader.readAudioQuery(nameless);
    assert.strictEqual(namelessReport.valid, false);
    assert.ok(namelessReport.problems.some((problem) => /has no Name/.test(problem)));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('indexes a plain Wwise event-name catalog', () => {
  const dir = tempDir('events');
  try {
    const file = path.join(dir, 'wwise_event_names.txt');
    fs.writeFileSync(file, ['# comment', 'Play_MUS_ID_3000', 'Play_MUS_ID_3001', 'Play_HUB_61', 'Play_HUB_62', 'Stop_Crowd_Cheers', 'Play_MUS_ID_3000', '', '   '].join('\r\n'), 'utf8');
    const report = reader.readEventNames(file);
    assert.strictEqual(report.valid, true);
    assert.strictEqual(report.count, 6);
    assert.strictEqual(report.names[0], 'Play_HUB_61');
    assert.deepStrictEqual(report.duplicates, [{ name: 'Play_MUS_ID_3000', count: 2 }]);
    assert.deepStrictEqual(report.families, [{ name: 'Play', count: 5 }, { name: 'Stop', count: 1 }]);
    assert.deepStrictEqual(report.groups, [
      { name: 'Play_MUS', count: 3 },
      { name: 'Play_HUB', count: 2 },
      { name: 'Stop_Crowd', count: 1 }
    ]);
    const missing = reader.readEventNames(path.join(dir, 'nope.txt'));
    assert.strictEqual(missing.valid, false);
    assert.match(missing.error, /could not read/);
    const blank = path.join(dir, 'blank.txt');
    fs.writeFileSync(blank, '\n\n', 'utf8');
    assert.strictEqual(reader.readEventNames(blank).valid, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('combines a query file and an event catalog into one layout report', () => {
  const dir = tempDir('layout');
  try {
    const queryFile = path.join(dir, 'bank_config.audioquery');
    const eventFile = path.join(dir, 'wwise_event_names.txt');
    fs.writeFileSync(queryFile, SYNTHETIC_QUERY, 'utf8');
    fs.writeFileSync(eventFile, 'Play_A\nPlay_B\n', 'utf8');
    const layout = reader.readAudioLayout({ query: queryFile, events: eventFile });
    assert.strictEqual(layout.schema, reader.LAYOUT_SCHEMA);
    assert.strictEqual(layout.valid, true);
    assert.strictEqual(layout.query.summary.bankCount, 2);
    assert.strictEqual(layout.events.count, 2);
    assert.strictEqual(reader.readAudioLayout({}).valid, false);
    assert.strictEqual(reader.readAudioLayout({ query: queryFile }).valid, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
