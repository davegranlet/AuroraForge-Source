#!/usr/bin/env node
// Verify a staging bundle against its receipt and SHA256SUMS before the owner copies it.
//
//   node scripts/addons-decompile/verify-staging.mjs --staging <dir> [--game <dir>]
//
// Read-only. Never writes to the game directory.
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { readFileSync as read } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : null;
};

const staging = opt('--staging');
const game = opt('--game');

if (!staging) {
  console.error('usage: verify-staging.mjs --staging <dir> [--game <dir>]');
  process.exit(2);
}

const problems = [];
const notes = [];
const sha256 = (file) => createHash('sha256').update(read(file)).digest('hex');

// 1. Every file listed in SHA256SUMS must exist and match.
const sumsPath = path.join(staging, 'SHA256SUMS.txt');
if (!existsSync(sumsPath)) {
  problems.push('SHA256SUMS.txt missing from the bundle');
} else {
  const lines = readFileSync(sumsPath, 'utf8').split(/\r?\n/).filter(Boolean);
  for (const line of lines) {
    const m = line.match(/^([0-9a-f]{64})\s+(.+)$/);
    if (!m) {
      problems.push(`malformed SHA256SUMS line: ${line}`);
      continue;
    }
    const [, want, rel] = m;
    // Lines are stored repo-relative; accept bundle-relative or bare-name forms too.
    const candidates = [
      path.join(staging, rel),
      path.join(staging, path.basename(rel)),
      path.join(staging, 'plugins', path.basename(rel)),
    ];
    const file = candidates.find((c) => existsSync(c));
    if (!file) {
      problems.push(`missing file: ${rel}`);
      continue;
    }
    const got = sha256(file);
    if (got !== want) problems.push(`hash mismatch: ${rel}\n   want ${want}\n   got  ${got}`);
  }
}

// 2. Registry/hash agreement is the loader's own gate: if receipt hashes and files agree, state it.
const receiptPath = path.join(staging, 'receipt.json');
if (existsSync(receiptPath)) {
  const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
  for (const f of receipt.files ?? []) {
    const file = path.join(staging, f.path);
    if (!existsSync(file)) {
      problems.push(`receipt lists a missing file: ${f.path}`);
      continue;
    }
    if (sha256(file) !== f.sha256) problems.push(`receipt hash mismatch: ${f.path}`);
  }
  notes.push(`${receipt.files?.length ?? 0} file(s) in receipt`);
} else {
  problems.push('receipt.json missing from the bundle');
}

// 3. Optional destination check. We cannot know the owner's game path, so only warn.
if (game) {
  for (const rel of ['dinput8.dll', path.join('Plugins', 'addons.txt')]) {
    if (!existsSync(path.join(game, rel))) notes.push(`destination not present yet: ${rel}`);
  }
  // Running process: name check only, no injection, no handle.
  try {
    const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq WWE2K26_x64.exe', '/NH'], { encoding: 'utf8' });
    if (/WWE2K26_x64\.exe/i.test(out)) problems.push('WWE2K26 is running — close the game before copying');
  } catch {
    notes.push('could not query tasklist; check manually that the game is closed');
  }
}

for (const n of notes) console.log(`note   ${n}`);
for (const p of problems) console.log(`FAIL   ${p}`);
console.log(problems.length === 0 ? 'PASS  staging bundle is complete and self-consistent' : `${problems.length} problem(s)`);
process.exit(problems.length === 0 ? 0 : 1);
