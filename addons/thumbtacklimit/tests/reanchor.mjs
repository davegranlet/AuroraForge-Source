#!/usr/bin/env node
// Re-anchor evidence for build 0x6AD18546.
// Thin driver over the existing animation/tools/verify-pe-signature-rvas.js so the
// RVA->offset mapping and byte comparison come from the repo tool, not a new parser.
//
//   node addons/thumbtacklimit/tests/reanchor.mjs "<WWE2K26_x64.exe>"
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const { verify, parseHex, parseRva } = require('../../../animation/tools/verify-pe-signature-rvas.js');

const exe = process.argv[2] || 'C:/SteamLibrary/steamapps/common/WWE 2K26/WWE2K26_x64.exe';

// Candidate RVAs found by animation/tools/find-pe-byte-signature.js on the 2026-10-28 image.
const CANDIDATES = [
  ['wrapper-validator', '0x279D4B0', '40 53 48 83 EC 50 80 79 19 01 48 8B D9 75 16 48 8B 49 10 48 85 C9 74 2A'],
  ['wrapper-create', '0x27B1690', '48 89 5C 24 18 48 89 6C 24 20 56 57 41 56 48 81 EC B0 00 00 00'],
  ['wrapper-bind', '0x27B2A70', '40 55 53 56 41 57 48 8D 6C 24 C1 48 81 EC 88 00 00 00'],
  ['wrapper-update', '0x27B7AA0', '48 89 5C 24 20 55 56 57 48 83 EC 70'],
];

const checks = CANDIDATES.map(([name, rva, hex]) => ({
  name,
  rva: parseRva(rva, `${name} RVA`),
  expected: parseHex(hex, `${name} signature`),
}));

const result = verify(exe, checks);
for (const c of result.checks) {
  console.log(`${c.pass ? 'MATCH' : 'MISS '}  ${c.name.padEnd(20)} rva=${c.rva} file=${c.fileOffset}`);
  if (!c.pass) console.log(`        actual ${c.actualHex}`);
}

// Read-only probes: print the bytes at candidate slots so the new values can be recorded.
const probes = [
  ['locator-candidate', '0x26E78C0', 16],
  ['pointer-slot-old', '0x404BCC8', 8],
  ['pointer-slot-shifted', '0x404C0E8', 8],
  ['global-mgr-old', '0x4A47040', 8],
  ['global-mgr-shifted', '0x4A47460', 8],
  ['vtable-target', '0x1A595C0', 32],
  ['vtable-old-0x18BE0B0', '0x18BE0B0', 32],
  ['vtable-shift-0x18BE4D0', '0x18BE4D0', 32],
  ['mgr-global-from-locator', '0x4A4E0B0', 8],
].map(([name, rva, len]) => ({ name, rva: parseRva(rva, name), expected: Buffer.alloc(len) }));
const probed = verify(exe, probes);
console.log('\nprobes (expected = zeros; actualHex is the read):');
for (const p of probed.checks) console.log(`  ${p.name.padEnd(22)} rva=${p.rva} actual=${p.actualHex}`);

console.log(`\nprologue verification: ${result.pass ? 'PASS' : 'FAIL'}`);
process.exit(result.pass ? 0 : 1);
