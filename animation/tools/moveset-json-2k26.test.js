'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const codec=require('./moveset-2k26'),adapter=require('./moveset-json-2k26');
function fixture(){
  const nodes={root:{type:'TBLM',fields:{}}};let n=0;
  const make=(type,values)=>{const id='f'+n++;nodes[id]=type.startsWith('v:')?{type,values}:{type,fields:values};return id;};
  const flags=make('Tbl2',{unk_1:7,unk_2:8,unk_3:9});
  const primary=Array.from({length:315},(_,i)=>make('INTBLM1',{move_id:i+100,unk_1:81,unk_2:82,hide_id:'18446744073709551615',unk_4:flags}));primary[1]=primary[0];
  nodes.root.fields.unk_1=make('v:INTBLM1',primary);
  nodes.root.fields.unk_2=make('v:u16',[999,888]);
  nodes.root.fields.unk_3=make('v:u16',Array.from({length:37},(_,i)=>i+1000));
  nodes.root.fields.unk_4=make('v:INTBLM2',Array.from({length:4},(_,group)=>make('INTBLM2',{unk_1:group+3000,unk_2:make('v:TBl1',Array.from({length:17},(_,i)=>make('TBl1',{move_id:2000+group*100+i,unk_1:flags})))})));
  nodes.root.fields.unk_4new=make('v:NEWTBL1',Array.from({length:11},(_,i)=>make('NEWTBL1',{unk_1:make('v:u16',Array.from({length:11},(_,slot)=>4000+i*100+slot)),unk_2:make('INNEWTBL1',{unk_1:17,unk_2:18,unk_3:19})})));
  nodes.root.fields.unk_5=make('v:u16',[33,44]);nodes.root.fields.unk_6=make('v:u8',[55,66]);
  // Remove one intentionally unreferenced node from the shared-row fixture.
  delete nodes.f2;
  return codec.normalize({format:codec.FORMAT,root:'root',sourceWrestlerId:101,nodes});
}
function child(g,node,field){return g.nodes[node.fields[field]];}
test('named export covers all measured groups and is an exact no-op on its original graph',()=>{
  const g=fixture(),named=adapter.encodeNamed(g),original=JSON.stringify(g);
  assert.equal(adapter.names.length,401);assert.equal(Object.keys(named).length,407);
  assert.equal(named.Front_Light_Attack_Towards,100);assert.equal(named.Front_Light_Attack_Neutral,100);
  assert.equal(named.WeightDetection_,1000);assert.equal(named.WeightDetection__35,1035);
  assert.equal(named.ComboEnder_LSAway,2000);assert.equal(named.ComboEnder_LSTowards_15,2215);
  assert.equal(named.ComboChain_LSAway,3000);assert.equal(named.ComboChain_LSTowards,3002);
  assert.deepEqual(named.MoveAI[313],{priority:7,timing:8,repetition:9});assert.equal(named.MoveAI.length,314);
  assert.deepEqual(named.ComboEnderAI_LSMiddle[15],{priority:7,timing:8,repetition:9});
  assert.deepEqual(named.AISequences[9],{moves:Array.from({length:10},(_,i)=>4900+i),priority:17,timing:18,repetition:19});
  const result=adapter.applyNamed(g,named);assert.equal(result.changes,0);assert.deepEqual(result.document,g);assert.equal(JSON.stringify(g),original);
});
test('mapped import changes all groups while preserving graph-only fields, tails and aliases in unaffected paths',()=>{
  const g=fixture(),old=JSON.stringify(g),named=adapter.encodeNamed(g);
  named.Front_Light_Attack_Towards=65000;named.WeightDetection__35=65100;named.ComboEnder_LSTowards_15=65200;named.ComboChain_LSAway=4294967295;
  named.MoveAI[0].timing=254;named.ComboEnderAI_LSMiddle[15].repetition=253;named.AISequences[9].moves[9]=65535;named.AISequences[9].priority=252;
  const result=adapter.applyNamed(g,named),after=adapter.encodeNamed(result.document);
  assert.deepEqual(after,named);assert.equal(result.changes,8);assert.equal(JSON.stringify(g),old);
  const root=result.document.nodes[result.document.root],primary=child(result.document,root,'unk_1');
  assert.equal(result.document.nodes[primary.values[1]].fields.move_id,100,'shared source row detached for selected slot');
  const row=result.document.nodes[primary.values[0]];assert.equal(row.fields.hide_id,'18446744073709551615');assert.equal(row.fields.unk_1,81);assert.equal(row.fields.unk_2,82);
  assert.equal(result.document.nodes[primary.values[314]].fields.move_id,414);
  assert.deepEqual(child(result.document,root,'unk_2').values,[999,888]);assert.equal(child(result.document,root,'unk_3').values[36],1036);
  const combo=child(result.document,root,'unk_4');assert.equal(combo.values.length,4);assert.equal(child(result.document,result.document.nodes[combo.values[2]],'unk_2').values.length,17);
  const sequences=child(result.document,root,'unk_4new');assert.equal(sequences.values.length,11);assert.equal(child(result.document,result.document.nodes[sequences.values[9]],'unk_1').values[10],4910);
  assert.deepEqual(child(result.document,root,'unk_5').values,[33,44]);assert.deepEqual(child(result.document,root,'unk_6').values,[55,66]);
});
test('absence, null and short vectors export measured defaults without materializing them on reimport',()=>{
  const g={format:codec.FORMAT,sourceWrestlerId:101,root:'root',nodes:{root:{type:'TBLM',fields:{}}}},named=adapter.encodeNamed(g);
  assert.equal(named.Front_Light_Attack_Towards,0);assert.equal(named.AISequences[0].moves[0],357);
  assert.deepEqual(adapter.applyNamed(g,named).document,codec.normalize(g));
  const result=adapter.applyNamed(g,{Front_Light_Attack_Towards:42,MoveAI:[{timing:4}],AISequences:[{moves:[22],repetition:5}]});
  const out=adapter.encodeNamed(result.document);assert.equal(out.Front_Light_Attack_Towards,42);assert.equal(out.MoveAI[0].timing,4);assert.equal(out.AISequences[0].moves[0],22);assert.equal(out.AISequences[0].moves[1],357);assert.equal(out.AISequences[0].repetition,5);
});
test('reference export/parser unknown-slot disagreements are explicit and never silently shift values',()=>{
  const g=fixture(),named=adapter.encodeNamed(g),parser={};adapter.names.forEach((name,i)=>{parser[name.parserKey]=named[name.exportKey];});
  const changed=adapter.names.findIndex(name=>name.exportKey!==name.parserKey);assert.equal(changed,129);
  parser.Unk_1=65001;const imported=adapter.applyNamed(g,parser);assert.equal(imported.layout,'parser');
  assert.equal(adapter.encodeNamed(imported.document).Unknown__10,65001);
  assert.throws(()=>adapter.applyNamed(g,{Unknown__10:12}),/Ambiguous/);
  assert.throws(()=>adapter.applyNamed(g,{Unknown__22:12,Unk_1:13}),/Mixed/);
  assert.throws(()=>adapter.applyNamed(g,{Unk_1:12,_aurora:{movesetLayout:'export'}}),/conflicts/);
});
test('invalid named inputs fail before modifying the current graph',()=>{
  const g=fixture(),before=JSON.stringify(g);
  for(const input of [null,[],{}, {unexpected:1},{Front_Light_Attack_Towards:'42'},{Front_Light_Attack_Towards:-1},{Front_Light_Attack_Towards:65536},{MoveAI:[{timing:256}]},{MoveAI:[{wrong:1}]},{MoveAI:Array(315).fill({})},{AISequences:[{moves:[1.5]}]},{AISequences:[{moves:Array(11).fill(1)}]},{AISequences:[{priority:null}]},{_aurora:{movesetLayout:'unknown'}}])assert.throws(()=>adapter.applyNamed(g,input));
  assert.equal(JSON.stringify(g),before);
});

