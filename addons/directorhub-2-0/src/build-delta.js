'use strict';
// Aurora Forge — structural delta between two PE builds of the same plug-in.
//
// Purpose (spec: ../../SPEC.md Part B): decide whether a `.dlp` and an `.asi` that ship
// side by side are "the same program with a different host contract" or two products,
// and describe what a bundled proxy DLL adds. Nothing here executes or unpacks anything:
// it reads headers, section bytes, the import/export tables and printable strings.
//
// We use it instead of a general-purpose disassembler because the question is structural:
// same sections? same imports? same string vocabulary? which strings are unique to one
// build? Reusable for every remaining `.asi`/`.dlp` pair in the add-on set.

const crypto = require('crypto');
const fs = require('fs');

const IMAGE_DIRECTORY_ENTRY_EXPORT = 0;
const IMAGE_DIRECTORY_ENTRY_IMPORT = 1;

function u16(b, o) { return b.readUInt16LE(o); }
function u32(b, o) { return b.readUInt32LE(o); }

function readPeFacts(buffer) {
  if (buffer.length < 0x40 || buffer[0] !== 0x4d || buffer[1] !== 0x5a) throw new Error('not a PE: no MZ header');
  const peOff = u32(buffer, 0x3c);
  if (peOff + 24 > buffer.length || buffer.readUInt32LE(peOff) !== 0x00004550) throw new Error('not a PE: no PE signature');
  const coff = peOff + 4;
  const machine = u16(buffer, coff);
  const numberOfSections = u16(buffer, coff + 2);
  const timestamp = u32(buffer, coff + 4);
  const sizeOfOptionalHeader = u16(buffer, coff + 16);
  const characteristics = u16(buffer, coff + 18);
  const opt = coff + 20;
  const magic = u16(buffer, opt);
  const pe32plus = magic === 0x20b;
  const entryRva = u32(buffer, opt + 16);
  const imageBase = pe32plus ? Number(buffer.readBigUInt64LE(opt + 24)) : u32(buffer, opt + 28);
  const subsystem = u16(buffer, opt + 68);
  const numDirs = u32(buffer, opt + (pe32plus ? 108 : 92));
  const dirBase = opt + (pe32plus ? 112 : 96);
  const dirs = [];
  for (let i = 0; i < Math.min(numDirs, 16); i += 1) {
    dirs.push({ rva: u32(buffer, dirBase + i * 8), size: u32(buffer, dirBase + i * 8 + 4) });
  }
  const secTable = opt + sizeOfOptionalHeader;
  const sections = [];
  for (let i = 0; i < numberOfSections; i += 1) {
    const at = secTable + i * 40;
    if (at + 40 > buffer.length) break;
    const rawSize = u32(buffer, at + 16);
    const rawPtr = u32(buffer, at + 20);
    const raw = buffer.subarray(rawPtr, Math.min(rawPtr + rawSize, buffer.length));
    sections.push({
      name: buffer.subarray(at, at + 8).toString('latin1').replace(/\0+$/, ''),
      virtualAddress: u32(buffer, at + 12),
      virtualSize: u32(buffer, at + 8),
      rawSize,
      rawPtr,
      characteristics: u32(buffer, at + 36),
      rawSha256: crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16).toUpperCase(),
    });
  }
  const facts = {
    bytes: buffer.length,
    machine,
    timestamp,
    characteristics,
    pe32plus,
    imageBase,
    entryRva,
    subsystem,
    sections,
    directories: dirs,
  };
  facts.entrySection = (sections.find((s) => s.virtualAddress <= entryRva && entryRva < s.virtualAddress + Math.max(s.virtualSize, s.rawSize)) || {}).name || null;
  facts.exports = readExports(buffer, facts, dirs[IMAGE_DIRECTORY_ENTRY_EXPORT]);
  facts.imports = readImports(buffer, facts, dirs[IMAGE_DIRECTORY_ENTRY_IMPORT]);
  return facts;
}

function rvaToOffset(facts, rva) {
  for (const s of facts.sections) {
    if (s.virtualAddress <= rva && rva < s.virtualAddress + Math.max(s.virtualSize, s.rawSize)) {
      return s.rawPtr + (rva - s.virtualAddress);
    }
  }
  return -1;
}

function readCString(buffer, offset, limit) {
  if (offset < 0 || offset >= buffer.length) return null;
  let end = offset;
  const cap = Math.min(buffer.length, offset + (limit || 512));
  while (end < cap && buffer[end] !== 0) end += 1;
  if (end >= cap) return null;
  return buffer.subarray(offset, end).toString('latin1');
}

