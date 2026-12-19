'use strict';

// Aurora Forge — CTG (vertex remap table) codec.
//
// A `.ctg` is a small tag-based table that pairs a render-space vertex list
// (TOBJ) with a full vertex list (RCTG) and records groups of position-
// coincident vertices (DUPS). 2K26 character models carry the same stream
// inside the `.mcd` container.
//
// The format below is our own reading of the files and of the behaviour needed
// to round-trip them; it is not copied from the reference add-on. See SPEC.md
// for the measured layout and REPORT.md for what is proven and what is not.

const fs = require('node:fs');
const crypto = require('node:crypto');

const MAGIC = 'CTG!';
const END = 'END!';
const SECTION_TAGS = ['SOBJ', 'TOBJ', 'RSOB', 'RCTG'];
const DUP_TAG = 'DUPS';
const MAX_NAME = 4096;
const MAX_SECTION_COUNT = 1_000_000;

function need(buffer, position, count, what) {
  if (position + count > buffer.length) {
    throw new Error(`truncated ${what} at offset ${position} (need ${count} bytes, have ${buffer.length - position})`);
  }
}

function readU32(buffer, position, what) {
  need(buffer, position, 4, what);
  return { value: buffer.readUInt32LE(position), next: position + 4 };
}

function readName(buffer, position) {
  const len = readU32(buffer, position, 'name length');
  const start = len.next;
  if (len.value > MAX_NAME) throw new Error(`name at offset ${position} declares ${len.value} bytes (limit ${MAX_NAME})`);
  need(buffer, start, len.value, 'name bytes');
  const raw = buffer.subarray(start, start + len.value);
  let next = start + len.value;
  let padLength = 0;
  while (next % 4 !== 0) { next += 1; padLength += 1; }
  need(buffer, start + len.value, padLength, 'name padding');
  const pad = buffer.subarray(start + len.value, next);
  const name = raw.toString('latin1').replace(/\u0000.*$/s, '');
  return { name, raw, pad, next };
}

function readDups(buffer, position) {
  need(buffer, position, 4, 'DUPS tag');
  const tag = buffer.toString('latin1', position, position + 4);
  if (tag !== DUP_TAG) {
    throw new Error(`expected DUPS at offset ${position}, found ${JSON.stringify(tag)}`);
  }
  const capacity = readU32(buffer, position + 4, 'DUPS capacity');
  const count = readU32(buffer, capacity.next, 'DUPS group count');
  if (count.value > capacity.value) {
    throw new Error(`DUPS group count ${count.value} exceeds capacity ${capacity.value} at offset ${position}`);
  }
  let next = count.next;
  const groups = [];
  for (let i = 0; i < count.value; i += 1) {
    const size = readU32(buffer, next, 'DUPS group size');
    next = size.next;
    const group = [];
    for (let k = 0; k < size.value; k += 1) {
      const value = readU32(buffer, next, 'DUPS group index');
      next = value.next;
      group.push(value.value);
    }
    groups.push(group);
  }
  return { capacity: capacity.value, groups, next };
}

function readSection(buffer, tag, position) {
  const count = readU32(buffer, position, `${tag} count`);
  if (count.value > MAX_SECTION_COUNT) throw new Error(`${tag} count ${count.value} is out of range`);
  let next = count.next;
  const entries = [];
  if (tag === 'SOBJ' || tag === 'RSOB') {
    for (let i = 0; i < count.value; i += 1) {
      const name = readName(buffer, next);
      const groupsField = readU32(buffer, name.next, `${tag} group count`);
      const flagsField = readU32(buffer, groupsField.next, `${tag} flags`);
      next = flagsField.next;
      entries.push({
        name: name.name,
        nameRaw: name.raw,
        namePad: name.pad,
        numGroups: groupsField.value,
        flags: flagsField.value,
      });
    }
  } else {
    for (let i = 0; i < count.value; i += 1) {
      const name = readName(buffer, next);
      const subCount = readU32(buffer, name.next, `${tag} sub-entry count`);
      next = subCount.next;
      if (subCount.value > MAX_SECTION_COUNT) throw new Error(`${tag} sub-entry count is out of range`);
      const subs = [];
      for (let s = 0; s < subCount.value; s += 1) {
        const fieldA = readU32(buffer, next, `${tag} sub field A`);
        const fieldB = readU32(buffer, fieldA.next, `${tag} sub field B`);
        const remapCount = readU32(buffer, fieldB.next, `${tag} remap count`);
        next = remapCount.next;
        need(buffer, next, remapCount.value * 2, `${tag} remaps`);
        const remaps = [];
        for (let r = 0; r < remapCount.value; r += 1) {
          remaps.push(buffer.readUInt16LE(next));
          next += 2;
        }
        const dups = readDups(buffer, next);
        next = dups.next;
        subs.push({
          fieldA: fieldA.value,
          fieldB: fieldB.value,
          remaps,
          dupCapacity: dups.capacity,
          dupGroups: dups.groups,
        });
      }
      entries.push({ name: name.name, nameRaw: name.raw, namePad: name.pad, subCount: subCount.value, subs });
    }
  }
  return { entries, next };
}

