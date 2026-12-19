'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('node:child_process');
const { parseArgs, main } = require('../src/cli');
const { findInputDb, realJsfbPath } = require('./helpers');

const CLI = path.join(__dirname, '..', 'src', 'cli.js');

test('cli: parseArgs keeps repeated --set options', () => {
  const args = parseArgs(['edit-jsfb', 'file.jsfb', '--schema', 's.fbs', '--set', 'root.a=1', '--set', 'root.b=2', '--set=root.c=3']);
  assert.equal(args.command, 'edit-jsfb');
  assert.deepEqual(args.positional, ['file.jsfb']);
  assert.deepEqual(args.options.get('set'), ['root.a=1', 'root.b=2', 'root.c=3']);
  assert.equal(args.options.get('schema'), 's.fbs');
});

test('cli: parseArgs treats a bare flag as boolean true', () => {
  const args = parseArgs(['dump-jsfb', 'f.jsfb', '--validate']);
  assert.equal(args.options.get('validate'), true);
});

test('cli: unknown command returns usage code 2', () => {
  assert.equal(main(['nope']), 2);
});

const realEnabled = Boolean(findInputDb()) && Boolean(realJsfbPath(''));

function runCli(args) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: process.env });
}

test('cli: list-tables --group 4 (env-gated)', { skip: !realEnabled }, () => {
  const result = runCli(['list-tables', findInputDb(), '--group', '4']);
  assert.equal(result.status, 0, result.stderr);
  const lines = result.stdout.trim().split('\n');
  assert.equal(lines.length, 1166);
  assert.match(lines[0], /^group 4  \w+  \S+  \d+B$/);
});

test('cli: dump-jsfb auto-detects the schema (env-gated)', { skip: !realEnabled }, () => {
  const file = realJsfbPath('Cutscene/CutsceneAssembly/9996.jsfb');
  const result = runCli(['dump-jsfb', file, '--db', findInputDb(), '--group', '4']);
  assert.equal(result.status, 0, result.stderr);
  const json = JSON.parse(result.stdout);
  assert.equal(json.ident, 'Scen');
  assert.equal(json.root.table, 'Root');
  assert.equal(json.root.fields.u0.value.fields.u1.value.string, '9996_Body_ROM');
});

test('cli: edit-jsfb is a dry run unless --write is passed (env-gated)', { skip: !realEnabled }, () => {
  const file = realJsfbPath('Cutscene/CutsceneAssembly/9996.jsfb');
  // No .fbs file is shipped in the repo; resolve the schema from the DB.
  const db = findInputDb();
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meta2-cli-'));
  const outFile = path.join(outDir, 'edited.jsfb');

  const dry = runCli(['edit-jsfb', file, '--db', db, '--group', '4', '--schema-name', 'CutsceneAssembly_WWE2K26', '--set', 'root.u0.u2=2', '--out', outFile]);
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(fs.existsSync(outFile), false, 'dry run must not write the output');

  const write = runCli(['edit-jsfb', file, '--db', db, '--group', '4', '--schema-name', 'CutsceneAssembly_WWE2K26', '--set', 'root.u0.u2=2', '--out', outFile, '--write']);
  assert.equal(write.status, 0, write.stderr);
  assert.equal(fs.existsSync(outFile), true, '--write must produce the output');

  const before = fs.readFileSync(file);
  const after = fs.readFileSync(outFile);
  assert.equal(after.length, before.length);
  let diffs = 0;
  for (let i = 0; i < before.length; i += 1) if (before[i] !== after[i]) diffs += 1;
  assert.equal(diffs, 1, 'only the edited byte changes');
});
