'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFormatInspectorService } = require('./format-inspector-service');

const appRoot = path.join(__dirname, '..', '..', 'app');

function service() {
  return createFormatInspectorService({
    appRoot,
    bundledToolPath: (...parts) => path.join(appRoot, 'tools', ...parts)
  });
}

let temp = '';

test.before(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-format-inspector-'));
});

test.after(() => {
  fs.rmSync(temp, { recursive: true, force: true });
});

// Minimal .inst container matching the layout established by the native corpus.
function buildInst(names) {
  const chunk = (id, payload) => {
    const head = Buffer.alloc(8);
    head.write(id, 0, 'latin1');
    head.writeUInt32LE(payload.length, 4);
    return Buffer.concat([head, payload]);
  };
  const encoded = names.map((name) => Buffer.from(name + '\0', 'latin1'));
  const offsets = [];
  let cursor = 0;
  for (const entry of encoded) {
    offsets.push(cursor);
    cursor += entry.length;
  }
  const head = Buffer.alloc(4 + offsets.length * 4);
  head.writeUInt32LE(names.length, 0);
  offsets.forEach((offset, index) => head.writeUInt32LE(offset, 4 + index * 4));
  const text = chunk('TEXT', Buffer.concat([head, ...encoded]));
  const head8 = Buffer.alloc(8);
  head8.write('INST', 0, 'latin1');
  head8.writeUInt32LE(4, 4);
  const groupHead = Buffer.alloc(4 + names.length * 16);
  groupHead.writeUInt32LE(names.length, 0);
  return Buffer.concat([head8, text, chunk('INST', Buffer.alloc(32)), chunk('GRP!', groupHead), chunk('END!', Buffer.alloc(0))]);
}

test('reports the capabilities it can describe', () => {
  const caps = service().capabilities();
  assert.strictEqual(caps.schema, 'aurora-forge-format-capabilities/v1');
  const formats = caps.formats.map((entry) => entry.format);
  for (const expected of ['jsfb', 'inst', 'ycl', 'pck', 'moveset25', 'propsprofile', 'propmaps', 'arenaprofile']) {
    assert.ok(formats.includes(expected), `missing ${expected}`);
  }
});

test('routes an .inst file to the audience chunk reader', () => {
  const file = path.join(temp, 'layout.inst');
  fs.writeFileSync(file, buildInst(['AP_ROOT_41', 'AP_ROOT_43']));
  const result = service().inspect(file);
  assert.strictEqual(result.schema, 'aurora-forge-format-inspection/v1');
  assert.strictEqual(result.detected.format, 'inst');
  assert.strictEqual(result.detected.confidence, 'high');
  assert.strictEqual(result.reader, 'Audience .inst chunk table');
  assert.strictEqual(result.report.valid, true);
  assert.deepStrictEqual(result.report.strings, ['AP_ROOT_41', 'AP_ROOT_43']);
  assert.strictEqual(result.report.groups.matchesStringCount, true);
});

test('routes a .moveset25 file to the static structure reader', () => {
  const file = path.join(temp, 'sample.moveset25');
  const payload = Buffer.alloc(0x24 + 64);
  payload.writeUInt32LE(200, 0);
  payload.writeUInt32LE(200, 4);
  fs.writeFileSync(file, payload);
  const result = service().inspect(file);
  assert.strictEqual(result.detected.format, 'moveset25');
  assert.strictEqual(result.reader, 'Moveset25 static structure');
  assert.strictEqual(result.report.valid, true);
  assert.strictEqual(result.report.header.words[0].u32, 200);
});

test('routes an .arenaprofile to the profile field reader', () => {
  const file = path.join(temp, 'arena.arenaprofile');
  fs.writeFileSync(file, 'ProfileStart,1,SMALL VENUE,12345678901234567890,true,false;\r\n');
  const result = service().inspect(file);
  assert.strictEqual(result.detected.format, 'arenaprofile');
  assert.strictEqual(result.reader, 'Arena profile fields');
  assert.strictEqual(result.report.format, 'arenaprofile');
  assert.strictEqual(result.report.records, 1);
});

test('routes a .propsprofile to the placement reader', () => {
  const file = path.join(temp, 'props.propsprofile');
  fs.writeFileSync(file, 'PROP,4,0,0,105,0,0,60,15010;\r\nPROP,5,-12.5,3.25,104,0,0,30,15010;\r\n');
  const result = service().inspect(file);
  assert.strictEqual(result.detected.format, 'propsprofile');
  assert.strictEqual(result.reader, 'Prop profile and placement');
  assert.strictEqual(result.report.placedCount, 2);
  assert.deepStrictEqual(result.report.bounds, { min: [-12.5, 0, 104], max: [0, 3.25, 105] });
});

