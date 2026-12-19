'use strict';
// Attribute wire path and control indexes recovered from generated accessors
// and AttributesEditor load/save IL. No native implementation is reused.
const lib=require('./jsfb-append-lib');
const ATTRIBUTES=['Arm Power','Leg Power','Grapple Offense','Running Offense','Aerial Offense','Aerial Range','PS Offense','TS Offense','Strike Reversal','Grapple Reversal','Aerial Reversal','Body Durability','Arm Durability','Leg Durability','PS Defense','TS Defense','Pin Escape','Strength','Stamina','Agility','Movement Speed','Recovery','Special','Finisher'];
const AI=['Combo','Combo Toward','Combo Neutral','Combo Away','Submission','Light Strike','Heavy Strike','Light Grapple','Heavy Grapple','Ground Strike','Ground Grapple','Environment Strike','Environment Grapple','Dive','Ddevil Dive','I.R. Springboard','R.S. Springboard','Limb Target','Running Attack',null,'Dodging','Weapon Use','Table Usage','Possum Attack','Instant Recovery','Ring Escape','Pin Combo'];
const TRAITS=['Egotistical (-) / Prideful (+)','Disrespectful (-) / Respectful (+)','Desperate (-) / Perseverant (+)','Treacherous (-) / Loyal (+)','Cowardly (-) / Bold (+)','Aggressive (-) / Disciplined (+)'];
function pointer(buffer,table,index){
  const field=table&&lib.fieldByIndex(table,index);
  if(!field||field.size<4)throw new Error(`Profile field ${index} is missing or malformed`);
  const relative=buffer.readUInt32LE(field.at),at=field.at+relative;
  if(!relative||at+4>buffer.length)throw new Error(`Profile field ${index} points outside the file`);
  return {field,at};
}
function profileRows(buffer){
  const {root}=lib.readHeader(buffer,'Char');
  return lib.readVector(buffer,pointer(buffer,lib.tableAt(buffer,root),0).at).tables.map(at=>{
    const outer=lib.tableAt(buffer,at),id=outer&&lib.fieldByIndex(outer,0);
    if(!id||id.size<2)throw new Error('Invalid profile roster ID');
    const child=pointer(buffer,outer,1).at;
    return {id:buffer.readUInt16LE(id.at),child};
  });
}
function resolve(buffer,wrestlerId){
  if(!Number.isInteger(wrestlerId)||wrestlerId<0||wrestlerId>65535)throw new Error('wrestlerId must fit uint16');
  const rows=profileRows(buffer),matches=rows.filter(row=>row.id===wrestlerId);
  if(matches.length!==1)throw new Error('Wrestler profile must resolve uniquely');
  const selected=matches[0],attributes=pointer(buffer,lib.tableAt(buffer,selected.child),32);
  const table=lib.tableAt(buffer,attributes.at);
  if(!table||table.fields.some(f=>f.field!==0))throw new Error('Unsupported attribute table shape');
  const vector=pointer(buffer,table,0).at,count=buffer.readUInt32LE(vector);
  if(count<51||count>4096||vector+4+count>buffer.length)throw new Error('Unsupported or truncated attribute vector');
  const child=lib.tableAt(buffer,selected.child);
  function optional(index){return lib.fieldByIndex(child,index)?pointer(buffer,child,index):null;}
  const hp=optional(33),traits=optional(35);
  let hpValues=null,traitValues=null;
  if(hp){
    const table=lib.tableAt(buffer,hp.at);
    if(!table||table.fields.some(f=>f.field>4))throw new Error('Unsupported hit-point table shape');
    hpValues=Array.from({length:5},(_,index)=>{const f=lib.fieldByIndex(table,index);return f?buffer[f.at]:null;});
  }
  if(traits){
    const table=lib.tableAt(buffer,traits.at);
    if(!table||table.fields.some(f=>f.field!==0))throw new Error('Unsupported personality table shape');
    const at=pointer(buffer,table,0).at,count=buffer.readUInt32LE(at);
    if(count<6||count>4096||at+4+count>buffer.length)throw new Error('Unsupported or truncated personality vector');
    traitValues=Buffer.from(buffer.subarray(at+4,at+4+count));
  }
  return {rows,selected,parentField:attributes.field,values:Buffer.from(buffer.subarray(vector+4,vector+4+count)),hp,hpValues,traits,traitValues};
}
function inspectAttributes(buffer,wrestlerId){
  const {values,hpValues,traitValues}=resolve(buffer,wrestlerId);
  const fields=[...values].map((value,index)=>({index,value,min:0,max:255,group:index<24?'Attributes':index<51?'AI tendencies':'Unmapped trailing data',label:index<24?ATTRIBUTES[index]:index<51?(AI[index-24]||'Unmapped AI byte 20'):`Unmapped byte ${index}`,editable:index<51&&index!==43}));
  ['Head','Body','Arms','Legs'].forEach((label,i)=>fields.push({index:`hp.${i+1}`,value:hpValues?.[i+1]??null,min:0,max:255,group:'Hit-point ratios',label,editable:hpValues?.[i+1]!==null&&hpValues?.[i+1]!==undefined}));
  TRAITS.forEach((label,i)=>fields.push({index:`trait.${i}`,value:traitValues?traitValues.readInt8(i):null,min:-100,max:100,group:'Personality',label,editable:!!traitValues}));
  return {wrestlerId,vectorLength:values.length,opaqueHitPointsOverall:hpValues?.[0]??null,personalityVectorLength:traitValues?.length??null,referenceRating:require('./profile-ovr-2k26').calculateRating([...values.subarray(0,24)]),fields};
}
function patchAttributes(buffer,{wrestlerId,changes}={}){
  if(!changes||Array.isArray(changes)||typeof changes!=='object'||!Object.keys(changes).length)throw new Error('Supply changed attribute indexes');
  const document=resolve(buffer,wrestlerId),values=Buffer.from(document.values),hpValues=document.hpValues?.slice(),traitValues=document.traitValues&&Buffer.from(document.traitValues),changed=[];
  if(document.rows.some(row=>row!==document.selected&&row.child===document.selected.child))throw new Error('Shared profile child requires graph cloning before editing');
  for(const [key,value] of Object.entries(changes)){
    if(/^hp\.[1-4]$/.test(key)){
      const index=Number(key.slice(3));
      if(!hpValues||hpValues[index]===null)throw new Error('The hit-point field is absent; its optional presence is preserved');
      if(typeof value!=='number'||!Number.isInteger(value)||value<0||value>255)throw new Error('Hit-point ratios must be uint8 integers');
      if(hpValues[index]!==value){changed.push({index:key,before:hpValues[index],after:value});hpValues[index]=value;}
      continue;
    }
    if(/^trait\.[0-5]$/.test(key)){
      const index=Number(key.slice(6));
      if(!traitValues)throw new Error('Personality traits are absent');
      if(typeof value!=='number'||!Number.isInteger(value)||value< -100||value>100)throw new Error('Personality values must be integers from -100 to 100');
      const before=traitValues.readInt8(index);
      if(before!==value){changed.push({index:key,before,after:value});traitValues.writeInt8(value,index);}
      continue;
    }
    const index=Number(key);
    if(!/^(0|[1-9]\d*)$/.test(key)||!Number.isInteger(index)||index<0||index>=51||index===43)throw new Error(`Attribute index ${key} is not mapped for editing`);
    if(typeof value!=='number'||!Number.isInteger(value)||value<0||value>255)throw new Error(`Attribute ${key} must be a uint8 integer`);
    if(values[index]!==value){changed.push({index,before:values[index],after:value});values[index]=value;}
  }
  if(!changed.length)throw new Error('No attribute values changed');
  let out=Buffer.from(buffer);const allowed=new Set();
  function append(parentField,chunk){
    const at=Math.ceil(out.length/4)*4,next=Buffer.alloc(at+chunk.length);out.copy(next);chunk.copy(next,at);
    next.writeUInt32LE(at-parentField.at,parentField.at);out=next;
    for(let i=0;i<4;i++)allowed.add(parentField.at+i);
  }
  function vectorChunk(bytes){
    const chunk=Buffer.alloc(20+bytes.length);chunk.writeInt32LE(-8);chunk.writeUInt32LE(12,4);
    chunk.writeUInt16LE(6,8);chunk.writeUInt16LE(8,10);chunk.writeUInt16LE(4,12);
    chunk.writeUInt32LE(bytes.length,16);bytes.copy(chunk,20);return chunk;
  }
  if(changed.some(c=>typeof c.index==='number'))append(document.parentField,vectorChunk(values));
  if(changed.some(c=>String(c.index).startsWith('hp.'))){
    const chunk=Buffer.alloc(26);chunk.writeInt32LE(-12);chunk.writeUInt16LE(14,12);chunk.writeUInt16LE(12,14);
    hpValues.forEach((v,i)=>{if(v!==null){chunk[4+i]=v;chunk.writeUInt16LE(4+i,16+i*2);}});
    append(document.hp.field,chunk);
  }
  if(changed.some(c=>String(c.index).startsWith('trait.')))append(document.traits.field,vectorChunk(traitValues));
  for(let i=0;i<buffer.length;i++)if(buffer[i]!==out[i]&&!allowed.has(i))throw new Error('Unrelated original bytes changed');
  const reopened=resolve(out,wrestlerId);
  if(!reopened.values.equals(values)||JSON.stringify(reopened.hpValues)!==JSON.stringify(hpValues??null)||(traitValues&&!reopened.traitValues.equals(traitValues)))throw new Error('Attribute output failed reopen');
  return {buffer:out,changed,profile:inspectAttributes(out,wrestlerId)};
}
module.exports={inspectAttributes,patchAttributes};
