'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { inspect, patchScalar } = require('./hkt-2k26');

const HKT = path.join(__dirname, 'fixtures', 'hkt', 'SashaBanks_Glasses_v2019.hkt');

test('identifies the tagfile, its SDK version and its Havok class names', () => {
  const r = inspect(HKT);
  assert.equal(r.sdkVersion, '20190200');
  const tags = r.sections.map(s => s.tag);
  assert.ok(tags.includes('DATA'));
  assert.ok(tags.includes('TYPE'));
  assert.ok(r.typeNames.includes('hkxScene'), 'TYPE section must expose hkxScene');
  assert.ok(r.typeNames.includes('hkRootLevelContainer::NamedVariant'));
});

test('patches a scalar and leaves every other byte untouched', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkt-'));
  const out = path.join(dir, 'out.hkt');
  const res = patchScalar(HKT, out, [{ at: 0x100, kind: 'f32', value: 1.5 }]);

  const a = fs.readFileSync(HKT), b = fs.readFileSync(out);
  const allowed = new Set([0x100, 0x101, 0x102, 0x103]);
  const outside = [];
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !allowed.has(i)) outside.push(i);
  assert.deepEqual(outside, []);
  assert.equal(b.readFloatLE(0x100), 1.5);
  assert.equal(res.bytes, a.length);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('refuses an edit beyond the file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkt-'));
  assert.throws(() => patchScalar(HKT, path.join(dir, 'x.hkt'), [{ at: 1e9, kind: 'f32', value: 1 }]), /exceeds file/);
  fs.rmSync(dir, { recursive: true, force: true });
});
