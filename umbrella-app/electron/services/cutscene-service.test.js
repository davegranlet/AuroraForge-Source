'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createCutsceneService } = require('./cutscene-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const repo = path.join(__dirname, '..', '..', '..');
const skeleton = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe');
const sdb = path.join(skeleton, 'Sdb', 'ENG.sdb');
const fallbackFixture = path.join(repo, 'animation', 'tools', 'fixtures', 'cutscene', 'CutsceneFallbackData.jsfb');

function sha(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}
function tempRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-cutscene-svc-'));
  for (const rel of ['Cutscene/CutsceneNoRegistry.jsfb', 'Cutscene/ListData/CutsceneCastData.jsfb']) {
    const target = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(skeleton, ...rel.split('/')), target);
  }
  const fb = path.join(dir, 'Cutscene', 'ListData', 'CutsceneFallbackData.jsfb');
  fs.mkdirSync(path.dirname(fb), { recursive: true });
  fs.copyFileSync(fallbackFixture, fb);
  return dir;
}
function service() {
  return createCutsceneService({ appRoot });
}

test('inspect reads the registry and both list tables', () => {
  const root = tempRoot();
  try {
    const report = service().inspect({ root, sdbPath: sdb });
    assert.strictEqual(report.tables.registry.count, 2353);
    assert.strictEqual(report.tables.cast.count, 296);
    assert.strictEqual(report.tables.fallback.count, 170);
    assert.strictEqual(report.tables.registry.rows[0].name, 'THE ROCK');
    assert.ok(report.tables.cast.vectorOffset > 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('writeField edits a cast field into a new copy and leaves the source unchanged', () => {
  const root = tempRoot();
  try {
    const svc = service();
    const report = svc.inspect({ root, sdbPath: sdb });
    const row = report.tables.cast.rows.find((item) => item.table && item.fields.length);
    const field = row.fields.find((item) => item.size === 4);
    const source = path.join(root, 'Cutscene', 'ListData', 'CutsceneCastData.jsfb');
    const before = sha(source);
    const output = path.join(root, 'cast-edited.jsfb');
    const result = svc.writeField({ root, tableFile: 'Cutscene/ListData/CutsceneCastData.jsfb', table: row.table, field: field.field, value: field.value + 1, output });
    assert.strictEqual(result.originalUnchanged, true);
    assert.strictEqual(result.readBackMatches, true);
    assert.strictEqual(result.bytesAfter, fs.statSync(source).size);
    assert.strictEqual(sha(source), before);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('appendRegistry adds a row and writes the requested name id', () => {
  const root = tempRoot();
  try {
    const svc = service();
    const report = svc.inspect({ root, sdbPath: sdb });
    const template = report.tables.registry.rows[0];
    const source = path.join(root, 'Cutscene', 'CutsceneNoRegistry.jsfb');
    const before = sha(source);
    const output = path.join(root, 'registry-new.jsfb');
    const result = svc.appendRegistry({ root, templateId: template.id, newId: 90001, nameId: template.nameId, output });
    assert.strictEqual(result.verified, true);
    assert.strictEqual(result.countAfter, 2354);
    assert.strictEqual(result.nameWritten, template.nameId);
    assert.strictEqual(result.originalUnchanged, true);
    assert.strictEqual(sha(source), before);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('duplicateRow adds a cast row through the generic writer', () => {
  const root = tempRoot();
  try {
    const svc = service();
    const report = svc.inspect({ root, sdbPath: sdb });
    const cast = report.tables.cast;
    const source = path.join(root, 'Cutscene', 'ListData', 'CutsceneCastData.jsfb');
    const before = sha(source);
    const output = path.join(root, 'cast-duplicated.jsfb');
    const result = svc.duplicateRow({ root, tableFile: 'Cutscene/ListData/CutsceneCastData.jsfb', vectorOffset: cast.vectorOffset, recordIndex: cast.rows[cast.rows.length - 1].index, newId: 90002, output });
    assert.strictEqual(result.countBefore, 296);
    assert.strictEqual(result.countAfter, 297);
    assert.strictEqual(result.originalUnchanged, true);
    assert.strictEqual(sha(source), before);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('writeField covers every field width, including 64-bit ids and slots of wide records', () => {
  const root = tempRoot();
  try {
    const svc = service();
    const registry = path.join(root, 'Cutscene', 'CutsceneNoRegistry.jsfb');
    const before = sha(registry);
    const rows = require(path.join(repo, 'animation', 'tools', 'jsfb-field-editor.js')).listFields(registry);
    const pick = (width) => rows.find((row) => row.width === width && !row.structural && (width < 8 || (row.slots || []).length > 1));

    const u8 = pick(1);
    const u16 = pick(2);
    const u32 = pick(4);
    const f32 = rows.find((row) => row.width === 4 && !row.structural && row !== u32);
    const u64 = pick(8);
    const wide = pick(12);

    const cases = [
      { name: 'u8', row: u8, payload: { value: (u8.value + 3) & 0xff } },
      { name: 'u16', row: u16, payload: { value: (u16.value + 3) & 0xffff } },
      { name: 'u32', row: u32, payload: { value: (u32.value + 3) >>> 0 } },
      { name: 'f32', row: f32, payload: { float: Math.fround((f32.f32 || 0) + 1.5) } },
      { name: 'u64-hash', row: u64, payload: { hash: 'aurora/width-test' } },
      { name: 'slot', row: wide, payload: { sub: 1, value: (wide.slots[1].value + 3) >>> 0 } }
    ];

    for (const item of cases) {
      const output = path.join(root, `width-${item.name}.jsfb`);
      const result = svc.writeField({
        root,
        tableFile: 'Cutscene/CutsceneNoRegistry.jsfb',
        table: item.row.table,
        field: item.row.field,
        output,
        ...item.payload
      });
      assert.strictEqual(result.readBackMatches, true, `${item.name} must read back`);
      assert.strictEqual(result.originalUnchanged, true, `${item.name} must leave the source alone`);
      fs.rmSync(output, { force: true });
    }

    const structural = rows.find((row) => row.structural);
    assert.throws(
      () => svc.writeField({ root, tableFile: 'Cutscene/CutsceneNoRegistry.jsfb', table: structural.table, field: structural.field, value: 0, output: path.join(root, 'nope.jsfb') }),
      /structure/i,
      'a write that repoints the graph must be refused'
    );
    assert.strictEqual(sha(registry), before);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
