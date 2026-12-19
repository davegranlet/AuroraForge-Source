'use strict';

// Patreon -> Discord role reconciliation.
//
// The access gate verifier (umbrella-app/Aurora-Forge-Patreon-Verifier/worker/index.js)
// re-checks Patreon membership on every sign-in, so a lapsed patron is refused
// access even while still holding a Discord role. The role itself is only
// cosmetic access to the Discord server, but a lingering role is misleading and
// lets people into subscriber-only channels. This module finds those roles.
//
// Design rules, in order of importance:
//   1. Dry run by default. Nothing is removed unless the caller passes apply.
//   2. Only roles listed in the allowed set are ever considered. A member's
//      other roles are reported, never touched.
//   3. Only members whose Patreon membership is *definitively* inactive are
//      acted on. Unknown link, unknown status, API error or partial Patreon
//      listing all mean "leave it alone".
//   4. Protected roles (admin/owner) win over the allowed set, so a staff role
//      that also appears in the allowed list is never removed by this tool.
//   5. Roles annotated as manually granted are skipped unless the operator
//      explicitly opts in to removing them.
//   6. A cap on the number of distinct members aborts the run instead of
//      mass-removing after a bad Patreon response.
//   7. No network is performed in this module; callers inject the Discord and
//      Patreon adapters. Tests use fakes and never reach the internet.

const fs = require('node:fs');
const path = require('node:path');

const REPORT_SCHEMA = 'auroraforge-patreon-reconcile-v1';
const DEFAULT_PROTECTED_ROLE_IDS = Object.freeze(['1536967416138174525']);
const DEFAULT_MAX_REMOVALS = 25;
const ACTIVE_STATUS = 'active_patron';
// Patreon has used these for a membership that is no longer paid. Anything the
// tool does not recognise is treated as unknown, never as inactive.
const INACTIVE_STATUSES = Object.freeze(['former_patron', 'declined_patron', 'inactive_patron']);
const PATREON_MEMBER_PAGE_LIMIT = 50;

