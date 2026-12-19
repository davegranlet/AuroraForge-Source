'use strict';
// Aurora Forge — tests for the attire parts removal planner.
// All fixtures are synthetic and authored for this test; no input asset is copied.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseMcd,
  parseHpl,
  encodeHpl,
  planAttirePartsRemoval,
  extractHpl,
} = require('../src/attire-parts-removal-plan');

function entry(tag, content) {
  const tagBuffer = Buffer.from(tag, 'latin1');
  const header = Buffer.alloc(8);
  header.writeUInt32LE(tagBuffer.length, 0);
  header.writeUInt32LE(content.length, 4);
  return Buffer.concat([header, tagBuffer, content]);
}

function buildMcd({ hpl = null, mdlContent = 'MDL!' + '\x2f\x00\x00\x00' + 'geometry-bytes', extras = [] } = {}) {
  const chunks = [Buffer.from('MCD!', 'latin1')];
  chunks.push(entry('MDL!', Buffer.from(mdlContent, 'latin1')));
  for (const [tag, content] of extras) chunks.push(entry(tag, Buffer.from(content, 'latin1')));
  if (hpl) chunks.push(entry('HPL!', hpl));
  chunks.push(entry('END!', Buffer.alloc(0)));
  return Buffer.concat(chunks);
}

function sampleHpl() {
  return encodeHpl({
    lods: [
      {
        lod: 0,
        datas: [
          { flag: 0, meshes: [{ name: 'M_Body', indices: [0, 1, 2, 3, 4] }, { name: 'M_Head', indices: [10, 11, 12] }] },
          { flag: 1, meshes: [{ name: 'M_Body', indices: [0, 1, 2, 3, 4] }, { name: 'M_Head', indices: [10, 11, 12] }] },
        ],
      },
      {
        lod: 1,
        datas: [
          { flag: 0, meshes: [{ name: 'M_Body', indices: [0, 2, 4] }] },
        ],
      },
    ],
  });
}

test('encodeHpl/parseHpl round-trips a synthetic mask', () => {
  const doc = {
    lods: [
      { lod: 0, datas: [{ flag: 0, meshes: [{ name: 'M_Body', indices: [0, 1, 2] }, { name: 'M_Head', indices: [5] }] }] },
      { lod: 1, datas: [{ flag: 1, meshes: [{ name: 'M_Body', indices: [7, 8] }] }] },
    ],
  };
  const encoded = encodeHpl(doc);
  assert.equal(encoded.toString('latin1', 0, 4), 'HPL!');
  const parsed = parseHpl(encoded);
  assert.deepEqual(parsed.lods, doc.lods);
  assert.equal(parsed.terminator, 0);
});

test('HPL MESH name padding aligns to the content start', () => {
  const encoded = encodeHpl({ lods: [{ lod: 0, datas: [{ flag: 0, meshes: [{ name: 'M_Body', indices: [1] }] }] }] });
  // HPL! (4) + LOD! (4) + lod (4) + DATA (4) + flag (4) + MESH (4) + nameLen (4) = 28
  assert.equal(encoded.readUInt32LE(24), 6, 'name length field');
  assert.equal(encoded.toString('latin1', 28, 34), 'M_Body');
  assert.equal(encoded.readUInt32LE(36), 1, 'count follows the 2-byte name padding');
  assert.equal(encoded.length % 4, 0);
});

test('parseMcd reads the first MDL entry and the HPL entry', () => {
  const mcd = buildMcd({ hpl: sampleHpl(), extras: [['HYWA', 'hair-data']] });
  const parsed = parseMcd(mcd);
  assert.equal(parsed.entries[0].tag, 'MDL!');
  assert.equal(parsed.entries[0].contentSize, 22);
  assert.ok(parsed.hpl);
  assert.equal(parsed.hpl.tag, 'HPL!');
  assert.deepEqual(parsed.entries.map((e) => e.tag), ['MDL!', 'HYWA', 'HPL!', 'END!']);
});

