'use strict';
// Compile OpenCode session exports into an encyclopaedic base.
//
//   node tools/scratch/build-conversation-encyclopedia.js "D:\cleanroom-addon-queue-handoff.json" [more.json ...]
//
// Default output: docs/private/aug26/encyclopedia/  (private, gitignored)
//
// Every message is preserved in raw/messages.jsonl; every tool call in raw/tools.jsonl.
// The markdown volumes are indexes over that raw data, so nothing is lost by summarising.

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(ROOT, 'docs', 'private', 'aug26', 'encyclopedia');

const inputs = process.argv.slice(2);
if (!inputs.length) {
  console.error('usage: node tools/scratch/build-conversation-encyclopedia.js <export.json> [more.json ...]');
  process.exit(2);
}

const NY = (ms) => new Date(ms).toLocaleString('en-CA', { timeZone: 'America/New_York', hour12: false });

// Two export generations exist:
//   newer: { type: 'user'|'assistant', text, content:[parts], time }
//   older: { info: { role, time }, parts: [parts] }
function partsOf(message) {
  if (Array.isArray(message.content)) return message.content;
  if (Array.isArray(message.parts)) return message.parts;
  return [];
}

function typeOf(message) {
  if (message.type) return message.type;
  if (message.info && message.info.role) return message.info.role;
  return 'unknown';
}

function timeOf(message) {
  if (message.time && (message.time.created || message.time.completed)) return message.time.created || message.time.completed;
  if (message.info && message.info.time) return message.info.time.created || message.info.time.completed || 0;
  if (message.time) return Number(message.time) || 0;
  return 0;
}

function textOf(message) {
  if (typeof message.text === 'string' && message.text.trim()) return message.text;
  if (typeof message.summary === 'string' && message.summary.trim()) return message.summary;
  return partsOf(message)
    .filter((part) => part && part.type === 'text' && part.text)
    // The harness interleaves "Called the Read tool with …" narration into text parts;
    // it is not something the owner typed.
    .filter((part) => !/^Called the .* tool with the following input/.test(part.text.trim()))
    .map((part) => part.text).join('\n').trim();
}

function toolsOf(message) {
  return partsOf(message).filter((part) => part && part.type === 'tool').map((part) => ({
    name: (typeof part.tool === 'string' && part.tool) || (part.tool && part.tool.name) || part.name || '',
    status: (part.state && part.state.status) || part.status || '',
    input: (part.state && part.state.input) || part.input || {},
    output: JSON.stringify((part.state && (part.state.output || part.state.content)) || part.output || '').slice(0, 4000)
  }));
}

console.log('reading exports...');
const sessionsById = new Map();
for (const input of inputs) {
  const raw = JSON.parse(fs.readFileSync(input, 'utf8'));
  const info = raw.info || {};
  const messages = raw.messages || [];
  const candidate = {
    file: path.resolve(input),
    id: info.id || path.basename(input),
    title: info.title || '',
    agent: info.agent || '',
    model: info.model ? `${info.model.providerID}/${info.model.id}${info.model.variant ? '#' + info.model.variant : ''}` : '',
    cost: Number(info.cost) || 0,
    tokens: info.tokens || {},
    created: (info.time && info.time.created) || 0,
    updated: (info.time && info.time.updated) || 0,
    messages
  };
  // The same session is exported more than once (Downloads + Desktop). Keep the richest copy.
  const existing = sessionsById.get(candidate.id);
  if (!existing || messages.length > existing.messages.length) sessionsById.set(candidate.id, candidate);
}
const sessions = [...sessionsById.values()].sort((a, b) => a.created - b.created);
console.log(`  ${inputs.length} files -> ${sessions.length} distinct sessions`);

fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.join(OUT, 'raw'), { recursive: true });

// --- normalise -------------------------------------------------------------
const records = [];
const toolRecords = [];
const perSession = [];

