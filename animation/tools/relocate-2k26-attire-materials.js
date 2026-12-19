'use strict';
const path=require('node:path');
const lib=require('./jsfb-append-lib');
const {fnv1a64Utf8}=require('./csa-2k26-id');
const mtls=require('./aurora-formats/mtls');
// Observed Mate union tags and texture-field indices in the v116 native
// character fixture. Unknown tags/field placements are refused when relocation
// is needed; no arbitrary byte replacement is performed.
const TEXTURE_FIELDS=new Map([[18,[0]],[19,[0,5]],[20,[0]],[21,[9,12]],[22,[2,4,5]],[23,[1,5]],[25,[0,1]],[26,[]]]);

function assetRelocations(assets, options={}) {
  const relocations=new Map();
  relocations.targetHashes=new Set(assets.map(asset=>fnv1a64Utf8(asset.relativePath.replace(/\.dds$/i,'.tex').toLowerCase()).toString()));
  const virtual=options.sourceVirtualFolder;
  if(virtual && (!/^[\x20-\x7e]+$/.test(virtual)||!virtual.toLowerCase().startsWith('characters/')||virtual.includes('\\')||virtual.includes(':')||virtual.split('/').some(p=>!p||p==='.'||p==='..')))throw new Error('Source virtual folder must be an original characters/... game path');
  for(const asset of assets){
    if(asset.role==='render')continue;
    const pieces=asset.sourceFile.replace(/\\/g,'/').split('/');
    const index=pieces.map(s=>s.toLowerCase()).lastIndexOf('characters');
    if(index<0&&!virtual)continue;
    const source=(virtual?path.posix.normalize(path.posix.join(virtual,path.relative(options.sourceFolder,asset.sourceFile).replace(/\\/g,'/'))):pieces.slice(index).join('/')).replace(/\.dds$/i,'.tex').toLowerCase();
    if(!source.startsWith('characters/'))throw new Error('Source virtual asset escapes characters');
    const target=asset.relativePath.replace(/\.dds$/i,'.tex').toLowerCase();
    const from=fnv1a64Utf8(source),to=fnv1a64Utf8(target),key=from.toString();
    if(relocations.has(key)&&relocations.get(key).to!==to)throw new Error('Ambiguous source asset hash');
    relocations.set(key,{from,to,source,target});
  }
  return relocations;
}

function relocateMaterialReferences(source, extension, relocations) {
  const positions=new Map();let unionTag=null;
  extension=extension.toLowerCase();
  if(extension==='.mtls'){
    const info=mtls.inspect(source);
    if(info.version!==6)throw new Error('Material relocation requires measured MTLS v6 layout');
    const start=(12+source.readUInt32LE(8)+3)&~3;
    const count=source.readUInt32LE(start);
    if(start+4+count*8>source.length)throw new Error('MTLS material TOC exceeds file');
    for(let i=0;i<count;i++)positions.set(start+4+i*8,{kind:'material-toc',index:i});
  }else if(extension==='.jmtl'){
    const {root}=lib.readHeader(source,'Mate'),table=lib.tableAt(source,root);
    const tag=lib.fieldByIndex(table,1),ptr=lib.fieldByIndex(table,2);
    if(!tag||!ptr||ptr.size<4)throw new Error('Unsupported Mate root');
    unionTag=source.readUInt8(tag.at);
    const body=lib.tableAt(source,ptr.at+source.readUInt32LE(ptr.at));
    if(!body)throw new Error('Invalid Mate body');
    for(const index of TEXTURE_FIELDS.get(unionTag)||[]){const f=lib.fieldByIndex(body,index);if(f){if(f.size<8)throw new Error(`Mate tag ${unionTag} field ${index} has insufficient width`);positions.set(f.at,{kind:'texture-field',unionTag,field:index});}}
  }
  const edits=[];
  const externalReferences=[];
  for(const [offset,info] of positions){
    const value=source.readBigUInt64LE(offset).toString();
    if(value!=='0'&&!relocations.has(value)&&!relocations.targetHashes?.has(value)){
      if(extension==='.mtls')throw new Error('Cannot resolve a source material reference; retain the original Characters path or supply its original virtual folder');
      externalReferences.push({offset,...info,hash:value});
    }
  }
  for(const relocation of relocations.values()){
    if(relocation.from===relocation.to)continue;
    const needle=Buffer.alloc(8);needle.writeBigUInt64LE(relocation.from);
    for(let at=-1;(at=source.indexOf(needle,at+1))>=0;){
      if(!positions.has(at))throw new Error(`Unsupported ${extension} asset reference at ${at}${unionTag===null?'':` (Mate tag ${unionTag})`}`);
      edits.push({offset:at,...positions.get(at),source:relocation.source,target:relocation.target,from:relocation.from.toString(),to:relocation.to.toString()});
    }
  }
  const output=Buffer.from(source),allowed=new Set();
  for(const edit of edits){output.writeBigUInt64LE(BigInt(edit.to),edit.offset);for(let i=0;i<8;i++)allowed.add(edit.offset+i);}
  for(let i=0;i<source.length;i++)if(source[i]!==output[i]&&!allowed.has(i))throw new Error('Relocation changed unrelated bytes');
  for(const edit of edits)if(output.readBigUInt64LE(edit.offset)!==BigInt(edit.to))throw new Error('Relocated hash failed reopen');
  return {buffer:output,edits,externalReferences};
}

module.exports={assetRelocations,relocateMaterialReferences};
