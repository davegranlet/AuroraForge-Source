'use strict';

// Proof tests for `.arenaprofile` support.
//
// Decision for this item is `integrate-existing`: Aurora already owns the
// reader/writer (`animation/tools/aurora-formats/profile-text.js`) and the
// user-facing save route (`umbrella-app/electron/services/profile-text-editor-service.js`).
// These tests prove the claims in REPORT.md:
//
//   1. unmodified parse -> encode is byte-identical for every record width the
//      pack uses (55, 56, 57 fields);
//   2. a one-field edit changes exactly that field and preserves every other
//      byte, including CRLF/LF and the presence or absence of a final newline;
//   3. the product save route writes a separate copy with the same guarantees;
//   4. external fixtures are optional and driven by environment variables.
//
// No `.arenaprofile` from the add-on set is stored here; the synthetic fixtures
// below are constructed by this repository.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..', '..', '..');
const profileText = require(path.join(REPO, 'animation', 'tools', 'aurora-formats', 'profile-text.js'));
const { detect } = require(path.join(REPO, 'animation', 'tools', 'aurora-formats', 'detect.js'));

const ITEM_NAME = 'Updated Arena Profiles - MattFick Attitude And Chucket AAA';
const ADDONS_INPUT = process.env.AURORA_ADDONS_INPUT || '';
const EXTRACT_ROOT = process.env.AURORA_2K26_EXTRACT || '';

// Fields are positional tokens. Index 33 is the crowd-audio profile in the
// Tribute arena-slot order recorded in SPEC.md; the reader itself stays
// schema-agnostic, so the index is used here only to demonstrate a patch.
const EDITED_FIELD = 33;
const EDITED_VALUE = 'LARGE VENUE';

function syntheticFields(width) {
  const fields = ['900', 'NXT', 'SYNTHETIC ARENA'];
  for (let index = 3; index < width; index += 1) {
    fields.push(index % 7 === 0 ? '' : String(1000000000000000000n + BigInt(index)));
  }
  return fields;
}

function buildProfile(width, options = {}) {
  const fields = syntheticFields(width);
  fields[25] = '6';
  fields[26] = 'MIKE ROME';
  fields[33] = 'NORMAL';
  const line = `ProfileStart,${fields.join(',')};`;
  const eol = options.eol || '\n';
  return line + (options.finalNewline ? eol : '');
}

function tokenise(line) {
  assert.ok(line.endsWith(';'), 'record must end with a semicolon');
  const body = line.slice(0, -1);
  return body.split(',');
}

function replaceToken(text, index, value) {
  const line = text.replace(/\r?\n$/, '');
  const tokens = tokenise(line);
  tokens[index] = value;
  const rebuilt = `${tokens.join(',')};`;
  return text.endsWith('\r\n') ? `${rebuilt}\r\n` : text.endsWith('\n') ? `${rebuilt}\n` : rebuilt;
}

test('synthetic 55/56/57-field records round-trip byte-identically', () => {
  for (const width of [55, 56, 57]) {
    for (const eol of ['\n', '\r\n']) {
      for (const finalNewline of [false, true]) {
        const source = buildProfile(width, { eol, finalNewline });
        const doc = profileText.parse(source);
        assert.strictEqual(doc.format, 'arenaprofile');
        assert.strictEqual(doc.records.length, 1);
        assert.strictEqual(doc.records[0].fields.length, width);
        assert.strictEqual(profileText.encode(doc), source, `width ${width} eol ${JSON.stringify(eol)} finalNL ${finalNewline}`);
      }
    }
  }
});

test('detect.js recognises the extension and the ProfileStart signature', () => {
  const source = buildProfile(56);
  assert.strictEqual(detect(Buffer.from(source, 'utf8'), 'any.arenaprofile').format, 'arenaprofile');
  assert.strictEqual(detect(Buffer.from(source, 'utf8'), 'any.bin').reason, 'ProfileStart record');
});

test('a one-field edit changes only that token', () => {
  for (const width of [55, 56, 57]) {
    const source = buildProfile(width);
    const doc = profileText.parse(source);
    profileText.setField(doc, 0, EDITED_FIELD, EDITED_VALUE);
    const encoded = profileText.encode(doc);
    assert.strictEqual(encoded, replaceToken(source, EDITED_FIELD + 1, EDITED_VALUE));
    // Removing the edited token from both strings must leave them identical.
    const before = tokenise(source).filter((_, index) => index !== EDITED_FIELD + 1).join(',');
    const after = encoded.replace(/\r?\n$/, '').replace(/;$/, '').split(',')
      .filter((_, index) => index !== EDITED_FIELD + 1).join(',');
    assert.strictEqual(after, before);
    // Reopening the edited copy must still validate and keep the width.
    const reopened = profileText.parse(encoded);
    assert.strictEqual(reopened.records[0].fields[EDITED_FIELD], EDITED_VALUE);
    assert.strictEqual(reopened.records[0].fields.length, width);
  }
});

test('a no-op resave returns the original text', () => {
  const source = buildProfile(56, { eol: '\r\n', finalNewline: true });
  const doc = profileText.parse(source);
  assert.strictEqual(profileText.isDirty(doc), false);
  assert.strictEqual(profileText.encode(doc), source);
});

