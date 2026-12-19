'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createAnnouncer, selectNewEntries, announcementText, announcementEmbed } = require('../src/announcer');

const FEED = {
  schema: 'auroraforge-changelog-v1',
  entries: [
    { version: '2.2.11', date: '2026-11-10', series: '2-Series', summary: 'Startup fix', highlights: ['Updater cannot crash the app'] },
    { version: '2.2.10', date: '2026-11-10', series: '2-Series', summary: 'Texture fix', highlights: ['Real DDS header'] },
    { version: '2.2.9', date: '2026-11-10', series: '2-Series', summary: 'Path fix', highlights: [] }
  ]
};

function stateDir(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-announcer-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('unseen versions are selected oldest first', () => {
  const selected = selectNewEntries(FEED, ['2.2.9']);
  assert.deepEqual(selected.map((entry) => entry.version), ['2.2.10', '2.2.11']);
});

test('the first run records the backlog without posting it', async (t) => {
  const root = stateDir(t);
  const posted = [];
  const announcer = createAnnouncer({
    statePath: path.join(root, 'announced.json'),
    fetchFeed: async () => FEED,
    post: async (entry) => { posted.push(entry.version); },
    log: () => {}
  });
  const result = await announcer.poll();
  assert.equal(result.reason, 'seeded');
  assert.equal(posted.length, 0, 'a fresh bot must not dump the backlog');
  const state = JSON.parse(fs.readFileSync(path.join(root, 'announced.json'), 'utf8'));
  assert.deepEqual(state.announced.slice().sort(), ['2.2.10', '2.2.11', '2.2.9']);
});

test('only a genuinely new version is announced, once', async (t) => {
  const root = stateDir(t);
  const statePath = path.join(root, 'announced.json');
  const posted = [];
  const make = (feed) => createAnnouncer({
    statePath,
    fetchFeed: async () => feed,
    post: async (entry) => { posted.push(entry.version); },
    log: () => {}
  });

  await make(FEED).poll();
  assert.equal(posted.length, 0);

  const next = { entries: [{ version: '2.2.12', date: '2026-11-11', series: '2-Series', summary: 'Next', highlights: [] }, ...FEED.entries] };
  await make(next).poll();
  assert.deepEqual(posted, ['2.2.12']);

  await make(next).poll();
  assert.deepEqual(posted, ['2.2.12'], 'no repeat on the next poll');
});

test('a backlog is announced in release order', async (t) => {
  const root = stateDir(t);
  const posted = [];
  fs.writeFileSync(path.join(root, 'announced.json'), JSON.stringify({ announced: ['2.2.9'] }), 'utf8');
  const announcer = createAnnouncer({
    statePath: path.join(root, 'announced.json'),
    fetchFeed: async () => FEED,
    post: async (entry) => { posted.push(entry.version); },
    log: () => {}
  });
  await announcer.poll();
  assert.deepEqual(posted, ['2.2.10', '2.2.11']);
});

test('a feed failure is reported and nothing is recorded', async (t) => {
  const root = stateDir(t);
  const announcer = createAnnouncer({
    statePath: path.join(root, 'announced.json'),
    fetchFeed: async () => { throw new Error('offline'); },
    post: async () => {},
    log: () => {}
  });
  const result = await announcer.poll();
  assert.equal(result.reason, 'failed');
  assert.match(result.error, /offline/);
  assert.equal(fs.existsSync(path.join(root, 'announced.json')), false);
});

test('a failing post does not record the version, so it retries next time', async (t) => {
  const root = stateDir(t);
  const statePath = path.join(root, 'announced.json');
  fs.writeFileSync(statePath, JSON.stringify({ announced: ['2.2.9', '2.2.10'] }), 'utf8');
  let attempts = 0;
  const announcer = createAnnouncer({
    statePath,
    fetchFeed: async () => FEED,
    post: async () => { attempts += 1; throw new Error('discord down'); },
    log: () => {}
  });
  const result = await announcer.poll();
  assert.equal(result.reason, 'failed');
  assert.equal(attempts, 1);
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  assert.equal(state.announced.includes('2.2.11'), false, 'unposted version stays pending');
});

test('the announcement text names the version and links the download', () => {
  const text = announcementText(FEED.entries[0]);
  assert.match(text, /2\.2\.11/);
  assert.match(text, /downloads\/2-series\/windows/);
  assert.match(text, /Updater cannot crash the app/);
});

test('the embed carries series, date and truncated highlights', () => {
  const embed = announcementEmbed({ version: '2.2.12', date: '2026-11-11', series: '3-Series', summary: 'x', highlights: ['a'.repeat(2000)] });
  assert.equal(embed.title, 'AuroraForge NT100 2.2.12');
  assert.equal(embed.fields.find((field) => field.name === 'Series').value, '3-Series');
  assert.ok(embed.fields.find((field) => field.name === 'What changed').value.length <= 1024);
});
