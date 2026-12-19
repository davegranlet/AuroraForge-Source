'use strict';
// Aurora Forge — CAW attire document model and JSON codec (clean-room).
//
// Implements the attire JSON schema and the editor invariants from
// addons/tribute-cas-editor-v1-0/SPEC.md §3-§6:
//   4 outfit slots (2 attires x 2 layers), up to 60 pieces per layer,
//   4 colour channels (#BBGGRRAA) and 4 material indices (0..16) per piece,
//   occupancy = (id != -1 && partsNo != 0).
//
// Normalisation that the format itself defines (shape padding, empty-list
// nulling, material clamping, colour formatting) is separated from strict
// invariant checks. The strict checks refuse invalid documents instead of
// silently repairing them.

const MAX_ATTIRES = 2;
const MAX_LAYERS = 2;
const MAX_PIECES = 60;
const MAX_APPEARANCE = 4;
const MIN_MATERIAL = 0;
const MAX_MATERIAL = 16;
const DEFAULT_COLOR = '#FFFFFFFF';

const MATERIAL_NAMES = [
  'DEFAULT', 'CLOTH', 'MATTE', 'VINYL', 'SATIN', 'METALLIC', 'RUBBER',
  'VELOUR', 'PLASTIC', 'PEARL', 'LEATHER', 'ORGANZA', 'RAINBOW', 'GLITTER',
  'CARBON FIBER', 'GLOW', 'BLACK LIGHT',
];

const OUTFIT_SLOT_NAMES = [
  'Ring Attire 1',
  'Entrance Attire 1',
  'Ring Attire 2',
  'Entrance Attire 2',
];

class AttireError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'AttireError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

// .NET System.Text.Json serialises single-precision floats with the shortest
// round-trippable representation. Reproduce that so a value parsed as a float
// and written back matches the reference tool's JSON.
function formatFloat32(value) {
  if (!isFiniteNumber(value)) return String(value);
  const f = Math.fround(value);
  if (Object.is(f, -0)) return '-0';
  for (let precision = 1; precision <= 9; precision++) {
    const candidate = f.toPrecision(precision);
    if (Math.fround(parseFloat(candidate)) === f) return candidate;
  }
  return String(f);
}

// Colour parsing follows SPEC §4: optional '#', 6 digits get FF appended as
// the low byte (alpha), exactly 8 hex digits are required. The packed order is
// B<<24 | G<<16 | R<<8 | A, and Format emits uppercase X8.
function parseColor(text) {
  if (typeof text !== 'string') return null;
  let s = text.trim();
  if (s.startsWith('#')) s = s.slice(1);
  if (s.length === 6) s += 'FF';
  if (s.length !== 8) return null;
  if (!/^[0-9a-fA-F]{8}$/.test(s)) return null;
  return parseInt(s, 16) >>> 0;
}

