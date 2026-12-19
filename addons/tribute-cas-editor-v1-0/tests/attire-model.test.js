'use strict';
// Aurora Forge — attire document model and JSON codec tests (clean-room).

const test = require('node:test');
const assert = require('node:assert/strict');

const model = require('../src/attire-model.js');

function shapedDoc() {
  const doc = model.createDocument({ schema: 1, cawSlotId: 0, cawType: 1 });
  model.ensureShape(doc);
  return doc;
}

test('piece defaults and the occupancy rule', () => {
  const piece = model.createPiece();
  assert.equal(piece.pieceIndex, 0);
  assert.equal(piece.id, -1);
  assert.equal(piece.category, -1);
  assert.equal(piece.partsNo, 0);
  assert.equal(piece.enabled, 0);
  assert.equal(piece.scaleA, 0.5);
  assert.equal(piece.scaleB, 0.5);
  assert.equal(piece.scaleC, 1);
  assert.equal(piece.colors, null);
  assert.equal(piece.materials, null);
  assert.equal(model.pieceOccupied(piece), false);

  assert.equal(model.pieceOccupied(model.createPiece({ id: 0, partsNo: 0 })), false);
  assert.equal(model.pieceOccupied(model.createPiece({ id: -1, partsNo: 5 })), false);
  assert.equal(model.pieceOccupied(model.createPiece({ id: 0, partsNo: 5 })), true);
});

test('material table has 17 entries and clamps out-of-range indices', () => {
  assert.equal(model.MATERIAL_NAMES.length, 17);
  assert.equal(model.MATERIAL_NAMES[0], 'DEFAULT');
  assert.equal(model.MATERIAL_NAMES[16], 'BLACK LIGHT');
  assert.equal(model.clampMaterialIndex(-5), 0);
  assert.equal(model.clampMaterialIndex(0), 0);
  assert.equal(model.clampMaterialIndex(16), 16);
  assert.equal(model.clampMaterialIndex(99), 16);
});

test('colour parsing and #BBGGRRAA formatting', () => {
  assert.equal(model.parseColor('#FF0000'), 0xff0000ff);
  assert.equal(model.parseColor('FF0000'), 0xff0000ff);
  assert.equal(model.parseColor('#FF0000FF'), 0xff0000ff);
  assert.equal(model.parseColor('#00FF0080'), 0x00ff0080);
  assert.equal(model.parseColor('#GGGGGGGG'), null);
  assert.equal(model.parseColor('#12345'), null);
  assert.equal(model.parseColor('#123456789'), null);
  assert.equal(model.parseColor(''), null);
  assert.equal(model.parseColor(null), null);
  assert.equal(model.formatColor(0xff0000ff), '#FF0000FF');
  assert.equal(model.formatColor(0xffffffff), '#FFFFFFFF');
});

test('float formatting matches shortest round-trippable single precision', () => {
  assert.equal(model.formatFloat32(0.5), '0.5');
  assert.equal(model.formatFloat32(1), '1');
  assert.equal(model.formatFloat32(1.5), '1.5');
  assert.equal(model.formatFloat32(0.1), '0.1');
  assert.equal(model.formatFloat32(0.3), '0.3');
  assert.equal(model.formatFloat32(Math.fround(0.3)), '0.3');
  assert.equal(model.formatFloat32(0.30000001192092896), '0.3');
});

test('canonical serialization: property order, 2-space indent, null omitted, no trailing newline', () => {
  const doc = shapedDoc();
  const json = model.serializeDocument(doc);
  const expected = [
    '{',
    '  "schema": 1,',
    '  "cawSlotId": 0,',
    '  "cawType": 1,',
    '  "attires": [',
    '    {',
    '      "layers": [',
    '        {',
    '          "pieces": []',
    '        },',
    '        {',
    '          "pieces": []',
    '        }',
    '      ]',
    '    },',
    '    {',
    '      "layers": [',
    '        {',
    '          "pieces": []',
    '        },',
    '        {',
    '          "pieces": []',
    '        }',
    '      ]',
    '    }',
    '  ]',
    '}',
  ].join('\n');
  assert.equal(json, expected);
  assert.ok(!json.endsWith('\n'));
  assert.ok(json.indexOf('"schema"') < json.indexOf('"cawSlotId"'));
  assert.ok(json.indexOf('"cawSlotId"') < json.indexOf('"cawType"'));
  assert.ok(json.indexOf('"cawType"') < json.indexOf('"attires"'));
});

