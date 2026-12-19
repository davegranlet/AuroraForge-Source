'use strict';

// Executes the shipped entitlement decision itself, so the campaign-owner rule and the
// dated-membership rule are proven rather than assumed. main.js cannot be required outside
// Electron, so the exact function text is loaded from it.

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
const match = source.match(/function sessionEntitlementLive\(session\) \{[\s\S]*?\n\}/);
if (!match) throw new Error('sessionEntitlementLive not found in main.js');

const ACCESS_GRACE_MS = 30 * 24 * 60 * 60 * 1000;
const sessionEntitlementLive = new Function(
  'ACCESS_GRACE_MS',
  `${match[0]}\nreturn sessionEntitlementLive;`
)(ACCESS_GRACE_MS);

const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
const ahead = (days) => new Date(Date.now() + days * DAY).toISOString();

test('the campaign owner stays live even when the token and the grace counter have elapsed', () => {
  const session = {
    ok: true,
    creatorOwned: true,
    entitlementMethod: 'patreon_discord_role',
    verifierExpiresAt: ago(400),
    verifiedAt: ago(400)
  };
  assert.equal(sessionEntitlementLive(session), true);
});

test('a dated membership is live until the date it was paid through', () => {
  assert.equal(sessionEntitlementLive({ ok: true, verifierExpiresAt: ahead(5) }), true);
  assert.equal(sessionEntitlementLive({ ok: true, verifierExpiresAt: ago(1), verifiedAt: ago(1) }), true, 'falls back to the grace window');
  assert.equal(sessionEntitlementLive({ ok: true, verifierExpiresAt: ago(1), verifiedAt: ago(40) }), false);
});

test('a session with no dates at all is not trusted', () => {
  assert.equal(sessionEntitlementLive(null), false);
  assert.equal(sessionEntitlementLive({ ok: true }), false);
});
