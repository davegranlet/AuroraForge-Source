'use strict';
// Aurora-owned adapter. Names and layouts come from static reference format evidence.
const codec=require('./moveset-2k26');
const names=require('./moveset-2k26-names.json');
const AI=['priority','timing','repetition'];
const COMBO=['ComboEnderAI_LSAway','ComboEnderAI_LSMiddle','ComboEnderAI_LSTowards'];
const owns=(o,k)=>Object.hasOwn(o,k);
function object(value,label){if(!value||typeof value!=='object'||Array.isArray(value))throw new Error(label+' must be an object');return value;}
function integer(value,max,label){if(typeof value!=='number'||!Number.isInteger(value)||value<0||value>max)throw new Error(label+' must be an integer from 0 to '+max);return value;}
const field=(key,type)=>({key,type}),index=(key,type)=>({key,type,index:true});
function binding(position){
  if(position<314)return {path:[field('unk_1','v:INTBLM1'),index(position,'INTBLM1'),field('move_id')],max:65535,fallback:0};
  if(position<350)return {path:[field('unk_3','v:u16'),index(position-314)],max:65535,fallback:0};
  if(position<398){const n=position-350;return {path:[field('unk_4','v:INTBLM2'),index(Math.floor(n/16),'INTBLM2'),field('unk_2','v:TBl1'),index(n%16,'TBl1'),field('move_id')],max:65535,fallback:0};}
  return {path:[field('unk_4','v:INTBLM2'),index(position-398,'INTBLM2'),field('unk_1')],max:4294967295,fallback:0};
}
function primaryAi(row,part){return {path:[field('unk_1','v:INTBLM1'),index(row,'INTBLM1'),field('unk_4','Tbl2'),field('unk_'+(part+1))],max:255,fallback:0};}
function comboAi(group,row,part){return {path:[field('unk_4','v:INTBLM2'),index(group,'INTBLM2'),field('unk_2','v:TBl1'),index(row,'TBl1'),field('unk_1','Tbl2'),field('unk_'+(part+1))],max:255,fallback:0};}
function sequence(row,slot){return {path:[field('unk_4new','v:NEWTBL1'),index(row,'NEWTBL1'),field('unk_1','v:u16'),index(slot)],max:65535,fallback:357};}
function sequenceAi(row,part){return {path:[field('unk_4new','v:NEWTBL1'),index(row,'NEWTBL1'),field('unk_2','INNEWTBL1'),field('unk_'+(part+1))],max:255,fallback:0};}
function get(graph,b){let node=graph.nodes[graph.root];for(const step of b.path){if(!node)return b.fallback;const holder=step.index?node.values:node.fields;if(!holder||!owns(holder,step.key))return b.fallback;const value=holder[step.key];if(!step.type)return value;node=graph.nodes[value];}throw new Error('Invalid moveset binding');}
function encodeNamed(document){
  const graph=codec.normalize(document),result={};
  names.forEach((name,i)=>{result[name.exportKey]=get(graph,binding(i));});
  result.MoveAI=Array.from({length:314},(_,row)=>Object.fromEntries(AI.map((key,i)=>[key,get(graph,primaryAi(row,i))])));
  COMBO.forEach((key,group)=>{result[key]=Array.from({length:16},(_,row)=>Object.fromEntries(AI.map((key,i)=>[key,get(graph,comboAi(group,row,i))])));});
  result.AISequences=Array.from({length:10},(_,row)=>({moves:Array.from({length:10},(_,slot)=>get(graph,sequence(row,slot))),...Object.fromEntries(AI.map((key,i)=>[key,get(graph,sequenceAi(row,i))]))}));
  // Reference exporter/parser disagree on 13 opaque slot labels. Prevent ambiguity on reimport.
  result._aurora={movesetLayout:'export'};
  return result;
}
function layoutFor(input){
  const exported=new Map(names.map((n,i)=>[n.exportKey,i])),parsed=new Map(names.map((n,i)=>[n.parserKey,i]));
  const exportOnly=Object.keys(input).some(key=>exported.has(key)&&!parsed.has(key));
  const parserOnly=Object.keys(input).some(key=>parsed.has(key)&&!exported.has(key));
  const explicit=input._aurora?.movesetLayout;
  if(explicit!==undefined&&!['export','parser'].includes(explicit))throw new Error('Unsupported moveset key layout');
  if(exportOnly&&parserOnly)throw new Error('Mixed reference export/parser slot names; choose one complete layout');
  if(explicit==='export'&&parserOnly||explicit==='parser'&&exportOnly)throw new Error('Moveset layout metadata conflicts with slot names');
  if(!explicit&&!exportOnly&&!parserOnly&&Object.keys(input).some(key=>exported.has(key)&&parsed.has(key)&&exported.get(key)!==parsed.get(key)))throw new Error('Ambiguous unknown-slot names; supply a complete named moveset or _aurora.movesetLayout export/parser');
  return {layout:explicit||(parserOnly?'parser':'export'),map:explicit==='parser'||!explicit&&parserOnly?parsed:exported};
}
function applyNamed(current,input,options={}){
  object(input,'Moveset JSON');
  const mode=options.mode===undefined?'merge':options.mode;
  if(!['replace','merge'].includes(mode))throw new Error('Unsupported moveset import mode');
  if(input._aurora!==undefined)object(input._aurora,'Aurora metadata');
  const {layout,map}=layoutFor(input),graph=codec.normalize(current),updates=[];
  const allowed=new Set([...map.keys(),'MoveAI',...COMBO,'AISequences','_aurora']);
  for(const key of Object.keys(input))if(!allowed.has(key))throw new Error('Unsupported moveset JSON key: '+key);
  function add(b,value,label){integer(value,b.max,label);updates.push({binding:b,value});}
  for(const [key,i]of map)if(owns(input,key)||mode==='replace')add(binding(i),owns(input,key)?input[key]:0,key);
  function array(value,limit,label){if(!Array.isArray(value)||value.length>limit)throw new Error(label+' must be an array with at most '+limit+' entries');return value;}
  function ai(value,label,make){object(value,label);for(const key of Object.keys(value))if(!AI.includes(key))throw new Error('Unsupported '+label+' key: '+key);AI.forEach((key,i)=>{if(owns(value,key))add(make(i),value[key],label+'.'+key);});}
  if(owns(input,'MoveAI'))array(input.MoveAI,314,'MoveAI').forEach((value,row)=>ai(value,'MoveAI['+row+']',part=>primaryAi(row,part)));
  COMBO.forEach((key,group)=>{if(owns(input,key))array(input[key],16,key).forEach((value,row)=>ai(value,key+'['+row+']',part=>comboAi(group,row,part)));});
  if(owns(input,'AISequences'))array(input.AISequences,10,'AISequences').forEach((value,row)=>{
    object(value,'AISequences['+row+']');
    for(const key of Object.keys(value))if(![...AI,'moves'].includes(key))throw new Error('Unsupported AISequences key: '+key);
    if(owns(value,'moves'))array(value.moves,10,'Sequence moves').forEach((move,slot)=>add(sequence(row,slot),move,'Sequence move'));
    AI.forEach((key,i)=>{if(owns(value,key))add(sequenceAi(row,i),value[key],'Sequence '+key);});
  });
  // Reference parser appends the complete extra-data block if any AI group exists.
  // Omitted members in that block mean zero AI / 357 sequence padding.
  if(mode==='replace'&&['MoveAI',...COMBO,'AISequences'].some(key=>owns(input,key))){
    for(let row=0;row<314;row++)AI.forEach((key,i)=>{if(!input.MoveAI?.[row]||!owns(input.MoveAI[row],key))add(primaryAi(row,i),0,'Default move AI');});
    COMBO.forEach((key,group)=>{for(let row=0;row<16;row++)AI.forEach((member,i)=>{if(!input[key]?.[row]||!owns(input[key][row],member))add(comboAi(group,row,i),0,'Default combo AI');});});
    for(let row=0;row<10;row++){
      for(let slot=0;slot<10;slot++)if(!input.AISequences?.[row]?.moves||!owns(input.AISequences[row].moves,slot))add(sequence(row,slot),357,'Default sequence move');
      AI.forEach((key,i)=>{if(!input.AISequences?.[row]||!owns(input.AISequences[row],key))add(sequenceAi(row,i),0,'Default sequence AI');});
    }
  }
  if(!updates.length)throw new Error('No supported moveset values found');
  let next=0,changes=0;
  function newNode(type,old){let id;do{id='edit'+next++;}while(owns(graph.nodes,id));graph.nodes[id]=old?{type,...(old.values?{values:old.values.slice()}:{fields:{...old.fields}})}:type.startsWith('v:')?{type,values:[]}:{type,fields:{}};return id;}
  for(const {binding:b,value}of updates){
    if(get(graph,b)===value)continue;
    let node=graph.nodes[graph.root];
    for(const step of b.path){
      const holder=step.index?node.values:node.fields;
      if(step.index)while(holder.length<=step.key)holder.push(step.type?null:b.fallback);
      if(!step.type){holder[step.key]=value;break;}
      const old=graph.nodes[holder[step.key]],id=newNode(step.type,old);holder[step.key]=id;node=graph.nodes[id];
    }
    changes++;
  }
  const reachable=new Set();
  function visit(id){if(reachable.has(id))return;reachable.add(id);const node=graph.nodes[id];for(const value of Object.values(node.fields||node.values))if(typeof value==='string'&&owns(graph.nodes,value))visit(value);}
  visit(graph.root);for(const id of Object.keys(graph.nodes))if(!reachable.has(id))delete graph.nodes[id];
  return {document:codec.normalize(graph),format:'tribute',layout,mode,changes,warnings:[mode==='replace'?'Replaced supported settings: missing named slots become zero; supplied AI groups reset omitted AI/sequence settings to reference defaults.':'Applied only supplied settings; omitted values were retained.','Graph-only values and trailing entries remain in the target.','Reference export/parser disagree on 13 unknown-slot labels; applied the '+layout+' naming layout.']};
}
module.exports={encodeNamed,applyNamed,names};
