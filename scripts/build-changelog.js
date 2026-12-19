#!/usr/bin/env node
'use strict';

// Generate the public changelog from the single source of truth:
//   umbrella-app/VERSION-HISTORY.md
//
// Outputs:
//   umbrella-app/website/changelog.html
//   umbrella-app/website/downloads/changelog.json
//
// The output is deterministic: running this twice produces byte-identical
// files. `generatedAt` is derived from the newest entry (or SOURCE_DATE_EPOCH),
// never from the wall clock, so a build diff only reflects real content edits.

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const sourcePath = path.join(repoRoot, 'umbrella-app', 'VERSION-HISTORY.md');
const websiteDir = path.join(repoRoot, 'umbrella-app', 'website');
const htmlPath = path.join(websiteDir, 'changelog.html');
const jsonPath = path.join(websiteDir, 'downloads', 'changelog.json');

const HTML_ENTRY_LIMIT = 40;
const JSON_ENTRY_LIMIT = 100;
const SCHEMA = 'auroraforge-changelog-v1';
const SITE_URL = 'https://auroraforge.live';
const FEED_URL = `${SITE_URL}/downloads/changelog.json`;

const HEADING_RE = /^##\s+(\d+\.\d+(?:\.[0-9A-Za-z]+)?)\s*[-\u2013\u2014]\s*(\d{4}-\d{2}-\d{2})\s*$/;
const BULLET_RE = /^-\s+(.*)$/;
const FENCE_RE = /^```/;
const FILENAME_RE = /^[A-Za-z0-9][A-Za-z0-9._+-]*\.[A-Za-z0-9]{2,8}$/;

function parseEntries(markdown) {
  const lines = markdown.split(/\r?\n/);
  const entries = [];
  let current = null;
  let ledeSeen = false;
  let inFence = false;

  const finish = () => {
    if (!current) return;
    entries.push(current);
    current = null;
  };

  for (const line of lines) {
    const heading = HEADING_RE.exec(line);
    if (heading) {
      finish();
      current = {
        version: heading[1],
        date: heading[2],
        summary: '',
        highlights: [],
        artifacts: []
      };
      ledeSeen = false;
      inFence = false;
      continue;
    }

    // Any other heading closes the current entry (e.g. "## Scheme (locked)",
    // "## Next") and is not itself a release.
    if (/^##\s+/.test(line)) {
      finish();
      continue;
    }
    if (!current) continue;

    if (FENCE_RE.test(line)) {
      inFence = !inFence;
      continue;
    }

    if (inFence) {
      const name = line.trim();
      if (name && FILENAME_RE.test(name)) current.artifacts.push(name);
      continue;
    }

    const bullet = BULLET_RE.exec(line);
    if (bullet) {
      const text = bullet[1].trim();
      if (text) current.highlights.push(text);
      continue;
    }

    const text = line.trim();
    if (!text) continue;
    // The first non-empty paragraph after the heading is the lede. Later
    // paragraphs are editorial notes ("Also included from...", "Artifacts
    // for...") and are not duplicated into the summary.
    if (!ledeSeen) {
      current.summary = text;
      ledeSeen = true;
    }
  }

  finish();
  return entries;
}

function versionParts(version) {
  return version.split('.').map((part) => {
    const match = /^(\d+)([A-Za-z]*)$/.exec(part);
    return { number: match ? Number(match[1]) : 0, suffix: match ? match[2].toLowerCase() : part };
  });
}

function compareVersionsDesc(a, b) {
  const left = versionParts(a.version);
  const right = versionParts(b.version);
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const l = left[index] || { number: 0, suffix: '' };
    const r = right[index] || { number: 0, suffix: '' };
    if (l.number !== r.number) return r.number - l.number;
    if (l.suffix !== r.suffix) return l.suffix < r.suffix ? 1 : -1;
  }
  return 0;
}

function sortEntries(entries) {
  return entries.slice().sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return compareVersionsDesc(a, b);
  });
}

function seriesFor(version) {
  const major = Number(version.split('.')[0]);
  return `${major}-Series`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Render the small inline Markdown subset used in VERSION-HISTORY.md.
// Everything is HTML-escaped before any markup is added, so the source can
// never inject raw HTML.
function renderInline(markdown) {
  const tokens = [];
  const stash = (html) => {
    tokens.push(html);
    return `\u0000${tokens.length - 1}\u0000`;
  };

  let text = escapeHtml(markdown);
  text = text.replace(/`([^`]+)`/g, (_, code) => stash(`<code>${code}</code>`));
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) =>
    stash(`<a href="${url}" target="_blank" rel="noreferrer">${label}</a>`)
  );
  text = text.replace(/(^|[\s(])(https?:\/\/[^\s<\u0000]+)/g, (_, lead, url) =>
    `${lead}${stash(`<a href="${url}" target="_blank" rel="noreferrer">${url}</a>`)}`
  );
  return text.replace(/\u0000(\d+)\u0000/g, (_, index) => tokens[Number(index)]);
}

