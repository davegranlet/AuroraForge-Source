'use strict';

// Owner key verification for the AuroraForge access gate.
//
// The owner key is a small JSON document signed with an Ed25519 private key
// that never ships with the app. The app contains only the matching public
// key (electron/owner-public-key.js, generated locally by the owner and
// gitignored). The key document is also bound to the machine ID already used
// by the existing Patreon verifier, so copying owner.key to another PC does
// not unlock that PC.
//
// Owner procedure is documented in docs/OWNER-KEY.md.

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const KEY_FORMAT = 'aurora-owner-key-v1';
const DEFAULT_OWNER_KEY_FILE = 'owner.key';
const MAX_KEY_BYTES = 16 * 1024;
const PUBLIC_KEY_MODULE = './owner-public-key';

let embeddedPublicKeyCache;

function embeddedPublicKeyPem() {
  if (embeddedPublicKeyCache !== undefined) return embeddedPublicKeyCache;
  try {
    const value = require(PUBLIC_KEY_MODULE);
    embeddedPublicKeyCache = typeof value === 'string' ? value.trim() : '';
  } catch (_error) {
    // No generated public key is present. The bypass stays disabled and the
    // existing verifier remains the only way into the app.
    embeddedPublicKeyCache = '';
  }
  return embeddedPublicKeyCache;
}

function stripOuterQuotes(value) {
  const text = String(value == null ? '' : value).trim();
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) return text.slice(1, -1);
  return text;
}

function defaultOwnerKeyPath(env = process.env, platform = process.platform) {
  const override = stripOuterQuotes(env && env.AURORA_OWNER_KEY);
  if (override) return path.resolve(override);

  if (platform === 'win32') {
    const programData = stripOuterQuotes((env && (env.ProgramData || env.PROGRAMDATA)) || 'C:\\ProgramData') || 'C:\\ProgramData';
    return path.join(programData, 'AuroraForge', DEFAULT_OWNER_KEY_FILE);
  }
  if (platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'AuroraForge', DEFAULT_OWNER_KEY_FILE);
  }
  const configHome = stripOuterQuotes(env && env.XDG_CONFIG_HOME)
    || path.join(os.homedir(), '.config');
  return path.join(configHome, 'AuroraForge', DEFAULT_OWNER_KEY_FILE);
}

function ownerKeySigningText(fields) {
  return [KEY_FORMAT, fields.owner, fields.issued, fields.machine].join('\n');
}

function fieldError(value, label, maxLength) {
  if (typeof value !== 'string') return `${label} is missing`;
  const text = value.trim();
  if (!text) return `${label} is missing`;
  if (text.length > maxLength) return `${label} is too long`;
  if (/[\u0000-\u001f\u007f]/.test(text)) return `${label} contains control characters`;
  return '';
}

function parseOwnerKey(text) {
  if (typeof text !== 'string') {
    return { ok: false, reason: 'owner key file could not be read' };
  }
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return { ok: false, reason: 'owner key file is empty' };

  let document;
  try {
    document = JSON.parse(trimmed);
  } catch (_error) {
    return { ok: false, reason: 'owner key file is not valid JSON' };
  }
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    return { ok: false, reason: 'owner key file has an unsupported shape' };
  }
  if (String(document.format || '') !== KEY_FORMAT) {
    return { ok: false, reason: 'owner key file has an unsupported format' };
  }

  const owner = typeof document.owner === 'string' ? document.owner.trim() : '';
  const issued = typeof document.issued === 'string' ? document.issued.trim() : '';
  const machine = typeof document.machine === 'string' ? document.machine.trim() : '';
  const signature = typeof document.signature === 'string' ? document.signature.trim() : '';

  const ownerError = fieldError(owner, 'owner name', 200);
  if (ownerError) return { ok: false, reason: `owner key ${ownerError}` };
  const issuedError = fieldError(issued, 'issue date', 80);
  if (issuedError) return { ok: false, reason: `owner key ${issuedError}` };
  if (Number.isNaN(Date.parse(issued))) {
    return { ok: false, reason: 'owner key issue date is invalid' };
  }
  if (!/^[0-9a-f]{64}$/i.test(machine)) {
    return { ok: false, reason: 'owner key machine binding is missing or invalid' };
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(signature)) {
    return { ok: false, reason: 'owner key signature is missing or invalid' };
  }
  const signatureBytes = Buffer.from(signature, 'base64');
  if (signatureBytes.length !== 64) {
    return { ok: false, reason: 'owner key signature is missing or invalid' };
  }

  const fields = { owner, issued, machine };
  return {
    ok: true,
    key: { format: KEY_FORMAT, ...fields, signature },
    signingText: ownerKeySigningText(fields),
    signatureBytes
  };
}

