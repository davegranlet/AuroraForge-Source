'use strict';

// Proof tests for the BakeMe crowd-sign pack validator.
//
// Synthetic DDS headers are built by this file; no texture from the input set
// is copied. Real-file checks are environment-gated.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const validator = require('../src/crowdsigns_check.js');

const ADDONS_INPUT = process.env.AURORA_ADDONS_INPUT || '';
const EXTRACT_ROOT = process.env.AURORA_2K26_EXTRACT || '';

function headerBuffer(overrides = {}) {
  const buffer = Buffer.alloc(148);
  buffer.write('DDS ', 0, 'latin1');
  buffer.writeUInt32LE(124, 4);
  buffer.writeUInt32LE(overrides.flags ?? 0x000a1007, 8);
  buffer.writeUInt32LE(overrides.height ?? 128, 12);
  buffer.writeUInt32LE(overrides.width ?? 128, 16);
  buffer.writeUInt32LE(overrides.pitchOrLinearSize ?? 0x70550000, 20);
  buffer.writeUInt32LE(1, 24);
  buffer.writeUInt32LE(overrides.mipCount ?? 8, 28);
  buffer.writeUInt32LE(32, 76);
  buffer.writeUInt32LE(4, 80);
  buffer.write(overrides.fourCC ?? 'DXT5', 84, 'latin1');
  buffer.writeUInt32LE(0, 88);
  buffer.writeUInt32LE(overrides.caps ?? 0x70550000, 108);
  return buffer;
}

function signBuffer(overrides = {}, fill = 0) {
  return Buffer.concat([headerBuffer(overrides), Buffer.alloc(validator.PROFILE.bytes - 148, fill)]);
}

function makePack(root, pairs, options = {}) {
  for (const pair of pairs) {
    const [a, b] = pair.split('/');
    const dir = path.join(root, a, b, 'Textures');
    fs.mkdirSync(dir, { recursive: true });
    const fill = options.fillFor ? options.fillFor(pair) : (options.fill || 0);
    fs.writeFileSync(path.join(dir, 'sign.dds'), signBuffer(options.header || {}, fill));
  }
}

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-crowdsigns-'));
}

