#!/usr/bin/env node
'use strict';
// Aurora Forge — Havok tag-file (.hkt) inspector and verified value patcher.
//
// A 2K26 .hkt is an hkTagfile: "TAG0" + "SDKV" + an SDK version string, then
// size-tagged sections (DATA, TYPE, INDX, TPTR, TAIL...). The addon's hkLib.dll
// rebuilds these from typed classes; Aurora does not have that class schema, so
// this tool does the two things that are provable from the bytes:
//
//   inspect  — list sections, their offsets/sizes, and the type-name strings
//              found in the TYPE section;
//   patch    — write a scalar (f32/u32/u64) at an explicit absolute offset and
//              assert that no other byte in the file changed.
//
// It never claims to know which physics field a given offset is.
const fs = require('fs');

const KNOWN = ['TAG0', 'SDKV', 'DATA', 'TYPE', 'INDX', 'TPTR', 'TAIL', 'TNA1', 'TBDY', 'THSH'];

function findSections(buf) {
  const hits = [];
  for (let i = 0; i + 4 <= buf.length; i++) {
    const tag = buf.toString('ascii', i, i + 4);
    if (KNOWN.includes(tag)) hits.push({ tag, at: i });
  }
  // keep the first occurrence of each tag that is plausibly a section header
  const sections = [];
  for (let k = 0; k < hits.length; k++) {
    const h = hits[k];
    if (h.tag === 'SDKV') continue;
    const payloadStart = h.at + 4;
    const next = hits.slice(k + 1).find(x => x.tag !== 'SDKV');
    const payloadEnd = next ? next.at : buf.length;
    sections.push({ tag: h.tag, headerAt: h.at, payloadStart, payloadEnd, payloadBytes: payloadEnd - payloadStart });
  }
  return sections;
}

function typeNames(buf, sections) {
  const type = sections.find(s => s.tag === 'TYPE');
  if (!type) return [];
  const text = buf.subarray(type.payloadStart, type.payloadEnd).toString('latin1');
  return [...new Set(text.split(/\0+/).map(s => s.trim()).filter(s => /^[A-Za-z_][A-Za-z0-9_:<> ]{2,80}$/.test(s)))];
}

function inspect(file) {
  const buf = fs.readFileSync(file);
  const ident = buf.toString('ascii', 4, 8);
  if (ident !== 'TAG0') throw new Error('not a Havok tag file (missing TAG0 at 4)');
  const sdk = buf.toString('ascii', 12, 16) === 'SDKV' ? buf.toString('ascii', 16, 24).replace(/\0+$/, '') : null;
  const sections = findSections(buf);
  return {
    file,
    bytes: buf.length,
    sha256: require('crypto').createHash('sha256').update(buf).digest('hex').toUpperCase(),
    sdkVersion: sdk,
    sections: sections.map(s => ({ tag: s.tag, headerAt: s.headerAt, payloadBytes: s.payloadBytes })),
    typeNames: typeNames(buf, sections),
  };
}

function patchScalar(file, output, edits) {
  const src = fs.readFileSync(file);
  const out = Buffer.from(src);
  const touched = [];
  for (const e of edits) {
    const at = Number(e.at);
    if (!Number.isInteger(at) || at < 0) throw new Error('bad offset ' + e.at);
    if (e.kind === 'f32') {
      if (at + 4 > out.length) throw new Error('f32 at ' + at + ' exceeds file');
      out.writeFloatLE(Number(e.value), at); touched.push({ at, kind: 'f32', bytes: 4, to: Number(e.value) });
    } else if (e.kind === 'u32') {
      if (at + 4 > out.length) throw new Error('u32 at ' + at + ' exceeds file');
      out.writeUInt32LE(Number(e.value) >>> 0, at); touched.push({ at, kind: 'u32', bytes: 4, to: Number(e.value) >>> 0 });
    } else if (e.kind === 'u64') {
      if (at + 8 > out.length) throw new Error('u64 at ' + at + ' exceeds file');
      out.writeBigUInt64LE(BigInt.asUintN(64, BigInt(e.value)), at); touched.push({ at, kind: 'u64', bytes: 8, to: String(e.value) });
    } else throw new Error('unsupported kind ' + e.kind);
  }
  const allowed = new Set();
  for (const t of touched) for (let i = t.at; i < t.at + t.bytes; i++) allowed.add(i);
  const outside = [];
  for (let i = 0; i < src.length; i++) if (src[i] !== out[i] && !allowed.has(i)) outside.push(i);
  if (outside.length) throw new Error('write touched bytes outside the requested edits: ' + outside.slice(0, 8).join(','));
  fs.writeFileSync(output, out);
  return { file, output, bytes: out.length, touched, sha256: require('crypto').createHash('sha256').update(out).digest('hex').toUpperCase() };
}

module.exports = { inspect, patchScalar, findSections, typeNames };

if (require.main === module) {
  const [cmd, file, out] = process.argv.slice(2);
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i < 0 ? undefined : process.argv[i + 1]; };
  if (cmd === 'inspect') console.log(JSON.stringify(inspect(file), null, 2));
  else if (cmd === 'patch') {
    const edits = JSON.parse(fs.readFileSync(arg('edits'), 'utf8'));
    console.log(JSON.stringify(patchScalar(file, out, edits), null, 2));
  } else { console.error('usage: node hkt-2k26.js inspect <file> | patch <file> <out> --edits edits.json'); process.exit(2); }
}
