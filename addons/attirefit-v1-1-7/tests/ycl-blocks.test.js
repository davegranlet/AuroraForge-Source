'use strict';
// Tests for the YCL block codec.
//
// Layer 1 builds files with our own writer, so every rule is exercised with no
// reference data at all. Layer 2 round-trips the three reference physics files
// and skips cleanly when they are absent.

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const ycl = require('../src/ycl-blocks');

let checks = 0;
const failures = [];
function check(name, fn) {
  checks++;
  try { fn(); } catch (error) { failures.push(`${name}: ${error.message}`); }
}

// External inputs are never baked in as absolute machine paths. Set
// AURORA_ADDONS_INPUT to the add-on input root to enable the reference layer.
const REF = process.env.AURORA_ADDONS_INPUT
  ? path.join(
      process.env.AURORA_ADDONS_INPUT,
      'AttireFit_v1.1.7',
      'AttireFit_v1.1.7',
      'AttireFit',
      'app',
      'ref'
    )
  : path.join(__dirname, '__no_reference_input__');

// ------------------------------------------------------------------ synthetic ---

function pad4(text) {
  const raw = Buffer.isBuffer(text) ? text : Buffer.from(text, 'latin1');
  const size = (raw.length + 4) & ~3; // always room for at least one NUL
  const out = Buffer.alloc(size, 0);
  raw.copy(out);
  return out;
}

function leaf(kind, payload) {
  // A leaf keeps its data in the "rest" part, after the 12-byte own part.
  return { kind, own: Buffer.alloc(0), plain: pad4(payload) };
}

function node(kind, ownBytes, children) {
  return { kind, own: Buffer.from(ownBytes), inner: children };
}

const syntheticTree = [
  node(1, Buffer.alloc(52, 0x11), [
    node(36, Buffer.alloc(20, 0x22), []),
    { kind: 36, ownEnd: 32, whole: 48, own: Buffer.alloc(20, 0x33), plain: Buffer.alloc(16, 0x44) }
  ]),
  node(23, Buffer.alloc(20, 0x00), [
    leaf(24, Buffer.from('J_chest\0', 'latin1')),
    leaf(24, Buffer.from('J_hips\0', 'latin1'))
  ]),
  node(25, Buffer.alloc(20, 0x55), [leaf(24, Buffer.from('Hair01\0', 'latin1'))])
];

check('round-trip of a synthetic tree is byte-identical', () => {
  const bytes = ycl.build({ blocks: syntheticTree });
  const file = ycl.parse(bytes);
  assert.equal(file.blocks.length, 3);
  assert.ok(ycl.emit(file).equals(bytes));
});

check('header fields are read and re-checked', () => {
  const bytes = ycl.build({ versionA: 2, versionB: 26, blocks: syntheticTree });
  const file = ycl.parse(bytes);
  assert.equal(file.header.headerBytes, 32);
  assert.equal(file.header.topCount, 3);
  assert.equal(file.header.size, bytes.length);
  assert.equal(file.header.versionA, 2);
  assert.equal(file.header.versionB, 26);
  assert.equal(file.header.zero, 0);
});

check('nesting is preserved', () => {
  const file = ycl.parse(ycl.build({ blocks: syntheticTree }));
  assert.equal(file.blocks[0].inner.length, 2);
  assert.equal(file.blocks[0].inner[0].kind, 36);
  assert.equal(file.blocks[0].inner[1].plain.length, 16);
  assert.equal(file.blocks[2].inner[0].kind, 24);
});

check('names come from name blocks only', () => {
  const file = ycl.parse(ycl.build({ blocks: syntheticTree }));
  assert.deepEqual(ycl.names(file).sort(), ['Hair01', 'J_chest', 'J_hips']);
});

check('version 26 is read from the header', () => {
  const file = ycl.parse(ycl.build({ versionA: 1, versionB: 26, blocks: syntheticTree }));
  assert.equal(ycl.versionOf(file).name, '2k26');
});

check('a (0,1) header is the pre-2k25 layout', () => {
  const file = ycl.parse(ycl.build({ versionA: 0, versionB: 1, blocks: syntheticTree }));
  assert.equal(ycl.versionOf(file).name, 'pre-2k25');
});

check('a 25 header holding only 2k26 simulated objects is 2k26', () => {
  const sim = node(ycl.KIND.simulated_old, Buffer.alloc(20, 0), []);
  const withSim26 = ycl.build({ versionA: 1, versionB: 25, blocks: [sim] });
  // swap the kind to the 2K26 simulated-object kind without touching the header
  withSim26.writeUInt32LE(ycl.KIND.simulated, 32);
  const file = ycl.parse(withSim26);
  assert.equal(ycl.versionOf(file).name, '2k26');
});

check('a 25 header with the old simulated object stays 2k25', () => {
  const sim = node(ycl.KIND.simulated_old, Buffer.alloc(20, 0), []);
  const file = ycl.parse(ycl.build({ versionA: 1, versionB: 25, blocks: [sim] }));
  assert.equal(ycl.versionOf(file).name, '2k25');
});

