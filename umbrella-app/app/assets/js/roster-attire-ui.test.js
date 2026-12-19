'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('every literal roster renderer element ID exists in the real page', () => {
  const html=fs.readFileSync(path.join(__dirname,'../../roster-editors.html'),'utf8');
  const script=fs.readFileSync(path.join(__dirname,'roster-editors.js'),'utf8');
  const ids=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
  for(const match of script.matchAll(/byId\('([^']+)'\)/g))assert.ok(ids.has(match[1]),`missing HTML element ${match[1]}`);
});

function page(api, attributeNodes = []) {
  const html = fs.readFileSync(path.join(__dirname, '../../roster-editors.html'), 'utf8');
  const elements = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m => [m[1], { value: '', disabled: true, handlers: {}, classList: { toggle() {} }, addEventListener(type, callback) { this.handlers[type] = callback; } }]));
  let ready;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'roster-editors.js'), 'utf8'), {
    window: { WWE2K26Desktop: { rosterEditor: api } },
    document: { querySelectorAll() { return attributeNodes; }, getElementById(id) { assert.ok(elements.has(id), `missing HTML element ${id}`); return elements.get(id); }, addEventListener(type, callback) { if (type === 'DOMContentLoaded') ready = callback; } },
  });
  ready();
  elements.get('addAttireWrestler').value = '101';
  elements.get('addAttireName').value = 'New outfit';
  elements.get('addAttireFolder').value = 'Prepared';
  elements.get('addAttireRender').value = 'default';
  const formatSelect=html.match(/<select id="msFormat">([\s\S]*?)<\/select>/)[1];
  elements.get('msFormat').value=formatSelect.match(/<option value="([^"]+)" selected>/)[1];
  const modeSelect=html.match(/<select id="msImportMode">([\s\S]*?)<\/select>/)[1];
  elements.get('msImportMode').value=modeSelect.match(/<option value="([^"]+)" selected>/)[1];
  return id => elements.get(id);
}

test('moveset form passes unsaved graph to named import, exports chosen format, and saves using original hash',async()=>{
  let saved,exported,importedPayload;
  const el=page({async readMoveset(id){return {wrestlerId:id,sha256:'before',document:{format:'test',value:1,opaque:77}};},async importMoveset(payload){importedPayload=payload;return {document:{...payload.document,value:2},format:'tribute',warnings:['Reference schema only']};},async exportMoveset(payload){exported=payload;return {file:'out.json'};},async saveMoveset(payload){saved=payload;return {...payload,sha256:'after'};}});
  el('msWrestler').value='101';
  el('msLoad').handlers.click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(el('msApply').disabled,false);
  assert.equal(el('msFormat').value,'tribute');
  el('msDocument').value=JSON.stringify({format:'test',value:9,opaque:88});
  el('msImport').handlers.click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(importedPayload.document.value,9);assert.equal(importedPayload.document.opaque,88);
  assert.equal(importedPayload.mode,'replace');
  assert.equal(saved,undefined);
  assert.equal(JSON.parse(el('msDocument').value).opaque,88);
  assert.match(el('msHint').textContent,/named moveset JSON/);assert.match(el('msHint').textContent,/Reference schema only/);
  el('msExport').handlers.click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(exported.document.value,2);assert.equal(exported.document.opaque,88);assert.equal(exported.format,'tribute');
  el('msFormat').value='aurora';el('msDocument').value=JSON.stringify({format:'test',value:3,opaque:99});
  el('msExport').handlers.click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(exported.format,'aurora');assert.equal(exported.document.value,3);assert.equal(exported.document.opaque,99);
  el('msApply').handlers.click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(saved.wrestlerId,101);assert.equal(saved.expectedSha256,'before');assert.equal(saved.document.value,3);
  el('msWrestler').value='102';el('msWrestler').handlers.change();
  assert.equal(el('msApply').disabled,true);assert.equal(el('msDocument').value,'');
});

test('moveset import mode passes merge explicitly and keeps the loaded save baseline',async()=>{
  let imported,saved;
  const el=page({async readMoveset(){return {sha256:'loaded',document:{value:1}};},async importMoveset(payload){imported=payload;return {document:{value:2},format:'tribute'};},async saveMoveset(payload){saved=payload;return {...payload,sha256:'after'};}});
  el('msWrestler').value='101';el('msLoad').handlers.click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(el('msImportMode').value,'replace');el('msImportMode').value='merge';
  el('msImport').handlers.click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(imported.mode,'merge');assert.equal(saved,undefined);
  el('msApply').handlers.click();await new Promise(resolve=>setImmediate(resolve));assert.equal(saved.expectedSha256,'loaded');
});