function formatColor(packed) {
  return '#' + (packed >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

function clampMaterialIndex(value) {
  if (value < MIN_MATERIAL) return MIN_MATERIAL;
  if (value > MAX_MATERIAL) return MAX_MATERIAL;
  return value;
}

function createPiece(overrides = {}) {
  return {
    pieceIndex: overrides.pieceIndex !== undefined ? overrides.pieceIndex : 0,
    id: overrides.id !== undefined ? overrides.id : -1,
    category: overrides.category !== undefined ? overrides.category : -1,
    partsNo: overrides.partsNo !== undefined ? overrides.partsNo : 0,
    enabled: overrides.enabled !== undefined ? overrides.enabled : 0,
    scaleA: overrides.scaleA !== undefined ? overrides.scaleA : 0.5,
    scaleB: overrides.scaleB !== undefined ? overrides.scaleB : 0.5,
    scaleC: overrides.scaleC !== undefined ? overrides.scaleC : 1,
    colors: overrides.colors !== undefined ? overrides.colors : null,
    materials: overrides.materials !== undefined ? overrides.materials : null,
  };
}

function createLayer(pieces) {
  return { pieces: pieces || [] };
}

function createSlot(layers) {
  return { layers: layers || [] };
}

function createDocument(overrides = {}) {
  return {
    schema: overrides.schema !== undefined ? overrides.schema : 1,
    cawSlotId: overrides.cawSlotId !== undefined ? overrides.cawSlotId : 0,
    cawType: overrides.cawType !== undefined ? overrides.cawType : 0,
    attires: overrides.attires !== undefined ? overrides.attires : [],
  };
}

function pieceOccupied(piece) {
  return piece.id !== -1 && piece.partsNo !== 0;
}

function* iteratePieces(doc) {
  for (const slot of doc.attires || []) {
    for (const layer of slot.layers || []) {
      for (const piece of layer.pieces || []) yield piece;
    }
  }
}

function outfitSlotName(index) {
  return OUTFIT_SLOT_NAMES[index] || `Unknown(${index})`;
}

// SPEC §6.1: pad missing attires/layers on open. This is documented
// normalisation, not a strict invariant; more than 2 attires/layers is an
// error because padding cannot remove entries.
function ensureShape(doc) {
  if (!Array.isArray(doc.attires)) doc.attires = [];
  while (doc.attires.length < MAX_ATTIRES) doc.attires.push(createSlot());
  for (const slot of doc.attires) {
    if (!Array.isArray(slot.layers)) slot.layers = [];
    while (slot.layers.length < MAX_LAYERS) slot.layers.push(createLayer());
  }
  return doc;
}

// SPEC §6.6: empty colours/materials lists are normalised to null on
// open/save.
function normalizeAppearance(doc) {
  for (const piece of iteratePieces(doc)) {
    if (Array.isArray(piece.colors) && piece.colors.length === 0) piece.colors = null;
    if (Array.isArray(piece.materials) && piece.materials.length === 0) piece.materials = null;
  }
  return doc;
}

function normalizeDocument(doc) {
  ensureShape(doc);
  normalizeAppearance(doc);
  return doc;
}

// SPEC §6.6 Materialize: pad to exactly 4, truncate to 4, fill missing with
// #FFFFFFFF / 0, clamp material indices, and format colour strings. Invalid
// colour strings fall back to #FFFFFFFF (the documented reference behaviour).
function materializePiece(piece) {
  if (!Array.isArray(piece.colors)) {
    piece.colors = [DEFAULT_COLOR, DEFAULT_COLOR, DEFAULT_COLOR, DEFAULT_COLOR];
  }
  if (!Array.isArray(piece.materials)) {
    piece.materials = [0, 0, 0, 0];
  }
  while (piece.colors.length < MAX_APPEARANCE) piece.colors.push(DEFAULT_COLOR);
  while (piece.materials.length < MAX_APPEARANCE) piece.materials.push(0);
  if (piece.colors.length > MAX_APPEARANCE) piece.colors = piece.colors.slice(0, MAX_APPEARANCE);
  if (piece.materials.length > MAX_APPEARANCE) piece.materials = piece.materials.slice(0, MAX_APPEARANCE);
  for (let i = 0; i < MAX_APPEARANCE; i++) {
    const packed = parseColor(piece.colors[i]);
    piece.colors[i] = formatColor(packed === null ? 0xffffffff : packed);
    piece.materials[i] = clampMaterialIndex(piece.materials[i]);
  }
  return piece;
}

// SPEC §3: schema 2 if any piece has a non-empty colours or materials list.
function hasAppearance(doc) {
  for (const piece of iteratePieces(doc)) {
    if (Array.isArray(piece.colors) && piece.colors.length > 0) return true;
    if (Array.isArray(piece.materials) && piece.materials.length > 0) return true;
  }
  return false;
}

function detectSchema(doc) {
  return hasAppearance(doc) ? 2 : 1;
}

function fromParsedPiece(raw, path) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AttireError('BAD_PIECE', `${path} must be a JSON object`);
  }
  const piece = createPiece();
  piece.pieceIndex = raw.pieceIndex === undefined ? 0 : raw.pieceIndex;
  piece.id = raw.id === undefined ? -1 : raw.id;
  piece.category = raw.category === undefined ? -1 : raw.category;
  piece.partsNo = raw.partsNo === undefined ? 0 : raw.partsNo;
  piece.enabled = raw.enabled === undefined ? 0 : raw.enabled;
  piece.scaleA = raw.scaleA === undefined ? 0.5 : raw.scaleA;
  piece.scaleB = raw.scaleB === undefined ? 0.5 : raw.scaleB;
  piece.scaleC = raw.scaleC === undefined ? 1 : raw.scaleC;
  piece.colors = raw.colors === undefined ? null : raw.colors;
  piece.materials = raw.materials === undefined ? null : raw.materials;
  for (const key of ['enabled', 'scaleA', 'scaleB', 'scaleC']) {
    if (typeof piece[key] === 'number') piece[key] = Math.fround(piece[key]);
  }
  return piece;
}

