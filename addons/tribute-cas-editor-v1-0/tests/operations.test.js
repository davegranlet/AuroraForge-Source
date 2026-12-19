'use strict';
// Aurora Forge — editor operation tests (clean-room).

const test = require('node:test');
const assert = require('node:assert/strict');

const model = require('../src/attire-model.js');
const ops = require('../src/operations.js');

function shapedDoc() {
  const doc = model.createDocument({ schema: 1, cawSlotId: 0, cawType: 1 });
  model.ensureShape(doc);
  return doc;
}

function addPiece(doc, attire, layer, pieceIndex, id, category, partsNo, extra = {}) {
  doc.attires[attire].layers[layer].pieces.push(model.createPiece({
    pieceIndex, id, category, partsNo, enabled: 1, ...extra,
  }));
}

test('outfit slot mapping is attireIndex*2 + layerIndex', () => {
  assert.equal(model.outfitSlotName(0), 'Ring Attire 1');
  assert.equal(model.outfitSlotName(1), 'Entrance Attire 1');
  assert.equal(model.outfitSlotName(2), 'Ring Attire 2');
  assert.equal(model.outfitSlotName(3), 'Entrance Attire 2');
});

test('addPiece uses the first empty index and assigns max id + 1', () => {
  const doc = shapedDoc();
  addPiece(doc, 0, 0, 0, 0, 44, 7);
  addPiece(doc, 0, 0, 2, 5, 45, 1);
  const piece = ops.addPiece(doc, 0, 0, 46, 3);
  assert.equal(piece.pieceIndex, 1, 'first empty index is 1');
  assert.equal(piece.id, 6, 'max existing id is 5, so the new id is 6');
  assert.equal(piece.category, 46);
  assert.equal(piece.partsNo, 3);
  assert.equal(piece.enabled, 1);
  assert.equal(model.pieceOccupied(piece), true);
});

test('addPiece assigns id 0 to an empty layer', () => {
  const doc = shapedDoc();
  const piece = ops.addPiece(doc, 1, 1, 44, 7);
  assert.equal(piece.id, 0);
  assert.equal(piece.pieceIndex, 0);
});

test('addPiece refuses a full 60/60 layer', () => {
  const doc = shapedDoc();
  for (let i = 0; i < 60; i++) addPiece(doc, 0, 0, i, i, 44, 1);
  assert.throws(() => ops.addPiece(doc, 0, 0, 44, 2), (err) => {
    assert.equal(err.code, 'LAYER_FULL');
    assert.ok(err.message.includes('60/60'));
    return true;
  });
});

test('swapPiece replaces category/partsNo and preserves identity and appearance', () => {
  const doc = shapedDoc();
  addPiece(doc, 0, 0, 4, 12, 44, 7, { colors: ['#FF0000FF'], materials: [1, 2], scaleA: 0.75 });
  const swapped = ops.swapPiece(doc, 0, 0, 4, 45, 9);
  assert.equal(swapped.pieceIndex, 4);
  assert.equal(swapped.id, 12, 'id is preserved');
  assert.equal(swapped.category, 45);
  assert.equal(swapped.partsNo, 9);
  assert.equal(swapped.enabled, 1);
  assert.equal(swapped.scaleA, 0.75);
  assert.deepEqual(swapped.colors, ['#FF0000FF']);
  assert.deepEqual(swapped.materials, [1, 2]);
  assert.throws(() => ops.swapPiece(doc, 0, 0, 9, 45, 9), (err) => err.code === 'PIECE_NOT_FOUND');
});

test('removePiece deletes by pieceIndex and refuses a missing piece', () => {
  const doc = shapedDoc();
  addPiece(doc, 0, 0, 3, 0, 44, 7);
  addPiece(doc, 0, 0, 4, 1, 45, 1);
  assert.equal(ops.removePiece(doc, 0, 0, 3), true);
  assert.equal(doc.attires[0].layers[0].pieces.length, 1);
  assert.equal(doc.attires[0].layers[0].pieces[0].pieceIndex, 4);
  assert.throws(() => ops.removePiece(doc, 0, 0, 3), (err) => err.code === 'PIECE_NOT_FOUND');
});

