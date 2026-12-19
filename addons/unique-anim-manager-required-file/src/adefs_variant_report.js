#!/usr/bin/env node
'use strict';
// Aurora Forge — ADefs variant report.
//
// `wwe.adefs` (AnimSystem/wwe) is a large ADefs *project* payload: `epyt`
// version 0 followed by a `jorp` tree (Project/Names/Paths/Defaults...), not
// the sequential animation-definition payload that
// animation/tools/adefs-payload.js parses (version 1, `sgra`/`feda`...).
// It also expands past the 64 MiB guard in adefs-file.js.
//
// This tool therefore does the two things the existing tools cannot:
//   1. decode any-size ADefs wrapper (zlib, or Oodle through the existing
//      AuroraCakHelper contract);
//   2. report the payload census and, against a reference, the changed bytes,
//      inserted blocks and new name-like strings.
// It never writes an ADefs file and does not attempt to be a second full parser.

const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

const SCHEMA = 'aurora-forge/adefs-variant-report/v1';
const HELPER = path.resolve(__dirname, '..', '..', '..', 'umbrella-app', 'app', 'tools', 'cak-helper', 'AuroraCakHelper.exe');
const NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_.\/%-]{4,79}$/;

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();

function decodeEnvelope(raw, options = {}) {
  if (raw.toString('ascii', 0, 4) !== '_rev' || raw.readUInt32LE(4) !== 6 ||
      raw.toString('ascii', 8, 12) !== 'czis' || raw.toString('ascii', 16, 20) !== 'uzis') {
    throw new Error('not an ADefs v6 wrapper');
  }
  const compressedBytes = raw.readUInt32LE(12);
  const expandedBytes = raw.readUInt32LE(20);
  if (compressedBytes !== raw.length - 24) throw new Error('compressed size does not match the file');
  if (raw[24] === 0x78) {
    const payload = zlib.inflateSync(raw.subarray(24));
    if (payload.length !== expandedBytes) throw new Error('expanded size mismatch');
    return { codec: 'zlib', compressedBytes, expandedBytes, payload };
  }
  const workRoot = options.work || path.join(process.cwd(), '.local', 'addons-analysis', 'unique-anim-manager-required-file', 'work');
  if (!options.oodle) throw new Error('Oodle ADefs need --oodle <oo2core dll>');
  fs.mkdirSync(workRoot, { recursive: true });
  const scratch = fs.mkdtempSync(path.join(workRoot, 'adefs-'));
  try {
    const archivePath = path.join(scratch, 'wrapped.adefs');
    fs.writeFileSync(archivePath, raw);
    const requestPath = path.join(scratch, 'request.json');
    fs.writeFileSync(requestPath, JSON.stringify({
      archivePath, outputRoot: scratch, archiveKey: 0, overwrite: false,
      entries: [{ id: 0, offset: 24, storedSize: compressedBytes, expandedSize: expandedBytes,
        compressed: true, protected: false, relativePath: 'payload.bin' }],
      oodlePath: options.oodle,
    }));
    const run = cp.spawnSync(options.helper || HELPER, [requestPath],
      { encoding: 'utf8', windowsHide: true, timeout: 300000, maxBuffer: 4 * 1024 * 1024 });
    if (run.error || run.status !== 0) {
      throw new Error(`Aurora codec failed: ${run.error ? run.error.message : run.stderr || run.stdout}`);
    }
    const payload = fs.readFileSync(path.join(scratch, 'payload.bin'));
    if (payload.length !== expandedBytes) throw new Error('decoded size mismatch');
    return { codec: 'oodle', compressedBytes, expandedBytes, payload };
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

function tagCensus(payload) {
  const counts = {};
  for (let i = 0; i + 4 <= payload.length; i++) {
    // tags are short lower-case reversed words (epyt, jorp, sgra, ...)
    const a = payload[i], b = payload[i + 1], c = payload[i + 2], d = payload[i + 3];
    if (a >= 0x61 && a <= 0x7a && b >= 0x61 && b <= 0x7a && c >= 0x61 && c <= 0x7a && d >= 0x61 && d <= 0x7a) {
      const tag = payload.toString('ascii', i, i + 4);
      counts[tag] = (counts[tag] || 0) + 1;
    }
  }
  return Object.fromEntries(Object.entries(counts).sort((x, y) => y[1] - x[1]).slice(0, 40));
}

function nameStrings(payload) {
  // NUL-delimited runs over the name character set, then a word-shape filter.
  // The filter keeps names like Play_sfx_SF6_shoryuken and drops binary runs
  // such as K2l2_prg that happen to be printable.
  const allowed = new Set(Buffer.from('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_./%-', 'latin1'));
  const word = /^[A-Za-z]{2,}[A-Za-z0-9]*(?:_[A-Za-z0-9]{2,})+$/;
  const simple = /^[A-Za-z]{4,30}$/;
  const out = new Set();
  let i = 0;
  while (i < payload.length) {
    if (!allowed.has(payload[i])) { i++; continue; }
    let j = i;
    while (j < payload.length && allowed.has(payload[j])) j++;
    const bounded = (i === 0 || payload[i - 1] === 0) && (j === payload.length || payload[j] === 0);
    if (bounded && j - i >= 4 && j - i <= 80) {
      const value = payload.toString('latin1', i, j);
      if (word.test(value) || simple.test(value)) out.add(value);
    }
    i = j;
  }
  return out;
}
function firstDifference(a, b) {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i++;
  return i;
}

function analyze(file, options = {}) {
  const raw = fs.readFileSync(file);
  const envelope = decodeEnvelope(raw, options);
  const payload = envelope.payload;
  const report = {
    schema: SCHEMA,
    file: path.resolve(file),
    bytes: raw.length,
    sha256: sha(raw),
    wrapper: { version: 6, codec: envelope.codec, compressedBytes: envelope.compressedBytes, expandedBytes: envelope.expandedBytes },
    payload: {
      bytes: payload.length,
      sha256: sha(payload),
      head: payload.toString('latin1', 0, 24),
      hasProjectTag: payload.includes(Buffer.from('jorp')),
      hasSequentialTags: payload.includes(Buffer.from('feda')) || payload.includes(Buffer.from('adef')),
      tagCensus: tagCensus(payload),
      nameStrings: nameStrings(payload).size,
    },
  };
  if (options.reference) {
    const reference = analyzeReference(options.reference, options);
    const a = reference.payload;
    const b = payload;
    const prefix = firstDifference(a, b);
    let suffix = 0;
    while (suffix < Math.min(a.length, b.length) - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;
    const changedRegionBytes = Math.max(0, b.length - prefix - suffix);
    const namesA = nameStrings(a);
    const namesB = nameStrings(b);
    report.reference = { file: path.resolve(options.reference), payloadBytes: a.length, payloadSha256: sha(a) };
    report.diff = {
      payloadBytesDelta: b.length - a.length,
      firstDifference: prefix,
      commonPrefix: prefix,
      commonSuffix: suffix,
      changedRegionBytes,
      newNameStrings: [...namesB].filter((name) => !namesA.has(name)).sort().slice(0, 200),
      removedNameStrings: [...namesA].filter((name) => !namesB.has(name)).sort().slice(0, 200),
    };
  }
  return report;
}

function analyzeReference(file, options) {
  const raw = fs.readFileSync(file);
  const envelope = decodeEnvelope(raw, options);
  return { ...envelope, payload: envelope.payload };
}

function main(argv) {
  const [cmd, file] = argv;
  if (cmd !== 'analyze' || !file) {
    throw new Error('usage: adefs_variant_report.js analyze <file> [--reference <adefs>] [--oodle <dll>] [--work <dir>] [--helper <exe>]');
  }
  const opt = (name) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : undefined; };
  const report = analyze(file, {
    reference: opt('reference'), oodle: opt('oodle'),
    work: opt('work'), helper: opt('helper'),
  });
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  return 0;
}

module.exports = { analyze, decodeEnvelope, tagCensus, nameStrings, SCHEMA };

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (error) { console.error(String(error && error.message ? error.message : error)); process.exitCode = 2; }
}
