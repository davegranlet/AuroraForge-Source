'use strict';
// Synthetic coverage for every code in cak-import-fixes.classify().
// The cases are deliberately byte-light: the classifier only ever sees a reason
// string, an archive size and (optionally) the first 8 header bytes or the
// 21-word catalogue header from cak-foundry's reader.

const test = require('node:test');
const assert = require('node:assert/strict');
const { classify, CODES, MAX_ARCHIVE_BYTES } = require('./cak-import-fixes');

const fdirPrefix = (major, minor) => Uint8Array.from([0x46, 0x44, 0x49, 0x52, major, minor, 0x00, 0x81]);
const catalogue = (overrides = {}) => {
  // words[0] files, words[1] folders, words[15] string size, words[17] string offset
  const words = new Array(21).fill(0);
  words[0] = 12; words[1] = 3;
  words[3] = words[1] * 12; words[6] = words[0] * 12;
  words[5] = 92; words[8] = words[5] + words[3]; words[11] = words[8] + words[6];
  words[12] = 200; words[14] = words[11] + words[9];
  words[15] = 64; words[17] = words[14] + words[12]; words[20] = words[17] + words[15];
  Object.assign(words, overrides);
  return words;
};

const RESULTS = [];
function check(input, expected) {
  const result = classify(input);
  RESULTS.push(result);
  assert.equal(result.code, expected.code, `code for ${JSON.stringify(input.error || input.header && 'header')}`);
  if (expected.fixable !== undefined) assert.equal(result.fixable, expected.fixable, `fixable for ${result.code}`);
  if (expected.fixable === true) {
    assert.ok(result.fix && typeof result.fix.summary === 'string' && result.fix.steps.length > 0, 'fix plan has a summary and steps');
  }
  if (expected.fixable === false) assert.equal(result.fix, null, 'unfixable results carry no fix plan');
  return result;
}

test('not-a-cak: foreign magic is never fixable', () => {
  const result = check({ file: 'mod.cak', bytes: 4096, header: Uint8Array.from([0x48, 0x53, 0x50, 0x43, 0, 0, 0, 0]) }, { code: 'not-a-cak', fixable: false });
  assert.match(result.plain, /not a CAK/);
  assert.match(result.plain, /PAC/);
  check({ file: 'x.cak', bytes: 900, error: 'unexpected CAK magic/version' }, { code: 'not-a-cak', fixable: false });
});

test('older-generation: 2K25 (FDIR 9.3) is re-wrappable through cak-foundry', () => {
  const result = check({ file: 'old.cak', bytes: 5000, header: fdirPrefix(9, 3), error: 'unexpected CAK magic/version' }, { code: 'older-generation', fixable: true });
  assert.match(result.plain, /WWE 2K25/);
  assert.match(result.fix.tool, /archive-repackager/);
  assert.ok(result.fix.steps.some((step) => /buildCak/.test(step)), 'fix plan names the real bake call');
});

test('older-generation: 2K19/2K20 container is also re-wrappable', () => {
  const result = check({ bytes: 5000, header: Uint8Array.from([0x46, 0x44, 0x49, 0x52, 0x00, 0x04, 0x00, 0x40]) }, { code: 'older-generation', fixable: true });
  assert.match(result.plain, /2K19\/2K20/);
  assert.match(result.fix.tool, /cak20-reader/);
});

test('newer-generation: beyond FDIR 9.9 there is no writer', () => {
  const result = check({ bytes: 5000, header: fdirPrefix(9, 11) }, { code: 'newer-generation', fixable: false });
  assert.match(result.why, /no reader/);
});

test('truncated: short file, catalogue past EOF, and reader message all stay unfixable', () => {
  check({ bytes: 40 }, { code: 'truncated', fixable: false });
  check({ bytes: 5000, header: catalogue({ 15: 100000, 17: 4000 }) }, { code: 'truncated', fixable: false });
  const result = check({ bytes: 5000, error: 'The archive ended before the requested catalog data was read.' }, { code: 'truncated', fixable: false });
  assert.match(result.why, /cannot be reconstructed|cannot be rebuilt/);
});

test('catalog-names: only a supplied authoring folder makes a catalog rebuild real', () => {
  const bare = check({ bytes: 5000, error: 'The CAK string table contains an unterminated name record.' }, { code: 'catalog-names', fixable: false });
  assert.match(bare.why, /No authoring folder/);
  const fixed = check({
    bytes: 5000,
    error: 'A CAK file record contains an unsafe offset or size',
    evidence: { sourceFolder: 'D:\\bake\\Entrance14002', intendedName: 'entrance-14002.cak' }
  }, { code: 'catalog-names', fixable: true });
  assert.match(fixed.fix.summary, /entrance-14002\.cak/);
});

