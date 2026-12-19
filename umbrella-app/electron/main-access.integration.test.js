'use strict';

const assert = require('node:assert/strict');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createOwnerKeyDocument } = require('./owner-key');
const { computeMachineId } = require('../app/tools/access-gate/patreon-access');

const mainPath = path.join(__dirname, 'main.js');

const childSource = `
const Module = require('node:module');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const handlers = new Map();
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-main-access-'));
process.on('exit', () => {
  try { fs.rmSync(userData, { recursive: true, force: true }); } catch (_error) { /* ignore */ }
});
const electronMock = {
  app: {
    whenReady: () => ({ then: () => {} }),
    getPath: () => userData,
    getAppPath: () => userData,
    getVersion: () => '3.0.3',
    getName: () => 'AuroraForge NT100',
    setName: () => {},
    setPath: () => {},
    isPackaged: true,
    on: () => {},
    quit: () => {},
    disableHardwareAcceleration: () => {},
    commandLine: { appendSwitch: () => {} }
  },
  BrowserWindow: class {
    static getAllWindows() { return []; }
    static getFocusedWindow() { return null; }
  },
  Menu: { buildFromTemplate: () => ({}), setApplicationMenu: () => {} },
  shell: { openExternal: async () => {}, openPath: async () => {} },
  ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) },
  dialog: {
    showMessageBox: async () => ({ response: 0 }),
    showOpenDialog: async () => ({ canceled: true }),
    showSaveDialog: async () => ({ canceled: true })
  },
  protocol: { handle: () => {}, registerSchemesAsPrivileged: () => {} },
  net: { fetch: async () => new Response('') }
};
const originalLoad = Module._load;
Module._load = function (request, parent) {
  if (request === 'electron') return electronMock;
  if (request === './owner-key' && parent && path.resolve(parent.filename) === path.resolve(process.env.AURORA_MAIN_PATH)) {
    const real = originalLoad.call(this, request, parent);
    return {
      ...real,
      loadOwnerKey: (options = {}) => real.loadOwnerKey({ ...options, publicKeyPem: process.env.AURORA_TEST_PUBLIC_KEY })
    };
  }
  return originalLoad.apply(this, arguments);
};
process.env.AURORA_OWNER_KEY = process.env.AURORA_TEST_KEY_PATH;
process.env.AURORA_OWNER_MARKER_DIR = userData;
require(process.env.AURORA_MAIN_PATH);
(async () => {
  const status = await handlers.get('desktop:access-status')();
  const result = { statusOk: status.ok, method: status.method || '' };
  try {
    await handlers.get('desktop:get-app-info')();
    result.ipcAllowed = true;
  } catch (error) {
    result.ipcAllowed = false;
    result.ipcError = error.message;
  }
  if (process.env.AURORA_SCENARIO === 'valid') {
    const verify = await handlers.get('desktop:verify-access')();
    result.verifyOk = verify.ok;
    result.verifyMethod = verify.method || '';
  }
  process.stdout.write('__RESULT__' + JSON.stringify(result) + '\\n');
  process.exit(0);
})().catch((error) => {
  console.error(error);
  process.exit(3);
});
`;

function runScenario(scenario, extraEnv) {
  // Run main in a child process so each scenario starts with a fresh access
  // cache and a fresh Electron mock.
  const result = cp.spawnSync(process.execPath, ['-e', childSource], {
    cwd: path.join(__dirname, '..'),
    encoding: 'utf8',
    timeout: 30000,
    windowsHide: true,
    env: {
      ...process.env,
      AURORA_MAIN_PATH: mainPath,
      AURORA_SCENARIO: scenario,
      AURORA_OWNER_BUILD: '',
      AURORA_OWNER_MARKER_DIR: '',
      ...extraEnv
    }
  });
  if (result.error) throw result.error;
  const combined = String(result.stdout || '') + String(result.stderr || '');
  assert.equal(result.status, 0, combined);
  const match = combined.match(/__RESULT__(\{.*\})/);
  assert.ok(match, 'child integration result was not found: ' + combined);
  return JSON.parse(match[1]);
}

test('main process accepts a valid owner key and skips the verifier', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-main-access-fixture-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
  const document = createOwnerKeyDocument({
    privateKey,
    owner: 'Integration Fixture',
    issued: '2026-11-01T00:00:00.000Z',
    machineId: computeMachineId()
  });
  const keyPath = path.join(dir, 'owner.key');
  fs.writeFileSync(keyPath, JSON.stringify(document, null, 2), 'utf8');

  const result = runScenario('valid', {
    AURORA_TEST_KEY_PATH: keyPath,
    AURORA_TEST_PUBLIC_KEY: publicKeyPem
  });

  assert.equal(result.statusOk, true);
  assert.equal(result.method, 'owner_key');
  assert.equal(result.ipcAllowed, true);
  assert.equal(result.verifyOk, true);
  assert.equal(result.verifyMethod, 'owner_key');
});

test('main process keeps the existing verifier gate when the owner key is missing', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-main-access-missing-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { publicKey } = crypto.generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });

  const result = runScenario('missing', {
    AURORA_TEST_KEY_PATH: path.join(dir, 'owner.key'),
    AURORA_TEST_PUBLIC_KEY: publicKeyPem
  });

  assert.equal(result.statusOk, false);
  assert.equal(result.ipcAllowed, false);
  assert.match(result.ipcError, /Verify access before using AuroraForge 3\.0\.\d+\./);
});