for (const session of sessions) {
  const counts = { user: 0, assistant: 0, system: 0, synthetic: 0, idle: 0, compaction: 0 };
  const toolsByName = {};
  let firstUser = '';
  let lastTime = 0;

  for (const message of session.messages) {
    const type = typeOf(message);
    if (counts[type] !== undefined) counts[type] += 1;
    const created = timeOf(message);
    if (created) lastTime = Math.max(lastTime, created);
    const text = type === 'compaction' ? (message.summary || '') : textOf(message);

    if (type === 'user' && !firstUser) firstUser = text;

    records.push({
      session: session.id,
      sessionTitle: session.title,
      type,
      at: created,
      atLocal: created ? NY(created) : '',
      text,
      chars: text.length
    });

    if (type === 'assistant') {
      for (const tool of toolsOf(message)) {
        toolsByName[tool.name] = (toolsByName[tool.name] || 0) + 1;
        toolRecords.push({
          session: session.id,
          at: created,
          atLocal: created ? NY(created) : '',
          name: tool.name,
          status: tool.status,
          input: tool.input,
          output: tool.output
        });
      }
    }
  }

  perSession.push({ ...session, counts, toolsByName, firstUser, lastTime, messageCount: session.messages.length });
}

fs.writeFileSync(path.join(OUT, 'raw', 'messages.jsonl'), records.map((record) => JSON.stringify(record)).join('\n') + '\n', 'utf8');
fs.writeFileSync(path.join(OUT, 'raw', 'tools.jsonl'), toolRecords.map((record) => JSON.stringify(record)).join('\n') + '\n', 'utf8');
fs.writeFileSync(path.join(OUT, 'raw', 'sessions.json'), JSON.stringify(perSession.map((s) => ({
  id: s.id, title: s.title, agent: s.agent, model: s.model, cost: s.cost, tokens: s.tokens,
  createdLocal: s.created ? NY(s.created) : '', updatedLocal: s.updated ? NY(s.updated) : '',
  counts: s.counts, toolsByName: s.toolsByName, file: s.file
})), null, 1) + '\n', 'utf8');

const users = records.filter((record) => record.type === 'user');
const compactions = records.filter((record) => record.type === 'compaction');
const synthetics = records.filter((record) => record.type === 'synthetic');
const assistants = records.filter((record) => record.type === 'assistant');

// --- volumes ---------------------------------------------------------------
const write = (name, lines) => fs.writeFileSync(path.join(OUT, name), `${lines.join('\n')}\n`, 'utf8');
const esc = (value) => String(value).replace(/\|/g, '\\|');

// 00 — index
{
  const lines = [];
  lines.push('# Conversation encyclopaedia — index', '');
  lines.push('Generated from OpenCode session exports. Every message and every tool call is preserved in `raw/`;');
  lines.push('the numbered volumes are indexes over that raw data, so nothing depends on a summary being complete.', '');
  lines.push('## Sources', '', '| Session | Title | Started | Messages | Cost | Input | Output | Cache read |', '|---|---|---|---:|---:|---:|---:|---:|');
  let totalCost = 0;
  for (const session of perSession) {
    totalCost += session.cost;
    const tokens = session.tokens || {};
    lines.push(`| \`${session.id}\` | ${esc(session.title)} | ${session.created ? NY(session.created) : ''} | ${session.messageCount} | $${session.cost.toFixed(2)} | ${tokens.input || 0} | ${tokens.output || 0} | ${(tokens.cache && tokens.cache.read) || 0} |`);
  }
  lines.push(`| **total** | | | **${records.length}** | **$${totalCost.toFixed(2)}** | | | |`, '');
  lines.push('## Volumes', '');
  lines.push('| File | What it holds |');
  lines.push('|---|---|');
  lines.push('| `01-PROJECT.md` | What the project is, and the standing rules as they appear in the transcripts |');
  lines.push('| `02-TIMELINE.md` | Session-by-session timeline with counts and costs |');
  lines.push('| `03-USER-REQUESTS.md` | Every owner message, verbatim and numbered |');
  lines.push('| `04-COMPACTIONS.md` | The summaries written when context was compacted |');
  lines.push('| `05-DECISIONS.md` | Decisions, approvals and refusals extracted from the owner messages |');
  lines.push('| `06-DEFECTS.md` | Defect reports and the fixes they led to |');
  lines.push('| `07-COMMANDS.md` | Every tool call, grouped by tool |');
  lines.push('| `08-FILES.md` | Every path touched by a write or edit call |');
  lines.push('| `09-NUMBERS.md` | Versions, hashes, sizes and costs |');
  lines.push('| `10-GLOSSARY.md` | Domain terms with the context they first appear in |');
  lines.push('| `11-ASSISTANT-OUTPUT.md` | All assistant text, per session |');
  lines.push('| `raw/messages.jsonl` | One record per message: session, type, timestamp, full text |');
  lines.push('| `raw/tools.jsonl` | One record per tool call: name, status, input, output head |');
  lines.push('| `raw/sessions.json` | Session metadata, counts and cost |');
  write('00-INDEX.md', lines);
}

