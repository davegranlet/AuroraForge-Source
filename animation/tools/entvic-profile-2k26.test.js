'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),m=require('./entvic-profile-2k26');
test('EntVic JSON keeps the exact nested GFX structure and measured zero defaults',()=>{const input={ent_entrance_id:14000,vic_victory_face_id:14001,gfx_template:{titantron_gfx_id:14002}},copy=JSON.stringify(input),result=m.normalize(input);assert.equal(Object.keys(result).length,12);assert.equal(result.ent_entrance_id,14000);assert.equal(result.ent_title_id,0);assert.equal(result.vic_victory_face_id,14001);assert.deepEqual(result.gfx_template,{titantron_gfx_id:14002,banner_gfx_id:0,stage_gfx_id:0,apron_gfx_id:0,barricade_gfx_id:0});assert.equal(JSON.stringify(input),copy);});
test('EntVic normalization rejects scalar GFX templates, unsafe values and unknown keys',()=>{for(const input of [null,[],{gfx_template:42},{gfx_template:null},{ent_music_id:'1443'},{ent_music_id:-1},{ent_music_id:4294967296},{ent_music_id:1.5},{gfx_template:{wrong:1}},{wrong:1}])assert.throws(()=>m.normalize(input));assert.throws(()=>m.prepareEntVic({},{}),/input/);});
const {templateFixture,profileFixture}=require('./fixtures/entvic-template-fixtures'),templates=require('./entvic-templates-2k26'),fb=require('./jsfb-append-lib');
function inputs(){const profiles=profileFixture();profiles.writeUInt16LE(8,96+4+7*2);profiles.writeUInt16LE(12,98);profiles.writeUInt32LE(1234,208);return {entrance:templateFixture('entrance'),victory:templateFixture('victory'),movies:templateFixture('gfx'),profiles};}
const gfx=n=>({titantron_gfx_id:n,banner_gfx_id:n+1,stage_gfx_id:n+2,apron_gfx_id:n+3,barricade_gfx_id:n+4});
test('EntVic export follows entrance field9 GFX reference and its absent-value fallback',()=>{
 const b=inputs(),base=m.normalize({}),ev=Object.fromEntries(Object.entries(base).filter(([key])=>key.startsWith('ent_')));
 b.entrance=templates.upsertTemplate(b.entrance,{kind:'entrance',wrestlerId:101,values:ev}).buffer;
 const vector=84+b.entrance.readUInt32LE(84),row=vector+4+b.entrance.readUInt32LE(vector+4),ref=fb.fieldByIndex(fb.tableAt(b.entrance,row),9);b.entrance.writeUInt16LE(102,ref.at);
 for(const id of [101,102,0])b.movies=templates.upsertTemplate(b.movies,{kind:'gfx',wrestlerId:id,values:gfx(id*10)}).buffer;
 assert.deepEqual(m.exportEntVic(b,101).gfx_template,gfx(1020));
 const table=fb.tableAt(b.entrance,row);b.entrance.writeUInt16LE(0,table.vtable+4+9*2);assert.deepEqual(m.exportEntVic(b,101).gfx_template,gfx(0));
});
test('coordinated preparation reopens all four outputs and rejects late errors without mutating inputs',()=>{
 const b=inputs(),snapshot=Object.fromEntries(Object.entries(b).map(([k,v])=>[k,Buffer.from(v)])),document=m.normalize({ent_entrance_id:14000,vic_victory_face_id:14001,gfx_template:gfx(14002)});
 const prepared=m.prepareEntVic(b,{wrestlerId:101,document});assert.deepEqual(m.exportEntVic(prepared.outputs,101),document);for(const [k,v]of Object.entries(b))assert.deepEqual(v,snapshot[k]);
 const broken={...b,profiles:Buffer.from(b.profiles)};broken.profiles.writeUInt16LE(0,96+4+46*2);const old=Buffer.from(broken.profiles);assert.throws(()=>m.prepareEntVic(broken,{wrestlerId:101,document}),/Absent/);assert.deepEqual(broken.profiles,old);for(const k of ['entrance','victory','movies'])assert.deepEqual(b[k],snapshot[k]);
});
