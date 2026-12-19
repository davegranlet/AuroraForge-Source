'use strict';
// Aurora-owned DDS -> v9.3 raw texture + v6 metadata conversion. Binary layout
// corroborated by the local format reference; no external codec is invoked.
const { fnv1a64Utf8 } = require('./csa-2k26-id');
const { inspect } = require('./aurora-formats/dds-meta');
const FORMATS = {
  BC1: [0x7fd9cd97, 8], BC2: [0x6c893e63, 16], BC3: [0x9ee2bd60, 16],
  BC4: [0x4a28d98b, 8], BC5: [0xb8435a88, 16], BC6H: [0x85121088, 16], BC7: [0x59782a7f, 16],
};
const DXGI = new Map();
for (const [start, name] of [[70,'BC1'],[73,'BC2'],[76,'BC3'],[79,'BC4'],[82,'BC5'],[97,'BC7']]) {
  DXGI.set(start, [name,0,false]); DXGI.set(start+1,[name,2,false]);
  DXGI.set(start+2,[name, name==='BC4'||name==='BC5'?3:2, name!=='BC4'&&name!=='BC5']);
}
DXGI.set(94,['BC6H',0,false]); DXGI.set(95,['BC6H',6,false]); DXGI.set(96,['BC6H',7,false]);
const LEGACY = { DXT1:['BC1',2,false], DXT3:['BC2',2,false], DXT5:['BC3',2,false], ATI1:['BC4',2,false], BC4U:['BC4',2,false], BC4S:['BC4',3,false], 'BC4 ':['BC4',2,false], ATI2:['BC5',2,false], BC5U:['BC5',2,false], BC5S:['BC5',3,false], 'BC5 ':['BC5',2,false] };

function convertDds(bytes, archivePath) {
  if (typeof archivePath !== 'string' || !/^[\x20-\x7e]+\.tex$/i.test(archivePath) || archivePath.includes('\\') || archivePath.split('/').some(p=>!p||p==='.'||p==='..') || archivePath.includes(':')) throw new Error('Supply a relative ASCII .tex archive path');
  const info=inspect(bytes);
  if (!info.width || !info.height || info.width>65535 || info.height>65535 || info.depth>1 || bytes.readUInt32LE(112)!==0) throw new Error('Only a single 2D texture is supported');
  if (bytes.readUInt32LE(76)!==32) throw new Error('Invalid DDS pixel format header');
  if (info.fourCC==='DX10' && (bytes.length<148 || bytes.readUInt32LE(132)!==3 || bytes.readUInt32LE(140)!==1 || (bytes.readUInt32LE(136)&4))) throw new Error('Only a single DX10 2D texture is supported');
  const format=info.fourCC==='DX10'?DXGI.get(info.dxgiFormat):LEGACY[info.fourCC];
  if (!format) throw new Error(`Unsupported DDS texture format: ${info.fourCC}/${info.dxgiFormat}`);
  if (info.mipCount<1 || info.mipCount>Math.floor(Math.log2(Math.max(info.width,info.height)))+1) throw new Error('Invalid DDS mip count');
  const [name,type,srgb]=format,[formatHash,blockBytes]=FORMATS[name];
  let expected=0,w=info.width,h=info.height;
  for(let i=0;i<info.mipCount;i++){expected+=Math.ceil(w/4)*Math.ceil(h/4)*blockBytes;w=Math.max(1,Math.floor(w/2));h=Math.max(1,Math.floor(h/2));}
  if(bytes.length-info.dataOffset!==expected) throw new Error(`DDS image payload size mismatch: expected ${expected}, got ${bytes.length-info.dataOffset}`);
  const hash=fnv1a64Utf8(archivePath.toLowerCase()),record=Buffer.alloc(56);
  record.writeBigUInt64LE(hash,0); record[8]=14; record[9]=2;
  record.writeUInt16LE(info.width,10); record.writeUInt16LE(info.height,12);
  record.writeUInt32LE(expected,32);record.writeUInt32LE(formatHash,36);
  record[40]=(type<<1)|(srgb?1:0);record[41]=info.mipCount;record[44]=2;record.writeBigUInt64LE(hash,48);
  return { payload:Buffer.from(bytes.subarray(info.dataOffset)),record,archivePath,info:{...info,format:name,type,srgb,assetGuid:hash.toString(),rawBytes:expected} };
}

function mergeTextureRecords(source, additions) {
  if (!source) { source=Buffer.alloc(16);source.write('T_DB');source.writeUInt32LE(6,4);source.writeUInt32LE(56,12); }
  if(source.length<16||source.toString('ascii',0,4)!=='T_DB'||source.readUInt32LE(4)!==6||source.readUInt32LE(12)!==56)throw new Error('Expected a v6 texture database');
  const count=source.readUInt32LE(8),end=16+count*56;
  if(end>source.length)throw new Error('Texture database is truncated');
  const entries=new Map();
  for(let i=0;i<count;i++){const row=Buffer.from(source.subarray(16+i*56,72+i*56)),key=row.readBigUInt64LE().toString();if(entries.has(key))throw new Error('Duplicate existing texture ID');entries.set(key,row);}
  for(const row of additions){if(!Buffer.isBuffer(row)||row.length!==56)throw new Error('Invalid texture metadata record');const key=row.readBigUInt64LE().toString();if(entries.has(key)&&!entries.get(key).equals(row))throw new Error(`Conflicting texture metadata ID ${key}`);entries.set(key,Buffer.from(row));}
  const sorted=[...entries.values()].sort((a,b)=>a.readBigUInt64LE()<b.readBigUInt64LE()?-1:a.readBigUInt64LE()>b.readBigUInt64LE()?1:0);
  const header=Buffer.from(source.subarray(0,16));header.writeUInt32LE(sorted.length,8);
  return Buffer.concat([header,...sorted,source.subarray(end)]);
}

module.exports={convertDds,mergeTextureRecords};