function parseStream(buffer) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
  if (buffer.length < 8) throw new Error('CTG stream is too small');
  if (buffer.toString('latin1', 0, 4) !== MAGIC) throw new Error('not a CTG stream (missing CTG! magic)');
  let position = 4;
  let headerCount = 1;
  if (buffer.toString('latin1', 4, 8) === MAGIC) {
    headerCount = 2;
    position = 8;
  }
  const doc = {
    schema: 'aurora-forge-ctg/v1',
    headerCount,
    order: [],
    tables: { SOBJ: [], TOBJ: [], RSOB: [], RCTG: [] },
    trailing: Buffer.alloc(0),
    sourceBytes: buffer.length,
  };
  let sawEnd = false;
  while (position < buffer.length) {
    if (position + 4 > buffer.length) break;
    const tag = buffer.toString('latin1', position, position + 4);
    position += 4;
    doc.order.push(tag);
    if (tag === END) { sawEnd = true; break; }
    if (!SECTION_TAGS.includes(tag)) throw new Error(`unknown CTG section ${JSON.stringify(tag)} at offset ${position - 4}`);
    if (Object.prototype.hasOwnProperty.call(doc.tables, tag) && tag !== 'TOBJ' && tag !== 'RCTG') {
      // Duplicate SOBJ/RSOB sections are not part of the observed format.
      if (doc.tables[tag].length > 0) throw new Error(`duplicate ${tag} section at offset ${position - 4}`);
    }
    const section = readSection(buffer, tag, position);
    doc.tables[tag] = section.entries;
    position = section.next;
  }
  if (!sawEnd) throw new Error('CTG stream has no END! terminator');
  doc.trailing = buffer.subarray(position);
  const result = validate(doc);
  if (!result.ok) throw new Error(result.errors.join('; '));
  doc.warnings = result.warnings;
  return doc;
}

// Locate a CTG substream inside an MCD container and parse it.
// This walks only the container envelopes (size + outer tag); it does not parse
// MDL geometry, which stays with animation/tools/mcd-2k26.js.
function findMcdSubstream(buffer, wantedTag) {
  if (buffer.length < 12 || buffer.toString('latin1', 0, 4) !== 'MCD!') return null;
  let position = 8;
  while (position + 8 <= buffer.length) {
    const size = buffer.readUInt32LE(position);
    const tag = buffer.toString('latin1', position + 4, position + 8);
    if (size === 0 || size > 100_000_000 || position + 8 + size > buffer.length) return null;
    if (tag === wantedTag) {
      return {
        offset: position,
        size,
        content: buffer.subarray(position + 8, position + 8 + size),
      };
    }
    position += 8 + size;
    while (position % 4 !== 0) position += 1;
  }
  return null;
}

function parse(buffer) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
  const substream = findMcdSubstream(buffer, MAGIC);
  if (substream) {
    const doc = parseStream(substream.content);
    doc.container = { kind: 'mcd', substreamOffset: substream.offset, substreamSize: substream.size };
    doc.sourceBytes = buffer.length;
    return doc;
  }
  return parseStream(buffer);
}

function parseFile(file) {
  const stat = fs.statSync(file);
  if (!stat.isFile()) throw new Error('input is not a file');
  if (stat.size < 8 || stat.size > 128 * 1024 * 1024) throw new Error('input is outside size bounds');
  return parse(fs.readFileSync(file));
}

function writeU32(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32LE(value >>> 0);
  return buffer;
}

function encodeName(entry, position) {
  const chunks = [writeU32(entry.nameRaw.length), entry.nameRaw];
  let length = position + 4 + entry.nameRaw.length;
  const padLength = (4 - (length % 4)) % 4;
  if (entry.namePad && entry.namePad.length === padLength) chunks.push(entry.namePad);
  else chunks.push(Buffer.alloc(padLength));
  length += padLength;
  return { chunks, length };
}

