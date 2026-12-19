const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const {
  AttachmentBuilder,
  ChannelType,
  Client,
  EmbedBuilder,
  GatewayIntentBits,
  Partials,
  PermissionsBitField
} = require("discord.js");
const { triageReport } = require("./triage");
const { parseSeries, channelForSeries, seriesLabel } = require("./series");
const { createAnnouncer, announcementChunks, announcementEmbed } = require("./announcer");

const { parseCommand } = require("./commands");
const { buildChangelogEmbeds } = require("./changelog");
const { createReportStore } = require("./report-store");

loadDotEnv();

const token = process.env.DISCORD_BOT_TOKEN;
if (!token) {
  console.error("DISCORD_BOT_TOKEN is required. Copy .env.example to .env and fill it in.");
  process.exit(1);
}

const outputRoot = process.env.REPORT_OUTPUT_DIR || path.join(__dirname, "..", "reports");
const changelogUrl = process.env.CHANGELOG_URL || "https://auroraforge.live/downloads/changelog.json";
const changelogLocalPath = path.join(__dirname, "..", "..", "website", "downloads", "changelog.json");
const { ensureReportIndex, readReportIndex, writeReportIndex, upsertReportIndex } = createReportStore(outputRoot);
const activeReports = new Map();

const questions = [
  ["series", "Which series is this for? Reply `2` for the 2-Series or `3` for the 3-Series."],
  ["summary", "What broke? Give me the short version."],
  ["tool", "What AuroraForge tool/page were you using? Example: CAK Forge, Secure DataCtrlLink, 100% Not TRIBUTE, custom music, animation converter."],
  ["build", "What AuroraForge build/version is this? If you are not sure, paste whatever the app shows."],
  ["gameVersion", "What game and game version/build? Example: WWE 2K26 current Steam build, WWE 2K25 1.23."],
  ["steps", "What exact steps reproduce it? Numbered steps are best."],
  ["actual", "What actually happened? Include the exact error text if there was one."],
  ["expected", "What should have happened instead?"],
  ["failureMode", "Which bucket fits best: crash, freeze, failed to load, wrong output, verification/access, texture reverted, other?"],
  ["screenshot", "Upload one screenshot now. If you do not have one, type `skip`."],
  ["extra", "Any logs, CAK names, video links, or extra notes? Type `done` if that is everything."]
];

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Channel, Partials.Message]
});

client.once("clientReady", async () => {
  fs.mkdirSync(outputRoot, { recursive: true });
  ensureReportIndex();
  console.log(`AuroraForge report bot online as ${client.user.tag}`);
  console.log(`guilds: ${client.guilds.cache.map((guild) => `${guild.id}:${guild.name}`).join(", ") || "none"}`);

  // Say at startup whether the configured channels are actually visible. A stale
  // channel id otherwise fails silently only when someone files a report.
  const configured = [
    ["2-series", process.env.DISCORD_REPORT_CHANNEL_ID_2SERIES],
    ["3-series", process.env.DISCORD_REPORT_CHANNEL_ID_3SERIES],
    ["review", process.env.DISCORD_REPORT_REVIEW_CHANNEL_ID],
    ["report", process.env.DISCORD_REPORT_CHANNEL_ID],
    ["announce", process.env.DISCORD_ANNOUNCEMENT_CHANNEL_ID]
  ].filter(([, id]) => id);
  for (const [label, id] of configured) {
    const channel = await client.channels.fetch(id).catch(() => null);
    if (!channel) {
      console.log(`channel ${label} ${id}: NOT VISIBLE to the bot`);
      continue;
    }
    const perms = channel.permissionsFor ? channel.permissionsFor(client.user) : null;
    const threads = perms
      ? `privateThreads=${perms.has(PermissionsBitField.Flags.CreatePrivateThreads)} ` +
        `publicThreads=${perms.has(PermissionsBitField.Flags.CreatePublicThreads)} ` +
        `sendInThreads=${perms.has(PermissionsBitField.Flags.SendMessagesInThreads)}`
      : "permissions unknown";
    console.log(`channel ${label} ${id}: #${channel.name || "?"} (guild ${channel.guildId || "dm"}) ${threads}`);
  }

  // Announce new releases automatically. The feed is generated from VERSION-HISTORY.md,
  // so publishing a fix is all it takes - nobody types an announcement.
  const announceChannelId = process.env.DISCORD_ANNOUNCE_CHANNEL_ID;
  if (announceChannelId) {
    const announcer = createAnnouncer({
      statePath: path.join(outputRoot, "announced.json"),
      pollMs: Number(process.env.ANNOUNCE_POLL_MS) || undefined,
      fetchFeed: async () => {
        try {
          const response = await fetch("https://auroraforge.live/downloads/changelog.json");
          if (response.ok) return await response.json();
        } catch (_error) {
          // fall through to the local copy
        }
        return JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "website", "downloads", "changelog.json"), "utf8"));
      },
      post: async (entry) => {
        const channel = await client.channels.fetch(announceChannelId).catch(() => null);
        if (!channel || !channel.isTextBased()) throw new Error("announcement channel is not available");
        // A long entry is posted as several messages: Discord rejects anything over
        // 2000 characters, and one rejected post must not stop the release being seen.
        const chunks = announcementChunks(entry);
        for (let index = 0; index < chunks.length; index += 1) {
          const payload = { content: chunks[index] };
          if (index === 0) payload.embeds = [announcementEmbed(entry)];
          await channel.send(payload);
          if (index < chunks.length - 1) await new Promise((resolve) => setTimeout(resolve, 600));
        }
      },
      log: (message) => console.log(String(message))
    });
    announcer.start();
  }
});

