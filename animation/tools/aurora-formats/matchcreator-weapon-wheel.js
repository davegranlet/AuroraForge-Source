'use strict';

// Schema-specific, preserve-first editor for the weapon-wheel branch of
// MatchCreatorTables.jsfb. The field names and root path are mapped from
// Tribute's generated schema/IL; unknown fields remain opaque and untouched.
const flat = require('../jsfb-append-lib');
const { collectRefs } = require('../jsfb-clone-append');

const IDENTIFIER = 'Matc';
const ROOT_TO_WHEEL_CHAIN = [3];
const WHEEL_DATA_FIELD = 0;
const ROW_FIELDS = Object.freeze({ propId: 0, sdbNameId: 1, unknownBytes: 2, unknownU64: 3 });

function resolveDocument(buffer) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
  flat.readHeader(buffer, IDENTIFIER);
  const root = buffer.readUInt32LE(0);
  const wheelTableOffset = flat.followChain(buffer, root, ROOT_TO_WHEEL_CHAIN);
  const wheelTable = flat.tableAt(buffer, wheelTableOffset);
  if (!wheelTable) throw new Error('MatchCreatorTables: weapon_wheel is not a valid Tbl2 table.');
  const dataField = flat.fieldByIndex(wheelTable, WHEEL_DATA_FIELD);
  if (!dataField || dataField.size < 4) throw new Error('MatchCreatorTables: weapon_wheel.data is absent.');
  const vectorOffset = dataField.at + buffer.readUInt32LE(dataField.at);
  const vector = flat.readVector(buffer, vectorOffset);
  const rows = vector.tables.map((tableOffset, index) => {
    if (tableOffset === null) throw new Error(`MatchCreatorTables: null weapon-wheel row at ${index}.`);
    const table = flat.tableAt(buffer, tableOffset);
    if (!table) throw new Error(`MatchCreatorTables: invalid weapon-wheel row at ${index}.`);
    const propField = flat.fieldByIndex(table, ROW_FIELDS.propId);
    const nameField = flat.fieldByIndex(table, ROW_FIELDS.sdbNameId);
    const unknownBytesField = flat.fieldByIndex(table, ROW_FIELDS.unknownBytes);
    const unknownU64Field = flat.fieldByIndex(table, ROW_FIELDS.unknownU64);
    if (!propField || propField.size < 4 || !nameField || nameField.size < 4 ||
        !unknownBytesField || unknownBytesField.size < 4 || !unknownU64Field || unknownU64Field.size < 8) {
      throw new Error(`MatchCreatorTables: row ${index} does not match the observed InTbl2 schema.`);
    }
    const bytesVector = unknownBytesField.at + buffer.readUInt32LE(unknownBytesField.at);
    if (bytesVector + 4 > buffer.length) throw new Error(`MatchCreatorTables: row ${index} unknown-byte vector is out of bounds.`);
    const byteCount = buffer.readUInt32LE(bytesVector);
    if (bytesVector + 4 + byteCount > buffer.length) throw new Error(`MatchCreatorTables: row ${index} unknown-byte vector overruns the file.`);
    return {
      index,
      tableOffset,
      table,
      propField,
      nameField,
      unknownBytesField,
      unknownU64Field,
      propId: buffer.readUInt32LE(propField.at),
      sdbNameId: buffer.readUInt32LE(nameField.at),
      unknownBytes: Buffer.from(buffer.subarray(bytesVector + 4, bytesVector + 4 + byteCount)),
      unknownU64: buffer.readBigUInt64LE(unknownU64Field.at),
    };
  });
  return { buffer, root, wheelTableOffset, wheelTable, vector, rows };
}

function asU32(value, label) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 0xFFFFFFFF) throw new Error(`${label} must be an unsigned 32-bit integer.`);
  return n;
}

function addUnknownByteVectorRefs(buffer, document, refs) {
  const positions = new Set(refs.map((ref) => ref.pos));
  for (const row of document.rows) {
    const pos = row.unknownBytesField.at;
    if (positions.has(pos)) continue;
    const target = pos + buffer.readUInt32LE(pos);
    refs.push({ pos, target, kind: 'uoffset' });
    positions.add(pos);
  }
}

