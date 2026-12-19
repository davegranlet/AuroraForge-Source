'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createAccessStart } = require('./access-start');
const {
  createOwnerKeyDocument,
  defaultOwnerKeyPath,
  loadOwnerKey,
  verifyOwnerKeyText
} = require('./owner-key');

function makeFixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-owner-key-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  return {
    dir,
    privateKey,
    publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }),
    machineId: crypto.randomBytes(32).toString('hex')
  };
}

function writeOwnerKey(dir, document, name = 'owner.key') {
  const file = path.join(dir, name);
  fs.writeFileSync(file, typeof document === 'string' ? document : JSON.stringify(document, null, 2) + '\n', 'utf8');
  return file;
}

function isInside(childPath, parentPath) {
  const relative = path.relative(path.resolve(parentPath), path.resolve(childPath));
  return relative === '' || (!!relative && !relative.startsWith('..') && !path.isAbsolute(relative));
}

test('a valid owner key is accepted, skips the verifier, and allows the app start page', (t) => {
  const fixture = makeFixture(t);
  const document = createOwnerKeyDocument({
    privateKey: fixture.privateKey,
    owner: 'AuroraForge Owner',
    issued: '2026-11-01T00:00:00.000Z',
    machineId: fixture.machineId
  });
  const keyPath = writeOwnerKey(fixture.dir, document);
  const logLines = [];

  const result = loadOwnerKey({
    keyPath,
    publicKeyPem: fixture.publicKeyPem,
    machineId: fixture.machineId,
    logger: (line) => logLines.push(line)
  });

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.owner, 'AuroraForge Owner');
  assert.deepEqual(logLines, ['owner key accepted']);

  let existingAccessCalls = 0;
  const access = createAccessStart({
    checkOwnerKey: () => result,
    hasExistingAccess: () => { existingAccessCalls += 1; return false; },
    isOwnerBuild: () => false
  });

  assert.equal(access.initialize().ok, true);
  assert.equal(access.hasVerifiedAccess(), true);
  assert.equal(access.accessSource(), 'owner-key');
  assert.equal(access.startupPage('index.html'), 'index.html');
  assert.equal(access.verificationRequired(), false);
  assert.equal(existingAccessCalls, 0, 'stored-session/verifier path must not run when the owner key is valid');
});

test('a missing owner key falls back to the existing verifier gate', (t) => {
  const fixture = makeFixture(t);
  const keyPath = path.join(fixture.dir, 'owner.key');
  const logLines = [];

  const result = loadOwnerKey({
    keyPath,
    publicKeyPem: fixture.publicKeyPem,
    machineId: fixture.machineId,
    logger: (line) => logLines.push(line)
  });

  assert.equal(result.ok, false);
  assert.equal(result.code, 'missing');
  assert.match(logLines[0], /^owner key ignored: owner key file not found$/);

  let existingAccessCalls = 0;
  const access = createAccessStart({
    checkOwnerKey: () => result,
    hasExistingAccess: () => { existingAccessCalls += 1; return false; },
    isOwnerBuild: () => false
  });

  assert.equal(access.hasVerifiedAccess(), false);
  assert.equal(access.accessSource(), 'verifier');
  assert.equal(access.startupPage('index.html'), 'access-gate.html');
  assert.equal(access.verificationRequired(), true);
  assert.ok(existingAccessCalls > 0, 'the existing access path must be consulted when the owner key is missing');
  assert.equal(fs.existsSync(keyPath), false, 'the app must not create a key file');
});

test('empty, malformed, wrong-signature, and wrong-machine keys all fall back to the verifier', async (t) => {
  const fixture = makeFixture(t);
  const { privateKey: otherPrivateKey } = crypto.generateKeyPairSync('ed25519');
  const machineId = fixture.machineId;

  const cases = [
    {
      name: 'empty file',
      content: '',
      pattern: /owner key file is empty/
    },
    {
      name: 'malformed JSON',
      content: '{"format":"aurora-owner-key-v1",',
      pattern: /owner key file is not valid JSON/
    },
    {
      name: 'tampered signed content',
      content: (() => {
        const document = createOwnerKeyDocument({
          privateKey: fixture.privateKey,
          owner: 'Owner',
          issued: '2026-11-01T00:00:00.000Z',
          machineId
        });
        document.owner = 'Someone Else';
        return JSON.stringify(document, null, 2);
      })(),
      pattern: /owner key signature is not valid/
    },
    {
      name: 'signed by a different private key',
      content: JSON.stringify(createOwnerKeyDocument({
        privateKey: otherPrivateKey,
        owner: 'Owner',
        issued: '2026-11-01T00:00:00.000Z',
        machineId
      }), null, 2),
      pattern: /owner key signature is not valid/
    },
    {
      name: 'bound to another PC',
      content: JSON.stringify(createOwnerKeyDocument({
        privateKey: fixture.privateKey,
        owner: 'Owner',
        issued: '2026-11-01T00:00:00.000Z',
        machineId: crypto.randomBytes(32).toString('hex')
      }), null, 2),
      pattern: /owner key is not valid for this PC/
    }
  ];

  for (const entry of cases) {
    await t.test(entry.name, () => {
      const keyPath = writeOwnerKey(fixture.dir, entry.content, `${entry.name.replace(/[^a-z0-9]+/gi, '-')}.key`);
      const logLines = [];
      const result = loadOwnerKey({
        keyPath,
        publicKeyPem: fixture.publicKeyPem,
        machineId,
        logger: (line) => logLines.push(line)
      });
      assert.equal(result.ok, false, `expected rejection for ${entry.name}`);
      assert.match(result.reason, entry.pattern);
      assert.match(logLines.join('\n'), entry.pattern);

      const access = createAccessStart({
        checkOwnerKey: () => result,
        hasExistingAccess: () => false,
        isOwnerBuild: () => false
      });
      assert.equal(access.hasVerifiedAccess(), false);
      assert.equal(access.startupPage('index.html'), 'access-gate.html');
      assert.equal(access.verificationRequired(), true);
    });
  }
});

