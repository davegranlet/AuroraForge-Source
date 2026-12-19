'use strict';

// Automatic release announcements.
//
// The website publishes `downloads/changelog.json`, generated from VERSION-HISTORY.md.
// The bot polls it and announces every version it has not seen yet, so publishing a
// fix is enough - nobody has to type an announcement.
//
// A long entry is split across several messages: Discord rejects a single message over
// 2000 characters, and a rejected post used to abort the whole poll, which left the
// state file unwritten and made the previous release announce twice.

const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_POLL_MS = 15 * 60 * 1000;
const MESSAGE_LIMIT = 1900; // stay under Discord's 2000-character content limit

function validEntry(entry) {
  return Boolean(entry) && typeof entry.version === 'string' && entry.version.trim() !== '';
}

// Entries the bot has not announced, oldest first so a backlog reads in order.
function selectNewEntries(feed, seen) {
  const entries = Array.isArray(feed && feed.entries) ? feed.entries.filter(validEntry) : [];
  const known = new Set((seen || []).map(String));
  const fresh = entries.filter((entry) => !known.has(entry.version));
  return fresh.reverse();
}

function downloadLine(entry, siteBase) {
  const series = entry.series ? String(entry.series) : '';
  return `Download: ${siteBase}/downloads/${series.toLowerCase().replace(/\s+/g, '-')}/windows`;
}

// One message when it fits; several when it does not. The first message carries the
// headline and summary, the rest carry the remaining highlights, and the download link
// always lands on the last one.
function announcementChunks(entry, siteBase = 'https://auroraforge.live') {
  const highlights = Array.isArray(entry.highlights) ? entry.highlights.filter(Boolean) : [];
  const chunks = [];
  let current = `**AuroraForge NT100 ${entry.version}** is live.`;
  if (entry.summary) current += '\n\n' + String(entry.summary);

  const flush = () => {
    if (current.trim()) chunks.push(current.trim());
    current = '';
  };

  for (const item of highlights) {
    let line = '- ' + String(item).replace(/\s+/g, ' ').trim();
    if (line.length > MESSAGE_LIMIT - 40) line = line.slice(0, MESSAGE_LIMIT - 43) + '...';
    if (current && current.length + 1 + line.length > MESSAGE_LIMIT - 120) flush();
    current += (current ? '\n' : '') + line;
  }

  const download = downloadLine(entry, siteBase);
  if (!current) current = download;
  else if (current.length + 2 + download.length <= MESSAGE_LIMIT) current += '\n\n' + download;
  else { flush(); current = download; }
  flush();
  return chunks;
}

function announcementText(entry, siteBase = 'https://auroraforge.live') {
  return announcementChunks(entry, siteBase).join('\n\n');
}

function announcementEmbed(entry) {
  const fields = [];
  if (entry.series) fields.push({ name: 'Series', value: String(entry.series), inline: true });
  if (entry.date) fields.push({ name: 'Released', value: String(entry.date), inline: true });
  const highlights = Array.isArray(entry.highlights) ? entry.highlights.filter(Boolean) : [];
  if (highlights.length) {
    let body = highlights.slice(0, 6).map((item) => '- ' + String(item)).join('\n');
    if (body.length > 1024) body = body.slice(0, 1020) + '...';
    fields.push({ name: 'What changed', value: body });
  }
  return {
    title: `AuroraForge NT100 ${entry.version}`,
    description: entry.summary ? String(entry.summary).slice(0, 400) : undefined,
    fields,
    timestamp: entry.date ? new Date(`${entry.date}T12:00:00Z`).toISOString() : undefined
  };
}

function createAnnouncer(options) {
  const fsMod = options.fs || fs;
  const statePath = options.statePath;
  const fetchFeed = options.fetchFeed;
  const post = options.post;
  const log = options.log || (() => {});
  const pollMs = Number(options.pollMs) > 0 ? Number(options.pollMs) : DEFAULT_POLL_MS;

  let timer = null;
  let running = false;

  function readSeen() {
    try {
      const parsed = JSON.parse(fsMod.readFileSync(statePath, 'utf8'));
      return Array.isArray(parsed && parsed.announced) ? parsed.announced.map(String) : [];
    } catch (_error) {
      return null;
    }
  }

  function writeSeen(seen) {
    fsMod.mkdirSync(path.dirname(statePath), { recursive: true });
    const temporary = `${statePath}.tmp`;
    fsMod.writeFileSync(temporary, JSON.stringify({ announced: seen.slice(-400) }, null, 2) + '\n', 'utf8');
    fsMod.renameSync(temporary, statePath);
  }

  async function poll() {
    if (running) return { posted: 0, reason: 'busy' };
    running = true;
    try {
      const feed = await fetchFeed();
      const seen = readSeen();
      // First run must not dump the whole backlog: record what exists and stay quiet.
      if (seen === null) {
        const existing = (feed && feed.entries) || [];
        writeSeen(existing.filter(validEntry).map((entry) => entry.version));
        log(`announcer: first run, recorded ${existing.length} existing entries without posting`);
        return { posted: 0, reason: 'seeded' };
      }
      const fresh = selectNewEntries(feed, seen);
      if (!fresh.length) return { posted: 0, reason: 'nothing-new' };
      const posted = [];
      const failed = [];
      for (const entry of fresh) {
        try {
          await post(entry);
          // Record each release as soon as its own posts succeed, so one bad entry
          // cannot cause the previous one to be announced again on the next poll.
          seen.push(entry.version);
          writeSeen(seen);
          posted.push(entry.version);
          log(`announcer: posted ${entry.version}`);
        } catch (error) {
          failed.push(entry.version + ': ' + String((error && error.message) || error));
          log(`announcer: failed to post ${entry.version} (${String((error && error.message) || error)})`);
        }
      }
      return { posted: posted.length, versions: posted, failed };
    } catch (error) {
      log('announcer: poll failed (' + String(error.message || error) + ')');
      return { posted: 0, reason: 'failed', error: String(error.message || error) };
    } finally {
      running = false;
    }
  }

  function start() {
    if (timer) return;
    poll().catch(() => {});
    timer = setInterval(() => { poll().catch(() => {}); }, pollMs);
    if (typeof timer.unref === 'function') timer.unref();
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  return { poll, start, stop, readSeen, writeSeen };
}

module.exports = {
  createAnnouncer,
  selectNewEntries,
  announcementText,
  announcementChunks,
  announcementEmbed,
  DEFAULT_POLL_MS
};
