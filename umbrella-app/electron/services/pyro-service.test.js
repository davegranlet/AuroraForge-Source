'use strict';

// Pyro service tests. Fixtures are built here byte by byte so the test needs no
// game data; the layout mirrors the real files (see the header of pyro-service.js).
// When a real Particle/Superstar payload happens to exist in the local extract,
// the same assertions also run against it.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { createPyroService, fnv1a64, readSlots } = require('./pyro-service');

function buildSlotFile(entries) {
  // entries: [{ slotId: number|null, hash: '16 hex chars' }]
  const count = entries.length;
  let cursor = 4;
  const rootVtableAt = cursor; cursor += 6;
  const rootAt = cursor; cursor += 8;
  const vectorAt = cursor; cursor += 4 + count * 4;

  const entryVtableAt = [];
  const entryAt = [];
  const entrySize = [];
  for (const entry of entries) {
    entryVtableAt.push(cursor); cursor += 12;
    entryAt.push(cursor);
    const size = entry.slotId === null ? 8 : 12;
    entrySize.push(size);
    cursor += size;
  }
  const detailVtableAt = [];
  const detailAt = [];
  for (let i = 0; i < count; i += 1) {
    detailVtableAt.push(cursor); cursor += 20;
    detailAt.push(cursor); cursor += 20;
  }

  const buffer = Buffer.alloc(cursor);
  buffer.writeUInt32LE(rootAt, 0);

  // root vtable + table
  buffer.writeUInt16LE(6, rootVtableAt);
  buffer.writeUInt16LE(8, rootVtableAt + 2);
  buffer.writeUInt16LE(4, rootVtableAt + 4);
  buffer.writeInt32LE(rootAt - rootVtableAt, rootAt);
  buffer.writeUInt32LE(vectorAt - (rootAt + 4), rootAt + 4);

  // vector of entries
  buffer.writeUInt32LE(count, vectorAt);
  entries.forEach((entry, index) => {
    const slot = vectorAt + 4 + index * 4;
    buffer.writeUInt32LE(entryAt[index] - slot, slot);
  });

  entries.forEach((entry, index) => {
    const vtable = entryVtableAt[index];
    const table = entryAt[index];
    const f3Rel = entry.slotId === null ? 4 : 8;
    buffer.writeUInt16LE(12, vtable);
    buffer.writeUInt16LE(entrySize[index], vtable + 2);
    // vtable slot n holds field id n: f0 at +4, f1 at +6, f2 at +8, f3 at +10.
    buffer.writeUInt16LE(0, vtable + 4); // f0 absent
    buffer.writeUInt16LE(entry.slotId === null ? 0 : 4, vtable + 6); // f1 slot id
    buffer.writeUInt16LE(0, vtable + 8); // f2 absent
    buffer.writeUInt16LE(f3Rel, vtable + 10); // f3 detail table
    buffer.writeInt32LE(table - vtable, table);
    if (entry.slotId !== null) buffer.writeUInt32LE(entry.slotId, table + 4);
    buffer.writeUInt32LE(detailAt[index] - (table + f3Rel), table + f3Rel);

    const detailVtable = detailVtableAt[index];
    const detail = detailAt[index];
    buffer.writeUInt16LE(20, detailVtable);
    buffer.writeUInt16LE(20, detailVtable + 2);
    buffer.writeUInt16LE(12, detailVtable + 4); // f0 pkfx u64
    buffer.writeUInt16LE(0, detailVtable + 6); // f1 absent
    buffer.writeUInt16LE(4, detailVtable + 8); // f2 u32
    buffer.writeUInt16LE(0, detailVtable + 10); // f3 absent
    buffer.writeUInt16LE(0, detailVtable + 12); // f4 absent
    buffer.writeUInt16LE(0, detailVtable + 14); // f5 absent
    buffer.writeUInt16LE(0, detailVtable + 16); // f6 absent
    buffer.writeUInt16LE(8, detailVtable + 18); // f7 u32
    buffer.writeInt32LE(detail - detailVtable, detail);
    buffer.writeUInt32LE(12, detail + 4);
    buffer.writeUInt32LE(16, detail + 8);
    buffer.writeBigUInt64LE(BigInt(`0x${entry.hash}`), detail + 12);
  });

  return buffer;
}