test('a synthetic pack that follows the contract passes', () => {
  const dir = tempDir();
  try {
    const pack = path.join(dir, 'Logo_CrowdSigns');
    makePack(pack, ['00001/00001', '00001/00002', '00002/00001'], {
      fillFor: (pair) => pair.charCodeAt(4) * 1000 + pair.charCodeAt(6) * 10 + pair.charCodeAt(10),
    });
    const result = validator.check(pack);
    assert.strictEqual(result.ok, true);
    assert.deepStrictEqual(result.errors, []);
    assert.strictEqual(result.counts.pairs, 3);
    assert.strictEqual(result.counts.logos, 2);
    assert.strictEqual(result.counts.duplicateContentGroups, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the stock DDS profile is enforced field by field', () => {
  const cases = [
    [{ width: 64 }, /width is 64/],
    [{ height: 64 }, /height is 64/],
    [{ mipCount: 1 }, /mipCount is 1/],
    [{ fourCC: 'DXT1' }, /fourCC is DXT1/],
    [{ flags: 0 }, /flags is 0/],
    [{ pitchOrLinearSize: 0 }, /pitchOrLinearSize is 0/],
    [{ caps: 0 }, /caps is 0/],
  ];
  for (const [overrides, pattern] of cases) {
    const dir = tempDir();
    try {
      const pack = path.join(dir, 'pack');
      makePack(pack, ['00001/00001'], { header: overrides });
      const result = validator.check(pack);
      assert.strictEqual(result.ok, false, JSON.stringify(overrides));
      assert.match(result.errors.join('\n'), pattern);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('a wrong file size is refused', () => {
  const dir = tempDir();
  try {
    const pack = path.join(dir, 'pack');
    makePack(pack, ['00001/00001']);
    const file = path.join(pack, '00001', '00001', 'Textures', 'sign.dds');
    fs.writeFileSync(file, signBuffer().subarray(0, 21999));
    const result = validator.check(pack);
    assert.strictEqual(result.ok, false);
    assert.match(result.errors.join('\n'), /size 21999/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('path convention violations are refused', () => {
  const dir = tempDir();
  try {
    const pack = path.join(dir, 'pack');
    makePack(pack, ['00001/00001']);
    // Missing Textures folder.
    fs.mkdirSync(path.join(pack, '00002', '00001'), { recursive: true });
    fs.writeFileSync(path.join(pack, '00002', '00001', 'sign.dds'), signBuffer());
    // Extra file in Textures.
    fs.writeFileSync(path.join(pack, '00001', '00001', 'Textures', 'extra.dds'), signBuffer());
    // Non-five-digit logo id.
    fs.mkdirSync(path.join(pack, '1', '00001', 'Textures'), { recursive: true });
    fs.writeFileSync(path.join(pack, '1', '00001', 'Textures', 'sign.dds'), signBuffer());
    // Extra file in the pack root.
    fs.writeFileSync(path.join(pack, 'readme.txt'), 'hello');
    const result = validator.check(pack);
    assert.strictEqual(result.ok, false);
    const text = result.errors.join('\n');
    assert.match(text, /missing Textures folder: 00002\/00001/);
    assert.match(text, /must contain exactly sign\.dds/);
    assert.match(text, /logo id is not five digits: 1/);
    assert.match(text, /unexpected file in pack root: readme\.txt/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('duplicate content is reported as a warning, not an error', () => {
  const dir = tempDir();
  try {
    const pack = path.join(dir, 'pack');
    makePack(pack, ['00001/00001', '00002/00001']);
    const first = path.join(pack, '00001', '00001', 'Textures', 'sign.dds');
    const second = path.join(pack, '00002', '00001', 'Textures', 'sign.dds');
    fs.writeFileSync(second, fs.readFileSync(first));
    const result = validator.check(pack);
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.counts.duplicateContentGroups, 1);
    assert.strictEqual(result.duplicateContent[0].pairs.length, 2);
    assert.match(result.warnings.join('\n'), /duplicate content/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('stock comparison reports missing, extra, identical and changed pairs', () => {
  const dir = tempDir();
  try {
    const pack = path.join(dir, 'pack');
    const stock = path.join(dir, 'stock');
    makePack(pack, ['00001/00001', '00002/00001'], {
      fillFor: (pair) => (pair === '00001/00001' ? 1 : 2),
    });
    makePack(stock, ['00001/00001', '00002/00001', '00003/00001'], {
      fillFor: (pair) => (pair === '00001/00001' ? 1 : 2),
    });
    // Make one pack file differ from stock.
    fs.writeFileSync(path.join(pack, '00002', '00001', 'Textures', 'sign.dds'), signBuffer({}, 255));
    const result = validator.check(pack, { stockRoot: stock });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.stock.stockPairs, 3);
    assert.deepStrictEqual(result.stock.missingFromPack, ['00003/00001']);
    assert.deepStrictEqual(result.stock.extra, []);
    assert.strictEqual(result.stock.identicalToStock, 1);
    assert.strictEqual(result.stock.differentFromStock, 1);
    assert.deepStrictEqual(result.stock.differentPairs, ['00002/00001']);

    const strict = validator.check(pack, { stockRoot: stock, requireFullStock: true });
    assert.strictEqual(strict.ok, false);
    assert.match(strict.errors.join('\n'), /stock pairs are missing/);

    // A pair that is not in the stock folder is a hard error.
    makePack(pack, ['00004/00001'], { fillFor: () => 9 });
    const withExtra = validator.check(pack, { stockRoot: stock });
    assert.strictEqual(withExtra.ok, false);
    assert.deepStrictEqual(withExtra.stock.extra, ['00004/00001']);
    assert.match(withExtra.errors.join('\n'), /not in the stock folder/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('real pack: validator result and read-only behaviour', (t) => {
  if (!ADDONS_INPUT || !EXTRACT_ROOT) {
    t.skip('AURORA_ADDONS_INPUT / AURORA_2K26_EXTRACT are not set');
    return;
  }
  const defaults = validator.defaultPaths();
  if (!fs.existsSync(defaults.packRoot) || !fs.existsSync(defaults.tableFile)) {
    t.skip('supplied pack or reference extract not found');
    return;
  }
  const sample = path.join(defaults.packRoot, '00000', '02000', 'Textures', 'sign.dds');
  const before = crypto.createHash('sha256').update(fs.readFileSync(sample)).digest('hex').toUpperCase();
  const result = validator.check(defaults.packRoot, {
    stockRoot: defaults.stockRoot,
    tableFile: defaults.tableFile,
  });
  const after = crypto.createHash('sha256').update(fs.readFileSync(sample)).digest('hex').toUpperCase();
  assert.strictEqual(before, after, 'validator must not modify the pack');

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.errors.length, 0);
  assert.strictEqual(result.counts.pairs, 1733);
  assert.strictEqual(result.counts.logos, 496);
  assert.strictEqual(result.counts.duplicateContentGroups, 6);
  assert.strictEqual(result.stock.stockPairs, 1802);
  assert.strictEqual(result.stock.identicalToStock, 1730);
  assert.strictEqual(result.stock.differentFromStock, 3);
  assert.deepStrictEqual(result.stock.differentPairs, ['00585/00001', '00585/00003', '00585/00004']);
  assert.strictEqual(result.stock.missingFromPack.length, 69);
  assert.deepStrictEqual(result.stock.extra, []);
  assert.strictEqual(result.table.records, 1801);
  assert.strictEqual(result.table.uniquePaths, 1794);
  assert.deepStrictEqual(result.table.packPairsWithoutTablePath, [
    '00398/00006', '01216/00001', '01216/00002', '01216/00003', '01216/00004',
    '01382/00001', '01382/00002', '01382/00003',
  ]);
  assert.deepStrictEqual(result.table.packPairsWithoutTableId, ['00398/00006']);
  assert.strictEqual(result.table.tablePathIdAliases.length, 7);
});

test('real table: path binding and the stock id/path quirks', (t) => {
  if (!EXTRACT_ROOT) {
    t.skip('AURORA_2K26_EXTRACT is not set');
    return;
  }
  const tableFile = path.join(EXTRACT_ROOT, validator.TABLE_REL);
  if (!fs.existsSync(tableFile)) {
    t.skip('reference extract has no Logo/CrowdSigns.jsfb');
    return;
  }
  const table = validator.readTable(tableFile);
  assert.strictEqual(table.errors.length, 0);
  assert.strictEqual(table.records, 1801);
  assert.strictEqual(table.paths.size, 1794);
  assert.deepStrictEqual(table.paths.get('Assets/Logo/CAS/Logo_CrowdSigns/01168/00004'), [
    116800004, 121600001, 121600002, 121600003, 121600004,
  ]);
  assert.deepStrictEqual(table.paths.get('Assets/Logo/CAS/Logo_CrowdSigns/01381/00004'), [
    138100004, 138200001, 138200002, 138200003,
  ]);
  assert.strictEqual(table.aliases.length, 7);
  assert.ok(table.ids.has(39800006) === false);
});
