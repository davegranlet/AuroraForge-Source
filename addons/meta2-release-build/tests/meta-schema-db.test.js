'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const schemaDb = require('../src/meta-schema-db');
const { findInputDb, buildSyntheticSchemaDbPlain } = require('./helpers');

test('synthetic schema DB: encrypt -> decrypt -> parse round-trips', () => {
  const plain = buildSyntheticSchemaDbPlain();
  const encrypted = schemaDb.encryptSchemaDb(plain);
  assert.equal(encrypted.length % 16, 0, 'AES-CBC ciphertext is block aligned');
  assert.notEqual(encrypted.toString('hex'), plain.toString('hex'), 'ciphertext differs from plaintext');

  const recovered = schemaDb.decryptSchemaDb(encrypted);
  assert.equal(recovered.toString('hex'), plain.toString('hex'), 'decrypt inverts encrypt');

  const db = schemaDb.parseSchemaDb(recovered);
  assert.equal(db.num, 2);
  assert.equal(db.num2, 80);
  assert.equal(db.num3, 3);
  assert.deepEqual(db.dict.get(0).toString('utf8'), 'WWE 2K25');
  assert.deepEqual(db.dict.get(1).toString('utf8'), 'WWE 2K26');
  assert.equal(db.schemas.length, 3);
  assert.equal(db.schemas[0].identifier, 'Alph');
  assert.equal(db.schemas[0].name, 'Alpha');
  assert.equal(db.schemas[0].fbs.toString('utf8').includes('file_identifier "Alph"'), true);
  assert.equal(db.schemas[2].group, 2);
  assert.equal(db.trailing, 0);
});

test('synthetic schema DB: corrupt ciphertext is rejected', () => {
  const encrypted = schemaDb.encryptSchemaDb(buildSyntheticSchemaDbPlain());
  encrypted[encrypted.length - 1] ^= 0xff;
  assert.throws(() => schemaDb.decryptSchemaDb(encrypted), /bad|padding|decrypt/i);
});

test('synthetic schema DB: truncated plaintext is rejected', () => {
  const plain = buildSyntheticSchemaDbPlain();
  assert.throws(() => schemaDb.parseSchemaDb(plain.subarray(0, 20)), /truncated|bad length/);
});

test('real Meta.Properties.db: decrypt and parse (env-gated)', { skip: !findInputDb() }, (t) => {
  const dbPath = findInputDb();
  const db = schemaDb.parseSchemaDb(schemaDb.loadSchemaDb(dbPath));
  assert.equal(db.num, 5);
  assert.equal(db.num2, 80);
  assert.equal(db.num3, 1589);
  assert.equal(db.schemas.length, 1589);
  assert.deepEqual([...db.dict.entries()].map(([k, v]) => [k, v.toString('utf8')]), [
    [0, 'WWE 2K22'],
    [1, 'WWE 2K23'],
    [2, 'WWE 2K24'],
    [3, 'WWE 2K25'],
    [4, 'WWE 2K26'],
  ]);
  const group4 = db.schemas.filter((s) => s.group === 4);
  assert.equal(group4.length, 1166);
  assert.equal(new Set(group4.map((s) => s.name)).size, 190);
  assert.equal(new Set(group4.map((s) => s.identifier)).size, 100);
  assert.equal(db.trailing, 0);
  const entrance = group4.find((s) => s.name === 'EntranceListData_WWE2K26');
  assert.ok(entrance, 'EntranceListData_WWE2K26 present');
  assert.equal(entrance.identifier, 'Entr');
  assert.match(entrance.fbs.toString('utf8'), /root_type RootObject;/);
});
