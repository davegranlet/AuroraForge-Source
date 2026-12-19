'use strict';

// Offline tests for Patreon -> Discord role reconciliation.
// Every Discord/Patreon interaction is a fake object; nothing here opens a
// socket. The module under test performs no network I/O itself.

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_PROTECTED_ROLE_IDS,
  classifyMembership,
  loadLinkMap,
  parseArgs,
  planReconciliation,
  readReconcileConfig,
  runReconciliation,
  writeReport
} = require('../src/patreon-reconcile');

const ADMIN_ROLE = '1536967416138174525';
const VIP_ROLE = '1548883223977660497';
const TIER2_ROLE = '1566241541964570634';
const OTHER_ROLE = '1566239572583649290';
const UNRELATED_ROLE = '999999999999999999';
const CAMPAIGN_ID = '10903139';

function baseConfig(overrides = {}) {
  return {
    guildId: '1536539990186664006',
    allowedRoleIds: [VIP_ROLE, TIER2_ROLE, OTHER_ROLE, ADMIN_ROLE],
    protectedRoleIds: [...DEFAULT_PROTECTED_ROLE_IDS],
    allowManualGrantRemoval: false,
    treatMissingAsInactive: false,
    maxRemovals: 25,
    accessToken: 'fixture-token',
    campaignId: CAMPAIGN_ID,
    allowedTierIds: ['29572582', '29572583'],
    allowAnyTier: false,
    missing: [],
    ...overrides
  };
}

function snapshotOf(members, complete = true) {
  return { complete, memberCount: members.length, members };
}

function linkMapOf(entries) {
  return new Map(entries.map((entry) => [entry.discordUserId, {
    grantSource: 'patreon',
    patreonMemberId: null,
    patreonEmail: null,
    ...entry
  }]));
}

function member(id, username, roleIds) {
  return { id, username, displayName: username, roleIds };
}

// --- argument + config parsing ---------------------------------------------

test('dry run is the default and --apply is explicit', () => {
  assert.equal(parseArgs([]).apply, false);
  assert.equal(parseArgs(['--apply']).apply, true);
  assert.equal(parseArgs(['--apply', '--dry-run']).apply, false);
  assert.equal(parseArgs(['--max-removals', '5']).maxRemovals, 5);
  assert.equal(parseArgs(['--max-removals=5']).maxRemovals, 5);
  assert.equal(parseArgs(['--max-removals=abc']).maxRemovals, null);
  assert.deepEqual(parseArgs(['--nope']).unknown, ['--nope']);
});

test('config requires guild, role list and Patreon credentials', () => {
  const empty = readReconcileConfig({});
  assert.deepEqual(empty.missing, [
    'DISCORD_GUILD_ID',
    'PATREON_RECONCILE_ALLOWED_ROLE_IDS',
    'AURORA_PATREON_ACCESS_TOKEN',
    'AURORA_PATREON_CAMPAIGN_ID',
    'AURORA_PATREON_ALLOWED_TIER_IDS'
  ]);

  const ok = readReconcileConfig({
    DISCORD_GUILD_ID: '1536539990186664006',
    PATREON_RECONCILE_ALLOWED_ROLE_IDS: `${VIP_ROLE}, ${TIER2_ROLE}`,
    AURORA_PATREON_ACCESS_TOKEN: 'token',
    AURORA_PATREON_CAMPAIGN_ID: CAMPAIGN_ID,
    AURORA_PATREON_ALLOWED_TIER_IDS: '29572582'
  });
  assert.deepEqual(ok.missing, []);
  assert.deepEqual(ok.allowedRoleIds, [VIP_ROLE, TIER2_ROLE]);
  assert.ok(ok.protectedRoleIds.includes(ADMIN_ROLE), 'admin role is protected by default');
});

test('the admin role is always protected even when it is also an allowed role', () => {
  const config = readReconcileConfig({
    DISCORD_GUILD_ID: 'g',
    PATREON_RECONCILE_ALLOWED_ROLE_IDS: ADMIN_ROLE,
    AURORA_PATREON_ACCESS_TOKEN: 't',
    AURORA_PATREON_CAMPAIGN_ID: 'c',
    AURORA_PATREON_ALLOW_ANY_TIER: '1'
  });
  assert.ok(config.protectedRoleIds.includes(ADMIN_ROLE));
  assert.ok(
    config.missing.some((item) => item.includes('all entries are protected')),
    'an all-protected allowlist is refused instead of silently doing nothing'
  );
});

