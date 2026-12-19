'use strict';
// One-off: digest a 96 MB session export into compact, reviewable artifacts.
// Usage: node scripts/repo-knowledge/parse-session-export.js <export.json> <outDir>
const fs = require('fs');
const path = require('path');

const input = process.argv[2];
const outDir = process.argv[3];
if (!input || !outDir) {
  console.error('usage: node parse-session-export.js <export.json> <outDir>');
  process.exit(2);
}
fs.mkdirSync(outDir, { recursive: true });

const raw = fs.readFileSync(input, 'utf8');
const data = JSON.parse(raw);
const messages = data.messages || [];

const lines = (s) => String(s || '').replace(/\r/g, '').split('\n');
const clip = (s, n) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n) + '…' : t;
};
const ts = (ms) => (ms ? new Date(ms).toISOString() : '');

const users = [];
const actions = [];
const facts = {};
const hashRe = /\b[0-9a-f]{64}\b/gi;
const addHash = (h, where) => {
  const key = h.toLowerCase();
  if (!facts[key]) facts[key] = { hash: key, where: [] };
  if (facts[key].where.length < 5 && !facts[key].where.includes(where)) facts[key].where.push(where);
};

for (let i = 0; i < messages.length; i += 1) {
  const m = messages[i];
  if (m.type === 'user' || m.type === 'synthetic' || m.type === 'system') {
    const text = m.text || '';
    users.push({ index: i, time: ts(m.time && m.time.created), type: m.type, text });
    for (const h of text.match(hashRe) || []) addHash(h, `msg#${i}`);
    continue;
  }
  if (m.type === 'compaction') {
    users.push({ index: i, time: ts(m.time && m.time.created), type: 'compaction', text: m.summary || '' });
    continue;
  }
  if (m.type !== 'assistant') continue;
  const content = m.content || [];
  for (const part of content) {
    if (part.type === 'text') {
      actions.push({ index: i, time: ts(m.time && m.time.created), kind: 'text', body: clip(part.text, 300) });
      for (const h of String(part.text).match(hashRe) || []) addHash(h, `msg#${i} text`);
    } else if (part.type === 'tool') {
      const inputObj = (part.state && part.state.input) || {};
      const summary = inputObj.command || inputObj.path || inputObj.query || JSON.stringify(inputObj).slice(0, 160);
      const res = (part.state && part.state.content) || [];
      const resText = res.map((r) => r.text || '').join(' ');
      actions.push({
        index: i,
        time: ts(m.time && m.time.created),
        kind: 'tool',
        name: part.name,
        status: (part.state && part.state.status) || '',
        body: clip(summary, 220),
        result: clip(resText, 200),
      });
      for (const h of resText.match(hashRe) || []) addHash(h, `msg#${i} ${part.name}`);
    }
  }
}

fs.writeFileSync(
  path.join(outDir, 'user-requests.md'),
  '# User/synthetic/system messages in export order\n\n' +
    users.map((u) => `## ${u.index} · ${u.time} · ${u.type}\n\n${u.text.trim()}\n`).join('\n'),
  'utf8'
);

fs.writeFileSync(
  path.join(outDir, 'actions.md'),
  '# Assistant actions\n\n' +
    actions
      .map((a) =>
        a.kind === 'text'
          ? `## ${a.index} · ${a.time} · text\n\n${a.body}\n`
          : `## ${a.index} · ${a.time} · ${a.name} · ${a.status}\n\ncommand: ${a.body}\n\nresult: ${a.result}\n`
      )
      .join('\n'),
  'utf8'
);

const hashLines = Object.values(facts)
  .sort((a, b) => b.where.length - a.where.length)
  .map((f) => `${f.hash}  seen ${f.where.length}+  ${f.where.join(', ')}`);
fs.writeFileSync(path.join(outDir, 'hashes.md'), '# SHA-256 values mentioned\n\n' + hashLines.join('\n') + '\n', 'utf8');

const tail = messages.slice(-14).map((m) => {
  const type = m.type;
  if (type === 'assistant') {
    const parts = (m.content || []).map((p) => p.type === 'text' ? p.text : p.type === 'tool' ? `[tool ${p.name}] ${clip((p.state && p.state.input && (p.state.input.command || p.state.input.path)) || '', 160)}` : '');
    return `## ${type} ${ts(m.time && m.time.created)}\n${parts.filter(Boolean).join('\n')}`;
  }
  return `## ${type} ${ts(m.time && m.time.created)}\n${m.text || m.summary || ''}`;
});
fs.writeFileSync(path.join(outDir, 'final-state.md'), '# Last 14 messages\n\n' + tail.join('\n\n'), 'utf8');

console.log(JSON.stringify({
  messages: messages.length,
  users: users.length,
  actions: actions.length,
  hashes: Object.keys(facts).length,
  outDir,
}, null, 2));
