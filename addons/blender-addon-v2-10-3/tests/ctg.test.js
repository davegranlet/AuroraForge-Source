'use strict';

// Proof tests for the CTG vertex-remap codec.
//
// Everything synthetic here is constructed by this repository. The optional
// real-file checks read the reference add-on's own sample through environment
// variables only and never copy it.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ctg = require('../src/ctg');

const ADDONS_INPUT = process.env.AURORA_ADDONS_INPUT || '';
const ITEM_DIR = path.join('Blender Addon_v2.10.3', 'WWE2K_MDL', 'Serialize');

function meshEntry(name, index) {
  return { name, nameRaw: Buffer.from(name, 'latin1'), namePad: null, numGroups: 1, flags: 0 };
}

function remapEntry(name, index, remaps, dupGroups, dupCapacity) {
  return {
    name,
    nameRaw: Buffer.from(name, 'latin1'),
    namePad: null,
    subCount: 1,
    subs: [{
      fieldA: 0,
      fieldB: index,
      remaps: remaps.slice(),
      dupCapacity: dupCapacity === undefined ? Math.max(1, dupGroups.length) : dupCapacity,
      dupGroups: dupGroups.map((group) => group.slice()),
    }],
  };
}

// Two meshes: an identity table and a table with one excluded duplicate.
function buildDocument(options = {}) {
  const head = { render: [0, 1, 2, 3], full: [0, 1, 2, 3], dups: [] };
  const body = { render: [0, 1, 2, 3], full: [0, 1, 2, 3, 3], dups: [[3, 4]] };
  const meshes = [head, body];
  return {
    schema: 'aurora-forge-ctg/v1',
    headerCount: options.headerCount === undefined ? 1 : options.headerCount,
    order: ['SOBJ', 'TOBJ', 'RSOB', 'RCTG', 'END!'],
    tables: {
      SOBJ: meshes.map((mesh, index) => meshEntry(index === 0 ? 'M_Head' : 'M_Body', index)),
      TOBJ: meshes.map((mesh, index) => remapEntry(index === 0 ? 'M_Head' : 'M_Body', index, mesh.render, [], 1)),
      RSOB: meshes.map((mesh, index) => meshEntry(index === 0 ? 'M_Head' : 'M_Body', index)),
      RCTG: meshes.map((mesh, index) => remapEntry(index === 0 ? 'M_Head' : 'M_Body', index, mesh.full, mesh.dups)),
    },
    trailing: options.trailing === undefined ? Buffer.alloc(0) : options.trailing,
  };
}

function encodeSynth(options) {
  return ctg.encode(buildDocument(options));
}

function wrapInMcd(content) {
  const header = Buffer.alloc(8);
  header.write('MCD!', 0, 'latin1');
  header.writeUInt32LE(4, 4);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(content.length);
  return Buffer.concat([header, size, Buffer.from('CTG!', 'latin1'), content]);
}

test('synthetic single-header stream round-trips byte-identically', () => {
  const buffer = encodeSynth();
  const doc = ctg.parse(buffer);
  assert.strictEqual(ctg.encode(doc).equals(buffer), true);
  const summary = ctg.summary(doc);
  assert.strictEqual(summary.headerCount, 1);
  assert.strictEqual(summary.meshes.length, 2);
  assert.deepStrictEqual(summary.meshes[0], {
    name: 'M_Head',
    vertices: 4,
    renderVertices: 4,
    excludedVertices: 0,
    dupGroups: 0,
    dupVertices: 0,
    uniqueInverseChecked: 4,
    uniqueInverseMatched: 4,
    maxRenderIndex: 3,
  });
  const body = summary.meshes[1];
  assert.strictEqual(body.vertices, 5);
  assert.strictEqual(body.renderVertices, 4);
  assert.strictEqual(body.excludedVertices, 1);
  assert.deepStrictEqual([body.dupGroups, body.dupVertices], [1, 2]);
});

test('double header and trailing padding are preserved exactly', () => {
  for (const trailing of [Buffer.alloc(0), Buffer.from([0, 0, 0, 0])]) {
    const buffer = encodeSynth({ headerCount: 2, trailing });
    const doc = ctg.parse(buffer);
    assert.strictEqual(doc.headerCount, 2);
    assert.strictEqual(doc.trailing.length, trailing.length);
    assert.strictEqual(ctg.encode(doc).equals(buffer), true);
    assert.deepStrictEqual(ctg.validate(doc), { ok: true, errors: [], warnings: [] });
  }
});

test('a CTG substream inside an MCD envelope is located and parsed', () => {
  const content = encodeSynth({ headerCount: 2, trailing: Buffer.alloc(4) });
  const mcd = wrapInMcd(content);
  const doc = ctg.parse(mcd);
  assert.strictEqual(doc.container.kind, 'mcd');
  assert.strictEqual(doc.container.substreamOffset, 8);
  assert.strictEqual(doc.container.substreamSize, content.length);
  assert.strictEqual(ctg.encode(doc).equals(content), true);
  const result = ctg.findMcdSubstream(mcd, 'CTG!');
  assert.strictEqual(result.offset, 8);
  assert.strictEqual(result.content.equals(content), true);
});

test('an MCD with no CTG substream falls back to stream parsing and is refused', () => {
  const empty = Buffer.concat([Buffer.from('MCD!', 'latin1'), Buffer.alloc(4)]);
  assert.strictEqual(ctg.findMcdSubstream(empty, 'CTG!'), null);
  assert.throws(() => ctg.parse(empty), /too small|not a CTG/);
});

