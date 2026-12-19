'use strict';

// Discovery Meta schema database reader (SPEC 3.2).
//
// The schema store is an AES-256-CBC / PKCS7 blob; after decryption every byte is
// XORed with 0xA1. The plaintext is a small binary table:
//
//   int32 num; int32 num2; int32 num3;
//   repeat num:  int32 key; int32 len; char[len] name;
//   repeat num3: int32 group; int32 c2,c3,c4,c5,c6;
//                char[c2] name; char[c3] description; char[c4] icon;
//                char[c5] identifier; char[c6] fbs_schema;
//
// The constants below are format constants (the same family as the .dat XOR key),
// not credentials. They are recorded in SPEC.md 3.2 and were re-derived from the
// input at implementation time.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SCHEMA_KEY = Buffer.from('c8e9c05f5d3d3ff44ee4e8c58c3950e0', 'ascii');
const SCHEMA_IV = Buffer.from('0123456789ABCDEF', 'ascii');
const POST_XOR = 453025 % 256; // 0xA1

function decryptSchemaDb(encrypted) {
  if (!Buffer.isBuffer(encrypted)) throw new TypeError('decryptSchemaDb: expected a Buffer');
  if (encrypted.length === 0 || encrypted.length % 16 !== 0) {
    throw new Error(`decryptSchemaDb: ciphertext length ${encrypted.length} is not a multiple of the AES block size`);
  }
  const decipher = crypto.createDecipheriv('aes-256-cbc', SCHEMA_KEY, SCHEMA_IV);
  decipher.setAutoPadding(true);
  const plain = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  for (let i = 0; i < plain.length; i += 1) plain[i] ^= POST_XOR;
  return plain;
}

// Inverse of decryptSchemaDb, used only to build synthetic test fixtures.
function encryptSchemaDb(plain) {
  if (!Buffer.isBuffer(plain)) throw new TypeError('encryptSchemaDb: expected a Buffer');
  const xored = Buffer.from(plain);
  for (let i = 0; i < xored.length; i += 1) xored[i] ^= POST_XOR;
  const cipher = crypto.createCipheriv('aes-256-cbc', SCHEMA_KEY, SCHEMA_IV);
  cipher.setAutoPadding(true);
  return Buffer.concat([cipher.update(xored), cipher.final()]);
}

function parseSchemaDb(plain) {
  if (!Buffer.isBuffer(plain)) throw new TypeError('parseSchemaDb: expected a Buffer');
  let off = 0;
  const i32 = () => {
    if (off + 4 > plain.length) throw new Error('parseSchemaDb: truncated int32');
    const v = plain.readInt32LE(off);
    off += 4;
    return v;
  };
  const take = (n, label) => {
    if (!Number.isInteger(n) || n < 0) throw new Error(`parseSchemaDb: bad length ${n} for ${label}`);
    if (off + n > plain.length) throw new Error(`parseSchemaDb: truncated ${label} (${n} bytes at ${off}, have ${plain.length})`);
    const v = plain.subarray(off, off + n);
    off += n;
    return v;
  };

  const num = i32();
  const num2 = i32();
  const num3 = i32();
  if (num < 0 || num3 < 0) throw new Error(`parseSchemaDb: negative counts num=${num} num3=${num3}`);
  if (num > 1000 || num3 > 1000000) throw new Error(`parseSchemaDb: implausible counts num=${num} num3=${num3}`);

  const dict = new Map();
  for (let i = 0; i < num; i += 1) {
    const key = i32();
    const len = i32();
    dict.set(key, take(len, `dict[${key}] name`));
  }

  const schemas = [];
  for (let j = 0; j < num3; j += 1) {
    const group = i32();
    const c2 = i32();
    const c3 = i32();
    const c4 = i32();
    const c5 = i32();
    const c6 = i32();
    const name = take(c2, 'name').toString('utf8');
    const description = take(c3, 'description').toString('utf8');
    const icon = take(c4, 'icon').toString('utf8');
    const identifier = take(c5, 'identifier').toString('utf8');
    const fbs = take(c6, 'fbs_schema');
    schemas.push({ group, name, description, icon, identifier, fbs });
  }
  return { num, num2, num3, dict, schemas, trailing: plain.length - off };
}

function loadSchemaDb(filePath) {
  return decryptSchemaDb(fs.readFileSync(filePath));
}

// Locate Meta.Properties.db under an add-on input root. The input set nests the
// item folder one level deep, so try the observed layout first and fall back to a
// bounded recursive search.
function findSchemaDb(inputRoot) {
  const candidates = [
    path.join(inputRoot, 'Meta2_Release_Build', 'Meta2_Release_Build', 'Meta.Properties.db'),
    path.join(inputRoot, 'Meta2_Release_Build', 'Meta.Properties.db'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  const queue = [path.join(inputRoot, 'Meta2_Release_Build')];
  let visited = 0;
  while (queue.length && visited < 200) {
    const dir = queue.shift();
    visited += 1;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) queue.push(full);
      else if (entry.isFile() && entry.name === 'Meta.Properties.db') return full;
    }
  }
  return null;
}

function schemaDbToJson(db) {
  return {
    num: db.num,
    num2: db.num2,
    num3: db.num3,
    dict: [...db.dict.entries()],
    schemas: db.schemas.map((s) => ({
      group: s.group,
      name: s.name,
      description: s.description,
      icon: s.icon,
      identifier: s.identifier,
      fbs: s.fbs.toString('utf8'),
    })),
  };
}

module.exports = {
  SCHEMA_KEY,
  SCHEMA_IV,
  POST_XOR,
  decryptSchemaDb,
  encryptSchemaDb,
  parseSchemaDb,
  loadSchemaDb,
  findSchemaDb,
  schemaDbToJson,
};
