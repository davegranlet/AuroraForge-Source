'use strict';

const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');
require('./scanner-source-contract').assertScannerCopiesMatch(path.join(root, '..'));
const versionFile = path.join(root, '2-series-version.txt');
const releaseVersion = process.env.AURORA_RELEASE_VERSION
  || (fs.existsSync(versionFile) ? fs.readFileSync(versionFile, 'utf8').trim() : '')
  || '2.3.3';
if (!/^2\.\d+\.\d+$/.test(releaseVersion)) throw new Error(`Expected a 2.x.y version, got ${releaseVersion}`);
const env = { ...process.env, AURORA_RELEASE_VERSION: releaseVersion };
const outputRoot = path.join(root, 'build', 'releases', releaseVersion);
const installerName = `AuroraForge-NT100-Setup-${releaseVersion}-x64.exe`;
const linuxName = `AuroraForge-NT100-${releaseVersion}-Linux-x64.tar.gz`;

function run(command, args) {
  let executable = command;
  let commandArgs = args;
  if (process.platform === 'win32' && /\.cmd$/i.test(command)) {
    executable = process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe';
    commandArgs = ['/d', '/c', 'call', command, ...args];
  }
  const result = cp.spawnSync(executable, commandArgs, { cwd: root, env, encoding: 'utf8', windowsHide: true, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with code ${result.status}`);
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function verifyWindowsPayload() {
  const asarPath = path.join(root, 'dist', '2-series-installer', 'win-unpacked', 'resources', 'app.asar');
  const updatePath = path.join(root, 'dist', '2-series-installer', 'win-unpacked', 'resources', 'app-update.yml');
  if (!fs.existsSync(asarPath)) throw new Error(`Windows payload missing: ${asarPath}`);
  if (!fs.existsSync(updatePath)) throw new Error(`Windows updater metadata missing: ${updatePath}`);
  const asar = require('@electron/asar');
  const pkg = JSON.parse(asar.extractFile(asarPath, 'package.json').toString('utf8'));
  if (pkg.version !== releaseVersion) {
    throw new Error(`Stable payload version is ${pkg.version}, expected ${releaseVersion}`);
  }
  if (pkg.productName !== 'AuroraForge Stable') {
    throw new Error(`Stable payload productName is ${JSON.stringify(pkg.productName)}`);
  }
  if (pkg.name !== 'auroraforge-nt100-stable') {
    throw new Error(`Stable payload package name is ${JSON.stringify(pkg.name)}`);
  }
  const updateYml = fs.readFileSync(updatePath, 'utf8');
  if (!/repo:\s*AuroraForge-FREE-Stable/.test(updateYml)) {
    throw new Error(`Stable updater feed is not AuroraForge-FREE-Stable:\n${updateYml}`);
  }
  const builderConfig = require(path.join(root, 'electron-builder.2-series.config.cjs'));
  if (builderConfig.appId !== 'com.vikingstudios.auroraforgent100.stable') {
    throw new Error(`Stable builder appId is ${JSON.stringify(builderConfig.appId)}`);
  }
  const latest = fs.readFileSync(path.join(root, 'dist', '2-series-installer', 'latest.yml'), 'utf8');
  if (!latest.includes(`version: ${releaseVersion}`) || !latest.includes(installerName)) {
    throw new Error(`Windows updater metadata does not describe ${releaseVersion}/${installerName}:\n${latest}`);
  }
  console.log(`Verified Stable payload: ${pkg.productName} ${pkg.version}, feed AuroraForge-FREE-Stable, appId ...stable`);
}

run(process.execPath, ['scripts/prepare-runtime-staging.js']);
run(process.execPath, ['scripts/prepare-installer-assets.js']);
run(path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'electron-builder.cmd' : 'electron-builder'), [
  '--config', 'electron-builder.2-series.config.cjs', '--win', 'nsis', '--x64', '--publish', 'never'
]);
verifyWindowsPayload();
env.AURORA_SKIP_RUNTIME_PREPARE = '1';
run(process.execPath, ['scripts/build-native-linux.js']);

const downloads = path.join(root, 'website', 'downloads');
const candidates = [
  [path.join(root, 'dist', '2-series-installer', installerName), installerName, installerName],
  [path.join(root, 'dist', '2-series-installer', `${installerName}.blockmap`), `${installerName}.blockmap`, `${installerName}.blockmap`],
  [path.join(root, 'dist', '2-series-installer', 'latest.yml'), 'latest.yml', '2-series-latest.yml'],
  [path.join(root, 'portable-release', linuxName), linuxName, linuxName]
];
fs.rmSync(outputRoot, { recursive: true, force: true });
fs.mkdirSync(outputRoot, { recursive: true });
const checksums = [];
for (const [source, releaseName, websiteName] of candidates) {
  if (!fs.existsSync(source)) throw new Error(`Release artifact missing: ${source}`);
  fs.copyFileSync(source, path.join(outputRoot, releaseName));
  fs.copyFileSync(source, path.join(downloads, websiteName));
  checksums.push(`${sha256(source)}  ${releaseName}`);
}
const checksumText = checksums.join('\n') + '\n';
fs.writeFileSync(path.join(outputRoot, `SHA256SUMS-${releaseVersion}.txt`), checksumText, 'ascii');
fs.writeFileSync(path.join(downloads, `SHA256SUMS-${releaseVersion}.txt`), checksumText, 'ascii');

const updateYaml = fs.readFileSync(path.join(root, 'dist', '2-series-installer', 'latest.yml'), 'utf8');
if (!updateYaml.includes(`version: ${releaseVersion}`) || !updateYaml.includes(installerName)) {
  throw new Error('Windows updater metadata does not describe the requested 2-Series build.');
}
console.log(`Built release ${releaseVersion}. Release files: ${outputRoot}`);
