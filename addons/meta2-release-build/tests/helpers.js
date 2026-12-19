'use strict';

// Shared test helpers. Real inputs are env-gated; no absolute machine path is
// baked into the tests.

const path = require('path');
const schemaDb = require('../src/meta-schema-db');

const ADDONS_INPUT = process.env.AURORA_ADDONS_INPUT || null;
const EXTRACT = process.env.AURORA_2K26_EXTRACT || null;

function findInputDb() {
  if (!ADDONS_INPUT) return null;
  return schemaDb.findSchemaDb(ADDONS_INPUT);
}

function realJsfbPath(relative) {
  return EXTRACT ? path.join(EXTRACT, relative) : null;
}

function buildSyntheticSchemaDbPlain() {
  const chunks = [];
  const i32 = (v) => { const b = Buffer.alloc(4); b.writeInt32LE(v); chunks.push(b); };
  const str = (s) => { const b = Buffer.from(s, 'utf8'); i32(b.length); chunks.push(b); };
  const dict = [[0, 'WWE 2K25'], [1, 'WWE 2K26']];
  const schemas = [
    { group: 1, name: 'Alpha', description: 'first', icon: '', identifier: 'Alph', fbs: 'namespace T; table RootObject { a: uint; } root_type RootObject; file_identifier "Alph";' },
    { group: 1, name: 'Beta', description: 'second', icon: 'ico', identifier: 'Beta', fbs: 'namespace T; table RootObject { b: string; } root_type RootObject; file_identifier "Beta";' },
    { group: 2, name: 'Gamma', description: '', icon: '', identifier: 'Gamm', fbs: 'namespace T; table RootObject { c: int = -1; } root_type RootObject; file_identifier "Gamm";' },
  ];
  i32(dict.length); i32(80); i32(schemas.length);
  for (const [key, value] of dict) { i32(key); str(value); }
  for (const s of schemas) {
    const name = Buffer.from(s.name, 'utf8');
    const description = Buffer.from(s.description, 'utf8');
    const icon = Buffer.from(s.icon, 'utf8');
    const identifier = Buffer.from(s.identifier, 'utf8');
    const fbs = Buffer.from(s.fbs, 'utf8');
    i32(s.group);
    i32(name.length); i32(description.length); i32(icon.length); i32(identifier.length); i32(fbs.length);
    chunks.push(name, description, icon, identifier, fbs);
  }
  return Buffer.concat(chunks);
}

// Hand-laid-out FlatBuffers buffer for the synthetic schema in
// tests/meta-jsfb-codec.test.js. Every reference is forward-only; all three
// tables have their vtable AFTER the table (negative soff); the two Inner
// tables share one vtable; all name fields share one string.
function buildSyntheticJsfb(payloadType = 1) {
  const buf = Buffer.alloc(218, 0);
  const u32 = (o, v) => buf.writeUInt32LE(v >>> 0, o);
  const i32 = (o, v) => buf.writeInt32LE(v, o);
  const u16 = (o, v) => buf.writeUInt16LE(v, o);
  const u8 = (o, v) => buf.writeUInt8(v, o);

  u32(0, 8); // root table at 8
  buf.write('Test', 4, 'ascii');

  // Outer table @8, osize 28, vtable @120 (soff = -112)
  i32(8, 8 - 120);
  u32(12, 7); // id
  u32(16, 208 - 16); // name -> string @208
  u32(20, 160 - 20); // inner -> Inner @160
  u32(24, 80 - 24); // items -> vector @80
  u8(28, payloadType); // payload type
  u32(32, (payloadType === 2 ? 192 : 160) - 32); // payload value

  // items vector @80
  u32(80, 2);
  u32(84, 160 - 84);
  u32(88, 172 - 88);

  // Outer vtable @120: 6 slots, osize 28
  u16(120, 4 + 2 * 6);
  u16(122, 28);
  [4, 8, 12, 16, 20, 24].forEach((rel, i) => u16(124 + i * 2, rel));

  // Inner table @160, osize 12, vtable @184 (soff = -24)
  i32(160, 160 - 184);
  u32(164, 208 - 164); // name -> shared string
  i32(168, 42); // value

  // Inner table @172, osize 12, same vtable @184 (soff = -12)
  i32(172, 172 - 184);
  u32(176, 208 - 176);
  i32(180, 43);

  // Inner vtable @184: 2 slots, osize 12
  u16(184, 4 + 2 * 2);
  u16(186, 12);
  u16(188, 4);
  u16(190, 8);

  // Other table @192, osize 8, vtable @200 (soff = -8)
  i32(192, 192 - 200);
  u32(196, 9); // tag

  // Other vtable @200: 1 slot, osize 8
  u16(200, 4 + 2 * 1);
  u16(202, 8);
  u16(204, 4);

  // shared string "hello" @208
  u32(208, 5);
  buf.write('hello', 212, 'ascii');
  u8(217, 0);

  return buf;
}

const SYNTHETIC_SCHEMA_FBS = `namespace Test;

table Inner {
  name: string;
  value: int = -1;
}

table Other {
  tag: uint;
}

union Payload {
  Inner = 1,
  Other = 2
}

table Outer {
  id: uint;
  name: string;
  inner: Inner;
  items: [Inner];
  payload: Payload;
}

root_type Outer;
file_identifier "Test";
file_extension "jsfb";
`;

module.exports = {
  ADDONS_INPUT,
  EXTRACT,
  findInputDb,
  realJsfbPath,
  buildSyntheticSchemaDbPlain,
  buildSyntheticJsfb,
  SYNTHETIC_SCHEMA_FBS,
};
