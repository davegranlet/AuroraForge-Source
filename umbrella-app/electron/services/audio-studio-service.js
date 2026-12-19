'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');
const { readMusicListFromCak: readMusicListFromCakModule } = require('./music-cak');
const { buildDeterministicCakIndex } = require('./cak-index-builder');
const { writeJsonAtomic } = require('./atomic-write');

const CONFIG_KEYS = ['gameFolder', 'modsFolder', 'musicListSource', 'ffmpegPath'];
const MIN_CUSTOM_MUSIC_ID = 3000;
const MUSIC_CAK_NAME = 'CustomMusic.cak';
const MUSIC_PACKAGE_NAME = 'Custom_Music.pck';

// ---------------------------------------------------------------------------
// Extended audio slots
//
// A 2K26 "extended audio slot" is a reserved span inside the custom Wwise
// sound-id namespace, not a row in a JSFB table. Registration therefore means
// (a) picking a free span id and (b) shipping sound content for it; the one
// table-backed case is the ring-announcer choice list, which adds an ENG.sdb
// name plus one Audio/RingAnnouncer.jsfb row. Two independent sources agree on
// the spans:
//
//  1. The community registration lists that ship beside the custom sound
//     packages (custom_data_<category>.xml). Each one enumerates every custom
//     sound id with a readable name, and each one's row count equals
//     slotCount * linesPerVoice * announcerVoices exactly.
//  2. The live install: sound/Custom_Music.pck carries sound ids
//     1080000000..1080000015 for music ids 3000..3015, which is the same
//     formula this service already bakes in encodeWem().
//
// Slot -> sound id is therefore:
//   wwiseId = wwiseBase + (slot - slotBase) * span + voice * linesPerVoice + line
// where span = linesPerVoice * announcerVoices.
// ---------------------------------------------------------------------------
const AUDIO_SLOT_CATEGORIES = [
  {
    key: 'music',
    name: 'Theme music',
    queryBank: 'music',
    wwiseBase: 1080000000,
    slotBase: 3000,
    slotCount: 2500,
    announcerVoices: 1,
    linesPerVoice: 1,
    slotLabel: 'musicId',
    packages: '^Custom_Music(\\.[0-9]+)?\\.pck$',
    table: 'Audio/MusicList.jsfb',
    tableField: 'f0 musicId',
    evidence: 'custom_data_Music.xml rows 1..2500 = 1080000000..1080002499 named "Music Track 3000..5499"; live Custom_Music.pck starts at 1080000000 for musicId 3000'
  },
  {
    key: 'ringAnnouncer',
    name: 'Player-specific ring announcer lines (RA_LINES_PS)',
    queryBank: 'RA_LINES_PS',
    wwiseBase: 1095000000,
    slotBase: 50500,
    slotCount: 2500,
    announcerVoices: 2,
    linesPerVoice: 7,
    slotLabel: 'RA_ID',
    packages: '^Custom_RingAnnouncer',
    table: null,
    tableField: null,
    evidence: 'custom_data_RA.xml: 35000 rows = 2500 x 14 (7 lines x 2 announcers); 1095000000 = RA_ID 50500 (Mike Rome) Accompanied By'
  },
  {
    key: 'belt',
    name: 'Belt-specific ring announcer lines (RA_LINES_BS)',
    queryBank: 'RA_LINES_BS',
    wwiseBase: 1097000000,
    slotBase: 200,
    slotCount: 200,
    announcerVoices: 2,
    linesPerVoice: 17,
    slotLabel: 'RA_ID',
    packages: '^Custom_RingAnnouncer',
    table: null,
    tableField: null,
    evidence: 'custom_data_belts.xml: 6800 rows = 200 x 34 (17 lines x 2 announcers); 1097000000 = RA_ID 200 (Mike Rome) And This For'
  },
  {
    key: 'team',
    name: 'Team / stable ring announcer lines (RA_LINES_TS)',
    queryBank: 'RA_LINES_TS',
    wwiseBase: 1098000000,
    slotBase: 9500,
    slotCount: 200,
    announcerVoices: 2,
    linesPerVoice: 2,
    slotLabel: 'RA_ID',
    packages: '^Custom_RingAnnouncer',
    table: null,
    tableField: null,
    evidence: 'custom_data_teams.xml: 800 rows = 200 x 4 (Stable Intro + Representing Stable x 2 announcers); 1098000000 = RA_ID 9500 (Mike Rome) Stable Intro'
  },
  {
    key: 'hometown',
    name: 'Hometown ring announcer lines (RA_LINES_HS)',
    queryBank: 'RA_LINES_HS',
    wwiseBase: 1099000000,
    slotBase: 1000,
    slotCount: 200,
    announcerVoices: 2,
    linesPerVoice: 1,
    slotLabel: 'RA_ID',
    packages: '^Custom_RingAnnouncer',
    table: null,
    tableField: null,
    evidence: 'custom_data_hometown.xml: 400 rows = 200 x 2 (one "From" line per announcer); 1099000000 = RA_ID 1000 (Mike Rome) From'
  },
  {
    key: 'voiceover',
    name: 'Shared voiceover bucket (Custom_VoiceOver.pck)',
    queryBank: null,
    wwiseBase: 1085000000,
    slotBase: 0,
    slotCount: 200,
    announcerVoices: 1,
    linesPerVoice: 1,
    slotLabel: 'voiceoverId',
    packages: '^Custom_VoiceOver',
    table: null,
    tableField: null,
    evidence: 'custom_data_game_mode.xml: 200 rows 1085000000..1085000199 named "VOICEOVER 0..199"'
  },
  {
    key: 'sfx',
    name: 'Shared SFX bucket (Custom_SFX.pck)',
    queryBank: null,
    wwiseBase: 1090000000,
    slotBase: 0,
    slotCount: 500,
    announcerVoices: 1,
    linesPerVoice: 1,
    slotLabel: 'sfxId',
    packages: '^Custom_SFX',
    table: null,
    tableField: null,
    evidence: 'custom_data_sfx.xml: 500 rows 1090000000..1090000499 named "SFX 0..499"'
  }
];

// Categories named by the parity checklist that have no established slot base.
// Registering them would be guesswork, so allocation refuses them by name.
const AUDIO_SLOT_UNSUPPORTED = [
  { key: 'moves', reason: 'Move-specific commentary (LINES_MS/LINES_PSMS) has no custom sound-id base in any registration list; the stock banks are bank-internal and expose no loose ids.' },
  { key: 'taunts', reason: 'Taunt audio has no observed custom sound-id base or registration list.' },
  { key: 'props', reason: 'Prop audio has no observed custom sound-id base or registration list.' },
  { key: 'superstarVoice', reason: 'Superstar / entrance voiceover commentary (SSVO_LINES) has no custom sound-id base in any registration list.' }
];

const AUDIO_SLOT_CATEGORY_BY_KEY = new Map(AUDIO_SLOT_CATEGORIES.map((entry) => [entry.key, entry]));

// Files an audio editor writes into the shared ModsGoHere workspace that must
// also travel inside the built CAK. Each payload is validated before the build
// writes anything, so a corrupt registration fails loudly instead of being
// baked as a broken table or silently left out of the package.
//
// A new slot category that needs a workspace file adds one entry here; the
// build then includes and reports it without any further wiring.
const SLOT_PAYLOAD_FILES = [
  {
    relative: 'Audio/RingAnnouncer.jsfb',
    category: 'ringAnnouncer',
    kind: 'ring-announcer-choice-table',
    validate: (buffer) => readRingAnnouncerChoices(buffer),
    summarize: (parsed) => ({
      rows: parsed.count,
      choiceIndices: parsed.records.map((record) => record.choiceIndex),
      nameIds: parsed.records.map((record) => record.sdbId)
    }),
    referencedNameIds: (parsed) => Array.from(new Set(parsed.records.map((record) => record.sdbId)))
  }
];

function fnv1a32(text) {
  let hash = 0x811c9dc5;
  for (const byte of Buffer.from(String(text), 'utf8')) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

// ---------------------------------------------------------------------------
// RingAnnouncer.jsfb: the ring-announcer choice list.
//
// Proven on Audio/RingAnnouncer.jsfb (v116): root f0 -> vector of record
// tables, every record { f0 = ENG.sdb name id u32, f1 = choice index u8 }.
// Stock rows decode against the shared ENG.sdb as DEFAULT(0), MIKE ROME(1),
// ALICIA TAYLOR(2), NONE(3), so a new choice is a new SDB name plus one row.
// The layout carries no uoffset fields, so an append only has to grow the
// vector by one slot, shift the tail by 4 bytes and repair crossing references.
// ---------------------------------------------------------------------------
function ringAnnouncerTableAt(buffer, tableOffset) {
  if (tableOffset < 0 || tableOffset + 4 > buffer.length) return null;
  const vtable = tableOffset - buffer.readInt32LE(tableOffset);
  if (vtable < 0 || vtable + 4 > buffer.length) return null;
  const vtableBytes = buffer.readUInt16LE(vtable);
  const objectBytes = buffer.readUInt16LE(vtable + 2);
  if (vtableBytes < 4 || objectBytes < 4) return null;
  if (vtable + vtableBytes > buffer.length || tableOffset + objectBytes > buffer.length) return null;
  const fieldCount = (vtableBytes - 4) / 2;
  if (!Number.isInteger(fieldCount)) return null;
  const fields = [];
  for (let field = 0; field < fieldCount; field += 1) {
    const slot = vtable + 4 + field * 2;
    const relative = buffer.readUInt16LE(slot);
    if (!relative) continue;
    if (relative >= objectBytes) return null;
    fields.push({ field, rel: relative, at: tableOffset + relative });
  }
  return { table: tableOffset, vtable, vtableBytes, objectBytes, fields };
}

function readRingAnnouncerChoices(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 16) throw new Error('not a RingAnnouncer.jsfb (buffer too short)');
  if (buffer.subarray(4, 8).toString('latin1') !== 'Ring') throw new Error('not a RingAnnouncer.jsfb (missing Ring identifier)');
  const root = ringAnnouncerTableAt(buffer, buffer.readUInt32LE(0));
  if (!root) throw new Error('RingAnnouncer.jsfb root table is invalid');
  const vectorField = root.fields.find((entry) => entry.field === 0);
  if (!vectorField) throw new Error('RingAnnouncer.jsfb root has no record vector');
  const vector = vectorField.at + buffer.readUInt32LE(vectorField.at);
  const count = buffer.readUInt32LE(vector);
  if (!count || count > 4096) throw new Error('RingAnnouncer.jsfb record count is invalid');
  const records = [];
  for (let index = 0; index < count; index += 1) {
    const slot = vector + 4 + index * 4;
    const tableOffset = slot + buffer.readUInt32LE(slot);
    const table = ringAnnouncerTableAt(buffer, tableOffset);
    if (!table) throw new Error(`RingAnnouncer.jsfb record ${index} is not a table`);
    const nameField = table.fields.find((entry) => entry.field === 0);
    if (!nameField) throw new Error(`RingAnnouncer.jsfb record ${index} has no name id`);
    const indexField = table.fields.find((entry) => entry.field === 1);
    records.push({
      index,
      sdbId: buffer.readUInt32LE(nameField.at),
      choiceIndex: indexField ? buffer.readUInt8(indexField.at) : 0,
      hasChoiceIndex: Boolean(indexField)
    });
  }
  return { root: buffer.readUInt32LE(0), vector, count, records };
}

