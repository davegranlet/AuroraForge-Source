'use strict';

// Reports whether the installed WWE 2K26 executable is a build Aurora recognises.
// Runs the same mount-anchor test as the loader's signature fallback, so a Steam
// update can be assessed before launching the game.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const gameFolder = process.argv[2] || 'C:/SteamLibrary/steamapps/common/WWE 2K26';
const exe = path.join(gameFolder, 'WWE2K26_x64.exe');
if (!fs.existsSync(exe)) throw new Error('WWE2K26_x64.exe was not found in ' + gameFolder);

const anchor = Buffer.from([0x48, 0x8b, 0xcd, 0x44, 0x3b, 0xf0, 0x74, 0x1a, 0x44, 0x89, 0x74, 0x24, 0x20, 0xe8, 0x4d, 0x04]);
const prefix = Buffer.from([0x08, 0x41, 0x3b, 0xd8, 0x72, 0xee]);
const signatureDelta = 0x16B;
const phaseBack = 0x30C41;

function readAt(position, length) {
  const fd = fs.openSync(exe, 'r');
  try { const buffer = Buffer.alloc(length); fs.readSync(fd, buffer, 0, length, position); return buffer; } finally { fs.closeSync(fd); }
}

const size = fs.statSync(exe).size;
const hits = [];
const hash = crypto.createHash('sha256');
let hashedUpTo = 0;
const chunkSize = 64 * 1024 * 1024;
let offset = 0;
while (offset < size) {
  const length = Math.min(chunkSize, size - offset);
  const buffer = readAt(offset, length);
  let at = 0;
  while ((at = buffer.indexOf(anchor, at)) !== -1) { hits.push(offset + at); at += 1; }
  const end = offset + length;
  if (end > hashedUpTo) { hash.update(buffer.subarray(hashedUpTo - offset)); hashedUpTo = end; }
  if (length < chunkSize) break;
  offset += length - 64;
}
const sha256 = hash.digest('hex');

const profiles = [
  ['v1.14', '7f558607bd6881c4547d752ea107fb03282a2980e47ef19ade597e096de4a0e9'],
  ['v1.16', '5f82c813e905ceb96053280cf3488f7f54bc35258c1a0eb027355d45f6c56da7'],
  ['Steam 2026-09-25', '48adfde192352a529a215a05381bc754a8a9a360d86858e654086363360c9cea'],
  ['Steam 2026-10-08', '7a540792a9a41a42c38f32d3e2776e816704ab863344c04c0c2ce9052dcf6574'],
  ['Steam 2026-10-28', '7f9c2461bdb4a662d8a25012baeaec73ce0c7f0429c6b77395bbe9232f63fdd5'],
  ['Steam 2026-11-18', '56e11438a76a74fa9c201dcc98e789157dd718b25ffe247e5e8aa1da397adf6c']
];
const exact = profiles.find(([, value]) => value === sha256);

let fallback = 'no';
let detail = '';
if (hits.length === 1) {
  const mount = hits[0];
  const signatureAt = mount + signatureDelta;
  if (readAt(signatureAt, prefix.length).equals(prefix)) {
    fallback = 'yes';
    detail = `mount=0x${mount.toString(16)} signature=0x${signatureAt.toString(16)} phase=0x${(mount - phaseBack).toString(16)}`;
  } else {
    detail = 'anchor matched but the signature prefix moved';
  }
} else {
  detail = hits.length ? `anchor is ambiguous (${hits.length} matches)` : 'anchor not found';
}

let build = '';
const libraries = ['C:/SteamLibrary/steamapps', 'D:/SteamLibrary/steamapps', 'C:/Program Files (x86)/Steam/steamapps'];
for (const library of libraries) {
  if (!fs.existsSync(library)) continue;
  for (const name of fs.readdirSync(library)) {
    if (!/^appmanifest_\d+\.acf$/.test(name)) continue;
    const text = fs.readFileSync(path.join(library, name), 'utf8');
    if (!/WWE 2K26/.test(text)) continue;
    const installed = (text.match(/"buildid"\s+"(\d+)"/) || [])[1] || '';
    const target = (text.match(/"TargetBuildID"\s+"(\d+)"/) || [])[1] || '';
    build = `installed build ${installed || '?'} · target build ${target || '?'}${target && installed && target !== installed ? ' · UPDATE PENDING' : ''}`;
  }
}

console.log(`exe      ${exe}`);
console.log(`size     ${size.toLocaleString()} bytes`);
console.log(`sha256   ${sha256}`);
console.log(`profile  ${exact ? exact[0] + ' (exact hash)' : 'no exact profile'}`);
console.log(`fallback ${fallback}${detail ? ' · ' + detail : ''}`);
console.log(`steam    ${build || 'manifest not found'}`);
console.log(exact || fallback === 'yes'
  ? 'RESULT: the loader can mount this executable.'
  : 'RESULT: the loader will refuse this executable. A new profile is needed.');
