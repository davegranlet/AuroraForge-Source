'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const { createGameSaveService } = require('./gamesave-service');

const AURORA = path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'aurora-formats');
const gamesave = require(path.join(AURORA, 'gamesave'));

const KEY_HEX = '11'.repeat(32);
const KEY = Buffer.from(KEY_HEX, 'hex');

function scratch() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-gamesave-test-'));
}

function writeSave(file) {
  const buffer = gamesave.encode({
    displayName: 'slot 01',
    header: { slotId: 1, typeId: 26, uniqueId: 7 },
    members: [
      { id: 1, body: Buffer.from(JSON.stringify({ shows: [{ id: 5 }], count: 1 })) },
      { id: 2, body: Buffer.from([0xde, 0xad, 0xbe, 0xef]) },
    ],
  }, { key: KEY, compress: (input) => zlib.deflateSync(input) });
  fs.writeFileSync(file, buffer);
}

function service(options = {}) {
  const userDataPath = options.userDataPath || scratch();
  return createGameSaveService({
    userDataPath,
    helperPath: () => '',
    oodlePath: () => '',
    decompress: options.decompress || ((payload) => zlib.inflateSync(payload)),
    compress: options.compress || ((payload) => zlib.deflateSync(payload)),
  });
}

test('stores, reports and clears a user-provided key', () => {
  const svc = service();
  assert.deepEqual(svc.keyStatus(), { present: false });
  assert.throws(() => svc.loadKey(), /No save key/);

  assert.throws(() => svc.storeKey('abc'), /64 hexadecimal/);
  const stored = svc.storeKey(KEY_HEX.toUpperCase());
  assert.equal(stored.ok, true);
  assert.equal(stored.bytes, 32);
  assert.deepEqual(svc.loadKey(), KEY);
  assert.equal(svc.keyStatus().present, true);

  svc.clearKey();
  assert.equal(svc.keyStatus().present, false);
});

test('accepts alternate key formatting but not wrong lengths', () => {
  const svc = service();
  const spaced = KEY_HEX.replace(/(..)/g, '$1 ').trim();
  assert.deepEqual(svc.normalizeKey(spaced), KEY);
  assert.deepEqual(svc.normalizeKey(`0x${KEY_HEX}`), KEY);
  assert.throws(() => svc.normalizeKey('11'.repeat(31)), /64 hexadecimal/);
});

test('inspects a save header without a key', () => {
  const directory = scratch();
  const file = path.join(directory, 'SaveData');
  writeSave(file);
  const info = service().inspect(file);
  assert.equal(info.header.displayName, 'slot 01');
  assert.equal(info.header.slotId, 1);
  assert.equal(info.encrypted, true);
});

test('opens a save with the stored key and decodes JSON members', () => {
  const directory = scratch();
  const file = path.join(directory, 'SaveData');
  writeSave(file);
  const svc = service({ userDataPath: directory });
  svc.storeKey(KEY_HEX);
  const result = svc.open(file);
  assert.equal(result.ok, true);
  assert.equal(result.members.length, 2);
  assert.deepEqual(result.members[0].json, { shows: [{ id: 5 }], count: 1 });
  assert.equal(result.members[1].preview, 'deadbeef');
});

test('saves edited JSON members to a verified new copy and preserves binary members', () => {
  const directory = scratch();
  const file = path.join(directory, 'SaveData');
  const output = path.join(directory, 'SaveData_aurora');
  writeSave(file);
  const original = fs.readFileSync(file);
  const svc = service({ userDataPath: directory });
  svc.storeKey(KEY_HEX);

  const result = svc.saveCopy(file, output, [{ index: 0, json: { shows: [{ id: 7 }], count: 2 } }]);
  assert.equal(result.ok, true);
  assert.equal(result.verified, true);
  assert.deepEqual(fs.readFileSync(file), original, 'input save remains byte-identical');
  const reopened = svc.open(output);
  assert.deepEqual(reopened.members[0].json, { shows: [{ id: 7 }], count: 2 });
  assert.equal(reopened.members[1].preview, 'deadbeef', 'unmodified binary member survives the rewrite');
});

