'use strict';
// Typed BDATA25 wire schema recovered from Tribute 26 generated accessors.
// Preserve opaque field labels and optional presence; no guessed pointer scan.
const flat=require('./jsfb-append-lib');
const TYPES=Object.freeze({
  TBLM:[['unk_1','v:INTBLM1'],['unk_2','v:u16'],['unk_3','v:u16'],['unk_4new','v:NEWTBL1'],['unk_4','v:INTBLM2'],['unk_5','v:u16'],['unk_6','v:u8']],
  INTBLM1:[['move_id','u16'],['unk_1','u8'],['unk_2','u8'],['hide_id','u64'],['unk_4','Tbl2']],
  NEWTBL1:[['unk_1','v:u16'],['unk_2','INNEWTBL1']],
  INNEWTBL1:[['unk_1','u8'],['unk_2','u8'],['unk_3','u8']],
  INTBLM2:[['unk_1','u32'],['unk_2','v:TBl1']],
  TBl1:[['move_id','u16'],['unk_1','Tbl2']],
  Tbl2:[['unk_1','u8'],['unk_2','u8'],['unk_3','u8']],
});
const WIDTH={u8:1,u16:2,u32:4,u64:8},FORMAT='aurora-2k26-moveset-graph/v1';
const align=(n,a)=>Math.ceil(n/a)*a;
function scalar(type,value){
  if(type==='u64'){
    if(typeof value!=='string'||!(/^(?:0x[0-9a-f]+|\d+)$/i.test(value)))throw new Error('u64 values require integer-safe strings');
    const n=BigInt(value);if(n<0n||n>0xffffffffffffffffn)throw new Error('u64 outside range');return n.toString();
  }
  if(typeof value!=='number'||!Number.isInteger(value)||value<0||value>=2**(WIDTH[type]*8))throw new Error(`Invalid ${type} value`);
  return value;
}
function pointer(b,field){
  if(!field||field.size<4)throw new Error('Missing moveset pointer');
  const offset=b.readUInt32LE(field.at),at=field.at+offset;
  if(!offset||at+4>b.length)throw new Error('Moveset pointer outside file');return at;
}
function roster(b){
  const {root}=flat.readHeader(b,'Char'),table=flat.tableAt(b,root);
  return flat.readVector(b,pointer(b,flat.fieldByIndex(table,0))).tables.flatMap((at,index)=>{
    const row=flat.tableAt(b,at),id=row&&flat.fieldByIndex(row,0),child=row&&flat.fieldByIndex(row,1);
    if(!id)return []; // the optional-ID sentinel is not a wrestler
    if(id.size<2||!child)throw new Error(`Malformed moveset row ${index}`);
    return [{id:b.readUInt16LE(id.at),index,pointer:child,at:pointer(b,child)}];
  });
}
function selected(b,id){
  if(!Number.isInteger(id)||id<0||id>65535)throw new Error('Wrestler ID must fit uint16');
  const rows=roster(b).filter(row=>row.id===id);if(rows.length!==1)throw new Error('Moveset wrestler must resolve uniquely');return rows[0];
}
function readMoveset(b,wrestlerId){
  const row=selected(b,wrestlerId),nodes={},seen=new Map(),active=new Set();
  function read(type,at){
    const key=type+':'+at;if(active.has(key))throw new Error('Cyclic moveset graph');if(seen.has(key))return seen.get(key);
    if(seen.size>=20000)throw new Error('Moveset graph exceeds node limit');
    const id='n'+seen.size;seen.set(key,id);active.add(key);
    const node={type};nodes[id]=node;
    if(type.startsWith('v:')){
      const itemType=type.slice(2),width=WIDTH[itemType]||4;
      if(at<0||at+4>b.length)throw new Error('Moveset vector outside file');const count=b.readUInt32LE(at);
      if(count>100000||at+4+count*width>b.length)throw new Error('Truncated moveset vector');
      node.values=Array.from({length:count},(_,i)=>{
        const pos=at+4+i*width;if(WIDTH[itemType])return itemType==='u64'?b.readBigUInt64LE(pos).toString():b.readUIntLE(pos,width);
        const rel=b.readUInt32LE(pos);return rel?read(itemType,pos+rel):null;
      });
    }else{
      const schema=TYPES[type],table=flat.tableAt(b,at);if(!schema||!table||table.fields.some(f=>f.field>=schema.length))throw new Error(`Unsupported ${type} table shape`);
      node.fields={};
      schema.forEach(([name,kind],index)=>{
        const field=flat.fieldByIndex(table,index);if(!field)return;
        const width=WIDTH[kind];if(width){if(field.size<width)throw new Error(`Truncated ${type}.${name}`);node.fields[name]=kind==='u64'?b.readBigUInt64LE(field.at).toString():b.readUIntLE(field.at,width);}
        else node.fields[name]=read(kind,pointer(b,field));
      });
    }
    active.delete(key);return id;
  }
  const root=read('TBLM',row.at);
  return {format:FORMAT,sourceWrestlerId:wrestlerId,root,nodes};
}
function normalize(document){
  if(document?.format!==FORMAT||!document.nodes||Array.isArray(document.nodes)||Object.keys(document.nodes).length>20000)throw new Error('Unsupported moveset graph document');
  const nodes={},seen=new Map(),active=new Set();
  function visit(oldId,type){
    if(typeof oldId!=='string'||!Object.hasOwn(document.nodes,oldId))throw new Error('Missing moveset node reference');
    if(active.has(oldId))throw new Error('Cyclic moveset graph');
    if(seen.has(oldId)){const id=seen.get(oldId);if(nodes[id].type!==type)throw new Error('Conflicting moveset node types');return id;}
    const old=document.nodes[oldId];if(!old||old.type!==type)throw new Error('Incorrect moveset node type');
    const id='n'+seen.size;seen.set(oldId,id);active.add(oldId);const node={type};nodes[id]=node;
    if(type.startsWith('v:')){
      if(!Array.isArray(old.values)||old.values.length>100000)throw new Error('Invalid moveset vector');
      const item=type.slice(2);node.values=old.values.map(value=>WIDTH[item]?scalar(item,value):value===null?null:visit(value,item));
    }else{
      const schema=TYPES[type];if(!schema||!old.fields||Array.isArray(old.fields)||typeof old.fields!=='object'||Object.keys(old.fields).some(key=>!schema.some(([name])=>name===key)))throw new Error(`Unknown ${type} fields`);
      node.fields={};schema.forEach(([name,kind])=>{if(Object.hasOwn(old.fields,name))node.fields[name]=WIDTH[kind]?scalar(kind,old.fields[name]):visit(old.fields[name],kind);});
    }
    active.delete(oldId);return id;
  }
  const root=visit(document.root,'TBLM');
  if(seen.size!==Object.keys(document.nodes).length)throw new Error('Unreachable moveset nodes must be removed');
  return {format:FORMAT,sourceWrestlerId:document.sourceWrestlerId,root,nodes};
}
function encode(document){
  const graph=normalize(document),ids=Object.keys(graph.nodes),edges=new Map(),indegree=new Map(ids.map(id=>[id,0]));
  for(const id of ids){
    const node=graph.nodes[id],refs=node.type.startsWith('v:')?(WIDTH[node.type.slice(2)]?[]:node.values.filter(v=>v!==null)):TYPES[node.type].flatMap(([name,type])=>!WIDTH[type]&&Object.hasOwn(node.fields,name)?[node.fields[name]]:[]);
    edges.set(id,refs);for(const ref of refs)indegree.set(ref,indegree.get(ref)+1);
  }
  const queue=ids.filter(id=>!indegree.get(id)),order=[];
  for(let i=0;i<queue.length;i++){const id=queue[i];order.push(id);for(const ref of edges.get(id)){indegree.set(ref,indegree.get(ref)-1);if(!indegree.get(ref))queue.push(ref);}}
  if(order.length!==ids.length)throw new Error('Cyclic moveset graph');
  let cursor=0;const layouts={};
  for(const id of order){
    const node=graph.nodes[id];
    if(node.type.startsWith('v:')){cursor=align(cursor,4);const at=cursor;cursor+=4+node.values.length*(WIDTH[node.type.slice(2)]||4);layouts[id]={at};}
    else{
      const schema=TYPES[node.type],vtable=align(cursor,2),at=align(vtable+4+schema.length*2,8),offsets={};let bytes=4;
      for(const [name,type]of schema)if(Object.hasOwn(node.fields,name)){const width=WIDTH[type]||4;bytes=align(bytes,width);offsets[name]=bytes;bytes+=width;}
      const size=align(bytes,8);layouts[id]={at,vtable,offsets,size};cursor=at+size;
    }
  }
  if(cursor>64*1024*1024)throw new Error('Encoded moveset exceeds 64 MiB');const buffer=Buffer.alloc(cursor);
  function write(type,value,at){if(type==='u64')buffer.writeBigUInt64LE(BigInt(value),at);else buffer.writeUIntLE(value,at,WIDTH[type]);}
  function ref(at,id){const delta=layouts[id].at-at;if(delta<=0||delta>0xffffffff)throw new Error('Moveset pointer is not forward');buffer.writeUInt32LE(delta,at);}
  for(const id of order){
    const node=graph.nodes[id],layout=layouts[id],at=layout.at;
    if(node.type.startsWith('v:')){const item=node.type.slice(2),width=WIDTH[item]||4;buffer.writeUInt32LE(node.values.length,at);node.values.forEach((value,i)=>{const pos=at+4+i*width;if(WIDTH[item])write(item,value,pos);else if(value!==null)ref(pos,value);});}
    else{
      const schema=TYPES[node.type];buffer.writeInt32LE(at-layout.vtable,at);buffer.writeUInt16LE(4+schema.length*2,layout.vtable);buffer.writeUInt16LE(layout.size,layout.vtable+2);
      schema.forEach(([name,type],index)=>{if(!Object.hasOwn(node.fields,name))return;const offset=layout.offsets[name];buffer.writeUInt16LE(offset,layout.vtable+4+index*2);if(WIDTH[type])write(type,node.fields[name],at+offset);else ref(at+offset,node.fields[name]);});
    }
  }
  return {buffer,rootOffset:layouts[graph.root].at,graph};
}
function replaceMoveset(input,wrestlerId,document){
  const row=selected(input,wrestlerId),encoded=encode(document),base=align(input.length,8),out=Buffer.alloc(base+encoded.buffer.length);input.copy(out);encoded.buffer.copy(out,base);
  out.writeUInt32LE(base+encoded.rootOffset-row.pointer.at,row.pointer.at);
  const reopened=readMoveset(out,wrestlerId),expected={...encoded.graph,sourceWrestlerId:wrestlerId};
  if(JSON.stringify(reopened)!==JSON.stringify(expected))throw new Error('Moveset graph failed reopen');
  const p=row.pointer.at;if(!input.subarray(0,p).equals(out.subarray(0,p))||!input.subarray(p+4).equals(out.subarray(p+4,input.length)))throw new Error('Unrelated source bytes changed');
  return {buffer:out,graph:reopened,parentPointer:p};
}
module.exports={readMoveset,replaceMoveset,listWrestlers:buffer=>roster(buffer).map(row=>row.id),normalize,FORMAT};
