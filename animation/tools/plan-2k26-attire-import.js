'use strict';
// Separate-copy intake for a native single-outfit directory. This preserves
// mesh bytes; measured material references are relocated in planned copies.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const mtls = require('./aurora-formats/mtls');
const dds = require('./aurora-formats/dds-meta');
const {convertDds}=require('./texture-2k26');
const {fnv1a64Utf8}=require('./csa-2k26-id');
const {assetRelocations,relocateMaterialReferences}=require('./relocate-2k26-attire-materials');
const ALLOWED = new Set(['.mcd','.mtls','.ctg','.hpl','.dds','.tex','.wdf','.ycl','.ywa','.jmtl']);
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function noLinks(file) {
  for (let at = path.resolve(file);; at = path.dirname(at)) {
    if (fs.lstatSync(at).isSymbolicLink()) throw new Error(`Linked asset path is unsupported: ${at}`);
    if (path.dirname(at) === at) break;
  }
}

function planAttireImport(sourceFolder, payloadRoot, plan, customDdsFile, sourceVirtualFolder) {
  const source = path.resolve(sourceFolder), root = path.resolve(payloadRoot);
  noLinks(source); noLinks(root);
  if (!fs.statSync(source).isDirectory()) throw new Error('Select a native single-outfit folder');
  const sourceFiles = [];
  function walk(folder, prefix = '') {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const file = path.join(folder, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`Linked source asset: ${file}`);
      if (entry.isDirectory()) walk(file, prefix + entry.name + '/');
      else if (entry.isFile()) {
        if (!ALLOWED.has(path.extname(entry.name).toLowerCase())) throw new Error(`Unsupported file in outfit folder: ${path.relative(source, file)}. Select only the outfit asset directory.`);
        sourceFiles.push({ file, relative: prefix + entry.name });
      } else throw new Error(`Unsupported source entry: ${file}`);
    }
  }
  walk(source);
  if (!sourceFiles.some(item => item.relative.toLowerCase() === 'basemodel/basemodel.mcd')) {
    const sibling = path.join(path.dirname(source), 'BaseModel');
    if (fs.existsSync(sibling)) { noLinks(sibling); walk(sibling, 'basemodel/'); }
  }
  const lower = new Map();
  for (const item of sourceFiles) {
    const key = item.relative.toLowerCase();
    if (lower.has(key)) throw new Error(`Duplicate case-insensitive source path: ${item.relative}`);
    lower.set(key, item);
  }
  const attires = sourceFiles.filter(item => /^(?:\d+_)?attire\.mcd$/i.test(item.relative));
  if (attires.length !== 1) throw new Error('Outfit folder must contain exactly one Attire.mcd or <wrestlerId>_attire.mcd at its root');
  const family = attires[0].relative.slice(0, -4);
  const sourceId = attires[0].relative.match(/^(\d+)_/)?.[1];
  for (const required of [`${family}.mtls`, 'basemodel/basemodel.mcd', 'basemodel/basemodel.mtls']) {
    if (!lower.has(required.toLowerCase())) throw new Error(`Source outfit is missing ${required}`);
  }
  const prefix = plan.assetPaths.attireFolderHash;
  if (typeof prefix !== 'string' || !/^characters\/[a-z0-9][a-z0-9 _-]*_a\d+\/\d+_alt_attire$/.test(prefix)) throw new Error('Invalid target attire folder');
  const targetId = String(plan.wrestlerId);
  const assets = sourceFiles.map(item => {
    const pieces = item.relative.split('/');
    // Only rename the exact native attire basename family; textures/materials
    // retain their relative names and binary contents.
    const last = pieces.length - 1;
    if (pieces[last].toLowerCase().startsWith(family.toLowerCase() + '.')) pieces[last] = targetId + '_attire' + pieces[last].slice(family.length);
    return descriptor(item.file, `${prefix}/${pieces.join('/')}`);
  });
  if (plan.render.mode === 'custom') {
    if (!customDdsFile) throw new Error('Choose a custom DDS render');
    noLinks(customDdsFile);
    assets.push({...descriptor(path.resolve(customDdsFile), plan.render.ddsPath),role:'render'});
  }
  const relocationMap=assetRelocations(assets,{sourceFolder:source,sourceVirtualFolder});
  const sharedDependencies=[];
  for(const asset of assets.filter(asset=>/\.mtls$/i.test(asset.sourceFile))){
    const materials=mtls.inspect(fs.readFileSync(asset.sourceFile));
    materials.tocHashes.forEach((hash,index)=>{
      const key=BigInt(hash).toString();if(relocationMap.has(key)||relocationMap.targetHashes.has(key))return;
      const name=materials.names[index];if(!/^[a-z0-9_ -]+$/i.test(name))return;
      const relative=`characters/_shared/materials/${name.toLowerCase()}.jmtl`;
      if(fnv1a64Utf8(relative)!==BigInt(hash))return;
      const file=path.join(path.dirname(path.dirname(source)),'_Shared','Materials',name+'.jmtl');
      if(!fs.existsSync(file))throw new Error(`Required shared material is missing from the source reference: ${relative}`);
      noLinks(file);const bytes=fs.readFileSync(file);
      if(bytes.length<8||bytes.toString('ascii',4,8)!=='Mate')throw new Error(`Invalid shared material: ${relative}`);
      relocationMap.set(key,{from:BigInt(hash),to:BigInt(hash),source:relative,target:relative});
      sharedDependencies.push({relativePath:relative,referenceFile:file,sha256:digest(bytes),requirement:'must remain available from the game/shared assets'});
    });
  }
  for(const asset of assets){
    const extension=path.extname(asset.sourceFile).toLowerCase();
    if(['.dds','.tex'].includes(extension))continue;
    const original=fs.readFileSync(asset.sourceFile);
    let relocated;
    try { relocated=relocateMaterialReferences(original,extension,relocationMap); }
    catch(error){throw new Error(`${asset.sourceFile}: ${error.message}`);}
    asset.sourceSha256=asset.sha256;
    asset.sha256=digest(relocated.buffer);
    asset.relocations=relocated.edits;
    asset.externalReferences=relocated.externalReferences;
  }
  const targets = new Set();
  for (const asset of assets) {
    const key = asset.relativePath.toLowerCase();
    if (targets.has(key)) throw new Error(`Duplicate asset destination: ${asset.relativePath}`);
    targets.add(key);
    if (fs.existsSync(path.join(root, asset.relativePath))) throw new Error(`Asset destination already exists: ${asset.relativePath}`);
  }
  return { sourceFolder: source, sourceWrestlerId: sourceId === undefined ? null : Number(sourceId), assets, sharedDependencies, limits: ['source-preserving native asset copy', 'only measured MTLS TOC and Mate texture fields are relocated; unknown local reference positions are refused'] };

  function descriptor(file, relativePath) {
    const bytes = fs.readFileSync(file), extension = path.extname(file).toLowerCase();
    if (!bytes.length) throw new Error(`Empty asset file: ${file}`);
    if (extension === '.mcd' && (bytes.length < 8 || bytes.toString('ascii', 0, 4) !== 'MCD!')) throw new Error(`Invalid MCD header: ${file}`);
    if (extension === '.mtls') {
      const info = mtls.inspect(bytes);
      if (info.materials?.some(m => m.status === 'block-error')) throw new Error(`Invalid MTLS block: ${file}`);
    }
    if (extension === '.dds') {
      const info = dds.inspect(bytes);
      if (!info.width || !info.height || bytes.length <= info.dataOffset) throw new Error(`Empty DDS payload: ${file}`);
      try { convertDds(bytes,relativePath.replace(/\.dds$/i,'.tex')); }
      catch(error){throw new Error(`DDS cannot be baked (${file}): ${error.message}`);}
    }
    return { sourceFile: file, relativePath, bytes: bytes.length, sha256: digest(bytes) };
  }
}

module.exports = { planAttireImport };
