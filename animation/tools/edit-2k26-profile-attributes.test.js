'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {inspectAttributes,patchAttributes}=require('./edit-2k26-profile-attributes');
function fixture(sharedChild=false,extras=false){
  const b=Buffer.alloc(480);b.writeUInt32LE(16);b.write('Char',4);
  function table(at,vt,size,fields){b.writeUInt16LE(4+fields.length*2,vt);b.writeUInt16LE(size,vt+2);fields.forEach((v,i)=>b.writeUInt16LE(v,vt+4+i*2));b.writeInt32LE(at-vt,at);}
  table(16,8,8,[4]);b.writeUInt32LE(4,20);b.writeUInt32LE(2,24);b.writeUInt32LE(12,28);b.writeUInt32LE(32,32);
  // Vtables may follow their objects, but must not overlap object fields.
  table(40,56,12,[4,8]);b.writeUInt16LE(101,44);b.writeUInt32LE(80-48,48);
  table(64,96,12,[4,8]);b.writeUInt16LE(102,68);b.writeUInt32LE((sharedChild?80:180)-72,72);
  const fields=Array(extras?36:33).fill(0);fields[32]=4;if(extras){fields[33]=8;fields[35]=12;}
  table(80,104,extras?16:8,fields);b.writeUInt32LE(280-84,84);
  table(180,196,extras?16:8,fields);b.writeUInt32LE(280-184,184);
  table(280,288,8,[4]);b.writeUInt32LE(304-284,284);b.writeUInt32LE(55,304);for(let i=0;i<55;i++)b[308+i]=i;
  if(extras){
    b.writeUInt32LE(368-88,88);b.writeUInt32LE(400-92,92);b.writeUInt32LE(368-188,188);b.writeUInt32LE(400-192,192);
    table(368,380,12,[4,5,0,7,8]);b[372]=77;b[373]=32;b[375]=20;b[376]=20;
    table(400,408,8,[4]);b.writeUInt32LE(424-404,404);b.writeUInt32LE(12,424);
    Buffer.from([65,181,70,15,75,241,11,22,33,44,55,66]).copy(b,428);
  }
  return b;
}
test('attribute edit detaches shared attribute storage and preserves every old byte except selected parent pointer',()=>{
  const b=fixture(),copy=Buffer.from(b),other=inspectAttributes(b,102);
  const result=patchAttributes(b,{wrestlerId:101,changes:{0:99,23:255,24:7,50:9}});
  assert.deepEqual(b,copy);assert.equal(result.changed.length,4);
  assert.deepEqual(inspectAttributes(result.buffer,102),other);
  assert.equal(result.profile.fields[0].label,'Arm Power');assert.equal(result.profile.fields[0].value,99);
  assert.equal(result.profile.fields[43].value,43);assert.equal(result.profile.fields[43].editable,false);
  assert.deepEqual(result.profile.fields.slice(51,result.profile.vectorLength).map(f=>f.value),[51,52,53,54]);
  assert.deepEqual(result.buffer.subarray(0,84),b.subarray(0,84));assert.deepEqual(result.buffer.subarray(88,b.length),b.subarray(88));
});

test('HP and signed personality saves detach shared storage and preserve unknown/absent/trailing values',()=>{
  const b=fixture(false,true),other=inspectAttributes(b,102),original=Buffer.from(b);
  const result=patchAttributes(b,{wrestlerId:101,changes:{'hp.1':40,'trait.1':-100,'trait.5':100}});
  assert.deepEqual(b,original);assert.equal(result.changed.length,3);
  assert.deepEqual(inspectAttributes(result.buffer,102),other);
  const find=key=>result.profile.fields.find(f=>f.index===key);
  assert.equal(find('hp.1').value,40);assert.equal(find('hp.2').value,null);assert.equal(find('hp.2').editable,false);
  assert.equal(find('trait.1').value,-100);assert.equal(find('trait.5').value,100);
  assert.equal(result.buffer.readUInt32LE(84),b.readUInt32LE(84),'unchanged attributes are not relocated');
  for(let i=0;i<b.length;i++)if(i<88||i>=96)assert.equal(result.buffer[i],b[i]);
  const flat=require('./jsfb-append-lib'),hp=flat.tableAt(result.buffer,flat.followChain(result.buffer,80,[33]));
  assert.equal(result.buffer[flat.fieldByIndex(hp,0).at],77);assert.equal(flat.fieldByIndex(hp,2),null);
  const vector=flat.followChain(result.buffer,80,[35,0]);
  assert.deepEqual(result.buffer.subarray(vector+10,vector+16),Buffer.from([11,22,33,44,55,66]));
});