client.on("messageCreate", async (message) => {
  try {
    if (message.author.bot) return;

    const active = activeReports.get(message.author.id);
    if (active && (isDm(message) || (active.channelId && message.channelId === active.channelId))) {
      await handleWizardMessage(message, active);
      return;
    }

    const commandText = message.content.trim();
    const command = parseCommand(commandText);
    if (!command) return;

    if (command.name === "fixed") {
      await handleReportFixedCommand(message, commandText);
      return;
    }

    if (command.name === "changelog") {
      await handleChangelogCommand(message, command);
      return;
    }

    if (command.name === "announce") {
      await handleAnnounceCommand(message, commandText);
      return;
    }

    if (command.name === "reports") {
      await handleReportsCommand(message);
      return;
    }

    if (command.name !== "report") return;

    const report = {
      id: makeReportId(),
      userId: message.author.id,
      username: message.author.tag || message.author.username,
      sourceGuildId: message.guildId || null,
      sourceChannelId: message.channelId || null,
      startedAt: new Date().toISOString(),
      answers: {},
      attachments: []
    };

    activeReports.set(message.author.id, { report, index: 0, channelId: null });
    const state = activeReports.get(message.author.id);

    const opening = [
      "**AuroraForge bug report**",
      "I'll ask the boring-but-useful stuff, grab a screenshot, then write a review note for D.",
      "Type `cancel` anytime to stop.",
      "",
      questions[0][1]
    ].join("\n");

    // Discord can refuse a DM for one specific account even when the bot shares a
    // server with everyone else (50278). So DMs are a preference, not a
    // requirement: fall back to a private thread, then a public thread, then the
    // channel itself. The wizard must always be able to start.
    let started = false;
    let openedIn = null;

    if (isDm(message)) {
      try {
        await message.channel.send(opening);
        state.channelId = message.channelId;
        started = true;
        openedIn = "dm";
      } catch (error) {
        console.error("dm wizard failed: " + String(error.message || error));
      }
    } else {
      try {
        const dm = await message.author.createDM();
        await dm.send(opening);
        state.channelId = dm.id;
        started = true;
        openedIn = "dm";
      } catch (error) {
        console.error("dm wizard failed: " + String(error.message || error));
      }
    }

    if (!started && !isDm(message)) {
      // A private thread must be created standalone on the channel: Discord
      // silently downgrades a type-12 thread created from a message to a public
      // one, so message.startThread() cannot be used for privacy.
      try {
        const thread = await message.channel.threads.create({
          name: `bug-report-${report.id}`,
          type: ChannelType.PrivateThread,
          autoArchiveDuration: 1440,
          invitable: false,
          reason: "AuroraForge bug report"
        });
        await thread.members.add(message.author.id);
        await thread.send(`<@${message.author.id}> ${opening}`);
        state.channelId = thread.id;
        started = true;
        openedIn = `<#${thread.id}>`;
      } catch (error) {
        console.error("private thread failed: " + String(error.message || error));
      }
    }

    if (!started && !isDm(message)) {
      try {
        const thread = await message.startThread({
          name: `bug-report-${report.id}`,
          type: ChannelType.PublicThread,
          autoArchiveDuration: 1440,
          reason: "AuroraForge bug report"
        });
        await thread.send(`<@${message.author.id}> ${opening}`);
        state.channelId = thread.id;
        started = true;
        openedIn = `<#${thread.id}>`;
      } catch (error) {
        console.error("public thread failed: " + String(error.message || error));
      }
    }

    if (!started) {
      state.channelId = message.channelId;
      await safeReply(message, `<@${message.author.id}> ${opening}`);
      openedIn = "this channel";
    }

    if (!isDm(message)) {
      const note = openedIn === "dm"
        ? "I sent you a DM to build the report."
        : `Your report continues in ${openedIn}.`;
      await safeReply(message, `${note} Answer the questions there, or type \`cancel\` to stop.`);
    }
  } catch (error) {
    console.error("messageCreate failed", error);
    await safeReply(message, `Report bot hit an error: ${error.message}`);
  }
});

