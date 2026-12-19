'use strict';

// Audio Studio package-intake, extended-slot and build() tests. Everything
// runs in a temporary game folder; no real game, mod, or package file is read
// or written.

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createAudioStudioService } = require('./audio-studio-service');
const { buildMusicPck } = require('../../../animation/tools/build-music-pck');
const { buildWem } = require('../../../animation/tools/build-wem');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-audio-package-'));
try {
  const gameFolder = path.join(temp, 'game');
  fs.mkdirSync(gameFolder, { recursive: true });
  const wemPath = path.join(temp, 'tone.wem');
  fs.writeFileSync(wemPath, buildWem([Buffer.from([1, 2, 3, 4])], 960, { sampleRate: 48000, channels: 2 }));

  function writePackage(name, ids) {
    const target = path.join(temp, name);
    const built = buildMusicPck({ entries: ids.map((id) => ({ id, path: wemPath })) });
    fs.writeFileSync(target, built.buffer);
    return { target, built };
  }

  const service = createAudioStudioService({
    appRoot: path.join(__dirname, '..', '..', 'app'),
    userDataDir: path.join(temp, 'user'),
    bundledToolPath: () => '',
    buildCak: () => ({}),
    verifyCak: () => true
  });
  service.saveConfig({ gameFolder });

  const defaults = service.getDefaults();
  assert.strictEqual(defaults.ffmpegReady, true, 'the bundled FFmpeg is present and runs');
  assert.ok(fs.existsSync(defaults.ffmpegPath), 'the resolved FFmpeg path exists');
  assert.ok(/ffmpeg(?:\.exe)?$/i.test(defaults.ffmpegPath), 'the resolved path points at the bundled binary');

  const { target: packagePath, built } = writePackage('Custom_Test.pck', [1080000000, 1080000001]);

  const inspection = service.inspectPackage(packagePath);
  assert.strictEqual(inspection.valid, true);
  assert.deepStrictEqual(inspection.errors, []);
  assert.strictEqual(inspection.bytes, built.buffer.length);
  assert.strictEqual(inspection.totals.sounds, 2);
  assert.strictEqual(inspection.totals.banks, 0);
  assert.deepStrictEqual(inspection.languages.map((row) => row.name), ['sfx']);
  assert.deepStrictEqual(inspection.wemIdRange, { first: 1080000000, last: 1080000001 });
  assert.deepStrictEqual(inspection.sounds.map((row) => row.id), built.manifest.entries.map((row) => row.file_id));
  inspection.sounds.forEach((row, index) => {
    assert.strictEqual(row.offset, built.manifest.entries[index].offset);
    assert.strictEqual(row.size, built.manifest.entries[index].size);
  });

  const imported = service.importExistingPackage(packagePath, {});
  assert.strictEqual(imported.ok, true);
  assert.strictEqual(imported.unchanged, false);
  assert.strictEqual(path.basename(imported.destination), 'Custom_Test.pck');
  assert.strictEqual(imported.sounds, 2);
  assert.ok(fs.existsSync(path.join(gameFolder, 'sound', 'Custom_Test.pck')));
  assert.ok(fs.existsSync(imported.receiptPath));
  assert.strictEqual(imported.acceptance, 'byte-identical-copy');
  assert.deepStrictEqual(imported.manifest.packageOrder, ['Custom_Test.pck']);
  const manifestRaw = fs.readFileSync(path.join(gameFolder, 'mods', 'manifest.json'));
  assert.strictEqual(manifestRaw[0] === 0xef && manifestRaw[1] === 0xbb && manifestRaw[2] === 0xbf, false);

  const again = service.importExistingPackage(packagePath, {});
  assert.strictEqual(again.ok, true);
  assert.strictEqual(again.unchanged, true);
  assert.strictEqual(again.receiptPath, null);

  const { target: replacement } = writePackage('Custom_Test.pck', [1080000002]);
  const conflict = service.importExistingPackage(replacement, {});
  assert.strictEqual(conflict.ok, false);
  assert.strictEqual(conflict.conflict, true);
  assert.match(conflict.message, /already exists/);
  assert.notStrictEqual(fs.statSync(path.join(gameFolder, 'sound', 'Custom_Test.pck')).size, fs.statSync(replacement).size);

  const overwritten = service.importExistingPackage(replacement, { overwrite: true });
  assert.strictEqual(overwritten.ok, true);
  assert.strictEqual(overwritten.unchanged, false);
  assert.strictEqual(overwritten.sounds, 1);
  assert.ok(overwritten.backup && fs.existsSync(overwritten.backup));
  assert.strictEqual(fs.statSync(path.join(gameFolder, 'sound', 'Custom_Test.pck')).size, fs.statSync(replacement).size);
  assert.deepStrictEqual(overwritten.manifest.packageOrder, ['Custom_Test.pck']);

  const broken = path.join(temp, 'broken.pck');
  fs.writeFileSync(broken, Buffer.concat([Buffer.from('AKPK'), Buffer.alloc(40)]));
  const brokenInspection = service.inspectPackage(broken);
  assert.strictEqual(brokenInspection.valid, false);
  assert.ok(brokenInspection.errors.length >= 1);
  assert.throws(() => service.importExistingPackage(broken, {}), /Not a usable AKPK package/);

  assert.throws(() => service.inspectPackage(path.join(temp, 'nope.pck')), /Choose an existing \.pck file/);

  const queryFile = path.join(temp, 'bank_config.audioquery');
  fs.writeFileSync(queryFile, [
    '{',
    '\t"Banks":',
    '\t\t[',
    '\t\t\t{',
    '\t\t\t\t"Indexing": {',
    '\t\t\t\t\t"Name"\t\t\t: "LINES",',
    '\t\t\t\t\t"Description"\t: "Booth Commentary",',
    '\t\t\t\t\t"Index Order"\t: 0,',
    '\t\t\t\t\t"Folders"\t\t: [ { "Language": "English", "Folderspec": "audio/lines" } ],',
    '\t\t\t\t}',
    '\t\t\t},',
    '\t\t\t{',
    '\t\t\t\t"Indexing": {',
    '\t\t\t\t\t"Name"\t\t\t: "RA_LINES",',
    '\t\t\t\t\t"Description"\t: "Ring Announcer",',
    '\t\t\t\t\t"Index Order"\t: 7,',
    '\t\t\t\t\t"Folders"\t\t: [ { "Language": "English", "Folderspec": "audio/ra_lines" } ],',
    '\t\t\t\t}',
    '\t\t\t},',
    '\t\t]',
    '}'
  ].join('\n'), 'utf8');
  const queryReport = service.inspectAudioQuery(queryFile);
  assert.strictEqual(queryReport.valid, true);
  assert.deepStrictEqual(queryReport.banks.map((bank) => bank.name), ['LINES', 'RA_LINES']);
  assert.strictEqual(queryReport.summary.folderCount, 2);
  assert.deepStrictEqual(queryReport.summary.languages, ['English']);

  const eventFile = path.join(temp, 'wwise_event_names.txt');
  fs.writeFileSync(eventFile, 'Play_MUS_ID_3000\nPlay_HUB_61\nStop_Crowd_Cheers\nPlay_MUS_ID_3000\n', 'utf8');
  const eventReport = service.inspectEventNames(eventFile);
  assert.strictEqual(eventReport.valid, true);
  assert.strictEqual(eventReport.count, 4);
  assert.deepStrictEqual(eventReport.duplicates, [{ name: 'Play_MUS_ID_3000', count: 2 }]);

  const layout = service.inspectAudioLayout({ query: queryFile, events: eventFile });
  assert.strictEqual(layout.valid, true);
  assert.strictEqual(layout.query.summary.bankCount, 2);
  assert.strictEqual(layout.events.count, 4);
  assert.throws(() => service.inspectAudioLayout({}), /Choose an audio query file or an event-name list/);
  assert.throws(() => service.inspectAudioQuery(path.join(temp, 'nope.audioquery')), /Choose an existing bank_config\.audioquery file/);

  // --------------------------------------------------------------- audio slots
  // Extended audio-slot registration. Everything below runs against a synthetic
  // workspace; the ring-announcer table fixture is the stock v116
  // Audio/RingAnnouncer.jsfb (104 bytes), decoded from its real bytes.
  const { readSdbRecords } = require('../../../animation/tools/sdb-read');
  const { appendSdbStrings } = require('../../../animation/tools/append_2k26_sdb_string');
  const audioTools = require('./audio-studio-service');

  const STOCK_RING_ANNOUNCER = Buffer.from(
    'CAAAAFJpbmeu////BAAAAAQAAABMAAAANAAAABwAAAAEAAAA9P///wAAAAOhvMmfCAAMAAgABwAIAAAAAAAAAklbaLkIAA4ACAAHAAgAAAAAAAABStgDSwAABgAIAAQABgAAAL4rU1g=',
    'base64'
  );
  const STOCK_CHOICES = [
    { id: 1481845694, text: 'DEFAULT' },
    { id: 1258543178, text: 'MIKE ROME' },
    { id: 3110624073, text: 'ALICIA TAYLOR' },
    { id: 2680798369, text: 'NONE' }
  ];
  const stockTable = audioTools.readRingAnnouncerChoices(STOCK_RING_ANNOUNCER);
  assert.strictEqual(stockTable.count, 4);
  assert.deepStrictEqual(stockTable.records.map((row) => row.choiceIndex), [0, 1, 2, 3]);
  assert.deepStrictEqual(stockTable.records.map((row) => row.sdbId), STOCK_CHOICES.map((row) => row.id));

  const modsGoHere = path.join(temp, 'ModsGoHere');
  fs.mkdirSync(path.join(modsGoHere, 'Audio'), { recursive: true });
  fs.mkdirSync(path.join(modsGoHere, 'Sdb'), { recursive: true });
  fs.writeFileSync(path.join(modsGoHere, 'Audio', 'RingAnnouncer.jsfb'), STOCK_RING_ANNOUNCER);
  const stockSdb = appendSdbStrings(Buffer.from([0, 1, 0, 0, 0, 0, 0, 0]), STOCK_CHOICES).buffer;
  fs.writeFileSync(path.join(modsGoHere, 'Sdb', 'ENG.sdb'), stockSdb);

  const slotService = createAudioStudioService({
    appRoot: path.join(__dirname, '..', '..', 'app'),
    userDataDir: path.join(temp, 'user-slots'),
    bundledToolPath: () => '',
    buildCak: () => ({}),
    verifyCak: () => true,
    modsGoHereProvider: () => modsGoHere
  });
  slotService.saveConfig({ gameFolder });

  const catalog = slotService.getAudioSlotCatalog();
  assert.strictEqual(catalog.ok, true);
  assert.deepStrictEqual(
    catalog.categories.map((row) => row.key),
    ['music', 'ringAnnouncer', 'belt', 'team', 'hometown', 'voiceover', 'sfx']
  );
  const musicCategory = catalog.categories.find((row) => row.key === 'music');
  assert.strictEqual(musicCategory.wwiseBase, 1080000000);
  assert.strictEqual(musicCategory.slotBase, 3000);
  assert.strictEqual(musicCategory.span, 1);
  const announcerCategory = catalog.categories.find((row) => row.key === 'ringAnnouncer');
  assert.strictEqual(announcerCategory.wwiseBase, 1095000000);
  assert.strictEqual(announcerCategory.slotBase, 50500);
  assert.strictEqual(announcerCategory.span, 14);
  assert.deepStrictEqual(catalog.unsupported.map((row) => row.key).sort(), ['moves', 'props', 'superstarVoice', 'taunts']);
  assert.strictEqual(catalog.ringAnnouncer.status, 'ok');
  assert.deepStrictEqual(catalog.ringAnnouncer.choices.map((row) => row.choiceIndex), [0, 1, 2, 3]);

  const soundDir = path.join(gameFolder, 'sound');
  fs.mkdirSync(soundDir, { recursive: true });
  const occupiedMusic = path.join(soundDir, 'Custom_Music.pck');
  fs.writeFileSync(occupiedMusic, buildMusicPck({
    entries: [1080000000, 1080000001, 1080000002].map((id) => ({ id, path: wemPath }))
  }).buffer);

  const allocated = slotService.allocateAudioSlots({ category: 'music', count: 2 });
  assert.strictEqual(allocated.ok, true);
  assert.deepStrictEqual(allocated.slots.map((row) => row.slot), [3003, 3004]);
  assert.deepStrictEqual(allocated.slots[0].wwiseIds, [1080000003]);
  assert.strictEqual(allocated.free, 2495);
  assert.ok(allocated.sources.some((row) => row.kind === 'game-sound-package' && row.slots === 3));
  assert.ok(allocated.sources.some((row) => row.kind === 'table' && row.status === 'ok'));

  const collision = slotService.allocateAudioSlots({ category: 'music', requestedSlots: [3001] });
  assert.strictEqual(collision.ok, false);
  assert.deepStrictEqual(collision.conflicts.map((row) => row.reason), ['already allocated']);
  const outOfRange = slotService.allocateAudioSlots({ category: 'music', requestedSlots: [2999] });
  assert.strictEqual(outOfRange.ok, false);
  assert.match(outOfRange.conflicts[0].reason, /outside 3000\.\.5499/);
  assert.throws(() => slotService.allocateAudioSlots({ category: 'music', count: 0 }), /count must be an integer/);
  assert.throws(() => slotService.allocateAudioSlots({ category: 'nope' }), /Unknown audio slot category/);
  assert.throws(() => slotService.allocateAudioSlots({ category: 'taunts' }), /taunt audio has no observed custom sound-id base/i);
  assert.throws(() => slotService.allocateAudioSlots({ category: 'props' }), /no observed custom sound-id base/i);

  const ringAnnouncerSlots = slotService.allocateAudioSlots({ category: 'ringAnnouncer', count: 1 });
  assert.strictEqual(ringAnnouncerSlots.ok, true);
  assert.deepStrictEqual(ringAnnouncerSlots.slots[0].wwiseIds, [
    1095000000, 1095000001, 1095000002, 1095000003, 1095000004, 1095000005, 1095000006,
    1095000007, 1095000008, 1095000009, 1095000010, 1095000011, 1095000012, 1095000013
  ]);
  assert.strictEqual(ringAnnouncerSlots.slots[0].label, 'RA_ID 50500');

  // A custom belt package must not disturb the ring-announcer namespace even
  // though both categories read the same Custom_RingAnnouncer* packages.
  const ringAnnouncerPackage = path.join(soundDir, 'Custom_RingAnnouncer_BS.pck');
  fs.writeFileSync(ringAnnouncerPackage, buildMusicPck({
    entries: [1097000000, 1097000001, 1097000002].map((id) => ({ id, path: wemPath }))
  }).buffer);
  const beltSlots = slotService.allocateAudioSlots({ category: 'belt', count: 1 });
  assert.deepStrictEqual(beltSlots.slots.map((row) => row.slot), [201]);
  const announcerStillFree = slotService.allocateAudioSlots({ category: 'ringAnnouncer', count: 1 });
  assert.deepStrictEqual(announcerStillFree.slots.map((row) => row.slot), [50500]);

  const voiceoverPackage = path.join(soundDir, 'Custom_VoiceOver.pck');
  fs.writeFileSync(voiceoverPackage, buildMusicPck({
    entries: Array.from({ length: 200 }, (_unused, index) => ({ id: 1085000000 + index, path: wemPath }))
  }).buffer);
  const exhausted = slotService.allocateAudioSlots({ category: 'voiceover', count: 1 });
  assert.strictEqual(exhausted.ok, false);
  assert.strictEqual(exhausted.exhausted, true);
  assert.strictEqual(exhausted.requested, 1);
  assert.match(exhausted.conflicts[0].reason, /only 0 free slot\(s\) remain in voiceover/);

  // ------------------------------------------------- ring-announcer registration
  const dryRun = slotService.registerRingAnnouncerChoice({ name: 'AURORA ANNOUNCER', dryRun: true });
  assert.strictEqual(dryRun.ok, true);
  assert.strictEqual(dryRun.dryRun, true);
  assert.strictEqual(dryRun.choiceIndex, 4);
  assert.strictEqual(dryRun.rowsAfter, 5);
  assert.strictEqual(dryRun.sdbId, audioTools.fnv1a32('AURORA ANNOUNCER'));
  assert.deepStrictEqual(fs.readFileSync(path.join(modsGoHere, 'Audio', 'RingAnnouncer.jsfb')), STOCK_RING_ANNOUNCER);
  assert.deepStrictEqual(fs.readFileSync(path.join(modsGoHere, 'Sdb', 'ENG.sdb')), stockSdb);

  const registered = slotService.registerRingAnnouncerChoice({ name: 'AURORA ANNOUNCER' });
  assert.strictEqual(registered.ok, true);
  assert.strictEqual(registered.unchanged, false);
  assert.strictEqual(registered.sdbId, audioTools.fnv1a32('AURORA ANNOUNCER'));
  assert.strictEqual(registered.choiceIndex, 4);
  assert.deepStrictEqual(registered.checks, {
    rowAppended: true,
    stockRowsUnchanged: true,
    newRow: true,
    nameReadable: true,
    nameIdsUnique: true,
    existingNamesUnchanged: true
  });
  assert.strictEqual(registered.written.length, 2);
  registered.written.forEach((entry) => assert.ok(entry.backup && fs.existsSync(entry.backup)));

  const reopenedTable = audioTools.readRingAnnouncerChoices(fs.readFileSync(path.join(modsGoHere, 'Audio', 'RingAnnouncer.jsfb')));
  assert.strictEqual(reopenedTable.count, 5);
  assert.deepStrictEqual(reopenedTable.records.slice(0, 4).map((row) => row.sdbId), STOCK_CHOICES.map((row) => row.id));
  assert.deepStrictEqual(reopenedTable.records.slice(0, 4).map((row) => row.choiceIndex), [0, 1, 2, 3]);
  assert.strictEqual(reopenedTable.records[4].sdbId, registered.sdbId);
  assert.strictEqual(reopenedTable.records[4].choiceIndex, 4);
  const reopenedSdb = readSdbRecords(fs.readFileSync(path.join(modsGoHere, 'Sdb', 'ENG.sdb')));
  assert.strictEqual(reopenedSdb.find((row) => row.id === registered.sdbId).text, 'AURORA ANNOUNCER');
  STOCK_CHOICES.forEach((choice) => {
    assert.strictEqual(reopenedSdb.find((row) => row.id === choice.id).text, choice.text);
  });

  const repeated = slotService.registerRingAnnouncerChoice({ name: 'AURORA ANNOUNCER' });
  assert.strictEqual(repeated.ok, true);
  assert.strictEqual(repeated.unchanged, true);
  assert.strictEqual(repeated.sdbId, registered.sdbId);
  assert.strictEqual(repeated.choiceIndex, 4);

  const second = slotService.registerRingAnnouncerChoice({ name: 'SECOND ANNOUNCER' });
  assert.strictEqual(second.ok, true);
  assert.strictEqual(second.choiceIndex, 5);
  assert.notStrictEqual(second.sdbId, registered.sdbId);

  const indexClash = slotService.registerRingAnnouncerChoice({ name: 'THIRD ANNOUNCER', choiceIndex: 1 });
  assert.strictEqual(indexClash.ok, false);
  assert.strictEqual(indexClash.conflict, true);
  assert.match(indexClash.message, /choice index 1 is already used/);

  const idClash = slotService.registerRingAnnouncerChoice({ name: 'FOURTH ANNOUNCER', sdbId: STOCK_CHOICES[1].id });
  assert.strictEqual(idClash.ok, false);
  assert.strictEqual(idClash.conflict, true);
  assert.strictEqual(idClash.existingText, 'MIKE ROME');

  const explicit = slotService.registerRingAnnouncerChoice({ name: 'FIFTH ANNOUNCER', sdbId: 4000000000, choiceIndex: 9, dryRun: true });
  assert.strictEqual(explicit.ok, true);
  assert.strictEqual(explicit.sdbId, 4000000000);
  assert.strictEqual(explicit.choiceIndex, 9);
  assert.strictEqual(explicit.nameIdRule, 'explicit');

  assert.throws(() => slotService.registerRingAnnouncerChoice({ name: '   ' }), /Supply the ring-announcer choice name/);
  assert.throws(() => slotService.registerRingAnnouncerChoice({ name: 'X', sdbId: 0 }), /nonzero 32-bit integer/);

  fs.rmSync(path.join(modsGoHere, 'Audio', 'RingAnnouncer.jsfb'));
  fs.rmSync(modsGoHere, { recursive: true, force: true });
  assert.throws(() => slotService.registerRingAnnouncerChoice({ name: 'NO WORKSPACE' }), /Audio\/RingAnnouncer\.jsfb is missing/);

  // -------------------------------------------------------------- build() path
  // `build()` is the only place the service wires WEM -> PCK -> MusicList
  // append -> CAK tree + manifest. The service injections cover the CAK boundary
  // (`buildCak`/`verifyCak`), but not the tool subprocesses, so the harness
  // supplies a tools directory containing:
  //   - `build-music-pck.js` and `edit-2k25-music-list.js`, copied verbatim from
  //     animation/tools (the real AKPK builder and MusicList writer);
  //   - `fixtures/audio/tools/build-wem.js`, a deterministic test double,
  //     because the real WEM step decodes through FFmpeg and these tests must
  //     stay offline (FFmpeg encode has no automated coverage anywhere).
  // Everything else (id -> WEM filename math, row values, tree contents, manifest,
  // counts) is the real service code.
  const { test } = require('node:test');
  const repoRoot = path.resolve(__dirname, '..', '..', '..');
  const realToolsDir = path.join(repoRoot, 'animation', 'tools');
  const stubWemPath = path.join(__dirname, 'fixtures', 'audio', 'tools', 'build-wem.js');
  const { readMusicList: readMusicListRows } = require(path.join(realToolsDir, 'edit-2k25-music-list.js'));
  const bundledMusicList = path.join(__dirname, '..', '..', 'app', 'data', 'audio', 'MusicList.jsfb');

  function withBuildHarness(label, overrides, body) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), `aurora-audio-build-${label}-`));
    const tools = path.join(root, 'tools');
    fs.mkdirSync(tools, { recursive: true });
    for (const name of ['build-music-pck.js', 'edit-2k25-music-list.js', 'sdb-read.js', 'sdb-2k26.js']) {
      fs.copyFileSync(path.join(realToolsDir, name), path.join(tools, name));
    }
    fs.copyFileSync(stubWemPath, path.join(tools, 'build-wem.js'));
    const game = path.join(root, 'game');
    fs.mkdirSync(game, { recursive: true });
    const userDataDir = path.join(root, 'user');
    const calls = { cak: [], verify: [] };
    const service = createAudioStudioService({
      appRoot: path.join(__dirname, '..', '..', 'app'),
      userDataDir,
      bundledToolPath: () => tools,
      buildCak: (tree, outputPath) => {
        calls.cak.push({ tree, outputPath, entries: fs.readdirSync(tree, { recursive: true }) });
        fs.mkdirSync(path.dirname(outputPath), { recursive: true });
        fs.writeFileSync(outputPath, Buffer.from('AURORA-STUB-CAK'));
        return { outputPath };
      },
      verifyCak: (cakPath) => {
        calls.verify.push(cakPath);
        return fs.existsSync(cakPath);
      },
      ...(overrides || {})
    });
    service.saveConfig({ gameFolder: game });
    try {
      return body({ root, tools, game, userDataDir, calls, service });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }

  function writeSourceTrack(harness, name) {
    const file = path.join(harness.root, name);
    fs.writeFileSync(file, Buffer.from('stub source audio: ' + name));
    return file;
  }

  // Synthetic shared workspace holding a registered ring-announcer choice (the
  // stock v116 table plus one appended row) and, unless asked to omit it, the
  // shared ENG.sdb that names that row.
  const ANNOUNCER_SDB_CHOICES = [
    ...STOCK_CHOICES,
    { id: audioTools.fnv1a32('AURORA ANNOUNCER'), text: 'AURORA ANNOUNCER' }
  ];

  function writeAnnouncerWorkspace(root, options) {
    const settings = options || {};
    const modsGoHere = path.join(root, 'ModsGoHere');
    fs.mkdirSync(path.join(modsGoHere, 'Audio'), { recursive: true });
    const table = settings.invalidTable
      ? settings.invalidTable
      : audioTools.appendRingAnnouncerChoice(STOCK_RING_ANNOUNCER, { sdbId: ANNOUNCER_SDB_CHOICES[4].id, choiceIndex: 4 });
    fs.writeFileSync(path.join(modsGoHere, 'Audio', 'RingAnnouncer.jsfb'), table);
    if (settings.sdb !== 'absent') {
      fs.mkdirSync(path.join(modsGoHere, 'Sdb'), { recursive: true });
      const records = settings.sdb === 'stale' ? STOCK_CHOICES : ANNOUNCER_SDB_CHOICES;
      fs.writeFileSync(path.join(modsGoHere, 'Sdb', 'ENG.sdb'), appendSdbStrings(Buffer.from([0, 1, 0, 0, 0, 0, 0, 0]), records).buffer);
    }
    return modsGoHere;
  }

  test('build() encodes WEMs, builds the PCK, appends MusicList rows and bakes the CAK', () => withBuildHarness('success', null, (harness) => {
    const sourceOne = writeSourceTrack(harness, 'aurora-one.mp3');
    const sourceTwo = writeSourceTrack(harness, 'aurora-two.mp3');
    const report = harness.service.build({
      tracks: [
        { sourcePath: sourceOne, musicId: 3000, trackTitle: 'AURORA TEST ONE', starName: 'AURORA ONE', cuePoint: 12.5, type: 4 },
        { sourcePath: sourceTwo, musicId: 3001, trackTitle: 'AURORA TEST TWO' }
      ]
    });

    // WEM step: one file per track, named by the confirmed music span formula.
    assert.deepStrictEqual(report.wems.map((row) => row.musicId), [3000, 3001]);
    assert.strictEqual(path.basename(report.wems[0].wem), '1080000000.wem');
    assert.strictEqual(path.basename(report.wems[1].wem), '1080000001.wem');
    report.wems.forEach((row) => {
      assert.ok(row.bytes > 0);
      assert.strictEqual(row.bytes, fs.statSync(row.wem).size);
    });
    // Proves the service resolved the injected tools directory, not the repo's.
    assert.match(fs.readFileSync(report.wems[0].wem, 'utf8'), /^AURORA-STUB-WEM:1080000000\.wem:aurora-one\.mp3$/);

    // PCK step: the real AKPK builder run by build() produced a readable package.
    assert.strictEqual(report.package.path, path.join(harness.game, 'sound', 'Custom_Music.pck'));
    assert.strictEqual(report.package.bytes, fs.statSync(report.package.path).size);
    const packageInspection = harness.service.inspectPackage(report.package.path);
    assert.strictEqual(packageInspection.valid, true);
    assert.strictEqual(packageInspection.totals.sounds, 2);
    assert.deepStrictEqual(packageInspection.sounds.map((row) => row.id).sort(), [1080000000, 1080000001]);

    // MusicList step: the tree handed to buildCak contains Audio/MusicList.jsfb,
    // and that file is the bundled base plus exactly the two new rows.
    assert.strictEqual(harness.calls.cak.length, 1);
    const cakCall = harness.calls.cak[0];
    assert.strictEqual(cakCall.outputPath, path.join(harness.game, 'mods', 'CustomMusic.cak'));
    assert.deepStrictEqual(cakCall.entries.slice().sort(), ['Audio', path.join('Audio', 'MusicList.jsfb')].sort());

    // No shared workspace is configured here, so this build stays music-only and
    // reports no slot payloads at all.
    assert.deepStrictEqual(report.slotPayloads, []);
    assert.deepStrictEqual(report.slotPayloadWarnings, []);
    assert.deepStrictEqual(report.sharedSdb, { path: '', exists: false, included: false, requiredBy: [] });
    const bakedRows = readMusicListRows(fs.readFileSync(path.join(cakCall.tree, 'Audio', 'MusicList.jsfb'))).records;
    const baseRows = readMusicListRows(fs.readFileSync(bundledMusicList)).records;
    assert.strictEqual(bakedRows.length, baseRows.length + 2);
    assert.deepStrictEqual(bakedRows.slice(0, baseRows.length), baseRows);
    const appended = bakedRows.slice(-2);
    assert.deepStrictEqual(appended.map((row) => row.musicId), [3000, 3001]);
    assert.strictEqual(appended[0].trackTitle, 'AURORA TEST ONE');
    assert.strictEqual(appended[0].starName, 'AURORA TEST ONE');
    assert.strictEqual(appended[0].cuePoint, 12.5);
    assert.strictEqual(appended[0].type, 4);
    assert.strictEqual(appended[1].trackTitle, 'AURORA TEST TWO');
    assert.strictEqual(appended[1].starName, 'AURORA TEST TWO');
    assert.strictEqual(appended[1].cuePoint, 0);
    assert.strictEqual(appended[1].type, 4);
    assert.deepStrictEqual(report.rows.map((row) => row.musicId), [3000, 3001]);

    // CAK step: verifyCak is invoked on the path buildCak reported.
    assert.strictEqual(harness.calls.verify.length, 1);
    assert.strictEqual(harness.calls.verify[0], report.cak.path);
    assert.strictEqual(report.cak.verified, true);
    assert.strictEqual(report.cak.path, path.join(harness.game, 'mods', 'CustomMusic.cak'));
    assert.strictEqual(report.cak.bytes, fs.statSync(report.cak.path).size);
    assert.strictEqual(report.musicList.bakedInto, report.cak.path);
    assert.strictEqual(report.musicList.baseIsBundled, true);
    assert.ok(fs.existsSync(report.musicList.edited));
    assert.deepStrictEqual(report.prunedRows, []);
    assert.deepStrictEqual(report.missingWems, []);

    // Manifest: written BOM-free, CAK first, package recorded.
    const manifestRaw = fs.readFileSync(path.join(harness.game, 'mods', 'manifest.json'));
    assert.strictEqual(manifestRaw[0] === 0xef && manifestRaw[1] === 0xbb && manifestRaw[2] === 0xbf, false);
    const manifest = JSON.parse(manifestRaw.toString('utf8'));
    assert.deepStrictEqual(manifest.cakOrder, ['CustomMusic.cak']);
    assert.deepStrictEqual(manifest.packageOrder, ['Custom_Music.pck']);

    // No Plugins folder here, so the loader addon is reported missing but the
    // build still completes (warning, not a failure).
    assert.strictEqual(report.addon.ok, false);
    assert.match(report.addon.reason, /missing from Plugins/);
    assert.deepStrictEqual(report.removedStaleCaks, []);
  }));

  test('build() refuses an empty or missing selection before writing package output', () => withBuildHarness('refusals', null, (harness) => {
    assert.throws(() => harness.service.build({}), /Add at least one custom track first\./);
    assert.throws(() => harness.service.build({ tracks: [] }), /Add at least one custom track first\./);
    assert.throws(
      () => harness.service.build({ tracks: [{ sourcePath: path.join(harness.root, 'not-here.mp3'), musicId: 3000 }] }),
      /Missing audio file: /
    );
    assert.strictEqual(harness.calls.cak.length, 0);
    assert.strictEqual(harness.calls.verify.length, 0);
    assert.strictEqual(fs.existsSync(path.join(harness.userDataDir, 'audio-studio', 'wems')), false);
    assert.strictEqual(fs.existsSync(path.join(harness.game, 'sound')), false);
    assert.strictEqual(fs.existsSync(path.join(harness.game, 'mods')), false);
  }));

  test('a failing buildCak surfaces the error, skips verifyCak and writes no CAK or manifest', () => {
    const attempted = [];
    withBuildHarness('failing-cak', {
      buildCak: (tree, outputPath) => {
        attempted.push({ tree, outputPath });
        throw new Error('stub CAK helper failed');
      }
    }, (harness) => {
      const source = writeSourceTrack(harness, 'doomed.mp3');
      assert.throws(
        () => harness.service.build({ tracks: [{ sourcePath: source, musicId: 3000, trackTitle: 'DOOMED' }] }),
        /stub CAK helper failed/
      );
      assert.strictEqual(attempted.length, 1);
      assert.strictEqual(harness.calls.verify.length, 0);
      assert.strictEqual(fs.existsSync(path.join(harness.game, 'mods', 'CustomMusic.cak')), false);
      assert.strictEqual(fs.existsSync(path.join(harness.game, 'mods', 'manifest.json')), false);
      // build() is not transactional: WEM and PCK artifacts exist before the CAK
      // step, and the failure therefore leaves them behind. Recorded, not claimed
      // as desired.
      assert.ok(fs.existsSync(path.join(harness.game, 'sound', 'Custom_Music.pck')));
    });
  });

  // Requirement (2026-11-08): duplicate/colliding custom music ids must be
  // refused before any write. build() has no such guard today: it encodes the
  // second track over the first WEM and appends both rows. This TODO test states
  // the requirement and fails (as TODO, exit code stays 0) until the guard exists;
  // build() refuses an explicit duplicate ID before writing anything.
  test('build() refuses duplicate custom music ids before any write', () => {
    withBuildHarness('duplicates', null, (harness) => {
      const first = writeSourceTrack(harness, 'duplicate-a.mp3');
      const second = writeSourceTrack(harness, 'duplicate-b.mp3');
      assert.throws(
        () => harness.service.build({ tracks: [
          { sourcePath: first, musicId: 3002, trackTitle: 'DUPLICATE A' },
          { sourcePath: second, musicId: 3002, trackTitle: 'DUPLICATE B' }
        ] }),
        /duplicate|already used|collision/i
      );
      assert.strictEqual(harness.calls.cak.length, 0);
      assert.strictEqual(fs.existsSync(path.join(harness.userDataDir, 'audio-studio', 'wems')), false);
    });
  });

  // Requirement (2026-11-08): extended-slot registration is written into the
  // shared ModsGoHere workspace, so build() must carry those files into the CAK
  // instead of leaving them behind as workspace-only edits.
  test('build() bakes a registered ring-announcer payload into the CAK tree', () => {
    let workspace = '';
    withBuildHarness('ring-announcer', { modsGoHereProvider: () => workspace }, (harness) => {
      workspace = writeAnnouncerWorkspace(harness.root);
      const source = writeSourceTrack(harness, 'announcer-track.mp3');
      const report = harness.service.build({ tracks: [{ sourcePath: source, musicId: 3000, trackTitle: 'ANNOUNCER TRACK' }] });

      assert.strictEqual(report.slotPayloads.length, 1);
      const payload = report.slotPayloads[0];
      const workspaceTable = fs.readFileSync(path.join(workspace, 'Audio', 'RingAnnouncer.jsfb'));
      assert.strictEqual(payload.relative, 'Audio/RingAnnouncer.jsfb');
      assert.strictEqual(payload.category, 'ringAnnouncer');
      assert.strictEqual(payload.kind, 'ring-announcer-choice-table');
      assert.strictEqual(payload.source, path.join(workspace, 'Audio', 'RingAnnouncer.jsfb'));
      assert.strictEqual(payload.bytes, workspaceTable.length);
      assert.strictEqual(payload.sha256, crypto.createHash('sha256').update(workspaceTable).digest('hex'));
      assert.strictEqual(payload.rows, 5);
      assert.deepStrictEqual(payload.choiceIndices, [0, 1, 2, 3, 4]);
      assert.deepStrictEqual(payload.unresolvedNameIds, []);
      assert.deepStrictEqual(payload.names.map((row) => row.text), ['DEFAULT', 'MIKE ROME', 'ALICIA TAYLOR', 'NONE', 'AURORA ANNOUNCER']);

      // The tree handed to buildCak carries the payload under its game-relative
      // path, and the CAK step copied the exact workspace bytes.
      assert.strictEqual(harness.calls.cak.length, 1);
      const cakCall = harness.calls.cak[0];
      assert.deepStrictEqual(
        cakCall.entries.slice().sort(),
        ['Audio', path.join('Audio', 'MusicList.jsfb'), path.join('Audio', 'RingAnnouncer.jsfb')].sort()
      );
      const bakedPath = path.join(cakCall.tree, 'Audio', 'RingAnnouncer.jsfb');
      assert.deepStrictEqual(fs.readFileSync(bakedPath), workspaceTable);
      assert.strictEqual(payload.bakedTo, bakedPath);

      // The shared SDB is still not baked here: only one enabled CAK may provide
      // Sdb/ENG.sdb, and CustomMusic.cak is not that provider.
      assert.strictEqual(report.sharedSdb.path, path.join(workspace, 'Sdb', 'ENG.sdb'));
      assert.strictEqual(report.sharedSdb.exists, true);
      assert.strictEqual(report.sharedSdb.included, false);
      assert.deepStrictEqual(report.sharedSdb.requiredBy, ['Audio/RingAnnouncer.jsfb']);
      assert.match(report.sharedSdb.reason, /only one enabled CAK may provide a shared Sdb\/ENG\.sdb/);
      assert.strictEqual(fs.existsSync(path.join(cakCall.tree, 'Sdb')), false);
      assert.deepStrictEqual(report.slotPayloadWarnings, []);
    });
  });

  test('build() reports a missing shared SDB while still baking the announcer payload', () => {
    let workspace = '';
    withBuildHarness('ring-announcer-no-sdb', { modsGoHereProvider: () => workspace }, (harness) => {
      workspace = writeAnnouncerWorkspace(harness.root, { sdb: 'absent' });
      const source = writeSourceTrack(harness, 'no-sdb-track.mp3');
      const report = harness.service.build({ tracks: [{ sourcePath: source, musicId: 3001 }] });

      assert.strictEqual(report.slotPayloads.length, 1);
      assert.strictEqual(report.slotPayloads[0].names, null);
      assert.strictEqual(report.sharedSdb.exists, false);
      assert.strictEqual(report.sharedSdb.included, false);
      assert.strictEqual(report.slotPayloadWarnings.length, 1);
      assert.match(report.slotPayloadWarnings[0], /shared SDB is missing/);
      assert.ok(harness.calls.cak[0].entries.includes(path.join('Audio', 'RingAnnouncer.jsfb')));
    });
  });

  test('build() reports announcer name ids the shared SDB does not define', () => {
    let workspace = '';
    withBuildHarness('ring-announcer-stale-sdb', { modsGoHereProvider: () => workspace }, (harness) => {
      workspace = writeAnnouncerWorkspace(harness.root, { sdb: 'stale' });
      const source = writeSourceTrack(harness, 'stale-sdb-track.mp3');
      const report = harness.service.build({ tracks: [{ sourcePath: source, musicId: 3002 }] });

      assert.strictEqual(report.sharedSdb.exists, true);
      assert.deepStrictEqual(report.slotPayloads[0].unresolvedNameIds, [ANNOUNCER_SDB_CHOICES[4].id]);
      assert.strictEqual(report.slotPayloads[0].names[4].text, null);
      assert.strictEqual(report.slotPayloadWarnings.length, 1);
      assert.match(report.slotPayloadWarnings[0], /does not define/);
      assert.ok(harness.calls.cak[0].entries.includes(path.join('Audio', 'RingAnnouncer.jsfb')));
    });
  });

  test('build() refuses an invalid slot payload before writing anything', () => {
    let workspace = '';
    withBuildHarness('ring-announcer-invalid', { modsGoHereProvider: () => workspace }, (harness) => {
      workspace = writeAnnouncerWorkspace(harness.root, { invalidTable: Buffer.alloc(24, 0) });
      const source = writeSourceTrack(harness, 'invalid-payload.mp3');
      assert.throws(
        () => harness.service.build({ tracks: [{ sourcePath: source, musicId: 3003 }] }),
        /Audio\/RingAnnouncer\.jsfb is not a usable ringAnnouncer payload/
      );
      assert.strictEqual(harness.calls.cak.length, 0);
      assert.strictEqual(harness.calls.verify.length, 0);
      assert.strictEqual(fs.existsSync(path.join(harness.userDataDir, 'audio-studio', 'wems')), false);
      assert.strictEqual(fs.existsSync(path.join(harness.game, 'sound')), false);
      assert.strictEqual(fs.existsSync(path.join(harness.game, 'mods')), false);
    });
  });

  console.log('Audio Studio package intake and extended-slot tests passed.');
  console.log('Audio Studio build() tests registered (build path, refusals, failing CAK, duplicate-id guard, slot payloads).');

} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