test('serialization omits null colours/materials and writes floats canonically', () => {
  const doc = shapedDoc();
  doc.attires[0].layers[0].pieces.push(model.createPiece({
    pieceIndex: 0, id: 0, category: 44, partsNo: 7, enabled: 1, scaleA: 0.5, scaleB: 0.5, scaleC: 1,
  }));
  const json = model.serializeDocument(doc);
  assert.ok(json.includes('"pieceIndex": 0'));
  assert.ok(json.includes('"enabled": 1'));
  assert.ok(json.includes('"scaleA": 0.5'));
  assert.ok(!json.includes('"colors"'));
  assert.ok(!json.includes('"materials"'));
});

test('schema detection follows non-empty appearance lists', () => {
  const doc = shapedDoc();
  assert.equal(model.detectSchema(doc), 1);
  doc.attires[0].layers[0].pieces.push(model.createPiece({ pieceIndex: 0, colors: [] }));
  assert.equal(model.detectSchema(doc), 1, 'empty colours list is not appearance');
  doc.attires[0].layers[0].pieces[0].colors = ['#FFFFFFFF'];
  assert.equal(model.detectSchema(doc), 2);
  doc.attires[0].layers[0].pieces[0].colors = null;
  doc.attires[0].layers[0].pieces[0].materials = [0];
  assert.equal(model.detectSchema(doc), 2);
});

test('ensureShape pads to 2 attires x 2 layers and normalises empty appearance lists', () => {
  const doc = model.createDocument();
  model.ensureShape(doc);
  assert.equal(doc.attires.length, 2);
  for (const slot of doc.attires) assert.equal(slot.layers.length, 2);

  const doc2 = model.createDocument({ attires: [{ layers: [{ pieces: [{ colors: [], materials: [] }] }] }] });
  model.normalizeDocument(doc2);
  assert.equal(doc2.attires.length, 2);
  assert.equal(doc2.attires[0].layers.length, 2);
  const piece = doc2.attires[0].layers[0].pieces[0];
  assert.equal(piece.colors, null);
  assert.equal(piece.materials, null);
});

test('materialize pads, truncates, clamps and formats appearance', () => {
  const piece = model.createPiece({ colors: ['#FF0000'], materials: [1] });
  model.materializePiece(piece);
  assert.deepEqual(piece.colors, ['#FF0000FF', '#FFFFFFFF', '#FFFFFFFF', '#FFFFFFFF']);
  assert.deepEqual(piece.materials, [1, 0, 0, 0]);

  const long = model.createPiece({ colors: ['#01020304', '#05060708', '#090A0B0C', '#0D0E0F10', '#11121314'], materials: [1, 2, 3, 4, 5] });
  model.materializePiece(long);
  assert.equal(long.colors.length, 4);
  assert.equal(long.materials.length, 4);

  const clamped = model.createPiece({ materials: [-5, 99, 0, 16] });
  model.materializePiece(clamped);
  assert.deepEqual(clamped.materials, [0, 16, 0, 16]);

  const invalid = model.createPiece({ colors: ['not-a-color'] });
  model.materializePiece(invalid);
  assert.equal(invalid.colors[0], '#FFFFFFFF');
});