const FIRE = fnv1a64('Particle/Popcorn/Game/Particles/Superstar/0106/vfx_106_Fire01.pkfx');
const SMOKE = fnv1a64('Particle/Popcorn/Game/Particles/Superstar/0102/HHH_smk.pkfx');
const LASER = 'c41e4babcf853728';

function makeService(overrides = {}) {
  return createPyroService({
    isGameRunning: () => false,
    getGameRoot: () => 'C:\\SteamLibrary\\steamapps\\common\\WWE 2K26',
    ...overrides
  });
}

function workdir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-pyro-'));
  const source = path.join(dir, 'Particle', 'Superstar');
  fs.mkdirSync(source, { recursive: true });
  return { dir, source };
}

test('hash rule matches the two hashes recorded from real 2K26 files', () => {
  assert.equal(fnv1a64('Particle/Popcorn/Game/Particles/lighting/vfx_laser_2.pkfx'), LASER);
  assert.equal(fnv1a64('Particle/Popcorn/Game/Particles/Superstar/0106/vfx_106_Fire01.pkfx'), '905c7d51575ff7aa');
  // Path case and separator must not change the hash.
  assert.equal(fnv1a64('PARTICLE/POPCORN/GAME/PARTICLES/LIGHTING/VFX_LASER_2.PKFX'), LASER);
  assert.equal(fnv1a64('Particle\\Popcorn\\Game\\Particles\\lighting\\vfx_laser_2.pkfx'), LASER);
});

test('the shipped catalogue names the effects found in real slot files', () => {
  const service = makeService();
  const catalogue = service.catalogue();
  assert.equal(catalogue.total, 594);
  assert.ok(catalogue.byName >= 498);
  const byHash = new Map(catalogue.effects.map((effect) => [effect.hash, effect]));
  assert.equal(byHash.get(FIRE).path, 'Particle/Popcorn/Game/Particles/Superstar/0106/vfx_106_Fire01.pkfx');
  assert.equal(byHash.get(SMOKE).path, 'Particle/Popcorn/Game/Particles/Superstar/0102/HHH_smk.pkfx');
});

