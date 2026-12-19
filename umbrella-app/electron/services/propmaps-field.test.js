'use strict';

// Prop-map records have fifteen typed fields (u32, u8, string, u64). This proves the editor
// writes every type, can add a field the record does not carry, and never touches the source.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createPropmapsEditorService } = require('./propmaps-editor-service');

const repo = path.join(__dirname, '..', '..', '..');
const source = path.join(__dirname, '..', '..', 'app', 'skeletons', '14000-base', 'BakeMe', 'Props', 'PropsData', 'PropsData_AssetMap.jsfb');
const schema = require(path.join(repo, 'animation', 'tools', 'aurora-formats', 'propmaps.js'));

function harness() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-propmap-'));
  const working = path.join(dir, 'PropsData_AssetMap.jsfb');
  fs.copyFileSync(source, working);
  return { dir, working, service: createPropmapsEditorService({}) };
}

const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('every field type in a prop-map record is written and read back', () => {
  const { dir, working, service } = harness();
  try {
    const before = sha(working);
    const inspected = service.inspect(working);
    assert.strictEqual(inspected.schema.types.length, 15, 'the record type must be reported to the screen');

    const recordIndex = inspected.records.findIndex((row) => !row.nullRecord && (row.fields || []).length >= 14);
    assert.ok(recordIndex >= 0, 'a full record must exist');
    const byIndex = new Map(inspected.records[recordIndex].fields.map((field) => [field.index, field]));

    const edits = [];
    const expected = new Map();
    for (let index = 0; index < schema.RECORD_FIELD_TYPES.length; index += 1) {
      const type = schema.RECORD_FIELD_TYPES[index];
      const field = byIndex.get(index);
      if (!field) continue;
      if (type === 'u32') { const next = ((Number(field.value) >>> 0) + 1) >>> 0; edits.push({ recordIndex, fieldIndex: index, value: String(next) }); expected.set(index, next); }
      else if (type === 'u8') { const next = (Number(field.value) + 1) & 0xff; edits.push({ recordIndex, fieldIndex: index, value: String(next) }); expected.set(index, next); }
      else if (type === 'string') { edits.push({ recordIndex, fieldIndex: index, value: 'PROOF NAME' }); expected.set(index, 'PROOF NAME'); }
      else if (type === 'u64') { const next = (BigInt(field.value) + 1n) & ((1n << 64n) - 1n); edits.push({ recordIndex, fieldIndex: index, value: `0x${next.toString(16)}` }); expected.set(index, next); }
    }
    assert.ok(expected.size >= 10, 'most fields of a full record must be editable');

    const saved = service.saveCopy(working, path.join(dir, 'edited.jsfb'), { edits });
    const savedRecord = saved.records[recordIndex];
    for (const [index, want] of expected) {
      const field = (savedRecord.fields || []).find((row) => row.index === index);
      assert.ok(field, `field ${index} must be present in the copy`);
      if (typeof want === 'bigint') assert.strictEqual(BigInt(field.value), want, `field ${index}`);
      else if (typeof want === 'number') assert.strictEqual(Number(field.value), want, `field ${index}`);
      else assert.strictEqual(String(field.value), want, `field ${index}`);
    }
    assert.strictEqual(sha(working), before, 'the source must not change');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a field the record does not carry can be added, and the source stays separate', () => {
  const { dir, working, service } = harness();
  try {
    const before = sha(working);
    const inspected = service.inspect(working);
    const partial = inspected.records.findIndex((row) => !row.nullRecord && (row.fields || []).length < schema.RECORD_FIELD_TYPES.length);
    assert.ok(partial >= 0, 'a record with an absent field must exist');
    const present = new Set((inspected.records[partial].fields || []).map((f) => f.index));
    let missing = -1;
    for (let i = 0; i < schema.RECORD_FIELD_TYPES.length; i += 1) if (!present.has(i)) { missing = i; break; }
    assert.ok(missing >= 0);

    const value = schema.RECORD_FIELD_TYPES[missing] === 'string' ? 'ADDED' : '1';
    const added = service.saveCopy(working, path.join(dir, 'added.jsfb'), { edits: [{ recordIndex: partial, fieldIndex: missing, value }] });
    assert.ok((added.records[partial].fields || []).some((f) => f.index === missing), 'the added field must be in the copy');
    assert.strictEqual(sha(working), before);
    assert.throws(() => service.saveCopy(working, working, { edits: [] }), /separate copy/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
