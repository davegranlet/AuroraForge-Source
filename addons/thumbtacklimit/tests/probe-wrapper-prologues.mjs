#!/usr/bin/env node
// Verify the four wrapper prologue fingerprints the plugin uses before hooking.
//   node addons/thumbtacklimit/tests/probe-wrapper-prologues.mjs "<exe>"
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { verify, parseRva } = require('../../../animation/tools/verify-pe-signature-rvas.js');

const exe = process.argv[2] || 'C:/SteamLibrary/steamapps/common/WWE 2K26/WWE2K26_x64.exe';

const SITES = [
  ['wrapper-validator', '0x0279D4B0', '40534883EC5080791901488BD9751648'],
  ['wrapper-create', '0x027B1690', '48895C241848896C2420565741564881'],
  ['wrapper-bind', '0x027B2A70', '40555356415748' + '8D6C24C14881EC8800'],
  ['wrapper-update', '0x027B7AA0', '48895C24205556574883EC70488B058D'],
];

const checks = SITES.map(([name, rva, hex]) => ({
  name,
  rva: parseRva(rva, name),
  expected: Buffer.from(hex, 'hex'),
}));

const result = verify(exe, checks);
for (const c of result.checks) {
  console.log(`${c.pass ? 'MATCH' : 'DRIFT'}  ${c.name.padEnd(18)} rva=${c.rva}`);
  if (!c.pass) console.log(`       expected ${c.expectedHex}\n       actual   ${c.actualHex}`);
}
console.log(`\n${result.checks.filter((c) => c.pass).length}/4 wrapper prologues match`);
process.exit(result.pass ? 0 : 1);
