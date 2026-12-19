'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const reference = require('./props-match-reference-v116');

test('v116 match reference provides 32 numeric labels and seven PropsSet names', () => {
  assert.equal(reference.MATCH_OPTIONS_V116.length, 32);
  assert.equal(Object.keys(reference.PROPS_SET_BY_HASH).length, 7);
  assert.equal(reference.MATCH_OPTIONS[28].join(' / '), 'LADDER / ONE ON ONE');
  assert.equal(reference.MATCH_OPTIONS[152].join(' / '), 'MOTION MAYHEM / ONE ON ONE');
  assert.equal(reference.PROPS_SET_BY_HASH['0x2EC142FA35D799B2'], 'PropsSet_Gameplay_PartyMode.jsfb');
  assert.equal(reference.sourceHashes.propsPositions, '4F7387CD2C30B7882480B430FC8E5419D0074E0F175ABAC8D9BB20EC07856B12');
});

test('v116 annotation adds reference hints without replacing numeric IDs or hashes', () => {
  const [known, unknown] = reference.annotateMatchRows([
    { rowIndex: 0, matchId: 152, propsSetHash: '0x2EC142FA35D799B2' },
    { rowIndex: 1, matchId: 255, propsSetHash: '0x0000000000000000' }
  ]);
  assert.deepEqual(known, {
    rowIndex: 0,
    matchId: 152,
    propsSetHash: '0x2EC142FA35D799B2',
    v116MatchOption: 'MOTION MAYHEM / ONE ON ONE',
    v116PropsSetName: 'PropsSet_Gameplay_PartyMode.jsfb'
  });
  assert.equal(unknown.matchId, 255);
  assert.equal(unknown.v116MatchOption, null);
  assert.equal(unknown.v116PropsSetName, null);
});
