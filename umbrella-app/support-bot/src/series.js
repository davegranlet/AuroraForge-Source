'use strict';

// Which product line a report belongs to, and which Discord channel receives it.
// 2-Series is the free line; 3-Series is the supporters' line. Each has its own
// bug-report channel, so a report must land in the right one.

function parseSeries(text) {
  const value = String(text || '').trim().toLowerCase();
  if (!value) return null;
  if (/^(3|3s)\b/.test(value) || /3[\s-]?series/.test(value) || /\bthree\b/.test(value)) return '3';
  if (/^(2|2s)\b/.test(value) || /2[\s-]?series/.test(value) || /\btwo\b/.test(value)) return '2';
  return null;
}

function channelForSeries(series, env = process.env) {
  if (series === '3') {
    return env.DISCORD_REPORT_CHANNEL_ID_3SERIES
      || env.DISCORD_REPORT_REVIEW_CHANNEL_ID
      || env.DISCORD_REPORT_CHANNEL_ID
      || null;
  }
  if (series === '2') {
    return env.DISCORD_REPORT_CHANNEL_ID_2SERIES
      || env.DISCORD_REPORT_REVIEW_CHANNEL_ID
      || env.DISCORD_REPORT_CHANNEL_ID
      || null;
  }
  return env.DISCORD_REPORT_REVIEW_CHANNEL_ID || env.DISCORD_REPORT_CHANNEL_ID || null;
}

function seriesLabel(series) {
  if (series === '3') return '3-Series';
  if (series === '2') return '2-Series';
  return 'Unspecified';
}

module.exports = { parseSeries, channelForSeries, seriesLabel };
