'use strict';

// Offline tests for the audio slot registry validator.
//   node --test addons/audioslotsfiles-teambelthometownsfxetc/tests/*.test.js
//
// No machine path is baked in. The real-file test is gated on
// AURORA_ADDONS_INPUT and is skipped when it is unset.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

const {
  CATEGORY_SPECS,
  categorySpan,
  expectedSoundId,
  expectedIdRange,
  parseSoundRegistryXml,
  parseSlotName,
  renderSoundRegistry,
  validateSlotRegistry
} = require('../src/audio-slot-registry');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const PCK_TOOL = path.join(REPO_ROOT, 'animation', 'tools', 'build-music-pck.js');
const CLI = path.join(__dirname, '..', 'src', 'validate-audio-slots.js');

const TEST_CATEGORY = {
  key: 'test',
  file: 'custom_data_test.xml',
  package: 'Custom_Test.pck',
  base: 1090000000,
  slotBase: 0,
  slotCount: 2,
  voices: 1,
  linesPerVoice: 1,
  slotLabel: 'SFX',
  voiceNames: []
};

const TEST_CATEGORY_2VOICE = {
  key: 'test2',
  file: 'custom_data_test2.xml',
  package: 'Custom_Test2.pck',
  base: 1097000000,
  slotBase: 200,
  slotCount: 1,
  voices: 2,
  linesPerVoice: 2,
  slotLabel: 'RA_ID',
  voiceNames: ['Mike Rome', 'Alicia Taylor']
};

function categoryByKey(key) {
  return CATEGORY_SPECS.find((category) => category.key === key);
}

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'audio-slot-registry-'));
}

function tinyWem() {
  // 44-byte RIFF/WAVE header with the Wwise Opus fmt tag (0x3041).
  const buffer = Buffer.alloc(44);
  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(0x3041, 20);
  buffer.writeUInt16LE(2, 22);
  buffer.writeUInt32LE(48000, 24);
  buffer.writeUInt32LE(192000, 28);
  buffer.writeUInt16LE(4, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(0, 40);
  return buffer;
}

test('parse and render round-trip the observed <sounds> format byte for byte', () => {
  const rows = [
    { id: 1090000000, name: 'SFX 0' },
    { id: 1090000001, name: 'SFX 1' }
  ];
  const text = renderSoundRegistry(rows);
  assert.equal(text, '<sounds>\n  <sound id="1090000000" name="SFX 0" />\n  <sound id="1090000001" name="SFX 1" />\n  </sounds>\n');
  const parsed = parseSoundRegistryXml(text, { file: 'custom_data_sfx.xml' });
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.warnings, []);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.format.indent, '  ');
  assert.equal(parsed.format.trailingNewline, true);
  assert.equal(renderSoundRegistry(parsed.rows), text);
});

test('parser reports BOM, CRLF, declaration, blank lines and malformed rows', () => {
  const text = renderSoundRegistry([{ id: 1090000000, name: 'SFX 0' }]);
  const bom = parseSoundRegistryXml(`\uFEFF${text}`);
  assert.ok(bom.warnings.some((message) => message.includes('BOM')));
  const crlf = parseSoundRegistryXml(text.replace(/\n/g, '\r\n'));
  assert.ok(crlf.warnings.some((message) => message.includes('CRLF')));
  const declaration = parseSoundRegistryXml(`<?xml version="1.0" encoding="utf-8"?>\n${text}`);
  assert.ok(declaration.warnings.some((message) => message.includes('XML declaration')));

  const blank = parseSoundRegistryXml('<sounds>\n\n  <sound id="1" name="a" />\n  </sounds>\n');
  assert.ok(blank.errors.some((message) => message.includes('blank line')));
  const wrongRoot = parseSoundRegistryXml('<other>\n  </other>\n');
  assert.ok(wrongRoot.errors.some((message) => message.includes('<sounds>')));
  const badRow = parseSoundRegistryXml('<sounds>\n  <sound id="x" name="a" />\n  </sounds>\n');
  assert.ok(badRow.errors.some((message) => message.includes('decimal integer')));
  const extra = parseSoundRegistryXml('<sounds>\n  <sound id="1" name="a" bogus="1" />\n  </sounds>\n');
  assert.ok(extra.errors.some((message) => message.includes('unexpected attribute')));
});