function appendDefaultRow(buffer, document, propId, sdbNameId) {
  // Tribute's AddPropToWeaponWheel_FB constructs a new InTbl2T with these
  // values: prop id + SDB id, an empty opaque-byte vector, and optional u64 0.
  const rowBytes = 24;
  const vtableBytes = 12;
  const emptyVectorBytes = 4;
  const chunkSize = rowBytes + vtableBytes + emptyVectorBytes;
  const refsInfo = collectRefs(buffer);
  const refs = refsInfo.refs;
  addUnknownByteVectorRefs(buffer, document, refs);
  const result = flat.spliceAppendAt(buffer, document.vector, chunkSize, refs);
  const out = result.buffer;
  const rowAt = result.chunkPos;
  const vtableAt = rowAt + rowBytes;
  const emptyVectorAt = vtableAt + vtableBytes;

  out.writeUInt32LE(rowAt - result.newSlotPos, result.newSlotPos);
  out.writeInt32LE(rowAt - vtableAt, rowAt);
  out.writeUInt32LE(propId, rowAt + 4);
  out.writeUInt32LE(sdbNameId, rowAt + 8);
  out.writeUInt32LE(emptyVectorAt - (rowAt + 12), rowAt + 12);
  out.writeBigUInt64LE(0n, rowAt + 16);

  out.writeUInt16LE(vtableBytes, vtableAt);
  out.writeUInt16LE(rowBytes, vtableAt + 2);
  out.writeUInt16LE(4, vtableAt + 4);
  out.writeUInt16LE(8, vtableAt + 6);
  out.writeUInt16LE(12, vtableAt + 8);
  out.writeUInt16LE(16, vtableAt + 10);
  out.writeUInt32LE(0, emptyVectorAt);

  flat.verifyRefs(buffer, out, refs, result.insertAt, result.delta);
  return out;
}

function updateWeaponWheel(buffer, updates) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
  if (!Array.isArray(updates)) throw new Error('MatchCreatorTables: updates must be an array.');
  let out = Buffer.from(buffer);
  const summary = { updatedCount: 0, appendedCount: 0, updates: [] };

  for (const [updateIndex, update] of updates.entries()) {
    const propId = asU32(update && update.propId, `weapon-wheel update ${updateIndex} propId`);
    const sdbNameId = asU32(update && update.sdbNameId, `weapon-wheel update ${updateIndex} sdbNameId`);
    if (propId === 0 || sdbNameId === 0) throw new Error(`weapon-wheel update ${updateIndex} requires nonzero prop and SDB IDs.`);
    const document = resolveDocument(out);
    const matches = document.rows.filter((row) => row.propId === propId);
    if (matches.length > 1) throw new Error(`MatchCreatorTables: prop ID ${propId} occurs more than once; update is ambiguous.`);
    if (matches.length === 1) {
      const row = matches[0];
      out.writeUInt32LE(propId, row.propField.at);
      out.writeUInt32LE(sdbNameId, row.nameField.at);
      summary.updatedCount += 1;
      summary.updates.push({ propId, sdbNameId, action: 'updated', rowIndex: row.index });
    } else {
      out = appendDefaultRow(out, document, propId, sdbNameId);
      summary.appendedCount += 1;
      summary.updates.push({ propId, sdbNameId, action: 'appended' });
    }
  }

  const reopened = resolveDocument(out);
  for (const update of summary.updates) {
    const matches = reopened.rows.filter((row) => row.propId === update.propId);
    if (matches.length !== 1 || matches[0].sdbNameId !== update.sdbNameId) {
      throw new Error(`MatchCreatorTables: output reopen verification failed for prop ID ${update.propId}.`);
    }
  }
  return { buffer: out, ...summary, rowCount: reopened.rows.length };
}

function inspectWeaponWheel(input) {
  const buffer = Buffer.isBuffer(input) ? input : require('node:fs').readFileSync(input);
  const document = resolveDocument(buffer);
  return {
    identifier: IDENTIFIER,
    bytes: buffer.length,
    rowCount: document.rows.length,
    rows: document.rows.map(({ index, propId, sdbNameId, unknownBytes, unknownU64 }) => ({
      index,
      propId,
      sdbNameId,
      unknownByteCount: unknownBytes.length,
      unknownU64: `0x${unknownU64.toString(16).toUpperCase().padStart(16, '0')}`,
    })),
  };
}

module.exports = { IDENTIFIER, inspectWeaponWheel, updateWeaponWheel };