test('EntVic requires a checked unchanged form and saves with all loaded hashes',async()=>{
 let payload,saves=0;const hashes={entrance:'e',victory:'v',movies:'m',profiles:'p'};
 const el=page({async readEntVic(){return {hashes,document:{ent_entrance_id:101},missingTemplates:['movies']};},async importEntVic(){return {document:{ent_entrance_id:102}};},async previewEntVic(p){payload=p;return {document:p.document};},async saveEntVic(p){saves++;payload=p;return {hashes:{entrance:'new'},document:p.document};}});
 el('evWrestler').value='101';el('evLoad').handlers.click();await new Promise(resolve=>setImmediate(resolve));assert.match(el('evHint').textContent,/Missing templates/);
 assert.equal(el('evSave').disabled,true);el('evImport').handlers.click();await new Promise(resolve=>setImmediate(resolve));assert.equal(saves,0);
 el('evCheck').handlers.click();await new Promise(resolve=>setImmediate(resolve));assert.equal(el('evSave').disabled,false);assert.equal(payload.expectedHashes,hashes);
 el('evDocument').value=JSON.stringify({ent_entrance_id:103});el('evDocument').handlers.input();assert.equal(el('evSave').disabled,true);
 el('evCheck').handlers.click();await new Promise(resolve=>setImmediate(resolve));el('evSave').handlers.click();await new Promise(resolve=>setImmediate(resolve));assert.equal(saves,1);assert.equal(payload.wrestlerId,101);assert.equal(payload.document.ent_entrance_id,103);assert.equal(el('evSave').disabled,true);
});

test('EntVic discards stale actor loads and retains edits typed during save',async()=>{
 let complete;const pending=page({readEntVic(){return new Promise(resolve=>{complete=resolve;});}});pending('evWrestler').value='101';pending('evLoad').handlers.click();pending('evWrestler').value='102';pending('evWrestler').handlers.change();complete({hashes:{},document:{wrong:true}});await new Promise(resolve=>setImmediate(resolve));assert.equal(pending('evDocument').value,'');assert.equal(pending('evSave').disabled,true);
 let finish;const el=page({async readEntVic(){return {hashes:{profiles:'before'},document:{value:1}};},async previewEntVic(){return {};},saveEntVic(p){return new Promise(resolve=>{finish=()=>resolve({hashes:{profiles:'after'},document:p.document});});}});
 el('evWrestler').value='101';el('evLoad').handlers.click();await new Promise(resolve=>setImmediate(resolve));el('evCheck').handlers.click();await new Promise(resolve=>setImmediate(resolve));el('evSave').handlers.click();el('evDocument').value=JSON.stringify({value:2});el('evDocument').handlers.input();finish();await new Promise(resolve=>setImmediate(resolve));assert.equal(JSON.parse(el('evDocument').value).value,2);assert.equal(el('evSave').disabled,true);
});

test('moveset form discards a late load after changing the selected wrestler',async()=>{
  let complete;
  const el=page({readMoveset(){return new Promise(resolve=>{complete=resolve;});}});
  el('msWrestler').value='101';el('msLoad').handlers.click();
  el('msWrestler').value='102';el('msWrestler').handlers.change();
  complete({wrestlerId:101,sha256:'old',document:{wrong:true}});await new Promise(resolve=>setImmediate(resolve));
  assert.equal(el('msApply').disabled,true);assert.equal(el('msDocument').value,'');
});

test('complete graph import is staged without saving or replacing the loaded hash',async()=>{
  let saved;
  const el=page({async readMoveset(){return {sha256:'original',document:{value:1}};},async importMoveset(payload){assert.equal(payload.document.value,1);return {document:{value:42,opaque:99},format:'aurora'};},async saveMoveset(payload){saved=payload;return {...payload,sha256:'saved'};}});
  el('msWrestler').value='101';el('msLoad').handlers.click();await new Promise(resolve=>setImmediate(resolve));
  el('msImport').handlers.click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(saved,undefined);assert.equal(JSON.parse(el('msDocument').value).opaque,99);
  assert.match(el('msHint').textContent,/complete Aurora graph JSON/);
  el('msApply').handlers.click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(saved.expectedSha256,'original');assert.equal(saved.document.value,42);
});