function splitCsv(value) {
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseArgs(argv = []) {
  const options = {
    apply: false,
    help: false,
    maxRemovals: null,
    linksPath: null,
    reportDir: null,
    unknown: []
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = String(argv[index] || '').trim();
    if (!arg) continue;
    if (arg === '--apply') {
      options.apply = true;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--dry-run') {
      options.apply = false;
    } else if (arg === '--max-removals') {
      options.maxRemovals = argv[index + 1];
      index += 1;
    } else if (arg.startsWith('--max-removals=')) {
      options.maxRemovals = arg.slice('--max-removals='.length);
    } else if (arg === '--links') {
      options.linksPath = argv[index + 1];
      index += 1;
    } else if (arg.startsWith('--links=')) {
      options.linksPath = arg.slice('--links='.length);
    } else if (arg === '--report-dir') {
      options.reportDir = argv[index + 1];
      index += 1;
    } else if (arg.startsWith('--report-dir=')) {
      options.reportDir = arg.slice('--report-dir='.length);
    } else {
      options.unknown.push(arg);
    }
  }
  if (options.maxRemovals !== null) {
    const parsed = Number(options.maxRemovals);
    options.maxRemovals = Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
  }
  return options;
}

function readReconcileConfig(env = {}, overrides = {}) {
  const botRoot = env.PATREON_RECONCILE_ROOT || path.join(__dirname, '..');
  const allowedRoleIds = splitCsv(
    overrides.allowedRoleIds ||
    env.PATREON_RECONCILE_ALLOWED_ROLE_IDS ||
    env.DISCORD_ALLOWED_ROLE_IDS
  );
  const configuredProtected = splitCsv(env.PATREON_RECONCILE_PROTECTED_ROLE_IDS);
  const protectedRoleIds = [...new Set([...DEFAULT_PROTECTED_ROLE_IDS, ...configuredProtected])];
  const allowManualGrantRemoval = String(env.PATREON_RECONCILE_ALLOW_MANUAL_GRANT_REMOVAL || '') === '1';
  const treatMissingAsInactive = String(env.PATREON_RECONCILE_TREAT_MISSING_AS_INACTIVE || '') === '1';
  const configuredMax = Number(env.PATREON_RECONCILE_MAX_REMOVALS);
  const maxRemovals = Number.isInteger(configuredMax) && configuredMax >= 0 ? configuredMax : DEFAULT_MAX_REMOVALS;
  const config = {
    guildId: String(env.PATREON_RECONCILE_GUILD_ID || env.DISCORD_GUILD_ID || '').trim(),
    allowedRoleIds,
    // A role can be both "allowed" and protected; protection always wins.
    protectedRoleIds,
    allowManualGrantRemoval,
    treatMissingAsInactive,
    maxRemovals: overrides.maxRemovals ?? maxRemovals,
    linksPath: overrides.linksPath || env.PATREON_RECONCILE_LINKS_PATH || path.join(botRoot, 'patreon-discord-links.json'),
    reportDir: overrides.reportDir || env.PATREON_RECONCILE_REPORT_DIR || path.join(botRoot, 'reports', 'patreon-reconcile'),
    accessToken: String(env.AURORA_PATREON_ACCESS_TOKEN || '').trim(),
    campaignId: String(env.AURORA_PATREON_CAMPAIGN_ID || '').trim(),
    allowedTierIds: splitCsv(env.AURORA_PATREON_ALLOWED_TIER_IDS),
    allowAnyTier: String(env.AURORA_PATREON_ALLOW_ANY_TIER || '') === '1',
    missing: []
  };
  if (!config.guildId) config.missing.push('DISCORD_GUILD_ID');
  if (!config.allowedRoleIds.length) config.missing.push('PATREON_RECONCILE_ALLOWED_ROLE_IDS');
  if (!config.accessToken) config.missing.push('AURORA_PATREON_ACCESS_TOKEN');
  if (!config.campaignId) config.missing.push('AURORA_PATREON_CAMPAIGN_ID');
  if (!config.allowedTierIds.length && !config.allowAnyTier) {
    config.missing.push('AURORA_PATREON_ALLOWED_TIER_IDS');
  }
  // Protect against a misconfiguration that would make every allowed role
  // protected and silently disable the tool.
  const effectiveAllowed = config.allowedRoleIds.filter((id) => !config.protectedRoleIds.includes(id));
  if (config.allowedRoleIds.length && effectiveAllowed.length === 0) {
    config.missing.push('PATREON_RECONCILE_ALLOWED_ROLE_IDS (all entries are protected)');
  }
  return config;
}

// Link map: the authoritative Discord user -> Patreon membership join. Discord
// never exposes member email addresses to a bot, and the Patreon members API
// does not expose Discord ids, so a guessed name match is not evidence. Entries
// are written by the operator (or, later, by the verifier, which sees both
// identities in one OAuth flow).
//
//   {
//     "links": [
//       { "discordUserId": "123", "patreonMemberId": "456", "patreonEmail": "a@b.c", "grantSource": "patreon" }
//     ]
//   }
//
// grantSource defaults to "patreon". An entry marked "manual" is skipped unless
// PATREON_RECONCILE_ALLOW_MANUAL_GRANT_REMOVAL=1 and --apply are both set.
function loadLinkMap(text) {
  let parsed;
  try {
    parsed = typeof text === 'string' ? JSON.parse(text) : text;
  } catch (error) {
    throw new Error(`Link map is not valid JSON: ${error.message}`);
  }
  const entries = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.links) ? parsed.links : null;
  if (!entries) throw new Error('Link map must be an array or an object with a "links" array.');
  const linkMap = new Map();
  const warnings = [];
  for (const entry of entries) {
    const discordUserId = String(entry?.discordUserId || '').trim();
    if (!discordUserId) {
      warnings.push('link entry without discordUserId ignored');
      continue;
    }
    if (linkMap.has(discordUserId)) {
      warnings.push(`duplicate link for discord user ${discordUserId}; keeping the first entry`);
      continue;
    }
    const grantSource = entry?.grantSource === 'manual' ? 'manual' : 'patreon';
    linkMap.set(discordUserId, {
      discordUserId,
      patreonMemberId: entry?.patreonMemberId ? String(entry.patreonMemberId).trim() : null,
      patreonEmail: entry?.patreonEmail ? String(entry.patreonEmail).trim().toLowerCase() : null,
      grantSource
    });
  }
  return { linkMap, warnings };
}

function readLinkMapFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return { linkMap: new Map(), warnings: [`link map not found at ${filePath || '(unset)'}`], found: false };
  }
  const loaded = loadLinkMap(fs.readFileSync(filePath, 'utf8'));
  return { ...loaded, found: true };
}

function buildPatreonIndex(snapshot) {
  const byId = new Map();
  const byEmail = new Map();
  for (const member of (snapshot && snapshot.members) || []) {
    if (member?.id) byId.set(String(member.id), member);
    if (member?.email) byEmail.set(String(member.email).trim().toLowerCase(), member);
  }
  return { byId, byEmail };
}

// Returns { state, reason, patronStatus, entitledTierIds }.
// state: 'active' | 'inactive' | 'unknown'
function classifyMembership(link, index, snapshot, config) {
  let member = null;
  if (link.patreonMemberId) member = index.byId.get(String(link.patreonMemberId)) || null;
  if (!member && link.patreonEmail) member = index.byEmail.get(String(link.patreonEmail).toLowerCase()) || null;

  if (!member) {
    const complete = Boolean(snapshot && snapshot.complete);
    if (!link.patreonMemberId && !link.patreonEmail) {
      return { state: 'unknown', reason: 'link has no patreonMemberId or patreonEmail', patronStatus: null };
    }
    if (config.treatMissingAsInactive && complete) {
      return { state: 'inactive', reason: 'not in a complete Patreon campaign member list', patronStatus: null };
    }
    return {
      state: 'unknown',
      reason: complete
        ? 'not found in Patreon member list (missing records are not treated as inactive by default)'
        : 'not found in an incomplete Patreon member list',
      patronStatus: null
    };
  }

  const patronStatus = member.patronStatus || null;
  if (patronStatus === ACTIVE_STATUS) {
    return {
      state: 'active',
      reason: 'Patreon membership is active',
      patronStatus,
      entitledTierIds: member.entitledTierIds || []
    };
  }
  if (patronStatus && INACTIVE_STATUSES.includes(patronStatus)) {
    return {
      state: 'inactive',
      reason: `Patreon status is ${patronStatus}`,
      patronStatus,
      entitledTierIds: member.entitledTierIds || []
    };
  }
  return {
    state: 'unknown',
    reason: patronStatus ? `unrecognised Patreon status ${patronStatus}` : 'Patreon status is empty',
    patronStatus,
    entitledTierIds: member.entitledTierIds || []
  };
}

