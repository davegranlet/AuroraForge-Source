'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { createMatchTypeService } = require('./match-type-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const repo = path.join(__dirname, '..', '..', '..');
const fixture = path.join(repo, 'animation', 'tools', 'fixtures', 'matchtype');
const sdb = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe', 'Sdb', 'ENG.sdb');

function service() {
  return createMatchTypeService({ appRoot });
}

test('inspect reads the three tables and resolves real match types', () => {
  const report = service().inspect({ root: fixture, sdbPath: sdb });
  assert.strictEqual(report.ok, true);
  assert.strictEqual(report.matchTypes.length, 156);
  assert.ok(['2k26-offset-keyed', 'legacy-rolling-xor'].includes(report.sdbEncoding), 'detected encoding: ' + report.sdbEncoding);
  assert.strictEqual(report.sdbFallback, false);
  const one = report.matchTypes.find((row) => row.id === 1);
  assert.strictEqual(one.composition, 'ONE ON ONE');
  assert.strictEqual(one.rule, 'NORMAL');
});

test('a folder without Sdb/ENG.sdb falls back to the bundled reference SDB', () => {
  const report = service().inspect({ root: fixture });
  assert.strictEqual(report.sdbFallback, true);
  assert.strictEqual(report.sdbPath, sdb);
  assert.ok(report.matchTypes.filter((row) => row.composition).length >= 150);
});

test('inspect refuses a folder without the parallel tables', () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-matchtype-empty-'));
  try {
    assert.throws(() => service().inspect({ root: empty }), /does not contain Rules\/GameTypeData\.jsfb/);
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }
});

test('inspect asks for a folder instead of choosing one', () => {
  assert.throws(() => service().inspect({}), /Choose the folder that contains Rules\/GameTypeData\.jsfb/);
});

const TABLES = ['Rules/GameTypeData.jsfb', 'Rules/TagRuleData.jsfb', 'MatchCreator/MatchCreatorTables.jsfb'];
function sha(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}
function tempRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-matchtype-'));
  for (const rel of TABLES) {
    const target = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(fixture, ...rel.split('/')), target);
  }
  return dir;
}