function verifyOwnerKeyText(text, options = {}) {
  const parsed = parseOwnerKey(text);
  if (!parsed.ok) return parsed;

  const publicKeyPem = options.publicKeyPem !== undefined
    ? String(options.publicKeyPem || '').trim()
    : embeddedPublicKeyPem();
  if (!publicKeyPem) {
    return { ok: false, reason: 'owner key trust anchor is not configured' };
  }

  let publicKey;
  try {
    publicKey = crypto.createPublicKey(publicKeyPem);
  } catch (_error) {
    return { ok: false, reason: 'owner key trust anchor is invalid' };
  }
  if (publicKey.asymmetricKeyType !== 'ed25519') {
    return { ok: false, reason: 'owner key trust anchor is invalid' };
  }

  let signatureValid = false;
  try {
    signatureValid = crypto.verify(
      null,
      Buffer.from(parsed.signingText, 'utf8'),
      publicKey,
      parsed.signatureBytes
    );
  } catch (_error) {
    signatureValid = false;
  }
  if (!signatureValid) {
    return { ok: false, reason: 'owner key signature is not valid' };
  }

  let machineId = options.machineId;
  if (typeof options.getMachineId === 'function') {
    try { machineId = options.getMachineId(); }
    catch (_error) { machineId = ''; }
  }
  const expectedMachine = String(machineId || '').trim().toLowerCase();
  if (!expectedMachine) {
    return { ok: false, reason: 'owner key machine check is unavailable' };
  }
  if (parsed.key.machine.toLowerCase() !== expectedMachine) {
    return { ok: false, reason: 'owner key is not valid for this PC' };
  }

  return {
    ok: true,
    owner: parsed.key.owner,
    issued: parsed.key.issued,
    machine: parsed.key.machine
  };
}

function logOwnerKey(logger, message) {
  if (typeof logger !== 'function') return;
  try { logger(message); } catch (_error) { /* logging must never break startup */ }
}

function loadOwnerKey(options = {}) {
  const keyPath = options.keyPath
    ? path.resolve(String(options.keyPath))
    : defaultOwnerKeyPath(options.env, options.platform);
  const logger = options.logger;

  let stat;
  try {
    stat = fs.statSync(keyPath);
  } catch (error) {
    const missing = Boolean(error && error.code === 'ENOENT');
    const result = {
      ok: false,
      code: missing ? 'missing' : 'unreadable',
      reason: missing ? 'owner key file not found' : 'owner key file could not be read',
      path: keyPath
    };
    logOwnerKey(logger, `owner key ignored: ${result.reason}`);
    return result;
  }

  if (!stat.isFile()) {
    const result = { ok: false, code: 'unreadable', reason: 'owner key path is not a regular file', path: keyPath };
    logOwnerKey(logger, `owner key ignored: ${result.reason}`);
    return result;
  }
  if (stat.size > MAX_KEY_BYTES) {
    const result = { ok: false, code: 'invalid', reason: 'owner key file is too large', path: keyPath };
    logOwnerKey(logger, `owner key ignored: ${result.reason}`);
    return result;
  }

  let text;
  try {
    text = fs.readFileSync(keyPath, 'utf8');
  } catch (_error) {
    const result = { ok: false, code: 'unreadable', reason: 'owner key file could not be read', path: keyPath };
    logOwnerKey(logger, `owner key ignored: ${result.reason}`);
    return result;
  }

  const result = verifyOwnerKeyText(text, {
    publicKeyPem: options.publicKeyPem,
    machineId: options.machineId,
    getMachineId: options.getMachineId
  });
  const finalResult = { ...result, path: keyPath };
  logOwnerKey(logger, finalResult.ok ? 'owner key accepted' : `owner key ignored: ${finalResult.reason}`);
  return finalResult;
}

function createOwnerKeyDocument(options = {}) {
  if (!options.privateKey) throw new Error('An Ed25519 private key is required to sign an owner key.');
  let privateKey = options.privateKey;
  if (!(privateKey instanceof crypto.KeyObject)) {
    try {
      privateKey = crypto.createPrivateKey(privateKey);
    } catch (_error) {
      throw new Error('The owner key private key is invalid.');
    }
  }
  if (privateKey.type !== 'private' || privateKey.asymmetricKeyType !== 'ed25519') {
    throw new Error('The owner key private key must be Ed25519.');
  }
  const owner = String(options.owner || 'AuroraForge Owner').trim();
  const issued = String(options.issued || new Date().toISOString()).trim();
  const machine = String(options.machineId || '').trim();

  const ownerError = fieldError(owner, 'owner name', 200);
  if (ownerError) throw new Error(ownerError);
  const issuedError = fieldError(issued, 'issue date', 80);
  if (issuedError) throw new Error(issuedError);
  if (Number.isNaN(Date.parse(issued))) throw new Error('issue date is invalid');
  if (!/^[0-9a-f]{64}$/i.test(machine)) throw new Error('machineId must be a 64-character SHA-256 hex value.');

  const fields = { owner, issued, machine };
  const signature = crypto.sign(
    null,
    Buffer.from(ownerKeySigningText(fields), 'utf8'),
    privateKey
  ).toString('base64');

  return { format: KEY_FORMAT, ...fields, signature };
}

module.exports = {
  KEY_FORMAT,
  MAX_KEY_BYTES,
  createOwnerKeyDocument,
  defaultOwnerKeyPath,
  embeddedPublicKeyPem,
  loadOwnerKey,
  parseOwnerKey,
  verifyOwnerKeyText
};
