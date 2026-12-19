'use strict';

// Aurora-owned PropsPositions editor operation. The reference executable's
// PropsPos schema identifies root field 2 as a vector of {match_id:u8,
// propsset_hash:u64}. Six independent PropsSet/PropsPositions cross-references
// confirm lowercase FNV-1a64 over `Environment/PropsSet/<filename>`.
// All work is performed on a caller-provided buffer; callers save a separate
// copy and retain the original.

const fs = require('node:fs');
const fb = require('./jsfb-append-lib');

const ROOT_VECTOR_COUNT = 5;
const MATCH_VECTOR_FIELD = 2;

function fnv1a64LowerAscii(value) {
  const bytes = Buffer.from(String(value).toLowerCase(), 'ascii');
  if (bytes.some((byte) => byte > 0x7f)) throw new Error('PropsPositions: virtual path must be ASCII');
  let hash = 0xcbf29ce484222325n;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash;
}

function normalizePropsSetName(value) {
  const name = String(value || '').replace(/^.*[\\/]/, '');
  if (!/^PropsSet_[A-Za-z0-9_.-]+\.jsfb$/i.test(name)) {
    throw new Error('PropsPositions: choose a PropsSet_<name>.jsfb file');
  }
  return name;
}

function propsSetHashFromName(value) {
  const name = normalizePropsSetName(value);
  return fnv1a64LowerAscii(`Environment/PropsSet/${name}`);
}

function parse(buffer) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
  const header = fb.readHeader(buffer, 'Prop');
  const root = fb.tableAt(buffer, header.root);
  if (!root || root.fields.length !== ROOT_VECTOR_COUNT) {
    throw new Error('PropsPositions: expected the five-vector Prop root table');
  }
  const vectors = [];
  const allRows = [];
  for (let fieldIndex = 0; fieldIndex < ROOT_VECTOR_COUNT; fieldIndex += 1) {
    const field = fb.fieldByIndex(root, fieldIndex);
    if (!field || field.size < 4) throw new Error(`PropsPositions: root vector ${fieldIndex} is missing`);
    const target = field.at + fb.u32(buffer, field.at);
    if (target <= field.at || target >= buffer.length) throw new Error(`PropsPositions: root vector ${fieldIndex} has an invalid reference`);
    const vector = fb.readVector(buffer, target);
    for (const [rowIndex, tableOffset] of vector.tables.entries()) {
      if (tableOffset === null) throw new Error(`PropsPositions: vector ${fieldIndex} contains a null row at ${rowIndex}`);
      const table = fb.tableAt(buffer, tableOffset);
      if (!table) throw new Error(`PropsPositions: vector ${fieldIndex} row ${rowIndex} is not a valid table`);
      allRows.push({ vectorIndex: fieldIndex, rowIndex, table: tableOffset, resolved: table });
    }
    vectors.push({ fieldIndex, fieldAt: field.at, ...vector });
  }
  const matchRows = vectors[MATCH_VECTOR_FIELD].tables.map((tableOffset, rowIndex) => {
    const row = fb.tableAt(buffer, tableOffset);
    if (!row || row.fields.length !== 2) throw new Error(`PropsPositions: match row ${rowIndex} has an unsupported shape`);
    const idField = fb.fieldByIndex(row, 0);
    const hashField = fb.fieldByIndex(row, 1);
    if (!idField || idField.size !== 1 || !hashField || hashField.size !== 8) {
      throw new Error(`PropsPositions: match row ${rowIndex} must contain exactly u8 match_id and u64 propsset_hash`);
    }
    return {
      rowIndex,
      matchId: buffer.readUInt8(idField.at),
      propsSetHash: `0x${buffer.readBigUInt64LE(hashField.at).toString(16).toUpperCase().padStart(16, '0')}`,
      table: tableOffset,
      vtable: row.vtable,
      objectBytes: row.osize,
      vtableBytes: row.vsize,
    };
  });

  // Safe append requires that the five known root vectors account for every
  // table, and that the tables carry no nested offsets whose positions would
  // need schema-specific repair. Unknown layouts fail closed.
  const uniqueTables = new Set([header.root, ...allRows.map((row) => row.table)]);
  if (uniqueTables.size !== allRows.length + 1) throw new Error('PropsPositions: shared table targets are not supported');
  const seen = new Set();
  for (const row of allRows) {
    for (const field of row.resolved.fields) {
      if (field.size !== 4) continue;
      const relative = fb.u32(buffer, field.at);
      const target = field.at + relative;
      if (relative && target > field.at && target + 4 <= buffer.length && fb.tableAt(buffer, target)) {
        throw new Error(`PropsPositions: nested table reference in vector ${row.vectorIndex} requires a schema-specific writer`);
      }
    }
    seen.add(row.table);
  }
  if (seen.size + 1 !== uniqueTables.size) throw new Error('PropsPositions: table inventory is inconsistent');

  return {
    schema: 'aurora-forge/props-positions-inspection/v1',
    bytes: buffer.length,
    identifier: header.ident,
    rootOffset: header.root,
    vectors: vectors.map(({ fieldIndex, count }) => ({ fieldIndex, count })),
    matchRows,
    limitations: [
      'Match IDs are exposed as numeric IDs; their human-readable match names are not established here.',
      'The props-set hash rule is cross-validated against six local PropsPositions rows and PropsSet filenames.',
      'The hash does not prove asset validity, arena selection, or game/runtime acceptance.'
    ]
  };
}

function snapshotRows(buffer, vectors) {
  return vectors.map((vector) => vector.tables.map((tableOffset) => {
    const table = fb.tableAt(buffer, tableOffset);
    return {
      objectBody: Buffer.from(buffer.subarray(table.table + 4, table.table + table.osize)),
      vtable: Buffer.from(buffer.subarray(table.vtable, table.vtable + table.vsize))
    };
  }));
}

