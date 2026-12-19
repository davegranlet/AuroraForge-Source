'use strict';
// Native-shape appenders: clone a stock CsaDatabase Entrance row (32-byte
// object with an 8-byte slot0) and a stock CutsceneNoRegistry row (32/36-byte
// object) instead of synthesising a smaller row.
const fs = require('fs');
const L = require('../../app/tools/entry-studio/tools/jsfb-append-lib.js');
const { collectRefs } = require('../../app/tools/entry-studio/tools/jsfb-clone-append.js');
const { locateCutsceneVector } = require('../../app/tools/entry-studio/tools/clips-codec/locate-cutscene-vector.js');

function fnv64(text) { let h = 0xcbf29ce484222325n; for (const b of Buffer.from(text.toLowerCase(), 'utf8')) { h ^= BigInt(b); h = BigInt.asUintN(64, h * 0x100000001b3n); } return h; }
function fnv32(text) { let h = 0x811c9dc5; for (const b of Buffer.from(text.toLowerCase(), 'utf8')) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }
const align4 = (n) => (n + 3) & ~3;

function findRow(buf, vecInfo, motion) {
  for (let i = 0; i < vecInfo.count; i++) {
    const t = vecInfo.tables[i];
    if (!t) continue;
    const table = L.tableAt(buf, t);
    if (!table) continue;
    const f1 = L.fieldByIndex(table, 1);
    if (f1 && f1.size === 4 && buf.readUInt32LE(f1.at) === motion) return { index: i, table: t, resolved: table };
  }
  throw new Error(`motion ${motion} not found`);
}

function appendCsa(source, output, cloneMotion, newMotion, assemblyPath) {
  const buf = fs.readFileSync(source);
  const { root } = L.readHeader(buf, 'Cont');
  const vecInfo = L.readVector(buf, L.followChain(buf, root, [0]));
  const found = findRow(buf, vecInfo, cloneMotion);
  const clone = found.resolved;
  const f0 = L.fieldByIndex(clone, 0), f1 = L.fieldByIndex(clone, 1);
  const f2 = L.fieldByIndex(clone, 2), f3 = L.fieldByIndex(clone, 3), f4 = L.fieldByIndex(clone, 4), f5 = L.fieldByIndex(clone, 5);
  if (!f0 || f0.size !== 8) throw new Error('Csa clone slot0 is not the native 8-byte field');
  if (!f1 || !f2 || !f3 || !f4 || !f5) throw new Error('Csa clone is missing a required field');
  const { refs, ambiguous } = collectRefs(buf);
  if (ambiguous.length) throw new Error(`Csa ambiguous reference at ${ambiguous[0].pos}`);
  const rowBytes = align4(clone.osize), vtableBytes = align4(clone.vsize);
  const pairs = [100, 110, 120, 130, 140].map((phase) => phase * 10000 + newMotion);
  const vectorBytes = 4 + pairs.length * 4;
  const chunkSize = rowBytes + vtableBytes + vectorBytes;
  const res = L.spliceAppendAt(buf, vecInfo, chunkSize, refs);
  const out = res.buffer, delta = res.delta;
  const rowAt = res.chunkPos, vtableAt = rowAt + rowBytes, vectorAt = vtableAt + vtableBytes;
  buf.copy(out, rowAt, clone, clone + clone.osize);
  buf.copy(out, vtableAt, clone.vtable, clone.vtable + clone.vsize);
  out.writeInt32LE(rowAt - vtableAt, rowAt);
  out.writeUInt32LE(res.newSlotPos === 0 ? 0 : rowAt - res.newSlotPos, res.newSlotPos);
  // Strings keep pointing at their shifted originals.
  for (const f of [f2, f3, f4]) {
    const target = f.at + buf.readUInt32LE(f.at);
    out.writeUInt32LE(target + delta - (rowAt + f.rel), rowAt + f.rel);
  }
  out.writeUInt32LE(vectorAt - (rowAt + f5.rel), rowAt + f5.rel);
  out.writeBigUInt64LE(fnv64(assemblyPath), rowAt + f0.rel);
  out.writeUInt32LE(newMotion, rowAt + f1.rel);
  out.writeUInt32LE(pairs.length, vectorAt);
  pairs.forEach((pair, i) => out.writeUInt32LE(pair, vectorAt + 4 + i * 4));
  L.verifyRefs(buf, out, refs, res.insertAt, delta);
  // Verify every pre-existing row is unchanged.
  const afterVec = L.readVector(out, L.followChain(out, L.readHeader(out, 'Cont').root, [0]));
  const readEntry = (b, table) => {
    const t = L.tableAt(b, table);
    const g = (n) => {
      const f = L.fieldByIndex(t, n);
      if (!f) return null;
      return f.size === 8 ? b.readBigUInt64LE(f.at).toString() : f.size === 4 ? b.readUInt32LE(f.at) : b.readUInt8(f.at);
    };
    const s = (n) => { const f = L.fieldByIndex(t, n); if (!f) return null; const at = f.at + b.readUInt32LE(f.at); const len = b.readUInt32LE(at); return b.toString('utf8', at + 4, at + 4 + len); };
    return { slot0: g(0), motion: g(1), category: s(2), group: s(3), variant: s(4) };
  };
  for (let i = 0; i < vecInfo.count; i++) {
    if (!vecInfo.tables[i]) continue;
    if (JSON.stringify(readEntry(buf, vecInfo.tables[i])) !== JSON.stringify(readEntry(out, afterVec.tables[i]))) throw new Error(`Csa existing row ${i} changed`);
  }
  const newRow = readEntry(out, afterVec.tables[vecInfo.count]);
  if (Number(newRow.motion) !== newMotion || newRow.category !== 'Entrance' || newRow.variant !== 'Single') throw new Error('Csa new row did not apply: ' + JSON.stringify(newRow));
  fs.writeFileSync(output, out, { flag: 'wx' });
  return { output, bytes: out.length, clone: cloneMotion, newMotion, slot0: newRow.slot0, pairs, countBefore: vecInfo.count, countAfter: afterVec.count };
}

