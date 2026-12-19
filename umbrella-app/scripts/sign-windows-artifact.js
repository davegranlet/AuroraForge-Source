'use strict';

// Shared Windows Authenticode signing helper.
//
// Builds stay unsigned unless a certificate is configured, so nothing breaks on
// a machine without one. Configure any of:
//
//   AURORA_SIGN_CERT_FILE      path to a .pfx / .p12
//   AURORA_SIGN_CERT_PASSWORD  its password
//   AURORA_SIGN_CERT_SUBJECT   or a certificate already in the Windows store
//   AURORA_SIGN_TIMESTAMP_URL  default http://timestamp.digicert.com
//   AURORA_SIGNTOOL            explicit signtool.exe path
//
// Everything is read from the environment: no secret is ever written to the repo.

const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');

const DEFAULT_TIMESTAMP = 'http://timestamp.digicert.com';

function findSigntool() {
  if (process.env.AURORA_SIGNTOOL && fs.existsSync(process.env.AURORA_SIGNTOOL)) return process.env.AURORA_SIGNTOOL;
  const roots = [
    'C:\\Program Files (x86)\\Windows Kits\\10\\bin',
    'C:\\Program Files\\Windows Kits\\10\\bin'
  ];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const versions = fs.readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /^\d/.test(entry.name))
      .map((entry) => entry.name)
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    for (const version of versions) {
      const candidate = path.join(root, version, 'x64', 'signtool.exe');
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function signingConfig() {
  const certFile = process.env.AURORA_SIGN_CERT_FILE || process.env.CSC_LINK || '';
  const certPassword = process.env.AURORA_SIGN_CERT_PASSWORD || process.env.CSC_KEY_PASSWORD || '';
  const certSubject = process.env.AURORA_SIGN_CERT_SUBJECT || '';
  return {
    certFile: certFile ? path.resolve(certFile) : '',
    certPassword,
    certSubject,
    timestampUrl: process.env.AURORA_SIGN_TIMESTAMP_URL || DEFAULT_TIMESTAMP,
    configured: Boolean(certFile || certSubject)
  };
}

// electron-builder win options; empty object means "build unsigned".
function electronBuilderSignOptions() {
  const config = signingConfig();
  if (!config.configured) return {};
  const options = {
    signingHashAlgorithms: ['sha256'],
    rfc3161TimeStampServer: config.timestampUrl
  };
  if (config.certFile) {
    options.certificateFile = config.certFile;
    options.certificatePassword = config.certPassword;
  } else {
    options.certificateSubjectName = config.certSubject;
  }
  return options;
}

function signFile(filePath, options = {}) {
  const config = { ...signingConfig(), ...options };
  if (!config.configured) {
    return { signed: false, skipped: 'no certificate configured' };
  }
  if (!fs.existsSync(filePath)) throw new Error(`Cannot sign a missing file: ${filePath}`);
  const signtool = findSigntool();
  if (!signtool) throw new Error('signtool.exe was not found. Install the Windows SDK or set AURORA_SIGNTOOL.');

  const args = ['sign', '/fd', 'sha256', '/tr', config.timestampUrl, '/td', 'sha256'];
  if (config.certFile) {
    if (!fs.existsSync(config.certFile)) throw new Error(`Certificate file not found: ${config.certFile}`);
    args.push('/f', config.certFile);
    if (config.certPassword) args.push('/p', config.certPassword);
  } else {
    args.push('/n', config.certSubject);
  }
  args.push(filePath);

  const result = cp.spawnSync(signtool, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  if (result.status !== 0) {
    throw new Error(`signtool sign failed (${result.status}): ${(result.stderr || result.stdout || '').trim()}`);
  }

  const verify = cp.spawnSync(signtool, ['verify', '/pa', '/v', filePath], { encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  if (verify.status !== 0) {
    throw new Error(`signature verification failed: ${(verify.stderr || verify.stdout || '').trim()}`);
  }
  return { signed: true, file: filePath, timestamp: config.timestampUrl };
}

if (require.main === module) {
  const file = process.argv[2];
  if (!file) {
    console.log('usage: node sign-windows-artifact.js <file.exe>');
    const config = signingConfig();
    console.log(config.configured ? `certificate: ${config.certFile || config.certSubject}` : 'no certificate configured; builds will be unsigned');
    process.exit(config.configured ? 1 : 0);
  }
  const outcome = signFile(file);
  if (outcome.signed) console.log(`signed: ${outcome.file}`);
  else console.log(`unsigned: ${outcome.skipped}`);
}

module.exports = { signFile, signingConfig, electronBuilderSignOptions, findSigntool };
