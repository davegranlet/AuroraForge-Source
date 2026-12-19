'use strict';

// Uses Aurora's existing native helper for the game's codec. No editor binary
// or Python runtime participates in reading/writing ADefs.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const zlibContainer = require('./adefs-container');
const {parsePayload,renameIdentity,rescaleFrameTimes,serializePayload} = require('./adefs-payload');
// The cap exists to bound allocation, not to reject real files. The 2K26
// AnimSystem\wwe\wwe.adefs expands to ~131 MB, so 64 MiB rejected a shipping
// file; raised to 256 MiB (2026-11-10, thumbtack count investigation).
const MAX_BYTES = 256 * 1024 * 1024;
function header(raw) {
  if (raw.length < 24 || raw.toString('ascii',0,4) !== '_rev' || raw.readUInt32LE(4) !== 6 || raw.toString('ascii',8,12) !== 'czis' || raw.toString('ascii',16,20) !== 'uzis') throw Error('Unsupported ADefs wrapper');
  const compressedBytes = raw.readUInt32LE(12), expandedBytes = raw.readUInt32LE(20);
  if (compressedBytes !== raw.length - 24 || !compressedBytes || !expandedBytes || expandedBytes > MAX_BYTES) throw Error('Invalid ADefs envelope sizes');
  return {compressedBytes,expandedBytes};
}
function withHelper(options, fn) {
  const repo = path.resolve(__dirname,'../..');
  const helperPath = options.helperPath || path.join(repo,'umbrella-app/app/tools/cak-helper/AuroraCakHelper.exe');
  const oodlePath = options.oodlePath;
  if (!options.workRoot || !oodlePath) throw Error('Oodle ADefs require explicit --work and --oodle paths');
  if (!fs.existsSync(helperPath) || !fs.existsSync(oodlePath)) throw Error('Aurora CAK helper or game codec DLL is missing');
  const workRoot = path.resolve(options.workRoot);
  fs.mkdirSync(workRoot,{recursive:true});
  const scratch = fs.mkdtempSync(path.join(workRoot,'adefs-'));
  function run(request) {
    const requestPath = path.join(scratch,'request.json');
    fs.writeFileSync(requestPath,JSON.stringify({...request,oodlePath}));
    // 60 s was not enough for the 131 MB AnimSystem adefs (Oodle decode of a
    // single 131 MB member); raised to 10 min for large payloads.
    const result = cp.spawnSync(helperPath,[requestPath],{encoding:'utf8',windowsHide:true,timeout:600000,maxBuffer:16*1024*1024});
    if (result.error || result.status !== 0) throw Error(`Aurora codec failed: ${result.error?.message || result.stderr || result.stdout}`);
    let report; try {report = JSON.parse(result.stdout);} catch {throw Error('Aurora helper returned invalid JSON');}
    return report;
  }
  try {return fn({scratch,run});} finally {fs.rmSync(scratch,{recursive:true,force:true});}
}
function decode(raw, options = {}) {
  const sizes = header(raw);
  if (raw[24] === 0x78) return {...zlibContainer.decode(raw),codec:'zlib'};
  const payload = withHelper(options,({scratch,run}) => {
    const archivePath = path.join(scratch,'wrapped.adefs'); fs.writeFileSync(archivePath,raw);
    const report = run({archivePath,outputRoot:scratch,archiveKey:0,overwrite:false,entries:[{id:0,offset:24,storedSize:sizes.compressedBytes,expandedSize:sizes.expandedBytes,compressed:true,protected:false,relativePath:'payload.bin'}]});
    if (report.results?.length !== 1 || !report.results[0].Ok) throw Error('Aurora ADefs decode was not verified');
    const result = fs.readFileSync(path.join(scratch,'payload.bin'));
    if (result.length !== sizes.expandedBytes) throw Error('ADefs decode length mismatch');
    return result;
  });
  return {...sizes,version:6,codec:'oodle',payload};
}
function encode(payload, codec, options = {}) {
  if (!Buffer.isBuffer(payload) || !payload.length || payload.length > MAX_BYTES) throw Error('Invalid ADefs payload size');
  if (codec === 'zlib') return zlibContainer.encode(payload);
  if (codec !== 'oodle') throw Error(`Unsupported ADefs codec ${codec}`);
  const compressed = withHelper(options,({scratch,run}) => {
    const inputPath = path.join(scratch,'payload.bin'), outputPath = path.join(scratch,'compressed.bin');
    fs.writeFileSync(inputPath,payload);
    const report = run({action:'compress',inputPath,outputPath,compressor:8,level:4});
    if (!report.Ok || !report.RoundTripVerified) throw Error('Aurora ADefs compression failed round-trip');
    return fs.readFileSync(outputPath);
  });
  const out = Buffer.alloc(24 + compressed.length);
  out.write('_rev',0);out.writeUInt32LE(6,4);out.write('czis',8);out.writeUInt32LE(compressed.length,12);out.write('uzis',16);out.writeUInt32LE(payload.length,20);compressed.copy(out,24);
  if (!decode(out,options).payload.equals(payload)) throw Error('ADefs output round-trip mismatch');
  return out;
}
// Stock 2K26 ADefs can carry a single argument of type 6 at a 4-byte width.
// The strict grammar rejects it, so fall back once and record that the file
// needed the wider type-6 reading. This is read-only: nothing is rewritten.
function parseAny(payload, options = {}) {
  if (options.type6Width4 === true) return { parsed: parsePayload(payload, { type6Width4: true }), type6Width4: true };
  try { return { parsed: parsePayload(payload), type6Width4: false }; }
  catch (error) {
    if (!/Unsupported argument type 6\b/.test(String(error && error.message))) throw error;
    return { parsed: parsePayload(payload, { type6Width4: true }), type6Width4: true };
  }
}
function inspect(file,options = {}) {
  const raw = fs.readFileSync(file), decoded = decode(raw,options);
  const parsedAny = parseAny(decoded.payload, options), parsed = parsedAny.parsed;
  return {file:path.resolve(file),codec:decoded.codec,type6Width4:parsedAny.type6Width4,containerBytes:raw.length,payloadBytes:decoded.payload.length,argumentCount:parsed.arguments.length,catalogEnd:parsed.catalogEnd,definitionCount:parsed.definitions.length,eventCount:parsed.definitions.flatMap(d=>d.states).reduce((n,s)=>n+s.events.length,0),definitions:parsed.definitions.map(d=>({states:d.states.map(s=>({name:s.fields['3746237326'],clips:[s.node['3196319741'],s.node['2654933132']],events:s.events.length}))}))};
}
function renameFile(input,output,from,to,options = {}) {
  if (fs.existsSync(output)) throw Error('Refusing to overwrite ADefs output');
  const raw=fs.readFileSync(input), decoded=decode(raw,options);
  const renamed=renameIdentity(decoded.payload,from,to);
  const encoded=renamed.output.equals(decoded.payload) ? raw : encode(renamed.output,decoded.codec,options);
  fs.writeFileSync(output,encoded,{flag:'wx'});
  return {input:path.resolve(input),output:path.resolve(output),stringsChanged:renamed.edits.length,bytes:encoded.length};
}
function rescaleFile(input,output,newEnd,options = {}) {
  if (fs.existsSync(output)) throw Error('Refusing to overwrite ADefs output');
  const raw=fs.readFileSync(input), decoded=decode(raw,options);
  const rescaled=rescaleFrameTimes(decoded.payload,newEnd);
  const encoded=rescaled.output.equals(decoded.payload) ? raw : encode(rescaled.output,decoded.codec,options);
  fs.writeFileSync(output,encoded,{flag:'wx'});
  return {input:path.resolve(input),output:path.resolve(output),codec:decoded.codec,oldEnd:rescaled.oldEnd,newEnd:rescaled.newEnd,definitions:rescaled.definitions,triggers:rescaled.triggers,maxTrigger:rescaled.maxTrigger,bytes:encoded.length};
}
function carryFieldOrder(target, source) {
  if (!target || !source || !Array.isArray(target.definitions) || !Array.isArray(source.definitions)
      || target.definitions.length !== source.definitions.length) throw Error('Definition structure must retain the source field layout');
  for (let di=0;di<source.definitions.length;di++) {
    const a=target.definitions[di]?.states, b=source.definitions[di]?.states;
    if (!Array.isArray(a) || !Array.isArray(b) || a.length!==b.length) throw Error(`State layout changed in definition ${di}`);
    for(let si=0;si<b.length;si++) {
      for(const key of ['fields','node']) {
        const order=source.definitions[di].states[si][key]?.__fieldOrder;
        if(!Array.isArray(order)) throw Error(`Missing measured key order for definition ${di}, state ${si}, ${key}`);
        Object.defineProperty(a[si][key],'__fieldOrder',{value:[...order],enumerable:false,configurable:true});
      }
      const fromDtt=source.definitions[di].states[si].dtt, toDtt=a[si].dtt;
      if(!Array.isArray(fromDtt)||!Array.isArray(toDtt)||fromDtt.length!==toDtt.length) throw Error(`DTT layout changed in definition ${di}, state ${si}`);
      for(let ti=0;ti<fromDtt.length;ti++) Object.defineProperty(toDtt[ti],'__fieldOrder',{value:[...fromDtt[ti].__fieldOrder],enumerable:false,configurable:true});
    }
  }
}
function semanticForRoundTrip(model) {
  // These are measured byte offsets emitted by parsePayload. The serializer
  // recomputes them whenever arguments are appended, so they are not semantic.
  return {
    version: model.version,
    arguments: model.arguments.map(({start,end,...argument})=>argument),
    definitions: model.definitions,
  };
}
function writeModelFile(input,modelFile,output,options={}) {
  if(path.resolve(input)===path.resolve(output)) throw Error('Refusing to overwrite ADefs input');
  if(fs.existsSync(output)) throw Error('Refusing to overwrite ADefs output');
  const raw=fs.readFileSync(input), decoded=decode(raw,options), source=parsePayload(decoded.payload);
  let model; try { model=JSON.parse(fs.readFileSync(modelFile,'utf8')); } catch(error) { throw Error(`Invalid ADefs model JSON: ${error.message}`); }
  if(model?.schema!=='aurora-adefs-payload/v1'||model.version!==1||!Array.isArray(model.arguments)||!Array.isArray(model.definitions)) throw Error('Model JSON must use aurora-adefs-payload/v1');
  carryFieldOrder(model,source);
  const payload=serializePayload(model);
  const checked=parsePayload(payload);
  const sameSemantic=JSON.stringify(semanticForRoundTrip(model))===JSON.stringify(semanticForRoundTrip(checked));
  if(!sameSemantic) throw Error('Serialized ADefs graph does not match requested model');
  const result=payload.equals(decoded.payload)?raw:encode(payload,decoded.codec,options);
  const verify=decode(result,options);
  if(!verify.payload.equals(payload)) throw Error('Written ADefs failed decode verification');
  fs.writeFileSync(output,result,{flag:'wx'});
  return {input:path.resolve(input),model:path.resolve(modelFile),output:path.resolve(output),codec:decoded.codec,definitions:checked.definitions.length,states:checked.definitions.reduce((n,d)=>n+d.states.length,0),events:checked.definitions.flatMap(d=>d.states).reduce((n,s)=>n+s.events.length,0),payloadBytes:payload.length,byteIdenticalPayload:payload.equals(decoded.payload),bytes:result.length};
}
// --- Field-level editing -----------------------------------------------------
// Every semantic value is addressable by a path, for example:
//   definitions[0].states[0].node.2027243719
//   definitions[0].states[0].events[2].triggers[0].value
//   arguments[5].value
// Measured byte offsets (argument start/end) are recomputed by the serializer and are not
// editable. An edit replaces one existing value; nothing is added, removed or retyped.
const LEAF = {kind:'leaf'};
const EDIT_TREE = {
  kind:'object',
  props:{
    arguments:{kind:'array',item:{kind:'object',props:{guid:LEAF,type:LEAF,value:LEAF}}},
    definitions:{kind:'array',item:{kind:'object',props:{
      states:{kind:'array',item:{kind:'object',props:{
        fields:{kind:'map'},
        syncGlobal:LEAF,
        dtt:{kind:'array',item:{kind:'map'}},
        nodeType:LEAF,
        nodeFlag:LEAF,
        node:{kind:'map'},
        events:{kind:'array',item:{kind:'object',props:{
          guid:LEAF,value1:LEAF,flag:LEAF,value2:LEAF,value3:LEAF,
          triggers:{kind:'array',item:{kind:'object',props:{hash:LEAF,value:LEAF}}},
          argumentIndices:{kind:'array',item:LEAF}
        }}}
      }}}
    }}}
  }
};
function parseFieldPath(path) {
  if(typeof path!=='string'||!path) throw Error('An ADefs field path is required');
  const tokens=[];
  for(const segment of path.split('.')) {
    const indexed=segment.match(/^([A-Za-z_][A-Za-z0-9_]*)((?:\[\d+\])*)$/);
    if(indexed) {
      tokens.push({type:'name',value:indexed[1]});
      for(const found of indexed[2].matchAll(/\[(\d+)\]/g)) tokens.push({type:'index',value:Number(found[1])});
      continue;
    }
    if(/^\d+$/.test(segment)) {tokens.push({type:'name',value:segment});continue;}
    throw Error(`Unsupported ADefs field path: ${path}`);
  }
  return tokens;
}
function resolveFieldTarget(model,path) {
  const tokens=parseFieldPath(path);
  let current=model,node=EDIT_TREE,parent=null,key='';
  for(const token of tokens) {
    if(token.type==='index') {
      if(node.kind!=='array'||!Array.isArray(current)) throw Error(`${path} is not an array position`);
      if(token.value>=current.length) throw Error(`${path}: index ${token.value} is out of range (${current.length} entries)`);
      parent=current;key=token.value;current=current[token.value];node=node.item;
      continue;
    }
    if(node.kind==='map') {
      if(!Object.hasOwn(current,token.value)) throw Error(`${path}: the file does not contain the field ${token.value}`);
      parent=current;key=token.value;current=current[token.value];node=LEAF;
      continue;
    }
    if(node.kind!=='object'||!Object.hasOwn(node.props,token.value)) throw Error(`${path}: unsupported ADefs field ${token.value}`);
    if(!Object.hasOwn(current,token.value)) throw Error(`${path}: the file does not contain this field`);
    parent=current;key=token.value;current=current[token.value];node=node.props[token.value];
  }
  if(node.kind!=='leaf') throw Error(`${path} names a group of values, not one value`);
  return {parent,key,current};
}
function coerceFieldValue(path,current,value) {
  if(typeof current==='boolean') {
    if(typeof value!=='boolean') throw Error(`${path} takes true or false`);
    return value;
  }
  if(typeof current==='number') {
    const number=typeof value==='number'?value:Number(String(value).trim());
    if(!Number.isFinite(number)) throw Error(`${path} takes a number`);
    if(/\.nodeType$/.test(path)&&number!==1) throw Error(`${path}: this format supports node type 1 only, so it cannot be changed; nothing was written.`);
    return number;
  }
  if(typeof current==='string') {
    if(typeof value!=='string') throw Error(`${path} takes text`);
    if(value.includes('\0')) throw Error(`${path} must not contain NUL`);
    return value;
  }
  throw Error(`${path} is not a single editable value`);
}
function applyFieldEdits(model,edits) {
  if(!Array.isArray(edits)||!edits.length) throw Error('No field changes were supplied');
  const applied=[];
  for(const edit of edits) {
    const path=String(edit&&edit.path||'');
    const target=resolveFieldTarget(model,path);
    const next=coerceFieldValue(path,target.current,edit.value);
    if(next===target.current) continue;
    target.parent[target.key]=next;
    applied.push({path,from:target.current,to:next});
  }
  return applied;
}
function collectFieldEntries(model) {
  const entries=[];
  const add=(path,group,value)=>entries.push({path,group,kind:typeof value,value});
  const readOnly=(path,group,value,reason)=>entries.push({path,group,kind:typeof value,value,readOnly:true,reason});
  (model.arguments||[]).forEach((argument,ai)=>{
    add(`arguments[${ai}].guid`,'argument',argument.guid);
    add(`arguments[${ai}].type`,'argument',argument.type);
    add(`arguments[${ai}].value`,'argument',argument.value);
    readOnly(`arguments[${ai}].start`,'argument',argument.start,'Recomputed byte offset; the serializer recalculates it on every save.');
    readOnly(`arguments[${ai}].end`,'argument',argument.end,'Recomputed byte offset; the serializer recalculates it on every save.');
  });
  (model.definitions||[]).forEach((definition,di)=>{
    (definition.states||[]).forEach((state,si)=>{
      const base=`definitions[${di}].states[${si}]`,group=`definition ${di + 1} / state ${si + 1}`;
      add(`${base}.syncGlobal`,group,state.syncGlobal);
      add(`${base}.nodeType`,group,state.nodeType);
      add(`${base}.nodeFlag`,group,state.nodeFlag);
      for(const key of Object.keys(state.fields||{})) add(`${base}.fields.${key}`,group,state.fields[key]);
      for(const key of Object.keys(state.node||{})) add(`${base}.node.${key}`,group,state.node[key]);
      (state.dtt||[]).forEach((item,ji)=>{
        for(const key of Object.keys(item||{})) add(`${base}.dtt[${ji}].${key}`,`${group} / dtt ${ji + 1}`,item[key]);
      });
      (state.events||[]).forEach((event,ei)=>{
        const eventBase=`${base}.events[${ei}]`,eventGroup=`${group} / event ${ei + 1}`;
        add(`${eventBase}.guid`,eventGroup,event.guid);
        add(`${eventBase}.value1`,eventGroup,event.value1);
        add(`${eventBase}.flag`,eventGroup,event.flag);
        add(`${eventBase}.value2`,eventGroup,event.value2);
        add(`${eventBase}.value3`,eventGroup,event.value3);
        (event.triggers||[]).forEach((trigger,ti)=>{
          add(`${eventBase}.triggers[${ti}].hash`,eventGroup,trigger.hash);
          add(`${eventBase}.triggers[${ti}].value`,eventGroup,trigger.value);
        });
        (event.argumentIndices||[]).forEach((index,ii)=>add(`${eventBase}.argumentIndices[${ii}]`,eventGroup,index));
      });
    });
  });
  return entries;
}
function describeFields(file,options={}) {
  const raw=fs.readFileSync(file),decoded=decode(raw,options);
  const parsedAny=parseAny(decoded.payload,options),parsed=parsedAny.parsed;
  const fields=collectFieldEntries(parsed);
  return {
    file:path.resolve(file),
    codec:decoded.codec,
    type6Width4:parsedAny.type6Width4,
    writable:!parsedAny.type6Width4,
    reason:parsedAny.type6Width4
      ? 'This file uses the type-6 argument layout, which the writer does not support yet. The values are listed for reference; rename, rescale and JSON export still work.'
      : '',
    containerBytes:raw.length,
    payloadBytes:decoded.payload.length,
    argumentCount:parsed.arguments.length,
    definitionCount:parsed.definitions.length,
    stateCount:parsed.definitions.reduce((n,d)=>n+d.states.length,0),
    eventCount:parsed.definitions.flatMap(d=>d.states).reduce((n,s)=>n+s.events.length,0),
    fields
  };
}
function editFields(input,edits,output,options={}) {
  if(path.resolve(input)===path.resolve(output)) throw Error('Refusing to overwrite ADefs input');
  if(fs.existsSync(output)) throw Error('Refusing to overwrite ADefs output');
  const raw=fs.readFileSync(input),decoded=decode(raw,options);
  let parsed;
  try {parsed=parsePayload(decoded.payload);}
  catch(error) {
    if(/Unsupported argument type 6\b/.test(String(error&&error.message)))
      throw Error('This ADefs uses the type-6 argument layout, which cannot be written yet; no file was written.');
    throw error;
  }
  const applied=applyFieldEdits(parsed,edits);
  if(!applied.length) throw Error('No field value actually changed');
  const payload=serializePayload(parsed);
  const checked=parsePayload(payload);
  const sameSemantic=JSON.stringify(semanticForRoundTrip(parsed))===JSON.stringify(semanticForRoundTrip(checked));
  if(!sameSemantic) throw Error('Serialized ADefs graph does not match the requested edits');
  const result=payload.equals(decoded.payload)?raw:encode(payload,decoded.codec,options);
  const verify=decode(result,options);
  if(!verify.payload.equals(payload)) throw Error('Written ADefs failed decode verification');
  fs.writeFileSync(output,result,{flag:'wx'});
  return {
    input:path.resolve(input),
    output:path.resolve(output),
    codec:decoded.codec,
    changed:applied.length,
    edits:applied,
    definitions:checked.definitions.length,
    states:checked.definitions.reduce((n,d)=>n+d.states.length,0),
    events:checked.definitions.flatMap(d=>d.states).reduce((n,s)=>n+s.events.length,0),
    payloadBytes:payload.length,
    byteIdenticalPayload:payload.equals(decoded.payload),
    bytes:result.length
  };
}
module.exports = {header,decode,encode,inspect,parseAny,renameFile,rescaleFile,writeModelFile,semanticForRoundTrip,describeFields,editFields,applyFieldEdits,collectFieldEntries,parseFieldPath,resolveFieldTarget};
