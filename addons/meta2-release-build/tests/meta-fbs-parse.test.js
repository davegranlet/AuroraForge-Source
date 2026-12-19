'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseAndResolve } = require('../src/meta-fbs-parse');
const { findInputDb } = require('./helpers');

const SYNTHETIC = `namespace Test;

enum Color : byte {
  Red = -1,
  Green = 0,
  Blue = 1,
}

struct Vec2 {
  x: float;
  y: float;
}

table Inner {
  name: string;
  value: int = -1;
}

union Payload {
  Inner = 1,
  Other = 2,
}

table Other {
  tag: uint;
}

table Ids {
  a: uint (deprecated);
  b: uint (id: 5);
  c: uint;
}

table Outer {
  id: uint;
  name: string;
  inner: Inner;
  items: [Inner];
  pair: Vec2;
  color: Color = -1;
  payload: Payload;
  after: ushort;
}

root_type Outer;
file_identifier "Test";
file_extension "jsfb";
`;

test('fbs parse: namespace, root type and file identifier', () => {
  const schema = parseAndResolve(SYNTHETIC);
  assert.equal(schema.namespace, 'Test');
  assert.equal(schema.rootType, 'Outer');
  assert.equal(schema.fileIdentifier, 'Test');
  assert.equal(schema.fileExtension, 'jsfb');
});

test('fbs parse: scalar, enum and struct layouts', () => {
  const schema = parseAndResolve(SYNTHETIC);
  const color = schema.enums.get('Color');
  assert.equal(color.kind, 'enum');
  assert.equal(color.base.name, 'byte');
  assert.equal(color.size, 1);
  assert.equal(color.signed, true);
  assert.deepEqual([...color.values.entries()], [['Red', -1], ['Green', 0], ['Blue', 1]]);

  const vec = schema.structs.get('Vec2');
  assert.equal(vec.size, 8);
  assert.equal(vec.alignment, 4);
  assert.deepEqual(vec.fields.map((f) => [f.name, f.offset, f.size]), [['x', 0, 4], ['y', 4, 4]]);
});

test('fbs parse: union consumes two vtable slots', () => {
  const schema = parseAndResolve(SYNTHETIC);
  const outer = schema.tables.get('Outer');
  const byName = new Map(outer.fields.map((f) => [f.name, f]));
  assert.equal(byName.get('id').id, 0);
  assert.equal(byName.get('name').id, 1);
  assert.equal(byName.get('inner').id, 2);
  assert.equal(byName.get('items').id, 3);
  assert.equal(byName.get('pair').id, 4);
  assert.equal(byName.get('color').id, 5);
  const payload = byName.get('payload');
  assert.equal(payload.union, true);
  assert.equal(payload.typeId, 6);
  assert.equal(payload.valueId, 7);
  assert.equal(byName.get('after').id, 8);

  const union = schema.unions.get('Payload');
  assert.equal(union.base.name, 'ubyte');
  assert.deepEqual([...union.values.entries()], [['Inner', 1], ['Other', 2]]);
});

test('fbs parse: deprecated and explicit id fields', () => {
  const schema = parseAndResolve(SYNTHETIC);
  const ids = schema.tables.get('Ids');
  const byName = new Map(ids.fields.map((f) => [f.name, f]));
  assert.equal(byName.get('a').id, 0);
  assert.equal(byName.get('a').deprecated, true);
  assert.equal(byName.get('b').id, 5);
  assert.equal(byName.get('c').id, 6, 'implicit id continues after an explicit id');
});

test('fbs parse: vector element types', () => {
  const schema = parseAndResolve(SYNTHETIC);
  const outer = schema.tables.get('Outer');
  const items = outer.fields.find((f) => f.name === 'items');
  assert.equal(items.type.kind, 'vector');
  assert.equal(items.type.elem.kind, 'table');
  assert.equal(items.type.elem.name, 'Inner');
});

test('fbs parse: comments, tabs and blank lines are tolerated', () => {
  const schema = parseAndResolve(`// leading comment
namespace T; /* block */
table Root {
	a: uint;	// tab indented
	b: int = -1;
}
root_type Root;
`);
  assert.equal(schema.tables.get('Root').fields.length, 2);
});

test('fbs parse: unknown type is rejected', () => {
  assert.throws(() => parseAndResolve('table Root { a: Missing; } root_type Root;'), /unknown type 'Missing'/);
});

test('real schema DB: every .fbs parses (env-gated)', { skip: !findInputDb() }, (t) => {
  const schemaDb = require('../src/meta-schema-db');
  const db = schemaDb.parseSchemaDb(schemaDb.loadSchemaDb(findInputDb()));
  assert.equal(db.schemas.length, 1589);
  let tables = 0;
  let structs = 0;
  let enums = 0;
  let unions = 0;
  let unionMembers = 0;
  let structMembers = 0;
  for (const entry of db.schemas) {
    const schema = parseAndResolve(entry.fbs.toString('utf8'));
    assert.equal(schema.fileIdentifier, entry.identifier, `${entry.name}: file_identifier mismatch`);
    assert.ok(schema.tables.has(schema.rootType), `${entry.name}: root_type ${schema.rootType} missing`);
    tables += schema.tables.size;
    structs += schema.structs.size;
    enums += schema.enums.size;
    unions += schema.unions.size;
    for (const [, union] of schema.unions) {
      for (const [member] of union.values) {
        unionMembers += 1;
        if (schema.structs.has(member)) structMembers += 1;
        else assert.ok(schema.tables.has(member), `${entry.name}: union member ${member} is neither table nor struct`);
      }
    }
  }
  assert.ok(tables > 5000, `expected thousands of tables, saw ${tables}`);
  assert.ok(unions > 100, `expected hundreds of unions, saw ${unions}`);
  assert.equal(structMembers, 0, 'no struct union members in this schema set');
  assert.ok(unionMembers > 800, `expected hundreds of union members, saw ${unionMembers}`);
});