client.login(token);

async function handleWizardMessage(message, state) {
  const text = message.content.trim();
  if (text.toLowerCase() === "cancel") {
    activeReports.delete(message.author.id);
    await message.reply("Cancelled. Nothing was saved.");
    await archiveWizardChannel(message);
    return;
  }

  const [field] = questions[state.index];
  if (field === "series") {
    const series = parseSeries(text);
    if (!series) {
      await message.reply("Reply `2` for the 2-Series or `3` for the 3-Series.");
      return;
    }
    state.report.answers.series = series;
  } else if (field === "screenshot") {
    if (text.toLowerCase() !== "skip") {
      const saved = await saveAttachments(message, state.report.id);
      if (!saved.length) {
        await message.reply("Please attach a screenshot, or type `skip` if you do not have one.");
        return;
      }
      state.report.attachments.push(...saved);
    }
  } else {
    state.report.answers[field] = text;
  }

  state.index += 1;
  if (state.index >= questions.length) {
    activeReports.delete(message.author.id);
    await finishReport(message, state.report);
    await archiveWizardChannel(message);
    return;
  }

  await message.reply(questions[state.index][1]);
}

async function archiveWizardChannel(message) {
  const channel = message.channel;
  if (!channel || typeof channel.setArchived !== "function") return;
  try {
    await channel.setArchived(true, "AuroraForge bug report finished");
  } catch (_error) {
    // Not fatal: a thread that stays open is only cosmetic.
  }
}

async function finishReport(message, reportState) {
  const report = normalizeReport(reportState);
  const screenshotPaths = reportState.attachments.map((item) => item.path);
  const localAnalysis = triageReport(report, screenshotPaths);
  const saved = writeReport(reportState, report, localAnalysis);
  upsertReportIndex({
    id: report.id,
    status: "owner_review_required",
    series: report.series,
    reporterUserId: report.userId,
    reporterUsername: report.username,
    summary: report.summary,
    tool: report.tool,
    build: report.build,
    gameVersion: report.gameVersion,
    createdAt: report.completedAt,
    markdownPath: saved.markdownPath,
    jsonPath: saved.jsonPath,
    fixedAt: null,
    fixedBy: null,
    fixedMessage: null
  });

  await message.reply([
    "Report saved. Thank you.",
    localAnalysis.canSuggestFix
      ? "I found a possible known failure pattern and marked it for owner review."
      : "I could not deduce a confident fix, so I marked it for owner review."
  ].join("\n"));

  await postReviewSummary(reportState, report, localAnalysis, saved.markdownPath);
}

function normalizeReport(state) {
  return {
    id: state.id,
    username: state.username,
    userId: state.userId,
    series: state.answers.series || "",
    startedAt: state.startedAt,
    completedAt: new Date().toISOString(),
    summary: state.answers.summary || "",
    tool: state.answers.tool || "",
    build: state.answers.build || "",
    gameVersion: state.answers.gameVersion || "",
    steps: state.answers.steps || "",
    actual: state.answers.actual || "",
    expected: state.answers.expected || "",
    failureMode: state.answers.failureMode || "",
    extra: state.answers.extra || ""
  };
}