test('an unreadable path and an oversized key fall back to the verifier', (t) => {
  const fixture = makeFixture(t);
  const directoryPath = path.join(fixture.dir, 'owner-key-directory');
  fs.mkdirSync(directoryPath);
  const directoryResult = loadOwnerKey({
    keyPath: directoryPath,
    publicKeyPem: fixture.publicKeyPem,
    machineId: fixture.machineId
  });
  assert.equal(directoryResult.ok, false);
  assert.equal(directoryResult.code, 'unreadable');
  assert.match(directoryResult.reason, /not a regular file/);

  const oversizedPath = path.join(fixture.dir, 'oversized.key');
  fs.writeFileSync(oversizedPath, 'A'.repeat(17 * 1024), 'utf8');
  const oversizedResult = loadOwnerKey({
    keyPath: oversizedPath,
    publicKeyPem: fixture.publicKeyPem,
    machineId: fixture.machineId
  });
  assert.equal(oversizedResult.ok, false);
  assert.match(oversizedResult.reason, /too large/);

  for (const result of [directoryResult, oversizedResult]) {
    const access = createAccessStart({
      checkOwnerKey: () => result,
      hasExistingAccess: () => false,
      isOwnerBuild: () => false
    });
    assert.equal(access.hasVerifiedAccess(), false);
    assert.equal(access.startupPage('index.html'), 'access-gate.html');
    assert.equal(access.verificationRequired(), true);
  }
});

test('key contents and signatures are never written to the log', (t) => {
  const fixture = makeFixture(t);
  const sentinelOwner = 'SENTINEL-OWNER-NAME-DO-NOT-LOG';
  const document = createOwnerKeyDocument({
    privateKey: fixture.privateKey,
    owner: sentinelOwner,
    issued: '2026-11-01T00:00:00.000Z',
    machineId: fixture.machineId
  });
  const validKeyPath = writeOwnerKey(fixture.dir, document, 'valid.key');
  const validLogs = [];
  const valid = loadOwnerKey({
    keyPath: validKeyPath,
    publicKeyPem: fixture.publicKeyPem,
    machineId: fixture.machineId,
    logger: (line) => validLogs.push(line)
  });
  assert.equal(valid.ok, true);
  assert.deepEqual(validLogs, ['owner key accepted']);

  const invalidDocument = { ...document, owner: sentinelOwner + '-tampered' };
  const invalidKeyPath = writeOwnerKey(fixture.dir, invalidDocument, 'invalid.key');
  const invalidLogs = [];
  const invalid = loadOwnerKey({
    keyPath: invalidKeyPath,
    publicKeyPem: fixture.publicKeyPem,
    machineId: fixture.machineId,
    logger: (line) => invalidLogs.push(line)
  });
  assert.equal(invalid.ok, false);

  const logged = [...validLogs, ...invalidLogs].join('\n');
  for (const secret of [sentinelOwner, document.signature, fixture.privateKey.export({ type: 'pkcs8', format: 'pem' })]) {
    assert.equal(logged.includes(secret), false, 'log output must not contain key material or key contents');
  }
  assert.match(invalidLogs[0], /^owner key ignored: /);
});

test('the app does not create the owner key path and never bundles it from the source tree', (t) => {
  const fixture = makeFixture(t);
  const nestedPath = path.join(fixture.dir, 'does-not-exist', 'owner.key');
  const result = loadOwnerKey({
    keyPath: nestedPath,
    publicKeyPem: fixture.publicKeyPem,
    machineId: fixture.machineId
  });
  assert.equal(result.ok, false);
  assert.equal(fs.existsSync(path.dirname(nestedPath)), false, 'loading a missing key must not create directories');

  const appRoot = path.resolve(__dirname, '..');
  const windowsDefault = defaultOwnerKeyPath({ ProgramData: 'C:\\ProgramData' }, 'win32');
  assert.equal(windowsDefault, path.join('C:\\ProgramData', 'AuroraForge', 'owner.key'));
  assert.equal(isInside(windowsDefault, appRoot), false, 'default owner key path must stay outside the app source tree');
  assert.equal(isInside(defaultOwnerKeyPath({}, 'win32'), appRoot), false);

  const override = path.join(fixture.dir, 'override.key');
  assert.equal(defaultOwnerKeyPath({ AURORA_OWNER_KEY: override }, 'win32'), path.resolve(override));

  assert.equal(fs.existsSync(path.join(appRoot, 'owner.key')), false);
  assert.equal(fs.existsSync(path.join(appRoot, 'electron', 'owner.key')), false);
  const ignore = fs.readFileSync(path.join(appRoot, '.gitignore'), 'utf8');
  for (const pattern of ['electron/owner-public-key.js', 'electron/owner-private.pem', 'owner.key']) {
    assert.ok(ignore.includes(pattern), `source control must ignore ${pattern}`);
  }
});

test('verifyOwnerKeyText rejects a missing trust anchor without touching the verifier', (t) => {
  const fixture = makeFixture(t);
  const document = createOwnerKeyDocument({
    privateKey: fixture.privateKey,
    owner: 'Owner',
    issued: '2026-11-01T00:00:00.000Z',
    machineId: fixture.machineId
  });
  const result = verifyOwnerKeyText(JSON.stringify(document), {
    publicKeyPem: '',
    machineId: fixture.machineId
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'owner key trust anchor is not configured');
});