// 01 — project
{
  const lines = [];
  lines.push('# The project, as the transcripts describe it', '');
  lines.push('## Opening message of the earliest session', '');
  const earliest = perSession[0];
  lines.push('```');
  lines.push(String(earliest.firstUser || '').slice(0, 4000));
  lines.push('```', '');
  lines.push('## Standing rules quoted by the owner', '');
  const ruleLines = users.filter((record) => /rule|AGENTS\.md|GATE|Next step \(owner\)/i.test(record.text)).slice(0, 40);
  for (const record of ruleLines) {
    const first = String(record.text).replace(/\s+/g, ' ').slice(0, 400);
    lines.push(`- **${record.atLocal}** — ${first}`);
  }
  lines.push('', '## What the owner says the product is', '');
  const productLines = users.filter((record) => /aurora|loader|cak|mod|editor|animation|audio/i.test(record.text)).slice(0, 40);
  for (const record of productLines) {
    const first = String(record.text).replace(/\s+/g, ' ').slice(0, 400);
    lines.push(`- **${record.atLocal}** — ${first}`);
  }
  write('01-PROJECT.md', lines);
}

// 02 — timeline
{
  const lines = [];
  lines.push('# Timeline', '');
  for (const session of perSession) {
    lines.push(`## ${session.title} — ${session.created ? NY(session.created) : 'unknown'}`, '');
    lines.push(`- id \`${session.id}\` · agent ${session.agent || 'n/a'} · model ${session.model || 'n/a'}`);
    lines.push(`- messages: ${Object.entries(session.counts).map(([key, value]) => `${key} ${value}`).join(', ')}`);
    lines.push(`- cost $${session.cost.toFixed(2)} · tokens in ${(session.tokens || {}).input || 0}, out ${(session.tokens || {}).output || 0}`);
    lines.push(`- tools: ${Object.entries(session.toolsByName).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([key, value]) => `${key} ${value}`).join(', ') || 'none'}`, '');
    const ownerTurns = users.filter((record) => record.session === session.id);
    lines.push(`- owner messages in this session: ${ownerTurns.length}`);
    for (const record of ownerTurns.slice(0, 12)) {
      lines.push(`  - ${record.atLocal} — ${String(record.text).replace(/\s+/g, ' ').slice(0, 160)}`);
    }
    lines.push('');
  }
  write('02-TIMELINE.md', lines);
}

// 03 — user requests
{
  const lines = [];
  lines.push('# Every owner message, verbatim', '');
  lines.push(`${users.length} messages. Nothing is paraphrased here.`, '');
  users.forEach((record, index) => {
    lines.push(`## ${index + 1}. ${record.atLocal} — \`${record.session}\``, '');
    lines.push('```text');
    lines.push(String(record.text).slice(0, 6000));
    lines.push('```', '');
  });
  write('03-USER-REQUESTS.md', lines);
}