function appendPropsSetForMatch(input, options = {}) {
  const buffer = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const matchId = Number(options.matchId);
  if (!Number.isInteger(matchId) || matchId < 0 || matchId > 0xff) {
    throw new Error('PropsPositions: matchId must be an integer from 0 to 255');
  }
  const propsSetName = normalizePropsSetName(options.propsSetName);
  const propsSetHash = propsSetHashFromName(propsSetName);
  const before = parse(buffer);

  const root = fb.tableAt(buffer, before.rootOffset);
  const vectors = before.vectors.map(({ fieldIndex }) => {
    const field = fb.fieldByIndex(root, fieldIndex);
    const target = field.at + fb.u32(buffer, field.at);
    return { fieldIndex, ...fb.readVector(buffer, target) };
  });
  const targetVector = vectors[MATCH_VECTOR_FIELD];
  const hashText = `0x${propsSetHash.toString(16).toUpperCase().padStart(16, '0')}`;
  if (before.matchRows.some((row) => row.matchId === matchId && row.propsSetHash === hashText)) {
    throw new Error(`PropsPositions: match ${matchId} already references this props set`);
  }

  const templateOffset = targetVector.tables.find((offset) => offset !== null);
  if (templateOffset === undefined) throw new Error('PropsPositions: cannot append without an existing match-row template');
  const template = fb.tableAt(buffer, templateOffset);
  const templateBytes = Buffer.from(buffer.subarray(templateOffset, templateOffset + template.osize));
  const refs = [];
  const tables = [before.rootOffset];
  for (const vector of vectors) {
    refs.push(...fb.collectSlots(buffer, vector));
    tables.push(...vector.tables);
  }
  refs.push(...fb.collectSoffs(buffer, tables));
  for (const vector of vectors) {
    const rootField = fb.fieldByIndex(root, vector.fieldIndex);
    refs.push(fb.uoffsetRef(buffer, rootField.at));
  }

  const spliced = fb.spliceAppend(buffer, targetVector, templateBytes, refs);
  const out = spliced.buffer;
  const shift = (position) => position + (position >= spliced.insertAt ? 4 : 0);
  out.writeInt32LE(spliced.newTablePos - shift(template.vtable), spliced.newTablePos);
  const newTable = fb.tableAt(out, spliced.newTablePos);
  const idField = fb.fieldByIndex(newTable, 0);
  const hashField = fb.fieldByIndex(newTable, 1);
  if (!idField || idField.size !== 1 || !hashField || hashField.size !== 8) {
    throw new Error('PropsPositions: cloned match row does not expose the supported fields');
  }
  out.writeUInt8(matchId, idField.at);
  out.writeBigUInt64LE(propsSetHash, hashField.at);

  const reopened = parse(out);
  if (reopened.vectors[MATCH_VECTOR_FIELD].count !== before.vectors[MATCH_VECTOR_FIELD].count + 1) {
    throw new Error('PropsPositions: output match-row count failed reopen validation');
  }
  const added = reopened.matchRows.at(-1);
  if (!added || added.matchId !== matchId || added.propsSetHash !== hashText) {
    throw new Error('PropsPositions: appended match-to-props-set link failed reopen validation');
  }
  const afterRoot = fb.tableAt(out, reopened.rootOffset);
  for (const [vectorIndex, oldVector] of vectors.entries()) {
    const field = fb.fieldByIndex(afterRoot, vectorIndex);
    const afterVector = fb.readVector(out, field.at + fb.u32(out, field.at));
    if (afterVector.count !== oldVector.count + (vectorIndex === MATCH_VECTOR_FIELD ? 1 : 0)) {
      throw new Error(`PropsPositions: vector ${vectorIndex} count changed unexpectedly`);
    }
    for (let index = 0; index < oldVector.count; index += 1) {
      const oldRow = fb.tableAt(buffer, oldVector.tables[index]);
      const newRow = fb.tableAt(out, afterVector.tables[index]);
      if (!oldRow || !newRow ||
        !buffer.subarray(oldRow.table + 4, oldRow.table + oldRow.osize).equals(out.subarray(newRow.table + 4, newRow.table + newRow.osize)) ||
        !buffer.subarray(oldRow.vtable, oldRow.vtable + oldRow.vsize).equals(out.subarray(newRow.vtable, newRow.vtable + newRow.vsize))) {
        throw new Error(`PropsPositions: existing row ${index} in vector ${vectorIndex} changed`);
      }
    }
  }
  return { buffer: out, added, propsSetName, propsSetHash: hashText };
}

module.exports = { fnv1a64LowerAscii, normalizePropsSetName, propsSetHashFromName, parse, appendPropsSetForMatch };

if (require.main === module) {
  const [source, output, matchIdText, propsSetName] = process.argv.slice(2);
  if (!source || !output || matchIdText === undefined || !propsSetName) {
    console.error('Usage: node append-props-position.js <PropsPositions.jsfb> <output.jsfb> <match-id-0..255> <PropsSet_name.jsfb>');
    process.exit(2);
  }
  try {
    if (fs.existsSync(output)) throw new Error('Output already exists; choose a new file name');
    const result = appendPropsSetForMatch(source, { matchId: Number(matchIdText), propsSetName });
    fs.writeFileSync(output, result.buffer, { flag: 'wx' });
    console.log(JSON.stringify({ output, added: result.added, propsSetName: result.propsSetName, propsSetHash: result.propsSetHash }, null, 2));
  } catch (error) {
    console.error(error.stack || error.message);
    process.exit(1);
  }
}
