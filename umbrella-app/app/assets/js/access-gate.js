(function () {
  'use strict';

  function status(message, kind) {
    var el = document.getElementById('accessStatus');
    if (!el) return;
    el.textContent = message;
    el.className = 'copy-status access-gate-status' + (kind ? ' ' + kind : '');
  }

  async function refreshStatus() {
    if (!window.WWE2K26Desktop || !window.WWE2K26Desktop.getAccessStatus) {
      status('Open AuroraForge in the desktop app to verify access.', 'bad');
      return;
    }
    try {
      var result = await window.WWE2K26Desktop.getAccessStatus();
      if (result && result.ok) {
        status('Access verified. Opening AuroraForge...', 'good');
      } else if (result && result.banned) {
        status((result.session && result.session.reason) || 'Access has been revoked for this account.', 'bad');
      } else if (result && result.config && result.config.configured === false) {
        status('The verifier is not configured. Contact the AuroraForge owner.', 'bad');
      } else {
        status('Sign in with Patreon to verify your access.', '');
      }
    } catch (error) {
      status(error && error.message ? error.message : String(error), 'bad');
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    var button = document.getElementById('verifyAccess');
    if (button) {
      button.addEventListener('click', async function () {
        if (!window.WWE2K26Desktop || !window.WWE2K26Desktop.verifyAccess) {
          status('Open AuroraForge in the desktop app to verify access.', 'bad');
          return;
        }
        button.disabled = true;
        status('Opening the secure Patreon verifier in your browser...', 'working');
        try {
          var result = await window.WWE2K26Desktop.verifyAccess();
          if (result && result.ok) {
            status('Access verified. Opening AuroraForge...', 'good');
          } else {
            var message = (result && result.reason) || 'Access was not verified.';
            try {
              if (window.WWE2K26Desktop && window.WWE2K26Desktop.getUnlockedReleases) {
                var grants = await window.WWE2K26Desktop.getUnlockedReleases();
                var releases = (grants && grants.releases) || [];
                message += releases.length
                  ? ' This build is not unlocked for your account. The last release you unlocked is ' + releases[0] + ' - install that version again to keep using AuroraForge.'
                  : ' Earlier releases you unlocked keep working. Reinstall the last version you unlocked.';
              }
            } catch (_grantError) { /* keep the original reason */ }
            status(message, 'bad');
          }
        } catch (error) {
          status(error && error.message ? error.message : String(error), 'bad');
        }
        button.disabled = false;
      });
    }
    refreshStatus();
    // The gate must never name a version in markup: it goes stale on the next
    // release. Read the running build instead, so it always matches the binary.
    if (window.WWE2K26Desktop && typeof window.WWE2K26Desktop.getAppInfo === 'function') {
      window.WWE2K26Desktop.getAppInfo().then(function (info) {
        var el = document.getElementById('accessGateVersion');
        if (el && info && info.version) el.textContent = 'AuroraForge ' + info.version;
      }).catch(function () { /* keep the neutral label */ });
    }
  });
})();
