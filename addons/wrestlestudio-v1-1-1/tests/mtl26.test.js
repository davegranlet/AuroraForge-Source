'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse, emit, inspect, roundtrip, fnv1a64Lower, jmtlPathKey } = require('../src/mtl26');

// ---------------------------------------------------------------------------
// Synthetic document: every parameter type, two materials, a texture map pair.
// ---------------------------------------------------------------------------
function syntheticDoc() {
  return {
    version: 6,
    materials: [
      {
        name: 'synthetic_a',
        key: 0x1122334455667788n,
        shader: 'yPBR',
        technique: 't_BRDF',
        head: [0x50000, 0x1010000, 0],
        params: [
          { name: 'aFloat', type: 2, hash: 0x11111111, value: 1.5 },
          { name: 'anInt', type: 0, hash: 0x22222222, value: 7 },
          { name: 'aVec2', type: 3, hash: 0x33333333, value: [1, 2] },
          { name: 'aVec3', type: 4, hash: 0x44444444, value: [1, 2, 3] },
          { name: 'aVec4', type: 5, hash: 0x55555555, value: [1, 2, 3, 4] },
          { name: 'colorMap', type: 6, hash: 0x66666666, value: 'synthetic_a_color' },
          { name: 'colorMap@ref', type: 7, hash: 0x77777777, value: 0x0123456789abcdefn },
        ],
      },
      {
        name: 'synthetic_b',
        key: 0n,
        shader: '',
        technique: '',
        head: [0, 0, 0],
        params: [],
      },
    ],
  };
}

test('synthetic document round-trips byte-identically', () => {
  const doc = syntheticDoc();
  const bytes = emit(doc);
  const back = parse(bytes);
  assert.equal(back.materials.length, 2);
  assert.deepEqual(back.materials[0].params.map((p) => [p.name, p.type, p.value]), doc.materials[0].params.map((p) => [p.name, p.type, p.value]));
  assert.deepEqual(back.materials[0].head, doc.materials[0].head);
  assert.equal(back.materials[0].key, doc.materials[0].key);
  assert.equal(back.materials[1].name, 'synthetic_b');
  assert.equal(back.materials[1].params.length, 0);
  assert.deepEqual(emit(back), bytes);
});

test('synthetic document survives a second round-trip', () => {
  const first = emit(syntheticDoc());
  const second = emit(parse(first));
  const third = emit(parse(second));
  assert.deepEqual(second, third);
  assert.deepEqual(first, second);
});

test('parse reports the parameter type names and hashes', () => {
  const summary = inspect(emit(syntheticDoc()));
  assert.equal(summary.materialCount, 2);
  assert.equal(summary.materials[0].shader, 'yPBR');
  assert.equal(summary.materials[0].technique, 't_BRDF');
  const types = Object.fromEntries(summary.materials[0].parameters.map((p) => [p.name, p.typeName]));
  assert.deepEqual(types, {
    aFloat: 'float', anInt: 'int', aVec2: 'vec2', aVec3: 'vec3', aVec4: 'vec4',
    colorMap: 'texture', 'colorMap@ref': 'texture-hash',
  });
});

test('emit refuses a parameter with no known name hash', () => {
  const doc = syntheticDoc();
  delete doc.materials[0].params[0].hash;
  assert.throws(() => emit(doc), /no name hash known for parameter "aFloat"/);
});

test('the table-of-contents key is FNV-1a-64 of the lowercased virtual .jmtl path', () => {
  assert.equal(fnv1a64Lower('Characters/100_The_Rock_2017/BaseModel/Materials/body.jmtl'), 0x64f2df76b2eef622n);
  assert.equal(jmtlPathKey('Characters\\100_The_Rock_2017\\BaseModel', 'body'), 0x64f2df76b2eef622n);
  assert.equal(jmtlPathKey('Characters/100_The_Rock_2017/BaseModel/', 'eye_l'), 0xffd642cc30752436n);
});

test('parse refuses a non-MTLs buffer, a wrong version and a truncation', () => {
  const bytes = emit(syntheticDoc());
  const notMtls = Buffer.alloc(12);
  notMtls.write('XXXX', 0, 'latin1');
  assert.throws(() => parse(notMtls), /not an MTLs material library/);
  const wrongVersion = Buffer.from(bytes);
  wrongVersion.writeUInt32LE(5, 4);
  assert.throws(() => parse(wrongVersion), /MTLs version 5/);
  assert.throws(() => parse(bytes.subarray(0, 8)), /shorter than the 12-byte/);
});

