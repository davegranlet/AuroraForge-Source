#!/usr/bin/env node
// Lead-only utility for inventory/addons-decompile/WORK-QUEUE.json.
// Workers never run this; they report back and the lead updates the queue.
//
//   node addons/_tools/work-queue.mjs list [--tier T1] [--status queued]
//   node addons/_tools/work-queue.mjs set <slug> <status> [owner] [--note "..."]
//   node addons/_tools/work-queue.mjs evidence <slug> <path>
//   node addons/_tools/work-queue.mjs show <slug>
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const QUEUE = path.resolve('inventory/addons-decompile/WORK-QUEUE.json');
const STATUSES = ['queued', 'analysing', 'spec-ready', 'implementing', 'verifying', 'done', 'blocked', 'declined'];

const raw = readFileSync(QUEUE, 'utf8');
const data = JSON.parse(raw);
const [cmd, ...rest] = process.argv.slice(2);

function flags(argv) {
  const out = { positional: [], note: null, tier: null, status: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--note') out.note = argv[++i];
    else if (argv[i] === '--tier') out.tier = argv[++i];
    else if (argv[i] === '--status') out.status = argv[++i];
    else out.positional.push(argv[i]);
  }
  return out;
}

function save() {
  data.updatedAt = new Date().toISOString();
  writeFileSync(QUEUE, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function find(slug) {
  const item = data.items.find((i) => i.id === slug);
  if (!item) {
    console.error(`No queue item with id "${slug}"`);
    process.exit(1);
  }
  return item;
}

const f = flags(rest);

if (cmd === 'list') {
  for (const i of data.items) {
    if (f.tier && i.tier !== f.tier) continue;
    if (f.status && i.status !== f.status) continue;
    console.log(`${i.tier}\t${i.status.padEnd(12)}\t${(i.owner ?? '-').padEnd(4)}\t${i.id}`);
  }
} else if (cmd === 'set') {
  const [slug, status, owner] = f.positional;
  if (!STATUSES.includes(status)) {
    console.error(`status must be one of ${STATUSES.join(', ')}`);
    process.exit(1);
  }
  const item = find(slug);
  item.status = status;
  if (owner !== undefined) item.owner = owner || null;
  if (f.note) item.note = f.note;
  item.updatedAt = new Date().toISOString();
  save();
  console.log(`${item.id} -> ${item.status} (${item.owner ?? 'unassigned'})`);
} else if (cmd === 'evidence') {
  const [slug, p] = f.positional;
  const item = find(slug);
  item.evidence = item.evidence ?? [];
  if (!item.evidence.includes(p)) item.evidence.push(p);
  save();
  console.log(`${item.id} evidence: ${item.evidence.join(', ')}`);
} else if (cmd === 'show') {
  console.log(JSON.stringify(find(f.positional[0]), null, 2));
} else {
  console.error('commands: list | set | evidence | show');
  process.exit(1);
}
