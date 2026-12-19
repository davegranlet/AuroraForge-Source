'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseBk2Hash } = require('./gfx-bk2-hash');

test('GFX BK2 hash input converts Tribute-compatible decimal values to uint64 hex bytes', () => {
  assert.equal(parseBk2Hash('0'), '0000000000000000');
  assert.equal(parseBk2Hash('12345678901234567890'), 'ab54a98ceb1f0ad2');
  assert.equal(parseBk2Hash('18446744073709551615'), 'ffffffffffffffff');
});

test('GFX BK2 hash input accepts explicit hexadecimal and rejects ambiguous or out-of-range input', () => {
  assert.equal(parseBk2Hash('0x0123456789ABCDEF'), '0123456789abcdef');
  assert.throws(() => parseBk2Hash('0123456789ABCDEF'), /decimal number or 0x-prefixed hexadecimal/);
  assert.throws(() => parseBk2Hash('18446744073709551616'), /unsigned 64-bit/);
  assert.throws(() => parseBk2Hash('-1'), /decimal number or 0x-prefixed hexadecimal/);
  assert.throws(() => parseBk2Hash(''), /Enter a BK2 hash/);
});