test('slot -> sound id formula matches the observed category facts', () => {
  const belt = categoryByKey('belt');
  const team = categoryByKey('team');
  const hometown = categoryByKey('hometown');
  const voiceover = categoryByKey('voiceover');
  const sfx = categoryByKey('sfx');

  assert.equal(categorySpan(belt), 34);
  assert.equal(expectedSoundId(belt, 200, 0, 0), 1097000000);
  assert.equal(expectedSoundId(belt, 200, 1, 16), 1097000033);
  assert.equal(expectedSoundId(belt, 399, 1, 16), 1097006799);
  assert.deepEqual(expectedIdRange(belt), [1097000000, 1097006799]);

  assert.equal(expectedSoundId(team, 9500, 0, 0), 1098000000);
  assert.equal(expectedSoundId(team, 9699, 1, 1), 1098000799);
  assert.equal(expectedSoundId(hometown, 1000, 0, 0), 1099000000);
  assert.equal(expectedSoundId(hometown, 1199, 1, 0), 1099000399);
  assert.equal(expectedSoundId(voiceover, 0, 0, 0), 1085000000);
  assert.equal(expectedSoundId(voiceover, 199, 0, 0), 1085000199);
  assert.equal(expectedSoundId(sfx, 0, 0, 0), 1090000000);
  assert.equal(expectedSoundId(sfx, 499, 0, 0), 1090000499);
});

test('slot name grammar parses slot, voice and line text', () => {
  const belt = categoryByKey('belt');
  assert.deepEqual(parseSlotName('RA_ID 200 (Mike Rome) And This For', belt), {
    slot: 200, voice: 0, voiceName: 'Mike Rome', lineText: 'And This For'
  });
  assert.deepEqual(parseSlotName('RA_ID 200 (Alicia Taylor) From', belt), {
    slot: 200, voice: 1, voiceName: 'Alicia Taylor', lineText: 'From'
  });
  assert.equal(parseSlotName('RA_ID 200 (Unknown Voice) From', belt).voice, null);
  assert.equal(parseSlotName('SFX 0', belt), null);
  assert.deepEqual(parseSlotName('SFX 0', categoryByKey('sfx')), {
    slot: 0, voice: 0, voiceName: null, lineText: null
  });
  assert.equal(parseSlotName('VOICEOVER 12', categoryByKey('voiceover')).slot, 12);
  assert.equal(parseSlotName('VOICEOVER', categoryByKey('voiceover')), null);
});

function syntheticInput(rows, soundIds) {
  const xml = { test: { file: TEST_CATEGORY.file, text: renderSoundRegistry(rows) } };
  const packages = {
    'Custom_Test.pck': {
      file: 'Custom_Test.pck',
      valid: true,
      errors: [],
      soundIds
    }
  };
  return { xml, packages };
}

test('validator accepts a matching registry and package', () => {
  const { xml, packages } = syntheticInput(
    [{ id: 1090000000, name: 'SFX 0' }, { id: 1090000001, name: 'SFX 1' }],
    [1090000000, 1090000001]
  );
  const report = validateSlotRegistry({ categories: [TEST_CATEGORY], xml, packages });
  assert.equal(report.valid, true, JSON.stringify(report.errors, null, 2));
  assert.equal(report.categories[0].rows, 2);
  assert.equal(report.categories[0].slots, 2);
  assert.equal(report.categories[0].formulaMismatches.count, 0);
  assert.equal(report.categories[0].references.declaredNotPackaged.count, 0);
  assert.equal(report.categories[0].references.packagedNotDeclared.count, 0);
});

test('validator reports duplicate ids within a category', () => {
  const { xml, packages } = syntheticInput(
    [{ id: 1090000000, name: 'SFX 0' }, { id: 1090000000, name: 'SFX 1' }],
    [1090000000]
  );
  const report = validateSlotRegistry({ categories: [TEST_CATEGORY], xml, packages });
  assert.equal(report.valid, false);
  assert.equal(report.categories[0].duplicateIds.count, 1);
  assert.ok(report.errors.some((message) => message.includes('duplicate sound id 1090000000')));
});

test('validator reports cross-category collisions and overlapping spans', () => {
  const overlapping = { ...TEST_CATEGORY, key: 'test_b', file: 'custom_data_test_b.xml', package: 'Custom_Test_B.pck' };
  const rows = [{ id: 1090000000, name: 'SFX 0' }, { id: 1090000001, name: 'SFX 1' }];
  const xml = {
    test: { file: TEST_CATEGORY.file, text: renderSoundRegistry(rows) },
    test_b: { file: overlapping.file, text: renderSoundRegistry(rows) }
  };
  const packages = {
    'Custom_Test.pck': { file: 'Custom_Test.pck', valid: true, errors: [], soundIds: [1090000000, 1090000001] },
    'Custom_Test_B.pck': { file: 'Custom_Test_B.pck', valid: true, errors: [], soundIds: [1090000000, 1090000001] }
  };
  const report = validateSlotRegistry({ categories: [TEST_CATEGORY, overlapping], xml, packages });
  assert.equal(report.valid, false);
  assert.equal(report.collisions.duplicateIdsAcrossCategories.length, 2);
  assert.equal(report.collisions.overlappingSpans.length, 1);
  assert.deepEqual(report.collisions.overlappingSpans[0].aRange, [1090000000, 1090000001]);
});

