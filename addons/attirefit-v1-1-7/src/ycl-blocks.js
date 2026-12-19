'use strict';
// Aurora Forge — YCL physics-file block codec.
//
// A .ycl is a 32-byte header followed by a tree of blocks. A block is three
// little-endian u32 words — kind, the size of its own part, the size of the whole
// block including everything inside it — then its own bytes, then either nested
// blocks (which tile that remainder exactly) or plain data.
//
// The structure is established by the three reference physics files this addon
// ships (blank_female/large/male), by their own reader behaviour, and by the
// round-trip test: parse -> emit is byte-identical for all three. Field meanings
// inside a block's own part are NOT claimed; this module only owns the container.
//
// This is a superset of `animation/tools/ycl-inspect.js`, which reads the same
// header but flattens the tree into a 16-byte "chunk" list. See SPEC.md §4.

const fs = require('node:fs');

const HEADER_BYTES = 32;
const BLOCK_HEADER_BYTES = 12;
const MAX_DEPTH = 32;
const MAX_BLOCKS = 100000;

// Block kinds the reference reader names. Only the ones the container rules need
// are used here; the rest are reported as numbers.
const KIND = {
  list: 8,
  simulated_old: 18,
  points: 21,
  names: 23,
  name: 24,
  links: 25,
  group: 62,
  simulated: 63
};

const VERSION_2K26 = 26;
const VERSION_2K25 = 25;
const OLD_LAYOUT = [0, 1];

function u32(buf, at) {
  return buf.readUInt32LE(at);
}

function readHeader(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < HEADER_BYTES) return null;
  if (u32(buf, 4) !== HEADER_BYTES) return null;
  return {
    zero: u32(buf, 0),
    headerBytes: u32(buf, 4),
    size: u32(buf, 8),
    topCount: u32(buf, 12),
    versionA: buf.readUInt16LE(16),
    versionB: buf.readUInt16LE(18),
    bytes: buf.subarray(0, HEADER_BYTES)
  };
}

// Parses the blocks that fill buf[start, end) exactly, or returns null when
// those bytes are not a valid block run.
function parseBlocks(buf, start, end, depth = 0) {
  if (depth > MAX_DEPTH) return null;
  const out = [];
  let at = start;
  while (at < end) {
    if (end - at < BLOCK_HEADER_BYTES) return null;
    const kind = u32(buf, at);
    const ownEnd = u32(buf, at + 4);
    const whole = u32(buf, at + 8);
    if (ownEnd < BLOCK_HEADER_BYTES || whole < BLOCK_HEADER_BYTES) return null;
    if (ownEnd % 4 !== 0 || whole % 4 !== 0) return null;
    if (at + whole > end) return null;
    if (whole < ownEnd) {
      // A block whose sizes do not add up: keep its bytes untouched.
      out.push({ kind, ownEnd, whole, asIs: Buffer.from(buf.subarray(at, at + whole)) });
    } else {
      const own = Buffer.from(buf.subarray(at + BLOCK_HEADER_BYTES, at + ownEnd));
      const rest = buf.subarray(at + ownEnd, at + whole);
      if (rest.length === 0) {
        out.push({ kind, ownEnd, whole, own, inner: [] });
      } else {
        const inner = parseBlocks(buf, at + ownEnd, at + whole, depth + 1);
        if (inner !== null) out.push({ kind, ownEnd, whole, own, inner });
        else out.push({ kind, ownEnd, whole, own, plain: Buffer.from(rest) });
      }
    }
    at += whole;
    if (out.length > MAX_BLOCKS) return null;
  }
  return at === end ? out : null;
}

// Parses a whole file. Throws on anything it cannot account for.
function parse(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf || []);
  const header = readHeader(buf);
  if (!header) throw new Error('not a .ycl file: header is not 32 bytes of the expected shape');
  if (header.size !== buf.length) {
    throw new Error(`header says ${header.size} bytes, file has ${buf.length}`);
  }
  if (header.size < HEADER_BYTES) throw new Error('header size is smaller than the header');
  const blocks = parseBlocks(buf, HEADER_BYTES, header.size);
  if (blocks === null) throw new Error('the block tree does not tile the file');
  if (blocks.length !== header.topCount) {
    throw new Error(`header says ${header.topCount} top-level blocks, found ${blocks.length}`);
  }
  return { header, blocks, bytes: buf.length };
}