function appendRingAnnouncerChoice(buffer, choice) {
  const sdbId = Number(choice && choice.sdbId);
  if (!Number.isSafeInteger(sdbId) || sdbId < 1 || sdbId > 0xffffffff) throw new Error(`invalid ring-announcer name id: ${choice && choice.sdbId}`);
  const choiceIndex = Number(choice && choice.choiceIndex);
  if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex > 255) throw new Error(`invalid ring-announcer choice index: ${choice && choice.choiceIndex}`);
  const parsed = readRingAnnouncerChoices(buffer);

  // Template = the row with both fields, so the clone can always carry f1.
  const templateRecord = parsed.records.find((record) => record.hasChoiceIndex) || parsed.records[0];
  const templateOffset = (() => {
    const slot = parsed.vector + 4 + templateRecord.index * 4;
    return slot + buffer.readUInt32LE(slot);
  })();
  const template = ringAnnouncerTableAt(buffer, templateOffset);
  const vtableBytes = Buffer.from(buffer.subarray(template.vtable, template.vtable + template.vtableBytes));
  const tableBytes = Buffer.from(buffer.subarray(template.table, template.table + template.objectBytes));
  // Re-point the cloned table at its own vtable, which now sits immediately before it.
  tableBytes.writeInt32LE(template.vtableBytes, 0);

  const fieldOffset = (field) => {
    const slot = 4 + field * 2;
    if (slot + 2 > vtableBytes.length) return null;
    const relative = vtableBytes.readUInt16LE(slot);
    return relative || null;
  };
  const nameOffset = fieldOffset(0);
  if (nameOffset === null) throw new Error('ring-announcer template row has no name field');
  tableBytes.writeUInt32LE(sdbId, nameOffset);
  const indexOffset = fieldOffset(1);
  if (indexOffset === null) throw new Error('ring-announcer template row has no choice-index field');
  tableBytes.writeUInt8(choiceIndex, indexOffset);

  const insertAt = parsed.vector + 4 + parsed.count * 4;
  const delta = 4;
  const block = Buffer.concat([vtableBytes, tableBytes]);
  const blockPos = buffer.length + delta;
  const newTablePos = blockPos + template.vtableBytes;
  const newSlotPos = insertAt;
  const out = Buffer.alloc(buffer.length + delta + block.length);
  buffer.copy(out, 0, 0, insertAt);
  out.writeUInt32LE(parsed.count + 1, parsed.vector);
  buffer.copy(out, insertAt + delta, insertAt, buffer.length);

  // Repair every reference that straddles the insertion point: vector slots,
  // each record table's own soff, and the root table's soff (its vtable is
  // commonly deduplicated into the tail).
  const shift = (position) => position + (position >= insertAt ? delta : 0);
  const tables = [parsed.root];
  for (let index = 0; index < parsed.count; index += 1) {
    const slot = parsed.vector + 4 + index * 4;
    tables.push(slot + buffer.readUInt32LE(slot));
  }
  const refs = [];
  for (let index = 0; index < parsed.count; index += 1) {
    const slot = parsed.vector + 4 + index * 4;
    const relative = buffer.readUInt32LE(slot);
    refs.push({ kind: 'uoffset', pos: slot, target: slot + relative });
  }
  for (const tableOffset of tables) {
    refs.push({ kind: 'soff', pos: tableOffset, target: tableOffset - buffer.readInt32LE(tableOffset) });
  }
  for (const ref of refs) {
    const pos = shift(ref.pos);
    const target = shift(ref.target);
    if (ref.kind === 'soff') out.writeInt32LE(pos - target, pos);
    else out.writeUInt32LE(target - pos, pos);
  }

  out.writeUInt32LE(newTablePos - newSlotPos, newSlotPos);
  block.copy(out, blockPos);
  return out;
}

function allocateNameId(records, name) {
  const byText = (records || []).find((record) => record.text === name);
  if (byText) return { id: byText.id, rule: 'existing-sdb-text', reused: true };
  const taken = new Set((records || []).map((record) => record.id));
  const seed = fnv1a32(name);
  for (let probe = 0; probe < 4096; probe += 1) {
    const id = (seed + probe) >>> 0;
    if (id === 0 || taken.has(id)) continue;
    return { id, rule: probe === 0 ? 'fnv1a32(name)' : `fnv1a32(name)+${probe}`, reused: false };
  }
  throw new Error('Could not allocate a free ENG.sdb name id for this name.');
}

