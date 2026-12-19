'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { companionView, registrationReferences, numericForms, readCutscenePackageView, VIEW_SCHEMA } = require('./cutscene-package-view');

// Minimal JSFB builder: a root table whose field 0 is a vector of 4-field
// records. Field 0 of each record carries a 32-bit value.
function buildRegistry(records) {
  const chunks = [];
  let offset = 0;
  const place = (buffer) => {
    const at = offset;
    chunks.push({ at, buffer });
    offset += buffer.length;
    return at;
  };
  place(Buffer.alloc(8));
  const rootVtable = Buffer.alloc(6);
  rootVtable.writeUInt16LE(6, 0);
  rootVtable.writeUInt16LE(8, 2);
  rootVtable.writeUInt16LE(4, 4);
  const rootVtableAt = place(rootVtable);
  place(Buffer.alloc(2));
  const rootTableAt = place(Buffer.alloc(8));
  const vectorAt = place(Buffer.alloc(4 + records.length * 4));
  const layout = records.map((record) => {
    const vtable = Buffer.alloc(12);
    vtable.writeUInt16LE(12, 0);
    vtable.writeUInt16LE(20, 2);
    [4, 8, 12, 16].forEach((rel, index) => vtable.writeUInt16LE(rel, 4 + index * 2));
    const vtableAt = place(vtable);
    const tableAt = place(Buffer.alloc(20));
    const table = chunks.find((chunk) => chunk.at === tableAt).buffer;
    table.writeInt32LE(tableAt - vtableAt, 0);
    table.writeUInt32LE(record.id >>> 0, 4);
    table.writeUInt32LE(record.extra >>> 0, 8);
    table.writeUInt32LE(0xffffffff, 12);
    return { tableAt };
  });
  const buffer = Buffer.alloc(offset);
  for (const chunk of chunks) chunk.buffer.copy(buffer, chunk.at);
  buffer.writeUInt32LE(rootTableAt, 0);
  buffer.write('Cuts', 4, 'ascii');
  buffer.writeInt32LE(rootTableAt - rootVtableAt, rootTableAt);
  buffer.writeUInt32LE(vectorAt - (rootTableAt + 4), rootTableAt + 4);
  buffer.writeUInt32LE(records.length, vectorAt);
  layout.forEach((entry, index) => {
    const slotAt = vectorAt + 4 + index * 4;
    buffer.writeUInt32LE(entry.tableAt - slotAt, slotAt);
  });
  return buffer;
}

let temp = '';

test.before(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-cutscene-view-'));
});

test.after(() => {
  fs.rmSync(temp, { recursive: true, force: true });
});

test('derives the numeric forms of a motion id without assuming one is real', () => {
  assert.deepStrictEqual(numericForms('1001472'), ['1001472', '1472']);
  assert.deepStrictEqual(numericForms('1472'), ['1472']);
  assert.deepStrictEqual(numericForms('14002'), ['14002']);
});

test('reports which companion files are present and missing per motion', () => {
  const files = [
    { relativePath: 'Animation/Entrance/1001472.clips' },
    { relativePath: 'Animation/Entrance/1001472.adefs' },
    { relativePath: 'Cutscene/CaeAdvanced/1001472.jsfb' },
    { relativePath: 'Animation/Entrance/1001473.clips' },
    { relativePath: 'Cutscene/CaeAdvanced/1001473.jsfb' },
    { relativePath: 'Animation/Entrance/1001474.adefs' },
    { relativePath: 'Particle/Superstar/0565.jsfb' }
  ];
  const view = companionView(['1001472', '1001473', '1001474', '1001475'], files);
  assert.strictEqual(view.motions.length, 4);
  assert.strictEqual(view.completeCount, 1);
  assert.strictEqual(view.incompleteCount, 3);
  const first = view.motions[0];
  assert.strictEqual(first.motionId, '1001472');
  assert.strictEqual(first.complete, true);
  assert.deepStrictEqual(first.present, ['.adefs', '.clips', '.jsfb']);
  assert.deepStrictEqual(first.files, ['Animation/Entrance/1001472.adefs', 'Animation/Entrance/1001472.clips', 'Cutscene/CaeAdvanced/1001472.jsfb']);
  const second = view.motions[1];
  assert.deepStrictEqual(second.missing, ['.adefs']);
  const fourth = view.motions[3];
  assert.deepStrictEqual(fourth.files, []);
  assert.deepStrictEqual(fourth.missing, ['.clips', '.adefs', '.jsfb']);
});

