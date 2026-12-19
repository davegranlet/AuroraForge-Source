'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {convertDds,mergeTextureRecords}=require('./texture-2k26');

function fixture(cc='DXT1',dxgi) {
  const header=cc==='DX10'?148:128,bytes=Buffer.alloc(header+8,0);
  bytes.write('DDS ');bytes.writeUInt32LE(124,4);bytes.writeUInt32LE(4,12);bytes.writeUInt32LE(4,16);bytes.writeUInt32LE(1,28);bytes.writeUInt32LE(32,76);bytes.writeUInt32LE(4,80);bytes.write(cc,84);
  if(cc==='DX10'){bytes.writeUInt32LE(dxgi,128);bytes.writeUInt32LE(3,132);bytes.writeUInt32LE(1,140);}
  bytes.fill(0xa5,header);return bytes;
}

test('DDS conversion strips only the header and emits v14 2D metadata with matching path hashes',()=>{
  const bytes=fixture(),snapshot=Buffer.from(bytes),out=convertDds(bytes,'textures/new.tex');
  assert.deepEqual(bytes,snapshot);assert.deepEqual(out.payload,Buffer.alloc(8,0xa5));assert.equal(out.record.length,56);
  assert.equal(out.record[8],14);assert.equal(out.record[9],2);assert.equal(out.record.readUInt16LE(10),4);assert.equal(out.record.readUInt16LE(12),4);assert.equal(out.record.readUInt32LE(32),8);assert.equal(out.record.readUInt32LE(36),0x7fd9cd97);assert.equal(out.record[40],4);assert.equal(out.record[41],1);assert.equal(out.record[44],2);assert.equal(out.record.readBigUInt64LE(0),out.record.readBigUInt64LE(48));
});

test('DDS conversion rejects truncation, unsupported dimensions and invalid paths',()=>{
  assert.throws(()=>convertDds(fixture().subarray(0,129),'textures/new.tex'),/size mismatch/);
  const array=fixture('DX10',71);array.writeUInt32LE(2,140);assert.throws(()=>convertDds(array,'textures/new.tex'),/single DX10/);
  assert.throws(()=>convertDds(fixture(),'../escape.tex'),/relative ASCII/);
  const srgb=convertDds(fixture('DX10',72),'textures/new.tex');assert.equal(srgb.record[40],5);
});

test('TDB merge preserves every byte of old records and trailing data, and refuses collisions',()=>{
  const one=convertDds(fixture(),'textures/one.tex').record,two=convertDds(fixture(),'textures/two.tex').record;
  one[42]=0x53;one[43]=0x9a;one[45]=0x77;one.writeBigUInt64LE(0x123456789abcdef0n,16);
  const initial=Buffer.concat([mergeTextureRecords(null,[one]),Buffer.from('opaque-tail')]);
  const snapshot=Buffer.from(initial),merged=mergeTextureRecords(initial,[two]);assert.deepEqual(initial,snapshot);assert.equal(merged.readUInt32LE(8),2);
  const rows=[merged.subarray(16,72),merged.subarray(72,128)];assert.ok(rows.some(row=>row.equals(one)));assert.ok(rows.some(row=>row.equals(two)));assert.equal(merged.subarray(128).toString(),'opaque-tail');
  assert.deepEqual(mergeTextureRecords(merged,[two]),merged);
  const conflict=Buffer.from(two);conflict[41]=2;assert.throws(()=>mergeTextureRecords(merged,[conflict]),/Conflicting/);
});