// 04 — compactions
{
  const lines = [];
  lines.push('# Compaction summaries', '');
  lines.push('Written by the harness when earlier turns were compressed. This is the only form in which pre-compaction context');
  lines.push('survives, so it is reproduced in full.', '');
  compactions.forEach((record, index) => {
    lines.push(`## ${index + 1}. ${record.atLocal} — \`${record.session}\``, '');
    lines.push(String(record.text).slice(0, 60000), '');
  });
  write('04-COMPACTIONS.md', lines);
}

// 05 — decisions
{
  const lines = [];
  lines.push('# Decisions, approvals and refusals', '');
  lines.push('Extracted by keyword from owner messages: closed, decided, final, do not, never, yes, no, approved, ship it.', '');
  const pattern = /\b(closed?|decided?|final|never|do not|don't|stop|approved?|ship it|yes|no|commit|delete|archive|retire)\b/i;
  const hits = users.filter((record) => pattern.test(record.text));
  for (const record of hits) {
    lines.push(`- **${record.atLocal}** — ${String(record.text).replace(/\s+/g, ' ').slice(0, 600)}`);
  }
  write('05-DECISIONS.md', lines);
}

// 06 — defects
{
  const lines = [];
  lines.push('# Defects reported and fixed', '');
  const bugPattern = /\b(bug|broken|break|fail|failed|error|crash|not playing|doesn't work|does not work|no longer works|wrong|regression|read only|readonly)\b/i;
  const reports = users.filter((record) => bugPattern.test(record.text));
  lines.push(`## Owner reports (${reports.length})`, '');
  for (const record of reports) {
    lines.push(`- **${record.atLocal}** — ${String(record.text).replace(/\s+/g, ' ').slice(0, 700)}`);
  }
  lines.push('', '## Fix statements by the assistant', '');
  const fixes = assistants.filter((record) => /\b(fixed|root cause|cause was|now (saves|works|passes)|verified|commit)\b/i.test(record.text)).slice(0, 120);
  for (const record of fixes) {
    lines.push(`- **${record.atLocal}** — ${String(record.text).replace(/\s+/g, ' ').slice(0, 400)}`);
  }
  write('06-DEFECTS.md', lines);
}

// 07 — commands
{
  const lines = [];
  lines.push('# Every tool call, grouped by tool', '');
  const byTool = new Map();
  for (const tool of toolRecords) {
    if (!byTool.has(tool.name)) byTool.set(tool.name, []);
    byTool.get(tool.name).push(tool);
  }
  lines.push('| Tool | Calls |', '|---|---:|');
  for (const [name, list] of [...byTool.entries()].sort((a, b) => b[1].length - a[1].length)) {
    lines.push(`| \`${name}\` | ${list.length} |`);
  }
  lines.push('');
  for (const [name, list] of [...byTool.entries()].sort((a, b) => b[1].length - a[1].length)) {
    lines.push(`## ${name} — ${list.length} calls`, '');
    for (const tool of list.slice(0, 400)) {
      const target = tool.input.command || tool.input.path || tool.input.filePath || tool.input.url || tool.input.query || '';
      lines.push(`- ${tool.atLocal} · ${tool.status} · \`${String(target).replace(/\s+/g, ' ').slice(0, 220)}\``);
    }
    if (list.length > 400) lines.push(`- … ${list.length - 400} more (see \`raw/tools.jsonl\`)`);
    lines.push('');
  }
  write('07-COMMANDS.md', lines);
}

// 08 — files
{
  const lines = [];
  const touched = new Map();
  for (const tool of toolRecords) {
    const target = tool.input.path || tool.input.filePath || tool.input.file_path;
    if (!target) continue;
    if (!/^(write|edit|patch|create|delete|move)/i.test(tool.name)) continue;
    if (!touched.has(target)) touched.set(target, { count: 0, first: tool.atLocal, last: tool.atLocal });
    const entry = touched.get(target);
    entry.count += 1;
    entry.last = tool.atLocal;
  }
  lines.push('# Files written or edited', '');
  lines.push(`${touched.size} distinct paths.`, '');
  lines.push('| Path | Writes | First | Last |', '|---|---:|---|---|');
  for (const [target, entry] of [...touched.entries()].sort((a, b) => b[1].count - a[1].count)) {
    lines.push(`| \`${esc(target)}\` | ${entry.count} | ${entry.first} | ${entry.last} |`);
  }
  write('08-FILES.md', lines);
}

// 09 — numbers
{
  const lines = [];
  lines.push('# Numbers worth keeping', '');
  const hashes = new Set();
  const versions = new Set();
  const sizes = new Set();
  for (const record of records.concat(toolRecords.map((tool) => ({ text: JSON.stringify(tool.input) + tool.output })))) {
    const text = String(record.text || '');
    for (const match of text.matchAll(/\b[0-9a-f]{64}\b/g)) hashes.add(match[0]);
    for (const match of text.matchAll(/\b\d+\.\d+\.\d+\b/g)) versions.add(match[0]);
    for (const match of text.matchAll(/\b\d[\d,]{6,}\s*(?:bytes|B)\b/g)) sizes.add(match[0]);
  }
  lines.push('## SHA-256 hashes seen', '', ...[...hashes].slice(0, 200).map((hash) => `- \`${hash}\``), '');
  lines.push('## Version strings seen', '', ...[...versions].sort().map((version) => `- ${version}`), '');
  lines.push('## Byte sizes quoted', '', ...[...sizes].slice(0, 200).map((size) => `- ${size}`), '');
  write('09-NUMBERS.md', lines);
}

// 10 — glossary
{
  const lines = [];
  lines.push('# Glossary', '');
  const terms = ['CAK', 'JSFB', 'CLIPS', 'ADefs', 'SDB', 'PCK', 'WEM', 'PKFX', 'MusicList', 'manifest.json',
    'Secure DataCtrlLink', 'loader', 'BakeMe', 'ModsGoHere', 'Tribute', 'dolph-ziggler', 'victory-6100',
    'thumbtack', 'Wwise', 'Oodle', 'overlay', 'pyro', 'Stable', 'Development'];
  for (const term of terms) {
    const hit = users.find((record) => new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(record.text));
    lines.push(`## ${term}`, '');
    if (hit) lines.push(`First owner mention: **${hit.atLocal}** — ${String(hit.text).replace(/\s+/g, ' ').slice(0, 400)}`);
    else lines.push('No owner mention found in these exports; the term appears only in assistant output.');
    lines.push('');
  }
  write('10-GLOSSARY.md', lines);
}

// 11 — assistant output
{
  const lines = [];
  lines.push('# All assistant text, per session', '');
  for (const session of perSession) {
    lines.push(`## ${session.title} — ${session.created ? NY(session.created) : ''}`, '');
    const messages = assistants.filter((record) => record.session === session.id && record.text.trim());
    for (const record of messages) {
      lines.push(`### ${record.atLocal}`, '', String(record.text).slice(0, 8000), '');
    }
  }
  write('11-ASSISTANT-OUTPUT.md', lines);
}

const totalCost = perSession.reduce((sum, session) => sum + session.cost, 0);
console.log(`sessions ${perSession.length} · messages ${records.length} · owner ${users.length} · compactions ${compactions.length} · tool calls ${toolRecords.length}`);
console.log(`cost $${totalCost.toFixed(2)}`);
for (const name of fs.readdirSync(OUT)) {
  const full = path.join(OUT, name);
  if (fs.statSync(full).isFile()) console.log(`  ${name}  ${(fs.statSync(full).size / 1024).toFixed(0)} KB`);
  else console.log(`  ${name}/  ${fs.readdirSync(full).length} files`);
}