test('finds motion ids inside the pack own registry tables and labels the matched form', () => {
  const pack = path.join(temp, 'pack');
  fs.mkdirSync(path.join(pack, 'Cutscene'), { recursive: true });
  fs.writeFileSync(path.join(pack, 'Cutscene', 'CutsceneNoRegistry.jsfb'), buildRegistry([
    { id: 1472, extra: 0x11223344 },
    { id: 1473, extra: 0x55667788 },
    { id: 9999, extra: 0 }
  ]));
  fs.mkdirSync(path.join(pack, 'Audio'), { recursive: true });
  fs.writeFileSync(path.join(pack, 'Audio', 'notatable.jsfb'), Buffer.from('nope'));
  const result = registrationReferences(pack, ['1001472', '1001473', '1001474']);
  assert.strictEqual(result.jsfbFilesScanned, 2);
  assert.strictEqual(result.truncated, false);
  assert.strictEqual(result.referenceCount, 2);
  assert.deepStrictEqual(result.motionsWithoutReferences, ['1001474']);
  const hit = result.references[0];
  assert.strictEqual(hit.matchedMotionId, '1001472');
  assert.strictEqual(hit.matchedForm, '1472');
  assert.strictEqual(hit.exact, false);
  assert.strictEqual(hit.recordIndex, 0);
  assert.strictEqual(hit.field, 0);
  assert.strictEqual(result.perMotion[0].referenceCount, 1);
  assert.strictEqual(path.basename(result.perMotion[0].files[0]), 'CutsceneNoRegistry.jsfb');
});

test('combines companions and registration into one package view', () => {
  const pack = path.join(temp, 'combined');
  fs.mkdirSync(path.join(pack, 'Animation', 'Entrance'), { recursive: true });
  fs.mkdirSync(path.join(pack, 'Cutscene'), { recursive: true });
  fs.writeFileSync(path.join(pack, 'Animation', 'Entrance', '1001472.clips'), 'clips');
  fs.writeFileSync(path.join(pack, 'Animation', 'Entrance', '1001472.adefs'), 'adefs');
  fs.writeFileSync(path.join(pack, 'Cutscene', 'CaeAdvanced.jsfb'), buildRegistry([{ id: 1001472, extra: 1 }]));
  const files = [
    { relativePath: 'Animation/Entrance/1001472.clips' },
    { relativePath: 'Animation/Entrance/1001472.adefs' },
    { relativePath: 'Animation/Entrance/1001473.clips' }
  ];
  const view = readCutscenePackageView(pack, ['1001472', '1001473'], files);
  assert.strictEqual(view.schema, VIEW_SCHEMA);
  assert.strictEqual(view.summary.motionCount, 2);
  assert.strictEqual(view.summary.completeCompanions, 0);
  assert.strictEqual(view.summary.incompleteCompanions, 2);
  assert.strictEqual(view.summary.motionsWithRegistrationReferences, 1);
  assert.strictEqual(view.summary.motionsWithoutRegistrationReferences, 1);
  assert.strictEqual(view.summary.registrationReferenceCount, 1);
  const exact = view.registration.perMotion.find((entry) => entry.motionId === '1001472');
  assert.strictEqual(exact.referenceCount, 1);
  assert.strictEqual(readCutscenePackageView(path.join(temp, 'empty'), [], []).summary.motionCount, 0);
});
