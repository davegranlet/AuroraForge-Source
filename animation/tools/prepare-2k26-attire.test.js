'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { prepareAttire } = require('./prepare-2k26-attire');
const root = process.env.AURORA_2K26_REFERENCE_ROOT;

// Explicit external-reference integration test: source files are read only.
test('four-table attire preparation preserves sources and cross-links outputs', { skip: !root }, () => {
  const names = { costumes: 'Characters/CostumesTable.jsfb', mapping: 'Characters/CharacterMapping.jsfb', profiles: 'Roster/CharProfileTable.jsfb', sdb: 'Sdb/ENG.sdb' };
  const inputs = Object.fromEntries(Object.entries(names).map(([key, name]) => [key, fs.readFileSync(path.join(root, name))]));
  const snapshots = Object.fromEntries(Object.entries(inputs).map(([key, value]) => [key, Buffer.from(value)]));
  const c = require('./append-2k26-costume-entry'), m = require('./append-2k26-character-mapping-entry'), p = require('./append-2k26-profile-attire');
  const sr = require('./sdb-read').readSdbRecords(inputs.sdb);
  const cr = c.readRows(inputs.costumes), mr = m.readRows(inputs.mapping), ps = p.profiles(inputs.profiles);
  const hashNames = ['characterFolderHash', 'attireFolderHash', 'basemodelMdlHash', 'basemodelMtlsHash', 'attireMdlHash', 'attireMtlsHash'];
  const t = mr.find(r => r.fields.attireNum !== undefined && hashNames.every(k => r.fields[k] !== undefined));
  const attireNum = Array.from({ length: 25 }, (_, i) => i + 1).find(n => !cr.some(r => r.wrestlerId === t.wrestlerId && r.attireNum === n) && !mr.some(r => r.wrestlerId === t.wrestlerId && (r.fields.attireNum ?? 0) === n));
  const links = new Set([...cr.map(r => r.linkId), ...mr.map(r => r.fields.newUnk2), ...ps.flatMap(r => r.attireVector.tables.map(at => p.readAttire(inputs.profiles, at).linkId))]);
  let linkId = 1; while (links.has(linkId)) linkId++;
  const ids = new Set(sr.map(r => r.id)); let nameSdbId = 1; while (ids.has(nameSdbId)) nameSdbId++;
  const plan = { wrestlerId: t.wrestlerId, attireNum, linkId, nameSdbId, name: 'Aurora diagnostic attire', mappingTemplateIndex: t.rowIndex, mappingValues: Object.fromEntries(hashNames.map(k => [k, t.fields[k]])), profileValues: { unc2: '0', unc3: 0, emptyField4: 0, attireId: 0, renderHash: '0' } };
  const prepared = prepareAttire(inputs, plan);
  assert.equal(c.readRows(prepared.outputs.costumes).length, cr.length + 1);
  assert.equal(m.readRows(prepared.outputs.mapping).length, mr.length + 1);
  assert.equal(p.readProfileAttires(prepared.outputs.profiles, t.wrestlerId).at(-1).linkId, linkId);
  assert.equal(prepared.receipt.existingSdbNamesVerified, sr.length);
  assert.equal(prepared.receipt.committed, false);
  for (const key of Object.keys(inputs)) assert.deepEqual(inputs[key], snapshots[key]);
  // Reject each global collision and a late writer failure before any commit.
  assert.throws(() => prepareAttire(inputs, { ...plan, linkId: cr.find(r => r.linkId).linkId }), /occupied/);
  assert.throws(() => prepareAttire(inputs, { ...plan, nameSdbId: sr.find(r => r.id).id }), /occupied/);
  assert.throws(() => prepareAttire(inputs, { ...plan, profileValues: { ...plan.profileValues, renderHash: 'bad' } }), /renderHash/);
  for (const key of Object.keys(inputs)) assert.deepEqual(inputs[key], snapshots[key]);
});

test('four-table preparation rejects absent buffers before reading schemas', () => {
  assert.throws(() => prepareAttire({}, {}), /Missing costumes buffer/);
});
