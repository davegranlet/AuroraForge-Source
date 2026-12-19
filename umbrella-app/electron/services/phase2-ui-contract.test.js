'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..', '..');

test('the setup page carries the unmissable pre-install modal contract', () => {
  const html = fs.readFileSync(path.join(root, 'app', 'setup.html'), 'utf8');
  assert.match(html, /id="importGateModal"/);
  assert.match(html, /id="importGateTitle"/);
  assert.match(html, /Do you wish to backup and import mods from previous tools\?/);
  assert.match(html, /class="import-gate-bang"[^>]*>!</);
  assert.match(html, /id="importGatePrimary"[^>]*>Backup &amp; import/);
  assert.match(html, /id="importGateSecondary"[^>]*>Skip for now/);
  assert.match(html, /id="importGateReport"/);
  assert.match(html, /id="importGateStatus"/);
});

test('the renderer and bridge expose the gate, run and rollback flow', () => {
  const js = fs.readFileSync(path.join(root, 'app', 'assets', 'js', 'tool-center.js'), 'utf8');
  assert.match(js, /gatePreflight/);
  assert.match(js, /runStart/);
  assert.match(js, /runCommit/);
  assert.match(js, /runRollback/);
  assert.match(js, /runAbandon/);
  assert.match(js, /Fix safe issues & import/);
  assert.match(js, /Review individually/);
  assert.match(js, /Continue install/);

  const preload = fs.readFileSync(path.join(root, 'electron', 'preload.js'), 'utf8');
  assert.match(preload, /desktop:import-gate-preflight/);
  assert.match(preload, /desktop:import-run-start/);
  assert.match(preload, /desktop:import-run-commit/);
  assert.match(preload, /desktop:import-run-rollback/);
  assert.match(preload, /installLoaders: \(gameId, request\)/);

  const main = fs.readFileSync(path.join(root, 'electron', 'main.js'), 'utf8');
  assert.match(main, /assertInstallAllowed\(gameId, request && request\.gateId\)/);
});

test('loader installation refuses to finish when the CAK index is missing or unverifiable', () => {
  // The loader binary itself still needs the authoritative fail-closed change;
  // this guard at least stops the app from reporting a successful install when
  // the index the loader consumes could not be written and read back.
  const main = fs.readFileSync(path.join(root, 'electron', 'main.js'), 'utf8');
  assert.match(main, /loader CAK index could not be written/);
  assert.match(main, /loader CAK index could not be verified/);
  assert.doesNotMatch(main, /catch \(_error\) \{ cakIndex = null; \}/);
});
