'use strict';

// PropsPositions carries 32 match rows and 157 addressable fields (u8, u32, 8- and 12-byte
// records plus 10/14-byte records with no four-byte slot). This proves field writes, that the
// match rows stay identical, and that an unsupported width is refused.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createPropsMatchEditorService } = require('./props-match-editor-service');

const source = path.join(__dirname, '..', '..', 'app', 'skeletons', '14000-base', 'BakeMe', 'Environment', 'EnvironmentSetup', 'PropsPositions.jsfb');

function harness() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-propsmatch-'));
  const working = path.join(dir, 'PropsPositions.jsfb');
  fs.copyFileSync(source, working);
  return { dir, working, service: createPropsMatchEditorService({}) };
}

const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('PropsPositions fields of every addressable width are written and read back', () => {
  const { dir, working, service } = harness();
  try {
    const before = sha(working);
    const rows = service.listPositionFields(working);
    assert.ok(rows.count > 100, 'the table must expose its fields: ' + rows.count);
    const pick = (width) => rows.fields.find((row) => row.width === width && !row.structural && (width < 8 || (row.slots || []).length > 1));

    const u8 = pick(1);
    const u32 = pick(4);
    const u64 = pick(8);
    const wide = pick(12);
    const cases = [];
    if (u8) cases.push(['u8', u8, { value: (u8.value + 3) & 0xff }]);
    cases.push(['u32', u32, { value: (u32.value + 3) >>> 0 }]);
    if (u64) cases.push(['hash', u64, { hash: 'aurora/props-test' }]);
    if (wide) cases.push(['slot', wide, { sub: 1, value: (wide.slots[1].value + 3) >>> 0 }]);

    for (const [name, row, payload] of cases) {
      const output = path.join(dir, `out-${name}.jsfb`);
      const result = service.writePositionField({ file: working, table: row.table, field: row.field, output, ...payload });
      assert.strictEqual(result.readBackMatches, true, `${name} must read back`);
      assert.strictEqual(result.sourceUnchanged, true, `${name} must leave the source alone`);
      fs.rmSync(output, { force: true });
    }
    assert.strictEqual(sha(working), before);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a write keeps the match rows identical and refuses a record with no four-byte slot', () => {
  const { dir, working, service } = harness();
  try {
    const beforeRows = JSON.stringify(service.inspectPositions(working).matchRows);
    const u32 = service.listPositionFields(working).fields.find((row) => row.width === 4 && !row.structural);
    const output = path.join(dir, 'rows.jsfb');
    service.writePositionField({ file: working, table: u32.table, field: u32.field, value: (u32.value + 9) >>> 0, output });
    assert.strictEqual(JSON.stringify(service.inspectPositions(output).matchRows), beforeRows, 'match rows must not change');

    const odd = service.listPositionFields(working).fields.find((row) => row.width > 4 && row.width % 4 !== 0);
    assert.ok(odd, 'the table must contain a record without a four-byte slot');
    assert.throws(
      () => service.writePositionField({ file: working, table: odd.table, field: odd.field, value: 1, output: path.join(dir, 'odd.jsfb') }),
      /width/i
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
