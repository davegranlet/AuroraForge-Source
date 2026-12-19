'use strict';
// Offline tests for the prop package validator.
//   node --test addons/realistic-tables/tests/*.test.js
//
// Synthetic folders are built in a temp directory. The real pack test is gated
// on AURORA_ADDONS_INPUT and AURORA_2K26_EXTRACT so no machine path is baked in.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const { inspectPackage } = require('../src/prop_package_check');

const ADDONS = process.env.AURORA_ADDONS_INPUT;
const EXTRACT = process.env.AURORA_2K26_EXTRACT;
const REAL = ADDONS ? path.join(ADDONS, 'Realistic Tables', 'BakeMe_NewTable', 'Props', '0005_table') : null;
const STOCK = EXTRACT ? path.join(EXTRACT, 'Props', '0005_table') : null;
const ASSET_MAP = EXTRACT ? path.join(EXTRACT, 'Props', 'PropsData', 'PropsData_AssetMap.jsfb') : null;
const haveReal = Boolean(REAL && STOCK && ASSET_MAP && fs.existsSync(REAL) && fs.existsSync(STOCK) && fs.existsSync(ASSET_MAP));

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'propcheck-')); }
function write(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
}
function fakeMcd(size = 64) {
  const buf = Buffer.alloc(size);
  buf.write('MCD!', 0, 'ascii');
  buf.writeUInt32LE(4, 4);
  buf.writeUInt32LE(size - 28, 8);
  buf.write('design:skinned', 32, 'ascii');
  return buf;
}

test('rejects a folder that does not look like a prop folder', () => {
  const dir = tmp();
  const bad = path.join(dir, 'not_a_prop');
  fs.mkdirSync(bad);
  const result = inspectPackage(bad);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.code === 'E001'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('reports every missing required file', () => {
  const dir = tmp();
  const pkg = path.join(dir, '0005_table');
  fs.mkdirSync(pkg);
  const result = inspectPackage(pkg);
  const codes = result.errors.map((error) => error.code);
  assert.ok(codes.includes('E002'));
  assert.equal(result.errors.filter((error) => error.code === 'E002').length, 4);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rejects an MCD with a bad magic', () => {
  const dir = tmp();
  const pkg = path.join(dir, '0005_table');
  write(path.join(pkg, '0005_table.mcd'), Buffer.from('NOPE0000'));
  const result = inspectPackage(pkg);
  assert.ok(result.errors.some((error) => error.code === 'E004'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('warns when the MCD header size does not match the file', () => {
  const dir = tmp();
  const pkg = path.join(dir, '0005_table');
  const buf = fakeMcd(128);
  buf.writeUInt32LE(1, 8);            // wrong declared size
  write(path.join(pkg, '0005_table.mcd'), buf);
  const result = inspectPackage(pkg);
  assert.ok(result.warnings.some((warning) => warning.code === 'W013'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('stock comparison reports missing and extra files', () => {
  const dir = tmp();
  const stock = path.join(dir, 'stock', '0005_table');
  const pkg = path.join(dir, 'candidate', '0005_table');
  write(path.join(stock, '0005_table.mcd'), fakeMcd());
  write(path.join(stock, '0005_table.mtls'), Buffer.from('stock'));
  write(path.join(stock, 'Textures', 'a.dds'), Buffer.from('dds'));
  write(path.join(pkg, '0005_table.mcd'), fakeMcd());
  write(path.join(pkg, 'Textures', 'b.dds'), Buffer.from('dds'));
  const result = inspectPackage(pkg, { stock });
  assert.ok(result.errors.some((error) => error.code === 'E015' && /mtls/.test(error.message)));
  assert.ok(result.warnings.some((warning) => warning.code === 'W015' && /b\.dds/.test(warning.message)));
  assert.deepEqual(result.links.stock.counts.textures, { candidate: 1, stock: 1 });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('classifies a well-formed inventory', () => {
  const dir = tmp();
  const pkg = path.join(dir, '0005_table');
  write(path.join(pkg, '0005_table.mcd'), fakeMcd());
  write(path.join(pkg, '0005_table.mtls'), Buffer.from('x'));
  write(path.join(pkg, '0005_table.ycl'), Buffer.from('x'));
  write(path.join(pkg, '0005_PropConfig.jsfb'), Buffer.from('x'));
  write(path.join(pkg, 'Textures', 'design_color.dds'), Buffer.from('x'));
  write(path.join(pkg, 'havok', 'Table_01.hkt'), Buffer.from('x'));
  const result = inspectPackage(pkg);
  assert.deepEqual(result.counts,
    { files: 6, mcd: 1, mtls: 1, ycl: 1, propConfig: 1, textures: 1, havok: 1, materials: 0, rigidBodies: 0 });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the real pack validates against stock and the asset map', { skip: !haveReal }, () => {
  const result = inspectPackage(REAL, { stock: STOCK, assetMap: ASSET_MAP, propId: 5 });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.deepEqual(result.counts, {
    files: 9, mcd: 1, mtls: 1, ycl: 1, propConfig: 1,
    textures: 2, havok: 3, materials: 1, rigidBodies: 11,
  });
  assert.deepEqual(result.links.materials, ['design']);
  assert.ok(result.links.textureStems.includes('design_color'));
  assert.ok(result.links.textureStems.includes('design_nrm'));
  assert.equal(result.links.havok.length, 3);
  assert.equal(result.links.stock.rigidBodies.stock, 7);
  assert.deepEqual(result.links.stock.changed.sort(),
    ['0005_PropConfig.jsfb', '0005_table.mcd', 'havok/Table_03.hkt'].sort());
  const local = ['mdl', 'mtls', 'propConfig', 'ycl', 'textures', 'havok'];
  for (const key of local) {
    const entry = result.links.assetMap.resolved[key];
    assert.ok(entry.path, `${key} hash must resolve`);
    assert.ok(entry.path.toLowerCase().startsWith('props/0005_table/'), `${key} -> ${entry.path}`);
  }
  assert.ok(result.links.assetMap.resolved.render1.path.toLowerCase().startsWith('ui/assets/'));
  assert.ok(result.links.assetMap.resolved.render2.path.toLowerCase().startsWith('ui/assets/'));
});
