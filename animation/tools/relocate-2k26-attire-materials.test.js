'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {assetRelocations,relocateMaterialReferences}=require('./relocate-2k26-attire-materials');
const {fnv1a64Utf8}=require('./csa-2k26-id');

function material(tag=21){
  const b=Buffer.alloc(104);b.writeUInt32LE(24);b.write('Mate',4);
  [10,12,0,4,8].forEach((v,i)=>b.writeUInt16LE(v,12+i*2));b.writeInt32LE(12,24);b[28]=tag;b.writeUInt32LE(48,32);
  b.writeUInt16LE(30,40);b.writeUInt16LE(24,42);b.writeUInt16LE(8,62);b.writeUInt16LE(16,68);b.writeInt32LE(40,80);b.writeBigUInt64LE(123n,88);b.writeBigUInt64LE(999n,96);return b;
}
function map(){return new Map([['123',{from:123n,to:456n,source:'old.tex',target:'new.tex'}]]);}

test('Mate relocation touches only measured tag/field hashes and preserves external references',()=>{
  const source=material(),snapshot=Buffer.from(source),out=relocateMaterialReferences(source,'.jmtl',map());
  assert.deepEqual(source,snapshot);assert.equal(out.buffer.readBigUInt64LE(88),456n);assert.equal(out.buffer.readBigUInt64LE(96),999n);assert.equal(out.edits.length,1);assert.equal(out.edits[0].field,9);assert.equal(out.externalReferences.length,1);
  assert.deepEqual(out.buffer.subarray(0,88),source.subarray(0,88));assert.deepEqual(out.buffer.subarray(96),source.subarray(96));
  assert.throws(()=>relocateMaterialReferences(material(99),'.jmtl',map()),/Unsupported/);
  const outside=Buffer.concat([source,Buffer.alloc(8)]);outside.writeBigUInt64LE(123n,104);assert.throws(()=>relocateMaterialReferences(outside,'.jmtl',map()),/at 104/);
});

test('MTLS relocation uses counted TOC slots and refuses unresolved materials',()=>{
  const source=Buffer.alloc(32);source.write('MTLs');source.writeUInt32LE(6,4);source.writeUInt32LE(2,8);source.write('m\0',12);source.writeUInt32LE(1,16);source.writeBigUInt64LE(123n,20);
  const out=relocateMaterialReferences(source,'.mtls',map());assert.equal(out.buffer.readBigUInt64LE(20),456n);assert.equal(out.edits[0].kind,'material-toc');
  assert.throws(()=>relocateMaterialReferences(source,'.mtls',new Map()),/Cannot resolve/);
});

test('explicit virtual folder derives native source hashes when physical layout is lost',()=>{
  const folder=path.join(__dirname,'unpacked/Default_Attire'),source=path.join(folder,'Textures/a.dds');
  const relocations=assetRelocations([{sourceFile:source,relativePath:'characters/new_a2/101_alt_attire/Textures/a.dds'}],{sourceFolder:folder,sourceVirtualFolder:'characters/old/default_attire'});
  const id=fnv1a64Utf8('characters/old/default_attire/textures/a.tex').toString();
  assert.equal(relocations.get(id).target,'characters/new_a2/101_alt_attire/textures/a.tex');
  assert.throws(()=>assetRelocations([],{sourceFolder:folder,sourceVirtualFolder:'characters/../escape'}),/original characters/);
  assert.doesNotThrow(()=>assetRelocations([{sourceFile:path.join(__dirname,'render.dds'),relativePath:'ui/assets/roster/typea/new.dds',role:'render'}],{sourceFolder:folder,sourceVirtualFolder:'characters/old/default_attire'}));
});