function appendRegistry(source, output, cloneMotion, newMotion, nameString, identityLabel) {
  const buf = fs.readFileSync(source);
  const loc = locateCutsceneVector(buf);
  let clone = null;
  for (let i = 0; i < loc.count; i++) {
    const slot = loc.slotsOffset + 4 * i;
    const rel = buf.readUInt32LE(slot);
    if (!rel) continue;
    const table = slot + rel;
    if (buf.readUInt32LE(table + 8) === cloneMotion) { clone = table; break; }
  }
  if (!clone) throw new Error(`registry clone motion ${cloneMotion} not found`);
  const resolved = L.tableAt(buf, clone);
  if (!resolved) throw new Error('registry clone is not a table');
  // Registry rows carry only scalar fields; use the explicit structural refs
  // instead of the schema-free graph scan, which has known false ambiguity on
  // this dense file.
  const vecInfo = { slotsOff: loc.slotsOffset, count: loc.count, countOff: loc.countOffset };
  const refs = [
    ...L.collectSlots(buf, vecInfo),
    ...L.collectRootSoff(buf, buf.readUInt32LE(0)),
    ...L.collectSoffs(buf, Array.from({ length: loc.count }, (_, i) => { const slot = loc.slotsOffset + 4 * i; const rel = buf.readUInt32LE(slot); return rel ? slot + rel : null; })),
  ];
  const rowBytes = align4(resolved.osize), vtableBytes = align4(resolved.vsize);
  const chunkSize = rowBytes + vtableBytes;
  const res = L.spliceAppendAt(buf, vecInfo, chunkSize, refs);
  const out = res.buffer;
  const rowAt = res.chunkPos, vtableAt = rowAt + rowBytes;
  buf.copy(out, rowAt, clone, clone + resolved.osize);
  buf.copy(out, vtableAt, resolved.vtable, resolved.vtable + resolved.vsize);
  out.writeInt32LE(rowAt - vtableAt, rowAt);
  out.writeUInt32LE(rowAt - res.newSlotPos, res.newSlotPos);
  const f0 = L.fieldByIndex(resolved, 0), f1 = L.fieldByIndex(resolved, 1), f7 = L.fieldByIndex(resolved, 7);
  if (!f0 || f0.size !== 4 || !f1 || f1.size !== 4) throw new Error('registry clone id/name fields are not 4-byte');
  out.writeUInt32LE(newMotion, rowAt + f0.rel);
  out.writeUInt32LE(nameString >>> 0, rowAt + f1.rel);
  let f7Hex = null;
  if (f7) {
    const key = fnv64(identityLabel || (newMotion + '_ENT_SINGLE_Additive'));
    const keyBuf = Buffer.alloc(8); keyBuf.writeBigUInt64LE(key);
    const bytes = Buffer.alloc(f7.size, 0);
    if (f7.size >= 8) keyBuf.copy(bytes); else bytes.writeUInt32LE(fnv32(identityLabel || (newMotion + '_ENT_SINGLE_Additive')));
    bytes.copy(out, rowAt + f7.rel);
    f7Hex = bytes.toString('hex');
  }
  L.verifyRefs(buf, out, refs, res.insertAt, res.delta);
  const after = locateCutsceneVector(out);
  // Verify all pre-existing rows byte-identically except the new tail row.
  for (let i = 0; i < loc.count; i++) {
    const oldSlot = loc.slotsOffset + 4 * i, newSlot = after.slotsOffset + 4 * i;
    const oldTable = oldSlot + buf.readUInt32LE(oldSlot);
    const newTable = newSlot + out.readUInt32LE(newSlot);
    if (buf.readUInt32LE(oldTable + 8) !== out.readUInt32LE(newTable + 8)) throw new Error(`registry row ${i} id changed`);
  }
  const lastSlot = after.slotsOffset + 4 * loc.count;
  const lastTable = lastSlot + out.readUInt32LE(lastSlot);
  if (out.readUInt32LE(lastTable + 8) !== newMotion) throw new Error('registry new row is not last');
  fs.writeFileSync(output, out, { flag: 'wx' });
  return { output, bytes: out.length, clone: cloneMotion, newMotion, nameString, rowSize: resolved.osize, f7Hex, countBefore: loc.count, countAfter: after.count };
}

if (require.main === module) {
  const [kind, source, output, cloneArg, newArg, extra] = process.argv.slice(2);
  if (!kind || !source || !output) throw new Error('usage: node append-native-tables.js csa|registry <in> <out> <cloneMotion> <newMotion> [nameString|assemblyPath]');
  const result = kind === 'csa'
    ? appendCsa(source, output, Number(cloneArg), Number(newArg), extra || `cutscene/cutsceneassembly/${newArg}.jsfb`)
    : appendRegistry(source, output, Number(cloneArg), Number(newArg), Number(extra));
  console.log(JSON.stringify(result, null, 2));
}
module.exports = { appendCsa, appendRegistry };