function encode(doc) {
  if (!doc || !Array.isArray(doc.order)) throw new Error('document is missing sections');
  const chunks = [];
  let position = 0;
  const push = (buffer) => { chunks.push(buffer); position += buffer.length; };
  const pushU32 = (value) => push(writeU32(value));

  for (let i = 0; i < doc.headerCount; i += 1) push(Buffer.from(MAGIC, 'latin1'));
  for (const tag of doc.order) {
    push(Buffer.from(tag, 'latin1'));
    if (tag === END) break;
    const entries = doc.tables[tag];
    if (!Array.isArray(entries)) throw new Error(`section ${tag} is missing`);
    pushU32(entries.length);
    for (const entry of entries) {
      const encodedName = encodeName(entry, position);
      for (const chunk of encodedName.chunks) push(chunk);
      position = encodedName.length;
      if (tag === 'SOBJ' || tag === 'RSOB') {
        pushU32(entry.numGroups);
        pushU32(entry.flags);
        continue;
      }
      pushU32(entry.subs.length);
      for (const sub of entry.subs) {
        pushU32(sub.fieldA);
        pushU32(sub.fieldB);
        pushU32(sub.remaps.length);
        const remaps = Buffer.alloc(sub.remaps.length * 2);
        for (let r = 0; r < sub.remaps.length; r += 1) remaps.writeUInt16LE(sub.remaps[r] & 0xffff, r * 2);
        push(remaps);
        push(Buffer.from(DUP_TAG, 'latin1'));
        pushU32(sub.dupCapacity);
        pushU32(sub.dupGroups.length);
        for (const group of sub.dupGroups) {
          pushU32(group.length);
          for (const value of group) pushU32(value);
        }
      }
    }
  }
  push(doc.trailing || Buffer.alloc(0));
  return Buffer.concat(chunks);
}

function validate(doc) {
  const errors = [];
  const warnings = [];
  if (!doc || !Array.isArray(doc.order)) return { ok: false, errors: ['document has no section order'], warnings };
  const expected = [...SECTION_TAGS, END];
  if (doc.order.join(',') !== expected.join(',')) {
    errors.push(`section order is ${doc.order.join(',')}; expected ${expected.join(',')}`);
  }
  if (doc.headerCount !== 1 && doc.headerCount !== 2) errors.push(`header count ${doc.headerCount} is not 1 or 2`);

  for (const tag of SECTION_TAGS) {
    if (!doc.tables || !Array.isArray(doc.tables[tag])) {
      errors.push(`section ${tag} is missing`);
      continue;
    }
    for (const entry of doc.tables[tag]) {
      if (!entry.name) warnings.push(`${tag} contains an empty mesh name`);
      if (/[^\u0000-\u007f]/.test(entry.name)) warnings.push(`${tag} mesh name ${JSON.stringify(entry.name)} is not ASCII`);
      if (tag === 'SOBJ' || tag === 'RSOB') {
        if (entry.numGroups < 1) warnings.push(`${tag} ${entry.name} declares ${entry.numGroups} groups`);
      } else {
        if (!Array.isArray(entry.subs) || entry.subs.length === 0) errors.push(`${tag} ${entry.name} has no sub-entries`);
        for (const sub of entry.subs) {
          if (!Array.isArray(sub.remaps) || sub.remaps.length === 0) errors.push(`${tag} ${entry.name} has an empty remap table`);
          if (sub.dupGroups.length > sub.dupCapacity) {
            errors.push(`${tag} ${entry.name} has ${sub.dupGroups.length} dup groups over capacity ${sub.dupCapacity}`);
          }
          for (const group of sub.dupGroups) {
            if (group.length < 2) warnings.push(`${tag} ${entry.name} has a dup group of ${group.length} vertices`);
          }
        }
      }
    }
  }
  for (const name of doc.tables.TOBJ.map((entry) => entry.name)) {
    if (!doc.tables.SOBJ.some((entry) => entry.name === name)) warnings.push(`TOBJ mesh ${name} has no SOBJ row`);
  }

  // Cross-table consistency: a render index must address a vertex in RCTG.
  for (const render of doc.tables.TOBJ) {
    const full = doc.tables.RCTG.find((entry) => entry.name === render.name);
    if (!full) { warnings.push(`TOBJ mesh ${render.name} has no RCTG row`); continue; }
    const fullSub = full.subs[0];
    const renderSub = render.subs[0];
    if (!fullSub || !renderSub) continue;
    const vertexCount = fullSub.remaps.length;
    const maxRender = renderSub.remaps.length ? Math.max(...renderSub.remaps) : -1;
    if (maxRender >= vertexCount) {
      errors.push(`TOBJ ${render.name} index ${maxRender} exceeds RCTG vertex count ${vertexCount}`);
    }
    for (const group of fullSub.dupGroups) {
      for (const vertex of group) {
        if (vertex >= vertexCount) errors.push(`RCTG ${render.name} dup vertex ${vertex} exceeds vertex count ${vertexCount}`);
      }
    }
    const counts = new Map();
    for (const value of fullSub.remaps) counts.set(value, (counts.get(value) || 0) + 1);
    let mismatches = 0;
    for (let vertex = 0; vertex < fullSub.remaps.length; vertex += 1) {
      const place = fullSub.remaps[vertex];
      if (counts.get(place) === 1 && renderSub.remaps[place] !== vertex) mismatches += 1;
    }
    if (mismatches > 0) {
      warnings.push(`TOBJ/RCTG ${render.name} disagree on ${mismatches} uniquely-placed vertices`);
    }
  }
  return { ok: errors.length === 0, errors, warnings };
}

