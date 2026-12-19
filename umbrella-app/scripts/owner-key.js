'use strict';

// Owner-key helper for AuroraForge. This script never writes key material into
// the repository by default:
//   private/public keys -> %APPDATA%\AuroraForge\owner-secrets
//   signed owner key    -> C:\ProgramData\AuroraForge\owner.key
// The only repo-local output is electron/owner-public-key.js (public key only,
// generated and gitignored). Run `node scripts/owner-key.js help` for usage.

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  createOwnerKeyDocument,
  defaultOwnerKeyPath,
  verifyOwnerKeyText
} = require('../electron/owner-key');

const appRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(appRoot, '..');
const args = process.argv.slice(2);
const command = args[0] || 'help';

function option(name, fallback = '') {
  const index = args.indexOf(name);
  if (index < 0) return fallback;
  const value = args[index + 1];
  return value === undefined || value.startsWith('--') ? fallback : value;
}

function hasFlag(name) {
  return args.includes(name);
}

function isInside(childPath, parentPath) {
  const relative = path.relative(path.resolve(parentPath), path.resolve(childPath));
  return relative === '' || (!!relative && !relative.startsWith('..') && !path.isAbsolute(relative));
}

function assertOutsideRepo(target, label) {
  if (isInside(target, repoRoot)) {
    throw new Error(`${label} must not be inside the repository: ${target}`);
  }
}

function defaultSecretsDir() {
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'AuroraForge', 'owner-secrets');
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'auroraforge', 'owner-secrets');
}

function secretsPaths() {
  const directory = option('--secrets-dir') || defaultSecretsDir();
  assertOutsideRepo(directory, 'Secrets directory');
  return {
    directory,
    privateKeyPath: option('--private-key') || path.join(directory, 'owner-private.pem'),
    publicKeyPath: option('--public-key') || path.join(directory, 'owner-public.pem')
  };
}

function publicKeyFingerprint(publicKeyPem) {
  const key = crypto.createPublicKey(publicKeyPem);
  return crypto.createHash('sha256')
    .update(key.export({ type: 'spki', format: 'der' }))
    .digest('hex');
}

function help() {
  console.log([
    'AuroraForge owner key helper',
    '',
    'Commands:',
    '  keygen                         Generate a new Ed25519 owner key pair.',
    '  install-public-key            Install the public key into electron/owner-public-key.js.',
    '  sign [--owner NAME]           Create a machine-bound owner.key with the private key.',
    '  verify [--key FILE]           Verify the installed owner key without printing its contents.',
    '',
    'Options:',
    '  --secrets-dir DIR             Key-pair directory (default: ' + defaultSecretsDir() + ').',
    '  --private-key FILE            Private key path (default: <secrets-dir>/owner-private.pem).',
    '  --public-key FILE             Public key path (default: <secrets-dir>/owner-public.pem).',
    '  --out FILE                    Owner key output path (default: ' + defaultOwnerKeyPath() + ').',
    '  --key FILE                    Owner key to verify (default: ' + defaultOwnerKeyPath() + ').',
    '  --machine ID                  64-character machine ID to bind to (default: this PC/user).',
    '  --issued ISO                  Issue timestamp (default: now).',
    '  --force                       Overwrite an existing generated file.',
    '',
    'Typical owner setup:',
    '  1. node scripts/owner-key.js keygen',
    '  2. node scripts/owner-key.js install-public-key',
    '  3. node scripts/owner-key.js sign --owner "Your Name"',
    '  4. Run AuroraForge from an elevated shell if ProgramData is not writable.',
    '',
    'The private key never belongs in the repository or in an installer.'
  ].join('\n'));
}