test('pending moveset import retains newer edits, blocks competing actions, and rejects changed selections',async()=>{
  let complete,calls=0,saves=0;
  const el=page({async readMoveset(){return {sha256:'before',document:{value:1}};},importMoveset(){calls++;return new Promise(resolve=>{complete=resolve;});},async saveMoveset(){saves++;}});
  el('msWrestler').value='101';el('msLoad').handlers.click();await new Promise(resolve=>setImmediate(resolve));
  el('msImport').handlers.click();assert.equal(el('msApply').disabled,true);
  el('msApply').handlers.click();el('msImport').handlers.click();assert.equal(saves,0);assert.equal(calls,1);
  el('msDocument').value=JSON.stringify({value:20});
  complete({document:{value:2},format:'tribute'});await new Promise(resolve=>setImmediate(resolve));
  assert.equal(JSON.parse(el('msDocument').value).value,20);assert.match(el('reStatus').textContent,/edits were retained/);
  assert.equal(el('msImport').disabled,false);
  el('msImport').handlers.click();
  el('msWrestler').value='102';el('msWrestler').handlers.change();
  complete({document:{value:3},format:'aurora'});await new Promise(resolve=>setImmediate(resolve));
  assert.equal(el('msDocument').value,'');assert.equal(el('msApply').disabled,true);
});

test('moveset save retains edits made while saving and advances the hash for the next save',async()=>{
  let complete,submitted;
  const el=page({async readMoveset(){return {sha256:'before',document:{value:10}};},saveMoveset(payload){submitted=payload;return new Promise(resolve=>{complete=resolve;});}});
  el('msWrestler').value='101';el('msLoad').handlers.click();await new Promise(resolve=>setImmediate(resolve));
  el('msApply').handlers.click();assert.equal(el('msApply').disabled,true);
  el('msDocument').value=JSON.stringify({value:20});
  complete({...submitted,sha256:'after',backup:'verified'});await new Promise(resolve=>setImmediate(resolve));
  assert.equal(JSON.parse(el('msDocument').value).value,20);assert.match(el('msHint').textContent,/remain unsaved/);
  el('msApply').handlers.click();assert.equal(submitted.expectedSha256,'after');assert.equal(submitted.document.value,20);
  complete({...submitted,sha256:'next',backup:'verified'});await new Promise(resolve=>setImmediate(resolve));
});

test('prepared attire form previews choices, enables save, and invalidates approval after edits', async () => {
  let payload, saves = 0;
  const el = page({
    async previewAttire(p) { payload = p; return { plan: { attireNum: 3 }, assets: [{}, {}, {}, {}] }; },
    async savePreparedAttire(p) { saves++; return { ...p, attireNum: 3, backupDir: 'backup' }; },
    async status() { return null; },
  });
  await el('addAttireCheck').handlers.click();
  assert.equal(payload.wrestlerId, 101);
  assert.equal(payload.attireNum, undefined);
  assert.equal(el('addAttireSave').disabled, false);
  el('addAttireName').handlers.input();
  assert.equal(el('addAttireSave').disabled, true);
  await el('addAttireCheck').handlers.click();
  await el('addAttireSave').handlers.click();
  assert.equal(saves, 1);
  assert.match(el('addAttireHint').textContent, /Saved attire 3/);
});

test('failed or stale preview keeps save disabled and permits retry', async () => {
  const el = page({ async previewAttire() { throw new Error('Prepared asset is missing'); } });
  await el('addAttireCheck').handlers.click();
  assert.equal(el('addAttireSave').disabled, true);
  assert.equal(el('addAttireCheck').disabled, false);
  assert.match(el('addAttireHint').textContent, /missing/);
  let finish;
  const pending = page({ previewAttire() { return new Promise(resolve => { finish = resolve; }); } });
  const call = pending('addAttireCheck').handlers.click();
  pending('addAttireName').handlers.input();
  finish({ plan: { attireNum: 3 }, assets: [] });
  await call;
  assert.equal(pending('addAttireSave').disabled, true);
  assert.match(pending('addAttireHint').textContent, /Choices changed/);
});

test('attire form passes selected native source and custom DDS to the service', async () => {
  let payload;
  const el = page({
    async chooseAttireSource() { return { canceled: false, file: 'C:/input/outfit' }; },
    async chooseAttireRender() { return { canceled: false, file: 'C:/input/render.dds' }; },
    async previewAttire(p) { payload = p; return { plan: { attireNum: 2 }, assets: [{}, {}, {}, {}, {}] }; },
  });
  await el('addAttireChooseSource').handlers.click();
  await el('addAttireChooseRender').handlers.click();
  await el('addAttireCheck').handlers.click();
  assert.equal(payload.sourceFolder, 'C:/input/outfit');
  assert.equal(payload.customDdsFile, 'C:/input/render.dds');
  assert.equal(payload.renderMode, 'custom');
  assert.equal(el('addAttireSave').disabled, false);
});

