'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { inspectPreparedAttire } = require('./inspect-prepared-2k26-attire');
const { attirePaths } = require('./build-2k26-attire-plan');
const { customAttireRender } = require('./resolve-2k26-attire-render');

test('prepared attire checks required files, headers and custom render without modifying them', t => {
  const root = fs.mkdtempSync(path.join(__dirname, '.attire-assets-test-'));
  t.after(() => { assert.equal(path.dirname(root), __dirname); fs.rmSync(root, { recursive: true, force: true }); });
  const plan = { assetPaths: attirePaths('Sample', 14000, 1), render: { mode: 'default' } };
  assert.throws(() => inspectPreparedAttire(root, plan), /missing/);
  const snapshots = new Map();
  for (const key of ['basemodelMdlHash','basemodelMtlsHash','attireMdlHash','attireMtlsHash']) {
    const file = path.join(root, plan.assetPaths[key]);
    const b = Buffer.alloc(key.endsWith('MtlsHash') ? 16 : 8);
    if (key.endsWith('MtlsHash')) { b.writeUInt32LE(0x734c544d, 0); b.writeUInt32LE(6, 4); }
    else { b.write('MCD!'); b.writeUInt32LE(4, 4); }
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, b); snapshots.set(file, b);
  }
  assert.equal(inspectPreparedAttire(root, plan).length, 4);
  plan.render = customAttireRender('Sample', 14000, 1);
  assert.throws(() => inspectPreparedAttire(root, plan), /missing/);
  const ddsFile = path.join(root, plan.render.ddsPath);
  fs.mkdirSync(path.dirname(ddsFile), { recursive: true });
  fs.writeFileSync(ddsFile, Buffer.alloc(128));
  assert.throws(() => inspectPreparedAttire(root, plan), /DDS magic/);
  const dds = Buffer.alloc(136); dds.write('DDS '); dds.writeUInt32LE(124,4); dds.writeUInt32LE(4,12); dds.writeUInt32LE(4,16);dds.writeUInt32LE(32,76);dds.writeUInt32LE(4,80);dds.write('DXT1',84);
  fs.writeFileSync(ddsFile, dds);
  assert.equal(inspectPreparedAttire(root, plan).length, 5);
  for (const [file,b] of snapshots) assert.deepEqual(fs.readFileSync(file), b);
  plan.assetPaths.attireMdlHash = '../escape.mcd';
  assert.throws(() => inspectPreparedAttire(root, plan), /Invalid prepared/);
});