// Plain text for the JSON feed and Discord: no markup characters, but URLs
// stay readable.
function toPlainText(markdown) {
  return String(markdown)
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 ($2)')
    .replace(/\s+/g, ' ')
    .trim();
}

function anchorFor(version) {
  return `v${version.replace(/[^0-9A-Za-z]+/g, '-').replace(/-+$/, '')}`;
}

function newestDate(entries) {
  return entries.reduce((latest, entry) => (entry.date > latest ? entry.date : latest), '1970-01-01');
}

function generatedAtFor(entries) {
  if (process.env.SOURCE_DATE_EPOCH) {
    return new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000).toISOString();
  }
  return `${newestDate(entries)}T00:00:00.000Z`;
}

function feedEntries(entries) {
  return entries.map((entry) => ({
    version: entry.version,
    date: entry.date,
    series: seriesFor(entry.version),
    summary: toPlainText(entry.summary),
    highlights: entry.highlights.map(toPlainText),
    artifacts: entry.artifacts.slice()
  }));
}

function renderEntry(entry) {
  const series = seriesFor(entry.version);
  const summary = entry.summary
    ? `\n      <p class="changelog-lede">${renderInline(entry.summary)}</p>`
    : '';
  const highlights = entry.highlights.length
    ? `\n      <ul class="changelog-highlights">\n${entry.highlights
      .map((item) => `        <li>${renderInline(item)}</li>`)
      .join('\n')}\n      </ul>`
    : '';
  const artifacts = entry.artifacts.length
    ? `\n      <div class="changelog-artifacts">\n        <p class="changelog-artifacts-label">Artifacts</p>\n        <ul>\n${entry.artifacts
      .map((item) => `          <li><code>${escapeHtml(item)}</code></li>`)
      .join('\n')}\n        </ul>\n      </div>`
    : '';

  return `    <article class="changelog-entry" id="${anchorFor(entry.version)}">
      <div class="changelog-head">
        <h2>${escapeHtml(entry.version)}</h2>
        <span class="changelog-series">${series}</span>
        <time datetime="${entry.date}">${entry.date}</time>
      </div>${summary}${highlights}${artifacts}
    </article>`;
}