function writeReport(state, report, localAnalysis) {
  const date = new Date().toISOString().slice(0, 10);
  const dir = path.join(outputRoot, date, report.id);
  fs.mkdirSync(dir, { recursive: true });

  const markdownPath = path.join(dir, "report.md");
  const jsonPath = path.join(dir, "report.json");

  const lines = [
    `# AuroraForge Discord Bug Report ${report.id}`,
    "",
    `- Status: owner_review_required`,
    `- Series: ${seriesLabel(report.series)}`,
    `- Reporter: ${report.username} (${report.userId})`,
    `- Started: ${report.startedAt}`,
    `- Completed: ${report.completedAt}`,
    `- Source guild: ${state.sourceGuildId || "DM"}`,
    `- Source channel: ${state.sourceChannelId || "DM"}`,
    "",
    "## User Report",
    "",
    `### What broke`,
    report.summary || "_Not provided_",
    "",
    `### Tool/Page`,
    report.tool || "_Not provided_",
    "",
    `### AuroraForge Build`,
    report.build || "_Not provided_",
    "",
    `### Game Version`,
    report.gameVersion || "_Not provided_",
    "",
    `### Repro Steps`,
    report.steps || "_Not provided_",
    "",
    `### Actual Result`,
    report.actual || "_Not provided_",
    "",
    `### Expected Result`,
    report.expected || "_Not provided_",
    "",
    `### Failure Mode`,
    report.failureMode || "_Not provided_",
    "",
    `### Extra Notes / Logs`,
    report.extra || "_Not provided_",
    "",
    "## Attachments",
    "",
    ...(state.attachments.length
      ? state.attachments.map((item) => `- [${item.name}](${path.basename(item.path)}) (${item.contentType || "unknown"})`)
      : ["- None"]),
    "",
    "## Local Triage",
    "",
    `- Summary: ${localAnalysis.summary}`,
    `- Confidence: ${localAnalysis.confidence}`,
    `- Candidate fix available: ${localAnalysis.canSuggestFix ? "yes" : "no"}`,
    "",
    ...(localAnalysis.matches.length
      ? localAnalysis.matches.flatMap((match) => [
        `### ${match.id}`,
        `- Severity: ${match.severity}`,
        `- Note: ${match.note}`,
        `- Candidate fix for owner review: ${match.candidateFix}`,
        ""
      ])
      : ["No local known-pattern match.", ""]),
    ...(localAnalysis.screenshotHints.length
      ? ["### Screenshot Hints", ...localAnalysis.screenshotHints.map((hint) => `- ${hint}`), ""]
      : []),
    "## Owner Decision",
    "",
    "- [ ] Reproduce or reject",
    "- [ ] Accept candidate fix",
    "- [ ] Create code task",
    "- [ ] Reply to reporter",
    "- [ ] Close report"
  ];

  fs.writeFileSync(markdownPath, `${lines.join("\n")}\n`, "utf8");
  fs.writeFileSync(jsonPath, JSON.stringify({ report, state, localAnalysis }, null, 2), "utf8");
  return { markdownPath, jsonPath };
}

async function postReviewSummary(state, report, localAnalysis, markdownPath) {
  const channelId = channelForSeries(report.series, process.env);
  if (!channelId) return;

  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased()) return;

  const ownerPing = process.env.DISCORD_REPORT_OWNER_USER_ID ? `<@${process.env.DISCORD_REPORT_OWNER_USER_ID}> ` : "";
  const embed = new EmbedBuilder()
    .setTitle(`AuroraForge bug report ${report.id}`)
    .setDescription(report.summary || "No summary provided.")
    .addFields(
      { name: "Series", value: seriesLabel(report.series), inline: true },
      { name: "Tool", value: truncate(report.tool || "unknown", 1024), inline: true },
      { name: "Build", value: truncate(report.build || "unknown", 1024), inline: true },
      { name: "Game", value: truncate(report.gameVersion || "unknown", 1024), inline: true },
      { name: "Triage", value: truncate(localAnalysis.summary, 1024), inline: false },
      { name: "Confidence", value: String(localAnalysis.confidence), inline: true },
      { name: "Candidate fix", value: localAnalysis.canSuggestFix ? "yes" : "no", inline: true },
      { name: "Saved note", value: truncate(markdownPath, 1024), inline: false }
    )
    .setTimestamp(new Date());

  const files = [];
  if (fs.existsSync(markdownPath)) files.push(new AttachmentBuilder(markdownPath));
  await channel.send({ content: `${ownerPing}new guided bug report`, embeds: [embed], files });
}