function emitBlocks(blocks) {
  const parts = [];
  for (const block of blocks) {
    if (block.asIs) {
      parts.push(block.asIs);
      continue;
    }
    const rest = block.inner
      ? emitBlocks(block.inner)
      : (block.plain || Buffer.alloc(0));
    const ownEnd = BLOCK_HEADER_BYTES + block.own.length;
    const whole = ownEnd + rest.length;
    if (ownEnd % 4 !== 0 || whole % 4 !== 0) {
      throw new Error(`block ${block.kind} would emit misaligned sizes (${ownEnd}/${whole})`);
    }
    const head = Buffer.alloc(BLOCK_HEADER_BYTES);
    head.writeUInt32LE(block.kind, 0);
    head.writeUInt32LE(ownEnd, 4);
    head.writeUInt32LE(whole, 8);
    parts.push(head, block.own, rest);
  }
  return Buffer.concat(parts);
}

// Re-emits a parsed file. The header is carried through verbatim; the size and
// top-level counts it states are re-derived and must agree, so a mutation that
// changes the tree without updating the header is caught rather than written.
function emit(file) {
  const body = emitBlocks(file.blocks);
  const size = HEADER_BYTES + body.length;
  if (size !== file.header.size) {
    throw new Error(`emitted size ${size} does not match the header's ${file.header.size}`);
  }
  if (file.blocks.length !== file.header.topCount) {
    throw new Error(`emitted ${file.blocks.length} top-level blocks, header says ${file.header.topCount}`);
  }
  return Buffer.concat([file.header.bytes, body]);
}

// Builds a file from a header description and a block list. Used by tests and by
// any future writer; the resulting bytes parse back to the same tree.
function build({ versionA = 1, versionB = VERSION_2K26, blocks, topCount } = {}) {
  const body = emitBlocks(blocks || []);
  const header = Buffer.alloc(HEADER_BYTES);
  header.writeUInt32LE(0, 0);
  header.writeUInt32LE(HEADER_BYTES, 4);
  header.writeUInt32LE(HEADER_BYTES + body.length, 8);
  header.writeUInt32LE(topCount === undefined ? (blocks || []).length : topCount, 12);
  header.writeUInt16LE(versionA, 16);
  header.writeUInt16LE(versionB, 18);
  header.writeUInt16LE(0xFFFF, 20);
  header.writeUInt16LE(0xFFFF, 22);
  return Buffer.concat([header, body]);
}

// The kinds of simulated object a file holds, from its block tree.
function simulatedKinds(file) {
  const found = new Set();
  const todo = [...file.blocks];
  while (todo.length) {
    const b = todo.pop();
    if (b.asIs) continue;
    if (b.kind === KIND.simulated || b.kind === KIND.simulated_old) found.add(b.kind);
    if (b.inner) todo.push(...b.inner);
  }
  return found;
}

// Which game the file is for, following the reference's own rule set:
// a header whose two version words are (0,1) is the pre-2K25 layout; and a file
// that says 0 or 25 but holds only 2K26 simulated objects is a 2K26 file (the
// header does not always say it).
function versionOf(file) {
  const a = file.header.versionA;
  const b = file.header.versionB;
  let v = (a === OLD_LAYOUT[0] && b === OLD_LAYOUT[1]) ? 0 : b;
  const kinds = simulatedKinds(file);
  if ((v === 0 || v === VERSION_2K25) && kinds.size === 1 && kinds.has(KIND.simulated)) v = VERSION_2K26;
  const name = v === VERSION_2K26 ? '2k26' : v === VERSION_2K25 ? '2k25' : v === 0 ? 'pre-2k25' : `format-${v}`;
  return { code: v, name, simulatedKinds: [...kinds] };
}

const NAME_PATTERN = /^(J_|H_|M_|S_|Hair|Ct_)[A-Za-z0-9_]*$/;

// Joint, mesh and link names, taken from the name blocks only (never from a byte
// scan, which also hits number data).
function names(file) {
  const found = new Set();
  const todo = [...file.blocks];
  while (todo.length) {
    const b = todo.pop();
    if (b.asIs) continue;
    if (b.kind === KIND.name) {
      const rest = b.inner && b.inner.length ? emitBlocks(b.inner) : (b.plain || Buffer.alloc(0));
      const text = rest.toString('latin1').split('\u0000')[0];
      if (NAME_PATTERN.test(text)) found.add(text);
    }
    if (b.inner) todo.push(...b.inner);
  }
  return [...found];
}

// Depth-first walk with the block and its parent index path.
function walk(blocks, visit, path = []) {
  blocks.forEach((block, index) => {
    visit(block, [...path, index]);
    if (block.inner) walk(block.inner, visit, [...path, index]);
  });
}

function loadFile(file) {
  return parse(fs.readFileSync(file));
}

module.exports = {
  HEADER_BYTES,
  BLOCK_HEADER_BYTES,
  KIND,
  VERSION_2K26,
  VERSION_2K25,
  readHeader,
  parseBlocks,
  parse,
  emit,
  emitBlocks,
  build,
  versionOf,
  simulatedKinds,
  names,
  walk,
  loadFile
};