function generateKeys() {
  const paths = secretsPaths();
  assertOutsideRepo(paths.privateKeyPath, 'Private key');
  assertOutsideRepo(paths.publicKeyPath, 'Public key');
  if (!hasFlag('--force')) {
    for (const file of [paths.privateKeyPath, paths.publicKeyPath]) {
      if (fs.existsSync(file)) throw new Error(`Refusing to overwrite ${file}; pass --force to replace it.`);
    }
  }
  fs.mkdirSync(paths.directory, { recursive: true, mode: 0o700 });
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
  fs.writeFileSync(paths.privateKeyPath, privatePem, { encoding: 'utf8', mode: 0o600 });
  fs.writeFileSync(paths.publicKeyPath, publicPem, { encoding: 'utf8', mode: 0o644 });
  console.log('Owner private key: ' + paths.privateKeyPath);
  console.log('Owner public key:  ' + paths.publicKeyPath);
  console.log('Public key fingerprint: ' + publicKeyFingerprint(publicPem));
  console.log('');
  console.log('Next: node scripts/owner-key.js install-public-key');
  console.log('Then: node scripts/owner-key.js sign --owner "Your Name"');
}

function installPublicKey() {
  const paths = secretsPaths();
  if (!fs.existsSync(paths.publicKeyPath)) {
    throw new Error(`Public key not found: ${paths.publicKeyPath}. Run keygen first.`);
  }
  const publicPem = fs.readFileSync(paths.publicKeyPath, 'utf8').trim();
  crypto.createPublicKey(publicPem);
  const target = path.join(appRoot, 'electron', 'owner-public-key.js');
  if (fs.existsSync(target) && !hasFlag('--force')) {
    throw new Error(`Refusing to overwrite ${target}; pass --force to replace it.`);
  }
  const source = [
    "'use strict';",
    '',
    '// Generated by scripts/owner-key.js.',
    '// This file contains only the owner PUBLIC key. It is gitignored and must',
    '// never contain the private key.',
    '',
    `module.exports = ${JSON.stringify(publicPem)};`,
    ''
  ].join('\n');
  fs.writeFileSync(target, source, 'utf8');
  console.log('Installed public key: ' + target);
  console.log('Public key fingerprint: ' + publicKeyFingerprint(publicPem));
  console.log('Rebuild or relaunch the app so the public key is included.');
}

function signKey() {
  const paths = secretsPaths();
  assertOutsideRepo(paths.privateKeyPath, 'Private key');
  if (!fs.existsSync(paths.privateKeyPath)) {
    throw new Error(`Private key not found: ${paths.privateKeyPath}. Run keygen first.`);
  }
  const output = path.resolve(option('--out') || defaultOwnerKeyPath());
  assertOutsideRepo(output, 'Owner key output');
  if (fs.existsSync(output) && !hasFlag('--force')) {
    throw new Error(`Refusing to overwrite ${output}; pass --force to replace it.`);
  }

  const privatePem = fs.readFileSync(paths.privateKeyPath, 'utf8');
  const machineId = option('--machine') || require('../app/tools/access-gate/patreon-access').computeMachineId();
  const owner = option('--owner') || 'AuroraForge Owner';
  const issued = option('--issued') || new Date().toISOString();
  const document = createOwnerKeyDocument({ privateKey: privatePem, owner, issued, machineId });

  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(document, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  console.log('Owner key written: ' + output);
  console.log('Machine binding: ' + machineId);
  console.log('Owner key accepted when AuroraForge starts.');
}

function verifyKey() {
  const keyPath = path.resolve(option('--key') || defaultOwnerKeyPath());
  if (!fs.existsSync(keyPath)) throw new Error(`Owner key not found: ${keyPath}`);
  const publicKeyPath = option('--public-key');
  const publicKeyPem = publicKeyPath ? fs.readFileSync(path.resolve(publicKeyPath), 'utf8') : undefined;
  const result = verifyOwnerKeyText(fs.readFileSync(keyPath, 'utf8'), {
    publicKeyPem,
    machineId: option('--machine') || require('../app/tools/access-gate/patreon-access').computeMachineId()
  });
  if (result.ok) {
    console.log('owner key accepted');
    return;
  }
  console.log('owner key invalid: ' + result.reason);
  process.exitCode = 1;
}

try {
  if (command === 'keygen') generateKeys();
  else if (command === 'install-public-key') installPublicKey();
  else if (command === 'sign') signKey();
  else if (command === 'verify') verifyKey();
  else help();
} catch (error) {
  console.error('owner-key: ' + (error && error.message ? error.message : String(error)));
  process.exitCode = 1;
}