function planReconciliation({ members, patreonSnapshot, linkMap, config }) {
  const index = buildPatreonIndex(patreonSnapshot);
  const actions = [];
  const skipped = [];
  const warnings = [];

  for (const member of members || []) {
    const discordUserId = String(member?.id || '').trim();
    if (!discordUserId) {
      warnings.push('member without a Discord user id ignored');
      continue;
    }
    const username = member.username || member.displayName || discordUserId;
    const roleIds = (member.roleIds || []).map(String);
    const heldAllowed = roleIds.filter((roleId) => config.allowedRoleIds.includes(roleId));
    if (!heldAllowed.length) continue; // not a candidate; do not even report noise

    // A protected role on the member (admin, owner) removes the whole member
    // from consideration, even for the other allowed roles they hold. A staff
    // member who is also a patron must not be edited by an automated tool.
    const heldProtected = roleIds.filter((roleId) => config.protectedRoleIds.includes(roleId));
    if (heldProtected.length) {
      skipped.push({
        discordUserId,
        username,
        roleIds: heldAllowed,
        reason: 'protected_role',
        detail: `member holds protected role(s): ${heldProtected.join(', ')}`
      });
      continue;
    }
    const removable = heldAllowed;

    const link = linkMap.get(discordUserId) || null;
    if (!link) {
      skipped.push({
        discordUserId,
        username,
        roleIds: removable,
        reason: 'no_patreon_link',
        detail: 'Discord never exposes member email to a bot; add an entry to the link map to let this member be checked.'
      });
      continue;
    }
    if (link.grantSource === 'manual' && !config.allowManualGrantRemoval) {
      skipped.push({
        discordUserId,
        username,
        roleIds: removable,
        reason: 'manual_grant',
        detail: 'Role delivery is annotated as manual; requires PATREON_RECONCILE_ALLOW_MANUAL_GRANT_REMOVAL=1'
      });
      continue;
    }

    const membership = classifyMembership(link, index, patreonSnapshot, config);
    if (membership.state === 'inactive') {
      actions.push({
        discordUserId,
        username,
        roleIds: removable,
        reason: membership.reason,
        patronStatus: membership.patronStatus,
        grantSource: link.grantSource
      });
      continue;
    }
    if (membership.state === 'active') {
      const tierIds = membership.entitledTierIds || [];
      const tierAllowed = config.allowAnyTier || !config.allowedTierIds.length
        ? tierIds.length > 0
        : tierIds.some((tierId) => config.allowedTierIds.includes(tierId));
      if (!tierAllowed) {
        // Not a removal: an active patron is never downgraded by this tool. The
        // owner decides whether a tier change should drop the role.
        warnings.push(
          `${username} (${discordUserId}) is an active patron but on no allowed tier; role left in place for owner review`
        );
      }
    }
    skipped.push({
      discordUserId,
      username,
      roleIds: removable,
      reason: membership.state === 'active' ? 'active_patron' : 'undetermined_patreon_status',
      detail: membership.reason
    });
  }

  const aborted = actions.length > config.maxRemovals;
  return {
    // A refused plan exposes no executable actions, but keeps the proposal so
    // the operator can see what tripped the cap.
    actions: aborted ? [] : actions,
    proposedActions: actions,
    skipped,
    warnings,
    summary: {
      matchedRoleMembers: (actions.length + skipped.length),
      wouldRemove: actions.length,
      cappedAt: config.maxRemovals,
      aborted,
      abortReason: aborted
        ? `Refusing to act on ${actions.length} members; cap is ${config.maxRemovals}. Re-run with --max-removals or investigate the Patreon data.`
        : null
    }
  };
}

function createPatreonAdapter({ accessToken, campaignId, fetchImpl = globalThis.fetch, timeoutMs = 10000 }) {
  if (typeof fetchImpl !== 'function') throw new Error('A fetch implementation is required.');
  function membersUrl(pageCursor) {
    const url = new URL(`https://www.patreon.com/api/oauth2/v2/campaigns/${campaignId}/members`);
    url.searchParams.set('include', 'currently_entitled_tiers');
    url.searchParams.set('fields[member]', 'patron_status,full_name,email');
    url.searchParams.set('fields[tier]', 'title');
    url.searchParams.set('page[size]', '100');
    if (pageCursor) url.searchParams.set('page[cursor]', pageCursor);
    return url.toString();
  }
  return {
    async fetchCampaignMembers() {
      const members = [];
      let cursor = null;
      let pages = 0;
      let complete = false;
      for (;;) {
        pages += 1;
        if (pages > PATREON_MEMBER_PAGE_LIMIT) {
          return { complete: false, memberCount: members.length, members, reason: 'page limit reached' };
        }
        const response = await fetchImpl(membersUrl(cursor), {
          headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json' },
          signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout
            ? AbortSignal.timeout(timeoutMs)
            : undefined
        });
        const text = await response.text();
        let body = {};
        if (text) {
          try { body = JSON.parse(text); }
          catch { throw new Error(`Patreon returned a non-JSON response (${response.status}).`); }
        }
        if (!response.ok) {
          const detail = body?.errors?.[0]?.detail || body?.errors?.[0]?.title || response.statusText;
          throw new Error(`Patreon member list failed (${response.status}): ${detail}`);
        }
        for (const member of body.data || []) {
          members.push({
            id: member.id ? String(member.id) : null,
            email: member.attributes?.email || null,
            patronStatus: member.attributes?.patron_status || null,
            entitledTierIds: (member.relationships?.currently_entitled_tiers?.data || [])
              .map((tier) => tier.id)
              .filter(Boolean)
          });
        }
        const next = body.links?.next || null;
        if (!next) {
          complete = true;
          break;
        }
        let nextUrl;
        try { nextUrl = new URL(next); }
        catch { return { complete: false, memberCount: members.length, members, reason: 'unparseable next link' }; }
        cursor = nextUrl.searchParams.get('page[cursor]') || null;
        if (!cursor) {
          return { complete: false, memberCount: members.length, members, reason: 'next link without a cursor' };
        }
      }
      return { complete, memberCount: members.length, members };
    }
  };
}

