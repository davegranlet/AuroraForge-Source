'use strict';
// Aurora Forge — pack/folder open+save service tests (clean-room).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const tcaw = require('../src/tcaw.js');
const model = require('../src/attire-model.js');
const service = require('../src/pack-service.js');
const fx = require('./helpers/make-fixture.js');

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function makePack(dir, name, overrides = {}) {
  const spec = {
    slotId: 3000,
    cawType: 1,
    uniqueId: 7,
    displayName: 'W23 TEST',
    nonce: fx.makeNonce(),
    members: fx.sampleMembers(fx.sampleAttireJson()),
    ...overrides,
  };
  return fx.writePack(path.join(dir, name), spec);
}

function makeFolder(dir, base, { slotJson, attireJson, metaJson }) {
  fs.writeFileSync(path.join(dir, base + '.json'), slotJson);
  fs.writeFileSync(path.join(dir, base + '.attire.json'), attireJson);
  if (metaJson !== undefined) fs.writeFileSync(path.join(dir, base + '.meta.json'), metaJson);
}

test('openPack applies header precedence and keeps members', () => {
  const dir = fx.tmpDir('tcaw-service-');
  const built = makePack(dir, 'pack.tcaw');
  const pack = service.openPack(built.file);
  assert.equal(pack.kind, 'tcaw');
  assert.equal(pack.cawType, 1);
  assert.equal(pack.slotId, 3000);
  assert.equal(pack.uniqueId, 7);
  assert.equal(pack.displayName, 'W23 TEST');
  assert.equal(pack.members.size, 8);
  assert.equal(pack.attire.attires.length, 2);
  assert.equal(pack.attire.attires[0].layers.length, 2);
});

test('openPack falls back to document values when header values are zero', () => {
  const dir = fx.tmpDir('tcaw-service-zero-');
  const attire = model.openDocument(fx.sampleAttireJson());
  attire.cawType = 4;
  attire.cawSlotId = 9;
  const built = makePack(dir, 'zero.tcaw', {
    slotId: 0,
    cawType: 0,
    displayName: '',
    members: fx.sampleMembers(model.serializeDocument(attire)),
  });
  const pack = service.openPack(built.file);
  assert.equal(pack.cawType, 4);
  assert.equal(pack.slotId, 9);
  assert.equal(pack.displayName, 'zero', 'empty header display name falls back to the file name');
});

test('openPack refuses a pack without an AttireJson member', () => {
  const dir = fx.tmpDir('tcaw-service-noattire-');
  const built = makePack(dir, 'noattire.tcaw', {
    members: [
      { id: 1, payload: Buffer.from('{}', 'utf8') },
      { id: 4, payload: Buffer.from('body', 'utf8') },
    ],
  });
  assert.throws(() => service.openPack(built.file), (err) => err.code === 'MISSING_ATTIRE_MEMBER');
});

test('openFolder reads the attire JSON and applies meta/filename precedence', () => {
  const dir = fx.tmpDir('tcaw-folder-');
  const slotJson = JSON.stringify({
    'name:object': { '3007808898:object': { 'Array:int8[]': [87, 50, 51, 0] } },
  });
  const attireJson = model.serializeDocument(model.openDocument(fx.sampleAttireJson()));
  makeFolder(dir, 'CAWSlot123', {
    slotJson,
    attireJson,
    metaJson: JSON.stringify({ cawType: 6, cawSlotId: 12 }),
  });
  const pack = service.openFolder(dir);
  assert.equal(pack.kind, 'folder');
  assert.equal(pack.displayName, 'W23');
  assert.equal(pack.cawType, 6, 'meta.json wins');
  assert.equal(pack.slotId, 12, 'meta.json wins');
  assert.equal(pack.attirePath, path.join(dir, 'CAWSlot123.attire.json'));
});