test('extra protected roles and the manual-grant switch come from env', () => {
  const config = readReconcileConfig({
    DISCORD_GUILD_ID: 'g',
    PATREON_RECONCILE_ALLOWED_ROLE_IDS: VIP_ROLE,
    PATREON_RECONCILE_PROTECTED_ROLE_IDS: `111, ${OTHER_ROLE}`,
    PATREON_RECONCILE_ALLOW_MANUAL_GRANT_REMOVAL: '1',
    PATREON_RECONCILE_TREAT_MISSING_AS_INACTIVE: '1',
    AURORA_PATREON_ACCESS_TOKEN: 't',
    AURORA_PATREON_CAMPAIGN_ID: 'c',
    AURORA_PATREON_ALLOWED_TIER_IDS: '1'
  });
  assert.ok(config.protectedRoleIds.includes('111'));
  assert.ok(config.protectedRoleIds.includes(OTHER_ROLE));
  assert.ok(config.protectedRoleIds.includes(ADMIN_ROLE));
  assert.equal(config.allowManualGrantRemoval, true);
  assert.equal(config.treatMissingAsInactive, true);
});

// --- link map ---------------------------------------------------------------

test('link map entries are normalised and duplicates are reported', () => {
  const { linkMap, warnings } = loadLinkMap(JSON.stringify({
    links: [
      { discordUserId: '1', patreonMemberId: 42, patreonEmail: 'A@B.C' },
      { discordUserId: '1', patreonMemberId: 43 },
      { patreonMemberId: 44 }
    ]
  }));
  assert.equal(linkMap.size, 1);
  const entry = linkMap.get('1');
  assert.equal(entry.patreonMemberId, '42');
  assert.equal(entry.patreonEmail, 'a@b.c');
  assert.equal(entry.grantSource, 'patreon');
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /duplicate link/);
});

test('a broken link map is refused instead of silently emptying the join', () => {
  assert.throws(() => loadLinkMap('{ not json'), /not valid JSON/);
  assert.throws(() => loadLinkMap(JSON.stringify({ links: 'nope' })), /links/);
});

// --- membership classification ---------------------------------------------

test('membership states are conservative', () => {
  const index = {
    byId: new Map([['10', { id: '10', patronStatus: 'active_patron', entitledTierIds: ['29572582'] }]]),
    byEmail: new Map()
  };
  const config = baseConfig();
  const snapshot = snapshotOf([{ id: '10', patronStatus: 'active_patron' }]);

  assert.equal(classifyMembership({ patreonMemberId: '10' }, index, snapshot, config).state, 'active');
  assert.equal(classifyMembership({ patreonMemberId: 'missing' }, index, snapshot, config).state, 'unknown');
  assert.equal(
    classifyMembership({ patreonMemberId: 'missing' }, index, snapshotOf([], false), config).state,
    'unknown',
    'an incomplete Patreon listing never produces an inactive verdict'
  );
  assert.equal(
    classifyMembership({ patreonMemberId: 'missing' }, index, snapshot, baseConfig({ treatMissingAsInactive: true })).state,
    'inactive'
  );
  assert.equal(classifyMembership({}, index, snapshot, config).state, 'unknown');
});

test('only known non-paid statuses count as definitively inactive', () => {
  const config = baseConfig();
  const snapshot = snapshotOf([]);
  const index = {
    byId: new Map([
      ['1', { id: '1', patronStatus: 'former_patron' }],
      ['2', { id: '2', patronStatus: 'declined_patron' }],
      ['3', { id: '3', patronStatus: 'pending' }],
      ['4', { id: '4', patronStatus: null }]
    ]),
    byEmail: new Map()
  };
  assert.equal(classifyMembership({ patreonMemberId: '1' }, index, snapshot, config).state, 'inactive');
  assert.equal(classifyMembership({ patreonMemberId: '2' }, index, snapshot, config).state, 'inactive');
  assert.equal(classifyMembership({ patreonMemberId: '3' }, index, snapshot, config).state, 'unknown');
  assert.equal(classifyMembership({ patreonMemberId: '4' }, index, snapshot, config).state, 'unknown');
});

// --- planning ---------------------------------------------------------------