function fromParsedLayer(raw, path) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AttireError('BAD_LAYER', `${path} must be a JSON object`);
  }
  const layer = createLayer();
  if (raw.pieces !== undefined) {
    if (!Array.isArray(raw.pieces)) throw new AttireError('BAD_PIECES', `${path}.pieces must be an array`);
    layer.pieces = raw.pieces.map((p, i) => fromParsedPiece(p, `${path}.pieces[${i}]`));
  }
  return layer;
}

function fromParsedSlot(raw, path) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AttireError('BAD_ATTIRE', `${path} must be a JSON object`);
  }
  const slot = createSlot();
  if (raw.layers !== undefined) {
    if (!Array.isArray(raw.layers)) throw new AttireError('BAD_LAYERS', `${path}.layers must be an array`);
    slot.layers = raw.layers.map((l, i) => fromParsedLayer(l, `${path}.layers[${i}]`));
  }
  return slot;
}

// Parse a JSON string into the model without normalising or validating.
// Unknown properties are ignored (System.Text.Json default behaviour).
function fromParsed(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AttireError('BAD_DOCUMENT', 'attire document must be a JSON object');
  }
  const doc = createDocument();
  doc.schema = raw.schema === undefined ? 1 : raw.schema;
  doc.cawSlotId = raw.cawSlotId === undefined ? 0 : raw.cawSlotId;
  doc.cawType = raw.cawType === undefined ? 0 : raw.cawType;
  if (raw.attires !== undefined) {
    if (!Array.isArray(raw.attires)) throw new AttireError('BAD_ATTIRES', '"attires" must be an array');
    doc.attires = raw.attires.map((s, i) => fromParsedSlot(s, `attires[${i}]`));
  }
  return doc;
}

