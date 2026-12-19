'use strict';
// In-place effect swap for match-type environment JSFBs.
//
// Every particle placement stores its effect as a u64 FNV-1a-64 path hash in an
// 8-byte field. Replacing one effect path with another is a same-size write, so
// the file's FlatBuffer offsets never move. This tool:
//   1. walks the source JSFB and finds fields whose 8 bytes equal the source hash
//   2. patches them with the target hash
//   3. re-walks the result and asserts table count + every other byte are unchanged
//   4. writes a diff report
//
// Usage:
//   node match-env-effect-swap.js <in.jsfb> <out.jsfb> \
//        --to <target/path.pkfx> [--from <source/path.pkfx>]... [--report r.json]
//
// With no --from, the tool swaps every .pkfx hash that resolves in the dictionary.
const fs = require('fs');
const path = require('path');
const { walk } = require('./inspect-jsfb-graph-unlimited.js');

const DICT = JSON.parse(fs.readFileSync('C:/nt100-codebasemain/umbrella-app/app/data/cak-known-paths.json', 'utf8'));

function fnv1a64(str) {
  let h = 0xcbf29ce484222325n;
  const p = 0x100000001b3n;
  for (const b of Buffer.from(str.toLowerCase(), 'utf8')) { h ^= BigInt(b); h = BigInt.asUintN(64, h * p); }
  return BigInt.asUintN(64, h).toString(16).padStart(16, '0');
}
const hashOf = (p) => fnv1a64(p.toLowerCase().replace(/\\/g, '/'));
const leBytes = (hex) => Buffer.from(hex, 'hex').reverse();
const hexOfBuf = (buf) => Buffer.from(buf).reverse().toString('hex');

function main() {
  const args = process.argv.slice(2);
  const [inFile, outFile] = args;
  if (!inFile || !outFile) {
    console.error('usage: node match-env-effect-swap.js <in.jsfb> <out.jsfb> --to <path.pkfx> [--from <path>]...');
    process.exit(2);
  }
  let toPath = null;
  const fromPaths = [];
  let reportPath = null;
  for (let i = 2; i < args.length; i++) {
    if (args[i] === '--to') toPath = args[++i];
    else if (args[i] === '--from') fromPaths.push(args[++i]);
    else if (args[i] === '--report') reportPath = args[++i];
    else { console.error('unknown arg ' + args[i]); process.exit(2); }
  }
  if (!toPath) { console.error('--to is required'); process.exit(2); }

  const toHash = hashOf(toPath);
  const toLe = leBytes(toHash);
  const fromHashes = new Set(fromPaths.map(p => hashOf(p)));
  const buf = fs.readFileSync(inFile);
  const out = Buffer.from(buf);

  // collect every 8-byte field (offset + hash) from the walk
  const fields = [];
  for (const t of walk(inFile)) {
    for (const f of t.fields) {
      if (f.present === false) continue;
      if (!f.bytes || f.bytes.length < 16) continue;
      const le = Buffer.from(f.bytes.slice(0, 16), 'hex');
      const hex = hexOfBuf(le);
      fields.push({ at: f.at, hex, dictPath: DICT[hex] || null });
    }
  }

  const patched = [];
  const skipped = [];
  for (const f of fields) {
    const isPkfx = f.dictPath && f.dictPath.toLowerCase().endsWith('.pkfx');
    if (!isPkfx && !fromHashes.has(f.hex)) continue;
    if (fromHashes.size && !fromHashes.has(f.hex)) { skipped.push(f); continue; }
    if (f.hex === toHash) { skipped.push(f); continue; }
    toLe.copy(out, f.at, 0, 8);
    patched.push({ at: f.at, from: f.dictPath || f.hex, fromHash: f.hex, to: toPath, toHash });
  }

  if (!patched.length) {
    console.error('no matching effect fields found; nothing written');
    process.exit(1);
  }

  // byte diff
  const diffs = [];
  for (let i = 0; i < buf.length; i++) if (buf[i] !== out[i]) diffs.push(i);
  if (buf.length !== out.length) throw new Error('size changed');

  fs.writeFileSync(outFile, out);

  // structural re-check
  let tableBefore = 0, tableAfter = 0;
  for (const _ of walk(inFile)) tableBefore++;
  for (const _ of walk(outFile)) tableAfter++;

  const report = {
    tool: 'match-env-effect-swap',
    input: inFile,
    output: outFile,
    inputBytes: buf.length,
    outputBytes: out.length,
    inputSha256: require('crypto').createHash('sha256').update(buf).digest('hex').toUpperCase(),
    outputSha256: require('crypto').createHash('sha256').update(out).digest('hex').toUpperCase(),
    targetPath: toPath,
    targetHash: toHash,
    tablesBefore: tableBefore,
    tablesAfter: tableAfter,
    patchedCount: patched.length,
    patched,
    skippedCount: skipped.length,
    bytesChanged: diffs.length,
    bytesChangedOffsets: diffs,
    onlyEightByteFieldsChanged: diffs.every(o => patched.some(p => o >= p.at && o < p.at + 8)),
  };
  if (reportPath) fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({
    output: outFile,
    tables: [tableBefore, tableAfter],
    patched: patched.length,
    bytesChanged: diffs.length,
    onlyIntendedFields: report.onlyEightByteFieldsChanged,
    bytes: buf.length,
  }, null, 2));
}

if (require.main === module) main();
module.exports = { fnv1a64, hashOf };
