'use strict';
// Aurora Forge — CAW attire editor operations (clean-room).
//
// Implements the operations from SPEC §7 with explicit preconditions:
// swap, add, remove, copy-between-packs and appearance editing over the
// 4 outfit slots x 60-piece layers of the attire model.
//
// Preconditions are enforced, not silently repaired: an operation on a
// missing piece, a full layer, a bad slot index or a non-matching copy source
// fails with an OperationError instead of inventing state.

const {
  MAX_PIECES,
  createPiece,
  ensureShape,
  pieceOccupied,
  outfitSlotName,
} = require('./attire-model.js');

class OperationError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'OperationError';
    this.code = code;
  }
}

function assertSlot(doc, attire, layer) {
  if (!Number.isInteger(attire) || attire < 0 || attire > 1) {
    throw new OperationError('BAD_ATTIRE', `attire index ${attire} is outside 0..1`);
  }
  if (!Number.isInteger(layer) || layer < 0 || layer > 1) {
    throw new OperationError('BAD_LAYER', `layer index ${layer} is outside 0..1`);
  }
  if (!doc || !Array.isArray(doc.attires) || !doc.attires[attire] ||
      !Array.isArray(doc.attires[attire].layers) || !doc.attires[attire].layers[layer]) {
    throw new OperationError('BAD_SHAPE', 'attire document does not have 2 attires x 2 layers');
  }
}

function getLayer(doc, attire, layer) {
  assertSlot(doc, attire, layer);
  return doc.attires[attire].layers[layer];
}

function findPiece(layer, pieceIndex) {
  if (!Number.isInteger(pieceIndex)) {
    throw new OperationError('BAD_PIECE_INDEX', `pieceIndex ${pieceIndex} is not an integer`);
  }
  return layer.pieces.find((p) => p.pieceIndex === pieceIndex) || null;
}

function firstEmptyIndex(layer) {
  const used = new Set(layer.pieces.map((p) => p.pieceIndex));
  for (let i = 0; i < MAX_PIECES; i++) {
    if (!used.has(i)) return i;
  }
  return -1;
}

// SPEC §6.5: a new piece gets id = max(existing ids) + 1 (0 if none).
function nextPieceId(layer) {
  let max = -1;
  for (const piece of layer.pieces) {
    if (piece.id > max) max = piece.id;
  }
  return max + 1;
}

function listOccupied(doc, attire, layer) {
  const layerObj = getLayer(doc, attire, layer);
  return layerObj.pieces.filter(pieceOccupied).sort((a, b) => a.pieceIndex - b.pieceIndex);
}

function countOccupied(doc) {
  let total = 0;
  for (let a = 0; a < 2; a++) {
    for (let l = 0; l < 2; l++) total += listOccupied(doc, a, l).length;
  }
  return total;
}

// Add: place a catalog part at the first empty index (SPEC §6.3/§7).
function addPiece(doc, attire, layer, category, partsNo) {
  ensureShape(doc);
  const layerObj = getLayer(doc, attire, layer);
  if (!Number.isInteger(category)) throw new OperationError('BAD_CATEGORY', 'category must be an integer');
  if (!Number.isInteger(partsNo)) throw new OperationError('BAD_PARTSNO', 'partsNo must be an integer');
  const index = firstEmptyIndex(layerObj);
  if (index < 0) {
    throw new OperationError('LAYER_FULL', `outfit slot ${outfitSlotName(attire * 2 + layer)} has no empty slot (60/60)`);
  }
  const piece = createPiece({
    pieceIndex: index,
    id: nextPieceId(layerObj),
    category,
    partsNo,
    enabled: 1,
  });
  layerObj.pieces.push(piece);
  return piece;
}

// Swap: replace the selected piece's category/partsNo at its pieceIndex.
// Precondition: the piece must already exist (the reference UI only reaches
// this operation from a selected, equipped piece).
function swapPiece(doc, attire, layer, pieceIndex, category, partsNo) {
  ensureShape(doc);
  const layerObj = getLayer(doc, attire, layer);
  if (!Number.isInteger(pieceIndex) || pieceIndex < 0 || pieceIndex >= MAX_PIECES) {
    throw new OperationError('BAD_PIECE_INDEX', `pieceIndex ${pieceIndex} is outside 0..${MAX_PIECES - 1}`);
  }
  if (!Number.isInteger(category)) throw new OperationError('BAD_CATEGORY', 'category must be an integer');
  if (!Number.isInteger(partsNo)) throw new OperationError('BAD_PARTSNO', 'partsNo must be an integer');
  const piece = findPiece(layerObj, pieceIndex);
  if (!piece) {
    throw new OperationError('PIECE_NOT_FOUND', `no piece at pieceIndex ${pieceIndex} in ${outfitSlotName(attire * 2 + layer)}`);
  }
  piece.category = category;
  piece.partsNo = partsNo;
  piece.enabled = 1;
  return piece;
}