test('parse refuses a bad block version and an unknown parameter type', () => {
  const bytes = emit(syntheticDoc());
  const blockMagic = bytes.indexOf(Buffer.from('MTL!', 'latin1'));
  assert.ok(blockMagic >= 0);
  const badBlock = Buffer.from(bytes);
  badBlock.writeUInt32LE(3, blockMagic + 4);
  assert.throws(() => parse(badBlock), /MTL! version 3/);

  // Unknown type: rewrite the first parameter's type byte (type run starts at
  // base + 8n; base is the head start + 20, and the head starts after the
  // 12-byte block header plus the aligned local string table).
  const badType = Buffer.from(bytes);
  const shader = 'yPBR';
  const technique = 't_BRDF';
  let blobLength = shader.length + 1 + technique.length + 1;
  for (const p of syntheticDoc().materials[0].params) blobLength += p.name.length + 1;
  blobLength += 'synthetic_a_color'.length + 1;
  const headAt = 12 + ((blobLength + 3) & ~3);
  const n = syntheticDoc().materials[0].params.length;
  const base = blockMagic + headAt + 20;
  badType.writeUInt8(9, base + n * 8);
  assert.throws(() => parse(badType), /unknown parameter type 9/);
});

// ---------------------------------------------------------------------------
// Real 2K26 files, gated on AURORA_2K26_EXTRACT (the ...\Root directory).
// ---------------------------------------------------------------------------
const EXTRACT = process.env.AURORA_2K26_EXTRACT;

function findMtls(root, limit) {
  const out = [];
  const walk = (dir, depth) => {
    if (out.length >= limit || depth > 8) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (out.length >= limit) return;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith('.mtls')) out.push(full);
    }
  };
  walk(root, 0);
  return out;
}

function findNamed(root, name, limit) {
  const out = [];
  const walk = (dir, depth) => {
    if (out.length >= limit || depth > 10) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (out.length >= limit) return;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (entry.isFile() && entry.name.toLowerCase() === name.toLowerCase()) out.push(full);
    }
  };
  walk(root, 0);
  return out;
}

test('real 2K26 .mtls files re-emit byte-identically', { skip: EXTRACT ? false : 'AURORA_2K26_EXTRACT is not set' }, () => {
  assert.ok(fs.existsSync(EXTRACT), `extract not found: ${EXTRACT}`);
  const files = [
    ...findMtls(EXTRACT, 8),
    ...findMtls(path.join(EXTRACT, 'Characters'), 8),
    ...findMtls(path.join(EXTRACT, 'CAS'), 8),
    ...findNamed(path.join(EXTRACT, 'Characters'), 'baseModel.mtls', 1),
  ];
  assert.ok(files.length > 0, 'no .mtls files found under the extract');
  const results = [];
  let stubMaterials = 0;
  let keyChecks = 0;
  for (const file of files) {
    const original = fs.readFileSync(file);
    const result = roundtrip(original);
    assert.equal(result.outBytes, original.length, `${file}: length changed`);
    assert.ok(result.identical, `${file}: bytes changed`);
    const summary = inspect(original);
    results.push({ file: path.basename(file), bytes: original.length, materials: summary.materialCount });
    for (const material of summary.materials) {
      if (material.parameters.length !== 0) continue;
      stubMaterials += 1;
      // A base-model stub library's TOC key is the FNV-1a-64 of the virtual
      // .jmtl path. (Attire stub libraries can use a different virtual path, so
      // only the BaseModel case is asserted here.)
      if (path.basename(path.dirname(file)) !== 'BaseModel') continue;
      const relativeDir = path.relative(EXTRACT, path.dirname(file)).split(path.sep).join('/');
      if (material.key !== '0x0' && relativeDir) {
        assert.equal(material.key, `0x${jmtlPathKey(relativeDir, material.name).toString(16)}`,
          `${file}: TOC key for ${material.name}`);
        keyChecks += 1;
      }
    }
  }
  assert.ok(results.length >= 4, `expected several real files, got ${results.length}`);
  assert.ok(stubMaterials > 0, 'expected at least one reference-based stub material in the sample');
  assert.ok(keyChecks > 0, 'expected at least one stub TOC key to verify');
});

test('the existing MTLs reader agrees on material names', { skip: EXTRACT ? false : 'AURORA_2K26_EXTRACT is not set' }, () => {
  const existing = require('../../../animation/tools/aurora-formats/mtls.js');
  const files = findMtls(EXTRACT, 6);
  assert.ok(files.length > 0, 'no .mtls files found under the extract');
  for (const file of files) {
    const original = fs.readFileSync(file);
    const ours = inspect(original);
    const theirs = existing.inspect(original);
    assert.equal(theirs.materialCount, ours.materialCount, `${file}: material count`);
    assert.deepEqual(theirs.names, ours.materials.map((m) => m.name), `${file}: material names`);
  }
});