function createDiscordAdapter({ client, guildId }) {
  return {
    async listMembersWithRoles(roleIds) {
      const guild = await client.guilds.fetch(guildId);
      const members = await guild.members.fetch();
      const wanted = new Set(roleIds.map(String));
      const result = [];
      for (const member of members.values()) {
        const roleIdsHeld = [...member.roles.cache.keys()].map(String);
        if (!roleIdsHeld.some((roleId) => wanted.has(roleId))) continue;
        result.push({
          id: String(member.id),
          username: member.user?.username || member.user?.tag || String(member.id),
          displayName: member.displayName || member.user?.globalName || null,
          roleIds: roleIdsHeld
        });
      }
      return result;
    },
    async removeRole({ userId, roleId, reason }) {
      const guild = await client.guilds.fetch(guildId);
      const member = await guild.members.fetch(userId);
      await member.roles.remove(roleId, reason);
      return { ok: true };
    }
  };
}

function emptyReport(meta) {
  return {
    schema: REPORT_SCHEMA,
    generatedAt: new Date().toISOString(),
    ...meta,
    summary: {
      scanned: 0,
      matchedRoleMembers: 0,
      wouldRemove: 0,
      removed: 0,
      removedRoles: 0,
      skipped: 0,
      errors: 0,
      aborted: false,
      abortReason: null
    },
    actions: [],
    skipped: [],
    warnings: [],
    error: null
  };
}

