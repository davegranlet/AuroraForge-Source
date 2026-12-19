'use strict';

const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');

const appRoot = path.resolve(__dirname, '..');
// The loaders are free and versioned independently of the app lines. This file is
// the single source of the loader version; the app version must not be used here.
const loaderRelease = JSON.parse(fs.readFileSync(path.join(appRoot, 'loader-version.json'), 'utf8'));
const version = process.env.AURORA_LOADER_VERSION || loaderRelease.version;
if (!/^\d+\.\d+$/.test(version)) throw new Error(`Expected a loader version like 1.70, got ${version}`);
const product = loaderRelease.product || 'wwe26-loader';
const cacheRoot = path.join(process.env.LOCALAPPDATA || '', 'electron-builder', 'Cache', 'nsis-3.0.4.1');
const candidates = fs.existsSync(cacheRoot)
  ? fs.readdirSync(cacheRoot, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => path.join(cacheRoot, entry.name, 'makensis.exe'))
  : [];
const makensis = candidates.find((file) => fs.existsSync(file));
if (!makensis) throw new Error('NSIS compiler was not found. Run npm run dist:win once to populate the electron-builder NSIS cache.');

const prepare = cp.spawnSync(process.execPath, [path.join(__dirname, 'prepare-installer-assets.js')], { cwd: appRoot, stdio: 'inherit', windowsHide: true });
if (prepare.status !== 0) process.exit(prepare.status || 1);

const outDir = path.join(appRoot, 'dist', 'loader-installer');
fs.mkdirSync(outDir, { recursive: true });
const output = path.join(outDir, `${product}-v${version}.exe`);
const script = path.join(appRoot, 'installer', 'loader-only.nsi');
const result = cp.spawnSync(makensis, [
  `/DAPP_ROOT=${appRoot}`,
  `/DVERSION=${version}`,
  `/DOUT_FILE=${output}`,
  script,
], { cwd: appRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
if (result.status !== 0) process.exit(result.status || 1);
if (!fs.existsSync(output)) throw new Error(`NSIS completed without creating ${output}`);
console.log(`Loader-only installer created: ${output}`);

// Authenticode when a certificate is configured. Unsigned builds still produce a
// working installer; signing is what stops NSIS heuristics such as VBA32's
// Malware-Cryptor.NSISex.Heur being reported against every release.
const { signFile } = require('./sign-windows-artifact');
const signed = signFile(output);
console.log(signed.signed ? `Loader-only installer signed: ${output}` : `Loader-only installer left unsigned (${signed.skipped})`);
