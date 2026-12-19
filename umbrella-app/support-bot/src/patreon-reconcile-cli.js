'use strict';

// CLI wrapper for Patreon -> Discord role reconciliation.
//
//   node src/patreon-reconcile-cli.js                 # dry run, prints the plan
//   node src/patreon-reconcile-cli.js --apply         # removes roles, writes a report
//
// Deliberately not a chat command: a destructive operation should not be one
// mistyped `!` away in a support channel.
//
// Exit codes: 0 fine, 1 the run failed or was aborted, 2 configuration problem.

const fs = require('node:fs');
const path = require('node:path');

const {
  createDiscordAdapter,
  createPatreonAdapter,
  describeReport,
  parseArgs,
  readLinkMapFile,
  readReconcileConfig,
  runReconciliation,
  writeReport
} = require('./patreon-reconcile');

const HELP = [
  'Aurora Forge Patreon -> Discord role reconciliation',
  '',
  'Usage:',
  '  node src/patreon-reconcile-cli.js [--apply] [--max-removals N] [--links FILE] [--report-dir DIR]',
  '',
  'Default is a dry run: it only prints which members would lose a role and writes',
  'a JSON report. Nothing is removed without --apply.',
  '',
  'Required environment (see .env.example):',
  '  DISCORD_BOT_TOKEN                    bot token with Manage Roles in the guild',
  '                                       (the app needs the Server Members intent enabled)',
  '  DISCORD_GUILD_ID                     Aurora Forge guild id',
  '  PATREON_RECONCILE_ALLOWED_ROLE_IDS   comma-separated roles that grant access',
  '  AURORA_PATREON_ACCESS_TOKEN          Patreon creator API token',
  '  AURORA_PATREON_CAMPAIGN_ID           Patreon campaign id',
  '  AURORA_PATREON_ALLOWED_TIER_IDS      paid tier ids (or AURORA_PATREON_ALLOW_ANY_TIER=1)',
  '',
  'Optional:',
  '  PATREON_RECONCILE_PROTECTED_ROLE_IDS          extra never-remove roles (admin default is built in)',
  '  PATREON_RECONCILE_ALLOW_MANUAL_GRANT_REMOVAL=1 allow removing roles annotated as manually granted',
  '  PATREON_RECONCILE_TREAT_MISSING_AS_INACTIVE=1  treat "not in Patreon list" as inactive',
  '  PATREON_RECONCILE_MAX_REMOVALS                abort above N members (default 25)',
  '  PATREON_RECONCILE_LINKS_PATH                  link map path (default patreon-discord-links.json)',
  '  PATREON_RECONCILE_REPORT_DIR                  report folder (default reports/patreon-reconcile)'
].join('\n');

function loadDotEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = /^([^=]+)=(.*)$/.exec(trimmed);
    if (!match) continue;
    const key = match[1].trim();
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

async function main(argv = process.argv.slice(2), deps = {}) {
  const out = deps.log || ((line) => console.log(line));
  const err = deps.error || ((line) => console.error(line));
  const args = parseArgs(argv);

  if (args.help) {
    out(HELP);
    return 0;
  }
  if (args.unknown.length) {
    err(`Unknown argument(s): ${args.unknown.join(' ')}`);
    err(HELP);
    return 2;
  }

  if (!deps.env) loadDotEnv();
  const env = deps.env || process.env;
  const config = readReconcileConfig(env, {
    allowedRoleIds: null,
    linksPath: args.linksPath,
    reportDir: args.reportDir,
    maxRemovals: args.maxRemovals ?? undefined
  });

  if (config.missing.length) {
    err(`Reconciliation is not configured. Missing: ${config.missing.join(', ')}`);
    return 2;
  }
  if (!env.DISCORD_BOT_TOKEN) {
    err('Missing DISCORD_BOT_TOKEN (the bot must be able to manage roles in the guild).');
    return 2;
  }

  const links = readLinkMapFile(config.linksPath);
  const startupWarnings = [...links.warnings];
  if (!links.found) {
    startupWarnings.push('Without a link map every candidate member is reported as unchecked and nothing is removed.');
  }

  out(`Aurora Forge role reconciliation - ${args.apply ? 'APPLY' : 'DRY RUN'}`);
  out(`guild ${config.guildId}`);
  out(`allowed roles ${config.allowedRoleIds.join(', ')}`);
  out(`protected roles ${config.protectedRoleIds.join(', ')}`);
  out(`link map ${config.linksPath} (${links.linkMap.size} entries)`);
  if (!args.apply) out('Dry run: no Discord role will be modified. Pass --apply to remove roles.');

  // --- adapters ------------------------------------------------------------
  let discord = deps.discord;
  let discordClient = null;
  if (!discord) {
    const { Client, GatewayIntentBits } = require('discord.js');
    discordClient = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
    await discordClient.login(env.DISCORD_BOT_TOKEN);
    discord = createDiscordAdapter({ client: discordClient, guildId: config.guildId });
  }

  const patreon = deps.patreon || createPatreonAdapter({
    accessToken: config.accessToken,
    campaignId: config.campaignId,
    fetchImpl: deps.fetchImpl
  });

  let report;
  try {
    report = await runReconciliation({
      discord,
      patreon,
      config,
      linkMap: links.linkMap,
      warnings: startupWarnings,
      apply: args.apply,
      log: out
    });
  } finally {
    if (discordClient) await discordClient.destroy().catch(() => {});
  }

  out('');
  out(describeReport(report));
  const savedPath = writeReport(config.reportDir, report);
  out('');
  out(`report written: ${savedPath}`);

  if (report.error) return 1;
  if (report.summary.aborted) return 1;
  if (report.summary.errors) return 1;
  return 0;
}

if (require.main === module) {
  main()
    .then((code) => { process.exitCode = code; })
    .catch((error) => {
      console.error(`reconciliation failed: ${error.message}`);
      process.exitCode = 1;
    });
}

module.exports = { HELP, loadDotEnv, main };