test('preview identifies retained shared materials before registration', async () => {
  const el=page({async previewAttire(){return {plan:{attireNum:2},assets:[{}],sharedDependencies:[{relativePath:'characters/_shared/materials/ula.jmtl'}]};}});
  await el('addAttireCheck').handlers.click();
  assert.match(el('addAttireHint').textContent,/characters\/_shared\/materials\/ula\.jmtl/);
  assert.match(el('addAttireHint').textContent,/not copied/);
  assert.equal(el('addAttireSave').disabled,false);
});

test('attribute page saves only changed mapped values with the loaded file hash',async()=>{
  let payload;
  const fields=[{index:0,value:90,group:'Attributes',label:'Arm Power',editable:true}];
  const nodes=[{value:'95',disabled:false,dataset:{profileAttribute:'0'}}];
  const el=page({async readAttributes(){return {wrestlerId:101,sha256:'before',fields};},async saveAttributes(p){payload=p;return {wrestlerId:101,sha256:'after',fields:[{...fields[0],value:95}],changed:[{}],backup:'backup'};}},nodes);
  el('attributeWrestler').value='101';await el('attributeLoad').handlers.click();
  assert.equal(el('attributeSave').disabled,false);
  await el('attributeSave').handlers.click();
  assert.equal(payload.expectedSha256,'before');assert.equal(payload.wrestlerId,101);assert.equal(payload.changes[0],95);
  assert.match(el('attributeHint').textContent,/Saved 1/);
  el('attributeWrestler').handlers.change();assert.equal(el('attributeSave').disabled,true);
});

test('attribute selection change discards a late load response',async()=>{
  let finish;const el=page({readAttributes(){return new Promise(resolve=>{finish=resolve;});}});
  el('attributeWrestler').value='101';const pending=el('attributeLoad').handlers.click();
  el('attributeWrestler').handlers.change();finish({wrestlerId:101,sha256:'old',fields:[]});await pending;
  assert.equal(el('attributeSave').disabled,true);assert.equal(el('attributeFields').innerHTML,'');
});

test('attribute form submits signed traits and HP keys while preserving untouched values outside UI range',async()=>{
  let payload;
  const fields=[{index:'hp.1',value:32,label:'Head',group:'Hit-point ratios',editable:true,min:0,max:255},{index:'trait.1',value:-75,label:'Trait 2',group:'Personality',editable:true,min:-100,max:100},{index:'trait.2',value:-127,label:'Trait 3',group:'Personality',editable:true,min:-100,max:100}];
  const nodes=[{value:'33',disabled:false,dataset:{profileAttribute:'hp.1'}},{value:'-100',disabled:false,dataset:{profileAttribute:'trait.1'}},{value:'-127',disabled:false,dataset:{profileAttribute:'trait.2'}}];
  const el=page({async readAttributes(){return {wrestlerId:101,sha256:'before',fields};},async saveAttributes(p){payload=p;return {wrestlerId:101,sha256:'after',fields,changed:[{},{}],backup:'backup'};}},nodes);
  el('attributeWrestler').value='101';await el('attributeLoad').handlers.click();await el('attributeSave').handlers.click();
  assert.equal(payload.changes['hp.1'],33);assert.equal(payload.changes['trait.1'],-100);
  assert.equal(Object.hasOwn(payload.changes,'trait.2'),false);
});

test('JSON import preserves the original save baseline and export/rating use unsaved form values',async()=>{
  const fields=Array.from({length:24},(_,index)=>({index,value:80,label:'Attribute '+index,group:'Attributes',editable:true,min:0,max:255}));
  const nodes=fields.map(f=>({value:'80',disabled:false,dataset:{profileAttribute:String(f.index)}}));
  let exported,calculated,saved;
  const el=page({
    async readAttributes(){return {wrestlerId:101,sha256:'before',fields};},
    async exportAttributes(p){exported=p;return {file:'attributes.json'};},
    async calculateAttributesRating(values){calculated=values;return {overall:95,basis:'reference'};},
    async importAttributes(){return {values:{0:97},fieldCount:1,ignored:['name']};},
    async saveAttributes(p){saved=p;return {wrestlerId:101,sha256:'after',fields,changed:[{}],backup:'backup'};},
  },nodes);
  el('attributeWrestler').value='101';await el('attributeLoad').handlers.click();nodes[0].value='95';
  await el('attributeExport').handlers.click();assert.equal(exported.changes[0],95);assert.equal(exported.expectedSha256,'before');
  await el('attributeCalculate').handlers.click();assert.equal(calculated.length,24);assert.equal(calculated[0],95);
  await el('attributeImport').handlers.click();assert.match(el('attributeFields').innerHTML,/value="97"/);
  assert.match(el('attributeHint').textContent,/Ignored fields: name/);
  nodes[0].value='97';await el('attributeSave').handlers.click();assert.equal(saved.changes[0],97);assert.equal(saved.expectedSha256,'before');
});