test('mesh-level removal empties the mesh entry in every LOD/flag', () => {
  const mcd = buildMcd({ hpl: sampleHpl() });
  const result = planAttirePartsRemoval({ mcd, removals: [{ mesh: 'M_Body', all: true }] });
  assert.equal(result.ok, true, result.message);
  assert.equal(result.removals.length, 1);
  assert.equal(result.removals[0].removed, 13); // 5 + 5 + 3
  const doc = parseHpl(result.hpl);
  for (const lod of doc.lods) {
    for (const data of lod.datas) {
      for (const mesh of data.meshes) {
        if (mesh.name === 'M_Body') assert.deepEqual(mesh.indices, []);
      }
    }
  }
  // The MDL geometry is byte-identical.
  assert.equal(parseMcd(result.mcd).mdl.content.toString('latin1'), 'MDL!\x2f\x00\x00\x00geometry-bytes');
});

test('vertex-level removal drops only the requested indices', () => {
  const mcd = buildMcd({ hpl: sampleHpl() });
  const result = planAttirePartsRemoval({ mcd, removals: [{ mesh: 'M_Body', vertices: [1, 3] }] });
  assert.equal(result.ok, true, result.message);
  const doc = parseHpl(result.hpl);
  const body = doc.lods[0].datas[0].meshes.find((m) => m.name === 'M_Body');
  assert.deepEqual(body.indices, [0, 2, 4]);
});

test('a part name resolves through the part map', () => {
  const mcd = buildMcd({ hpl: sampleHpl() });
  const result = planAttirePartsRemoval({
    mcd,
    removals: [{ part: 'mask' }],
    partMap: { mask: { mesh: 'M_Head', all: true } },
    keepEmptyMeshes: true,
  });
  assert.equal(result.ok, true, result.message);
  assert.equal(result.removals[0].part, 'mask');
  assert.equal(result.removals[0].mesh, 'M_Head');
  const doc = parseHpl(result.hpl);
  const head = doc.lods[0].datas[0].meshes.find((m) => m.name === 'M_Head');
  assert.deepEqual(head.indices, []);
});

test('refuses when the MCD has no HPL sub-stream', () => {
  const mcd = buildMcd({ hpl: null });
  const result = planAttirePartsRemoval({ mcd, removals: [{ mesh: 'M_Body', all: true }] });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'no-hpl-substream');
});

test('refuses an unknown part name', () => {
  const mcd = buildMcd({ hpl: sampleHpl() });
  const result = planAttirePartsRemoval({ mcd, removals: [{ part: 'boots' }] });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'refused');
  assert.match(result.refusals[0], /boots/);
});

test('refuses a mesh that is not in the HPL', () => {
  const mcd = buildMcd({ hpl: sampleHpl() });
  const result = planAttirePartsRemoval({ mcd, removals: [{ mesh: 'M_Tops', all: true }] });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'refused');
  assert.match(result.refusals[0], /M_Tops/);
});

test('refuses vertices that are not in the HPL', () => {
  const mcd = buildMcd({ hpl: sampleHpl() });
  const result = planAttirePartsRemoval({ mcd, removals: [{ mesh: 'M_Body', vertices: [99] }] });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'refused');
  assert.match(result.refusals[0], /99/);
});

test('rebuild preserves every non-HPL sub-stream byte-for-byte', () => {
  const hpl = sampleHpl();
  const extras = [['HCYW', 'a'.repeat(385824)], ['HYWA', 'b'.repeat(4406596)], ['OCYW', 'c'.repeat(200)], ['OYWA', 'd'.repeat(196952)], ['WDF!', 'e'.repeat(327012)]];
  const mcd = buildMcd({ hpl, extras });
  const before = parseMcd(mcd);
  const result = planAttirePartsRemoval({ mcd, removals: [{ mesh: 'M_Body', all: true }] });
  assert.equal(result.ok, true, result.message);
  const after = parseMcd(result.mcd);
  assert.deepEqual(after.entries.map((e) => e.tag), before.entries.map((e) => e.tag));
  for (let i = 0; i < before.entries.length; i += 1) {
    if (before.entries[i].tag === 'HPL!') continue;
    assert.ok(after.entries[i].content.equals(before.entries[i].content), `${before.entries[i].tag} changed`);
  }
  assert.equal(result.geometryUntouched, true);
});

