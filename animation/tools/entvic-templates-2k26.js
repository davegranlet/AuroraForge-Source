'use strict';
// Typed native template graphs, recovered from generated accessors. All old
// bytes except one template-vector parent pointer remain untouched.
const fb=require('./jsfb-append-lib');
const S={entrance:['u16','u32','u8','u64','u32','u32','u32','u32','u32','u16','u16','LightShow','u32','u32'],victory:['u16','u32','u8','u64','u32','u32','u32','u32','u32','u32','u32'],gfx:['u16','u32','u32','u32','u32','u32'],LightShow:['Lights','Lights','Lights','Lights','u32'],Lights:Array(6).fill('Color'),Color:Array(3).fill('u8')};
const W={u8:1,u16:2,u32:4,u64:8},DEPTH={entrance:0,victory:0,gfx:0,LightShow:1,Lights:2,Color:3};
const F={entrance:['ent_entrance_id','ent_title_id','ent_double_title_id','ent_mitb_id','ent_music_id'],victory:['vic_victory_face_id','vic_victory_heel_id','vic_title_face_id','vic_title_heel_id','vic_double_title_id','vic_music_id'],gfx:['titantron_gfx_id','banner_gfx_id','stage_gfx_id','apron_gfx_id','barricade_gfx_id']};
const start=kind=>kind==='gfx'?1:4;
const align=(n,a)=>Math.ceil(n/a)*a;
function uint(value,max,label){if(typeof value!=='number'||!Number.isInteger(value)||value<0||value>max)throw new Error(label+' is outside its unsigned integer range');return value;}
function pointer(b,table,index){const field=table&&fb.fieldByIndex(table,index);if(!field||field.size<4)throw new Error('Missing template pointer');const rel=b.readUInt32LE(field.at),at=field.at+rel;if(!rel||at+4>b.length)throw new Error('Template pointer outside file');return {at,field};}
function read(b,kind){
  if(!F[kind])throw new Error('Choose a supported template kind');
  const {root}=fb.readHeader(b,kind==='entrance'?'Entr':kind==='victory'?'Vict':'Movi'),container=pointer(b,fb.tableAt(b,root),kind==='entrance'?8:kind==='gfx'?1:0),vector=pointer(b,fb.tableAt(b,container.at),0),list=fb.readVector(b,vector.at),seen=new Map(),nodes=[];
  function node(type,at){
    const key=type+':'+at;if(seen.has(key))return seen.get(key);
    const table=Number.isInteger(at)&&at>=8&&fb.tableAt(b,at),schema=S[type];if(!table||table.fields.some(f=>f.field>=schema.length))throw new Error('Unsupported '+type+' table shape');
    const occupied=new Set();for(const f of table.fields){const width=W[schema[f.field]]||4;if(f.rel<4||f.rel+width>table.osize)throw new Error('Malformed template field bounds');for(let i=f.rel;i<f.rel+width;i++){if(occupied.has(i))throw new Error('Overlapping template fields');occupied.add(i);}}
    const item={type,fields:{},at,table};seen.set(key,item);nodes.push(item);
    for(const f of table.fields){const type=schema[f.field],width=W[type];if(f.size<(width||4))throw new Error('Truncated template field');item.fields[f.field]=width?type==='u64'?b.readBigUInt64LE(f.at).toString():b.readUIntLE(f.at,width):node(type,pointer(b,table,f.field).at);}
    return item;
  }
  const rows=list.tables.map(at=>node(kind,at));
  // An absent optional ID is a sentinel, never actor zero; retain its graph.
  return {kind,rows,nodes,parentPointer:vector.field.at};
}
function document(row){return {type:row.type,fields:Object.fromEntries(Object.entries(row.fields).map(([key,value])=>[key,typeof value==='object'?document(value):value]))};}
function inspectTemplates(b,kind){return read(b,kind).rows.map((row,index)=>({index,wrestlerId:row.fields[0]??null,values:Object.fromEntries(F[kind].map((key,i)=>[key,row.fields[i+start(kind)]??0])),graph:document(row)}));}
function upsertTemplate(input,{kind,wrestlerId,nameId,values}={}){
  uint(wrestlerId,65535,'Wrestler ID');if(nameId!==undefined)uint(nameId,0xffffffff,'Profile name ID');
  if(!values||typeof values!=='object'||Array.isArray(values)||!F[kind]||Object.keys(values).some(k=>!F[kind].includes(k)))throw new Error('Unsupported template values');
  for(const key of F[kind])uint(values[key],0xffffffff,key);
  const source=read(input,kind),old=source.rows.map(document),matches=source.rows.filter(row=>row.fields[0]===wrestlerId);
  if(matches.length>1)throw new Error('Duplicate template ID');
  let selected=matches[0],operation='updated';
  if(!selected){if(kind!=='gfx'&&nameId===undefined)throw new Error('A new template requires the profile name ID');selected={type:kind,fields:kind==='gfx'?{0:wrestlerId}:{0:wrestlerId,1:nameId,2:1}};source.rows.push(selected);source.nodes.push(selected);operation='appended';}
  if(kind!=='gfx'){if(nameId!==undefined)selected.fields[1]=nameId;selected.fields[2]=1;}
  F[kind].forEach((key,i)=>selected.fields[i+start(kind)]=values[key]);
  if(kind==='entrance')selected.fields[9]=wrestlerId;
  // Reuse original row layouts when all fields fit. Missing fields are added
  // only to a newly encoded selected row; no stock graph is rebuilt in place.
  const layouts=new Map(),base=align(input.length,8),nodes=source.nodes.slice().sort((a,b)=>DEPTH[a.type]-DEPTH[b.type]);
  let cursor=4+source.rows.length*4;
  for(const row of nodes){
    const schema=S[row.type],original=row.table&&Object.keys(row.fields).every(key=>fb.fieldByIndex(row.table,Number(key))),vt=align(cursor,2);
    let at,bytes,offsets={},vbytes;
    if(original){vbytes=Buffer.from(input.subarray(row.table.vtable,row.table.vtable+row.table.vsize));at=align(vt+vbytes.length,8)+(row.at%8);bytes=row.table.osize;for(const f of row.table.fields)offsets[f.field]=f.at-row.at;}
    else{vbytes=Buffer.alloc(4+schema.length*2);at=align(vt+vbytes.length,8);bytes=4;for(let i=0;i<schema.length;i++)if(Object.hasOwn(row.fields,i)){const width=W[schema[i]]||4;bytes=align(bytes,width);offsets[i]=bytes;bytes+=width;}bytes=align(bytes,8);vbytes.writeUInt16LE(vbytes.length);vbytes.writeUInt16LE(bytes,2);for(const [key,value]of Object.entries(offsets))vbytes.writeUInt16LE(value,4+Number(key)*2);}
    layouts.set(row,{vt,at,bytes,offsets,vbytes,original});cursor=at+bytes;
  }
  if(cursor>64*1024*1024)throw new Error('Template graph exceeds supported size');
  const output=Buffer.alloc(base+cursor);input.copy(output);output.writeUInt32LE(source.rows.length,base);
  function reference(pos,row){const delta=base+layouts.get(row).at-pos;if(delta<=0||delta>0xffffffff)throw new Error('Invalid forward template reference');output.writeUInt32LE(delta,pos);}
  source.rows.forEach((row,i)=>reference(base+4+i*4,row));
  for(const row of nodes){const l=layouts.get(row),at=base+l.at;l.vbytes.copy(output,base+l.vt);if(l.original)input.copy(output,at,row.at,row.at+l.bytes);output.writeInt32LE(l.at-l.vt,at);
    for(const [key,value]of Object.entries(row.fields)){const type=S[row.type][key],pos=at+l.offsets[key];if(type==='u64')output.writeBigUInt64LE(BigInt(value),pos);else if(W[type])output.writeUIntLE(value,pos,W[type]);else reference(pos,value);}
  }
  output.writeUInt32LE(base-source.parentPointer,source.parentPointer);
  const reopened=read(output,kind),changedIndex=source.rows.indexOf(selected);
  for(let i=0;i<old.length;i++)if(i!==changedIndex&&JSON.stringify(document(reopened.rows[i]))!==JSON.stringify(old[i]))throw new Error('Unrelated template changed');
  if(JSON.stringify(document(reopened.rows[changedIndex]))!==JSON.stringify(document(selected)))throw new Error('Template failed reopen');
  const p=source.parentPointer;if(!input.subarray(0,p).equals(output.subarray(0,p))||!input.subarray(p+4).equals(output.subarray(p+4,input.length)))throw new Error('Unrelated original bytes changed');
  return {buffer:output,operation,index:changedIndex,parentPointer:p,profile:inspectTemplates(output,kind)[changedIndex]};
}
module.exports={inspectTemplates,upsertTemplate};
