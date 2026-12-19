'use strict';

// Guards the multi-person field aliases against the measured v116 decode.
// The alias table previously had field6 and field7 swapped, so "Double title"
// wrote the MITB variant and vice versa.

const assert = require('node:assert/strict');
const test = require('node:test');
const { ALIASES } = require('./edit-2k25-entrance-entry.js');

test('entrance aliases map to the measured section-8 field semantics', () => {
  // Section 8, wrestler 1 in the v116 reference row: title=502, double=1152,
  // MITB=26008, and the file stores those at field5, field6 and field7.
  assert.equal(ALIASES.motion, 'field4', 'motion is the entrance/motion id');
  assert.equal(ALIASES['title-motion'], 'field5', 'field5 is the title entrance');
  assert.equal(ALIASES['double-title'], 'field6', 'field6 is the double-champion entrance');
  assert.equal(ALIASES['mitb-motion'], 'field7', 'field7 is the MITB entrance');
  assert.equal(ALIASES.music, 'field8', 'field8 is the music id');
  assert.equal(ALIASES.gfx, 'field9', 'field9 is the movie/GFX id');
});