test('validator reports dangling references in both directions', () => {
  const declaredOnly = syntheticInput(
    [{ id: 1090000000, name: 'SFX 0' }, { id: 1090000001, name: 'SFX 1' }],
    [1090000000]
  );
  const missing = validateSlotRegistry({ categories: [TEST_CATEGORY], xml: declaredOnly.xml, packages: declaredOnly.packages });
  assert.equal(missing.valid, false);
  assert.equal(missing.categories[0].references.declaredNotPackaged.count, 1);
  assert.deepEqual(missing.categories[0].references.declaredNotPackaged.items, [1090000001]);
  assert.equal(missing.categories[0].references.packagedNotDeclared.count, 0);

  const orphan = syntheticInput(
    [{ id: 1090000000, name: 'SFX 0' }],
    [1090000000, 1090000001]
  );
  const extra = validateSlotRegistry({ categories: [TEST_CATEGORY], xml: orphan.xml, packages: orphan.packages });
  assert.equal(extra.valid, false);
  assert.equal(extra.categories[0].references.packagedNotDeclared.count, 1);
  assert.deepEqual(extra.categories[0].references.packagedNotDeclared.items, [1090000001]);
  assert.equal(extra.categories[0].references.declaredNotPackaged.count, 0);
});

test('validator reports missing ids as gaps in the registry and the package', () => {
  const { xml, packages } = syntheticInput(
    [{ id: 1090000000, name: 'SFX 0' }, { id: 1090000002, name: 'SFX 2' }],
    [1090000000, 1090000002]
  );
  const report = validateSlotRegistry({ categories: [TEST_CATEGORY], xml, packages });
  assert.equal(report.valid, false);
  assert.equal(report.categories[0].idGaps.count, 1);
  assert.deepEqual(report.categories[0].idGaps.items[0], { from: 1090000000, to: 1090000002, missing: 1 });
  assert.equal(report.categories[0].slotGaps.count, 1);
  assert.equal(report.categories[0].packages[0].idGaps.count, 1);
});

test('validator reports name grammar errors and formula mismatches', () => {
  const badName = syntheticInput(
    [{ id: 1090000000, name: 'SFX' }, { id: 1090000001, name: 'SFX 1' }],
    [1090000000, 1090000001]
  );
  const nameReport = validateSlotRegistry({ categories: [TEST_CATEGORY], xml: badName.xml, packages: badName.packages });
  assert.equal(nameReport.valid, false);
  assert.equal(nameReport.categories[0].nameErrors.count, 1);
  assert.match(nameReport.categories[0].nameErrors.items[0].reason, /grammar/);

  const wrongFormula = syntheticInput(
    [{ id: 1090000001, name: 'SFX 0' }, { id: 1090000002, name: 'SFX 1' }],
    [1090000001, 1090000002]
  );
  const formulaReport = validateSlotRegistry({ categories: [TEST_CATEGORY], xml: wrongFormula.xml, packages: wrongFormula.packages });
  assert.equal(formulaReport.valid, false);
  assert.equal(formulaReport.categories[0].formulaMismatches.count, 2);
  assert.equal(formulaReport.categories[0].formulaMismatches.items[0].expected, 1090000000);
});

test('validator reports wrong voice and line counts for multi-voice categories', () => {
  const rows = [
    { id: 1097000000, name: 'RA_ID 200 (Mike Rome) A' },
    { id: 1097000001, name: 'RA_ID 200 (Mike Rome) B' }
  ];
  const xml = { test2: { file: TEST_CATEGORY_2VOICE.file, text: renderSoundRegistry(rows) } };
  const packages = { 'Custom_Test2.pck': { file: 'Custom_Test2.pck', valid: true, errors: [], soundIds: [1097000000, 1097000001] } };
  const report = validateSlotRegistry({ categories: [TEST_CATEGORY_2VOICE], xml, packages });
  assert.equal(report.valid, false);
  assert.ok(report.categories[0].nameErrors.items.some((error) => error.reason === 'wrong-voice-count'));
});

