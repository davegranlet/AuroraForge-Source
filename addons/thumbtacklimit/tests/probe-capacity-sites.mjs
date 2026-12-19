#!/usr/bin/env node
// Verify that every capacity patch site in the installed image still holds its
// stock value. Reuses animation/tools/verify-pe-signature-rvas.js for the
// RVA -> file-offset mapping.
//
//   node addons/thumbtacklimit/tests/probe-capacity-sites.mjs "<WWE2K26_x64.exe>"
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { verify, parseRva } = require('../../../animation/tools/verify-pe-signature-rvas.js');

const exe = process.argv[2] || 'C:/SteamLibrary/steamapps/common/WWE 2K26/WWE2K26_x64.exe';

const SITES = [
  [0x18be149, 0x2000], [0x18be237, 0x2000], [0x18be325, 0x2000], [0x18c1341, 0x2000],
  [0x18be1df, 0x258000], [0x18be2cd, 0x258000], [0x18be3bb, 0x258000],
  [0x18c0c0d, 0x258000], [0x18c0c36, 0x258000],
  [0x18c0920, 0x1c20000], [0x18c0b84, 0x1c20000],
  [0x18c34f1, 0x1a0000],
];

const le = (v) => Buffer.from([v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]);

const result = verify(exe, SITES.map(([rva, stock], i) => ({
  name: `site${i}@0x${rva.toString(16)}`,
  rva: parseRva('0x' + rva.toString(16), 'rva'),
  expected: le(stock),
})));

let ok = 0;
for (let i = 0; i < SITES.length; i++) {
  const check = result.checks[i];
  const [rva, stock] = SITES[i];
  // The immediate sits a few bytes into the instruction, so scan the 12-byte
  // window rather than assuming an offset.
  const window = Buffer.from(check.actualHex, 'hex');
  const probe = verify(exe, [{ name: 'w', rva: parseRva('0x' + rva.toString(16), 'rva'), expected: Buffer.alloc(12) }]);
  const bytes = Buffer.from(probe.checks[0].actualHex, 'hex');
  const want = le(stock);
  let at = -1;
  for (let j = 0; j + 4 <= bytes.length; j++) if (bytes.subarray(j, j + 4).equals(want)) { at = j; break; }
  if (at >= 0) ok++;
  console.log(
    `${at >= 0 ? 'MATCH' : 'DRIFT'}  rva 0x${rva.toString(16)}  stock 0x${stock.toString(16)}  ` +
      (at >= 0 ? `imm at +0x${at.toString(16)}` : `window ${bytes.subarray(0, 8).toString('hex')}`)
  );
}
console.log(`\n${ok}/${SITES.length} capacity sites hold their stock value`);
process.exit(ok === SITES.length ? 0 : 1);
