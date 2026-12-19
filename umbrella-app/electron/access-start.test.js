'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createAccessStart } = require('./access-start');

test('owner key wins before stored-session access and the verifier', () => {
  let existingAccessCalls = 0;
  let ownerKeyCalls = 0;
  const access = createAccessStart({
    checkOwnerKey: () => { ownerKeyCalls += 1; return { ok: true }; },
    hasExistingAccess: () => { existingAccessCalls += 1; return false; },
    isOwnerBuild: () => false
  });

  assert.equal(access.hasVerifiedAccess(), true);
  assert.equal(access.hasVerifiedAccess(), true);
  assert.equal(ownerKeyCalls, 1, 'the owner key is checked once at startup');
  assert.equal(existingAccessCalls, 0);
  assert.equal(access.accessSource(), 'owner-key');
  assert.equal(access.startupPage('index.html'), 'index.html');
  assert.equal(access.verificationRequired(), false);
});

test('missing owner key requires the existing verifier gate', () => {
  let existingAccessCalls = 0;
  const access = createAccessStart({
    checkOwnerKey: () => ({ ok: false, reason: 'owner key file not found' }),
    hasExistingAccess: () => { existingAccessCalls += 1; return false; },
    isOwnerBuild: () => false
  });

  assert.equal(access.hasVerifiedAccess(), false);
  assert.equal(access.accessSource(), 'verifier');
  assert.equal(access.startupPage('index.html'), 'access-gate.html');
  assert.equal(access.verificationRequired(), true);
  assert.ok(existingAccessCalls > 0);
});

test('an existing stored session still opens the app when there is no owner key', () => {
  const access = createAccessStart({
    checkOwnerKey: () => ({ ok: false, reason: 'owner key file not found' }),
    hasExistingAccess: () => true,
    isOwnerBuild: () => false
  });

  assert.equal(access.hasVerifiedAccess(), true);
  assert.equal(access.accessSource(), 'session');
  assert.equal(access.startupPage('index.html'), 'index.html');
});

test('owner build marker keeps its existing behavior', () => {
  const access = createAccessStart({
    checkOwnerKey: () => ({ ok: false, reason: 'owner key file not found' }),
    hasExistingAccess: () => false,
    isOwnerBuild: () => true
  });

  assert.equal(access.hasVerifiedAccess(), true);
  assert.equal(access.accessSource(), 'owner-build');
});

test('a failing owner-key check fails closed to the existing verifier', () => {
  const access = createAccessStart({
    checkOwnerKey: () => { throw new Error('simulated failure'); },
    hasExistingAccess: () => false,
    isOwnerBuild: () => false
  });

  assert.equal(access.hasVerifiedAccess(), false);
  assert.equal(access.accessSource(), 'verifier');
  assert.equal(access.ownerKeyStatus().reason, 'owner key check failed');
  assert.equal(access.startupPage('index.html'), 'access-gate.html');
});