test('openDocument parses, normalises and refuses invalid documents', () => {
  const json = JSON.stringify({
    schema: 2,
    cawSlotId: 3,
    cawType: 1,
    attires: [
      { layers: [{ pieces: [{ pieceIndex: 0, id: 0, category: 44, partsNo: 7, enabled: 1, colors: ['#FF0000FF'], materials: [1] }] }] },
    ],
  });
  const doc = model.openDocument(json);
  assert.equal(doc.schema, 2);
  assert.equal(doc.cawSlotId, 3);
  assert.equal(doc.cawType, 1);
  assert.equal(doc.attires.length, 2);
  assert.equal(doc.attires[0].layers.length, 2);
  assert.equal(doc.attires[0].layers[0].pieces.length, 1);
  assert.equal(model.pieceOccupied(doc.attires[0].layers[0].pieces[0]), true);

  const refusals = [
    ['BAD_SCHEMA', { schema: 3, attires: [] }],
    ['TOO_MANY_ATTIRES', { schema: 1, attires: [{}, {}, {}] }],
    ['TOO_MANY_LAYERS', { schema: 1, attires: [{ layers: [{}, {}, {}] }] }],
    ['TOO_MANY_PIECES', { schema: 1, attires: [{ layers: [{ pieces: Array.from({ length: 61 }, () => ({ pieceIndex: 0 })) }] }] }],
    ['DUPLICATE_PIECE_INDEX', { schema: 1, attires: [{ layers: [{ pieces: [{ pieceIndex: 1 }, { pieceIndex: 1 }] }] }] }],
    ['PIECE_INDEX_RANGE', { schema: 1, attires: [{ layers: [{ pieces: [{ pieceIndex: 60 }] }] }] }],
    ['BAD_PIECE_INDEX_TYPE', { schema: 1, attires: [{ layers: [{ pieces: [{ pieceIndex: '0' }] }] }] }],
    ['COLORS_LENGTH', { schema: 1, attires: [{ layers: [{ pieces: [{ colors: ['#FFFFFFFF', '#FFFFFFFF', '#FFFFFFFF', '#FFFFFFFF', '#FFFFFFFF'] }] }] }] }],
    ['BAD_COLOR', { schema: 1, attires: [{ layers: [{ pieces: [{ colors: ['nope'] }] }] }] }],
    ['MATERIALS_LENGTH', { schema: 1, attires: [{ layers: [{ pieces: [{ materials: [0, 0, 0, 0, 0] }] }] }] }],
    ['BAD_MATERIAL_TYPE', { schema: 1, attires: [{ layers: [{ pieces: [{ materials: ['1'] }] }] }] }],
  ];
  for (const [code, bad] of refusals) {
    assert.throws(() => model.openDocument(JSON.stringify(bad)), (err) => {
      assert.equal(err.code, 'VALIDATION');
      assert.ok(Array.isArray(err.details));
      assert.equal(err.details[0].code, code, `expected ${code}, got ${err.details[0].code}`);
      return true;
    }, `expected ${code}`);
  }

  assert.throws(() => model.openDocument('{not json'), (err) => err.code === 'JSON_PARSE');
});

test('validateDocument warns about shape padding and material clamping', () => {
  const doc = model.createDocument({ attires: [{ layers: [{ pieces: [model.createPiece({ materials: [99] })] }] }] });
  const { errors, warnings } = model.validateDocument(doc);
  assert.equal(errors.length, 0);
  assert.ok(warnings.some((w) => w.code === 'SHAPE_PADDED'));
  assert.ok(warnings.some((w) => w.code === 'MATERIAL_CLAMPED'));
});

test('prepareForSave sets schema and pack ids and serializes', () => {
  const doc = shapedDoc();
  doc.attires[1].layers[1].pieces.push(model.createPiece({
    pieceIndex: 0, id: 4, category: 44, partsNo: 2, enabled: 1, colors: ['#00FF00FF'], materials: [2],
  }));
  const json = model.prepareForSave(doc, { cawSlotId: 77, cawType: 9 });
  assert.equal(doc.schema, 2);
  assert.equal(doc.cawSlotId, 77);
  assert.equal(doc.cawType, 9);
  const parsed = JSON.parse(json);
  assert.equal(parsed.schema, 2);
  assert.equal(parsed.cawSlotId, 77);
  assert.equal(parsed.cawType, 9);
  assert.deepEqual(parsed.attires[1].layers[1].pieces[0].colors, ['#00FF00FF']);
  assert.deepEqual(parsed.attires[1].layers[1].pieces[0].materials, [2]);
});

test('JSON codec round-trips a populated document byte-identically', () => {
  const doc = shapedDoc();
  doc.schema = 2;
  doc.cawSlotId = 5;
  doc.cawType = 2;
  doc.attires[0].layers[0].pieces.push(model.createPiece({
    pieceIndex: 0, id: 0, category: 44, partsNo: 7, enabled: 1,
    colors: ['#FF0000FF', '#00FF00FF'], materials: [1, 16],
  }));
  doc.attires[1].layers[1].pieces.push(model.createPiece({ pieceIndex: 59, id: 9, category: 46, partsNo: 1 }));
  const json = model.serializeDocument(doc);
  const reopened = model.openDocument(json);
  assert.equal(model.serializeDocument(reopened), json);
});
