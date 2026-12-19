'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSeries, channelForSeries, seriesLabel } = require('../src/series');

test('series answers are parsed from the shapes people actually type', () => {
  for (const text of ['3', '3s', '3-Series', '3 series', 'THREE', '3series']) {
    assert.equal(parseSeries(text), '3', text);
  }
  for (const text of ['2', '2s', '2-Series', '2 series', 'TWO', '2series']) {
    assert.equal(parseSeries(text), '2', text);
  }
  for (const text of ['', '   ', 'maybe', 'both', 'not sure', '2026']) {
    assert.equal(parseSeries(text), null, JSON.stringify(text));
  }
});

test('each series posts to its own channel', () => {
  const env = {
    DISCORD_REPORT_CHANNEL_ID_2SERIES: '111',
    DISCORD_REPORT_CHANNEL_ID_3SERIES: '222',
    DISCORD_REPORT_REVIEW_CHANNEL_ID: '999',
    DISCORD_REPORT_CHANNEL_ID: '888'
  };
  assert.equal(channelForSeries('2', env), '111');
  assert.equal(channelForSeries('3', env), '222');
  assert.equal(channelForSeries('', env), '999', 'unknown series falls back to the review channel');
});

test('a missing series channel falls back instead of dropping the report', () => {
  assert.equal(channelForSeries('3', { DISCORD_REPORT_REVIEW_CHANNEL_ID: '999' }), '999');
  assert.equal(channelForSeries('2', { DISCORD_REPORT_CHANNEL_ID: '888' }), '888');
  assert.equal(channelForSeries('3', {}), null);
});

test('series labels are stable for the report and the embed', () => {
  assert.equal(seriesLabel('2'), '2-Series');
  assert.equal(seriesLabel('3'), '3-Series');
  assert.equal(seriesLabel(''), 'Unspecified');
});