// Strict invariant checks. Returns {errors, warnings}; errors are violations
// that normalisation cannot repair, warnings are repaired by normalisation.
function validateDocument(doc) {
  const errors = [];
  const warnings = [];
  const err = (path, code, message) => errors.push({ path, code, message });
  const warn = (path, code, message) => warnings.push({ path, code, message });

  if (!isInt(doc.schema) || (doc.schema !== 1 && doc.schema !== 2)) {
    err('schema', 'BAD_SCHEMA', `schema must be 1 or 2, got ${JSON.stringify(doc.schema)}`);
  }
  if (!Array.isArray(doc.attires)) {
    err('attires', 'BAD_ATTIRES', '"attires" must be an array');
    return { errors, warnings };
  }
  if (doc.attires.length > MAX_ATTIRES) {
    err('attires', 'TOO_MANY_ATTIRES', `${doc.attires.length} attires, maximum ${MAX_ATTIRES}`);
  } else if (doc.attires.length < MAX_ATTIRES) {
    warn('attires', 'SHAPE_PADDED', `${doc.attires.length} attires, open pads to ${MAX_ATTIRES}`);
  }

  doc.attires.forEach((slot, a) => {
    const slotPath = `attires[${a}]`;
    if (slot === null || typeof slot !== 'object' || Array.isArray(slot)) {
      err(slotPath, 'BAD_ATTIRE', `${slotPath} must be an object`);
      return;
    }
    if (!Array.isArray(slot.layers)) {
      err(slotPath + '.layers', 'BAD_LAYERS', `${slotPath}.layers must be an array`);
      return;
    }
    if (slot.layers.length > MAX_LAYERS) {
      err(slotPath + '.layers', 'TOO_MANY_LAYERS', `${slot.layers.length} layers, maximum ${MAX_LAYERS}`);
    } else if (slot.layers.length < MAX_LAYERS) {
      warn(slotPath + '.layers', 'SHAPE_PADDED', `${slot.layers.length} layers, open pads to ${MAX_LAYERS}`);
    }
    slot.layers.forEach((layer, l) => {
      const layerPath = `${slotPath}.layers[${l}]`;
      if (layer === null || typeof layer !== 'object' || Array.isArray(layer)) {
        err(layerPath, 'BAD_LAYER', `${layerPath} must be an object`);
        return;
      }
      if (!Array.isArray(layer.pieces)) {
        err(layerPath + '.pieces', 'BAD_PIECES', `${layerPath}.pieces must be an array`);
        return;
      }
      if (layer.pieces.length > MAX_PIECES) {
        err(layerPath + '.pieces', 'TOO_MANY_PIECES', `${layer.pieces.length} pieces, maximum ${MAX_PIECES}`);
      }
      const seen = new Set();
      layer.pieces.forEach((piece, p) => {
        const piecePath = `${layerPath}.pieces[${p}]`;
        if (piece === null || typeof piece !== 'object' || Array.isArray(piece)) {
          err(piecePath, 'BAD_PIECE', `${piecePath} must be an object`);
          return;
        }
        if (!isInt(piece.pieceIndex)) {
          err(piecePath + '.pieceIndex', 'BAD_PIECE_INDEX_TYPE', 'pieceIndex must be an integer');
        } else {
          if (piece.pieceIndex < 0 || piece.pieceIndex >= MAX_PIECES) {
            err(piecePath + '.pieceIndex', 'PIECE_INDEX_RANGE', `pieceIndex ${piece.pieceIndex} is outside 0..${MAX_PIECES - 1}`);
          }
          if (seen.has(piece.pieceIndex)) {
            err(piecePath + '.pieceIndex', 'DUPLICATE_PIECE_INDEX', `pieceIndex ${piece.pieceIndex} appears more than once`);
          }
          seen.add(piece.pieceIndex);
        }
        if (!isInt(piece.id)) err(piecePath + '.id', 'BAD_ID_TYPE', 'id must be an integer');
        if (!isInt(piece.category)) err(piecePath + '.category', 'BAD_CATEGORY_TYPE', 'category must be an integer');
        if (!isInt(piece.partsNo)) err(piecePath + '.partsNo', 'BAD_PARTSNO_TYPE', 'partsNo must be an integer');
        if (!isFiniteNumber(piece.enabled)) err(piecePath + '.enabled', 'BAD_ENABLED_TYPE', 'enabled must be a finite number');
        for (const key of ['scaleA', 'scaleB', 'scaleC']) {
          if (!isFiniteNumber(piece[key])) err(piecePath + '.' + key, 'BAD_SCALE_TYPE', `${key} must be a finite number`);
        }
        if (piece.colors !== null && piece.colors !== undefined) {
          if (!Array.isArray(piece.colors)) {
            err(piecePath + '.colors', 'BAD_COLORS_TYPE', 'colors must be an array or null');
          } else {
            if (piece.colors.length > MAX_APPEARANCE) {
              err(piecePath + '.colors', 'COLORS_LENGTH', `${piece.colors.length} colours, maximum ${MAX_APPEARANCE}`);
            }
            piece.colors.forEach((c, i) => {
              if (typeof c !== 'string' || parseColor(c) === null) {
                err(`${piecePath}.colors[${i}]`, 'BAD_COLOR', `invalid colour ${JSON.stringify(c)}`);
              }
            });
          }
        }
        if (piece.materials !== null && piece.materials !== undefined) {
          if (!Array.isArray(piece.materials)) {
            err(piecePath + '.materials', 'BAD_MATERIALS_TYPE', 'materials must be an array or null');
          } else {
            if (piece.materials.length > MAX_APPEARANCE) {
              err(piecePath + '.materials', 'MATERIALS_LENGTH', `${piece.materials.length} materials, maximum ${MAX_APPEARANCE}`);
            }
            piece.materials.forEach((m, i) => {
              if (!isInt(m)) {
                err(`${piecePath}.materials[${i}]`, 'BAD_MATERIAL_TYPE', 'material index must be an integer');
              } else if (m < MIN_MATERIAL || m > MAX_MATERIAL) {
                warn(`${piecePath}.materials[${i}]`, 'MATERIAL_CLAMPED', `material index ${m} is outside ${MIN_MATERIAL}..${MAX_MATERIAL}; materialize clamps it`);
              }
            });
          }
        }
      });
    });
  });
  return { errors, warnings };
}