test('reference replacement resets missing named fields and resets extra defaults only when an AI group is supplied',()=>{
  const g=fixture();
  const slots=adapter.encodeNamed(adapter.applyNamed(g,{Front_Light_Attack_Towards:42},{mode:'replace'}).document);
  assert.equal(slots.Front_Light_Attack_Towards,42);assert.equal(slots.Front_Light_Attack_Neutral,0);assert.equal(slots.WeightDetection_,0);assert.equal(slots.ComboChain_LSAway,0);
  assert.deepEqual(slots.MoveAI[0],{priority:7,timing:8,repetition:9});assert.equal(slots.AISequences[0].moves[0],4000);
  const extra=adapter.encodeNamed(adapter.applyNamed(g,{MoveAI:[{priority:3}],AISequences:[]},{mode:'replace'}).document);
  assert.deepEqual(extra.MoveAI[0],{priority:3,timing:0,repetition:0});assert.deepEqual(extra.MoveAI[313],{priority:0,timing:0,repetition:0});
  assert.deepEqual(extra.ComboEnderAI_LSAway[0],{priority:0,timing:0,repetition:0});
  assert.deepEqual(extra.AISequences[0],{moves:Array(10).fill(357),priority:0,timing:0,repetition:0});
  assert.throws(()=>adapter.applyNamed(g,{}, {mode:'unknown'}),/mode/);
});
