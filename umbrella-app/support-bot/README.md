# AuroraForge support bot

Discord bot that collects AuroraForge NT100 bug reports with a guided DM wizard and
files them for review.

Runs entirely on local files. **There is no AI service, no model call and no network
request other than Discord itself.** Triage is a fixed list of known failure patterns
in `src/triage.js`; it produces a suggestion for the owner and never applies a fix.

## Commands

| Command | Who | What it does |
|---|---|---|
| `!report` | anyone | Starts a 10-question DM wizard, then files the report |
| `!reports` | owner | Lists the 10 most recent open reports |
| `!fixed <id> <message>` | owner | Marks a report fixed, appends a Follow-Up, DMs the reporter |
| `!announce <version> \| <highlights> \| <link>` | owner | Posts a release announcement embed |
| `!changelog [count]` | anyone | Posts 1-5 recent release notes (default 3) from the generated changelog feed |

The wizard asks for: **2-Series or 3-Series**, summary, tool/page, AuroraForge build, game
version, repro steps, actual result, expected result, failure bucket, one screenshot, and
extra logs/links. Type `cancel` at any point to stop.

The series answer decides which channel receives the review summary: the 2-Series report
goes to `DISCORD_REPORT_CHANNEL_ID_2SERIES`, the 3-Series report to
`DISCORD_REPORT_CHANNEL_ID_3SERIES`, and anything else falls back to
`DISCORD_REPORT_REVIEW_CHANNEL_ID`.

### Where the wizard runs

Discord can refuse a DM for one specific account even when the bot shares a server with
everyone else (`50278`, no mutual guilds — usually DMs restricted to friends). So a DM is
a preference, not a requirement. The wizard tries, in order:

1. **DM** (private, preferred)
2. **Private thread** created on the channel, with the reporter invited (needs Create Private
   Threads + Manage Threads). Discord silently downgrades a private thread created *from a
   message* to public, so this one is created standalone.
3. **Public thread** on the `!report` message
4. **The channel itself**, addressed to the reporter

Startup logs which of these the bot can actually use per channel, so a permission gap is
visible immediately rather than at report time.

## Setup

1. Create an application at https://discord.com/developers/applications, add a bot,
   and enable the **Message Content** and **Server Members** privileged intents.
2. Invite it with: View Channel, Send Messages, Read Message History, Attach Files,
   Embed Links, and — recommended — **Create Private Threads** and
   **Send Messages in Threads** on the two bug-report channels.
3. `copy .env.example .env` and fill in the values.
4. `npm install` (installs `discord.js` only).
5. `npm run doctor` — checks required variables and that the reports folder is writable.
6. `npm start`.

The bot needs to run in a terminal; there is no service wrapper in this folder.

## Start automatically on Windows login

```
.\install-autostart.ps1 -Restart
```

Preferred method is a per-user Scheduled Task at logon. Creating a task needs
elevation, so without admin the script falls back to a shortcut in the current
user's Startup folder — same effect, no admin required. Either way it launches
`launch-hidden.vbs`, which runs `launch.cmd` with no visible console.

`launch.cmd` restarts the bot if it exits, appends to `reports/bot.log` and
`reports/bot.err.log`, and rotates the log at 5 MB. Remove autostart and stop the
bot with:

```
.\uninstall-autostart.ps1
```

The startup entry only runs at login. After a reboot the bot comes back when you
sign in, not before.

On startup the bot logs its guild and checks every configured channel, so a stale
channel id shows up immediately as `NOT VISIBLE` instead of failing when someone
files a report.

## Storage

```
reports/
  report-index.json            # version 1, atomic temp-file rename
  YYYY-MM-DD/<reportId>/
    report.md                  # the review note
    report.json                # report + answers + triage result
    screenshot*.png            # up to four images
```

`report-index.json` tracks `owner_review_required` → `fixed`. An invalid index is
refused rather than overwritten, so a corrupt file cannot silently lose reports.

## Triage

`src/triage.js` matches the report text against eight known AuroraForge failure
classes (access/verification, unsupported game version, CAK mount failure, texture
revert, match-load crash, BakeMe layout, Oodle/compression, custom music) and scores a
confidence. Screenshot filenames add small hints. Everything here is deterministic and
testable offline — see `test/triage.test.js`.

## Tests

```
npm test
```

Covers command parsing, changelog count parsing and embed limits, report-index durability (including refusing a corrupt index),
and the triage rules. No token, no Discord connection and no network are needed.
