'use strict';
// Aurora Forge — TCAW editor CLI (clean-room).
//
//   node cli.js inspect  <pack.tcaw | folder-export>
//   node cli.js validate <pack.tcaw | folder-export>
//   node cli.js roundtrip <in.tcaw> <out.tcaw>
//   node cli.js edit <pack.tcaw | folder-export> [--ops ops.json] [--out out.tcaw]
//                     [--apply] [--show-json]
//   node cli.js selftest
//
// `edit` is a dry run unless --apply is given. All commands print JSON and use
// exit code 0 for success, 1 for a validation/operation failure and 2 for a
// usage error. The container key is never printed.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const tcaw = require('./tcaw.js');
const model = require('./attire-model.js');
const operations = require('./operations.js');
const service = require('./pack-service.js');

const TAG = 'tribute-cas-editor-v1-0';

function out(payload) {
  process.stdout.write(JSON.stringify(payload, null, 2) + '\n');
}

function fail(code, message, extra) {
  out({ ok: false, error: { code, message, ...(extra || {}) } });
  process.exitCode = 1;
}

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function summarizePack(pack) {
  const slots = [];
  for (let a = 0; a < 2; a++) {
    for (let l = 0; l < 2; l++) {
      const layer = pack.attire.attires[a].layers[l];
      const occupied = operations.listOccupied(pack.attire, a, l);
      slots.push({
        index: a * 2 + l,
        name: model.outfitSlotName(a * 2 + l),
        pieces: layer.pieces.length,
        occupied: occupied.length,
        occupiedIndices: occupied.map((p) => p.pieceIndex),
      });
    }
  }
  const summary = {
    kind: pack.kind,
    path: pack.path,
    displayName: pack.displayName,
    cawType: pack.cawType,
    slotId: pack.slotId,
    attire: {
      schema: pack.attire.schema,
      cawSlotId: pack.attire.cawSlotId,
      cawType: pack.attire.cawType,
      slots,
      totals: {
        attires: pack.attire.attires.length,
        layers: pack.attire.attires.length * 2,
        pieces: slots.reduce((n, s) => n + s.pieces, 0),
        occupied: slots.reduce((n, s) => n + s.occupied, 0),
      },
    },
  };
  if (pack.kind === 'tcaw') {
    summary.fileLength = pack.fileLength;
    summary.sha256 = pack.sha256;
    summary.header = {
      version: pack.header.version,
      flags: pack.header.flags,
      nameLen: pack.header.nameLen,
      uncompressedLen: pack.uncompressedLen,
      compressedLen: pack.compressedLen,
      headerLength: pack.headerLength,
    };
    summary.nonceHex = Buffer.from(pack.nonce).toString('hex');
    summary.members = [...pack.members.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([id, bytes]) => ({
        id,
        name: tcaw.memberName(id),
        length: bytes.length,
        sha256: crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase(),
      }));
  } else {
    summary.attirePath = pack.attirePath;
    summary.metaPath = pack.metaPath;
  }
  return summary;
}

function cmdInspect(positional) {
  if (positional.length !== 1) throw new service.PackServiceError('USAGE', 'usage: inspect <pack.tcaw | folder-export>');
  const pack = service.openTarget(positional[0]);
  out({ ok: true, tag: TAG, ...summarizePack(pack) });
}

function cmdValidate(positional) {
  if (positional.length !== 1) throw new service.PackServiceError('USAGE', 'usage: validate <pack.tcaw | folder-export>');
  const pack = service.openTarget(positional[0]);
  const { errors, warnings } = model.validateDocument(pack.attire);
  if (errors.length > 0) {
    fail('VALIDATION', `attire document has ${errors.length} violation(s)`, { errors, warnings });
    return;
  }
  out({ ok: true, tag: TAG, errors: [], warnings, ...summarizePack(pack) });
}