test('CLI validates a synthetic pack end to end and rejects a mismatch', () => {
  const dir = tmp();
  try {
    const { buildMusicPck } = require(PCK_TOOL);
    const wem = path.join(dir, 'sample.wem');
    fs.writeFileSync(wem, tinyWem());
    const soundDir = path.join(dir, 'sound');
    fs.mkdirSync(soundDir, { recursive: true });
    const built = buildMusicPck({ entries: [1090000000, 1090000001].map((id) => ({ id, path: wem })) });
    fs.writeFileSync(path.join(soundDir, 'Custom_Test.pck'), built.buffer);
    fs.writeFileSync(path.join(dir, 'custom_data_test.xml'), renderSoundRegistry([
      { id: 1090000000, name: 'SFX 0' },
      { id: 1090000001, name: 'SFX 1' }
    ]));
    const categoriesFile = path.join(dir, 'categories.json');
    fs.writeFileSync(categoriesFile, JSON.stringify([TEST_CATEGORY]));

    const okRun = cp.spawnSync(process.execPath, [CLI, '--input', dir, '--categories', categoriesFile, '--pck-tool', PCK_TOOL, '--json'], { encoding: 'utf8' });
    assert.equal(okRun.status, 0, okRun.stdout + okRun.stderr);
    assert.equal(JSON.parse(okRun.stdout).valid, true);

    const broken = buildMusicPck({ entries: [{ id: 1090000000, path: wem }] });
    fs.writeFileSync(path.join(soundDir, 'Custom_Test.pck'), broken.buffer);
    const badRun = cp.spawnSync(process.execPath, [CLI, '--input', dir, '--categories', categoriesFile, '--pck-tool', PCK_TOOL, '--json'], { encoding: 'utf8' });
    assert.equal(badRun.status, 1);
    const report = JSON.parse(badRun.stdout);
    assert.equal(report.valid, false);
    assert.ok(report.categories[0].references.declaredNotPackaged.count >= 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function locateRealInput() {
  const root = process.env.AURORA_ADDONS_INPUT;
  if (!root) return null;
  const candidates = [
    path.join(root, 'AudioSlotsFiles_TeamBeltHometownSFXEtc', 'AudioSlotsFiles_TeamBeltHometownSFXEtc'),
    path.join(root, 'AudioSlotsFiles_TeamBeltHometownSFXEtc')
  ];
  return candidates.find((candidate) => fs.existsSync(path.join(candidate, 'custom_data_sfx.xml'))) || null;
}

test('real slot registries and packages satisfy the schema', { skip: locateRealInput() ? false : 'AURORA_ADDONS_INPUT not set' }, () => {
  const input = locateRealInput();
  const { inspectAkpkFile } = require(PCK_TOOL);
  const xml = {};
  for (const category of CATEGORY_SPECS) {
    const file = path.join(input, category.file);
    const text = fs.readFileSync(file, 'utf8');
    const parsed = parseSoundRegistryXml(text, { file: category.file });
    assert.deepEqual(parsed.errors, [], `${category.file}: ${parsed.errors.join('; ')}`);
    assert.equal(renderSoundRegistry(parsed.rows), text, `${category.file}: render is not byte-exact`);
    xml[category.key] = { file: category.file, text, rows: parsed.rows };
  }

  const packages = {};
  const soundDir = path.join(input, 'sound');
  for (const name of fs.readdirSync(soundDir).filter((entry) => entry.endsWith('.pck'))) {
    const inventory = inspectAkpkFile(path.join(soundDir, name));
    assert.equal(inventory.valid, true, `${name}: ${inventory.errors.join('; ')}`);
    packages[name] = { file: name, valid: inventory.valid, errors: inventory.errors, soundIds: inventory.sounds.map((entry) => entry.id) };
  }

  const report = validateSlotRegistry({ categories: CATEGORY_SPECS, xml, packages, root: input });
  assert.equal(report.valid, true, JSON.stringify(report.errors, null, 2));
  assert.deepEqual(report.collisions.duplicateIdsAcrossCategories, []);
  assert.deepEqual(report.collisions.overlappingSpans, []);

  const expectedRows = { belt: 6800, team: 800, hometown: 400, voiceover: 200, sfx: 500 };
  for (const category of report.categories) {
    assert.equal(category.rows, expectedRows[category.key]);
    assert.equal(category.formulaMismatches.count, 0, `${category.key}: ${JSON.stringify(category.formulaMismatches.items)}`);
    assert.equal(category.nameErrors.count, 0, `${category.key}: ${JSON.stringify(category.nameErrors.items)}`);
    assert.equal(category.idGaps.count, 0);
    assert.equal(category.slotGaps.count, 0);
    assert.equal(category.references.declaredNotPackaged.count, 0);
    assert.equal(category.references.packagedNotDeclared.count, 0);
    const xmlIds = xml[category.key].rows.map((row) => row.id);
    assert.deepEqual([...new Set(xmlIds)].sort((a, b) => a - b), [...packages[category.package].soundIds].sort((a, b) => a - b));
  }
});
