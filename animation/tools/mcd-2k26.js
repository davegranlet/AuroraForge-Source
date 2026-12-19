#!/usr/bin/env node
'use strict';
// Aurora Forge — .mcd (model container) inspector.
//
// Observed container facts, verified on shipped files:
//   bytes 0..3   "MCD!"
//   bytes 4..7   u32 version (4 on the 2K26 attire files)
//   later        "MDL!" chunks and skeleton/part name strings
//
// The ATEXT table is NOT decoded: on 927_Attire.mcd the u32 pair after "ATEXT"
// yields 1,792-byte strides into float vertex data, not name offsets, so the
// "ATEXT name table" reading in the vendor notes does not hold for this build.
// This tool therefore reports structure and names it can prove, and says so.
const fs = require('fs');

function inspectMcd(file) {
  const buf = fs.readFileSync(file);
  const head = buf.toString('ascii', 0, 4);
  if (head !== 'MCD!') throw new Error('not an MCD container (missing MCD!)');
  const version = buf.readUInt32LE(4);

  const latin = buf.toString('latin1');
  const mdl = [];
  for (let i = 0; i + 4 <= buf.length; i++) if (buf.toString('ascii', i, i + 4) === 'MDL!') mdl.push(i);

  const bones = [...new Set((latin.match(/\b[JH]_[A-Za-z0-9_]{1,40}\b/g) || []))];
  const parts = [...new Set((latin.match(/\b[a-z][a-z0-9_]{2,30}:skinned\b/g) || []))];

  return {
    file,
    bytes: buf.length,
    sha256: require('crypto').createHash('sha256').update(buf).digest('hex').toUpperCase(),
    magic: head,
    version,
    mdlChunks: mdl.length,
    mdlOffsets: mdl.slice(0, 8),
    bones: bones.sort(),
    parts: parts.sort(),
    notes: [
      'ATEXT name-table decoding is not established for this build; offsets after the ATEXT tag resolve into vertex data.',
      'No writer: mesh authoring is not implemented.',
    ],
  };
}

function compareMcd(a, b) {
  const A = inspectMcd(a), B = inspectMcd(b);
  return {
    a: { file: A.file, bytes: A.bytes, bones: A.bones.length, parts: A.parts.length },
    b: { file: B.file, bytes: B.bytes, bones: B.bones.length, parts: B.parts.length },
    bonesOnlyInA: A.bones.filter(x => !B.bones.includes(x)),
    bonesOnlyInB: B.bones.filter(x => !A.bones.includes(x)),
    partsOnlyInA: A.parts.filter(x => !B.parts.includes(x)),
    partsOnlyInB: B.parts.filter(x => !A.parts.includes(x)),
    partsRemoved: A.parts.filter(x => !B.parts.includes(x)),
  };
}

module.exports = { inspectMcd, compareMcd };

if (require.main === module) {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === 'inspect') console.log(JSON.stringify(inspectMcd(a), null, 2));
  else if (cmd === 'compare') console.log(JSON.stringify(compareMcd(a, b), null, 2));
  else { console.error('usage: node mcd-2k26.js inspect <file> | compare <a> <b>'); process.exit(2); }
}