test('writeField edits only the addressed field in a new copy, leaving the source unchanged', () => {
  const root = tempRoot();
  try {
    const svc = service();
    const report = svc.inspect({ root });
    const row = report.matchTypes.find((item) => item.id === 1);
    const table = row.rows.gameType.offset;
    const source = path.join(root, 'Rules', 'GameTypeData.jsfb');
    const before = sha(source);
    const beforeBytes = fs.statSync(source).size;
    const output = path.join(root, 'GameTypeData-edited.jsfb');
    const tool = require(path.join(repo, 'animation', 'tools', 'jsfb-field-editor.js'));
    const dataFields = tool.listFields(source).filter((f) => f.table === table && !f.structural && f.width === 4);
    assert.ok(dataFields.length, 'the match-type row must expose data fields');
    const pick = dataFields[0];
    const next = (pick.value + 1) >>> 0;
    const result = svc.writeField({ root, tableFile: 'Rules/GameTypeData.jsfb', table, field: pick.field, value: next, output });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.originalUnchanged, true);
    assert.strictEqual(result.readBackMatches, true);
    assert.strictEqual(result.readBack.value, next);
    assert.strictEqual(result.bytesAfter, beforeBytes);
    assert.strictEqual(fs.statSync(source).size, beforeBytes);
    assert.strictEqual(sha(source), before);
    assert.ok(fs.existsSync(output));
    assert.notStrictEqual(result.sha256Before, result.sha256After);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a write that would repoint the table graph is refused', () => {
  const root = tempRoot();
  try {
    const svc = service();
    const report = svc.inspect({ root });
    const row = report.matchTypes.find((item) => item.id === 1);
    const table = row.rows.gameType.offset;
    const source = path.join(root, 'Rules', 'GameTypeData.jsfb');
    const before = sha(source);
    const tool = require(path.join(repo, 'animation', 'tools', 'jsfb-field-editor.js'));
    const reference = tool.listFields(source).find((f) => f.table === table && f.structural);
    assert.ok(reference, 'the row must contain a table reference');
    assert.throws(
      () => svc.writeField({ root, tableFile: 'Rules/GameTypeData.jsfb', table, field: reference.field, value: reference.value + 1, output: path.join(root, 'nope.jsfb') }),
      /structure/i
    );
    assert.strictEqual(sha(source), before);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('writeField refuses the source path, an existing output, and a non-match-type table', () => {
  const root = tempRoot();
  try {
    const svc = service();
    const report = svc.inspect({ root });
    const table = report.matchTypes.find((item) => item.id === 1).rows.gameType.offset;
    const source = path.join(root, 'Rules', 'GameTypeData.jsfb');
    assert.throws(() => svc.writeField({ root, tableFile: 'Rules/GameTypeData.jsfb', table, field: 2, value: 1, output: source }), /different output file/);
    const existing = path.join(root, 'exists.jsfb');
    fs.writeFileSync(existing, 'x');
    assert.throws(() => svc.writeField({ root, tableFile: 'Rules/GameTypeData.jsfb', table, field: 2, value: 1, output: existing }), /overwrite an existing output/);
    assert.throws(() => svc.writeField({ root, tableFile: 'Entrances/EntranceListData.jsfb', table, field: 0, value: 1, output: path.join(root, 'x.jsfb') }), /three match-type tables/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function syntheticSdb(names) {
  const { transform } = require(path.join(repo, 'animation', 'tools', 'sdb-2k26.js'));
  const tableEnd = 8 + names.length * 12;
  let offset = tableEnd;
  const header = Buffer.alloc(tableEnd);
  header.writeUInt32LE(256, 0);
  header.writeUInt32LE(names.length, 4);
  const payloads = [];
  names.forEach((name, index) => {
    const plain = Buffer.from(name.text, 'utf8');
    header.writeUInt32LE(offset, 8 + index * 12);
    header.writeUInt32LE(plain.length, 12 + index * 12);
    header.writeUInt32LE(name.id, 16 + index * 12);
    payloads.push(transform(plain, offset));
    offset += plain.length;
  });
  return Buffer.concat([header, ...payloads]);
}

test('appendMatchType adds one row to all three tables in an empty output folder', () => {
  const root = tempRoot();
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-matchtype-out-'));
  try {
    fs.mkdirSync(path.join(root, 'Sdb'), { recursive: true });
    fs.writeFileSync(path.join(root, 'Sdb', 'ENG.sdb'), syntheticSdb([{ id: 1, text: 'ONE ON ONE' }, { id: 2, text: 'NORMAL' }]));
    const source = path.join(root, 'Rules', 'GameTypeData.jsfb');
    const before = sha(source);
    const result = service().appendMatchType({ root, template: 1, id: 157, composition: 'AURORA TEST', rule: 'TEST RULE', outputDir: out });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.sourceUnchanged, true);
    assert.strictEqual(result.namesResolved, true);
    assert.strictEqual(result.rowsBefore, 156);
    assert.strictEqual(result.rowsAfter, 157);
    assert.strictEqual(result.added.id, 157);
    assert.strictEqual(result.added.composition, 'AURORA TEST');
    assert.strictEqual(result.added.rule, 'TEST RULE');
    assert.strictEqual(sha(source), before);
    assert.ok(fs.existsSync(path.join(out, 'Rules', 'GameTypeData.jsfb')));
    assert.ok(fs.existsSync(path.join(out, 'Rules', 'TagRuleData.jsfb')));
    assert.ok(fs.existsSync(path.join(out, 'MatchCreator', 'MatchCreatorTables.jsfb')));
    assert.ok(fs.existsSync(path.join(out, 'ENG.sdb')));
    assert.ok(fs.existsSync(path.join(out, 'RECEIPT.json')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});
