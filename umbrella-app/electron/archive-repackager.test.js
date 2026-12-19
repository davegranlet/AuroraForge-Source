'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { scanBakeFolder } = require('./archive-repackager');

function withFolder(name, callback) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-sdb-package-'));
  const root = path.join(parent, name);
  fs.mkdirSync(path.join(root, 'Sdb'), { recursive: true });
  fs.writeFileSync(path.join(root, 'Sdb', 'ENG.sdb'), Buffer.from('fixture-sdb'));
  try { callback(root); } finally { fs.rmSync(parent, { recursive: true, force: true }); }
}

test('CAK packaging refuses SDB payloads outside the ModsGoHere root', () => {
  withFolder('BakeMe', (root) => {
    assert.throws(
      () => scanBakeFolder(root),
      /SDB files are shared game-wide data.*complete ModsGoHere payload folder.*Sdb\/ENG\.sdb/
    );
  });
});

test('CAK packaging accepts the shared SDB from the ModsGoHere root', () => {
  withFolder('ModsGoHere', (root) => {
    const scan = scanBakeFolder(root);
    assert.equal(scan.files.some((file) => file.relative === 'Sdb/ENG.sdb'), true);
  });
});

test('CAK packaging accepts an explicit shared-SDB opt-in for targeted builds', () => {
  withFolder('BakeMe', (root) => {
    const scan = scanBakeFolder(root, { allowSharedSdb: true });
    assert.equal(scan.files.some((file) => file.relative === 'Sdb/ENG.sdb'), true);
  });
});

test('CAK DDS bake writes raw blocks and a populated database while preserving supplied records', () => {
  withFolder('ModsGoHere', root => {
    const pack=require('./archive-repackager'),reader=require('./cak-reader');
    const dds=Buffer.alloc(136);dds.write('DDS ');dds.writeUInt32LE(124,4);dds.writeUInt32LE(4,12);dds.writeUInt32LE(4,16);dds.writeUInt32LE(1,28);dds.writeUInt32LE(32,76);dds.writeUInt32LE(4,80);dds.write('DXT1',84);dds.fill(0xa5,128);
    fs.mkdirSync(path.join(root,'Textures'));const input=path.join(root,'Textures/New.dds');fs.writeFileSync(input,dds);
    const header=Buffer.from(pack.EMPTY_TEXTURE_DATABASE),old=Buffer.alloc(56);header.writeUInt32LE(1,8);old.writeBigUInt64LE(1n);old[42]=0x77;old[43]=0x99;old[45]=0x31;const originalTdb=Buffer.concat([header,old]);fs.writeFileSync(path.join(root,'_textures.tdb'),originalTdb);
    const result=pack.buildCak(root,path.join(path.dirname(root),'TextureTest.cak'),{storeRaw:true});
    assert.equal(result.textureDatabase,'supplied');assert.equal(result.payloadVerified,true);
    assert.deepEqual(fs.readFileSync(input),dds);assert.deepEqual(fs.readFileSync(path.join(root,'_textures.tdb')),originalTdb);
    const expected=pack.prepareScanPayloads(pack.scanBakeFolder(root),{storeRaw:true}),dictionary=Object.fromEntries(expected.files.map(f=>[f.hash,f.archiveRelative]));const archive=reader.openArchive(result.outputPath,dictionary),bytes=fs.readFileSync(result.outputPath);
    const payload=relative=>{const f=expected.files.find(f=>f.archiveRelative===relative),entry=archive.files.find(e=>e.hash===f.hash),stored=bytes.subarray(Number(entry.offset),Number(entry.offset)+entry.storedSize);return pack.recoverPayload(stored,pack.derivePayloadKey(archive.key,entry.storedSize,entry.offset));};
    assert.deepEqual(payload('Textures/New.tex'),Buffer.alloc(8,0xa5));
    const metadata=payload('_textures.tdb');assert.deepEqual(metadata,originalTdb);
  });
});
