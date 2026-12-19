'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { generate, writeProfile } = require('./generate-2k26-propsprofile');
const profileText = require('./aurora-formats/profile-text');

const PLAN = [
  { prop: 'CHAIR', state: 'Default', position: [1.5, 0, 2.25], rotation: [0, 0, 45] },
  { prop: 'LADDER', state: 'Set Up', position: [-3, 0, 0.5], rotation: [0, 0, 0] },
  { prop: 'TABLE', state: 'Default', position: [0, 0, 4], rotation: [0, 0, 90] },
];

test('emits the shipped PROP grammar with catalog ids', () => {
  const { text, resolved } = generate(PLAN);
  const lines = text.trim().split('\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], 'PROP,4,1.500,0.000,2.250,0.000,0.000,45.000,15010;');
  assert.equal(lines[1], 'PROP,11,-3.000,0.000,0.500,0.000,0.000,0.000,15001;');
  assert.equal(resolved[1].stateId, 15001);
});

test('Aurora profile-text parses and re-encodes the generated file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'props-'));
  const out = path.join(dir, 'out.propsprofile');
  writeProfilePlan(out);
  const doc = profileText.parseFile(out);
  assert.equal(doc.format, 'propsprofile');
  assert.equal(doc.records.length, 3);
  const check = profileText.validate(doc);
  assert.equal(check.ok, true);
  const encoded = profileText.encode(doc).trim();
  assert.equal(encoded, fs.readFileSync(out, 'utf8').trim());
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rejects unknown props, states, and malformed coordinates', () => {
  assert.throws(() => generate([{ prop: 'UNICORN', position: [0, 0, 0] }]), /unknown prop/);
  assert.throws(() => generate([{ prop: 'CHAIR', state: 'Nope', position: [0, 0, 0] }]), /unknown state/);
  assert.throws(() => generate([{ prop: 'CHAIR', position: [0, 0] }]), /3 numbers/);
});

function writeProfilePlan(out) {
  const dir = path.dirname(out);
  const planFile = path.join(dir, 'plan.json');
  fs.writeFileSync(planFile, JSON.stringify(PLAN));
  writeProfile(planFile, out);
}
