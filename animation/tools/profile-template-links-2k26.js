'use strict';
// Native426/456 -> vtable offsets92/96 -> wire fields44/46.
// Established by CharProfile.UnPackTo and the EntVic import caller.
const fb=require('./jsfb-append-lib');
function u16(value,label){if(!Number.isInteger(value)||value<0||value>65535)throw new Error(label+' must fit uint16');return value;}
function pointer(buffer,table,index){const f=table&&fb.fieldByIndex(table,index);if(!f||f.size<4)throw new Error('Missing profile pointer');const n=buffer.readUInt32LE(f.at),at=f.at+n;if(!n||at+4>buffer.length)throw new Error('Profile pointer outside file');return at;}
function resolve(buffer,wrestlerId){
  u16(wrestlerId,'Wrestler ID');const {root}=fb.readHeader(buffer,'Char');
  const rows=fb.readVector(buffer,pointer(buffer,fb.tableAt(buffer,root),0)).tables.map(at=>{
    const row=fb.tableAt(buffer,at),id=row&&fb.fieldByIndex(row,0);if(!id||id.size<2)throw new Error('Invalid profile ID');
    const child=pointer(buffer,row,1),table=fb.tableAt(buffer,child);if(!table)throw new Error('Invalid profile table');
    return {id:buffer.readUInt16LE(id.at),child,table};
  });
  const selected=rows.filter(row=>row.id===wrestlerId);if(selected.length!==1)throw new Error('Profile must resolve uniquely');
  return {rows,selected:selected[0]};
}
function inspectTemplateLinks(buffer,wrestlerId){const {selected}=resolve(buffer,wrestlerId),values={wrestlerId};for(const [key,index]of [['entranceTemplateId',44],['victoryTemplateId',46]]){const f=fb.fieldByIndex(selected.table,index);if(f&&f.size<2)throw new Error('Malformed profile template field');values[key]=f?buffer.readUInt16LE(f.at):null;}return values;}
function patchTemplateLinks(buffer,{wrestlerId,entranceTemplateId,victoryTemplateId}={}){
  u16(entranceTemplateId,'Entrance template');u16(victoryTemplateId,'Victory template');
  const {rows,selected}=resolve(buffer,wrestlerId),output=Buffer.from(buffer),allowed=new Set(),changes=[];
  if(rows.some(row=>row!==selected&&row.child===selected.child))throw new Error('Shared profile child requires isolated graph cloning');
  for(const [key,index,value]of [['entranceTemplateId',44,entranceTemplateId],['victoryTemplateId',46,victoryTemplateId]]){
    const f=fb.fieldByIndex(selected.table,index);if(!f||f.size<2)throw new Error('Absent template field requires schema-preserving expansion');
    if(rows.some(row=>row!==selected&&f.at<row.child+row.table.osize&&f.at+2>row.child))throw new Error('Profile scalar overlaps another profile');
    const before=buffer.readUInt16LE(f.at);if(before!==value){output.writeUInt16LE(value,f.at);changes.push({key,before,after:value,field:index,at:f.at});}
    allowed.add(f.at);allowed.add(f.at+1);
  }
  for(let i=0;i<buffer.length;i++)if(buffer[i]!==output[i]&&!allowed.has(i))throw new Error('Unrelated profile bytes changed');
  const profile=inspectTemplateLinks(output,wrestlerId);if(profile.entranceTemplateId!==entranceTemplateId||profile.victoryTemplateId!==victoryTemplateId)throw new Error('Template links failed reopen');
  return {buffer:output,profile,changes};
}
function inspectProfileIdentity(buffer,wrestlerId){const {selected}=resolve(buffer,wrestlerId),name=fb.fieldByIndex(selected.table,7);if(!name||name.size<4)throw new Error('Profile name ID is absent');return {...inspectTemplateLinks(buffer,wrestlerId),nameId:buffer.readUInt32LE(name.at)};}
module.exports={inspectTemplateLinks,patchTemplateLinks,inspectProfileIdentity};