test('plan removes only allowed, non-protected roles from definitely lapsed patrons', () => {
  const config = baseConfig();
  const members = [
    member('discord-lapsed', 'lapsed', [VIP_ROLE, UNRELATED_ROLE]),
    member('discord-active', 'active', [VIP_ROLE]),
    member('discord-admin', 'admin', [ADMIN_ROLE, VIP_ROLE])
  ];
  const snapshot = snapshotOf([
    { id: 'patreon-lapsed', patronStatus: 'former_patron', entitledTierIds: [] },
    { id: 'patreon-active', patronStatus: 'active_patron', entitledTierIds: ['29572582'] }
  ]);
  const linkMap = linkMapOf([
    { discordUserId: 'discord-lapsed', patreonMemberId: 'patreon-lapsed' },
    { discordUserId: 'discord-active', patreonMemberId: 'patreon-active' },
    { discordUserId: 'discord-admin', patreonMemberId: 'patreon-lapsed' }
  ]);

  const plan = planReconciliation({ members, patreonSnapshot: snapshot, linkMap, config });
  assert.equal(plan.actions.length, 1);
  const [action] = plan.actions;
  assert.equal(action.discordUserId, 'discord-lapsed');
  assert.deepEqual(action.roleIds, [VIP_ROLE], 'the unrelated role is never touched');
  assert.equal(action.reason, 'Patreon status is former_patron');

  const adminSkip = plan.skipped.find((item) => item.discordUserId === 'discord-admin');
  assert.equal(adminSkip.reason, 'protected_role');
  const activeSkip = plan.skipped.find((item) => item.discordUserId === 'discord-active');
  assert.equal(activeSkip.reason, 'active_patron');
  assert.equal(plan.summary.aborted, false);
});

test('admin protection beats an allowed-role match for the same role id', () => {
  const config = baseConfig({ allowedRoleIds: [ADMIN_ROLE], protectedRoleIds: [ADMIN_ROLE] });
  const plan = planReconciliation({
    members: [member('u1', 'owner', [ADMIN_ROLE])],
    patreonSnapshot: snapshotOf([{ id: 'p1', patronStatus: 'former_patron' }]),
    linkMap: linkMapOf([{ discordUserId: 'u1', patreonMemberId: 'p1' }]),
    config
  });
  assert.equal(plan.actions.length, 0);
  assert.equal(plan.skipped[0].reason, 'protected_role');
});

test('members without a Patreon link are reported, never acted on', () => {
  const plan = planReconciliation({
    members: [member('u1', 'unlinked', [VIP_ROLE])],
    patreonSnapshot: snapshotOf([{ id: 'p1', patronStatus: 'former_patron' }]),
    linkMap: new Map(),
    config: baseConfig()
  });
  assert.equal(plan.actions.length, 0);
  assert.equal(plan.skipped[0].reason, 'no_patreon_link');
});

test('manually granted roles need the explicit switch', () => {
  const members = [member('u1', 'gifted', [VIP_ROLE])];
  const snapshot = snapshotOf([{ id: 'p1', patronStatus: 'former_patron' }]);
  const linkMap = linkMapOf([{ discordUserId: 'u1', patreonMemberId: 'p1', grantSource: 'manual' }]);

  const guarded = planReconciliation({ members, patreonSnapshot: snapshot, linkMap, config: baseConfig() });
  assert.equal(guarded.actions.length, 0);
  assert.equal(guarded.skipped[0].reason, 'manual_grant');

  const allowed = planReconciliation({
    members,
    patreonSnapshot: snapshot,
    linkMap,
    config: baseConfig({ allowManualGrantRemoval: true })
  });
  assert.equal(allowed.actions.length, 1);
});

test('undetermined Patreon data skips the member instead of removing the role', () => {
  const plan = planReconciliation({
    members: [member('u1', 'unknown', [VIP_ROLE])],
    patreonSnapshot: snapshotOf([{ id: 'p1', patronStatus: 'pending' }]),
    linkMap: linkMapOf([{ discordUserId: 'u1', patreonMemberId: 'p1' }]),
    config: baseConfig()
  });
  assert.equal(plan.actions.length, 0);
  assert.equal(plan.skipped[0].reason, 'undetermined_patreon_status');
});

test('active patron on no allowed tier is flagged for the owner, not downgraded', () => {
  const plan = planReconciliation({
    members: [member('u1', 'tier-changed', [VIP_ROLE])],
    patreonSnapshot: snapshotOf([{ id: 'p1', patronStatus: 'active_patron', entitledTierIds: ['999'] }]),
    linkMap: linkMapOf([{ discordUserId: 'u1', patreonMemberId: 'p1' }]),
    config: baseConfig()
  });
  assert.equal(plan.actions.length, 0);
  assert.equal(plan.skipped[0].reason, 'active_patron');
  assert.match(plan.warnings.join(' '), /active patron but on no allowed tier/);
});

