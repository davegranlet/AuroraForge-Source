'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const m=require('./moveset-2k26');
function fixture(){
  const b=Buffer.alloc(128);b.writeUInt32LE(16);b.write('Char',4);
  function table(at,vt,size,fields){b.writeUInt16LE(4+fields.length*2,vt);b.writeUInt16LE(size,vt+2);fields.forEach((v,i)=>b.writeUInt16LE(v,vt+4+i*2));b.writeInt32LE(at-vt,at);}
  table(16,8,8,[4]);b.writeUInt32LE(4,20);b.writeUInt32LE(2,24);b.writeUInt32LE(12,28);b.writeUInt32LE(32,32);
  table(40,56,12,[4,8]);b.writeUInt16LE(101,44);b.writeUInt32LE(112-48,48);
  table(64,80,12,[4,8]);b.writeUInt16LE(102,68);b.writeUInt32LE(112-72,72);
  table(112,120,4,[]);return b;
}
function graph(){return {format:m.FORMAT,sourceWrestlerId:999,root:'root',nodes:{
  root:{type:'TBLM',fields:{unk_1:'moves',unk_2:'shorts',unk_3:'empty',unk_4new:'newrows',unk_4:'extra',unk_5:'more',unk_6:'bytes'}},
  moves:{type:'v:INTBLM1',values:['move','move',null]},
  move:{type:'INTBLM1',fields:{move_id:65535,unk_1:9,unk_2:7,hide_id:'18446744073709551615',unk_4:'flags'}},
  flags:{type:'Tbl2',fields:{unk_1:1,unk_3:255}},
  shorts:{type:'v:u16',values:[1,65535,3]},empty:{type:'v:u16',values:[]},
  newrows:{type:'v:NEWTBL1',values:['newrow']},newrow:{type:'NEWTBL1',fields:{unk_1:'shorts',unk_2:'newflags'}},newflags:{type:'INNEWTBL1',fields:{unk_2:2}},
  extra:{type:'v:INTBLM2',values:['extraRow']},extraRow:{type:'INTBLM2',fields:{unk_1:4294967295,unk_2:'variants'}},
  variants:{type:'v:TBl1',values:['variant',null]},variant:{type:'TBl1',fields:{move_id:0,unk_1:'flags'}},
  more:{type:'v:u16',values:[2,3]},bytes:{type:'v:u8',values:[0,255,2]},
}};}
test('complete typed moveset graph round trips aliases, optional scalars, empty/null vectors and uint64 exactly',()=>{
  const b=fixture(),copy=Buffer.from(b),other=m.readMoveset(b,102),document=graph(),snapshot=JSON.stringify(document);
  const result=m.replaceMoveset(b,101,document),expected=m.normalize(document);expected.sourceWrestlerId=101;
  assert.deepEqual(result.graph,expected);assert.deepEqual(b,copy);assert.equal(JSON.stringify(document),snapshot);
  assert.deepEqual(m.readMoveset(result.buffer,102),other);
  for(let i=0;i<b.length;i++)if(i<48||i>=52)assert.equal(result.buffer[i],b[i]);
  assert.deepEqual(m.listWrestlers(result.buffer),[101,102]);assert.ok(result.buffer.length<2048);
});
test('typed moveset import refuses unknown schema, unsafe scalars, cycles and unreachable nodes',()=>{
  for(const mutate of [g=>g.nodes.root.fields.unknown=1,g=>g.nodes.move.fields.move_id=65536,g=>g.nodes.move.fields.hide_id=123,g=>g.nodes.move.fields.hide_id='18446744073709551616',g=>g.nodes.root.fields.unk_1='root',g=>g.nodes.unused={type:'Tbl2',fields:{}},g=>g.nodes.bytes.values=[-1],g=>g.nodes.root.fields.unk_2='absent']){
    const g=graph();mutate(g);assert.throws(()=>m.replaceMoveset(fixture(),101,g));
  }
  assert.throws(()=>m.readMoveset(fixture(),999),/uniquely/);
  const b=fixture();b.writeUInt32LE(0xffffffff,48);assert.throws(()=>m.readMoveset(b,101),/outside/);
});
test('production moveset service saves with verified backup, preserves other wrestlers, refuses stale and invalid saves',()=>{
  const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
  const {createRosterEditorService}=require('../../umbrella-app/electron/services/roster-editor-service');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'moveset-service-'));
  try {
    fs.mkdirSync(path.join(root,'ModsGoHere/Roster'),{recursive:true});
    const file=path.join(root,'ModsGoHere/Roster/CharMoveSetDataTable.jsfb'),original=fixture();fs.writeFileSync(file,original);
    const service=createRosterEditorService({appRoot:path.resolve(__dirname,'../../umbrella-app/app'),bundledToolPath:()=>''});
    const loaded=service.readMovesetProfile(root,101),document=graph();
    assert.deepEqual(service.normalizeMovesetDocument(document),m.normalize(document));
    const named=service.exportMovesetDocument({format:'tribute',document});
    assert.equal(named.Front_Light_Attack_Towards,65535);
    assert.equal(service.importMovesetDocument(document,named).changes,0);
    assert.deepEqual(service.importMovesetDocument(document,document).document,m.normalize(document));
    assert.deepEqual(service.exportMovesetDocument({format:'aurora',document}),m.normalize(document));
    assert.throws(()=>service.exportMovesetDocument({format:'unsupported',document}),/supported/);
    assert.throws(()=>service.saveMovesetProfile(root,{wrestlerId:101,document,expectedSha256:'old'}),/reload/);
    assert.deepEqual(fs.readFileSync(file),original);
    const saved=service.saveMovesetProfile(root,{wrestlerId:101,document,expectedSha256:loaded.sha256});
    assert.deepEqual(fs.readFileSync(saved.backup),original);
    assert.deepEqual(service.readMovesetProfile(root,101).document,saved.document);
    assert.deepEqual(m.readMoveset(fs.readFileSync(file),102),m.readMoveset(original,102));
    assert.throws(()=>service.saveMovesetProfile(root,{wrestlerId:101,document,expectedSha256:loaded.sha256}),/reload/);
    const prior=fs.readFileSync(file),bad=graph();bad.nodes.move.fields.move_id=-1;
    assert.throws(()=>service.saveMovesetProfile(root,{wrestlerId:101,document:bad,expectedSha256:saved.sha256}));
    assert.deepEqual(fs.readFileSync(file),prior);
    assert.equal(fs.existsSync(path.join(root,'ModsGoHere/Sdb/ENG.sdb')),false);
    const target=service.readMovesetProfile(root,102);
    const transferred=service.saveMovesetProfile(root,{wrestlerId:102,document:saved.document,expectedSha256:target.sha256});
    assert.equal(transferred.document.sourceWrestlerId,102);
    assert.deepEqual(transferred.document.nodes,saved.document.nodes);
    assert.deepEqual(service.readMovesetProfile(root,101).document,saved.document);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