// Parse + normalise + strict-validate. Throws AttireError on any error.
function openDocument(jsonText) {
  let raw;
  try {
    raw = JSON.parse(jsonText);
  } catch (err) {
    throw new AttireError('JSON_PARSE', `attire JSON is not valid: ${err.message}`);
  }
  const doc = fromParsed(raw);
  normalizeDocument(doc);
  const { errors } = validateDocument(doc);
  if (errors.length > 0) {
    const summary = errors.map((e) => `${e.path}: ${e.message}`).join('; ');
    throw new AttireError('VALIDATION', `attire document has ${errors.length} violation(s): ${summary}`, errors);
  }
  return doc;
}

const RAW_NUMBER = Symbol('raw-number');

function rawNumber(token) {
  return { [RAW_NUMBER]: token };
}

function isRawNumber(value) {
  return value !== null && typeof value === 'object' && typeof value[RAW_NUMBER] === 'string';
}

// Canonical JSON writer: 2-space indent, properties in schema order, null
// omitted, no trailing newline (System.Text.Json WriteIndented + WhenWritingNull).
function stringifyCanonical(value, depth) {
  const indent = '  '.repeat(depth);
  const childIndent = '  '.repeat(depth + 1);
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (isRawNumber(value)) return value[RAW_NUMBER];
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const items = value.map((v) => childIndent + stringifyCanonical(v, depth + 1));
    return '[\n' + items.join(',\n') + '\n' + indent + ']';
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value);
    if (keys.length === 0) return '{}';
    const items = keys.map((k) => childIndent + JSON.stringify(k) + ': ' + stringifyCanonical(value[k], depth + 1));
    return '{\n' + items.join(',\n') + '\n' + indent + '}';
  }
  throw new AttireError('BAD_SERIALIZE', `cannot serialize value of type ${typeof value}`);
}

function serializeDocument(doc) {
  const root = {
    schema: doc.schema,
    cawSlotId: doc.cawSlotId,
    cawType: doc.cawType,
    attires: (doc.attires || []).map((slot) => ({
      layers: (slot.layers || []).map((layer) => ({
        pieces: (layer.pieces || []).map((p) => {
          const out = {
            pieceIndex: p.pieceIndex,
            id: p.id,
            category: p.category,
            partsNo: p.partsNo,
            enabled: rawNumber(formatFloat32(p.enabled)),
            scaleA: rawNumber(formatFloat32(p.scaleA)),
            scaleB: rawNumber(formatFloat32(p.scaleB)),
            scaleC: rawNumber(formatFloat32(p.scaleC)),
          };
          if (p.colors !== null && p.colors !== undefined) out.colors = p.colors;
          if (p.materials !== null && p.materials !== undefined) out.materials = p.materials;
          return out;
        }),
      })),
    })),
  };
  return stringifyCanonical(root, 0);
}

// SPEC §6.7: normalise appearance, set schema, write cawSlotId/cawType from the
// pack header, serialize.
function prepareForSave(doc, ids = {}) {
  normalizeDocument(doc);
  doc.schema = detectSchema(doc);
  if (ids.cawSlotId !== undefined) doc.cawSlotId = ids.cawSlotId;
  if (ids.cawType !== undefined) doc.cawType = ids.cawType;
  return serializeDocument(doc);
}

module.exports = {
  AttireError,
  MAX_ATTIRES,
  MAX_LAYERS,
  MAX_PIECES,
  MAX_APPEARANCE,
  MIN_MATERIAL,
  MAX_MATERIAL,
  MATERIAL_NAMES,
  OUTFIT_SLOT_NAMES,
  isInt,
  isFiniteNumber,
  formatFloat32,
  parseColor,
  formatColor,
  clampMaterialIndex,
  createPiece,
  createLayer,
  createSlot,
  createDocument,
  pieceOccupied,
  iteratePieces,
  outfitSlotName,
  ensureShape,
  normalizeAppearance,
  normalizeDocument,
  materializePiece,
  hasAppearance,
  detectSchema,
  fromParsed,
  validateDocument,
  openDocument,
  serializeDocument,
  prepareForSave,
};