test('Save As refuses the original path, existing destinations, invalid JSON and binary member edits', () => {
  const directory = scratch();
  const file = path.join(directory, 'SaveData');
  const output = path.join(directory, 'existing-copy');
  writeSave(file);
  fs.writeFileSync(output, 'keep');
  const svc = service({ userDataPath: directory });
  svc.storeKey(KEY_HEX);
  assert.throws(() => svc.saveCopy(file, file, [{ index: 0, json: {} }]), /different path/);
  assert.throws(() => svc.saveCopy(file, output, [{ index: 0, json: {} }]), /already exists/);
  assert.throws(() => svc.saveCopy(file, path.join(directory, 'invalid-json'), [{ index: 0, json: '{' }]), /invalid JSON/);
  assert.throws(() => svc.saveCopy(file, path.join(directory, 'binary-edit'), [{ index: 1, json: {} }]), /not a readable JSON member/);
  assert.equal(fs.readFileSync(output, 'utf8'), 'keep');
});

test('refuses Save As when member IDs are duplicated', () => {
  const directory = scratch();
  const file = path.join(directory, 'SaveData');
  const output = path.join(directory, 'SaveData_aurora');
  const duplicateIds = gamesave.encode({
    displayName: 'duplicate IDs',
    header: { slotId: 1, typeId: 26, uniqueId: 8 },
    members: [
      { id: 1, body: Buffer.from('{"a":1}') },
      { id: 1, body: Buffer.from('{"b":2}') },
    ],
  }, { key: KEY, compress: (input) => zlib.deflateSync(input) });
  fs.writeFileSync(file, duplicateIds);
  const svc = service({ userDataPath: directory });
  svc.storeKey(KEY_HEX);
  assert.throws(() => svc.saveCopy(file, output, [{ index: 0, json: { a: 3 } }]), /duplicate member IDs/);
  assert.equal(fs.existsSync(output), false);
});

test('refuses to open without a key and rejects an empty file', () => {
  const directory = scratch();
  const file = path.join(directory, 'SaveData');
  writeSave(file);
  assert.throws(() => service({ userDataPath: directory }).open(file), /No save key/);

  const empty = path.join(directory, 'empty');
  fs.writeFileSync(empty, '');
  assert.throws(() => service().inspect(empty), /empty/);
});

test('surfaces a decompression failure with a clear message', () => {
  const directory = scratch();
  const file = path.join(directory, 'SaveData');
  writeSave(file);
  const svc = service({
    userDataPath: directory,
    decompress: () => { throw new Error('Oodle helper failed: synthetic'); },
  });
  svc.storeKey(KEY_HEX);
  assert.throws(() => svc.open(file), /Oodle helper failed/);
});

// Builds a DLL-like buffer whose key is emitted the same way the compiler emits
// it in WGE_SaveData.dll: 32 x `mov byte ptr [rsp+disp], imm8`.
function syntheticDll(key, decoy) {
  const parts = [Buffer.from([0x90, 0x90])];
  for (let index = 0; index < decoy.length; index += 1) {
    parts.push(Buffer.from([0xC6, 0x44, 0x24, 0x80 + index, decoy[index]]));
  }
  parts.push(Buffer.from([0x90, 0xC3]));
  for (let index = 0; index < 32; index += 1) {
    parts.push(Buffer.from([0xC6, 0x44, 0x24, index, key[index]]));
  }
  parts.push(Buffer.from([0x90, 0xC3]));
  return Buffer.concat(parts);
}

test('derives the save key from a DLL by authenticating the save', () => {
  const directory = scratch();
  const dll = path.join(directory, 'WGE_SaveData.dll');
  const save = path.join(directory, 'SaveData');
  const decoy = Buffer.alloc(32, 0x5a);
  fs.writeFileSync(dll, syntheticDll(KEY, decoy));
  writeSave(save);

  const svc = service({ userDataPath: directory });
  const result = svc.deriveKeyFromDll(dll, save);
  assert.equal(result.ok, true);
  assert.ok(result.candidates >= 2);
  assert.deepEqual(svc.loadKey(), KEY);
});

test('reports a clear failure when no candidate authenticates the save', () => {
  const directory = scratch();
  const dll = path.join(directory, 'WGE_SaveData.dll');
  const save = path.join(directory, 'SaveData');
  fs.writeFileSync(dll, syntheticDll(Buffer.alloc(32, 0x33), Buffer.alloc(32, 0x44)));
  writeSave(save);

  const svc = service({ userDataPath: directory });
  assert.throws(() => svc.deriveKeyFromDll(dll, save), /none authenticated this save/);
  assert.equal(svc.keyStatus().present, false);
});