test('structural errors are refused with useful messages', () => {
  const good = encodeSynth();
  assert.throws(() => ctg.parse(Buffer.from('NOPE')), /too small/);
  assert.throws(() => ctg.parse(Buffer.concat([Buffer.from('XXXX', 'latin1'), good.subarray(4)])), /missing CTG! magic/);

  const unknown = Buffer.from(good);
  unknown.write('ZZZZ', 4, 'latin1');
  assert.throws(() => ctg.parse(unknown), /unknown CTG section "ZZZZ"/);

  const truncated = good.subarray(0, good.length - 8);
  assert.throws(() => ctg.parse(truncated), /truncated|END!/);

  const noEnd = good.subarray(0, good.length - 4);
  assert.throws(() => ctg.parse(noEnd), /no END! terminator/);
});

test('cross-table and dup bounds are enforced', () => {
  const badIndex = buildDocument();
  badIndex.tables.TOBJ[0].subs[0].remaps = [0, 1, 2, 9];
  const badIndexResult = ctg.validate(badIndex);
  assert.strictEqual(badIndexResult.ok, false);
  assert.match(badIndexResult.errors.join(' '), /index 9 exceeds RCTG vertex count 4/);

  const badDup = buildDocument();
  badDup.tables.RCTG[1].subs[0].dupGroups = [[3, 99]];
  const badDupResult = ctg.validate(badDup);
  assert.strictEqual(badDupResult.ok, false);
  assert.match(badDupResult.errors.join(' '), /dup vertex 99 exceeds vertex count 5/);

  const badCapacity = buildDocument();
  badCapacity.tables.RCTG[1].subs[0].dupCapacity = 0;
  assert.match(ctg.validate(badCapacity).errors.join(' '), /over capacity 0/);

  const badOrder = buildDocument();
  badOrder.order = ['SOBJ', 'TOBJ', 'RCTG', 'RSOB', 'END!'];
  assert.match(ctg.validate(badOrder).errors.join(' '), /section order is/);
});

test('a broken inverse is reported as a warning, not a structural error', () => {
  const doc = buildDocument();
  doc.tables.TOBJ[0].subs[0].remaps = [1, 0, 2, 3];
  const result = ctg.validate(doc);
  assert.strictEqual(result.ok, true);
  assert.match(result.warnings.join(' '), /disagree on 2 uniquely-placed vertices/);
});

test('real sample: sidecar and embedded stream both round-trip', (t) => {
  if (!ADDONS_INPUT) {
    t.skip('AURORA_ADDONS_INPUT is not set');
    return;
  }
  const folder = path.join(ADDONS_INPUT, path.dirname(ITEM_DIR));
  const sidecar = path.join(ADDONS_INPUT, ITEM_DIR, 'baseModel_ref_26.ctg');
  const mcd = path.join(ADDONS_INPUT, ITEM_DIR, 'baseModel_ref_26.mcd');
  if (!fs.existsSync(sidecar) || !fs.existsSync(mcd)) {
    t.skip(`supplied sample not found under AURORA_ADDONS_INPUT: ${folder}`);
    return;
  }

  const side = ctg.roundTrip(sidecar);
  assert.strictEqual(side.identical, true, 'sidecar must re-encode byte-identically');
  assert.strictEqual(side.sha256, 'AC2E8173653335E86D0B6529CB42D28D2DEAD41597D9345703B0AC404C0AE7E3');
  assert.strictEqual(side.summary.headerCount, 1);
  assert.strictEqual(side.summary.trailingBytes, 0);
  assert.deepStrictEqual(
    side.summary.meshes.map((mesh) => [mesh.name, mesh.vertices, mesh.renderVertices, mesh.dupGroups]),
    [['M_Head', 4035, 4035, 120], ['M_Body', 12755, 12699, 1112]],
  );

  const embedded = ctg.roundTrip(mcd);
  assert.strictEqual(embedded.identical, true, 'embedded stream must re-encode byte-identically');
  assert.strictEqual(embedded.summary.container.substreamOffset, 8);
  assert.strictEqual(embedded.summary.container.substreamSize, 82270);
  assert.strictEqual(embedded.summary.trailingBytes, 4);
  assert.deepStrictEqual(
    embedded.summary.meshes.map((mesh) => [mesh.name, mesh.vertices, mesh.renderVertices, mesh.dupGroups]),
    [['M_Head', 4038, 4035, 122], ['M_Body', 12755, 12699, 1112]],
  );

  // The existing MCD inspector still opens the same container; the two tools
  // do not overlap: this one owns the CTG substream, that one owns MDL facts.
  const mcdTool = require('../../../animation/tools/mcd-2k26.js');
  const mcdInfo = mcdTool.inspectMcd(mcd);
  assert.strictEqual(mcdInfo.magic, 'MCD!');
  assert.strictEqual(mcdInfo.version, 4);
  assert.strictEqual(mcdInfo.mdlChunks, 2);
});

test('CLI inspect and roundtrip work through a temporary file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-ctg-'));
  try {
    const file = path.join(dir, 'synthetic.ctg');
    fs.writeFileSync(file, encodeSynth({ headerCount: 2, trailing: Buffer.alloc(4) }));
    const info = ctg.summary(ctg.parseFile(file));
    assert.strictEqual(info.headerCount, 2);
    assert.strictEqual(ctg.roundTrip(file).identical, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
