'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { triageReport, patterns } = require('../src/triage');

function report(overrides = {}) {
  return {
    summary: '',
    tool: '',
    build: '',
    gameVersion: '',
    steps: '',
    actual: '',
    expected: '',
    failureMode: '',
    extra: '',
    ...overrides
  };
}

test('each known failure pattern is reachable from report text', () => {
  const samples = {
    'verification-discord-role': { actual: 'Access gate says verification failed, Discord role not found' },
    'unsupported-game-version': { actual: 'Unsupported game version after the WWE update' },
    'cak-load-failed': { actual: 'Failed to load: registered 0 CAKs' },
    'texture-scene-revert': { actual: 'Textures revert to default after a scene change' },
    'match-load-crash': { actual: 'Crash when loading into a match' },
    'bakeme-layout': { actual: 'BakeMe wrote the wrong folder structure' },
    'oodle-compression': { actual: 'Oodle decompression error' },
    'custom-music': { actual: 'Custom music does not play, no sound' }
  };
  assert.equal(Object.keys(samples).length, patterns.length, 'every pattern has a sample');
  for (const [id, fields] of Object.entries(samples)) {
    const result = triageReport(report(fields));
    assert.ok(result.matches.some((match) => match.id === id), `expected ${id}, got ${result.matches.map((m) => m.id).join(',')}`);
  }
});

test('an unmatched report stays at the floor confidence and needs review', () => {
  const result = triageReport(report({ summary: 'The window opens at the wrong size on my second monitor' }));
  assert.equal(result.matches.length, 0);
  assert.equal(result.canSuggestFix, false);
  assert.equal(result.confidence, 0.15);
  assert.equal(result.needsOwnerReview, true);
  assert.match(result.summary, /no known auroraforge failure pattern/i);
});

test('confidence rises with pattern matches and screenshot hints, and is capped', () => {
  const one = triageReport(report({ actual: 'Custom music has no sound' }));
  const two = triageReport(report({ actual: 'Custom music has no sound and Oodle decompression fails' }));
  assert.ok(two.confidence > one.confidence);

  const hinted = triageReport(report({ actual: 'Custom music has no sound' }), ['C:/shots/error-dialog.png']);
  assert.ok(hinted.confidence > one.confidence);
  assert.ok(hinted.screenshotHints.length >= 1);
  assert.ok(two.confidence <= 0.92);
});

test('triage is deterministic and returns no executable action', () => {
  const sample = report({ actual: 'Failed to load: validated archives failed', tool: 'Secure DataCtrlLink' });
  const first = triageReport(sample);
  const second = triageReport(sample);
  assert.deepEqual(first, second);
  assert.equal(typeof first.summary, 'string');
  for (const match of first.matches) {
    assert.equal(typeof match.note, 'string');
    assert.equal(typeof match.candidateFix, 'string');
  }
});

test('the bot source contains no AI service integration', () => {
  const srcDir = path.join(__dirname, '..', 'src');
  const forbidden = [/openai/i, /anthropic/i, /api\.openai/i, /gpt-[0-9]/i];
  for (const file of fs.readdirSync(srcDir)) {
    const text = fs.readFileSync(path.join(srcDir, file), 'utf8');
    for (const pattern of forbidden) {
      assert.equal(pattern.test(text), false, `${file} matches ${pattern}`);
    }
  }
  const triage = require('../src/triage');
  assert.equal(Object.keys(triage).sort().join(','), 'analyzeScreenshotNames,patterns,reportText,triageReport');
});