test('the removal cap aborts the whole plan rather than mass-removing', () => {
  const members = Array.from({ length: 4 }, (_, index) => member(`u${index}`, `user${index}`, [VIP_ROLE]));
  const snapshot = snapshotOf(Array.from({ length: 4 }, (_, index) => ({ id: `p${index}`, patronStatus: 'former_patron' })));
  const plan = planReconciliation({
    members,
    patreonSnapshot: snapshot,
    linkMap: linkMapOf(members.map((item, index) => ({ discordUserId: item.id, patreonMemberId: `p${index}` }))),
    config: baseConfig({ maxRemovals: 2 })
  });
  assert.equal(plan.summary.aborted, true);
  assert.equal(plan.actions.length, 0, 'a refused plan exposes no actions to execute');
  assert.equal(plan.proposedActions.length, 4, 'the proposal is kept for the report');
  assert.match(plan.summary.abortReason, /cap is 2/);
});

// --- execution with injected fakes -----------------------------------------

function fakeDiscord(members, { failRoleIds = [] } = {}) {
  const calls = [];
  return {
    calls,
    async listMembersWithRoles() { return members; },
    async removeRole({ userId, roleId }) {
      if (failRoleIds.includes(roleId)) throw new Error('Missing Permissions');
      calls.push({ userId, roleId });
      return { ok: true };
    }
  };
}

function fakePatreon(snapshot) {
  return { async fetchCampaignMembers() { return snapshot; } };
}

test('dry run performs no removals and still records the plan', async () => {
  const discord = fakeDiscord([member('u1', 'lapsed', [VIP_ROLE])]);
  const report = await runReconciliation({
    discord,
    patreon: fakePatreon(snapshotOf([{ id: 'p1', patronStatus: 'former_patron' }])),
    config: baseConfig(),
    linkMap: linkMapOf([{ discordUserId: 'u1', patreonMemberId: 'p1' }]),
    apply: false
  });
  assert.equal(discord.calls.length, 0);
  assert.equal(report.mode, 'dry-run');
  assert.equal(report.summary.wouldRemove, 1);
  assert.equal(report.summary.skipped, 0);
  assert.equal(report.summary.removed, 0);
  assert.equal(report.actions[0].result.dryRun, true);
});

test('apply removes the role and records every action', async () => {
  const discord = fakeDiscord([member('u1', 'lapsed', [VIP_ROLE, TIER2_ROLE, UNRELATED_ROLE])]);
  const report = await runReconciliation({
    discord,
    patreon: fakePatreon(snapshotOf([{ id: 'p1', patronStatus: 'former_patron' }])),
    config: baseConfig(),
    linkMap: linkMapOf([{ discordUserId: 'u1', patreonMemberId: 'p1' }]),
    apply: true
  });
  assert.deepEqual(discord.calls, [
    { userId: 'u1', roleId: VIP_ROLE },
    { userId: 'u1', roleId: TIER2_ROLE }
  ]);
  assert.equal(report.summary.removed, 1);
  assert.equal(report.summary.removedRoles, 2);
  assert.equal(report.actions[0].roleIds.length, 2);
});

test('a Discord removal failure is recorded and does not abort the other roles', async () => {
  const discord = fakeDiscord([member('u1', 'lapsed', [VIP_ROLE, TIER2_ROLE])], { failRoleIds: [VIP_ROLE] });
  const report = await runReconciliation({
    discord,
    patreon: fakePatreon(snapshotOf([{ id: 'p1', patronStatus: 'former_patron' }])),
    config: baseConfig(),
    linkMap: linkMapOf([{ discordUserId: 'u1', patreonMemberId: 'p1' }]),
    apply: true
  });
  assert.equal(report.summary.errors, 1);
  assert.equal(report.summary.removedRoles, 1);
  const results = report.actions[0].result.roles;
  assert.equal(results.find((item) => item.roleId === VIP_ROLE).ok, false);
  assert.equal(results.find((item) => item.roleId === TIER2_ROLE).ok, true);
});

