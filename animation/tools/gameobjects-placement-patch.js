'use strict';

// In-place patch of Particle/GameObjects.jsfb placement positions.
//
// Why this tool exists: no existing Aurora tool edits scalar f32 triples inside
// a JSFB table in place. jsfb-append-lib.js appends vector entries (different
// problem); adefs/clips/sdb tools target other formats. This tool only rewrites
// already-existing f32 fields and refuses any edit that changes file size,
// because the fixed-position fog candidate must not touch counts, offsets or
// table layout.
//
// Usage:
//   node gameobjects-placement-patch.js --input <in.jsfb> --output <out.jsfb> \
//        --fog-hash fc96dd60175f16e1 --positions "x,y,z;x,y,z;..."
//
// Behavior:
//  - Locates every occurrence of the fog pkfx hash (LE bytes).
//  - Pairs each occurrence with the next f32 position triple inside the same
//    placement block (documented pairing: ref -> next triple within 200 bytes,
//    as verified on the 2026-11-04 map: refs 2664..4408 -> positions 2724..4496).
//  - Requires the number of positions to equal the number of fog references.
//  - Writes only the 12-byte triples; asserts size unchanged and reports a
//    byte-diff summary for verification.

const fs = require('fs');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--input') out.input = argv[++i];
    else if (argv[i] === '--output') out.output = argv[++i];
    else if (argv[i] === '--fog-hash') out.fogHash = argv[++i];
    else if (argv[i] === '--positions') out.positions = argv[++i];
    else if (argv[i] === '--report') out.report = argv[++i];
    else throw new Error('unknown argument ' + argv[i]);
  }
  for (const k of ['input', 'output', 'fogHash', 'positions']) if (!out[k]) throw new Error('missing --' + k);
  return out;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const buf = fs.readFileSync(args.input);
  const fog = Buffer.from(args.fogHash, 'hex');
  if (fog.length !== 8) throw new Error('--fog-hash must be 16 hex chars');

  const refs = [];
  let i = 0;
  while ((i = buf.indexOf(fog, i)) !== -1) { refs.push(i); i += 8; }

  // pair refs with the immediately following in-band f32 triple within 200 bytes
  const pairs = [];
  for (const r of refs) {
    let found = null;
    for (let p = r + 8; p + 12 <= Math.min(buf.length, r + 200); p += 4) {
      const x = buf.readFloatLE(p), y = buf.readFloatLE(p + 4), z = buf.readFloatLE(p + 8);
      if (![x, y, z].every(Number.isFinite)) continue;
      const m = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
      if (m < 1 || m > 20000) continue;
      found = { p, x, y, z };
      break;
    }
    if (!found) throw new Error('no position triple within 200 bytes after fog ref at ' + r);
    pairs.push({ ref: r, ...found });
  }

  const wanted = args.positions.split(';').filter(Boolean).map(s => {
    const [x, y, z] = s.split(',').map(Number);
    if (![x, y, z].every(Number.isFinite)) throw new Error('bad position ' + s);
    return { x, y, z };
  });
  if (wanted.length !== pairs.length) throw new Error('positions count ' + wanted.length + ' != fog refs ' + pairs.length);

  const out = Buffer.from(buf);
  const changes = [];
  for (let k = 0; k < pairs.length; k++) {
    const { p, x, y, z } = pairs[k];
    out.writeFloatLE(wanted[k].x, p);
    out.writeFloatLE(wanted[k].y, p + 4);
    out.writeFloatLE(wanted[k].z, p + 8);
    changes.push({ ref: pairs[k].ref, offset: p, from: [x, y, z], to: [wanted[k].x, wanted[k].y, wanted[k].z] });
  }

  if (out.length !== buf.length) throw new Error('size changed');

  let diffs = 0;
  for (let q = 0; q < buf.length; q++) if (buf[q] !== out[q]) diffs++;

  fs.writeFileSync(args.output, out);
  const report = {
    schema: 'aurora-forge/gameobjects-placement-patch/v1',
    input: args.input,
    output: args.output,
    fogRefs: refs.length,
    size: buf.length,
    changedBytes: diffs,
    changes
  };
  if (args.report) fs.writeFileSync(args.report, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}

main();