// Remove: delete the piece at pieceIndex. Precondition: it must exist.
function removePiece(doc, attire, layer, pieceIndex) {
  ensureShape(doc);
  const layerObj = getLayer(doc, attire, layer);
  if (!Number.isInteger(pieceIndex)) {
    throw new OperationError('BAD_PIECE_INDEX', `pieceIndex ${pieceIndex} is not an integer`);
  }
  const index = layerObj.pieces.findIndex((p) => p.pieceIndex === pieceIndex);
  if (index < 0) {
    throw new OperationError('PIECE_NOT_FOUND', `no piece at pieceIndex ${pieceIndex} in ${outfitSlotName(attire * 2 + layer)}`);
  }
  layerObj.pieces.splice(index, 1);
  return true;
}

// Appearance: 4 colour channels + 4 material indices for the selected piece.
// Materialize pads/truncates/clamps/formats per SPEC §6.6.
function setAppearance(doc, attire, layer, pieceIndex, appearance) {
  ensureShape(doc);
  const layerObj = getLayer(doc, attire, layer);
  const piece = findPiece(layerObj, pieceIndex);
  if (!piece) {
    throw new OperationError('PIECE_NOT_FOUND', `no piece at pieceIndex ${pieceIndex} in ${outfitSlotName(attire * 2 + layer)}`);
  }
  if (appearance && appearance.colors !== undefined) {
    if (appearance.colors !== null && !Array.isArray(appearance.colors)) {
      throw new OperationError('BAD_COLORS', 'colors must be an array or null');
    }
    piece.colors = appearance.colors === null ? null : [...appearance.colors];
  }
  if (appearance && appearance.materials !== undefined) {
    if (appearance.materials !== null && !Array.isArray(appearance.materials)) {
      throw new OperationError('BAD_MATERIALS', 'materials must be an array or null');
    }
    piece.materials = appearance.materials === null ? null : [...appearance.materials];
  }
  const { materializePiece } = require('./attire-model.js');
  materializePiece(piece);
  return piece;
}

// Low-level copy used by the UI: copy a specific source piece into a
// destination slot, preserving id/category/partsNo/enabled/scales/colours/
// materials (SPEC §6.5/§7).
function copyPiece(srcDoc, srcAttire, srcLayer, srcPieceIndex, dstDoc, dstAttire, dstLayer, dstPieceIndex) {
  ensureShape(srcDoc);
  ensureShape(dstDoc);
  const srcLayerObj = getLayer(srcDoc, srcAttire, srcLayer);
  const dstLayerObj = getLayer(dstDoc, dstAttire, dstLayer);
  const source = findPiece(srcLayerObj, srcPieceIndex);
  if (!source) {
    throw new OperationError('SOURCE_PIECE_NOT_FOUND', `no piece at source pieceIndex ${srcPieceIndex}`);
  }
  if (!Number.isInteger(dstPieceIndex) || dstPieceIndex < 0 || dstPieceIndex >= MAX_PIECES) {
    throw new OperationError('BAD_PIECE_INDEX', `pieceIndex ${dstPieceIndex} is outside 0..${MAX_PIECES - 1}`);
  }
  const kept = createPiece({
    pieceIndex: dstPieceIndex,
    id: source.id,
    category: source.category,
    partsNo: source.partsNo,
    enabled: source.enabled,
    scaleA: source.scaleA,
    scaleB: source.scaleB,
    scaleC: source.scaleC,
    colors: Array.isArray(source.colors) ? [...source.colors] : null,
    materials: Array.isArray(source.materials) ? [...source.materials] : null,
  });
  const dstIndex = dstLayerObj.pieces.findIndex((p) => p.pieceIndex === dstPieceIndex);
  if (dstIndex >= 0) dstLayerObj.pieces.splice(dstIndex, 1);
  dstLayerObj.pieces.push(kept);
  return { source, piece: kept };
}

// Copy from a second open pack: find the first occupied piece with the matching
// category in the source slot (ordered by pieceIndex) and copy it into the
// selected destination slot (SPEC §7).
function copyFromPack(srcDoc, dstDoc, attire, layer, dstPieceIndex, category) {
  ensureShape(srcDoc);
  ensureShape(dstDoc);
  if (!Number.isInteger(category)) throw new OperationError('BAD_CATEGORY', 'category must be an integer');
  const dstLayer = getLayer(dstDoc, attire, layer);
  if (!findPiece(dstLayer, dstPieceIndex)) {
    throw new OperationError('PIECE_NOT_FOUND', `no piece at destination pieceIndex ${dstPieceIndex}`);
  }
  const match = listOccupied(srcDoc, attire, layer).find((p) => p.category === category);
  if (!match) {
    throw new OperationError('NO_CATEGORY_MATCH', `copy source has no occupied piece in category ${category}`);
  }
  return copyPiece(srcDoc, attire, layer, match.pieceIndex, dstDoc, attire, layer, dstPieceIndex);
}

module.exports = {
  OperationError,
  assertSlot,
  getLayer,
  findPiece,
  firstEmptyIndex,
  nextPieceId,
  listOccupied,
  countOccupied,
  addPiece,
  swapPiece,
  removePiece,
  setAppearance,
  copyPiece,
  copyFromPack,
};