function readExports(buffer, facts, dir) {
  if (!dir || !dir.rva) return { count: 0, names: [] };
  const at = rvaToOffset(facts, dir.rva);
  if (at < 0 || at + 40 > buffer.length) return { count: 0, names: [] };
  const numberOfFunctions = u32(buffer, at + 20);
  const numberOfNames = u32(buffer, at + 24);
  const addressOfNames = rvaToOffset(facts, u32(buffer, at + 32));
  const names = [];
  if (addressOfNames >= 0) {
    for (let i = 0; i < numberOfNames; i += 1) {
      const nameRva = u32(buffer, addressOfNames + i * 4);
      const name = readCString(buffer, rvaToOffset(facts, nameRva));
      if (name) names.push(name);
    }
  }
  return { count: numberOfFunctions, names };
}

function readImports(buffer, facts, dir) {
  const out = {};
  if (!dir || !dir.rva) return out;
  let at = rvaToOffset(facts, dir.rva);
  if (at < 0) return out;
  const thunkSize = facts.pe32plus ? 8 : 4;
  const ordinalFlag = facts.pe32plus ? 0x8000000000000000n : 0x80000000n;
  for (let guard = 0; guard < 512; guard += 1) {
    if (at + 20 > buffer.length) break;
    const originalFirstThunk = u32(buffer, at);
    const nameRva = u32(buffer, at + 12);
    const firstThunk = u32(buffer, at + 16);
    if (!nameRva && !firstThunk) break;
    const dll = (readCString(buffer, rvaToOffset(facts, nameRva)) || '').toUpperCase();
    const names = [];
    const thunkRva = originalFirstThunk || firstThunk;
    let toff = rvaToOffset(facts, thunkRva);
    if (toff >= 0) {
      for (let i = 0; i < 4096; i += 1) {
        const raw = thunkSize === 8 ? buffer.readBigUInt64LE(toff) : BigInt(u32(buffer, toff));
        if (raw === 0n) break;
        if ((raw & ordinalFlag) === 0n) {
          const hint = rvaToOffset(facts, Number(raw));
          const fn = readCString(buffer, hint + 2);
          if (fn) names.push(fn);
        }
        toff += thunkSize;
      }
    }
    if (dll) out[dll] = names;
    at += 20;
  }
  return out;
}

// Printable ASCII runs, the same coarse vocabulary a person reads in a hex dump.
function stringSet(buffer, minLength) {
  const min = minLength || 6;
  const set = new Set();
  let start = -1;
  for (let i = 0; i <= buffer.length; i += 1) {
    const b = i < buffer.length ? buffer[i] : 0;
    const printable = b >= 0x20 && b < 0x7f;
    if (printable) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      const len = i - start;
      if (len >= min) set.add(buffer.subarray(start, i).toString('latin1'));
      start = -1;
    }
  }
  return set;
}

