'use strict';

// Team stable tables are 4-byte data tables with a couple of 6-byte records. This proves the
// integer and float writes, that the source is untouched, and that a record with no four-byte
// slot is refused instead of being half-written.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createTeamEditorService } = require('./team-editor-service');

const repo = path.join(__dirname, '..', '..', '..');
const skeleton = path.join(__dirname, '..', '..', 'app', 'skeletons', '14000-base', 'BakeMe');
const tool = require(path.join(repo, 'animation', 'tools', 'jsfb-field-editor.js'));

function harness() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-team-field-'));
  for (const rel of ['Stable/StableAnnounceStrings.jsfb', 'Cutscene/ListData/StableEntranceListData.jsfb']) {
    const target = path.join(root, ...rel.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(skeleton, ...rel.split('/')), target);
  }
  const service = createTeamEditorService({ appRoot: path.join(__dirname, '..', '..', 'app') });
  return { root, service, file: path.join(root, 'Stable', 'StableAnnounceStrings.jsfb') };
}

const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('a stable field writes as an integer and as a float, and the source is untouched', () => {
  const { root, service, file } = harness();
  try {
    const before = sha(file);
    const rows = tool.listFields(file);
    const u32 = rows.find((row) => row.width === 4 && !row.structural);
    const f32 = rows.find((row) => row.width === 4 && !row.structural && row !== u32);
    assert.ok(u32 && f32, 'the table must expose 4-byte data fields');

    const intOut = path.join(root, 'int.jsfb');
    const intResult = service.writeStableField({
      root, tableFile: 'Stable/StableAnnounceStrings.jsfb', table: u32.table, field: u32.field, value: (u32.value + 3) >>> 0, output: intOut
    });
    assert.strictEqual(intResult.readBackMatches, true);
    assert.strictEqual(intResult.originalUnchanged, true);

    const floatOut = path.join(root, 'float.jsfb');
    const floatValue = Math.fround((f32.f32 || 0) + 1.5);
    const floatResult = service.writeStableField({
      root, tableFile: 'Stable/StableAnnounceStrings.jsfb', table: f32.table, field: f32.field, float: floatValue, output: floatOut
    });
    assert.strictEqual(floatResult.readBackMatches, true);
    assert.strictEqual(sha(file), before, 'the source table must not change');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a record with no four-byte slot is refused, not half-written', () => {
  const { root, service, file } = harness();
  try {
    const before = sha(file);
    const odd = tool.listFields(file).find((row) => row.width > 4 && row.width % 4 !== 0);
    assert.ok(odd, 'the table must contain a record without a four-byte slot');
    assert.throws(
      () => service.writeStableField({
        root, tableFile: 'Stable/StableAnnounceStrings.jsfb', table: odd.table, field: odd.field, value: 1, output: path.join(root, 'odd.jsfb')
      }),
      /width 6|unsupported/
    );
    assert.strictEqual(sha(file), before);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