check('a wrong top-level count is refused', () => {
  const bytes = ycl.build({ blocks: syntheticTree, topCount: 9 });
  assert.throws(() => ycl.parse(bytes), /top-level blocks/);
});

check('a truncated file is refused', () => {
  const bytes = ycl.build({ blocks: syntheticTree });
  assert.throws(() => ycl.parse(bytes.subarray(0, bytes.length - 4)), /header says|tile/);
});

check('misaligned sizes are refused', () => {
  const bytes = ycl.build({ blocks: syntheticTree });
  bytes.writeUInt32LE(13, 32 + 4); // own_end not a multiple of 4
  assert.throws(() => ycl.parse(bytes), /tile/);
});

check('not a ycl at all is refused', () => {
  assert.throws(() => ycl.parse(Buffer.alloc(64, 0x41)), /not a \.ycl/);
});

check('walk visits every block with its path', () => {
  const file = ycl.parse(ycl.build({ blocks: syntheticTree }));
  const seen = [];
  ycl.walk(file.blocks, (block, p) => seen.push(`${p.join('.')}:${block.kind}`));
  assert.deepEqual(seen, ['0:1', '0.0:36', '0.1:36', '1:23', '1.0:24', '1.1:24', '2:25', '2.0:24']);
});

function header(size, topCount, versionA = 1, versionB = 26) {
  const h = Buffer.alloc(32);
  h.writeUInt32LE(0, 0);
  h.writeUInt32LE(32, 4);
  h.writeUInt32LE(size, 8);
  h.writeUInt32LE(topCount, 12);
  h.writeUInt16LE(versionA, 16);
  h.writeUInt16LE(versionB, 18);
  h.writeUInt16LE(0xFFFF, 20);
  h.writeUInt16LE(0xFFFF, 22);
  return h;
}

check('a block whose sizes do not add up is carried through untouched', () => {
  // whole < own_end is the odd case the reference keeps verbatim.
  const odd = Buffer.alloc(24, 0x5A);
  odd.writeUInt32LE(7, 0);   // kind
  odd.writeUInt32LE(32, 4);  // own_end
  odd.writeUInt32LE(24, 8);  // whole < own_end
  const bytes = Buffer.concat([header(32 + odd.length, 1), odd]);
  const file = ycl.parse(bytes);
  assert.ok(file.blocks[0].asIs, 'the odd block is kept as-is');
  assert.ok(ycl.emit(file).equals(bytes), 'and emitted unchanged');
});

// ------------------------------------------------------- reference-file layer ---

if (fs.existsSync(REF)) {
  const files = fs.readdirSync(REF).filter((f) => f.toLowerCase().endsWith('.ycl')).sort();

  check('all three reference files parse and round-trip byte-identically', () => {
    assert.equal(files.length, 3, 'expected three reference .ycl files');
    for (const name of files) {
      const bytes = fs.readFileSync(path.join(REF, name));
      const file = ycl.parse(bytes);
      const again = ycl.emit(file);
      assert.ok(again.equals(bytes), `${name}: emit is not byte-identical`);
      assert.equal(file.blocks.length, 30, `${name}: 30 top-level blocks`);
    }
  });

  check('every reference file is a 2K26 file with names', () => {
    for (const name of files) {
      const file = ycl.parse(fs.readFileSync(path.join(REF, name)));
      assert.equal(ycl.versionOf(file).name, '2k26', `${name}: version`);
      assert.ok(ycl.names(file).length > 0, `${name}: has joint/mesh names`);
    }
  });

  check('names found through the tree match an independent byte scan', () => {
    const real = /^(J_|H_|M_|S_|Hair|Ct_)[A-Za-z0-9_]*$/;
    for (const name of files) {
      const bytes = fs.readFileSync(path.join(REF, name));
      const file = ycl.parse(bytes);
      const viaTree = new Set(ycl.names(file));
      const viaScan = new Set();
      for (const m of bytes.toString('latin1').matchAll(/[A-Za-z_][A-Za-z0-9_!]{3,}/g)) {
        if (real.test(m[0])) viaScan.add(m[0]);
      }
      for (const n of viaTree) assert.ok(viaScan.has(n), `${name}: ${n} not found by the scan`);
    }
  });

  check('the three reference files hold the same block kinds', () => {
    const kinds = files.map((name) => {
      const file = ycl.parse(fs.readFileSync(path.join(REF, name)));
      const set = new Set();
      ycl.walk(file.blocks, (b) => set.add(b.kind));
      return [...set].sort((a, b) => a - b).join(',');
    });
    assert.equal(new Set(kinds).size, 1, 'expected an identical kind set in all three');
  });
} else {
  console.log(`SKIP: reference .ycl files not present at ${REF}`);
}

console.log(`${checks} checks, ${failures.length} failures`);
for (const f of failures) console.log('FAIL: ' + f);
process.exit(failures.length ? 1 : 0);