// Printable runs that look like prose rather than machine code or tables.
function proseStrings(buffer, minLength) {
  const min = minLength || 8;
  const out = [];
  for (const s of stringSet(buffer, min)) {
    if (!/[a-z]/.test(s)) continue;
    if (!s.includes(' ')) continue;
    const good = [...s].filter((c) => /[A-Za-z0-9 .,;:%()[\]{}=+_\-/*#!?'"]/.test(c)).length;
    if (good / s.length >= 0.97) out.push(s);
  }
  return out.sort();
}

function setDelta(a, b, limit) {
  const onlyA = [...a].filter((x) => !b.has(x));
  const onlyB = [...b].filter((x) => !a.has(x));
  const common = [...a].filter((x) => b.has(x)).length;
  return {
    onlyA,
    onlyB,
    common,
    union: a.size + b.size - common,
    jaccard: a.size + b.size - common === 0 ? 1 : common / (a.size + b.size - common),
    onlyASample: onlyA.slice(0, limit || 25),
    onlyBSample: onlyB.slice(0, limit || 25),
  };
}

function deltaFor(fileA, fileB, options) {
  const opts = options || {};
  const a = readPeFacts(fileA);
  const b = readPeFacts(fileB);
  const strA = stringSet(fileA);
  const strB = stringSet(fileB);
  const prose = setDelta(new Set(proseStrings(fileA)), new Set(proseStrings(fileB)), opts.sample);
  const sectionsSame = a.sections.length === b.sections.length
    && a.sections.every((s, i) => s.name === b.sections[i].name);
  const importDllsA = new Set(Object.keys(a.imports));
  const importDllsB = new Set(Object.keys(b.imports));
  const exportDelta = setDelta(new Set(a.exports.names), new Set(b.exports.names), opts.sample);
  const importDelta = setDelta(importDllsA, importDllsB);
  const functionDelta = setDelta(
    new Set(Object.values(a.imports).flat()),
    new Set(Object.values(b.imports).flat()),
    opts.sample,
  );
  const sectionSizeDelta = a.sections.map((s, i) => {
    const other = b.sections[i];
    return {
      name: s.name,
      rawSizeA: s.rawSize,
      rawSizeB: other ? other.rawSize : null,
      delta: other ? other.rawSize - s.rawSize : null,
      identicalBytes: other ? s.rawSha256 === other.rawSha256 : null,
    };
  });
  const verdict = {
    sameSectionLayout: sectionsSame,
    sameSubsystem: a.subsystem === b.subsystem,
    sameImportDlls: importDelta.onlyA.length === 0 && importDelta.onlyB.length === 0,
    stringJaccard: setDelta(strA, strB).jaccard,
    // A "different host contract" build normally keeps the section layout and almost all
    // of the vocabulary, and differs by a small block of imports/strings.
    sameProgramDifferentBuild: sectionsSame && setDelta(strA, strB).jaccard > 0.9,
  };
  return {
    a: summarise(a),
    b: summarise(b),
    sections: sectionSizeDelta,
    exports: { onlyA: exportDelta.onlyASample, onlyB: exportDelta.onlyBSample, counts: { a: a.exports.count, b: b.exports.count } },
    imports: {
      dllsOnlyA: importDelta.onlyA,
      dllsOnlyB: importDelta.onlyB,
      functionsOnlyA: functionDelta.onlyASample,
      functionsOnlyB: functionDelta.onlyBSample,
      functionCounts: { a: functionDelta.common + functionDelta.onlyA.length, b: functionDelta.common + functionDelta.onlyB.length },
    },
    strings: {
      countA: strA.size,
      countB: strB.size,
      proseOnlyA: prose.onlyASample,
      proseOnlyB: prose.onlyBSample,
      proseCounts: { onlyA: prose.onlyA.length, onlyB: prose.onlyB.length, common: prose.common },
    },
    verdict,
  };
}

function summarise(f) {
  return {
    bytes: f.bytes,
    entryRva: '0x' + f.entryRva.toString(16),
    entrySection: f.entrySection,
    timestamp: f.timestamp,
    timestampIso: new Date(f.timestamp * 1000).toISOString(),
    sectionCount: f.sections.length,
    exportCount: f.exports.count,
    importDllCount: Object.keys(f.imports).length,
    importFunctionCount: Object.values(f.imports).reduce((n, v) => n + v.length, 0),
    hasFptable: f.sections.some((s) => s.name === '.fptable'),
  };
}

module.exports = {
  readPeFacts, stringSet, proseStrings, setDelta, deltaFor, rvaToOffset, readCString,
};

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length < 2) {
    console.error('usage: node build-delta.js <a.dll> <b.dll> [--json] [--sample N]');
    process.exit(2);
  }
  const sampleIdx = args.indexOf('--sample');
  const sample = sampleIdx >= 0 ? Number(args[sampleIdx + 1]) : 25;
  try {
    const out = deltaFor(fs.readFileSync(args[0]), fs.readFileSync(args[1]), { sample });
    if (args.includes('--json')) {
      console.log(JSON.stringify(out, null, 2));
    } else {
      const line = (k, v) => console.log(`${k.padEnd(22)} ${v}`);
      line('a bytes', out.a.bytes);
      line('b bytes', out.b.bytes);
      line('same section layout', out.verdict.sameSectionLayout);
      line('same import DLLs', out.verdict.sameImportDlls);
      line('string jaccard', out.verdict.stringJaccard.toFixed(4));
      line('same build family', out.verdict.sameProgramDifferentBuild);
      console.log('\nsections');
      for (const s of out.sections) console.log(`  ${s.name.padEnd(10)} ${String(s.rawSizeA).padStart(9)} -> ${String(s.rawSizeB).padStart(9)}  delta ${s.delta >= 0 ? '+' : ''}${s.delta}${s.identicalBytes ? '  (identical)' : ''}`);
      console.log('\nimports only in a:', out.imports.dllsOnlyA.join(', ') || '-');
      console.log('imports only in b:', out.imports.dllsOnlyB.join(', ') || '-');
      console.log(`import functions only in a (${out.imports.functionsOnlyA.length}):`, out.imports.functionsOnlyA.join(', ') || '-');
      console.log(`import functions only in b (${out.imports.functionsOnlyB.length}):`, out.imports.functionsOnlyB.join(', ') || '-');
      console.log(`\nprose strings only in b (${out.strings.proseCounts.onlyB}):`);
      for (const s of out.strings.proseOnlyB) console.log('  ' + s.slice(0, 120));
      console.log(`prose strings only in a (${out.strings.proseCounts.onlyA}):`);
      for (const s of out.strings.proseOnlyA) console.log('  ' + s.slice(0, 120));
    }
  } catch (err) {
    console.error(String(err.message || err));
    process.exit(2);
  }
}