function cmdRoundtrip(positional) {
  if (positional.length !== 2) throw new service.PackServiceError('USAGE', 'usage: roundtrip <in.tcaw> <out.tcaw>');
  const [inputPath, outputPath] = positional;
  const result = tcaw.readPackDetailed(inputPath);
  if (!result.ok) throw new service.PackServiceError(result.code, result.message);
  const pack = result.pack;
  const info = tcaw.writePack({
    path: outputPath,
    header: {
      slotId: pack.header.slotId,
      cawType: pack.header.cawType,
      uniqueId: pack.header.uniqueId,
      displayName: pack.header.displayName,
    },
    members: pack.members,
    nonce: pack.nonce,
    // Preserve the exact encrypted payload so the round trip is byte-identical
    // regardless of zlib implementation differences.
    reuse: { inner: pack.inner, ciphertext: pack.ciphertext, tag: pack.tag },
  });
  const inputBytes = fs.readFileSync(inputPath);
  const outputBytes = fs.readFileSync(outputPath);
  const identical = Buffer.compare(inputBytes, outputBytes) === 0;
  const reread = tcaw.readPackDetailed(outputPath);
  const membersMatch = reread.ok && Buffer.compare(reread.pack.inner, pack.inner) === 0;
  if (!identical || !membersMatch) {
    fail('ROUNDTRIP_MISMATCH', 'round trip is not byte-identical', {
      byteIdentical: identical,
      membersMatch,
      inputSha256: crypto.createHash('sha256').update(inputBytes).digest('hex').toUpperCase(),
      outputSha256: crypto.createHash('sha256').update(outputBytes).digest('hex').toUpperCase(),
    });
    return;
  }
  // The container round trip does not require member 3 to be a valid attire
  // document; report the counts when it parses and say so when it does not.
  let doc = null;
  try {
    doc = model.openDocument(pack.members.get(tcaw.ATTIRE_MEMBER_ID).toString('utf8'));
  } catch {
    doc = null;
  }
  let occupied = null;
  let pieces = null;
  if (doc) {
    occupied = 0;
    pieces = 0;
    for (let a = 0; a < 2; a++) {
      for (let l = 0; l < 2; l++) {
        occupied += operations.listOccupied(doc, a, l).length;
        pieces += doc.attires[a].layers[l].pieces.length;
      }
    }
  }
  out({
    ok: true,
    tag: TAG,
    byteIdentical: true,
    membersMatch: true,
    bytes: inputBytes.length,
    inputSha256: crypto.createHash('sha256').update(inputBytes).digest('hex').toUpperCase(),
    outputSha256: crypto.createHash('sha256').update(outputBytes).digest('hex').toUpperCase(),
    memberCount: pack.members.size,
    members: [...pack.members.keys()].sort((a, b) => a - b),
    attireParsed: doc !== null,
    attires: doc ? doc.attires.length : null,
    layers: doc ? doc.attires.length * 2 : null,
    pieces,
    occupied,
    output: info,
  });
}

function loadOps(file) {
  if (!file) return [];
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new operations.OperationError('BAD_OPS_FILE', `could not read ops file ${file}: ${err.message}`);
  }
  if (!Array.isArray(raw)) throw new operations.OperationError('BAD_OPS_FILE', 'ops file must contain a JSON array');
  return raw;
}

function applyOp(pack, op) {
  if (!op || typeof op !== 'object' || typeof op.op !== 'string') {
    throw new operations.OperationError('BAD_OP', 'each operation needs a string "op"');
  }
  const doc = pack.attire;
  switch (op.op) {
    case 'swap':
      return operations.swapPiece(doc, op.attire, op.layer, op.pieceIndex, op.category, op.partsNo);
    case 'add':
      return operations.addPiece(doc, op.attire, op.layer, op.category, op.partsNo);
    case 'remove':
      return operations.removePiece(doc, op.attire, op.layer, op.pieceIndex);
    case 'appearance':
      return operations.setAppearance(doc, op.attire, op.layer, op.pieceIndex, {
        colors: op.colors,
        materials: op.materials,
      });
    case 'copy': {
      if (typeof op.from !== 'string') throw new operations.OperationError('BAD_OP', 'copy needs a "from" path');
      const source = service.openTarget(op.from);
      return operations.copyFromPack(source.attire, doc, op.attire, op.layer, op.pieceIndex, op.category);
    }
    default:
      throw new operations.OperationError('BAD_OP', `unknown operation ${JSON.stringify(op.op)}`);
  }
}

