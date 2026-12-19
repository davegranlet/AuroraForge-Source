'use strict';

// Roster tables had no field-level editor. This proves the listing, a write of each addressable
// width on a real table, that the source is untouched, and that a huge table lists boundedly
// instead of hanging.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createRosterEditorService } = require('./roster-editor-service');

const appRoot = path.join(__dirname, '..', '..', 'app');
const root = path.join(appRoot, 'skeletons', '14000-base', 'BakeMe');
const service = createRosterEditorService({
  appRoot,
  bundledToolPath: (...parts) => path.join(appRoot, 'tools', ...parts)
});
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('a roster table lists its fields and writes them into a verified copy', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-roster-field-'));
  try {
    const listing = service.listTableFields({ root, key: 'facetextures' });
    assert.ok(listing.count > 100, 'the table must expose fields: ' + listing.count);
    assert.strictEqual(listing.truncated, false);

    const u32 = listing.fields.find((row) => row.width === 4 && !row.structural);
    const u64 = listing.fields.find((row) => row.width === 8 && !row.structural);
    const file = path.join(root, ...listing.relativePath.split('/'));
    const before = sha(file);

    const out32 = path.join(dir, 'u32.jsfb');
    const r32 = service.writeTableField({ root, key: 'facetextures', table: u32.table, field: u32.field, value: (u32.value + 3) >>> 0, output: out32 });
    assert.strictEqual(r32.readBackMatches, true);
    assert.strictEqual(r32.originalUnchanged, true);

    if (u64) {
      const out64 = path.join(dir, 'hash.jsfb');
      const r64 = service.writeTableField({ root, key: 'facetextures', table: u64.table, field: u64.field, hash: 'aurora/roster-test', output: out64 });
      assert.strictEqual(r64.readBackMatches, true);
      assert.strictEqual(r64.originalUnchanged, true);
    }
    assert.strictEqual(sha(file), before, 'the source table must not change');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an unknown table is refused, and a huge table lists boundedly with a stated limit', () => {
  assert.throws(() => service.listTableFields({ root, key: 'not-a-table' }), /Unknown roster table/);

  const big = path.join(root, 'MoveData', 'CAMMoveData.jsfb');
  if (!fs.existsSync(big)) return; // table not shipped in this checkout
  const started = Date.now();
  const listing = service.listTableFields({ root, key: 'cammove', maxTables: 200 });
  const elapsed = Date.now() - started;
  assert.ok(listing.truncated, 'a bounded listing must say it is partial');
  assert.strictEqual(listing.tables, 200);
  assert.ok(elapsed < 30000, `bounded listing took ${elapsed} ms`);
});