test('scan reads slot ids and effect references from a slot file', () => {
  const { dir, source } = workdir();
  const file = path.join(source, '0106.jsfb');
  fs.writeFileSync(file, buildSlotFile([
    { slotId: null, hash: SMOKE },
    { slotId: 1, hash: FIRE },
    { slotId: 2, hash: FIRE }
  ]));
  const scan = makeService().scan({ file });
  assert.equal(scan.slotCount, 3);
  assert.deepEqual(scan.entries.map((entry) => entry.slotId), [null, 1, 2]);
  assert.deepEqual(scan.entries.map((entry) => entry.hash), [SMOKE, FIRE, FIRE]);
  assert.equal(scan.entries[1].effect.name, 'vfx_106_Fire01.pkfx');
  assert.equal(scan.unknownEffects, 0);
  assert.equal(scan.sha256.length, 64);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('write changes exactly 8 bytes per slot and reads back', () => {
  const { dir, source } = workdir();
  const file = path.join(source, '0106.jsfb');
  const before = buildSlotFile([{ slotId: 1, hash: FIRE }, { slotId: 2, hash: FIRE }]);
  fs.writeFileSync(file, before);
  const out = path.join(dir, 'out');
  fs.mkdirSync(out);

  const result = makeService().write({ file, folder: out, changes: [{ slotId: 2, hash: LASER }], confirm: true });
  const after = fs.readFileSync(result.written);
  assert.equal(after.length, before.length);
  const differing = [];
  for (let i = 0; i < before.length; i += 1) if (before[i] !== after[i]) differing.push(i);
  assert.equal(differing.length, 8, 'exactly the 8 reference bytes differ');
  assert.deepEqual(readSlots(after).map((slot) => slot.hash), [FIRE, LASER]);
  assert.equal(result.report.verified.sizeUnchanged, true);
  assert.equal(result.report.verified.onlyPlannedBytesChanged, true);
  assert.equal(result.report.verified.readBackMatches, true);
  assert.notEqual(result.report.sha256Before, result.report.sha256After);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('write refuses to overwrite, to write into the game folder, or without confirmation', () => {
  const { dir, source } = workdir();
  const file = path.join(source, '0106.jsfb');
  fs.writeFileSync(file, buildSlotFile([{ slotId: 1, hash: FIRE }]));
  const service = makeService();
  const out = path.join(dir, 'out');
  fs.mkdirSync(out);

  assert.throws(() => service.write({ file, folder: out, changes: [{ slotId: 1, hash: LASER }] }),
    /confirmation/i);
  assert.throws(() => service.write({ file, folder: source, changes: [{ slotId: 1, hash: LASER }], confirm: true }),
    /never overwrites/i);
  assert.throws(() => service.write({
    file,
    folder: path.join('C:\\SteamLibrary\\steamapps\\common\\WWE 2K26', 'mods'),
    changes: [{ slotId: 1, hash: LASER }],
    confirm: true
  }), /inside the game install/i);

  const first = service.write({ file, folder: out, changes: [{ slotId: 1, hash: LASER }], confirm: true });
  assert.ok(fs.existsSync(first.written));
  assert.throws(() => service.write({ file, folder: out, changes: [{ slotId: 1, hash: LASER }], confirm: true }),
    /already there/i);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('refuses unknown effects, unknown slots, empty plans and non-slot files', () => {
  const { dir, source } = workdir();
  const file = path.join(source, '0106.jsfb');
  fs.writeFileSync(file, buildSlotFile([{ slotId: 1, hash: FIRE }]));
  const service = makeService();
  const out = path.join(dir, 'out');
  fs.mkdirSync(out);

  assert.throws(() => service.write({ file, folder: out, changes: [{ slotId: 1, hash: 'ffffffffffffffff' }], confirm: true }),
    /not in the pyro catalogue/i);
  assert.throws(() => service.write({ file, folder: out, changes: [{ slotId: 99, hash: LASER }], confirm: true }),
    /not in this file/i);
  assert.throws(() => service.write({ file, folder: out, changes: [{ slotId: 1, hash: FIRE }], confirm: true }),
    /Nothing would change/i);
  assert.throws(() => service.write({ file, folder: out, changes: [], confirm: true }),
    /Change at least one slot/i);

  const notSlots = path.join(source, 'other.jsfb');
  fs.writeFileSync(notSlots, Buffer.from('this is not a flatbuffer at all, not even close'));
  assert.throws(() => service.scan({ file: notSlots }), /not a character pyro slot list/i);
  assert.throws(() => service.scan({ file: path.join(source, 'missing.jsfb') }), /not there any more/i);

  const wrongName = path.join(dir, 'loose.jsfb');
  fs.writeFileSync(wrongName, buildSlotFile([{ slotId: 1, hash: FIRE }]));
  assert.throws(() => service.scan({ file: wrongName }), /not a character pyro slot list/i);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('write refuses when the game is running', () => {
  const { dir, source } = workdir();
  const file = path.join(source, '0106.jsfb');
  fs.writeFileSync(file, buildSlotFile([{ slotId: 1, hash: FIRE }]));
  const out = path.join(dir, 'out');
  fs.mkdirSync(out);
  const service = makeService({ isGameRunning: () => true });
  assert.throws(() => service.write({ file, folder: out, changes: [{ slotId: 1, hash: LASER }], confirm: true }),
    /Close WWE 2K26/i);
  fs.rmSync(dir, { recursive: true, force: true });
});

// Real payload check: only runs where the local extract still exists, because the
// repository deliberately does not carry game files.
const REAL = path.join('C:\\nt100-codebasemain', 'animation', 'workflows', 'wwe2k26-particle-map-20261104',
  'installed-cak-particle-payloads-v2', 'bakedfile01', 'Particle', 'Superstar', '0106.jsfb');

test('reads a real Particle/Superstar payload when one is available', { skip: !fs.existsSync(REAL) }, () => {
  const scan = makeService().scan({ file: REAL });
  assert.equal(scan.slotCount, 18);
  assert.ok(scan.entries.every((entry) => entry.hash.length === 16));
  assert.equal(scan.entries[1].hash, '905c7d51575ff7aa');
  assert.equal(scan.entries[1].effect.name, 'vfx_106_Fire01.pkfx');
  assert.equal(scan.unknownEffects, 0);
});

// ------------------------------------------------------------------ usable flow
// A tiny BC3 texture with orange endpoints, so the colour path runs without game data.
function tinyDds() {
  const header = Buffer.alloc(128);
  header.write('DDS ', 0, 'latin1');
  header.writeUInt32LE(124, 4);
  header.writeUInt32LE(0x00081007, 8);
  header.writeUInt32LE(8, 12);
  header.writeUInt32LE(8, 16);
  header.writeUInt32LE(32, 20);
  header.writeUInt32LE(1, 28);
  header.writeUInt32LE(32, 76);
  header.writeUInt32LE(4, 80);
  header.write('DXT5', 84, 'latin1');
  header.writeUInt32LE(0x00401008, 108);
  const data = Buffer.alloc(6 * 16);
  for (let block = 0; block < 6; block += 1) {
    const at = block * 16;
    data.writeUInt16LE(0xf800, at);
    data.writeUInt16LE(0xfc00, at + 2);
    data.writeUInt32LE(0xe4e4e4e4, at + 4);
    data.writeUInt8(200, at + 8);
    data.writeUInt8(60, at + 9);
    data.writeUInt32LE(0x12345678, at + 10);
    data.writeUInt16LE(0x9abc, at + 14);
  }
  return Buffer.concat([header, data]);
}

function colourWorkspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-pyro-colour-'));
  const mods = path.join(dir, 'ModsGoHere');
  const source = path.join(mods, 'Particle', 'Superstar');
  fs.mkdirSync(source, { recursive: true });
  fs.writeFileSync(path.join(source, '0106.jsfb'), buildSlotFile([{ slotId: null, hash: SMOKE }, { slotId: 1, hash: FIRE }]));

  const cache = path.join(dir, 'cache');
  const pkfxRel = 'Particle/Popcorn/Game/Particles/Superstar/0106/vfx_106_Fire01.pkfx';
  const pkfx = Buffer.concat([
    Buffer.from([0x11, 0x0b, 0x00, 0xca, 0x02, 0x13, 0x07, 0x01, 0x00, 0x61, 0x00, 0x00]),
    Buffer.from('CParticleEffect', 'latin1'),
    Buffer.from('Diffuse.DiffuseMap;Textures/FX/pyro/fire/flame_long.png', 'latin1')
  ]);
  fs.mkdirSync(path.dirname(path.join(cache, ...pkfxRel.split('/'))), { recursive: true });
  fs.writeFileSync(path.join(cache, ...pkfxRel.split('/')), pkfx);
  const ddsRel = 'Particle/Popcorn/Game/Textures/FX/pyro/fire/flame_long.dds';
  fs.mkdirSync(path.dirname(path.join(cache, ...ddsRel.split('/'))), { recursive: true });
  fs.writeFileSync(path.join(cache, ...ddsRel.split('/')), tinyDds());

  const service = makeService({
    modsGoHereProvider: () => mods,
    backupsRootProvider: () => path.join(dir, 'backups'),
    cacheRoot: cache,
    colourToolPath: path.join(__dirname, '..', '..', 'app', 'tools', 'entry-studio', 'tools', 'pyro-colour.js'),
    fetchGameFiles: () => { throw new Error('the fixture is already cached'); }
  });
  return { dir, mods, source, cache, ddsRel, service };
}

test('characters lists the slot files already in the mods folder', () => {
  const { dir, service } = colourWorkspace();
  const listing = service.characters();
  assert.equal(listing.present, true);
  assert.equal(listing.count, 1);
  assert.equal(listing.characters[0].id, '0106');
  assert.equal(listing.characters[0].slots, 2);
  assert.equal(listing.characters[0].known, 2);
  assert.equal(listing.characters[0].error, '');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('effectColours finds the effect texture and gives a preview', () => {
  const { dir, service } = colourWorkspace();
  const listing = service.effectColours({ file: path.join(dir, 'ModsGoHere', 'Particle', 'Superstar', '0106.jsfb'), index: 1 });
  assert.equal(listing.effect.hash, FIRE);
  assert.equal(listing.colour.length, 1);
  assert.equal(listing.colour[0].name, 'flame_long.dds');
  assert.equal(listing.colour[0].format, 'DXT5');
  assert.equal(listing.colour[0].tintable, true);
  assert.match(listing.colour[0].preview, /^data:image\/png;base64,/);
  assert.equal(listing.writable, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('recolourEffect writes the texture into ModsGoHere and backs up a replacement', () => {
  const { dir, mods, cache, ddsRel, service } = colourWorkspace();
  const file = path.join(mods, 'Particle', 'Superstar', '0106.jsfb');
  const sourceBefore = fs.readFileSync(path.join(cache, ...ddsRel.split('/')));
  const first = service.recolourEffect({ file, index: 1, hue: 220, saturation: 1, strength: 1 });
  assert.equal(first.written.length, 1);
  const target = path.join(mods, ...ddsRel.split('/'));
  assert.ok(fs.existsSync(target));
  const written = fs.readFileSync(target);
  assert.equal(written.length, sourceBefore.length);
  assert.ok(written.subarray(0, 128).equals(sourceBefore.subarray(0, 128)));
  assert.ok(!written.equals(sourceBefore), 'the colour endpoints must change');
  assert.deepEqual(fs.readFileSync(path.join(cache, ...ddsRel.split('/'))), sourceBefore, 'the cached game copy is never modified');
  assert.equal(first.written[0].backup, '', 'a new workspace file needs no backup');

  const second = service.recolourEffect({ file, index: 1, hue: 40, saturation: 1, strength: 1 });
  assert.ok(second.written[0].backup && fs.existsSync(second.written[0].backup), 'replacing the workspace texture keeps a backup');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('writeIntoWorkspace replaces the character file with a backup and verifies it', () => {
  const { dir, mods, service } = colourWorkspace();
  const file = path.join(mods, 'Particle', 'Superstar', '0106.jsfb');
  const before = fs.readFileSync(file);
  const result = service.writeIntoWorkspace({ file, changes: [{ slotId: 1, hash: LASER }], confirm: true });
  assert.equal(result.written, file);
  assert.ok(result.backup && fs.existsSync(result.backup));
  assert.ok(fs.readFileSync(result.backup).equals(before));
  assert.deepEqual(readSlots(fs.readFileSync(file)).map((slot) => slot.hash), [SMOKE, LASER]);
  assert.equal(result.report.verified.readBackMatches, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('headerless game textures are reconstructed from the recorded DDS header', () => {
  const { dir, mods, cache, ddsRel, service } = colourWorkspace();
  const colourTool = require(path.join(__dirname, '..', '..', 'app', 'tools', 'entry-studio', 'tools', 'pyro-colour.js'));
  const full = tinyDds();
  const texRel = ddsRel.replace(/\.dds$/i, '.tex');
  const header = full.subarray(0, 128);
  fs.writeFileSync(path.join(cache, ...texRel.split('/')), full.subarray(128));
  fs.rmSync(path.join(cache, ...ddsRel.split('/')), { force: true });
  const catalog = path.join(dir, 'cak-texture-headers.json');
  fs.writeFileSync(catalog, JSON.stringify({
    schemaVersion: 1,
    headers: [header.toString('base64')],
    entries: { [colourTool.fnv1a64(texRel)]: 0 }
  }));

  const withHeaders = makeService({
    modsGoHereProvider: () => mods,
    backupsRootProvider: () => path.join(dir, 'backups'),
    cacheRoot: cache,
    textureHeadersPath: catalog,
    colourToolPath: path.join(__dirname, '..', '..', 'app', 'tools', 'entry-studio', 'tools', 'pyro-colour.js'),
    fetchGameFiles: () => { throw new Error('the fixture is already cached'); }
  });

  const file = path.join(mods, 'Particle', 'Superstar', '0106.jsfb');
  const listing = withHeaders.effectColours({ file, index: 1 });
  assert.equal(listing.colour[0].tintable, true);
  assert.equal(listing.colour[0].format, 'DXT5');
  assert.match(listing.colour[0].preview, /^data:image\/png;base64,/);

  const result = withHeaders.recolourEffect({ file, index: 1, hue: 220, saturation: 1, strength: 1 });
  const written = fs.readFileSync(path.join(mods, ...ddsRel.split('/')));
  assert.ok(written.subarray(0, 4).toString('latin1') === 'DDS ');
  assert.ok(written.subarray(0, 128).equals(header));
  assert.equal(written.length, full.length);
  assert.ok(result.written[0].backup === '');
  fs.rmSync(dir, { recursive: true, force: true });
});
