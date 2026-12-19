'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),m=require('./entvic-templates-2k26');
const fixture=require('./fixtures/entvic-template-fixtures').templateFixture;
const values=kind=>kind==='entrance'?{ent_entrance_id:14000,ent_title_id:14001,ent_double_title_id:14002,ent_mitb_id:14003,ent_music_id:0xffffffff}:{vic_victory_face_id:14000,vic_victory_heel_id:14001,vic_title_face_id:14002,vic_title_heel_id:14003,vic_double_title_id:14004,vic_music_id:0xffffffff};
for(const kind of ['entrance','victory'])test(kind+' update/append preserves existing graphs, unknown scalars and optional nested light data',()=>{
 const input=fixture(kind),original=Buffer.from(input),before=m.inspectTemplates(input,kind),changed=m.upsertTemplate(input,{kind,wrestlerId:101,values:values(kind)}),rows=m.inspectTemplates(changed.buffer,kind);
 assert.deepEqual(input,original);assert.equal(changed.operation,'updated');assert.deepEqual(rows[0].values,values(kind));assert.deepEqual(rows[1].graph,before[1].graph);assert.equal(rows[0].graph.fields[3],'18446744073709551615');
 if(kind==='entrance')assert.deepEqual(rows[0].graph.fields[11],before[0].graph.fields[11]);
 for(let i=0;i<input.length;i++)if(i<84||i>=88)assert.equal(changed.buffer[i],input[i]);
 const appended=m.upsertTemplate(changed.buffer,{kind,wrestlerId:14000,nameId:555,values:values(kind)}),after=m.inspectTemplates(appended.buffer,kind);assert.equal(after.length,3);assert.equal(after[2].wrestlerId,14000);assert.equal(after[2].graph.fields[1],555);assert.deepEqual(after[0].graph,rows[0].graph);assert.deepEqual(after[1].graph,rows[1].graph);
});
test('Superstar GFX updates/append expand missing media fields and preserve optional-ID sentinels',()=>{
 const b=fixture('gfx');b.writeUInt16LE(0,204);const before=m.inspectTemplates(b,'gfx');assert.equal(before[1].wrestlerId,null);
 const values={titantron_gfx_id:10,banner_gfx_id:11,stage_gfx_id:12,apron_gfx_id:13,barricade_gfx_id:14};
 const updated=m.upsertTemplate(b,{kind:'gfx',wrestlerId:101,values}),rows=m.inspectTemplates(updated.buffer,'gfx');assert.deepEqual(rows[0].values,values);assert.deepEqual(rows[1].graph,before[1].graph);
 const appended=m.upsertTemplate(updated.buffer,{kind:'gfx',wrestlerId:14000,values});assert.equal(m.inspectTemplates(appended.buffer,'gfx').length,3);
});
test('templates reject invalid IDs, unsupported fields, duplicate IDs and malformed nested schemas',()=>{
 const b=fixture('entrance'),copy=Buffer.from(b);assert.throws(()=>m.upsertTemplate(b,{kind:'entrance',wrestlerId:14000,values:values('entrance')}),/name/);
 for(const id of [-1,65536,'101'])assert.throws(()=>m.upsertTemplate(b,{kind:'entrance',wrestlerId:id,values:values('entrance')}));
 assert.throws(()=>m.upsertTemplate(b,{kind:'entrance',wrestlerId:101,values:{...values('entrance'),unknown:1}}));
 const dup=Buffer.from(b);dup.writeUInt16LE(101,244);assert.throws(()=>m.upsertTemplate(dup,{kind:'entrance',wrestlerId:101,values:values('entrance')}),/Duplicate/);
 const bad=Buffer.from(b);bad.writeUInt16LE(0xff,464+4);assert.throws(()=>m.inspectTemplates(bad,'entrance'));
 assert.deepEqual(b,copy);
});