test('routes .propmaps to the structural reader with reference field names and unresolved fields marked', () => {
  const file = path.join(temp, 'props.propmaps');
  const buffer = Buffer.alloc(104);
  buffer.writeUInt32LE(16, 0);
  buffer.write('Asse', 4, 'ascii');
  buffer.writeUInt16LE(6, 8);
  buffer.writeUInt16LE(8, 10);
  buffer.writeUInt16LE(4, 12);
  buffer.writeInt32LE(8, 16);
  buffer.writeUInt32LE(4, 20);
  buffer.writeUInt32LE(1, 24);
  buffer.writeUInt32LE(36, 28);
  buffer.writeUInt16LE(14, 32);
  buffer.writeUInt16LE(24, 34);
  buffer.writeUInt16LE(8, 36);
  buffer.writeUInt16LE(0, 38);
  buffer.writeUInt16LE(12, 40);
  buffer.writeUInt16LE(7, 42);
  buffer.writeUInt16LE(16, 44);
  buffer.writeInt32LE(32, 64);
  buffer.writeUInt8(2, 71);
  buffer.writeUInt32LE(14000, 72);
  buffer.writeUInt32LE(12, 76);
  buffer.writeBigUInt64LE(0x0123456789ABCDEFn, 80);
  buffer.writeUInt32LE(9, 88);
  buffer.write('Synthetic', 92, 'utf8');
  buffer.writeUInt8(0, 101);
  fs.writeFileSync(file, buffer);

  const result = service().inspect(file);
  assert.strictEqual(result.detected.format, 'propmaps');
  assert.strictEqual(result.reader, 'Prop map structural reader');
  assert.strictEqual(result.report.identifier, 'Asse');
  assert.strictEqual(result.report.count, 1);
  assert.deepStrictEqual(result.report.records[0].strings.map((entry) => entry.value), ['Synthetic']);
  assert.deepStrictEqual(result.report.records[0].fields.map((field) => [field.index, field.schemaName]), [
    [0, 'prop_id'], [2, 'prop_name'], [3, 'state'], [4, 'mdl'],
  ]);
  assert.match(result.report.fieldSemantics.reference, /Tribute 26 reference executable/);
  assert.match(result.report.fieldSemantics.unknown, /unk_14 and unk_15/);
});

test('falls back to the JSFB graph report for a non-scene table', () => {
  const file = path.join(temp, 'table.jsfb');
  fs.writeFileSync(file, Buffer.from('not a real table at all'));
  // The graph reader rejects these bytes, so the service must surface that
  // rather than claiming a structure.
  assert.throws(() => service().inspect(file), /root offset|not a validated/);
});

test('reports an unknown format instead of guessing', () => {
  const file = path.join(temp, 'mystery.bin');
  fs.writeFileSync(file, Buffer.from([0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08]));
  const result = service().inspect(file);
  assert.strictEqual(result.detected.format, 'unknown');
  assert.strictEqual(result.reader, null);
  assert.strictEqual(result.report, null);
  assert.ok(result.notes.some((note) => /No proven reader exists/.test(note)));
});

test('rejects empty, oversized, and non-file input', () => {
  const empty = path.join(temp, 'empty.bin');
  fs.writeFileSync(empty, Buffer.alloc(0));
  assert.throws(() => service().inspect(empty), /is empty/);
  assert.throws(() => service().inspect(temp), /regular file/);
  assert.throws(() => service().inspect(path.join(temp, 'missing.bin')), /ENOENT/);
});

test('reads the locally supplied native .inst samples when they are present', () => {
  const root = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Arena';
  if (!fs.existsSync(root)) {
    console.log('v116 reference extraction not present; skipping native sample check');
    return;
  }
  const file = path.join(root, 'Commonness', 'Barricade', 'LV_Tryouts', 'Layout_Barricade_chair.inst');
  if (!fs.existsSync(file)) {
    console.log('native .inst sample not present; skipping');
    return;
  }
  const result = service().inspect(file);
  assert.strictEqual(result.detected.format, 'inst');
  assert.strictEqual(result.report.valid, true);
  assert.strictEqual(result.report.chunks.map((entry) => entry.id).join(','), 'TEXT,INST,GRP!,END!');
});

test('routes a Part-identifier JSFB to the particle set reader', () => {
  const base = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
  const file = path.join(base, 'Environment', 'ParticleSet', 'ParticleSet_322.jsfb');
  if (!fs.existsSync(file)) {
    console.log('particle-set sample not present; skipping');
    return;
  }
  const result = service().inspect(file);
  assert.strictEqual(result.reader, 'Particle set structure');
  assert.strictEqual(result.report.valid, true);
  assert.strictEqual(result.report.identifier, 'Part');
});

test('compares two arena scenes through the service', () => {
  const base = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Arena/Stadium';
  const a = path.join(base, 'MetLifeStadium', 'MetLifeStadium.jsfb');
  const b = path.join(base, 'MetLifeStadium_add_on_roof', 'MetLifeStadium_add_on_roof.jsfb');
  if (!fs.existsSync(a) || !fs.existsSync(b)) {
    console.log('arena scene samples not present; skipping');
    return;
  }
  const report = service().compareScenes(a, b);
  assert.strictEqual(report.valid, true);
  assert.strictEqual(report.summary.layerCountDelta, 3);
});

test('checks prop dependencies through the service', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-fi-props-'));
  try {
    const profile = path.join(dir, 'p.propsprofile');
    fs.writeFileSync(profile, 'PROP,4,0,0,105,0,0,60,15010;\r\n');
    fs.writeFileSync(path.join(dir, '0004_table.mcd'), 'x');
    const report = service().checkPropDependencies(profile, dir);
    assert.strictEqual(report.valid, true);
    assert.deepStrictEqual(report.present.map((entry) => entry.propId), [4]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
