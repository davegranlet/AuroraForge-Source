'use strict';
// Aurora Forge — CLI tests (clean-room). Exercises inspect, validate,
// roundtrip, edit (dry-run default) and selftest against generated fixtures.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const tcaw = require('../src/tcaw.js');
const fx = require('./helpers/make-fixture.js');

const CLI = path.join(__dirname, '..', 'src', 'cli.js');

function run(args) {
  const res = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
  let json = null;
  try { json = JSON.parse(res.stdout); } catch { /* keep null */ }
  return { status: res.status, stdout: res.stdout, stderr: res.stderr, json };
}

function makePack(dir, name) {
  return fx.writePack(path.join(dir, name), {
    slotId: 3000,
    cawType: 1,
    uniqueId: 7,
    displayName: 'CLI TEST',
    nonce: fx.makeNonce(),
    members: fx.sampleMembers(fx.sampleAttireJson()),
  });
}

test('selftest builds, writes and reads a pack', () => {
  const res = run(['selftest']);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.checks.slotId, true);
  assert.equal(res.json.checks.member3, true);
});

test('inspect reports header, members and the four outfit slots', () => {
  const dir = fx.tmpDir('tcaw-cli-inspect-');
  const built = makePack(dir, 'pack.tcaw');
  const res = run(['inspect', built.file]);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.kind, 'tcaw');
  assert.equal(res.json.members.length, 8);
  assert.equal(res.json.attire.totals.layers, 4);
  assert.equal(res.json.attire.totals.occupied, 4);
  assert.deepEqual(res.json.attire.slots.map((s) => s.name), [
    'Ring Attire 1', 'Entrance Attire 1', 'Ring Attire 2', 'Entrance Attire 2',
  ]);
});

test('validate accepts a generated pack', () => {
  const dir = fx.tmpDir('tcaw-cli-validate-');
  const built = makePack(dir, 'pack.tcaw');
  const res = run(['validate', built.file]);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.json.ok, true);
  assert.deepEqual(res.json.errors, []);
});

test('roundtrip is byte-identical and reports counts', () => {
  const dir = fx.tmpDir('tcaw-cli-rt-');
  const built = makePack(dir, 'in.tcaw');
  const out = path.join(dir, 'out.tcaw');
  const res = run(['roundtrip', built.file, out]);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.byteIdentical, true);
  assert.equal(res.json.membersMatch, true);
  assert.equal(res.json.memberCount, 8);
  assert.equal(res.json.pieces, 4);
  assert.equal(res.json.occupied, 4);
  assert.ok(fs.readFileSync(out).equals(fs.readFileSync(built.file)));
});

test('edit is a dry run by default and does not write the output', () => {
  const dir = fx.tmpDir('tcaw-cli-edit-dry-');
  const built = makePack(dir, 'in.tcaw');
  const ops = path.join(dir, 'ops.json');
  fs.writeFileSync(ops, JSON.stringify([
    { op: 'add', attire: 0, layer: 1, category: 44, partsNo: 5 },
    { op: 'swap', attire: 1, layer: 0, pieceIndex: 5, category: 45, partsNo: 3 },
  ]));
  const out = path.join(dir, 'out.tcaw');
  const before = fs.readFileSync(built.file);
  const res = run(['edit', built.file, '--ops', ops, '--out', out]);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.dryRun, true);
  assert.equal(res.json.operations.length, 2);
  assert.equal(fs.existsSync(out), false, 'dry run wrote the output');
  assert.ok(fs.readFileSync(built.file).equals(before), 'dry run modified the input');
});

test('edit --apply writes the edited pack and preserves other members', () => {
  const dir = fx.tmpDir('tcaw-cli-edit-apply-');
  const built = makePack(dir, 'in.tcaw');
  const ops = path.join(dir, 'ops.json');
  fs.writeFileSync(ops, JSON.stringify([
    { op: 'swap', attire: 0, layer: 0, pieceIndex: 0, category: 44, partsNo: 11 },
  ]));
  const out = path.join(dir, 'out.tcaw');
  const res = run(['edit', built.file, '--ops', ops, '--out', out, '--apply']);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.dryRun, false);
  assert.equal(fs.existsSync(out), true);
  const edited = tcaw.readPack(out);
  const attire = JSON.parse(edited.members.get(3).toString('utf8'));
  assert.equal(attire.attires[0].layers[0].pieces[0].partsNo, 11);
  const input = tcaw.readPack(built.file);
  for (const [id, payload] of input.members) {
    if (id === 3) continue;
    assert.ok(edited.members.get(id).equals(payload), `member ${id} changed`);
  }
});

test('edit reports a failed operation with a non-zero exit code', () => {
  const dir = fx.tmpDir('tcaw-cli-edit-fail-');
  const built = makePack(dir, 'in.tcaw');
  const ops = path.join(dir, 'ops.json');
  fs.writeFileSync(ops, JSON.stringify([
    { op: 'swap', attire: 0, layer: 0, pieceIndex: 40, category: 44, partsNo: 1 },
  ]));
  const res = run(['edit', built.file, '--ops', ops]);
  assert.equal(res.status, 1);
  assert.equal(res.json.ok, false);
  assert.equal(res.json.error.code, 'OPERATION_FAILED');
  assert.equal(res.json.error.operations[0].error.code, 'PIECE_NOT_FOUND');
});

test('usage errors exit with code 2', () => {
  const res = run([]);
  assert.equal(res.status, 2);
  const bad = run(['inspect']);
  assert.equal(bad.status, 2);
});