test('a Patreon failure aborts without touching Discord', async () => {
  const discord = fakeDiscord([member('u1', 'lapsed', [VIP_ROLE])]);
  const report = await runReconciliation({
    discord,
    patreon: { async fetchCampaignMembers() { throw new Error('Patreon API request failed (401): invalid token'); } },
    config: baseConfig(),
    linkMap: linkMapOf([{ discordUserId: 'u1', patreonMemberId: 'p1' }]),
    apply: true
  });
  assert.equal(discord.calls.length, 0);
  assert.equal(report.summary.aborted, true);
  assert.match(report.error.message, /401/);
});

test('an incomplete Patreon listing never removes a role for a missing record', async () => {
  const discord = fakeDiscord([member('u1', 'maybe', [VIP_ROLE])]);
  const report = await runReconciliation({
    discord,
    patreon: fakePatreon(snapshotOf([], false)),
    config: baseConfig({ treatMissingAsInactive: true }),
    linkMap: linkMapOf([{ discordUserId: 'u1', patreonMemberId: 'p1' }]),
    apply: true
  });
  assert.equal(discord.calls.length, 0);
  assert.equal(report.skipped[0].reason, 'undetermined_patreon_status');
  assert.match(report.warnings.join(' '), /incomplete/);
});

test('reports are JSON files under the configured report directory', () => {
  const os = require('node:os');
  const fs = require('node:fs');
  const dir = fs.mkdtempSync(`${os.tmpdir()}${require('node:path').sep}aurora-reconcile-`);
  const target = writeReport(dir, { runAt: '2026-11-10T12:00:00.000Z', mode: 'dry-run', summary: {} });
  assert.ok(target.endsWith('.json'));
  const parsed = JSON.parse(fs.readFileSync(target, 'utf8'));
  assert.equal(parsed.mode, 'dry-run');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the CLI module can be imported without connecting to Discord', () => {
  const cli = require('../src/patreon-reconcile-cli');
  assert.equal(typeof cli.main, 'function');
  assert.match(cli.HELP, /dry run/i);
});

test('the CLI wires config, link map, adapters and report without a network', async () => {
  const os = require('node:os');
  const fs = require('node:fs');
  const path = require('node:path');
  const { main } = require('../src/patreon-reconcile-cli');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-reconcile-cli-'));
  const reportDir = path.join(dir, 'reports');
  const linksPath = path.join(dir, 'links.json');
  fs.writeFileSync(linksPath, JSON.stringify({
    links: [{ discordUserId: 'u1', patreonMemberId: 'p1', grantSource: 'patreon' }]
  }), 'utf8');

  const lines = [];
  const code = await main(['--links', linksPath, '--report-dir', reportDir], {
    env: {
      DISCORD_BOT_TOKEN: 'fixture-token',
      DISCORD_GUILD_ID: '1536539990186664006',
      PATREON_RECONCILE_ALLOWED_ROLE_IDS: VIP_ROLE,
      AURORA_PATREON_ACCESS_TOKEN: 'fixture-patreon-token',
      AURORA_PATREON_CAMPAIGN_ID: CAMPAIGN_ID,
      AURORA_PATREON_ALLOWED_TIER_IDS: '29572582'
    },
    discord: fakeDiscord([member('u1', 'lapsed', [VIP_ROLE])]),
    patreon: fakePatreon(snapshotOf([{ id: 'p1', patronStatus: 'former_patron' }])),
    log: (line) => lines.push(line),
    error: (line) => lines.push(line)
  });

  assert.equal(code, 0);
  assert.match(lines.join('\n'), /DRY RUN/);
  assert.match(lines.join('\n'), /would remove: 1 member\(s\)/);
  const reports = fs.readdirSync(reportDir).filter((name) => name.endsWith('.json'));
  assert.equal(reports.length, 1);
  const report = JSON.parse(fs.readFileSync(path.join(reportDir, reports[0]), 'utf8'));
  assert.equal(report.mode, 'dry-run');
  assert.equal(report.actions.length, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the CLI refuses to run with missing credentials and never calls Discord', async () => {
  const { main } = require('../src/patreon-reconcile-cli');
  let discordTouched = false;
  const lines = [];
  const code = await main([], {
    env: {},
    discord: {
      async listMembersWithRoles() { discordTouched = true; return []; },
      async removeRole() { discordTouched = true; }
    },
    patreon: fakePatreon(snapshotOf([])),
    log: (line) => lines.push(line),
    error: (line) => lines.push(line)
  });
  assert.equal(code, 2);
  assert.equal(discordTouched, false);
  assert.match(lines.join('\n'), /not configured/);
});