async function handleReportFixedCommand(message, commandText) {
  if (!isOwner(message)) {
    await safeReply(message, "Only the configured owner can close reports.");
    return;
  }

  const { reportId, fixedMessage } = parseCommand(commandText);
  if (!reportId || !fixedMessage) {
    await safeReply(message, "Usage: `!fixed <reportId> <what changed / what build includes the fix>`");
    return;
  }

  const index = readReportIndex();
  const report = index.reports.find((item) => item.id === reportId);
  if (!report) {
    await safeReply(message, `I could not find report \`${reportId}\`.`);
    return;
  }

  report.status = "fixed";
  report.fixedAt = new Date().toISOString();
  report.fixedBy = message.author.id;
  report.fixedMessage = fixedMessage;
  writeReportIndex(index);
  appendReportFollowUp(report, fixedMessage, message.author.tag || message.author.username);

  let dmStatus = "Reporter DM sent.";
  try {
    const user = await client.users.fetch(report.reporterUserId);
    await user.send([
      `**AuroraForge bug report fixed**`,
      "",
      `Report: \`${report.id}\``,
      report.summary ? `Issue: ${report.summary}` : null,
      "",
      fixedMessage,
      "",
      "Thanks for the report. This is exactly how the tools get better."
    ].filter(Boolean).join("\n"));
  } catch (error) {
    dmStatus = `Reporter DM failed: ${error.message}`;
  }

  await safeReply(message, `Marked \`${reportId}\` fixed. ${dmStatus}`);
}

async function handleReportsCommand(message) {
  if (!isOwner(message)) {
    await safeReply(message, "Only the configured owner can list reports.");
    return;
  }

  const open = readReportIndex().reports
    .filter((item) => item.status !== "fixed")
    .slice(-10)
    .reverse();

  if (!open.length) {
    await safeReply(message, "No open reports in the local index.");
    return;
  }

  await safeReply(message, open.map((item) => [
    `\`${item.id}\``,
    item.summary || "No summary",
    item.tool ? `(${item.tool})` : ""
  ].filter(Boolean).join(" ")).join("\n"));
}

async function handleAnnounceCommand(message, commandText) {
  if (!isOwner(message)) {
    await safeReply(message, "Only the configured owner can publish announcements.");
    return;
  }

  const raw = commandText.replace(/^!announce\s*/i, "").trim();
  if (!raw) {
    await safeReply(message, [
      "Usage:",
      "`!announce 2.0.a | Multi-version CAK support, converter reads 2K19 -> 2K26, secure4 verifier live | https://auroraforge.live`",
      "",
      "Format: `version | highlights comma-separated | optional link`"
    ].join("\n"));
    return;
  }

  const [versionRaw, highlightsRaw, linkRaw] = raw.split("|").map((part) => (part || "").trim());
  const version = versionRaw || "new build";
  const highlights = (highlightsRaw || raw).split(/[,;]+/).map((item) => item.trim()).filter(Boolean).slice(0, 8);
  const link = linkRaw || "https://auroraforge.live";

  // If the configured announcement channel is stale or the bot cannot see it,
  // post in the channel the command came from instead of failing.
  const configuredId = process.env.DISCORD_ANNOUNCEMENT_CHANNEL_ID;
  let channel = configuredId ? await client.channels.fetch(configuredId).catch(() => null) : null;
  if (configuredId && (!channel || !channel.isTextBased())) {
    console.log(`announce channel ${configuredId} is not usable; falling back to the current channel`);
    channel = null;
  }
  if (!channel) channel = message.channel;
  if (!channel || !channel.isTextBased()) {
    await safeReply(message, "Could not open a announcement channel.");
    return;
  }

  const embed = new EmbedBuilder()
    .setTitle(`AuroraForge NT100 ${version}`)
    .setDescription("New build is up.")
    .addFields(
      { name: "What changed", value: highlights.map((item) => `- ${item}`).join("\n") || "- Release notes updated", inline: false },
      { name: "Download", value: link, inline: false }
    )
    .setFooter({ text: "AuroraForge NT100" })
    .setTimestamp(new Date());

  await channel.send({
    content: [
      `**AuroraForge NT100 ${version} is live.**`,
      "",
      highlights.map((item) => `- ${item}`).join("\n"),
      "",
      link
    ].filter(Boolean).join("\n"),
    embeds: [embed]
  });

  await safeReply(message, `Announcement posted to <#${channel.id}>.`);
}

