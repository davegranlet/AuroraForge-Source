const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_COUNT,
  MAX_COUNT,
  MAX_EMBEDS,
  FIELD_LIMIT,
  parseChangelogCount,
  buildChangelogEmbeds
} = require('../src/changelog');
const { parseCommand } = require('../src/commands');

function feedOf(count) {
  return {
    schema: 'auroraforge-changelog-v1',
    generatedAt: '2026-11-09T00:00:00.000Z',
    entries: Array.from({ length: count }, (_, index) => ({
      version: `2.2.${count - index}`,
      date: '2026-11-09',
      series: '2-Series',
      summary: `Summary ${index}`,
      highlights: [`Highlight ${index}`, 'Second bullet'],
      artifacts: ['AuroraForge-NT100-Setup-2.2.8-x64.exe']
    }))
  };
}

test('changelog count defaults to 3 and is capped at 5', () => {
  assert.equal(DEFAULT_COUNT, 3);
  assert.equal(MAX_COUNT, 5);
  assert.equal(parseChangelogCount(''), 3);
  assert.equal(parseChangelogCount(undefined), 3);
  assert.equal(parseChangelogCount('1'), 1);
  assert.equal(parseChangelogCount(' 3 '), 3);
  assert.equal(parseChangelogCount('5'), 5);
  assert.equal(parseChangelogCount('9'), 5);
  for (const text of ['abc', '3.5', '-1', '0', '3 4', '1e2']) {
    assert.equal(parseChangelogCount(text), null, text);
  }
});

test('changelog command parses valid counts and rejects junk arguments', () => {
  assert.deepEqual(parseCommand('!changelog'), { name: 'changelog', args: '', count: 3 });
  assert.deepEqual(parseCommand('!CHANGELOG 3'), { name: 'changelog', args: '3', count: 3 });
  assert.deepEqual(parseCommand('!changelog 9'), { name: 'changelog', args: '9', count: 5 });
  assert.equal(parseCommand('!changelog abc').count, null);
  assert.equal(parseCommand('!changelog 0').count, null);
  assert.equal(parseCommand('!changelogs'), null);
  assert.equal(parseCommand('!changelogger 3'), null);
});

test('one embed per entry with the version, date, series and bullet highlights', () => {
  const embeds = buildChangelogEmbeds(feedOf(3), { count: 2 });
  assert.equal(embeds.length, 2);
  assert.equal(embeds[0].title, 'AuroraForge NT100 2.2.3');
  assert.deepEqual(embeds[0].fields.slice(0, 2), [
    { name: 'Date', value: '2026-11-09', inline: true },
    { name: 'Series', value: '2-Series', inline: true }
  ]);
  const highlights = embeds[0].fields.find((field) => field.name === 'Highlights');
  assert.equal(highlights.value, '- Highlight 0\n- Second bullet');
  assert.equal(embeds[0].description, 'Summary 0');
  assert.ok(embeds[0].footer.text.includes('changelog'));
});

test('embed count defaults to three and never exceeds the Discord limit', () => {
  assert.equal(buildChangelogEmbeds(feedOf(5)).length, 3);
  assert.equal(buildChangelogEmbeds(feedOf(20), { count: 100 }).length, MAX_EMBEDS);
});

test('long highlights are truncated to the 1024-character field limit with an ellipsis', () => {
  const feed = feedOf(1);
  feed.entries[0].highlights = ['x'.repeat(3000), 'y'.repeat(3000)];
  const field = buildChangelogEmbeds(feed, { count: 1 })[0]
    .fields.find((item) => item.name === 'Highlights');
  assert.ok(field.value.length <= FIELD_LIMIT, `length ${field.value.length}`);
  assert.ok(field.value.endsWith('\u2026'));
});

test('missing or malformed feeds are refused instead of posting an empty message', () => {
  assert.throws(() => buildChangelogEmbeds(null), /no entries/);
  assert.throws(() => buildChangelogEmbeds({ entries: [] }), /no entries/);
  const embeds = buildChangelogEmbeds({ entries: [{ version: '3.0.1' }] }, { count: 1 });
  assert.equal(embeds[0].title, 'AuroraForge NT100 3.0.1');
  assert.equal(embeds[0].fields[0].value, 'unknown');
  assert.equal(embeds[0].fields[1].value, 'Unspecified');
  assert.equal(embeds[0].fields[2].value, 'No bullet highlights in the release note.');
});