function createAudioStudioService(options) {
  const appRoot = options.appRoot;
  const userDataDir = options.userDataDir;
  const bundledToolPath = options.bundledToolPath;
  const buildCak = options.buildCak;
  const verifyCak = options.verifyCak;
  const openArchive = options.openArchive;
  const recoverPayload = options.recoverPayload;
  const derivePayloadKey = options.derivePayloadKey;
  const fetchGameFiles = options.fetchGameFiles;
  const modsGoHereProvider = typeof options.modsGoHereProvider === 'function' ? options.modsGoHereProvider : () => '';

  const configPath = path.join(userDataDir, 'audio-studio-config.json');
  const workDir = path.join(userDataDir, 'audio-studio');
  const importsDir = path.join(workDir, 'imports');
  const wemsDir = path.join(workDir, 'wems');
  const treeDir = path.join(workDir, 'cak-tree');

  function firstExisting(candidates) {
    for (const candidate of candidates) {
      if (candidate && fs.existsSync(candidate)) return candidate;
    }
    return candidates[0];
  }

  function toolsDir() {
    return firstExisting([
      bundledToolPath('entry-studio', 'tools'),
      path.join(appRoot, '..', '..', 'animation', 'tools')
    ]);
  }

  function toolPath(name) {
    return path.join(toolsDir(), name);
  }

  // The picker shows and sorts every entry by its star name, so a custom row has
  // to carry its track name there exactly like a stock row ("Cruz Del Toro").
  // Rows written by older builds still say "CUSTOM MUSIC" and cluster together,
  // so every build relabels the custom rows from their titles and orders them by
  // title, matching the game's own case-insensitive sort.
  function musicEntryTitle(row) {
    return String((row && row.trackTitle) || (row && row.starName) || '').trim();
  }

  function musicTitleOrder(a, b) {
    const keyA = musicEntryTitle(a).replace(/^the\s+/i, '').toLowerCase();
    const keyB = musicEntryTitle(b).replace(/^the\s+/i, '').toLowerCase();
    if (keyA < keyB) return -1;
    if (keyA > keyB) return 1;
    return Number(a.musicId) - Number(b.musicId);
  }

  function normalizeCustomMusicRows(buffer) {
    const tools = require(path.join(toolsDir(), 'edit-2k25-music-list.js'));
    const parsed = tools.readMusicList(buffer);
    const custom = parsed.records.filter((row) => row.musicId >= MIN_CUSTOM_MUSIC_ID);
    if (!custom.length) return Buffer.from(buffer);
    const rows = custom.map((row) => ({
      musicId: row.musicId,
      trackTitle: musicEntryTitle(row),
      starName: musicEntryTitle(row),
      type: row.type === null || row.type === undefined ? 4 : row.type,
      cuePoint: Number(row.cuePoint) || 0
    })).sort(musicTitleOrder);
    const withoutCustom = tools.removeMusicRows(buffer, custom.map((row) => row.musicId));
    return tools.appendMusicRows(withoutCustom, rows);
  }

  function bundledMusicListPath() {
    return path.join(appRoot, 'data', 'audio', 'MusicList.jsfb');
  }

  let ffmpegCheckCache = null;
  function bundledFfmpegExecutable() {
    const executable = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
    const candidates = [
      bundledToolPath('ffmpeg', executable),
      path.join(appRoot, 'tools', 'ffmpeg', executable)
    ];
    return candidates.find((entry) => entry && fs.existsSync(entry) && fs.statSync(entry).isFile()) || '';
  }
  function resolveFfmpegExecutable(candidate) {
    // The app ships its own FFmpeg so a user never has to install or point at one.
    const bundled = bundledFfmpegExecutable();
    if (bundled) return bundled;
    const fallback = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
    if (!candidate || !String(candidate).trim()) return fallback;
    const requested = String(candidate).trim().replace(/^(["'])(.*)\1$/, '$2');
    // Recover from stale saved paths (for example, after moving a Steam library).
    // The encoder will then use FFmpeg from PATH if it is installed there.
    if (!fs.existsSync(requested)) return fallback;
    const stat = fs.statSync(requested);
    if (stat.isFile()) return requested;
    if (!stat.isDirectory()) return requested;
    const executable = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
    const candidates = [path.join(requested, executable), path.join(requested, 'bin', executable)];
    return candidates.find((entry) => fs.existsSync(entry) && fs.statSync(entry).isFile()) || requested;
  }

  function ffmpegAvailable() {
    if (ffmpegCheckCache !== null) return ffmpegCheckCache;
    const config = readConfig();
    const candidate = resolveFfmpegExecutable(config.ffmpegPath);
    try {
      const run = cp.spawnSync(candidate, ['-version'], { encoding: 'utf8', timeout: 15000 });
      ffmpegCheckCache = !run.error && run.status === 0;
    } catch (_error) {
      ffmpegCheckCache = false;
    }
    return ffmpegCheckCache;
  }

  function workingMusicListPath() {
    return path.join(workDir, 'MusicList.working.jsfb');
  }

  function effectiveMusicList() {
    const config = readConfig();
    if (config.musicListSource && fs.existsSync(config.musicListSource)) return config.musicListSource;
    // The provisioned workspace copy wins over the bundled default so the editor
    // always works on the same file the user's project (and CAK) will use.
    let modsGoHere = '';
    try { modsGoHere = modsGoHereProvider() || ''; } catch (_error) { modsGoHere = ''; }
    if (modsGoHere) {
      const workspaceList = path.join(modsGoHere, 'Audio', 'MusicList.jsfb');
      if (fs.existsSync(workspaceList)) return workspaceList;
    }
    return bundledMusicListPath();
  }

  // The game's own table is extracted automatically through the provisioning service, so the app
  // never bakes the older bundled snapshot over the game's registry.
  function fetchGameMusicList() {
    const config = readConfig();
    if (!config.gameFolder || !fs.existsSync(config.gameFolder) || typeof fetchGameFiles !== 'function') return null;
    const target = path.join(workDir, 'game-audio');
    try {
      fetchGameFiles({
        gameFolder: config.gameFolder,
        targetRoot: target,
        relativePaths: ['Audio/MusicList.jsfb'],
        overwrite: true
      });
    } catch (_error) { return null; }
    const fetched = path.join(target, 'Audio', 'MusicList.jsfb');
    if (!fs.existsSync(fetched)) return null;
    const buffer = fs.readFileSync(fetched);
    if (buffer.length < 16 || buffer.subarray(4, 8).toString('latin1') !== 'Musi') return null;
    return buffer;
  }

  function ensureWorkingCopy() {
    const base = effectiveMusicList();
    if (!base || !fs.existsSync(base)) throw new Error('No MusicList.jsfb base is available.');
    fs.mkdirSync(workDir, { recursive: true });
    fs.copyFileSync(base, workingMusicListPath());
    return { base, working: workingMusicListPath(), bundled: base === bundledMusicListPath(), source: base === bundledMusicListPath() ? 'bundled default' : base };
  }

  function musicCakPath() {
    const config = readConfig();
    const modsFolder = config.modsFolder || (config.gameFolder ? path.join(config.gameFolder, 'mods') : '');
    if (!modsFolder) throw new Error('Choose your WWE 2K26 game folder first.');
    return path.join(modsFolder, MUSIC_CAK_NAME);
  }

  function timestamp() {
    return new Date().toISOString().replace(/[-:T]/g, '').slice(0, 15);
  }

  function ensureMusicAddonEnabled(gameFolder) {
    const pluginsDir = path.join(gameFolder, 'Plugins');
    const addonsPath = path.join(pluginsDir, 'addons.txt');
    const addonName = 'AuroraForge.CustomMusicLoader.ftrib';
    const addonPath = path.join(pluginsDir, addonName);
    if (!fs.existsSync(addonsPath)) {
      // A missing addons.txt means the loader enables every approved addon.
      // Do not create a partial list here, or the CAK Mod Loader would be disabled.
      if (!fs.existsSync(addonPath)) return { ok: false, reason: addonName + ' is missing from Plugins' };
      return { ok: true, changed: false };
    }
    const lines = fs.readFileSync(addonsPath, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (lines.includes(addonName)) return { ok: true, changed: false };
    if (!fs.existsSync(addonPath)) return { ok: false, reason: addonName + ' is missing from Plugins' };
    const backup = `${addonsPath}.${timestamp()}.before-music-enable.bak`;
    fs.copyFileSync(addonsPath, backup);
    lines.push(addonName);
    fs.writeFileSync(addonsPath, lines.join('\n') + '\n', 'utf8');
    return { ok: true, changed: true, backup };
  }

  function removeStaleMusicCaks(modsFolder) {
    const removed = [];
    if (!fs.existsSync(modsFolder)) return removed;
    for (const name of fs.readdirSync(modsFolder)) {
      if (!/custommusic/i.test(name)) continue;
      if (name.toLowerCase() === MUSIC_CAK_NAME.toLowerCase()) continue;
      if (!/\.cak$/i.test(name)) continue;
      try {
        fs.renameSync(path.join(modsFolder, name), path.join(modsFolder, name + '.stale-bak'));
        removed.push(name);
      } catch (_error) { /* leave it in place */ }
    }
    return removed;
  }

  function readMusicListFromCak(cakPath) {
    return readMusicListFromCakModule({ openArchive, recoverPayload, derivePayloadKey }, cakPath);
  }

  function ensureWorkingCopyFromExistingCak() {
    const existing = musicCakPath();
    if (!fs.existsSync(existing)) return null;
    try {
      const recovered = readMusicListFromCak(existing);
      if (!recovered || recovered.length < 16 || recovered.subarray(4, 8).toString('latin1') !== 'Musi') return null;
      fs.mkdirSync(workDir, { recursive: true });
      fs.writeFileSync(workingMusicListPath(), recovered);
      return { base: existing, working: workingMusicListPath(), bundled: false, source: 'existing ' + MUSIC_CAK_NAME };
    } catch (_error) {
      return null;
    }
  }

  function readConfig() {
    let stored = {};
    try { stored = JSON.parse(fs.readFileSync(configPath, 'utf8')) || {}; } catch (_error) { stored = {}; }
    const config = {};
    for (const key of CONFIG_KEYS) {
      config[key] = typeof stored[key] === 'string' && stored[key].trim() ? stored[key].trim() : '';
    }
    if (!config.modsFolder && config.gameFolder) config.modsFolder = path.join(config.gameFolder, 'mods');
    return config;
  }

  function saveConfig(patch) {
    const config = readConfig();
    if (patch && typeof patch === 'object') {
      for (const key of CONFIG_KEYS) {
        if (typeof patch[key] === 'string' && patch[key].trim()) config[key] = patch[key].trim();
      }
    }
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n', 'utf8');
    ffmpegCheckCache = null;
    return config;
  }

  function getDefaults() {
    const config = readConfig();
    const effectiveList = effectiveMusicList();
    return {
      ...config,
      musicListSource: effectiveList,
      ffmpegPath: resolveFfmpegExecutable(config.ffmpegPath),
      bundledMusicList: bundledMusicListPath(),
      musicListSourceIsBundled: effectiveList === bundledMusicListPath(),
      work: workDir,
      tools: toolsDir(),
      toolsReady: fs.existsSync(toolPath('build-music-pck.js')) && fs.existsSync(toolPath('build-wem.js')) && fs.existsSync(toolPath('edit-2k25-music-list.js')) && fs.existsSync(toolPath('audio-query-reader.js')),
      ffmpegReady: ffmpegAvailable(),
      exists: {
        gameFolder: fs.existsSync(config.gameFolder || ''),
        modsFolder: fs.existsSync(config.modsFolder || ''),
        musicListSource: fs.existsSync(effectiveList),
        bundledMusicList: fs.existsSync(bundledMusicListPath()),
        ffmpegPath: ffmpegAvailable()
      }
    };
  }

  function runNode(script, args) {
    return cp.spawnSync(process.execPath, [script].concat(args), {
      cwd: path.dirname(toolsDir()),
      encoding: 'utf8',
      maxBuffer: 512 * 1024 * 1024,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
    });
  }

  function listMusic() {
    let buffer = null;
    let source = '';
    let fromCak = false;
    // A MusicList the user created or chose is the list they are editing; use it before any CAK.
    const config = readConfig();
    if (config.musicListSource && fs.existsSync(config.musicListSource)) {
      buffer = fs.readFileSync(config.musicListSource);
      source = config.musicListSource;
    }
    if (!buffer) {
      try {
        const existing = musicCakPath();
        if (fs.existsSync(existing)) {
          buffer = readMusicListFromCak(existing);
          if (buffer) { source = existing; fromCak = true; }
        }
      } catch (_error) { buffer = null; }
    }
    if (!buffer) {
      source = effectiveMusicList();
      if (!source || !fs.existsSync(source)) {
        return { ok: false, error: 'No MusicList.jsfb source is available.', rows: [] };
      }
      buffer = fs.readFileSync(source);
    }
    const { readMusicList } = require(path.join(toolsDir(), 'edit-2k25-music-list.js'));
    const rows = readMusicList(buffer).records;
    return {
      ok: true,
      source,
      fromCak,
      bundled: !fromCak && source === bundledMusicListPath(),
      count: rows.length,
      stockCount: rows.filter((row) => row.musicId < MIN_CUSTOM_MUSIC_ID).length,
      customCount: rows.filter((row) => row.musicId >= MIN_CUSTOM_MUSIC_ID).length,
      rows
    };
  }

  function addFiles(paths) {
    fs.mkdirSync(importsDir, { recursive: true });
    const added = [];
    for (const source of paths || []) {
      if (!source || !fs.existsSync(source) || !fs.statSync(source).isFile()) continue;
      const target = path.join(importsDir, path.basename(source));
      fs.copyFileSync(source, target);
      added.push({ path: target, name: path.basename(source), size: fs.statSync(target).size });
    }
    return { files: added };
  }

  function encodeWem(sourcePath, musicId) {
    fs.mkdirSync(wemsDir, { recursive: true });
    const output = path.join(wemsDir, `${1080000000 + (Number(musicId) - MIN_CUSTOM_MUSIC_ID)}.wem`);
    const args = [toolPath('build-wem.js'), '--in', sourcePath, '--out', output, '--ffmpeg', resolveFfmpegExecutable(readConfig().ffmpegPath)];
    const run = runNode(toolPath('build-wem.js'), args.slice(1));
    if (run.status !== 0) throw new Error(`WEM encode failed for ${path.basename(sourcePath)}: ${(run.stderr || run.stdout || '').trim()}`);
    return output;
  }

  function nextFreeMusicId(existingIds) {
    let id = MIN_CUSTOM_MUSIC_ID;
    const taken = new Set(existingIds || []);
    while (taken.has(id)) id += 1;
    return id;
  }

  // Reads and validates the slot registrations the Audio Studio wrote into the
  // shared ModsGoHere workspace. Runs before build() writes anything.
  //
  // Sdb/ENG.sdb is deliberately not returned as a payload: the archive rules
  // allow only one enabled CAK per shared SDB path, and CustomMusic.cak is not
  // that provider. Baking a second copy here would make the mod manifest refuse
  // to save once another CAK also supplies Sdb/ENG.sdb. The dependency is
  // reported instead, and the shared SDB must be baked from the ModsGoHere
  // payload folder by its single owning CAK.
  function collectSlotPayloads() {
    let root = '';
    try { root = modsGoHereProvider() || ''; } catch (_error) { root = ''; }
    const collected = { payloads: [], warnings: [], sharedSdb: null };
    if (!root) return collected;
    const modsGoHere = path.resolve(root);

    for (const descriptor of SLOT_PAYLOAD_FILES) {
      const source = path.join(modsGoHere, ...descriptor.relative.split('/'));
      if (!fs.existsSync(source)) continue;
      const stat = fs.lstatSync(source);
      if (!stat.isFile() || stat.isSymbolicLink()) {
        throw new Error(`${descriptor.relative} must be a regular file in the shared ModsGoHere folder before it can be baked.`);
      }
      if (stat.size === 0) throw new Error(`${descriptor.relative} is empty; re-register it before baking.`);
      const content = fs.readFileSync(source);
      let parsed;
      try {
        parsed = descriptor.validate(content);
      } catch (error) {
        throw new Error(`${descriptor.relative} is not a usable ${descriptor.category} payload: ${error.message}`);
      }
      collected.payloads.push({
        relative: descriptor.relative,
        category: descriptor.category,
        kind: descriptor.kind,
        source,
        content,
        sha256: crypto.createHash('sha256').update(content).digest('hex'),
        summary: descriptor.summarize(parsed),
        referencedNameIds: typeof descriptor.referencedNameIds === 'function' ? descriptor.referencedNameIds(parsed) : [],
        names: null
      });
    }

    const nameBearing = collected.payloads.filter((payload) => payload.referencedNameIds.length);
    if (!nameBearing.length) return collected;

    const sdbPath = path.join(modsGoHere, 'Sdb', 'ENG.sdb');
    collected.sharedSdb = {
      path: sdbPath,
      exists: fs.existsSync(sdbPath),
      included: false,
      requiredBy: nameBearing.map((payload) => payload.relative),
      reason: 'Not baked into CustomMusic.cak: only one enabled CAK may provide a shared Sdb/ENG.sdb, and this package is not that provider. Bake the shared SDB from its ModsGoHere payload folder instead of adding a second copy.'
    };
    if (!collected.sharedSdb.exists) {
      collected.warnings.push(`Registered slot payload(s) reference English name ids, but the shared SDB is missing at ${sdbPath}. Bake it with its owning CAK before those names can resolve.`);
      return collected;
    }
    let records;
    try {
      const { readSdbRecords } = requireTool('sdb-read.js');
      records = readSdbRecords(fs.readFileSync(sdbPath));
    } catch (error) {
      collected.sharedSdb.error = error.message;
      collected.warnings.push(`Could not read the shared SDB at ${sdbPath}: ${error.message}`);
      return collected;
    }
    const textById = new Map(records.map((record) => [record.id, record.text]));
    for (const payload of nameBearing) {
      payload.names = payload.referencedNameIds.map((id) => ({ id, text: textById.has(id) ? textById.get(id) : null }));
      const unresolved = payload.names.filter((name) => !name.text).map((name) => name.id);
      payload.unresolvedNameIds = unresolved;
      if (unresolved.length) {
        collected.warnings.push(`${payload.relative} references ${unresolved.length} name id(s) the shared SDB does not define: ${unresolved.join(', ')}. Re-register the choice so the name is appended.`);
      }
    }
    return collected;
  }

  // Create a brand-new MusicList.jsfb at a path the user chooses: the game's own table when it can
  // be read, otherwise the bundled table. The new file becomes the editor's source.
  function newMusicList(targetPath) {
    const target = path.resolve(String(targetPath || '').trim());
    if (!target) throw new Error('Choose where to save the new MusicList.jsfb.');
    const config = readConfig();
    const gameTable = fetchGameMusicList();
    // With a game folder set, the new list must be the game's own table; falling back to the
    // bundled snapshot is what created the earlier wrong-base builds.
    if (!gameTable && config.gameFolder) {
      throw new Error('Could not read Audio/MusicList.jsfb from the game folder. Check the game folder in Setup and try again.');
    }
    const buffer = gameTable || fs.readFileSync(bundledMusicListPath());
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, buffer);
    saveConfig({ musicListSource: target });
    const { readMusicList: readNewList } = require(path.join(toolsDir(), 'edit-2k25-music-list.js'));
    const rows = readNewList(buffer).records;
    return { ok: true, path: target, rows: rows.length, custom: rows.filter((row) => row.musicId >= MIN_CUSTOM_MUSIC_ID).length };
  }

  function renameTrack(payload) {
    const input = payload || {};
    if (input.confirm !== true) throw new Error('Renaming a track needs your confirmation.');
    const musicId = Number(input.musicId);
    if (!Number.isSafeInteger(musicId) || musicId < MIN_CUSTOM_MUSIC_ID) throw new Error('Enter the music id of the track to rename (for example 3000).');
    const title = String(input.title || '').trim();
    if (!title) throw new Error('Enter the new track title.');
    if (title.length > 120) throw new Error('Keep the title under 120 characters.');
    const root = String(input.root || '').trim();
    // Audio Studio edits its own workspace copy, never a folder the page passes in.
    const file = effectiveMusicList();
    if (!file || !fs.existsSync(file)) throw new Error('There is no Audio/MusicList.jsfb to edit' + (root ? ' in ' + root : '') + '.');
    const before = readMusicList(fs.readFileSync(file)).records;
    if (!before.some((row) => row.musicId === musicId)) throw new Error(`Music id ${musicId} is not in this MusicList.`);

    const out = `${file}.rename-${Date.now()}.jsfb`;
    const args = [file, out, String(musicId), title];
    const run = runNode(toolPath('edit-2k25-music-list.js'), ['--in', file, '--out', out, '--set', String(musicId), '--title', title]);
    if (run.status !== 0) throw new Error('Rename failed: ' + ((run.stderr || run.stdout || '').trim() || 'no output'));
    const after = readMusicList(fs.readFileSync(out)).records;
    const renamed = after.find((row) => row.musicId === musicId);
    if (!renamed || renamed.trackTitle !== title) throw new Error('The renamed copy did not read back with the new title; nothing was applied.');
    const backup = `${file}.${timestamp()}.before-rename.bak`;
    fs.copyFileSync(file, backup);
    fs.copyFileSync(out, file);
    fs.rmSync(out, { force: true });
    return { ok: true, file, musicId, title, previousTitle: before.find((row) => row.musicId === musicId).trackTitle || '', backup, rows: after.length };
  }

  // Edit one track's own fields. Title and star are inline strings in the record; cue and type are
  // numeric. The proven music tool sets all four at once, so a save is one operation. The result is
  // read back before it replaces the workspace list, with a timestamped backup.
  function editTrack(payload) {
    const input = payload || {};
    if (input.confirm !== true) throw new Error('Saving a track edit needs your confirmation.');
    const musicId = Number(input.musicId);
    if (!Number.isSafeInteger(musicId) || musicId < MIN_CUSTOM_MUSIC_ID) throw new Error('Choose a track to edit first.');
    const root = String(input.root || '').trim();
    // Same resolution as the picker: Audio Studio's own workspace copy.
    const file = effectiveMusicList();
    if (!file || !fs.existsSync(file)) throw new Error('There is no Audio/MusicList.jsfb to edit' + (root ? ' in ' + root : '') + '.');
    const before = readMusicList(fs.readFileSync(file)).records;
    const existing = before.find((row) => row.musicId === musicId);
    if (!existing) throw new Error(`Music id ${musicId} is not in this MusicList.`);

    const title = input.title === undefined ? existing.trackTitle : String(input.title).trim();
    const star = input.star === undefined ? existing.starName : String(input.star).trim();
    const cue = input.cue === undefined ? existing.cuePoint : Number(input.cue);
    const type = input.type === undefined ? existing.type : Number(input.type);
    if (!title) throw new Error('The title cannot be empty.');
    if (title.length > 120 || String(star || '').length > 120) throw new Error('Keep the title and star name under 120 characters.');
    if (!Number.isFinite(cue) || cue < 0) throw new Error('The cue point must be a number of seconds, 0 or greater.');
    if (!Number.isSafeInteger(type) || type < 0) throw new Error('The type must be a whole number.');

    const out = `${file}.edit-${Date.now()}.jsfb`;
    const args = ['--in', file, '--out', out, '--set', String(musicId),
      '--title', title, '--star', star, '--cue', String(cue), '--type', String(type)];
    const run = runNode(toolPath('edit-2k25-music-list.js'), args);
    if (run.status !== 0) throw new Error('Track edit failed: ' + ((run.stderr || run.stdout || '').trim() || 'no output'));
    const after = readMusicList(fs.readFileSync(out)).records;
    const written = after.find((row) => row.musicId === musicId);
    if (!written || written.trackTitle !== title) throw new Error('The edited copy did not read back with the new title; nothing was applied.');
    const backup = `${file}.${timestamp()}.before-edit.bak`;
    fs.copyFileSync(file, backup);
    fs.copyFileSync(out, file);
    fs.rmSync(out, { force: true });
    return {
      ok: true, file, musicId, backup, rows: after.length,
      before: { title: existing.trackTitle, star: existing.starName, cue: existing.cuePoint, type: existing.type },
      after: { title: written.trackTitle, star: written.starName, cue: written.cuePoint, type: written.type }
    };
  }

  function build(payload) {
    const config = readConfig();
    if (!config.gameFolder || !fs.existsSync(config.gameFolder)) throw new Error('Choose your WWE 2K26 game folder first.');
    const modsFolder = config.modsFolder || path.join(config.gameFolder, 'mods');
    const tracks = (payload && payload.tracks) || [];
    // Refuse two tracks that share an explicit custom ID before anything is
    // written: the WEM filename is derived from the ID, so a duplicate would
    // silently overwrite one file and append two identical MusicList rows.
    const requestedIds = new Map();
    for (const track of tracks) {
      const id = Number(track && track.musicId);
      if (!Number.isSafeInteger(id) || id < MIN_CUSTOM_MUSIC_ID) continue;
      if (requestedIds.has(id)) throw new Error(`Duplicate custom music ID ${id}: two tracks in this build use it. Give each track a unique ID.`);
      requestedIds.set(id, true);
    }
    const slots = collectSlotPayloads();
    // A MusicList the user created or chose is the base; otherwise the game's table is used with
    // the existing custom rows carried onto it.
    const chosenList = (() => {
      const config2 = readConfig();
      return config2.musicListSource && fs.existsSync(config2.musicListSource) ? config2.musicListSource : '';
    })();
    const gameTable = chosenList ? null : fetchGameMusicList();
    let baseCopy;
    if (gameTable) {
      const previous = ensureWorkingCopyFromExistingCak() || ensureWorkingCopy();
      let merged = gameTable;
      let carried = [];
      try {
        const { readMusicList: readPrevious } = require(path.join(toolsDir(), 'edit-2k25-music-list.js'));
        carried = readPrevious(fs.readFileSync(previous.working)).records.filter((row) => row.musicId >= MIN_CUSTOM_MUSIC_ID);
        if (carried.length) {
          // Carry the rows by title, not by the old placeholder label, so the
          // rebuilt table shows and sorts custom entries like stock entries.
          carried = carried.map((row) => ({
            musicId: row.musicId,
            trackTitle: musicEntryTitle(row),
            starName: musicEntryTitle(row),
            type: row.type === null || row.type === undefined ? 4 : row.type,
            cuePoint: Number(row.cuePoint) || 0
          })).sort(musicTitleOrder);
          merged = require(path.join(toolsDir(), 'edit-2k25-music-list.js')).appendMusicRows(gameTable, carried);
        }
      } catch (_error) {
        // Keep the table that already works rather than dropping the custom rows.
        merged = fs.readFileSync(previous.working);
        carried = [];
      }
      fs.mkdirSync(workDir, { recursive: true });
      fs.writeFileSync(workingMusicListPath(), merged);
      const sourceFile = effectiveMusicList();
      const sourceIsBundled = sourceFile === bundledMusicListPath();
      baseCopy = { base: sourceIsBundled ? '' : sourceFile, working: workingMusicListPath(), bundled: sourceIsBundled, source: 'installed game table + ' + carried.length + ' existing custom row(s)' };
    } else if (chosenList) {
      // The user created or chose this list: every build starts and is saved back to it.
      baseCopy = ensureWorkingCopy();
    } else {
      baseCopy = ensureWorkingCopyFromExistingCak() || ensureWorkingCopy();
    }
    // A list that already carries custom rows can be re-baked with nothing new added.
    if (!tracks.length) {
      const { readMusicList: readBaseList } = require(path.join(toolsDir(), 'edit-2k25-music-list.js'));
      const baseRows = readBaseList(fs.readFileSync(baseCopy.working)).records;
      if (!baseRows.some((row) => row.musicId >= MIN_CUSTOM_MUSIC_ID)) throw new Error('Add at least one custom track first.');
    }
    const addon = ensureMusicAddonEnabled(config.gameFolder);
    const removedStaleCaks = removeStaleMusicCaks(modsFolder);

    const report = {
      wems: [],
      rows: [],
      package: null,
      cak: null,
      manifest: null,
      musicList: null,
      addon,
      removedStaleCaks,
      slotPayloads: [],
      slotPayloadWarnings: slots.warnings.slice(),
      sharedSdb: slots.sharedSdb || { path: '', exists: false, included: false, requiredBy: [] }
    };

    const existing = listMusic().rows.map((row) => row.musicId);
    const usedIds = new Set(existing);
    const wemEntries = [];
    const rows = [];
    for (const track of tracks) {
      if (!track || !track.sourcePath || !fs.existsSync(track.sourcePath)) throw new Error(`Missing audio file: ${track && track.sourcePath}`);
      let musicId = Number(track.musicId);
      if (!Number.isSafeInteger(musicId) || musicId < MIN_CUSTOM_MUSIC_ID) {
        musicId = nextFreeMusicId([...usedIds]);
      }
      usedIds.add(musicId);
      const wem = encodeWem(track.sourcePath, musicId);
      report.wems.push({ musicId, wem, bytes: fs.statSync(wem).size });
      wemEntries.push({ id: 1080000000 + (musicId - MIN_CUSTOM_MUSIC_ID), path: wem });
      const trackTitle = String(track.trackTitle || path.basename(track.sourcePath, path.extname(track.sourcePath)));
      rows.push({
        musicId,
        trackTitle,
        starName: trackTitle,
        type: Number.isSafeInteger(Number(track.type)) ? Number(track.type) : 4,
        cuePoint: Number(track.cuePoint) || 0
      });
    }

    const { readMusicList, removeMusicRows } = require(path.join(toolsDir(), 'edit-2k25-music-list.js'));
    const preRows = readMusicList(fs.readFileSync(baseCopy.working)).records;
    const pruneIds = preRows
      .filter((row) => row.musicId >= MIN_CUSTOM_MUSIC_ID)
      .filter((row) => !fs.existsSync(path.join(wemsDir, `${1080000000 + (row.musicId - MIN_CUSTOM_MUSIC_ID)}.wem`)))
      .map((row) => row.musicId);
    if (pruneIds.length) {
      fs.writeFileSync(baseCopy.working, removeMusicRows(fs.readFileSync(baseCopy.working), pruneIds));
    }
    report.prunedRows = pruneIds;

    const packageName = String((payload && payload.packageName) || MUSIC_PACKAGE_NAME).replace(/[^A-Za-z0-9_.-]/g, '_');
    const soundDir = path.join(config.gameFolder, 'sound');
    fs.mkdirSync(soundDir, { recursive: true });
    const packagePath = path.join(soundDir, packageName.endsWith('.pck') ? packageName : `${packageName}.pck`);
    const baseRows = readMusicList(fs.readFileSync(baseCopy.working)).records;
    const allCustomIds = new Set([
      ...baseRows.filter((row) => row.musicId >= MIN_CUSTOM_MUSIC_ID).map((row) => row.musicId),
      ...rows.map((row) => row.musicId)
    ]);
    const missingWems = [];
    for (const musicId of allCustomIds) {
      const wemId = 1080000000 + (musicId - MIN_CUSTOM_MUSIC_ID);
      const wemPath = path.join(wemsDir, `${wemId}.wem`);
      if (fs.existsSync(wemPath)) {
        if (!wemEntries.some((entry) => entry.id === wemId)) wemEntries.push({ id: wemId, path: wemPath });
      } else {
        missingWems.push(musicId);
      }
    }
    report.missingWems = missingWems;
    const pckArgs = [toolPath('build-music-pck.js'), '--out', packagePath];
    for (const entry of wemEntries) pckArgs.push('--map', `${entry.id}=${entry.path}`);
    const pckRun = runNode(toolPath('build-music-pck.js'), pckArgs.slice(1));
    if (pckRun.status !== 0) throw new Error(`Package build failed: ${(pckRun.stderr || pckRun.stdout || '').trim()}`);
    report.package = { path: packagePath, bytes: fs.statSync(packagePath).size };

    const editedListPath = path.join(workDir, 'MusicList.jsfb');
    fs.mkdirSync(workDir, { recursive: true });
    {
      // Append the new rows, then relabel and reorder every custom row by its
      // track title so the picker shows the track name and sorts by it.
      const tools = require(path.join(toolsDir(), 'edit-2k25-music-list.js'));
      let combined = fs.readFileSync(baseCopy.working);
      if (rows.length) combined = tools.appendMusicRows(combined, rows);
      fs.writeFileSync(editedListPath, normalizeCustomMusicRows(combined));
    }
    report.rows = rows;
    report.musicList = {
      base: baseCopy.base,
      baseSource: baseCopy.source,
      baseIsBundled: baseCopy.bundled,
      workingCopy: baseCopy.working,
      edited: editedListPath,
      bakedInto: null
    };

    // Persist the appended rows into the list the editor is using, so the next open and the next
    // build start from the same table that was just baked.
    if (baseCopy.base && !baseCopy.bundled) {
      try {
        if (fs.existsSync(baseCopy.base) && !fs.readFileSync(baseCopy.base).equals(fs.readFileSync(editedListPath))) {
          fs.copyFileSync(baseCopy.base, `${baseCopy.base}.${timestamp()}.before-append.bak`);
        }
        fs.copyFileSync(editedListPath, baseCopy.base);
        report.musicList.savedTo = baseCopy.base;
      } catch (error) {
        report.musicList.saveError = String(error && error.message ? error.message : error);
      }
    }

    const cakPath = musicCakPath();
    fs.rmSync(treeDir, { recursive: true, force: true });
    fs.mkdirSync(path.join(treeDir, 'Audio'), { recursive: true });
    fs.copyFileSync(editedListPath, path.join(treeDir, 'Audio', 'MusicList.jsfb'));
    for (const entry of slots.payloads) {
      const bakedTo = path.join(treeDir, ...entry.relative.split('/'));
      fs.mkdirSync(path.dirname(bakedTo), { recursive: true });
      fs.writeFileSync(bakedTo, entry.content);
      if (!fs.readFileSync(bakedTo).equals(entry.content)) {
        throw new Error(`The CAK tree copy of ${entry.relative} does not match the workspace payload.`);
      }
      report.slotPayloads.push({
        relative: entry.relative,
        category: entry.category,
        kind: entry.kind,
        source: entry.source,
        bytes: entry.content.length,
        sha256: entry.sha256,
        bakedTo,
        ...entry.summary,
        names: entry.names,
        unresolvedNameIds: entry.unresolvedNameIds || []
      });
    }
    fs.mkdirSync(path.dirname(cakPath), { recursive: true });
    const built = buildCak(treeDir, cakPath);
    report.cak = { path: built.outputPath || cakPath, bytes: fs.statSync(built.outputPath || cakPath).size };
    if (typeof verifyCak === 'function') report.cak.verified = Boolean(verifyCak(built.outputPath || cakPath));
    if (report.musicList) report.musicList.bakedInto = report.cak.path;

    // The menu resolves a custom slot out of the bank inside the game's own sound\music.pck. The CAK
    // and the package alone cannot make the entry appear: the stock bank carries events for 17/45/2596
    // and none for 3000 (measured 2026-11-24). Extend that bank here, from the stock file, with a
    // hash-verified rollback. Owner rule: music may be written directly, and only the pck goes to sound\.
    try {
      const bankConfig = readConfig();
      const gamePck = bankConfig.gameFolder ? path.join(bankConfig.gameFolder, 'sound', 'music.pck') : null;
      if (!gamePck || !fs.existsSync(gamePck)) {
        report.musicBank = { path: gamePck, skipped: 'sound/music.pck not found' };
      } else {
        const extender = require(toolPath('extend-music-pck.js'));
        const stock = fs.readFileSync(gamePck);
        const needle = Buffer.alloc(4);
        needle.writeUInt32LE(extender.wwiseHash('Play_MUS_ID_' + MIN_CUSTOM_MUSIC_ID), 0);
        if (stock.includes(needle)) {
          report.musicBank = { path: gamePck, bytes: stock.length, alreadyExtended: true, backup: null };
        } else {
          const extended = extender.extendPackage(stock);
          const backup = `${gamePck}.${timestamp()}.before-extend.bak`;
          fs.copyFileSync(gamePck, backup);
          if (!fs.readFileSync(backup).equals(stock)) throw new Error('music.pck backup verification failed');
          fs.writeFileSync(gamePck, extended);
          if (!fs.readFileSync(gamePck).equals(extended)) throw new Error('music.pck write verification failed');
          report.musicBank = { path: gamePck, bytes: extended.length, previous: stock.length, backup };
        }
      }
    } catch (error) {
      report.musicBank = { error: String(error && error.message ? error.message : error) };
    }

    const manifestPath = path.join(modsFolder, 'manifest.json');
    fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
    let manifest = { version: 1, cakOrder: [], packageOrder: [] };
    try {
      const existingManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (existingManifest && Array.isArray(existingManifest.cakOrder)) manifest.cakOrder = existingManifest.cakOrder.slice();
      if (existingManifest && Array.isArray(existingManifest.packageOrder)) manifest.packageOrder = existingManifest.packageOrder.slice();
    } catch (_error) { /* start fresh */ }
    manifest.cakOrder = manifest.cakOrder.filter((name) => !/custommusic/i.test(String(name)));
    const cakEntry = path.basename(report.cak.path);
    const packageEntry = path.basename(packagePath);
    manifest.cakOrder.unshift(cakEntry);
    if (!manifest.packageOrder.includes(packageEntry)) manifest.packageOrder.push(packageEntry);
    writeJsonAtomic(manifestPath, manifest);
    report.manifest = { path: manifestPath, cakOrder: manifest.cakOrder, packageOrder: manifest.packageOrder };

    // The loader requires a CAK file index beside the manifest. Use the same
    // deterministic enabled-only contract as the import/manifest writers: the
    // index lists mounted CAKs in mount order, the catalog lists every physical
    // CAK, and both are written atomically. An unreadable CAK fails closed
    // instead of being silently omitted.
    if (typeof openArchive !== 'function') {
      report.cakIndexError = 'The CAK reader is not configured, so the loader index was not rewritten.';
    } else {
      try {
        const physical = fs.readdirSync(modsFolder, { withFileTypes: true })
          .filter((entry) => entry.isFile() && !entry.isSymbolicLink() && /\.cak$/i.test(entry.name))
          .map((entry) => entry.name);
        const filesByArchive = {};
        for (const name of physical) {
          const session = openArchive(path.join(modsFolder, name), {});
          const seen = new Set();
          const files = [];
          for (const file of (session && session.files) || []) {
            if (!file.nameResolved || !file.name) continue;
            const relative = String(file.name).replace(/\\/g, '/');
            const key = relative.toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);
            files.push(relative);
          }
          filesByArchive[name] = files;
        }
        let importedOrder = [];
        const importedPath = path.join(modsFolder, 'manifest.imported.json');
        try {
          const parsed = JSON.parse(fs.readFileSync(importedPath, 'utf8').replace(/^\uFEFF/, ''));
          if (parsed && parsed.version === 1 && Array.isArray(parsed.cakOrder)) importedOrder = parsed.cakOrder.map(String);
        } catch (_error) { importedOrder = []; }
        const order = [];
        const seenOrder = new Set();
        for (const name of [...manifest.cakOrder, ...importedOrder]) {
          const key = String(name).toLowerCase();
          if (seenOrder.has(key)) continue;
          seenOrder.add(key);
          order.push(String(name));
        }
        const built = buildDeterministicCakIndex({
          modsRoot: modsFolder,
          collisionResult: { found: true, report: { filesByArchive } },
          cakOrder: order
        });
        report.cakIndex = {
          path: built.indexTarget,
          caks: built.caks,
          files: built.files,
          catalog: built.catalogTarget,
          indexSha256: built.indexSha256,
          catalogSha256: built.catalogSha256
        };
      } catch (error) {
        report.cakIndexError = String(error && error.message ? error.message : error);
        throw new Error('The loader CAK index could not be written: ' + report.cakIndexError);
      }
    }
    return report;
  }

  function sha256File(filePath) {
    const hash = crypto.createHash('sha256');
    const fd = fs.openSync(filePath, 'r');
    const buffer = Buffer.allocUnsafe(1024 * 1024);
    try {
      let bytes = 0;
      do {
        bytes = fs.readSync(fd, buffer, 0, buffer.length, null);
        if (bytes) hash.update(buffer.subarray(0, bytes));
      } while (bytes);
    } finally {
      fs.closeSync(fd);
    }
    return hash.digest('hex');
  }

  function akpkTool() {
    const tool = toolPath('build-music-pck.js');
    if (!fs.existsSync(tool)) throw new Error('Audio tools are missing from this build, so packages cannot be inspected.');
    return require(tool);
  }

  function audioQueryTool() {
    const tool = toolPath('audio-query-reader.js');
    if (!fs.existsSync(tool)) throw new Error('Audio tools are missing from this build, so audio query files cannot be read.');
    return require(tool);
  }

  function resolveExistingFile(candidate, label) {
    const source = path.resolve(String(candidate || ''));
    if (!source || !fs.existsSync(source) || !fs.statSync(source).isFile()) throw new Error(label);
    return source;
  }

  // Read-only view of a Wwise bank/query configuration: the commentary, ring
  // announcer, superstar VO, and crowd-chant categories with their audio folders.
  function inspectAudioQuery(filePath) {
    const source = resolveExistingFile(filePath, 'Choose an existing bank_config.audioquery file.');
    return audioQueryTool().readAudioQuery(source);
  }

  // Read-only index of a plain Wwise event-name catalog.
  function inspectEventNames(filePath) {
    const source = resolveExistingFile(filePath, 'Choose an existing Wwise event-name list.');
    return audioQueryTool().readEventNames(source);
  }

  function inspectAudioLayout(payload) {
    const files = {};
    if (payload && payload.query) files.query = resolveExistingFile(payload.query, 'Choose an existing bank_config.audioquery file.');
    if (payload && payload.events) files.events = resolveExistingFile(payload.events, 'Choose an existing Wwise event-name list.');
    if (!files.query && !files.events) throw new Error('Choose an audio query file or an event-name list first.');
    return audioQueryTool().readAudioLayout(files);
  }

  // Read-only AKPK inventory. Only the header region of the package is read, so
  // multi-gigabyte commentary or ring-announcer packages are safe to inspect.
  function inspectPackage(packagePath) {
    const source = path.resolve(String(packagePath || ''));
    if (!source || !fs.existsSync(source) || !fs.statSync(source).isFile()) throw new Error('Choose an existing .pck file.');
    const inventory = akpkTool().inspectAkpkFile(source);
    return {
      schema: 'auroraforge-audio-package-inspection-v1',
      source,
      name: path.basename(source),
      bytes: inventory.bytes,
      valid: inventory.valid,
      errors: inventory.errors,
      header: inventory.header,
      languages: inventory.languages,
      tables: inventory.tables,
      sounds: inventory.sounds,
      banks: inventory.banks,
      externals: inventory.externals,
      totals: inventory.totals,
      wemIdRange: inventory.sounds.length
        ? { first: inventory.sounds[0].id, last: inventory.sounds[inventory.sounds.length - 1].id }
        : null
    };
  }

  function packageManifestPath() {
    const config = readConfig();
    const modsFolder = config.modsFolder || (config.gameFolder ? path.join(config.gameFolder, 'mods') : '');
    if (!modsFolder) throw new Error('Choose your WWE 2K26 game folder first.');
    return path.join(modsFolder, 'manifest.json');
  }

  // Copies a user-supplied AKPK package into <game>\sound without decoding,
  // rewriting, or renaming it. Existing files are only replaced after an
  // explicit overwrite request, and the manifest keeps its existing order.
  function importExistingPackage(packagePath, payload) {
    const config = readConfig();
    if (!config.gameFolder || !fs.existsSync(config.gameFolder)) throw new Error('Choose your WWE 2K26 game folder first.');
    const source = path.resolve(String(packagePath || ''));
    if (!source || !fs.existsSync(source) || !fs.statSync(source).isFile()) throw new Error('Choose an existing .pck file.');
    const inventory = inspectPackage(source);
    if (!inventory.valid) throw new Error(`Not a usable AKPK package: ${inventory.errors.join('; ')}`);

    const name = path.basename(source);
    const soundDir = path.join(config.gameFolder, 'sound');
    const destination = path.join(soundDir, name);
    const overwrite = Boolean(payload && payload.overwrite);
    const sourceHash = sha256File(source);
    if (fs.existsSync(destination)) {
      const destinationHash = sha256File(destination);
      if (destinationHash === sourceHash) {
        return {
          ok: true,
          unchanged: true,
          source,
          destination,
          sha256: sourceHash,
          bytes: inventory.bytes,
          sounds: inventory.totals.sounds,
          manifest: null,
          receiptPath: null
        };
      }
      if (!overwrite) {
        return {
          ok: false,
          conflict: true,
          source,
          destination,
          existingSha256: destinationHash,
          sourceSha256: sourceHash,
          message: `${name} already exists in the game sound folder with different bytes. Confirm the overwrite to replace it.`
        };
      }
    }

    fs.mkdirSync(soundDir, { recursive: true });
    let backup = null;
    if (fs.existsSync(destination)) {
      backup = `${destination}.${timestamp()}.before-import.bak`;
      fs.copyFileSync(destination, backup);
    }
    fs.copyFileSync(source, destination);
    const destinationHash = sha256File(destination);
    if (destinationHash !== sourceHash) throw new Error(`Hash verification failed after copying ${name}`);

    const manifestPath = packageManifestPath();
    let manifest = { version: 1, cakOrder: [], packageOrder: [] };
    try {
      const existing = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (existing && Array.isArray(existing.cakOrder)) manifest.cakOrder = existing.cakOrder.slice();
      if (existing && Array.isArray(existing.packageOrder)) manifest.packageOrder = existing.packageOrder.slice();
    } catch (_error) { /* start a fresh manifest */ }
    if (!manifest.packageOrder.includes(name)) manifest.packageOrder.push(name);
    fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    const raw = fs.readFileSync(manifestPath);
    if (raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf) fs.writeFileSync(manifestPath, raw.subarray(3));

    const receipt = {
      schema: 'auroraforge-audio-package-import-v1',
      createdAt: new Date().toISOString(),
      source,
      destination,
      backup,
      sha256: destinationHash,
      bytes: inventory.bytes,
      sounds: inventory.totals.sounds,
      wemIdRange: inventory.wemIdRange,
      languages: inventory.languages.map((language) => language.name),
      manifest: { path: manifestPath, packageOrder: manifest.packageOrder },
      acceptance: 'byte-identical-copy'
    };
    fs.mkdirSync(workDir, { recursive: true });
    const receiptPath = path.join(workDir, `audio-package-import-${timestamp()}.json`);
    fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + '\n', 'utf8');
    return { ok: true, unchanged: false, ...receipt, receiptPath };
  }

  // ------------------------------------------------------- extended audio slots

  function gameSoundFolder() {
    const config = readConfig();
    if (!config.gameFolder) return '';
    const folder = path.join(config.gameFolder, 'sound');
    return fs.existsSync(folder) ? folder : '';
  }

  function categoryPackageFiles(category) {
    const folder = gameSoundFolder();
    if (!folder) return [];
    const pattern = new RegExp(category.packages, 'i');
    return fs.readdirSync(folder)
      .filter((name) => /\.pck$/i.test(name) && pattern.test(name))
      .map((name) => path.join(folder, name))
      .sort();
  }

  function slotSpan(category) {
    return category.linesPerVoice * category.announcerVoices;
  }

  function wwiseIdsForSlot(category, slot) {
    const first = category.wwiseBase + (slot - category.slotBase) * slotSpan(category);
    const ids = [];
    for (let line = 0; line < slotSpan(category); line += 1) ids.push(first + line);
    return ids;
  }

  function slotOfSoundId(category, soundId) {
    const offset = Number(soundId) - category.wwiseBase;
    if (!Number.isFinite(offset) || offset < 0) return null;
    const index = Math.floor(offset / slotSpan(category));
    if (!Number.isInteger(index) || index < 0 || index >= category.slotCount) return null;
    return category.slotBase + index;
  }

  function describeCategory(category) {
    return {
      key: category.key,
      name: category.name,
      queryBank: category.queryBank,
      wwiseBase: category.wwiseBase,
      slotBase: category.slotBase,
      slotCount: category.slotCount,
      announcerVoices: category.announcerVoices,
      linesPerVoice: category.linesPerVoice,
      span: slotSpan(category),
      slotLabel: category.slotLabel,
      packages: category.packages,
      table: category.table,
      tableField: category.tableField,
      evidence: category.evidence
    };
  }

  // Collects the slots that already carry content. Custom sound packages hold
  // the loose WEM ids of the custom namespace, so their inventories are the
  // authoritative occupancy record; music additionally has MusicList.jsfb rows.
  function occupiedAudioSlots(category) {
    const taken = new Set();
    const sources = [];
    const folder = gameSoundFolder();
    if (!folder) {
      sources.push({ kind: 'game-sound-package', status: 'not-configured', detail: 'No game folder is configured, so no package was scanned.' });
    } else {
      const files = categoryPackageFiles(category);
      if (!files.length) {
        sources.push({ kind: 'game-sound-package', status: 'none', detail: `No package matching ${category.packages} exists in ${folder}.` });
      }
      for (const file of files) {
        try {
          const inventory = akpkTool().inspectAkpkFile(file);
          let matched = 0;
          for (const sound of inventory.sounds) {
            const slot = slotOfSoundId(category, sound.id);
            if (slot !== null) {
              taken.add(slot);
              matched += 1;
            }
          }
          sources.push({ kind: 'game-sound-package', status: inventory.valid ? 'ok' : 'invalid', path: file, sounds: inventory.sounds.length, slots: matched });
        } catch (error) {
          sources.push({ kind: 'game-sound-package', status: 'error', path: file, detail: error.message });
        }
      }
    }
    if (category.table) {
      try {
        const listing = listMusic();
        if (listing && listing.ok) {
          for (const row of listing.rows) {
            const slot = Number(row.musicId);
            if (Number.isInteger(slot) && slot >= category.slotBase && slot < category.slotBase + category.slotCount) taken.add(slot);
          }
          sources.push({ kind: 'table', status: 'ok', table: category.table, source: listing.source, rows: listing.rows.length });
        } else {
          sources.push({ kind: 'table', status: 'unavailable', table: category.table, detail: (listing && listing.error) || 'no MusicList source is available' });
        }
      } catch (error) {
        sources.push({ kind: 'table', status: 'error', table: category.table, detail: error.message });
      }
    }
    return { taken, sources };
  }

  function freeSlotCount(category, taken) {
    let free = 0;
    const upper = category.slotBase + category.slotCount;
    for (let slot = category.slotBase; slot < upper; slot += 1) if (!taken.has(slot)) free += 1;
    return free;
  }

  // Read-only description of the confirmed extended audio slot spans.
  function getAudioSlotCatalog() {
    const location = ringAnnouncerLocation();
    let ringAnnouncer = { status: 'unavailable', table: location.target, choices: [] };
    if (location.modsGoHere && location.source) {
      try {
        const parsed = readRingAnnouncerChoices(fs.readFileSync(location.source));
        ringAnnouncer = {
          status: 'ok',
          table: location.source,
          target: location.target,
          writesToWorkspaceCopy: location.source !== location.target,
          choices: parsed.records.map((record) => ({ sdbId: record.sdbId, choiceIndex: record.choiceIndex }))
        };
      } catch (error) {
        ringAnnouncer = { status: 'error', table: location.source, detail: error.message, choices: [] };
      }
    } else {
      ringAnnouncer.detail = 'Provision Audio/RingAnnouncer.jsfb under the shared ModsGoHere folder to read the choice list.';
    }
    return {
      ok: true,
      schema: 'auroraforge-audio-slot-catalog/v1',
      categories: AUDIO_SLOT_CATEGORIES.map(describeCategory),
      unsupported: AUDIO_SLOT_UNSUPPORTED.map((entry) => ({ key: entry.key, reason: entry.reason })),
      ringAnnouncer
    };
  }

  // Collision-checked allocation inside one confirmed category. Everything that
  // already holds a slot is treated as occupied: loose ids in the category's
  // custom packages, the MusicList rows for music, and caller-supplied slots.
  function allocateAudioSlots(payload) {
    const request = payload && typeof payload === 'object' ? payload : {};
    const key = String(request.category || '').trim();
    const category = AUDIO_SLOT_CATEGORY_BY_KEY.get(key);
    if (!category) {
      const unsupported = AUDIO_SLOT_UNSUPPORTED.find((entry) => entry.key === key);
      if (unsupported) throw new Error(`${key} audio slots are not registered: ${unsupported.reason}`);
      throw new Error(`Unknown audio slot category "${key || '(none)'}".`);
    }
    const count = request.count === undefined ? 1 : Number(request.count);
    if (!Number.isInteger(count) || count < 1 || count > category.slotCount) {
      throw new Error(`count must be an integer from 1 to ${category.slotCount}.`);
    }
    const upper = category.slotBase + category.slotCount;
    const { taken, sources } = occupiedAudioSlots(category);
    for (const explicit of Array.isArray(request.takenSlots) ? request.takenSlots : []) {
      const value = Number(explicit);
      if (!Number.isInteger(value)) throw new Error(`takenSlots entries must be integers; saw ${explicit}`);
      taken.add(value);
    }

    const conflicts = [];
    const slots = [];
    if (Array.isArray(request.requestedSlots) && request.requestedSlots.length) {
      for (const entry of request.requestedSlots) {
        const value = Number(entry);
        if (!Number.isInteger(value)) conflicts.push({ slot: entry, reason: 'not an integer' });
        else if (value < category.slotBase || value >= upper) conflicts.push({ slot: value, reason: `outside ${category.slotBase}..${upper - 1}` });
        else if (slots.includes(value)) conflicts.push({ slot: value, reason: 'requested twice' });
        else if (taken.has(value)) conflicts.push({ slot: value, reason: 'already allocated' });
        else slots.push(value);
      }
      if (conflicts.length) {
        return { ok: false, schema: 'auroraforge-audio-slot-allocation/v1', category: describeCategory(category), conflicts, sources };
      }
    } else {
      for (let slot = category.slotBase; slot < upper && slots.length < count; slot += 1) {
        if (!taken.has(slot)) slots.push(slot);
      }
      if (slots.length < count) {
        return {
          ok: false,
          schema: 'auroraforge-audio-slot-allocation/v1',
          category: describeCategory(category),
          exhausted: true,
          requested: count,
          conflicts: [{ slot: null, reason: `only ${slots.length} free slot(s) remain in ${category.key}` }],
          sources
        };
      }
    }
    const allocated = slots.map((slot) => ({ slot, label: `${category.slotLabel} ${slot}`, wwiseIds: wwiseIdsForSlot(category, slot) }));
    for (const entry of allocated) taken.add(entry.slot);
    return {
      ok: true,
      schema: 'auroraforge-audio-slot-allocation/v1',
      category: describeCategory(category),
      requested: slots.length,
      slots: allocated,
      free: freeSlotCount(category, taken),
      occupied: taken.size,
      sources
    };
  }

  // ------------------------------------------------- ring-announcer choices

  function ringAnnouncerLocation() {
    let root = '';
    try { root = modsGoHereProvider() || ''; } catch (_error) { root = ''; }
    if (!root) return { modsGoHere: '', source: '', target: '', sdbPath: '', hasSource: false, hasSdb: false };
    const modsGoHere = path.resolve(root);
    const target = path.join(modsGoHere, 'Audio', 'RingAnnouncer.jsfb');
    const config = readConfig();
    const gameCopy = config.gameFolder ? path.join(config.gameFolder, 'Audio', 'RingAnnouncer.jsfb') : '';
    let source = '';
    if (fs.existsSync(target)) source = target;
    else if (gameCopy && fs.existsSync(gameCopy)) source = gameCopy;
    const sdbPath = path.join(modsGoHere, 'Sdb', 'ENG.sdb');
    return {
      modsGoHere,
      source,
      target,
      sdbPath,
      hasSource: Boolean(source),
      hasSdb: fs.existsSync(sdbPath)
    };
  }

  function ringAnnouncerPaths() {
    const location = ringAnnouncerLocation();
    if (!location.modsGoHere) throw new Error('Choose the shared ModsGoHere folder before registering a ring-announcer choice.');
    if (!location.hasSource) {
      throw new Error(`Audio/RingAnnouncer.jsfb is missing. Provision the current game's table at ${location.target}.`);
    }
    if (!location.hasSdb) {
      throw new Error(`The shared English SDB is missing. Add a valid file at ${location.sdbPath} before registering a ring-announcer name.`);
    }
    return location;
  }

  function requireTool(name) {
    const file = toolPath(name);
    if (!fs.existsSync(file)) throw new Error(`Audio tools are missing from this build: ${name}`);
    return require(file);
  }

  // Registers one selectable ring-announcer choice: allocates a free ENG.sdb
  // name id (or reuses the id that already holds this exact name), appends one
  // row to Audio/RingAnnouncer.jsfb, then reopens both files before returning.
  // Nothing is written when dryRun is set or when the reopen check fails.
  function registerRingAnnouncerChoice(payload) {
    const request = payload && typeof payload === 'object' ? payload : {};
    const name = typeof request.name === 'string' ? request.name.trim() : '';
    if (!name) throw new Error('Supply the ring-announcer choice name to register.');
    if (name.includes('\0')) throw new Error('The ring-announcer choice name must not contain NUL.');
    const paths = ringAnnouncerPaths();
    const { readSdbRecords } = requireTool('sdb-read.js');
    const { appendSdbStrings } = requireTool('append_2k26_sdb_string.js');

    const sdbBuffer = fs.readFileSync(paths.sdbPath);
    const tableBuffer = fs.readFileSync(paths.source);
    const sdbRecords = readSdbRecords(sdbBuffer);
    const table = readRingAnnouncerChoices(tableBuffer);

    let nameId;
    let nameIdRule;
    let nameIdReused = false;
    if (request.sdbId === undefined || request.sdbId === null || request.sdbId === '') {
      const allocated = allocateNameId(sdbRecords, name);
      nameId = allocated.id;
      nameIdRule = allocated.rule;
      nameIdReused = allocated.reused;
    } else {
      const explicit = Number(request.sdbId);
      if (!Number.isSafeInteger(explicit) || explicit < 1 || explicit > 0xffffffff) throw new Error('sdbId must be a nonzero 32-bit integer.');
      const hit = sdbRecords.find((record) => record.id === explicit);
      if (hit && hit.text !== name) {
        return {
          ok: false,
          conflict: true,
          schema: 'auroraforge-ring-announcer-choice/v1',
          message: `ENG.sdb id ${explicit} already holds "${hit.text}".`,
          sdbId: explicit,
          existingText: hit.text,
          table: paths.source
        };
      }
      nameId = explicit;
      nameIdRule = 'explicit';
      nameIdReused = Boolean(hit);
    }

    const explicitChoice = request.choiceIndex !== undefined && request.choiceIndex !== null && request.choiceIndex !== '';
    const sameRow = table.records.find((record) => record.sdbId === nameId);
    if (sameRow && (!explicitChoice || Number(request.choiceIndex) === sameRow.choiceIndex)) {
      // The name is already registered against this table row; nothing to do.
      return {
        ok: true,
        unchanged: true,
        schema: 'auroraforge-ring-announcer-choice/v1',
        name,
        sdbId: nameId,
        nameIdRule,
        nameIdReused,
        choiceIndex: sameRow.choiceIndex,
        table: { path: paths.source, target: paths.target, rows: table.count },
        sdb: { path: paths.sdbPath, records: sdbRecords.length },
        limits: ['structural registration only', 'sound content and in-game visibility unverified']
      };
    }
    if (sameRow) {
      return {
        ok: false,
        conflict: true,
        schema: 'auroraforge-ring-announcer-choice/v1',
        message: `ENG.sdb id ${nameId} ("${name}") is already registered as choice index ${sameRow.choiceIndex}.`,
        sdbId: nameId,
        choiceIndex: Number(request.choiceIndex),
        existingChoiceIndex: sameRow.choiceIndex,
        table: paths.source
      };
    }

    let choiceIndex;
    if (!explicitChoice) {
      choiceIndex = table.records.reduce((max, record) => Math.max(max, record.choiceIndex), -1) + 1;
      if (choiceIndex > 255) throw new Error('No free ring-announcer choice index remains in this table.');
    } else {
      choiceIndex = Number(request.choiceIndex);
      if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex > 255) throw new Error('choiceIndex must be an integer from 0 to 255.');
      const clash = table.records.find((record) => record.choiceIndex === choiceIndex);
      if (clash) {
        return {
          ok: false,
          conflict: true,
          schema: 'auroraforge-ring-announcer-choice/v1',
          message: `Ring-announcer choice index ${choiceIndex} is already used by ENG.sdb id ${clash.sdbId}.`,
          conflictingRow: { sdbId: clash.sdbId, choiceIndex: clash.choiceIndex },
          table: paths.source
        };
      }
    }

    const nextTable = appendRingAnnouncerChoice(tableBuffer, { sdbId: nameId, choiceIndex });
    const nextSdb = nameIdReused ? sdbBuffer : appendSdbStrings(sdbBuffer, [{ id: nameId, text: name }]).buffer;

    const reopenedTable = readRingAnnouncerChoices(nextTable);
    const reopenedSdb = readSdbRecords(nextSdb);
    const reopenedSdbById = new Map(reopenedSdb.map((record) => [record.id, record.text]));
    const lastRow = reopenedTable.records[reopenedTable.records.length - 1];
    const checks = {
      rowAppended: reopenedTable.count === table.count + 1,
      stockRowsUnchanged: table.records.every((record, index) => reopenedTable.records[index].sdbId === record.sdbId && reopenedTable.records[index].choiceIndex === record.choiceIndex),
      newRow: Boolean(lastRow) && lastRow.sdbId === nameId && lastRow.choiceIndex === choiceIndex,
      nameReadable: reopenedSdbById.get(nameId) === name,
      nameIdsUnique: reopenedSdbById.size === reopenedSdb.length,
      existingNamesUnchanged: sdbRecords.every((record) => reopenedSdbById.get(record.id) === record.text)
    };
    const failed = Object.keys(checks).filter((key) => !checks[key]);
    if (failed.length) throw new Error(`Ring-announcer registration failed its reopen check: ${failed.join(', ')}`);

    const summary = {
      schema: 'auroraforge-ring-announcer-choice/v1',
      name,
      sdbId: nameId,
      nameIdRule,
      nameIdReused,
      choiceIndex,
      rowsBefore: table.count,
      rowsAfter: reopenedTable.count,
      sdbRecordsBefore: sdbRecords.length,
      sdbRecordsAfter: reopenedSdb.length,
      table: { path: paths.source, target: paths.target, writesToWorkspaceCopy: paths.source !== paths.target },
      sdb: { path: paths.sdbPath },
      checks,
      limits: [
        'structural registration only',
        'announcer sound content and Wwise event binding are not created',
        'in-game visibility and playback are unverified'
      ]
    };

    if (request.dryRun) {
      return { ok: true, dryRun: true, unchanged: false, ...summary };
    }

    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 15);
    const written = [];
    for (const entry of [{ file: paths.target, buffer: nextTable }, { file: paths.sdbPath, buffer: nextSdb }]) {
      fs.mkdirSync(path.dirname(entry.file), { recursive: true });
      let backup = null;
      if (fs.existsSync(entry.file)) {
        backup = `${entry.file}.${stamp}.before-ring-announcer.bak`;
        fs.copyFileSync(entry.file, backup);
      }
      const staging = `${entry.file}.${stamp}.tmp`;
      fs.writeFileSync(staging, entry.buffer);
      fs.renameSync(staging, entry.file);
      written.push({
        path: entry.file,
        backup,
        bytes: entry.buffer.length,
        sha256: crypto.createHash('sha256').update(entry.buffer).digest('hex')
      });
    }
    return { ok: true, dryRun: false, unchanged: false, ...summary, written };
  }

  return {
    getDefaults,
    saveConfig,
    newMusicList,
    listMusic,
    renameTrack,
    editTrack,
    addFiles,
    encodeWem,
    build,
    inspectPackage,
    importExistingPackage,
    inspectAudioQuery,
    inspectEventNames,
    inspectAudioLayout,
    getAudioSlotCatalog,
    allocateAudioSlots,
    registerRingAnnouncerChoice
  };
}

module.exports = {
  createAudioStudioService,
  MIN_CUSTOM_MUSIC_ID,
  AUDIO_SLOT_CATEGORIES,
  AUDIO_SLOT_UNSUPPORTED,
  fnv1a32,
  readRingAnnouncerChoices,
  appendRingAnnouncerChoice,
  allocateNameId
};