test('wrong-key: renaming is not a repair; a rebake under the intended name is', () => {
  const bare = check({ file: 'renamed.cak', bytes: 5000, header: fdirPrefix(9, 9), error: 'Aurora Forge could not recognize this CAK catalog version.' }, { code: 'wrong-key', fixable: false });
  assert.match(bare.plain, /renamed/);
  assert.match(bare.why, /basename/);
  check({
    bytes: 5000,
    header: fdirPrefix(9, 9),
    error: 'encrypted CAK catalog header failed structural validation',
    evidence: { sourceFolder: 'D:\\bake\\mod', intendedName: 'aurora-test.cak' }
  }, { code: 'wrong-key', fixable: true });
});

test('oversized: loader budget and header caps are unfixable without a splitter', () => {
  const result = check({ bytes: MAX_ARCHIVE_BYTES + 1 }, { code: 'oversized', fixable: false });
  assert.match(result.plain, /8 GiB/);
  check({ bytes: 5000, header: catalogue({ 0: 2000001 }) }, { code: 'oversized', fixable: false });
  check({ bytes: 5000, error: 'archive exceeds the loader budget' }, { code: 'oversized', fixable: false });
});

test('duplicate-name: identical copy can be dropped, distinct payload needs a rebuild', () => {
  const identical = check({
    file: '2ndtest-cv.cak',
    bytes: 5000,
    error: 'duplicate archive name',
    evidence: { identicalDuplicate: true }
  }, { code: 'duplicate-name', fixable: true });
  assert.match(identical.fix.summary, /redundant duplicate/);
  check({ file: '2ndtest-cv.cak', bytes: 5000, error: 'duplicate archive name' }, { code: 'duplicate-name', fixable: false });
  const rebuilt = check({
    file: '2ndtest-cv.cak',
    bytes: 5000,
    error: 'duplicate archive name',
    evidence: { sourceFolder: 'D:\\bake\\cv', intendedName: '2ndtest-cv-b.cak' }
  }, { code: 'duplicate-name', fixable: true });
  assert.match(rebuilt.fix.summary, /2ndtest-cv-b\.cak/);
});

test('table-conflict: report-only even when a source folder is offered', () => {
  const result = check({
    file: 'cv.cak',
    bytes: 5000,
    header: fdirPrefix(9, 9),
    error: 'archive payload targets a table that another mod already overrides',
    evidence: { otherMod: '3rdtest-cv.cak', table: 'VictoryListData', sourceFolder: 'D:\\bake\\cv', intendedName: 'cv.cak' }
  }, { code: 'table-conflict', fixable: false });
  assert.match(result.plain, /3rdtest-cv\.cak/);
  assert.match(result.plain, /VictoryListData/);
  assert.match(result.why, /Report-only/);
});

test('unknown-rejection: unmatched reasons never produce invented repairs', () => {
  const result = check({ file: 'x.cak', bytes: 5000, error: 'the loader said no' }, { code: 'unknown-rejection', fixable: false });
  assert.match(result.why, /No evidence/);
});

test('generation text without version bytes is reported as unresolved, not guessed', () => {
  const result = check({ bytes: 5000, error: 'FDIR v9.3 is not yet supported by the backend.' }, { code: 'older-generation', fixable: false });
  assert.match(result.why, /no catalog version bytes/);
});

test('a real 2K26 header is never blamed on magic', () => {
  const result = check({
    file: 'aurora-2k25-replace-mod.cak',
    bytes: 13305873,
    header: fdirPrefix(9, 9),
    error: 'unexpected CAK magic/version'
  }, { code: 'unknown-rejection', fixable: false });
  assert.match(result.plain, /already carries a WWE 2K26 \(FDIR 9\.9\) header/);
  assert.match(result.why, /contradicts/);
});

test('output is JSON-serialisable and every result keeps the exact UI contract', () => {
  assert.ok(RESULTS.length >= CODES.length);
  const seen = new Set(RESULTS.map((result) => result.code));
  for (const code of CODES) assert.ok(seen.has(code), `missing coverage for ${code}`);
  for (const result of RESULTS) {
    assert.deepEqual(Object.keys(result).sort(), ['code', 'fix', 'fixable', 'plain', 'why']);
    assert.equal(typeof result.plain, 'string');
    assert.equal(typeof result.why, 'string');
    assert.ok(result.plain.trim().length > 20 && result.why.trim().length > 20, 'user-facing strings are real sentences');
    assert.notEqual(result.plain, result.why);
    assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  }
});

test('numeric-string sizes and 21-word catalogues are accepted', () => {
  const result = check({ bytes: '5000', header: ['not', 'a', 'header'] }, { code: 'unknown-rejection', fixable: false });
  assert.equal(result.fixable, false);
  check({ bytes: '31' }, { code: 'truncated', fixable: false });
});