test('the product save route writes a lossless separate copy', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-arena-profile-'));
  try {
    const source = buildProfile(56, { eol: '\r\n', finalNewline: true });
    const input = path.join(dir, 'input.arenaprofile');
    const output = path.join(dir, 'edited.arenaprofile');
    fs.writeFileSync(input, source, 'utf8');
    const service = require(path.join(REPO, 'umbrella-app', 'electron', 'services', 'profile-text-editor-service.js'))
      .createProfileTextEditorService({});
    const inspected = service.inspect(input);
    assert.strictEqual(inspected.format, 'arenaprofile');
    assert.strictEqual(inspected.summary.records, 1);
    const saved = service.saveCopy(input, output, {
      edits: [{ recordIndex: 0, fieldIndex: EDITED_FIELD, value: EDITED_VALUE }],
    });
    const written = fs.readFileSync(output, 'utf8');
    assert.strictEqual(written, replaceToken(source, EDITED_FIELD + 1, EDITED_VALUE));
    assert.strictEqual(saved.format, 'arenaprofile');
    assert.strictEqual(saved.records[0].fields[EDITED_FIELD], EDITED_VALUE);
    // The source file itself must be untouched.
    assert.strictEqual(fs.readFileSync(input, 'utf8'), source);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('real pack: all files round-trip and single-field edits are lossless', (t) => {
  if (!ADDONS_INPUT) {
    t.skip('AURORA_ADDONS_INPUT is not set');
    return;
  }
  const dir = path.join(ADDONS_INPUT, ITEM_NAME, 'Arena Profiles');
  if (!fs.existsSync(dir)) {
    t.skip(`supplied pack folder not found under AURORA_ADDONS_INPUT: ${ITEM_NAME}`);
    return;
  }
  const files = fs.readdirSync(dir).filter((name) => name.toLowerCase().endsWith('.arenaprofile')).sort();
  assert.ok(files.length > 0, 'pack contains at least one profile');
  const widths = new Set();
  for (const name of files) {
    const source = fs.readFileSync(path.join(dir, name));
    const doc = profileText.parse(source);
    assert.strictEqual(doc.format, 'arenaprofile', name);
    assert.strictEqual(doc.records.length, 1, `${name}: single ProfileStart record`);
    assert.ok(doc.records[0].terminated, `${name}: record is semicolon terminated`);
    widths.add(doc.records[0].fields.length);
    const reencoded = Buffer.from(profileText.encode(doc), 'utf8');
    assert.ok(source.equals(reencoded), `${name}: unmodified round-trip must be byte-identical`);

    const text = source.toString('utf8');
    const edited = profileText.encode((() => {
      const copy = profileText.parse(source);
      profileText.setField(copy, 0, EDITED_FIELD, EDITED_VALUE);
      return copy;
    })());
    assert.strictEqual(edited, replaceToken(text, EDITED_FIELD + 1, EDITED_VALUE), `${name}: edit touches one token`);
    assert.strictEqual(profileText.parse(edited).records[0].fields[EDITED_FIELD], EDITED_VALUE, name);
  }
  // The pack uses three trailing-field widths; that is the documented shape.
  for (const width of widths) assert.ok([55, 56, 57].includes(width), `unexpected width ${width}`);
});

test('stock reference: no stock text profile matches the pack ids', (t) => {
  if (!EXTRACT_ROOT) {
    t.skip('AURORA_2K26_EXTRACT is not set');
    return;
  }
  const arenaDir = path.join(EXTRACT_ROOT, 'Arena');
  const arenaData = path.join(arenaDir, 'ArenaData.jsfb');
  if (!fs.existsSync(arenaData)) {
    t.skip('reference extract does not contain Arena/ArenaData.jsfb');
    return;
  }
  const listed = fs.readdirSync(arenaDir).filter((name) => name.toLowerCase().endsWith('.arenaprofile'));
  assert.strictEqual(listed.length, 0, 'reference extract ships no stock .arenaprofile under Arena/');

  const lib = require(path.join(REPO, 'animation', 'tools', 'jsfb-append-lib.js'));
  const buffer = fs.readFileSync(arenaData);
  const { root } = lib.readHeader(buffer, 'Aren');
  const vector = lib.readVector(buffer, lib.followChain(buffer, root, [0]));
  const stockIds = new Set();
  for (let index = 0; index < vector.count; index += 1) {
    const table = vector.tables[index];
    if (table === null) continue;
    const field = lib.fieldByIndex(lib.tableAt(buffer, table), 2);
    if (field && field.size >= 2) stockIds.add(buffer.readUInt16LE(field.at));
  }
  if (!ADDONS_INPUT) {
    t.diagnostic(`stock ArenaData holds ${stockIds.size} ids; set AURORA_ADDONS_INPUT to cross-check pack ids`);
    return;
  }
  const dir = path.join(ADDONS_INPUT, ITEM_NAME, 'Arena Profiles');
  if (!fs.existsSync(dir)) {
    t.skip(`supplied pack folder not found under AURORA_ADDONS_INPUT: ${ITEM_NAME}`);
    return;
  }
  const packIds = fs.readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith('.arenaprofile'))
    .map((name) => Number(profileText.parseFile(path.join(dir, name)).records[0].fields[0]));
  const collisions = packIds.filter((id) => stockIds.has(id));
  assert.deepStrictEqual(collisions, [], 'pack ids must not collide with stock ArenaData ids');
});