async function runReconciliation({ discord, patreon, config, linkMap, warnings = [], apply = false, now = new Date(), log = () => {} }) {
  const report = emptyReport({
    mode: apply ? 'apply' : 'dry-run',
    runAt: now.toISOString(),
    guildId: config.guildId,
    allowedRoleIds: config.allowedRoleIds,
    protectedRoleIds: config.protectedRoleIds,
    allowManualGrantRemoval: Boolean(config.allowManualGrantRemoval),
    patreon: { campaignId: config.campaignId, memberCount: 0, complete: false }
  });
  report.warnings.push(...warnings);

  let snapshot;
  try {
    snapshot = await patreon.fetchCampaignMembers();
  } catch (error) {
    report.summary.aborted = true;
    report.summary.abortReason = `Patreon member list failed: ${error.message}`;
    report.error = { stage: 'patreon', message: error.message };
    return report;
  }
  report.patreon = {
    campaignId: config.campaignId,
    memberCount: snapshot.memberCount ?? (snapshot.members || []).length,
    complete: Boolean(snapshot.complete)
  };
  if (!snapshot.complete) {
    report.warnings.push('Patreon member list was incomplete; members not found are treated as undetermined.');
  }

  let members;
  try {
    members = await discord.listMembersWithRoles(config.allowedRoleIds);
  } catch (error) {
    report.summary.aborted = true;
    report.summary.abortReason = `Discord member list failed: ${error.message}`;
    report.error = { stage: 'discord', message: error.message };
    return report;
  }
  report.summary.scanned = (members || []).length;

  const plan = planReconciliation({ members, patreonSnapshot: snapshot, linkMap, config });
  report.summary.matchedRoleMembers = plan.summary.matchedRoleMembers;
  report.summary.wouldRemove = plan.summary.wouldRemove;
  report.summary.skipped = plan.skipped.length;
  report.warnings.push(...plan.warnings);
  report.skipped = plan.skipped;
  report.summary.aborted = plan.summary.aborted;
  report.summary.abortReason = plan.summary.abortReason;
  if (plan.summary.aborted) {
    // Never expose a refused plan as if it were executable; keep the proposal
    // for the report only.
    report.proposedActions = plan.proposedActions;
    return report;
  }

  if (!apply) {
    report.actions = plan.actions.map((action) => ({ ...action, result: { ok: null, dryRun: true } }));
    log(`[dry-run] ${plan.actions.length} member(s) would lose a role`);
    return report;
  }

  for (const action of plan.actions) {
    const results = [];
    for (const roleId of action.roleIds) {
      try {
        await discord.removeRole({
          userId: action.discordUserId,
          roleId,
          reason: `Patreon membership not active (${action.reason})`
        });
        results.push({ roleId, ok: true });
        report.summary.removedRoles += 1;
        log(`removed role ${roleId} from ${action.username} (${action.discordUserId})`);
      } catch (error) {
        results.push({ roleId, ok: false, error: error.message });
        report.summary.errors += 1;
        log(`FAILED to remove role ${roleId} from ${action.username}: ${error.message}`);
      }
    }
    if (results.some((item) => item.ok)) report.summary.removed += 1;
    report.actions.push({ ...action, result: { ok: results.every((item) => item.ok), roles: results } });
  }
  report.summary.skipped = report.skipped.length;
  return report;
}

function reportPathFor(reportDir, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  return path.join(reportDir, `${stamp}-patreon-reconcile.json`);
}

function writeReport(reportDir, report) {
  fs.mkdirSync(reportDir, { recursive: true });
  const target = reportPathFor(reportDir, new Date(report.runAt || Date.now()));
  fs.writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  return target;
}

function describeReport(report) {
  const lines = [
    `mode: ${report.mode}`,
    `guild: ${report.guildId}`,
    `patreon members listed: ${report.patreon.memberCount}${report.patreon.complete ? '' : ' (incomplete)'}`,
    `discord members seen with an allowed role: ${report.summary.scanned}`,
    `would remove: ${report.summary.wouldRemove} member(s)`
  ];
  if (report.mode === 'apply') {
    lines.push(`removed: ${report.summary.removed} member(s) / ${report.summary.removedRoles} role(s), errors: ${report.summary.errors}`);
  }
  if (report.summary.aborted) lines.push(`ABORTED: ${report.summary.abortReason}`);
  if (report.error) lines.push(`error: ${report.error.stage}: ${report.error.message}`);
  for (const action of report.actions) {
    lines.push(`  - ${action.username} (${action.discordUserId}) roles ${action.roleIds.join(',')} :: ${action.reason}`);
  }
  for (const warning of report.warnings) lines.push(`  ! ${warning}`);
  return lines.join('\n');
}

module.exports = {
  ACTIVE_STATUS,
  DEFAULT_MAX_REMOVALS,
  DEFAULT_PROTECTED_ROLE_IDS,
  INACTIVE_STATUSES,
  REPORT_SCHEMA,
  buildPatreonIndex,
  classifyMembership,
  createDiscordAdapter,
  createPatreonAdapter,
  describeReport,
  loadLinkMap,
  parseArgs,
  planReconciliation,
  readLinkMapFile,
  readReconcileConfig,
  reportPathFor,
  runReconciliation,
  splitCsv,
  writeReport
};