function cmdEdit(positional, flags) {
  if (positional.length !== 1) throw new service.PackServiceError('USAGE', 'usage: edit <pack.tcaw | folder-export> [--ops ops.json] [--out out.tcaw] [--apply]');
  const pack = service.openTarget(positional[0]);
  const ops = loadOps(flags.ops);
  const results = [];
  for (let i = 0; i < ops.length; i++) {
    try {
      const piece = applyOp(pack, ops[i]);
      results.push({ index: i, op: ops[i].op, ok: true, pieceIndex: piece.pieceIndex, id: piece.id });
    } catch (err) {
      results.push({ index: i, op: ops[i] && ops[i].op, ok: false, error: { code: err.code || 'ERROR', message: err.message } });
      fail('OPERATION_FAILED', `operation ${i} (${ops[i] && ops[i].op}) failed: ${err.message}`, { operations: results });
      return;
    }
  }

  const resultJson = model.prepareForSave(pack.attire, { cawSlotId: pack.slotId, cawType: pack.cawType });
  const result = {
    ok: true,
    tag: TAG,
    dryRun: !flags.apply,
    operations: results,
    result: {
      schema: pack.attire.schema,
      cawSlotId: pack.attire.cawSlotId,
      cawType: pack.attire.cawType,
      jsonBytes: Buffer.byteLength(resultJson, 'utf8'),
      jsonSha256: crypto.createHash('sha256').update(resultJson).digest('hex').toUpperCase(),
      ...(flags['show-json'] ? { json: resultJson } : {}),
    },
  };

  if (!flags.apply) {
    out(result);
    return;
  }

  if (pack.kind === 'tcaw') {
    if (!flags.out) throw new service.PackServiceError('USAGE', '--apply on a .tcaw requires --out');
    const info = service.savePack(pack, { outPath: flags.out });
    result.output = info;
  } else {
    if (flags.out) result.warning = '--out is ignored for a folder export; the attire JSON is written in place';
    const info = service.savePack(pack, {});
    result.output = info;
  }
  out(result);
}

function cmdSelftest() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcaw-selftest-'));
  const file = path.join(dir, 'selftest.tcaw');
  try {
    const attire = model.createDocument({ schema: 1, cawSlotId: 0, cawType: 1 });
    model.ensureShape(attire);
    operations.addPiece(attire, 0, 0, 44, 7);
    const json = model.prepareForSave(attire, { cawSlotId: 0, cawType: 1 });
    const write = tcaw.writePack({
      path: file,
      header: { slotId: 3000, cawType: 1, uniqueId: 7, displayName: 'TEST' },
      members: new Map([[1, Buffer.from('{"ok":true}', 'utf8')], [3, Buffer.from(json, 'utf8')]]),
    });
    const read = tcaw.readPack(file);
    if (!read) throw new Error('self-test read failed');
    const checks = {
      slotId: read.header.slotId === 3000,
      cawType: read.header.cawType === 1,
      uniqueId: read.header.uniqueId === 7,
      displayName: read.header.displayName === 'TEST',
      member1: read.members.get(1).toString('utf8') === '{"ok":true}',
      member3: read.members.get(3).toString('utf8') === json,
      fileLength: read.fileLength === write.fileLength,
    };
    const ok = Object.values(checks).every(Boolean);
    out({ ok, tag: TAG, checks, fileLength: write.fileLength, sha256: write.sha256 });
    if (!ok) process.exitCode = 1;
  } finally {
    try { fs.unlinkSync(file); } catch { /* ignore */ }
    try { fs.rmdirSync(dir); } catch { /* ignore */ }
  }
}

function main(argv) {
  const { positional, flags } = parseArgs(argv);
  const command = positional[0];
  const rest = positional.slice(1);
  try {
    switch (command) {
      case 'inspect': cmdInspect(rest); break;
      case 'validate': cmdValidate(rest); break;
      case 'roundtrip': cmdRoundtrip(rest); break;
      case 'edit': cmdEdit(rest, flags); break;
      case 'selftest': cmdSelftest(); break;
      default:
        process.stderr.write(
          'usage: node cli.js <inspect|validate|roundtrip|edit|selftest> ...\n' +
          '  inspect  <pack.tcaw | folder-export>\n' +
          '  validate <pack.tcaw | folder-export>\n' +
          '  roundtrip <in.tcaw> <out.tcaw>\n' +
          '  edit <pack.tcaw | folder-export> [--ops ops.json] [--out out.tcaw] [--apply] [--show-json]\n' +
          '  selftest\n',
        );
        process.exitCode = 2;
    }
  } catch (err) {
    const code = err && err.code ? err.code : 'ERROR';
    fail(code, err && err.message ? err.message : String(err), err && err.details ? { details: err.details } : undefined);
    if (code === 'USAGE') process.exitCode = 2;
  }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { main, summarizePack, applyOp, loadOps };
