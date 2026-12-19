'use strict';
const crypto=require('node:crypto'),templates=require('./entvic-templates-2k26'),profiles=require('./profile-template-links-2k26');
const ENTRANCE=['ent_entrance_id','ent_title_id','ent_double_title_id','ent_mitb_id','ent_music_id'];
const VICTORY=['vic_victory_face_id','vic_victory_heel_id','vic_title_face_id','vic_title_heel_id','vic_double_title_id','vic_music_id'];
const GFX=['titantron_gfx_id','banner_gfx_id','stage_gfx_id','apron_gfx_id','barricade_gfx_id'];
const MEMBERS=['entrance','victory','movies','profiles'];
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function object(value,label){if(!value||typeof value!=='object'||Array.isArray(value))throw new Error(label+' must be an object');return value;}
function values(input,keys,label){object(input,label);for(const key of Object.keys(input))if(!keys.includes(key))throw new Error('Unsupported '+label+' field: '+key);return Object.fromEntries(keys.map(key=>{const value=input[key]===undefined?0:input[key];if(typeof value!=='number'||!Number.isInteger(value)||value<0||value>0xffffffff)throw new Error(key+' must fit uint32');return [key,value];}));}
function normalize(document){object(document,'EntVic JSON');const top=values(Object.fromEntries(Object.entries(document).filter(([key])=>key!=='gfx_template')),[...ENTRANCE,...VICTORY],'EntVic JSON');return {...top,gfx_template:values(document.gfx_template===undefined?{}:document.gfx_template,GFX,'gfx_template')};}
function inputs(buffers){for(const key of MEMBERS)if(!Buffer.isBuffer(buffers?.[key]))throw new Error('Missing EntVic input '+key);}
function inspectEntVic(buffers,wrestlerId){
 inputs(buffers);profiles.inspectProfileIdentity(buffers.profiles,wrestlerId);const missingTemplates=[];
 function group(key,kind,keys,id=wrestlerId){const matches=templates.inspectTemplates(buffers[key],kind).filter(row=>row.wrestlerId===id);if(matches.length>1)throw new Error('Duplicate '+kind+' template');if(matches.length)return matches[0];missingTemplates.push(key);return {values:Object.fromEntries(keys.map(key=>[key,0])),graph:{fields:{}}};}
 const entrance=group('entrance','entrance',ENTRANCE),victory=group('victory','victory',VICTORY),gfx=group('movies','gfx',GFX,entrance.graph.fields[9]??0);
 return {document:{...entrance.values,...victory.values,gfx_template:gfx.values},missingTemplates};
}
function exportEntVic(buffers,wrestlerId){const result=inspectEntVic(buffers,wrestlerId);if(result.missingTemplates.length)throw new Error('Missing templates: '+result.missingTemplates.join(', '));return result.document;}
function prepareEntVic(buffers,{wrestlerId,document}={}){
  inputs(buffers);const normalized=normalize(document),identity=profiles.inspectProfileIdentity(buffers.profiles,wrestlerId);
  const entrance=templates.upsertTemplate(buffers.entrance,{kind:'entrance',wrestlerId,nameId:identity.nameId,values:Object.fromEntries(ENTRANCE.map(key=>[key,normalized[key]]))});
  const victory=templates.upsertTemplate(buffers.victory,{kind:'victory',wrestlerId,nameId:identity.nameId,values:Object.fromEntries(VICTORY.map(key=>[key,normalized[key]]))});
  const movies=templates.upsertTemplate(buffers.movies,{kind:'gfx',wrestlerId,values:normalized.gfx_template});
  const profile=profiles.patchTemplateLinks(buffers.profiles,{wrestlerId,entranceTemplateId:wrestlerId,victoryTemplateId:wrestlerId});
  const outputs={entrance:entrance.buffer,victory:victory.buffer,movies:movies.buffer,profiles:profile.buffer};
  if(JSON.stringify(exportEntVic(outputs,wrestlerId))!==JSON.stringify(normalized))throw new Error('Coordinated EntVic JSON failed reopen');
  return {outputs,document:normalized,receipt:{wrestlerId,files:Object.fromEntries(MEMBERS.map(key=>[key,{beforeSha256:hash(buffers[key]),afterSha256:hash(outputs[key])}])),operations:{entrance:entrance.operation,victory:victory.operation,movies:movies.operation,profileLinks:profile.changes},scope:'Offline four-buffer preparation; no game acceptance'}};
}
module.exports={normalize,exportEntVic,prepareEntVic,inspectEntVic};
