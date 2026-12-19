'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { planAttireImport } = require('./plan-2k26-attire-import');
const { attirePaths } = require('./build-2k26-attire-plan');
const { fnv1a64Utf8 } = require('./csa-2k26-id');

function setup(t, generic = false) {
  const root = fs.mkdtempSync(path.join(__dirname, '.attire-import-test-'));
  t.after(() => { assert.equal(path.dirname(root), __dirname); fs.rmSync(root, { recursive: true, force: true }); });
  const source = path.join(root, 'source', 'Default_Attire'), dest = path.join(root, 'ModsGoHere');
  fs.mkdirSync(source,{recursive:true}); fs.mkdirSync(dest);
  const family = generic ? 'Attire' : '101_Attire';
  const files = [`${family}.mcd`,`${family}.mtls`,`${family}.ycl`,'../BaseModel/baseModel.mcd','../BaseModel/baseModel.mtls','Materials/example.jmtl'];
  for (const relative of files) {
    const at = path.join(source, relative);fs.mkdirSync(path.dirname(at),{recursive:true});
    const bytes = Buffer.alloc(relative.endsWith('.jmtl') ? 44 : relative.endsWith('.mtls') ? 16 : 8);
    if (relative.endsWith('.mtls')) {bytes.writeUInt32LE(0x734c544d);bytes.writeUInt32LE(6,4);}
    else if(relative.endsWith('.mcd')) {bytes.write('MCD!');bytes.writeUInt32LE(4,4);}
    else if(relative.endsWith('.jmtl')){
      bytes.writeUInt32LE(24);bytes.write('Mate',4);[10,12,0,4,8].forEach((v,i)=>bytes.writeUInt16LE(v,12+i*2));bytes.writeInt32LE(12,24);bytes[28]=26;bytes.writeUInt32LE(8,32);bytes.writeUInt16LE(4,36);bytes.writeUInt16LE(4,38);bytes.writeInt32LE(4,40);
    }else bytes.write('fixture');
    fs.writeFileSync(at,bytes);
  }
  return {source,dest,plan:{wrestlerId:101,assetPaths:attirePaths('Sample',101,2),render:{mode:'default'}}};
}

test('outfit intake plans copies from generic/native names and sibling BaseModel, preserving bytes',t=>{
  for(const generic of [false,true]) {
    const f=setup(t,generic),result=planAttireImport(f.source,f.dest,f.plan);
    assert.equal(result.assets.length,6);
    assert.ok(result.assets.some(a=>a.relativePath==='characters/sample_a2/101_alt_attire/101_attire.mcd'));
    assert.ok(result.assets.some(a=>a.relativePath.toLowerCase().endsWith('/basemodel/basemodel.mcd')));
    for(const item of result.assets) {assert.ok(fs.existsSync(item.sourceFile));assert.equal(fs.existsSync(path.join(f.dest,item.relativePath)),false);}
  }
});

test('outfit intake refuses extra code/shared tables and occupied destinations',t=>{
  const f=setup(t);const invalid=path.join(f.source,'ENG.sdb');fs.writeFileSync(invalid,'shared data');
  assert.throws(()=>planAttireImport(f.source,f.dest,f.plan),/Unsupported file/);fs.unlinkSync(invalid);
  const plan=planAttireImport(f.source,f.dest,f.plan),occupied=path.join(f.dest,plan.assets[0].relativePath);
  fs.mkdirSync(path.dirname(occupied),{recursive:true});fs.writeFileSync(occupied,'owner asset');
  assert.throws(()=>planAttireImport(f.source,f.dest,f.plan),/already exists/);
  assert.equal(fs.readFileSync(occupied,'utf8'),'owner asset');
});

test('shared material hash is verified and retained without importing the shared asset',t=>{
  const f=setup(t),shared=path.join(path.dirname(path.dirname(f.source)),'_Shared','Materials','ula.jmtl');
  fs.mkdirSync(path.dirname(shared),{recursive:true});
  const material=fs.readFileSync(path.join(f.source,'Materials/example.jmtl'));
  fs.writeFileSync(shared,material);
  const toc=Buffer.alloc(32);toc.write('MTLs');toc.writeUInt32LE(6,4);toc.writeUInt32LE(4,8);toc.write('ula\0',12);
  toc.writeUInt32LE(1,16);toc.writeBigUInt64LE(fnv1a64Utf8('characters/_shared/materials/ula.jmtl'),20);
  const input=path.join(f.source,'101_Attire.mtls');fs.writeFileSync(input,toc);
  const result=planAttireImport(f.source,f.dest,f.plan);
  assert.equal(result.sharedDependencies.length,1);
  assert.equal(result.sharedDependencies[0].relativePath,'characters/_shared/materials/ula.jmtl');
  assert.equal(result.sharedDependencies[0].referenceFile,shared);
  assert.equal(result.assets.length,6);
  assert.equal(result.assets.some(a=>a.sourceFile===shared),false);
  assert.deepEqual(result.assets.find(a=>a.sourceFile===input).relocations,[]);
  assert.deepEqual(fs.readFileSync(input),toc);assert.deepEqual(fs.readFileSync(shared),material);
  fs.writeFileSync(shared,Buffer.alloc(8));
  assert.throws(()=>planAttireImport(f.source,f.dest,f.plan),/Invalid shared material/);
  fs.unlinkSync(shared);
  assert.throws(()=>planAttireImport(f.source,f.dest,f.plan),/Required shared material is missing/);
});

test('material name alone never authorizes an unresolved hash as a shared dependency',t=>{
  const f=setup(t),toc=Buffer.alloc(32);toc.write('MTLs');toc.writeUInt32LE(6,4);toc.writeUInt32LE(4,8);toc.write('ula\0',12);
  toc.writeUInt32LE(1,16);toc.writeBigUInt64LE(123n,20);
  fs.writeFileSync(path.join(f.source,'101_Attire.mtls'),toc);
  assert.throws(()=>planAttireImport(f.source,f.dest,f.plan),/Cannot resolve/);
});
