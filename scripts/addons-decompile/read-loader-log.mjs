#!/usr/bin/env node
// Read a DataCtrlLink.log and report what happened to each addon.
//
//   node scripts/addons-decompile/read-loader-log.mjs <log> [--since ISO] [--json]
//
// Streams the file: the loader log is routinely tens of megabytes.
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import path from 'node:path';

const argv = process.argv.slice(2);
const file = argv.find((a) => !a.startsWith('--'));
const sinceIdx = argv.indexOf('--since');
const since = sinceIdx >= 0 ? new Date(argv[sinceIdx + 1]) : null;
const asJson = argv.includes('--json');

if (!file) {
  console.error('usage: read-loader-log.mjs <DataCtrlLink.log> [--since ISO] [--json]');
  process.exit(2);
}

// Observed shapes in DataCtrlLink.log (kept deliberately loose):
//   "... addon AuroraForge.X.ftrib loaded ..."
//   "FAILED addon <name>: <reason>"
//   "... refused <name>: <reason>"
const FILENAME = /(AuroraForge\.[A-Za-z0-9._-]+\.ftrib)/;
const OUTCOME = [
  { re: /\bFAILED addon\b/i, kind: 'failed' },
  { re: /\brefused\b/i, kind: 'refused' },
  { re: /\bnot approved\b/i, kind: 'refused' },
  { re: /\bverified\b/i, kind: 'verified' },
  { re: /\bloaded\b/i, kind: 'loaded' },
];

const addons = new Map();

function note(name, kind, line) {
  if (!addons.has(name)) addons.set(name, { name, kinds: new Set(), lines: [] });
  const a = addons.get(name);
  a.kinds.add(kind);
  if (a.lines.length < 20) a.lines.push(line.trim());
}

const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });

for await (const line of rl) {
  if (since) {
    // Timestamps are not guaranteed; only filter lines that start with one we can parse.
    const m = line.match(/^\[?(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2})/);
    if (m) {
      const t = new Date(m[1].replace(' ', 'T'));
      if (!Number.isNaN(t.getTime()) && t < since) continue;
    }
  }
  const name = line.match(FILENAME);
  if (!name) continue;
  const hit = OUTCOME.find((o) => o.re.test(line));
  note(name[1], hit ? hit.kind : 'mention', line);
}

const rows = [...addons.values()]
  .map((a) => ({ name: a.name, outcome: [...a.kinds].join(','), examples: a.lines.slice(0, 3) }))
  .sort((x, y) => x.name.localeCompare(y.name));

if (asJson) {
  console.log(JSON.stringify({ file: path.resolve(file), since: since?.toISOString() ?? null, addons: rows }, null, 2));
} else if (rows.length === 0) {
  console.log('no addon lines found');
} else {
  for (const r of rows) console.log(`${r.outcome.padEnd(24)} ${r.name}`);
  console.log(`\n${rows.length} addon name(s)`);
}