test('copyFromPack copies the first occupied piece with the matching category', () => {
  const src = shapedDoc();
  addPiece(src, 0, 0, 3, 21, 44, 7, { colors: ['#11223344'], materials: [3], scaleB: 0.25 });
  addPiece(src, 0, 0, 7, 22, 44, 9);
  addPiece(src, 0, 0, 9, 23, 45, 1);

  const dst = shapedDoc();
  addPiece(dst, 0, 0, 2, 8, 46, 1);

  const result = ops.copyFromPack(src, dst, 0, 0, 2, 44);
  assert.equal(result.source.pieceIndex, 3, 'first matching piece by pieceIndex');
  assert.equal(result.piece.pieceIndex, 2, 'destination slot is reused');
  assert.equal(result.piece.id, 21, 'id is preserved');
  assert.equal(result.piece.category, 44);
  assert.equal(result.piece.partsNo, 7);
  assert.deepEqual(result.piece.colors, ['#11223344']);
  assert.deepEqual(result.piece.materials, [3]);
  assert.equal(result.piece.scaleB, 0.25);
  assert.equal(dst.attires[0].layers[0].pieces.length, 1, 'destination piece is replaced, not duplicated');

  assert.throws(() => ops.copyFromPack(src, dst, 0, 0, 2, 999), (err) => err.code === 'NO_CATEGORY_MATCH');
  assert.throws(() => ops.copyFromPack(src, dst, 0, 0, 5, 44), (err) => err.code === 'PIECE_NOT_FOUND');
});

test('copyPiece replaces the destination slot and preserves null appearance', () => {
  const src = shapedDoc();
  addPiece(src, 1, 1, 6, 31, 44, 7);
  const dst = shapedDoc();
  addPiece(dst, 0, 1, 1, 4, 45, 1);
  const result = ops.copyPiece(src, 1, 1, 6, dst, 0, 1, 1);
  assert.equal(result.piece.pieceIndex, 1);
  assert.equal(result.piece.id, 31);
  assert.equal(result.piece.colors, null);
  assert.equal(result.piece.materials, null);
  assert.throws(() => ops.copyPiece(src, 1, 1, 99, dst, 0, 1, 1), (err) => err.code === 'SOURCE_PIECE_NOT_FOUND');
});

test('setAppearance materializes colours and materials', () => {
  const doc = shapedDoc();
  addPiece(doc, 0, 0, 0, 0, 44, 7);
  const piece = ops.setAppearance(doc, 0, 0, 0, { colors: ['#FF0000'], materials: [99] });
  assert.deepEqual(piece.colors, ['#FF0000FF', '#FFFFFFFF', '#FFFFFFFF', '#FFFFFFFF']);
  assert.deepEqual(piece.materials, [16, 0, 0, 0]);
  assert.throws(() => ops.setAppearance(doc, 0, 0, 9, { colors: ['#FFFFFFFF'] }), (err) => err.code === 'PIECE_NOT_FOUND');
  assert.throws(() => ops.setAppearance(doc, 0, 0, 0, { colors: 'nope' }), (err) => err.code === 'BAD_COLORS');
});

test('preconditions reject bad attire/layer indices', () => {
  const doc = shapedDoc();
  for (const [attire, layer] of [[-1, 0], [2, 0], [0, -1], [0, 2], [1.5, 0]]) {
    assert.throws(() => ops.addPiece(doc, attire, layer, 44, 7), (err) => err.code === 'BAD_ATTIRE' || err.code === 'BAD_LAYER');
    assert.throws(() => ops.listOccupied(doc, attire, layer), (err) => err.code === 'BAD_ATTIRE' || err.code === 'BAD_LAYER');
  }
});

test('listOccupied is ordered by pieceIndex and counts only occupied pieces', () => {
  const doc = shapedDoc();
  addPiece(doc, 0, 0, 5, 0, 44, 7);
  addPiece(doc, 0, 0, 2, 1, 45, 1);
  addPiece(doc, 0, 0, 9, -1, 46, 1); // id -1 -> not occupied
  addPiece(doc, 0, 0, 4, 2, 47, 0); // partsNo 0 -> not occupied
  const occupied = ops.listOccupied(doc, 0, 0);
  assert.deepEqual(occupied.map((p) => p.pieceIndex), [2, 5]);
  assert.equal(ops.countOccupied(doc), 2);
});