function meshSummary(doc) {
  const names = doc.tables.SOBJ.map((entry) => entry.name);
  return names.map((name) => {
    const render = doc.tables.TOBJ.find((entry) => entry.name === name);
    const full = doc.tables.RCTG.find((entry) => entry.name === name);
    const renderSub = render && render.subs[0];
    const fullSub = full && full.subs[0];
    const vertexCount = fullSub ? fullSub.remaps.length : 0;
    const renderCount = renderSub ? renderSub.remaps.length : 0;
    let uniqueChecked = 0;
    let uniqueMatched = 0;
    if (renderSub && fullSub) {
      const counts = new Map();
      for (const value of fullSub.remaps) counts.set(value, (counts.get(value) || 0) + 1);
      for (let vertex = 0; vertex < fullSub.remaps.length; vertex += 1) {
        const place = fullSub.remaps[vertex];
        if (counts.get(place) !== 1) continue;
        uniqueChecked += 1;
        if (renderSub.remaps[place] === vertex) uniqueMatched += 1;
      }
    }
    return {
      name,
      vertices: vertexCount,
      renderVertices: renderCount,
      excludedVertices: vertexCount - renderCount,
      dupGroups: fullSub ? fullSub.dupGroups.length : 0,
      dupVertices: fullSub ? fullSub.dupGroups.reduce((sum, group) => sum + group.length, 0) : 0,
      uniqueInverseChecked: uniqueChecked,
      uniqueInverseMatched: uniqueMatched,
      maxRenderIndex: renderSub && renderSub.remaps.length ? Math.max(...renderSub.remaps) : null,
    };
  });
}

function summary(doc) {
  const meshes = meshSummary(doc);
  return {
    schema: 'aurora-forge-ctg-summary/v1',
    bytes: doc.sourceBytes,
    container: doc.container || null,
    headerCount: doc.headerCount,
    sections: doc.order.slice(),
    trailingBytes: doc.trailing.length,
    meshes,
    totals: {
      meshes: meshes.length,
      vertices: meshes.reduce((sum, mesh) => sum + mesh.vertices, 0),
      renderVertices: meshes.reduce((sum, mesh) => sum + mesh.renderVertices, 0),
      dupGroups: meshes.reduce((sum, mesh) => sum + mesh.dupGroups, 0),
      dupVertices: meshes.reduce((sum, mesh) => sum + mesh.dupVertices, 0),
    },
  };
}

function roundTrip(file) {
  const buffer = fs.readFileSync(file);
  const doc = parse(buffer);
  const encoded = encode(doc);
  const source = doc.container
    ? findMcdSubstream(buffer, MAGIC).content
    : buffer;
  return {
    file,
    sourceBytes: source.length,
    encodedBytes: encoded.length,
    sha256: crypto.createHash('sha256').update(source).digest('hex').toUpperCase(),
    identical: encoded.equals(source),
    summary: summary(doc),
  };
}

module.exports = {
  MAGIC,
  END,
  SECTION_TAGS,
  DUP_TAG,
  parse,
  parseFile,
  encode,
  validate,
  summary,
  roundTrip,
  findMcdSubstream,
};

if (require.main === module) {
  const [command, file] = process.argv.slice(2);
  const json = process.argv.includes('--json');
  if (!command || !file) {
    console.error('usage: node ctg.js <inspect|validate|roundtrip> <file.ctg|file.mcd> [--json]');
    process.exit(2);
  }
  try {
    const doc = parseFile(file);
    if (command === 'inspect') {
      console.log(JSON.stringify(summary(doc), null, 2));
    } else if (command === 'validate') {
      console.log(JSON.stringify(validate(doc), null, 2));
    } else if (command === 'roundtrip') {
      const result = roundTrip(file);
      console.log(json ? JSON.stringify(result, null, 2) : `${result.identical ? 'IDENTICAL' : 'DIFFERENT'} ${result.sourceBytes} -> ${result.encodedBytes} bytes ${result.sha256}`);
    } else {
      console.error(`unknown command ${command}`);
      process.exit(2);
    }
  } catch (error) {
    console.error(`error: ${error.message}`);
    process.exit(1);
  }
}
