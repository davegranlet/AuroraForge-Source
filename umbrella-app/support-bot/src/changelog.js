'use strict';

// Pure helpers for the public `!changelog` command. No network or filesystem
// access happens here, so the parser and the embed shaping can be tested
// without a Discord connection.

const DEFAULT_COUNT = 3;
const MAX_COUNT = 5;
const MAX_EMBEDS = 10;
const FIELD_LIMIT = 1024;
const DESCRIPTION_LIMIT = 4096;
const ELLIPSIS = '\u2026';

function parseChangelogCount(args) {
  const text = String(args == null ? '' : args).trim();
  if (!text) return DEFAULT_COUNT;
  if (!/^\d+$/.test(text)) return null;
  const count = Number(text);
  if (!Number.isSafeInteger(count) || count < 1) return null;
  return Math.min(count, MAX_COUNT);
}

function truncate(value, limit) {
  const text = String(value == null ? '' : value);
  if (text.length <= limit) return text;
  return `${text.slice(0, Math.max(0, limit - ELLIPSIS.length))}${ELLIPSIS}`;
}

function entryValue(entry, key) {
  return entry && entry[key] != null ? String(entry[key]).trim() : '';
}

function bulletField(highlights) {
  const lines = (Array.isArray(highlights) ? highlights : [])
    .map((item) => String(item == null ? '' : item).trim())
    .filter(Boolean);
  if (!lines.length) return 'No bullet highlights in the release note.';
  return truncate(lines.map((item) => `- ${item}`).join('\n'), FIELD_LIMIT);
}

// Turn the generated JSON feed into plain embed payloads. Keeping this
// Discord-free means the limit handling is testable and the caller only has to
// wrap each object in an EmbedBuilder.
function buildChangelogEmbeds(feed, options = {}) {
  if (!feed || typeof feed !== 'object' || !Array.isArray(feed.entries) || !feed.entries.length) {
    throw new Error('changelog feed has no entries');
  }

  const requested = Number.isFinite(options.count) ? options.count : DEFAULT_COUNT;
  const count = Math.max(1, Math.min(MAX_EMBEDS, Math.floor(requested)));
  const entries = feed.entries.slice(0, count);

  return entries.map((entry) => {
    const version = entryValue(entry, 'version') || 'unknown';
    const date = entryValue(entry, 'date') || 'unknown';
    const series = entryValue(entry, 'series') || 'Unspecified';
    const summary = entryValue(entry, 'summary');

    const embed = {
      title: `AuroraForge NT100 ${version}`,
      fields: [
        { name: 'Date', value: truncate(date, FIELD_LIMIT), inline: true },
        { name: 'Series', value: truncate(series, FIELD_LIMIT), inline: true },
        { name: 'Highlights', value: bulletField(entry.highlights), inline: false }
      ],
      footer: { text: 'auroraforge.live/changelog.html' }
    };

    if (summary) embed.description = truncate(summary, DESCRIPTION_LIMIT);
    return embed;
  });
}

module.exports = {
  DEFAULT_COUNT,
  MAX_COUNT,
  MAX_EMBEDS,
  FIELD_LIMIT,
  parseChangelogCount,
  truncate,
  buildChangelogEmbeds
};
