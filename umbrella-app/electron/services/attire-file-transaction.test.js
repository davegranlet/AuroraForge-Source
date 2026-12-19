'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { commitAttireFiles, commitPreparedFiles } = require('./attire-file-transaction');
const hash = b => crypto.createHash('sha256').update(b).digest('hex');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(__dirname, '.attire-transaction-test-'));
  t.after(() => { assert.equal(path.dirname(root), __dirname); fs.rmSync(root, { recursive: true, force: true }); });
  const keys = ['costumes', 'mapping', 'profiles', 'sdb'];
  const files = {}, inputs = {}, outputs = {}, receipt = { files: {}, committed: false };
  for (const key of keys) {
    files[key] = path.join(root, `${key}.bin`);
    inputs[key] = Buffer.from(`old ${key}`); outputs[key] = Buffer.from(`new ${key}`);
    fs.writeFileSync(files[key], inputs[key]);
    receipt.files[key] = { beforeSha256: hash(inputs[key]), afterSha256: hash(outputs[key]) };
  }
  return { files, inputs, prepared: { outputs, receipt }, backupRoot: path.join(root, 'backups') };
}

test('attire transaction saves all members and retains verified backups and committed journal', t => {
  const f = fixture(t), result = commitAttireFiles(f);
  assert.equal(result.committed, true);
  const journal = JSON.parse(fs.readFileSync(result.journalFile));
  assert.equal(journal.state, 'committed');
  for (const entry of journal.entries) {
    assert.deepEqual(fs.readFileSync(entry.file), f.prepared.outputs[entry.key]);
    assert.deepEqual(fs.readFileSync(entry.backup), f.inputs[entry.key]);
  }
});
test('named EntVic transaction rolls back every replacement position and validates member names',t=>{
 for(let failure=0;failure<4;failure++){
  const f=fixture(t),keys=['entrance','victory','movies','profiles'],old=Object.keys(f.files),files={},inputs={},outputs={},receipt={files:{}};
  keys.forEach((key,i)=>{files[key]=f.files[old[i]];inputs[key]=f.inputs[old[i]];outputs[key]=f.prepared.outputs[old[i]];receipt.files[key]=f.prepared.receipt.files[old[i]];});
  let calls=0;assert.throws(()=>commitPreparedFiles({keys,files,inputs,prepared:{outputs,receipt},backupRoot:f.backupRoot},{renameSync(from,to){fs.renameSync(from,to);if(calls++===failure)throw new Error('EntVic injected failure');}}),/preserved\/restored/);
  for(const key of keys)assert.deepEqual(fs.readFileSync(files[key]),inputs[key]);
 }
 assert.throws(()=>commitPreparedFiles({keys:['../escape']}),/member names/);
});

test('attire transaction refuses stale inputs and tampered preparation before changing files', t => {
  const f = fixture(t);
  fs.writeFileSync(f.files.sdb, 'concurrent edit');
  assert.throws(() => commitAttireFiles(f), /changed since/);
  assert.deepEqual(fs.readFileSync(f.files.mapping), f.inputs.mapping);
  assert.equal(fs.existsSync(f.backupRoot), false);
  fs.writeFileSync(f.files.sdb, f.inputs.sdb);
  f.prepared.outputs.mapping[0] ^= 1;
  assert.throws(() => commitAttireFiles(f), /receipt mismatch/);
});

test('attire transaction restores originals after each possible interrupted replacement', t => {
  for (let failure = 0; failure < 4; failure++) {
    const f = fixture(t); let calls = 0;
    assert.throws(() => commitAttireFiles(f, { renameSync(from, to) {
      fs.renameSync(from, to);
      if (calls++ === failure) throw new Error('injected after rename');
    } }), /Original files preserved\/restored/);
    for (const key of Object.keys(f.files)) assert.deepEqual(fs.readFileSync(f.files[key]), f.inputs[key]);
    const backup = fs.readdirSync(f.backupRoot)[0];
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.backupRoot, backup, 'transaction.json'))).state, 'rolled-back');
  }
});

