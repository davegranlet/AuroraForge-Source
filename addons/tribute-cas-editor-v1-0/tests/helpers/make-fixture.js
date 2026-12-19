'use strict';
// Independent TCAW fixture builder for the clean-room tests.
//
// This helper deliberately does NOT import src/tcaw.js. It builds a container
// straight from the documented layout (SPEC §2) so the reader/writer is tested
// against an independently produced file.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const OUTER_MAGIC = 0x57414354; // "TCAW"
const INNER_MAGIC = 0x544e4943; // "CINT"
const VERSION = 1;
const FLAGS = 3;
const NONCE_LEN = 12;
const TAG_LEN = 16;

// SPEC §2.2 format constants.
const MIX_A = [
  2814582352, 435468333, 1846389188, 995618834,
  3369225879, 1369486911, 3835460888, 797353419,
];
const MIX_B = [
  1561904036, 3085078639, 80027064, 2587781105,
  1924454414, 2400994726, 3493445207, 385516227,
];

function deriveKey() {
  const key = Buffer.alloc(32);
  for (let i = 0; i < 8; i++) key.writeUInt32LE(((MIX_A[i] >>> 0) ^ (MIX_B[i] >>> 0)) >>> 0, i * 4);
  return key;
}

function buildInner(members) {
  const records = [...members].sort((a, b) => a.id - b.id);
  let total = 6;
  for (const m of records) total += 5 + m.payload.length;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(INNER_MAGIC, 0);
  out.writeUInt16LE(records.length, 4);
  let pos = 6;
  for (const m of records) {
    out.writeUInt8(m.id, pos);
    out.writeUInt32LE(m.payload.length, pos + 1);
    m.payload.copy(out, pos + 5);
    pos += 5 + m.payload.length;
  }
  return out;
}

function buildHeader(spec) {
  let name = Buffer.from(spec.displayName || '', 'utf8');
  if (name.length > 255) name = name.subarray(0, 255);
  const header = Buffer.alloc(39 + name.length);
  header.writeUInt32LE(OUTER_MAGIC, 0);
  header.writeUInt16LE(VERSION, 4);
  header.writeUInt16LE(FLAGS, 6);
  header.writeInt16LE(spec.slotId | 0, 8);
  header.writeInt32LE(spec.cawType | 0, 10);
  header.writeUInt32LE(spec.uniqueId >>> 0, 14);
  header.writeUInt8(name.length, 18);
  name.copy(header, 19);
  spec.nonce.copy(header, 19 + name.length);
  header.writeUInt32LE(spec.uncompressedLen >>> 0, 31 + name.length);
  header.writeUInt32LE(spec.compressedLen >>> 0, 35 + name.length);
  return header;
}

function buildPack(spec) {
  const inner = buildInner(spec.members);
  const compressed = zlib.deflateSync(inner, { level: 9 });
  const header = buildHeader({
    slotId: spec.slotId,
    cawType: spec.cawType,
    uniqueId: spec.uniqueId,
    displayName: spec.displayName,
    nonce: spec.nonce,
    uncompressedLen: inner.length,
    compressedLen: compressed.length,
  });
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(), spec.nonce);
  cipher.setAAD(header, { plaintextLength: compressed.length });
  const ciphertext = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    bytes: Buffer.concat([header, ciphertext, tag]),
    inner,
    compressed,
    header,
    ciphertext,
    tag,
    nonce: spec.nonce,
    uncompressedLen: inner.length,
    compressedLen: compressed.length,
    fileLength: header.length + ciphertext.length + tag.length,
  };
}

function writePack(filePath, spec) {
  const built = buildPack(spec);
  fs.writeFileSync(filePath, built.bytes);
  return { ...built, file: filePath };
}

function makeNonce() {
  return crypto.randomBytes(NONCE_LEN);
}

function tmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

// A complete 8-member pack: SlotJson, MetaJson, AttireJson, BodyBin, AttireBin,
// PreviewBin, RenderBin, ExtraBin.
function sampleMembers(attireJson) {
  return [
    { id: 1, payload: Buffer.from(JSON.stringify({ 'name:object': { '3007808898:object': { 'Array:int8[]': [87, 50, 51, 0] } } }), 'utf8') },
    { id: 2, payload: Buffer.from(JSON.stringify({ cawType: 1, cawSlotId: 0 }), 'utf8') },
    { id: 3, payload: Buffer.from(attireJson, 'utf8') },
    { id: 4, payload: Buffer.from([0, 1, 2, 3, 250, 251]) },
    { id: 5, payload: Buffer.from('attire-bin-payload', 'utf8') },
    { id: 6, payload: Buffer.from('preview-bin-payload', 'utf8') },
    { id: 7, payload: Buffer.from('render-bin-payload', 'utf8') },
    { id: 8, payload: Buffer.from('extra-bin-payload', 'utf8') },
  ];
}

// Attire JSON with all four outfit slots populated, including colours and
// materials so schema detection must yield 2.
function sampleAttireJson() {
  return JSON.stringify({
    schema: 2,
    cawSlotId: 0,
    cawType: 1,
    attires: [
      {
        layers: [
          {
            pieces: [
              { pieceIndex: 0, id: 0, category: 44, partsNo: 7, enabled: 1, scaleA: 0.5, scaleB: 0.5, scaleC: 1, colors: ['#FF0000FF'], materials: [1] },
              { pieceIndex: 1, id: 1, category: 45, partsNo: 2, enabled: 1, scaleA: 0.5, scaleB: 0.5, scaleC: 1, colors: null, materials: null },
            ],
          },
          { pieces: [] },
        ],
      },
      {
        layers: [
          { pieces: [{ pieceIndex: 5, id: 2, category: 44, partsNo: 9, enabled: 1, scaleA: 0.5, scaleB: 0.5, scaleC: 1 }] },
          { pieces: [{ pieceIndex: 0, id: 3, category: 46, partsNo: 1, enabled: 1, scaleA: 0.5, scaleB: 0.5, scaleC: 1 }] },
        ],
      },
    ],
  });
}

module.exports = {
  OUTER_MAGIC,
  INNER_MAGIC,
  VERSION,
  FLAGS,
  NONCE_LEN,
  TAG_LEN,
  MIX_A,
  MIX_B,
  deriveKey,
  buildInner,
  buildHeader,
  buildPack,
  writePack,
  makeNonce,
  tmpDir,
  sampleMembers,
  sampleAttireJson,
};