test('HP/trait writer refuses absent fields, invalid signed values, and unmapped destinations',()=>{
  for(const changes of [{'hp.2':10},{'hp.0':1},{'hp.1':256},{'trait.0':-101},{'trait.0':101},{'trait.6':1},{'trait.0':'1'}])assert.throws(()=>patchAttributes(fixture(false,true),{wrestlerId:101,changes}));
  assert.throws(()=>patchAttributes(fixture(),{wrestlerId:101,changes:{'trait.0':1}}),/absent/);
  const b=fixture(false,true);b.writeUInt32LE(10000,424);assert.throws(()=>inspectAttributes(b,101),/truncated personality/);
});
test('attribute writer refuses unmapped indexes, invalid numbers and shared parent profiles',()=>{
  for(const changes of [{43:5},{51:5},{0:256},{0:-1},{0:1.5},{0:'99'},{'01':7},{}])assert.throws(()=>patchAttributes(fixture(),{wrestlerId:101,changes}));
  assert.throws(()=>patchAttributes(fixture(true),{wrestlerId:101,changes:{0:99}}),/Shared profile child/);
  assert.throws(()=>inspectAttributes(fixture(),999),/uniquely/);
  const b=fixture();b.writeUInt32LE(10000,304);assert.throws(()=>inspectAttributes(b,101),/truncated/);
});

test('roster attribute service verifies backup and rejects stale saves without writing SDB',t=>{
  const fs=require('node:fs'),path=require('node:path');
  const root=fs.mkdtempSync(path.join(__dirname,'.attributes-service-test-'));
  t.after(()=>{assert.equal(path.dirname(root),__dirname);fs.rmSync(root,{recursive:true,force:true});});
  const payload=path.join(root,'ModsGoHere'),file=path.join(payload,'Roster/CharProfileTable.jsfb');
  fs.mkdirSync(path.dirname(file),{recursive:true});const original=fixture();fs.writeFileSync(file,original);
  const service=require('../../umbrella-app/electron/services/roster-editor-service').createRosterEditorService({appRoot:path.resolve(__dirname,'../../umbrella-app/app'),bundledToolPath:()=>''});
  const loaded=service.readAttributes(payload,101);
  const result=service.saveAttributes(payload,{wrestlerId:101,expectedSha256:loaded.sha256,changes:{0:95}});
  assert.deepEqual(fs.readFileSync(result.backup),original);assert.equal(result.fields[0].value,95);
  const saved=fs.readFileSync(file);
  assert.throws(()=>service.saveAttributes(payload,{wrestlerId:101,expectedSha256:loaded.sha256,changes:{0:96}}),/changed/);
  assert.deepEqual(fs.readFileSync(file),saved);assert.equal(fs.existsSync(path.join(payload,'Sdb')),false);
  assert.equal(service.readAttributes(payload,102).fields[0].value,0);
  const current=service.readAttributes(payload,101);
  const exported=service.exportAttributes(payload,{wrestlerId:101,expectedSha256:current.sha256,changes:{1:80}});
  assert.equal(exported.attributes['Leg Power'],80);assert.deepEqual(fs.readFileSync(file),saved);
  const preview=service.previewAttributesImport(payload,{wrestlerId:101,expectedSha256:current.sha256},{attributes:{'Arm Power':99},alignment:'HEEL'});
  assert.equal(preview.values[0],99);assert.deepEqual(preview.ignored,['alignment']);assert.deepEqual(fs.readFileSync(file),saved);
  assert.throws(()=>service.exportAttributes(payload,{wrestlerId:101,expectedSha256:loaded.sha256}),/changed/);
  assert.throws(()=>service.previewAttributesImport(payload,{wrestlerId:101,expectedSha256:loaded.sha256},{attributes:{'Arm Power':99}}),/changed/);
});
