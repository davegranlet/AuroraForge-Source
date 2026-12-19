'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { attirePaths, firstFree } = require('./build-2k26-attire-plan');
const { fnv1a64Utf8 } = require('./csa-2k26-id');

test('attire path plan maps the six traced paths to their named fields', () => {
  const paths = attirePaths('Sample', 14000, 2);
  assert.deepEqual(Object.values(paths), [
    'characters/sample_a2', 'characters/sample_a2/14000_alt_attire',
    'characters/sample_a2/14000_alt_attire/basemodel/basemodel.mcd',
    'characters/sample_a2/14000_alt_attire/basemodel/basemodel.mtls',
    'characters/sample_a2/14000_alt_attire/14000_attire.mcd',
    'characters/sample_a2/14000_alt_attire/14000_attire.mtls',
  ]);
  // Standard independent FNV-1a test vector for the shared hash primitive.
  assert.equal(fnv1a64Utf8('hello'), 0xa430d84680aabd0bn);
  for (const invalid of ['../escape', 'C:\\folder', 'two/folders', 'name ', 'é']) assert.throws(() => attirePaths(invalid, 100, 1));
});

test('attire allocation skips occupied links and fails on exhausted u32 space', () => {
  assert.equal(firstFree(10401053, new Set([10401053,10401054])),10401055);
  assert.equal(firstFree(0xffffffff, new Set()),0xffffffff);
  assert.throws(() => firstFree(0xffffffff,new Set([0xffffffff])),/No free/);
});
