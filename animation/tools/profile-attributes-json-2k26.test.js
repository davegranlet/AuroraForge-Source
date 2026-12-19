'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {encodeAttributes,decodeAttributes}=require('./profile-attributes-json-2k26');
function profile(){
  const fields=Array.from({length:51},(_,index)=>({index,value:index,min:0,max:255,editable:index!==43}));
  for(let i=1;i<=4;i++)fields.push({index:`hp.${i}`,value:i*10,min:0,max:255,editable:true});
  for(let i=0;i<6;i++)fields.push({index:`trait.${i}`,value:i===1?-75:i,min:-100,max:100,editable:true});
  return {wrestlerId:101,opaqueHitPointsOverall:null,fields};
}
test('mapped attribute JSON keeps the measured reference keys and signed values without exposing unknown bytes',()=>{
  const p=profile(),document=encodeAttributes(p),result=decodeAttributes(document,p);
  assert.equal(Object.keys(document.attributes).length,24);assert.equal(Object.keys(document['AI attributes']).length,26);
  assert.equal(document.attributes['Grap Offense'],2);
  assert.equal(document['AI attributes']['Ground Grap'],33);assert.equal(document['AI attributes']['Ground Strike'],34);
  assert.equal(document.personality_traits['Disrespectful - Respectful'],-75);
  assert.equal(document.personality_traits['Aggressive - Disicplined'],5);
  assert.equal(document.hitpoints.overall,0);assert.equal(document._aurora.hitpointsOverallPresent,false);
  assert.equal(result.fieldCount,60);assert.equal(result.values['trait.1'],-75);assert.equal(Object.hasOwn(result.values,'43'),false);
  assert.deepEqual(result.ignored,['_aurora','hitpoints.overall']);
});
test('attribute JSON accepts mapped partial groups and reports excluded whole-profile fields',()=>{
  const result=decodeAttributes({name:'Other wrestler',attributes:{'Arm Power':95},hitpoints:{overall:200},personality_traits:{'Aggressive - Disciplined':-100}},profile());
  assert.deepEqual(result.values,{'0':95,'trait.5':-100});assert.deepEqual(result.ignored,['name','hitpoints.overall']);
  assert.throws(()=>decodeAttributes({personality_traits:{'Aggressive - Disciplined':1,'Aggressive - Disicplined':2}},profile()),/Ambiguous/);
});
test('attribute JSON rejects invalid values and absent target fields without mutating the target',()=>{
  const p=profile(),copy=JSON.stringify(p);
  for(const document of [[],null,{name:'No mapped data'},{attributes:[]},{attributes:{'Arm Power':'90'}},{attributes:{'Arm Power':256}},{personality_traits:{'Egotistical - Prideful':-101}}])assert.throws(()=>decodeAttributes(document,p));
  p.fields.find(f=>f.index==='hp.1').editable=false;
  assert.throws(()=>decodeAttributes({hitpoints:{head:30}},p),/absent/);p.fields.find(f=>f.index==='hp.1').editable=true;
  assert.equal(JSON.stringify(p),copy);
});

test('absent optional fields export reference zero defaults but do not become target edits',()=>{
  const p=profile(),missing=p.fields.find(f=>f.index==='hp.1');missing.value=null;missing.editable=false;
  const document=encodeAttributes(p);assert.equal(document.hitpoints.head,0);assert.deepEqual(document._aurora.absentFields,['hitpoints.head']);
  const result=decodeAttributes(document,p);assert.equal(Object.hasOwn(result.values,'hp.1'),false);
  assert.ok(result.ignored.includes('hitpoints.head (absent in source)'));
  document.hitpoints.head=10;assert.throws(()=>decodeAttributes(document,p),/zero export default/);
});