test('attire transaction preserves concurrent edits and reports recovery required', t => {
  const f = fixture(t); let calls = 0;
  assert.throws(() => commitAttireFiles(f, { renameSync(from, to) {
    fs.renameSync(from, to);
    if (calls++ === 1) { fs.writeFileSync(f.files.costumes, 'external edit'); throw new Error('stop'); }
  } }), /Recovery required/);
  assert.equal(fs.readFileSync(f.files.costumes, 'utf8'), 'external edit');
  assert.deepEqual(fs.readFileSync(f.files.mapping), f.inputs.mapping);
});

test('attire transaction copies new assets without overwriting sources or destinations', t => {
  const f = fixture(t), root = path.dirname(f.files.costumes), source = path.join(root, 'source.mcd'), bytes = Buffer.from('asset bytes');
  fs.writeFileSync(source, bytes);
  f.assetRoot = root;
  f.prepared.assetImports = [{ sourceFile: source, relativePath: 'characters/new/asset.mcd', sha256: hash(bytes) }];
  const result = commitAttireFiles(f);
  assert.equal(result.assetCopies.length, 1);
  assert.deepEqual(fs.readFileSync(path.join(root, 'characters/new/asset.mcd')), bytes);
  assert.deepEqual(fs.readFileSync(source), bytes);
});

test('attire transaction rolls back created assets together with existing tables', t => {
  const f = fixture(t), root = path.dirname(f.files.costumes), source = path.join(root, 'source.mcd'), bytes = Buffer.from('asset bytes');
  fs.writeFileSync(source, bytes);
  f.assetRoot = root;
  f.prepared.assetImports = [{ sourceFile: source, relativePath: 'characters/new/asset.mcd', sha256: hash(bytes) }];
  assert.throws(() => commitAttireFiles(f, { renameSync(from, to) { fs.renameSync(from, to); throw new Error('fail after table replacement'); } }), /restored/);
  assert.equal(fs.existsSync(path.join(root, 'characters/new/asset.mcd')), false);
  for (const [key,file] of Object.entries(f.files)) assert.deepEqual(fs.readFileSync(file), f.inputs[key]);
  assert.deepEqual(fs.readFileSync(source), bytes);
});

test('attire transaction refuses changed sources and occupied asset destinations', t => {
  const f = fixture(t), root = path.dirname(f.files.costumes), source = path.join(root, 'source.mcd');
  fs.writeFileSync(source, 'changed'); f.assetRoot = root;
  f.prepared.assetImports = [{ sourceFile: source, relativePath: 'characters/new/asset.mcd', sha256: hash(Buffer.from('old')) }];
  assert.throws(() => commitAttireFiles(f), /Source asset changed/);
  f.prepared.assetImports[0].relativePath = 'source.mcd';
  assert.throws(() => commitAttireFiles(f), /already exists/);
  for (const [key,file] of Object.entries(f.files)) assert.deepEqual(fs.readFileSync(file), f.inputs[key]);
});

test('attire transaction verifies source bytes then applies only planned hash relocations', t => {
  const f=fixture(t),root=path.dirname(f.files.costumes),source=path.join(root,'material.jmtl'),before=Buffer.alloc(24,0x33);
  before.writeBigUInt64LE(123n,8);fs.writeFileSync(source,before);const after=Buffer.from(before);after.writeBigUInt64LE(456n,8);
  f.assetRoot=root;f.prepared.assetImports=[{sourceFile:source,relativePath:'characters/new/material.jmtl',sourceSha256:hash(before),sha256:hash(after),relocations:[{offset:8,from:'123',to:'456'}]}];
  const result=commitAttireFiles(f);assert.equal(result.assetCopies[0].relocationCount,1);assert.deepEqual(fs.readFileSync(source),before);assert.deepEqual(fs.readFileSync(path.join(root,'characters/new/material.jmtl')),after);
});
