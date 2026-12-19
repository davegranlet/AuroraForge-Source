'use strict';

// CLIPS Group90 field editing. The container format is a binary clip record, not a JSFB table,
// so the fields are the record's 64-bit Group90 entries. This exercises the real codec on a real
// container when one is available, and always exercises the refusal paths.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createClipsEditorService } = require('./clips-editor-service');

const repo = path.join(__dirname, '..', '..', '..');
const CANDIDATES = [
  path.join(repo, 'animation', 'workflows', 'victory-6100-2k19', 'candidate-victory-f7fix', 'Animation', 'Victory', '14003.clips'),
  path.join(repo, '.local', 'consolidation-2026-10-16', 'sources', 'codex-animation', 'outputs', 'test557-sentinel-fix', 'rollback', 'clips', '1014002.clips')
];
const realClip = CANDIDATES.find((file) => fs.existsSync(file));

function service() {
  return createClipsEditorService({
    appRoot: path.join(__dirname, '..', '..', 'app'),
    bundledToolPath: (...parts) => path.join(__dirname, '..', '..', 'app', 'tools', ...parts)
  });
}

function sha(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

test('Group90 fields are listed and one is written with a verified read-back', { skip: realClip ? false : 'no clip container available in this checkout' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-clips-g90-'));
  try {
    const working = path.join(dir, 'source.clips');
    fs.copyFileSync(realClip, working);
    const before = sha(working);
    const svc = service();

    const listing = svc.inspectGroup90(working, 0, 0, 3);
    assert.ok(listing.count > 0, 'the record must expose Group90 entries');
    assert.strictEqual(listing.rows.length, Math.min(3, listing.count));
    assert.match(listing.rows[0].hex, /^0x[0-9A-F]{16}$/);

    const target = listing.rows[1] || listing.rows[0];
    const next = (BigInt(target.decimal) + 1n) & ((1n << 64n) - 1n);
    const output = path.join(dir, 'edited.clips');
    const result = svc.writeGroup90({ file: working, recordIndex: 0, entryIndex: target.index, value: `0x${next.toString(16)}`, output });

    assert.strictEqual(result.readBackMatches, true, 'the written entry must read back');
    assert.strictEqual(result.readBack.index, target.index);
    assert.strictEqual(result.readBack.decimal, next.toString());
    assert.strictEqual(result.originalUnchanged, true, 'the source must not change');
    assert.strictEqual(sha(working), before);
    assert.ok(fs.existsSync(output));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a Group90 write refuses an existing output, a no-op value and a record without entries', { skip: realClip ? false : 'no clip container available in this checkout' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-clips-g90-refuse-'));
  try {
    const working = path.join(dir, 'source.clips');
    fs.copyFileSync(realClip, working);
    const svc = service();
    const listing = svc.inspectGroup90(working, 0, 0, 1);
    const target = listing.rows[0];
    const output = path.join(dir, 'taken.clips');
    fs.writeFileSync(output, 'exists');

    assert.throws(() => svc.writeGroup90({ file: working, recordIndex: 0, entryIndex: target.index, value: '1', output }), /already exists/);
    assert.throws(() => svc.writeGroup90({ file: working, recordIndex: 0, entryIndex: target.index, value: target.hex, output: path.join(dir, 'noop.clips') }), /must differ/);
    assert.throws(() => svc.writeGroup90({ file: working, recordIndex: 0, entryIndex: 999999, value: '1', output: path.join(dir, 'oob.clips') }), /outside/);
    assert.throws(() => svc.inspectGroup90(working, 999, 0, 1), /outside/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
