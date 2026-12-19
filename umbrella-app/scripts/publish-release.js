'use strict';

// Release publisher.
//
// Why this exists: `electron-builder --publish always` runs its GitHub publisher twice
// in one invocation, so the second attempt fails with "422 already_exists tag_name" and
// the run aborts part-way through the asset uploads. Every release then landed with only
// some assets, and latest.yml on disk was from the previous build.
//
// This script publishes deterministically instead:
//   1. build with --publish never (electron-builder writes no metadata we rely on)
//   2. generate latest.yml from the built installer's real sha512
//   3. create the release if it is missing, then upload every asset with --clobber
//   4. read the assets back from GitHub and refuse to report success unless the digests
//      match the local files

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = String(process.env.AURORA_RELEASE_VERSION || pkg.version || '').trim();
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Expected a x.y.z version, got: ' + version);

const repo = String(process.env.AURORA_RELEASE_REPO || 'davegranlet/AuroraForge_Development_Branch').trim();
const tag = 'v' + version;
const installerDir = path.resolve(root, process.env.AURORA_INSTALLER_DIR || path.join('dist', 'installer'));
const installerName = `AuroraForge-Setup-${version}-x64.exe`;
const installerPath = path.join(installerDir, installerName);
const blockmapPath = installerPath + '.blockmap';
const latestPath = path.join(installerDir, 'latest.yml');
const linuxPath = path.join(root, 'portable-release', `AuroraForge-${version}-Linux-x64.tar.gz`);

function run(command, args) {
  const executable = process.platform === 'win32' && /\.cmd$/i.test(command)
    ? process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe'
    : command;
  const commandArgs = process.platform === 'win32' && /\.cmd$/i.test(command)
    ? ['/d', '/c', 'call', command, ...args]
    : args;
  const result = cp.spawnSync(executable, commandArgs, { cwd: root, encoding: 'utf8', windowsHide: true, stdio: 'pipe' });
  if (result.error) throw result.error;
  return result;
}

function gh(args, options = {}) {
  const result = run('gh', args);
  if (!options.allowFailure && result.status !== 0) {
    throw new Error('gh ' + args.join(' ') + ' failed: ' + (result.stderr || result.stdout || '').trim());
  }
  return result;
}

function sha512Base64(file) {
  return crypto.createHash('sha512').update(fs.readFileSync(file)).digest('base64');
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

if (!fs.existsSync(installerPath)) throw new Error('Installer missing: ' + installerPath + ' (build before publishing)');
if (!fs.existsSync(blockmapPath)) throw new Error('Blockmap missing: ' + blockmapPath);

// 1. Write the updater feed from the file that will actually be uploaded.
const installerSize = fs.statSync(installerPath).size;
const installerSha512 = sha512Base64(installerPath);
fs.writeFileSync(latestPath, [
  `version: ${version}`,
  'files:',
  `  - url: ${installerName}`,
  `    sha512: ${installerSha512}`,
  `    size: ${installerSize}`,
  `path: ${installerName}`,
  `sha512: ${installerSha512}`,
  `releaseDate: ${JSON.stringify(new Date().toISOString())}`
].join('\n') + '\n', 'utf8');
console.log(`latest.yml written for ${version} (${installerSize} bytes)`);

// 2. Create the release once, if it does not exist yet.
const exists = gh(['release', 'view', tag, '--repo', repo, '--json', 'tagName'], { allowFailure: true });
const hasRelease = exists.status === 0;
if (!hasRelease) {
  const notesFile = process.env.AURORA_RELEASE_NOTES || '';
  const notesArgs = notesFile && fs.existsSync(notesFile) ? ['--notes-file', notesFile] : ['--notes', `AuroraForge ${version}`];
  gh(['release', 'create', tag, '--repo', repo, '--title', `AuroraForge ${version}`, ...notesArgs]);
  console.log('release created:', tag);
} else {
  console.log('release exists, uploading assets:', tag);
}

// 3. Upload every asset, replacing whatever is there.
const assets = [installerPath, blockmapPath, latestPath];
if (fs.existsSync(linuxPath)) assets.push(linuxPath);
else console.log('note: Linux archive not present, publishing Windows only');

gh(['release', 'upload', tag, ...assets, '--repo', repo, '--clobber']);
console.log('uploaded:', assets.map((file) => path.basename(file)).join(', '));

// 4. Read the assets back and compare digests, so a partial upload cannot pass.
const listed = gh(['release', 'view', tag, '--repo', repo, '--json', 'assets']);
const payload = JSON.parse(listed.stdout || '{}');
const remote = new Map((payload.assets || []).map((asset) => [asset.name, String(asset.digest || '').toLowerCase()]));

const problems = [];
for (const file of assets) {
  const name = path.basename(file);
  const expected = 'sha256:' + sha256(file);
  const actual = remote.get(name) || '';
  if (actual !== expected) problems.push(`${name}: expected ${expected}, GitHub has ${actual || 'nothing'}`);
}
if (!remote.has('latest.yml')) problems.push('latest.yml is not attached to the release');
if (problems.length) {
  throw new Error('Release verification failed:\n  ' + problems.join('\n  '));
}
console.log(`release ${tag} verified: ${assets.length} asset(s), digests match`);
console.log('site routes are separate: update website/.htaccess and deploys after this step');
