'use strict';

// Small, testable access-start decision used by electron/main.js.
//
// Order matters: an owner build marker is checked first (existing behavior),
// then the owner key file, then the existing stored Patreon session. If none
// of those allow access, the existing access-gate page is used and the normal
// verifier remains the only way in.

function createAccessStart(options = {}) {
  const checkOwnerKey = typeof options.checkOwnerKey === 'function'
    ? options.checkOwnerKey
    : () => ({ ok: false, reason: 'owner key check is not configured' });
  const hasExistingAccess = typeof options.hasExistingAccess === 'function'
    ? options.hasExistingAccess
    : () => false;
  const isOwnerBuild = typeof options.isOwnerBuild === 'function'
    ? options.isOwnerBuild
    : () => false;
  const isFreeRelease = typeof options.isFreeRelease === 'function'
    ? options.isFreeRelease
    : () => false;

  let initialized = false;
  let ownerKeyResult = null;

  function initialize() {
    if (initialized) return ownerKeyResult;
    initialized = true;
    try {
      if (isFreeRelease()) {
        ownerKeyResult = { ok: false, reason: 'free release does not use owner-key or Patreon verification' };
        return ownerKeyResult;
      }
    } catch (_error) { /* fall through to the normal owner-key check */ }
    try {
      const result = checkOwnerKey();
      ownerKeyResult = result && typeof result === 'object'
        ? result
        : { ok: false, reason: 'owner key check returned no result' };
    } catch (_error) {
      ownerKeyResult = { ok: false, reason: 'owner key check failed' };
    }
    return ownerKeyResult;
  }

  function ownerBuildAccepted() {
    try { return Boolean(isOwnerBuild()); }
    catch (_error) { return false; }
  }

  function ownerKeyAccepted() {
    const result = initialize();
    return Boolean(result && result.ok === true);
  }

  function ownerKeyStatus() {
    return initialize();
  }

  function existingAccessAccepted() {
    try { return Boolean(hasExistingAccess()); }
    catch (_error) { return false; }
  }

  function hasVerifiedAccess() {
    try { if (isFreeRelease()) return true; }
    catch (_error) { /* use the normal verifier path */ }
    if (ownerBuildAccepted()) return true;
    if (ownerKeyAccepted()) return true;
    return existingAccessAccepted();
  }

  function accessSource() {
    try { if (isFreeRelease()) return 'free-release'; }
    catch (_error) { /* use the normal verifier path */ }
    if (ownerBuildAccepted()) return 'owner-build';
    if (ownerKeyAccepted()) return 'owner-key';
    return existingAccessAccepted() ? 'session' : 'verifier';
  }

  function startupPage(appPage, gatePage = 'access-gate.html') {
    return hasVerifiedAccess() ? appPage : gatePage;
  }

  function verificationRequired() {
    return !hasVerifiedAccess();
  }

  return {
    accessSource,
    hasVerifiedAccess,
    initialize,
    ownerKeyAccepted,
    ownerKeyStatus,
    startupPage,
    verificationRequired
  };
}

module.exports = { createAccessStart };