async function handleChangelogCommand(message, command) {
  if (command.count === null) {
    await safeReply(message, "Usage: `!changelog [count]` with count 1-5 (default 3). Example: `!changelog 3`");
    return;
  }

  const count = command.count;
  let feed = null;
  let source = changelogUrl;

  try {
    feed = await fetchChangelogFeed();
  } catch (error) {
    try {
      feed = JSON.parse(fs.readFileSync(changelogLocalPath, "utf8"));
      source = "umbrella-app/website/downloads/changelog.json";
      console.log(`changelog: ${changelogUrl} failed (${error.message}); using the local copy`);
    } catch (localError) {
      await safeReply(message, [
        "Changelog unavailable.",
        `${changelogUrl} failed (${error.message}).`,
        `umbrella-app/website/downloads/changelog.json failed (${localError.message}).`
      ].join(" "));
      return;
    }
  }

  let embeds;
  try {
    embeds = buildChangelogEmbeds(feed, { count }).map((embed) => EmbedBuilder.from(embed));
  } catch (error) {
    await safeReply(message, `Changelog unavailable from ${source}: ${error.message}`);
    return;
  }

  await message.channel.send({ embeds });
}

async function fetchChangelogFeed() {
  const response = await fetch(changelogUrl, {
    headers: { accept: "application/json", "user-agent": "AuroraForge-support-bot/0.1" },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function saveAttachments(message, reportId) {
  const imageAttachments = [...message.attachments.values()].filter((attachment) => {
    return /^image\//i.test(attachment.contentType || "") || /\.(png|jpe?g|webp|gif)$/i.test(attachment.name || "");
  });
  if (!imageAttachments.length) return [];

  const date = new Date().toISOString().slice(0, 10);
  const dir = path.join(outputRoot, date, reportId);
  fs.mkdirSync(dir, { recursive: true });

  const saved = [];
  for (const attachment of imageAttachments.slice(0, 4)) {
    const safeName = sanitizeFileName(attachment.name || `screenshot-${saved.length + 1}.png`);
    const outPath = path.join(dir, safeName);
    const response = await fetch(attachment.url);
    if (!response.ok) throw new Error(`Could not download attachment: HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    fs.writeFileSync(outPath, bytes);
    saved.push({
      name: safeName,
      path: outPath,
      url: attachment.url,
      contentType: attachment.contentType || null,
      size: attachment.size || bytes.length
    });
  }
  return saved;
}

function makeReportId() {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+$/, "");
  return `${stamp}-${crypto.randomBytes(3).toString("hex")}`;
}

function isOwner(message) {
  const ownerId = process.env.DISCORD_REPORT_OWNER_USER_ID;
  return ownerId && message.author && message.author.id === ownerId;
}

function appendReportFollowUp(report, fixedMessage, fixedBy) {
  if (!report.markdownPath || !fs.existsSync(report.markdownPath)) return;
  const lines = [
    "",
    "## Follow-Up",
    "",
    `- Status: fixed`,
    `- Fixed at: ${report.fixedAt}`,
    `- Fixed by: ${fixedBy}`,
    "",
    fixedMessage,
    ""
  ];
  fs.appendFileSync(report.markdownPath, lines.join("\n"), "utf8");
}

function sanitizeFileName(name) {
  return String(name).replace(/[<>:"/\\|?*\x00-\x1F]/g, "_").slice(0, 160);
}

function truncate(value, max) {
  const text = String(value || "");
  return text.length > max ? `${text.slice(0, max - 1)}...` : text;
}

function isDm(message) {
  return !message.guildId;
}

async function safeReply(message, text) {
  try {
    await message.reply(text);
  } catch (_error) {
    // Ignore reply failures; the console log above is the durable diagnostic.
  }
}

function loadDotEnv() {
  const envPath = path.join(__dirname, "..", ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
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
