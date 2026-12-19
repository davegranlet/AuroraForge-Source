'use strict';
// Named groups recovered from GetAttributesFromJson / CharProfileParametersToJson.
// This transfers mapped attributes only, never a whole character profile.
const ATTR=['Arm Power','Leg Power','Grap Offense','Run Offense','Aerial Offense','Aerial Range','PS Offense','TS Offense','S Reversal','G Reversal','A Reversal','B Durability','A Durability','L Durability','PS Defense','TS Defense','Pin Escape','Strength','Stamina','Agility','Mov Speed','Recovery','Special','Finisher'];
// The reference JSON names for indexes 33/34 are reversed relative to its UI.
// Keep the measured JSON mapping so JSON round trips do not swap stored bytes.
const AI=['Combo','Combo Tow','Combo Neut','Combo Away','Submission','Light Strike','Heavy Strike','Light Grapple','Heavy Grap','Ground Grap','Ground Strike','Env Strike','Env Grapple','Dive','Ddevil Dive','I.R. Springb','R.S. Springb','Limb Target','Run. Attack',null,'Dodging','Weapon Use','Table Usage','Possum Attack','Instant recov','Ring Escape','Pin Combo'];
const TRAITS=['Egotistical - Prideful','Disrespectful - Respectful','Desperate - Perseverant','Treacherous - Loyal','Cowardly - Bold','Aggressive - Disicplined'];
const GROUPS={attributes:ATTR.map((key,index)=>[key,String(index)]),'AI attributes':AI.flatMap((key,index)=>key?[[key,String(index+24)]]:[]),hitpoints:['head','body','arms','legs'].map((key,index)=>[key,`hp.${index+1}`]),personality_traits:TRAITS.map((key,index)=>[key,`trait.${index}`])};
function encodeAttributes(profile){
  const document={_aurora:{kind:'mapped-attributes',version:1,sourceWrestlerId:profile.wrestlerId,absentFields:[],hitpointsOverallPresent:profile.opaqueHitPointsOverall!==null&&profile.opaqueHitPointsOverall!==undefined,limits:'Mapped groups only. Absent source fields use reference-format zero defaults and are not applied by Aurora. Unknown profile data is not transferred; the reference JSON Ground Grap/Ground Strike names follow its observed wire order.'}};
  for(const [group,pairs] of Object.entries(GROUPS)){
    const data={};
    for(const [key,index] of pairs){
      const field=profile.fields.find(f=>String(f.index)===index);
      if(field?.value!==null&&field?.value!==undefined)data[key]=field.value;
      else {data[key]=0;document._aurora.absentFields.push(`${group}.${key}`);}
    }
    if(Object.keys(data).length){
      // The reference reader requests this key even when the optional source
      // scalar is absent. The fallback is export metadata only, never a write.
      if(group==='hitpoints')data.overall=profile.opaqueHitPointsOverall??0;
      document[group]=data;
    }
  }
  return document;
}
function decodeAttributes(document,profile){
  if(!document||Array.isArray(document)||typeof document!=='object')throw new Error('Attribute JSON must be an object');
  const values={},ignored=[];
  const absent=new Set(document._aurora?.kind==='mapped-attributes'&&document._aurora?.version===1&&Array.isArray(document._aurora.absentFields)?document._aurora.absentFields:[]);
  for(const [group,data] of Object.entries(document)){
    if(!Object.hasOwn(GROUPS,group)){ignored.push(group);continue;}
    if(!data||Array.isArray(data)||typeof data!=='object')throw new Error(`Attribute JSON ${group} must be an object`);
    const map=new Map(GROUPS[group]);
    if(group==='personality_traits')map.set('Aggressive - Disciplined','trait.5');
    for(const [key,value] of Object.entries(data)){
      const index=map.get(key);if(index===undefined){ignored.push(`${group}.${key}`);continue;}
      if(absent.has(`${group}.${key}`)){
        if(value!==0)throw new Error(`Absent source field ${group}.${key} must retain its zero export default`);
        ignored.push(`${group}.${key} (absent in source)`);continue;
      }
      if(Object.hasOwn(values,index))throw new Error(`Ambiguous duplicate attribute key for ${index}`);
      const field=profile.fields.find(f=>String(f.index)===index);
      if(!field?.editable)throw new Error(`${group}.${key} cannot be applied to an absent or unmapped target field`);
      if(typeof value!=='number'||!Number.isInteger(value)||(value!==field.value&&(value<field.min||value>field.max)))throw new Error(`Invalid ${group}.${key}; expected an integer from ${field.min} to ${field.max}`);
      values[index]=value;
    }
  }
  if(!Object.keys(values).length)throw new Error('JSON contains no supported mapped attribute values');
  return {values,ignored,fieldCount:Object.keys(values).length};
}
module.exports={encodeAttributes,decodeAttributes,GROUPS};
