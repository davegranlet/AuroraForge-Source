'use strict';

// Read-only lookup of a stock CsaDatabase row by motion/entrance id.
//
// The additive converter only creates single-entrance rows. A stock source id
// whose Csa row is a Tag/other variant cannot be cloned by the reviewed path,
// so the import scan must read this table before calling anything convertible.
// This module never writes; callers pass a stock CsaDatabase.jsfb path.

const fs = require('node:fs');
const path = require('node:path');

const TOOLS = path.join(__dirname, '..', '..', 'app', 'tools', 'entry-studio', 'tools');
const L = require(path.join(TOOLS, 'jsfb-append-lib.js'));

function textField(buffer, table, index) {
  const field = L.fieldByIndex(table, index);
  if (!field) return null;
  const at = field.at + buffer.readUInt32LE(field.at);
  const length = buffer.readUInt32LE(at);
  return buffer.toString('utf8', at + 4, at + 4 + length);
}

function readCsaRows(buffer) {
  const rows = new Map();
  const { root } = L.readHeader(buffer, 'Cont');
  const vec = L.readVector(buffer, L.followChain(buffer, root, [0]));
  for (const at of vec.tables) {
    if (!at) continue;
    const table = L.tableAt(buffer, at);
    if (!table) continue;
    const motionField = L.fieldByIndex(table, 1);
    if (!motionField || motionField.size !== 4) continue;
    const motion = buffer.readUInt32LE(motionField.at);
    rows.set(motion, {
      motion,
      category: textField(buffer, table, 2),
      group: textField(buffer, table, 3),
      variant: textField(buffer, table, 4)
    });
  }
  return rows;
}

function readCsaRow(buffer, motion) {
  const wanted = Number(motion);
  if (!Number.isInteger(wanted)) return null;
  const row = readCsaRows(buffer).get(wanted);
  return row || null;
}

function createStockCsaVariantReader(file) {
  const stockFile = String(file || '');
  let cache = null;
  return function stockCsaVariant(motion) {
    if (!stockFile || !fs.existsSync(stockFile)) throw new Error('Stock CsaDatabase.jsfb is not available.');
    if (!cache) cache = readCsaRows(fs.readFileSync(stockFile));
    const wanted = Number(motion);
    if (!Number.isInteger(wanted)) return null;
    return cache.get(wanted) || null;
  };
}

module.exports = { readCsaRows, readCsaRow, createStockCsaVariantReader };
