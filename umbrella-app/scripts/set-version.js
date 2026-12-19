#!/usr/bin/env node
'use strict';

// One command to move the 3-Series to a new version.
//
// The app reads its version at runtime, so shipped pages never need editing by
// hand. What this updates is everything that has to agree for a release:
//
//   package.json + package-lock.json  root version (and the pack:win / pack:linux
//                                     --app-version / --build-version flags)
//   app/about.html, app/faq.html      the remaining 3.x literals in prose
//   app/config/release-challenge.json regenerated, because access sessions are
//   animation/config/release-challenge.json
//                                     bound to version + challenge; a new release
//                                     must not unlock with an old session
//
// It then runs the package verifier, which fails if any shipped page still
// carries a 3.x number that is not this version.
//
// Usage:
//   node scripts/set-version.js 3.0.16 [--dry-run]
//
// Do NOT use this for a plain rebuild. A rebuild keeps the same version on
// purpose: changing the version regenerates the challenge and every verified
// session has to sign in again.

const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const root = path.join(__dirname, '..');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const next = args.find((value) => !value.startsWith('--'));

if (!next || !/^\d+\.\d+\.\d+$/.test(next)) {
  console.error('usage: node scripts/set-version.js <major.minor.patch> [--dry-run]');
  process.exit(2);
}

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const write = (file, text) => {
  if (!dryRun) fs.writeFileSync(path.join(root, file), text, 'utf8');
};
const changes = [];
const note = (message) => changes.push(message);

// package.json -----------------------------------------------------------------
const pkgPath = 'package.json';
const pkg = JSON.parse(read(pkgPath));
const previous = pkg.version;
const packFlags = /--app-version=\d+\.\d+\.\d+ --build-version=\d+\.\d+\.\d+/;
pkg.version = next;
for (const script of ['pack:win', 'pack:linux']) {
  if (pkg.scripts && pkg.scripts[script] && packFlags.test(pkg.scripts[script])) {
    pkg.scripts[script] = pkg.scripts[script].replace(packFlags, `--app-version=${next} --build-version=${next}`);
    note(`package.json scripts.${script} --app-version/--build-version`);
  }
}
if (pkg.extraMetadata && 'version' in pkg.extraMetadata) {
  pkg.extraMetadata.version = next;
  note('package.json extraMetadata.version');
}
write(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
note(`package.json version ${previous} -> ${next}`);

// package-lock.json: root fields only, never a dependency ----------------------
const lockPath = 'package-lock.json';
const lock = JSON.parse(read(lockPath));
if (lock.version !== undefined) lock.version = next;
if (lock.packages && lock.packages[''] && lock.packages[''].version !== undefined) {
  lock.packages[''].version = next;
}
write(lockPath, JSON.stringify(lock, null, 2) + '\n');
note(`package-lock.json root version -> ${next} (dependency versions untouched)`);

// Prose pages: only 3.x numbers are build stamps -------------------------------
const threeSeries = /(?<![\d.])3\.\d+\.\d+/g;
for (const file of ['app/about.html', 'app/faq.html']) {
  const before = read(file);
  const matches = (before.match(threeSeries) || []).length;
  if (!matches) continue;
  write(file, before.replace(threeSeries, next));
  note(`${file}: ${matches} version literal(s) -> ${next}`);
}

if (dryRun) {
  console.log('DRY RUN — nothing written. Would change:');
  for (const item of changes) console.log('  - ' + item);
  console.log('  - regenerate the release challenge and run verify-package');
  process.exit(0);
}

// Release challenge ------------------------------------------------------------
cp.execFileSync(process.execPath, [path.join(__dirname, 'generate-release-challenge.js')], { stdio: 'inherit' });
note('release challenge regenerated for ' + next);
note('access records keep working across this update while their entitlement is live; a lapsed one is re-checked');

// Gate: the package verifier checks the version literals and the live-version gate.
cp.execFileSync(process.execPath, [path.join(__dirname, 'verify-package.js')], { stdio: 'inherit' });

console.log('\nVersion set to ' + next + ':');
for (const item of changes) console.log('  - ' + item);
