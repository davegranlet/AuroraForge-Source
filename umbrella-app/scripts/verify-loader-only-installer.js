'use strict';

const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');

const appRoot = path.resolve(__dirname, '..');
const loaderRelease = JSON.parse(fs.readFileSync(path.join(appRoot, 'loader-version.json'), 'utf8'));
const version = process.env.AURORA_LOADER_VERSION || loaderRelease.version;
const product = loaderRelease.product || 'wwe26-loader';
const installer = path.join(appRoot, 'dist', 'loader-installer', `${product}-v${version}.exe`);

const transactionTest = cp.spawnSync(process.execPath, [path.join(__dirname, 'verify-installer.js')], { cwd: appRoot, encoding: 'utf8', windowsHide: true });
if (transactionTest.status !== 0) throw new Error(`${transactionTest.stdout}\n${transactionTest.stderr}`);
assert(fs.existsSync(installer), `Missing loader installer: ${installer}`);
const bytes = fs.readFileSync(installer);
assert(bytes.length > 1024 * 1024, 'Loader installer is unexpectedly small.');
assert.strictEqual(bytes.subarray(0, 2).toString('ascii'), 'MZ', 'Loader installer is not a Windows executable.');
const hash = crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase();
console.log(transactionTest.stdout.trim());
console.log(`Loader-only installer verified: ${path.basename(installer)} (${bytes.length} bytes)`);
console.log(`SHA-256: ${hash}`);