test('openFolder falls back to the filename number and then the document', () => {
  const dir = fx.tmpDir('tcaw-folder-fallback-');
  const attire = model.openDocument(fx.sampleAttireJson());
  attire.cawType = 8;
  attire.cawSlotId = 3;
  const attireJson = model.serializeDocument(attire);
  makeFolder(dir, 'CAWSlot42', { slotJson: '{}', attireJson, metaJson: JSON.stringify({ cawType: 0, cawSlotId: 0 }) });
  const pack = service.openFolder(dir);
  assert.equal(pack.cawType, 8, 'zero meta cawType falls back to the document');
  assert.equal(pack.slotId, 42, 'zero meta cawSlotId falls back to the filename number');
  assert.equal(pack.displayName, 'CAWSlot42');
});

test('openFolder refuses a missing attire JSON', () => {
  const dir = fx.tmpDir('tcaw-folder-missing-');
  fs.writeFileSync(path.join(dir, 'CAWSlot1.json'), '{}');
  assert.throws(() => service.openFolder(dir), (err) => err.code === 'MISSING_ATTIRE_JSON');
});

test('savePack on .tcaw replaces only member 3 and preserves the other members', () => {
  const dir = fx.tmpDir('tcaw-save-');
  const built = makePack(dir, 'in.tcaw');
  const pack = service.openPack(built.file);
  const out = path.join(dir, 'out.tcaw');
  const info = service.savePack(pack, { outPath: out });
  assert.equal(info.path, out);
  assert.equal(fs.existsSync(built.file), true, 'input is not overwritten');
  assert.equal(fs.existsSync(out + '.tmp'), false, 'temporary file left behind');

  const input = tcaw.readPack(built.file);
  const output = tcaw.readPack(out);
  assert.notEqual(Buffer.from(input.nonce).toString('hex'), Buffer.from(output.nonce).toString('hex'), 'save uses a fresh nonce');
  assert.equal(output.members.size, input.members.size);
  for (const [id, payload] of input.members) {
    if (id === 3) continue;
    assert.ok(output.members.get(id).equals(payload), `member ${id} changed`);
  }
  assert.equal(output.members.get(3).toString('utf8').includes('"schema"'), true);
});

test('savePack on a folder rewrites only the attire JSON', () => {
  const dir = fx.tmpDir('tcaw-folder-save-');
  const slotJson = JSON.stringify({ 'name:object': { '3007808898:object': { 'Array:int8[]': [88, 0] } } });
  const attireJson = model.serializeDocument(model.openDocument(fx.sampleAttireJson()));
  makeFolder(dir, 'CAWSlot77', { slotJson, attireJson, metaJson: JSON.stringify({ cawType: 2, cawSlotId: 5 }) });
  const slotBefore = sha256(path.join(dir, 'CAWSlot77.json'));
  const metaBefore = sha256(path.join(dir, 'CAWSlot77.meta.json'));
  const pack = service.openFolder(dir);
  const info = service.savePack(pack, {});
  assert.equal(info.path, path.join(dir, 'CAWSlot77.attire.json'));
  assert.equal(sha256(path.join(dir, 'CAWSlot77.json')), slotBefore, 'slot JSON was rewritten');
  assert.equal(sha256(path.join(dir, 'CAWSlot77.meta.json')), metaBefore, 'meta JSON was rewritten');
  const saved = JSON.parse(fs.readFileSync(info.path, 'utf8'));
  assert.equal(saved.cawType, 2);
  assert.equal(saved.cawSlotId, 5);
});

test('openTarget dispatches .tcaw, folder and slot JSON', () => {
  const dir = fx.tmpDir('tcaw-target-');
  const built = makePack(dir, 'pack.tcaw');
  assert.equal(service.openTarget(built.file).kind, 'tcaw');

  const slotJson = '{}';
  const attireJson = model.serializeDocument(model.openDocument(fx.sampleAttireJson()));
  makeFolder(dir, 'CAWSlot9', { slotJson, attireJson });
  assert.equal(service.openTarget(dir).kind, 'folder');
  assert.equal(service.openTarget(path.join(dir, 'CAWSlot9.json')).kind, 'folder');
  assert.throws(() => service.openTarget(path.join(dir, 'missing.tcaw')), (err) => err.code === 'NOT_FOUND');
});