test('extractHpl returns null when the sub-stream is absent', () => {
  const mcd = buildMcd({ hpl: null });
  assert.equal(extractHpl(mcd), null);
});

function realMcd(envVar, suffix) {
  const root = process.env[envVar];
  if (!root) return null;
  const fs = require('node:fs');
  const path = require('node:path');
  const file = path.join(root, suffix);
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file);
}

test('integration: stock 246_Mankind MCD accepts a mesh-level removal', { skip: !realMcd('AURORA_2K26_EXTRACT', 'Characters\\246_Mankind\\246_Default_Attire\\246_Attire.mcd') }, () => {
  const mcd = realMcd('AURORA_2K26_EXTRACT', 'Characters\\246_Mankind\\246_Default_Attire\\246_Attire.mcd');
  const result = planAttirePartsRemoval({ mcd, removals: [{ mesh: 'M_Body', all: true }, { mesh: 'M_Head', all: true }] });
  assert.equal(result.ok, true, result.message);
  assert.equal(result.previousHplSize, 100460);
  // 4 LODs x (LOD! + 2 empty DATA blocks) + HPL!/END! = 108 bytes.
  assert.equal(result.newHplSize, 108);
  assert.equal(parseMcd(result.mcd).mdl.content.length, parseMcd(mcd).mdl.content.length);
});

test('integration: keepEmptyMeshes preserves the pack-style empty MESH blocks', { skip: !realMcd('AURORA_2K26_EXTRACT', 'Characters\\246_Mankind\\246_Default_Attire\\246_Attire.mcd') }, () => {
  const mcd = realMcd('AURORA_2K26_EXTRACT', 'Characters\\246_Mankind\\246_Default_Attire\\246_Attire.mcd');
  const result = planAttirePartsRemoval({
    mcd,
    removals: [{ mesh: 'M_Body', all: true }, { mesh: 'M_Head', all: true }],
    keepEmptyMeshes: true,
  });
  assert.equal(result.ok, true, result.message);
  // 4 LODs x 2 flags x 2 empty MESH blocks (20 bytes each) + headers = 428 bytes.
  assert.equal(result.newHplSize, 428);
});

test('integration: the pack HPL is already empty and is left unchanged', { skip: !realMcd('AURORA_ADDONS_INPUT', 'Attire Parts Removal 2K26 V9.7\\Attire Parts Removal 2K26 V9.7\\BakeMe\\Characters\\246_Mankind\\246_Default_Attire\\246_Attire.mcd') }, () => {
  const packRoot = process.env.AURORA_ADDONS_INPUT;
  const fs = require('node:fs');
  const path = require('node:path');
  const file = path.join(packRoot, 'Attire Parts Removal 2K26 V9.7', 'Attire Parts Removal 2K26 V9.7', 'BakeMe', 'Characters', '246_Mankind', '246_Default_Attire', '246_Attire.mcd');
  if (!fs.existsSync(file)) return;
  const mcd = fs.readFileSync(file);
  const result = planAttirePartsRemoval({ mcd, removals: [{ mesh: 'M_Body', all: true }], keepEmptyMeshes: true });
  assert.equal(result.ok, true, result.message);
  assert.equal(result.removals[0].removed, 0);
  assert.equal(result.newHplSize, result.previousHplSize);
  assert.equal(result.hpl.toString('latin1'), extractHpl(mcd).toString('latin1'));
});