function renderHtml(entries) {
  const shown = entries.slice(0, HTML_ENTRY_LIMIT);
  const articles = shown.map(renderEntry).join('\n');

  return `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="description" content="Aurora Forge NT100 release notes for every published 2-Series and 3-Series build, newest first.">
<meta name="theme-color" content="#06090f"><title>Aurora Forge | Changelog</title>
<link rel="icon" href="assets/aurora-forge-crest.png?v=4"><link rel="stylesheet" href="styles.css?v=20261107">
<style>
  .changelog-list{display:flex;flex-direction:column;gap:1.1rem}
  .changelog-entry{background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.09);border-radius:14px;padding:1.1rem 1.3rem;scroll-margin-top:1.5rem}
  .changelog-head{display:flex;align-items:baseline;gap:.7rem;flex-wrap:wrap;margin-bottom:.55rem}
  .changelog-head h2{margin:0;font-size:1.35rem;letter-spacing:.02em}
  .changelog-head time{margin-left:auto;font-size:.82rem;color:rgba(255,255,255,.6);white-space:nowrap}
  .changelog-series{font-size:.68rem;letter-spacing:.1em;text-transform:uppercase;font-weight:700;color:var(--aurora);border:1px solid rgba(84,255,200,.35);border-radius:999px;padding:.2rem .55rem}
  .changelog-lede{margin:.2rem 0 .85rem;line-height:1.65}
  .changelog-highlights{margin:0;padding-left:1.15rem;line-height:1.7}
  .changelog-highlights li{margin-bottom:.5rem}
  .changelog-highlights code,.changelog-artifacts code{font-size:.84rem;color:var(--aurora);word-break:break-word}
  .changelog-artifacts{margin-top:.9rem;border-top:1px solid rgba(255,255,255,.09);padding-top:.7rem}
  .changelog-artifacts-label{margin:0 0 .35rem;font-size:.72rem;letter-spacing:.08em;text-transform:uppercase;color:rgba(255,255,255,.6)}
  .changelog-artifacts ul{margin:0;padding-left:1.1rem;line-height:1.6}
  @media (max-width:640px){.changelog-head time{margin-left:0;width:100%}}
</style>
</head><body><div class="aurora-bg" aria-hidden="true"><span></span><span></span></div>
<div class="announcement">RELEASE NOTES &middot; EVERY BUILD &middot; GENERATED FROM VERSION-HISTORY.MD</div>
<header class="site-header"><a class="brand" href="index.html"><span class="brand-mark brand-mark-logo"><img src="assets/aurora-forge-crest.png?v=4" alt=""></span><span class="brand-copy"><strong>AURORA FORGE</strong><small>NT100</small></span></a><button class="menu-toggle" type="button" aria-expanded="false" aria-controls="site-nav">Menu</button><nav id="site-nav" class="site-nav" aria-label="Main navigation"><a href="index.html#downloads">Downloads</a><a href="mods.html">Mods</a><a href="tutorials.html">Tutorials</a><a href="source.html">Source</a><a href="security.html">Security</a><a href="changelog.html">Changelog</a><a href="2-series.html">2-Series</a><a href="3-series.html">3-Series</a><a href="index.html#faq">FAQ</a><a href="https://www.patreon.com/c/dgranletmwo" target="_blank" rel="noreferrer">Patreon</a><a href="https://discord.gg/TDacm7weQW" target="_blank" rel="noreferrer">Discord</a><a class="nav-cta" href="downloads/2-series/windows">Get the free app</a></nav></header>
<main>
<section class="lf-hero section-wrap">
  <p class="eyebrow">RELEASE NOTES / EVERY BUILD</p>
  <h1>WHAT CHANGED,<br><span>BUILD BY BUILD.</span></h1>
  <p>Every published Aurora Forge NT100 build, newest first. This page is generated from the project's <code>VERSION-HISTORY.md</code>, so it cannot drift from the release record. Machine-readable feed: <a href="downloads/changelog.json">downloads/changelog.json</a>.</p>
  <div class="hero-actions">
    <a class="button button-primary" href="downloads/2-series/windows">Get the free app</a>
    <a class="button button-ghost" href="downloads/changelog.json">Changelog feed (JSON)</a>
  </div>
</section>

<section class="section-wrap changelog-list">
${articles}
</section>
</main>
<footer class="site-footer section-wrap"><div class="footer-links"><a href="index.html">Home</a><a href="tutorials.html">Tutorials</a><a href="source.html">Source</a><a href="security.html">Security</a><a href="changelog.html">Changelog</a><a href="3-series.html">3-Series</a><a href="downloads/2-series/windows">Free app</a><a href="downloads/2-series/loaders">Free loaders</a><a href="https://www.patreon.com/c/dgranletmwo" target="_blank" rel="noreferrer">Patreon</a></div><small>Free 2-Series app and loaders. No Patreon or Discord required to mod.</small></footer><script src="app.js?v=20261107"></script></body></html>
`;
}

function build() {
  const markdown = fs.readFileSync(sourcePath, 'utf8');
  const parsed = sortEntries(parseEntries(markdown));

  if (!parsed.length) {
    throw new Error(`No version entries found in ${sourcePath}`);
  }

  const entries = feedEntries(parsed);
  const feed = {
    schema: SCHEMA,
    generatedAt: generatedAtFor(parsed),
    entries: entries.slice(0, JSON_ENTRY_LIMIT)
  };

  fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
  fs.writeFileSync(jsonPath, `${JSON.stringify(feed, null, 2)}\n`, 'utf8');
  fs.writeFileSync(htmlPath, renderHtml(parsed), 'utf8');

  return { entries: parsed.length, newest: entries[0], htmlEntries: Math.min(parsed.length, HTML_ENTRY_LIMIT) };
}

if (require.main === module) {
  try {
    const result = build();
    console.log(`changelog: ${result.entries} entries (newest ${result.newest.version} on ${result.newest.date})`);
    console.log(`  ${path.relative(repoRoot, htmlPath)} (${result.htmlEntries} shown)`);
    console.log(`  ${path.relative(repoRoot, jsonPath)}`);
    console.log(`  feed: ${FEED_URL}`);
  } catch (error) {
    console.error(`changelog: ${error.message}`);
    process.exit(1);
  }
}

module.exports = { parseEntries, sortEntries, renderInline, toPlainText, seriesFor, build };
