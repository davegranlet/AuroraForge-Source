'use strict';
// Aurora Forge — attire parts removal planner for WWE 2K26 (.mcd HPL sub-stream).
//
// Cleanroom: this module is written from measured MCD/HPL bytes and from the
// behavioural spec in ../SPEC.md. No code, string table or asset from the
// reference add-on is reproduced here.
//
// The 2K26 attire MCD is a small container:
//
//   "MCD!"
//   entry* :  u32 tagLen, u32 contentSize, char tag[tagLen], byte content[contentSize]
//   ...
//   "END!"  (contentSize 0)
//
// The first entry is always "MDL!" (the geometry). The HPL entry carries the
// per-LOD / per-scene vertex mask the game uses to hide baseModel skin under the
// attire. Removing an attire part is expressed by *removing entries from that
// mask*, which reveals the baseModel in the part's region.
//
// This planner never touches the MDL geometry. It only rewrites the HPL entry,
// so the edit is a few hundred bytes instead of a multi-megabyte model file.

const MCD_MAGIC = 'MCD!';
const HPL_TAG = 'HPL!';
const END_TAG = 'END!';
const MAX_TAG_LEN = 64;
const MAX_CONTENT = 256 * 1024 * 1024;

function fail(message) {
  const error = new Error(message);
  error.code = 'AURORA_ATTIRE_REMOVAL';
  throw error;
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readU32(buffer, offset, what) {
  if (!Number.isInteger(offset) || offset < 0 || offset + 4 > buffer.length) {
    fail(`truncated ${what} at offset ${offset}`);
  }
  return buffer.readUInt32LE(offset);
}

function ascii(buffer, offset, length, what) {
  if (offset < 0 || offset + length > buffer.length) fail(`truncated ${what}`);
  const text = buffer.toString('latin1', offset, offset + length);
  if (!/^[\x20-\x7e]+$/.test(text)) fail(`${what} is not printable ASCII: ${JSON.stringify(text)}`);
  return text;
}

// ---------------------------------------------------------------------------
// MCD container
// ---------------------------------------------------------------------------

function parseMcd(buffer) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
  if (buffer.length < 8) fail('MCD is too small');
  if (buffer.toString('latin1', 0, 4) !== MCD_MAGIC) fail('not an MCD container (missing MCD!)');

  const entries = [];
  let offset = 4;
  let endIndex = -1;
  let guard = 0;
  while (offset + 8 <= buffer.length) {
    if (++guard > 4096) fail('MCD has too many sub-stream entries (cycle guard)');
    const tagLen = readU32(buffer, offset, 'sub-stream tag length');
    const contentSize = readU32(buffer, offset + 4, 'sub-stream content size');
    if (tagLen === 0 || tagLen > MAX_TAG_LEN) fail(`invalid sub-stream tag length ${tagLen} at offset ${offset}`);
    if (contentSize > MAX_CONTENT) fail(`sub-stream content size ${contentSize} is out of range`);
    const tag = ascii(buffer, offset + 8, tagLen, 'sub-stream tag');
    const contentOffset = offset + 8 + tagLen;
    if (contentOffset + contentSize > buffer.length) fail(`sub-stream ${tag} content overruns the file`);
    entries.push({
      tag,
      tagLen,
      contentSize,
      contentOffset,
      content: buffer.subarray(contentOffset, contentOffset + contentSize),
      entryOffset: offset,
    });
    offset = contentOffset + contentSize;
    if (tag === END_TAG) { endIndex = entries.length - 1; break; }
  }
  if (endIndex < 0) fail('MCD has no END! sub-stream terminator');

  const mdl = entries.find((entry) => entry.tag === 'MDL!');
  if (!mdl) fail('MCD has no MDL! sub-stream (not an attire/baseModel container)');
  const hpl = entries.find((entry) => entry.tag === HPL_TAG) || null;
  return { entries, endIndex, mdl, hpl, bytes: buffer.length };
}

// ---------------------------------------------------------------------------
// HPL sub-stream
// ---------------------------------------------------------------------------

function align4(offset) {
  return (offset + 3) & ~3;
}

function parseHpl(content) {
  if (!Buffer.isBuffer(content)) content = Buffer.from(content);
  if (content.length < 8) fail('HPL content is too small');
  if (content.toString('latin1', 0, 4) !== HPL_TAG) fail('HPL content does not start with HPL!');

  const lods = [];
  let offset = 4;
  let currentLod = null;
  let currentFlag = 0;
  let guard = 0;
  while (offset + 4 <= content.length) {
    if (++guard > 100000) fail('HPL has too many blocks (cycle guard)');
    const blockStart = offset;
    const tag = content.toString('latin1', offset, offset + 4);
    offset += 4;
    if (tag === END_TAG) {
      if (offset + 4 > content.length) fail('truncated HPL END! terminator');
      return { lods, terminator: content.readUInt32LE(offset), content };
    }
    if (tag === 'LOD!') {
      if (offset + 4 > content.length) fail('truncated HPL LOD! block');
      const lod = content.readUInt32LE(offset);
      offset += 4;
      currentLod = { lod, datas: [] };
      lods.push(currentLod);
      continue;
    }
    if (tag === 'DATA') {
      if (!currentLod) fail('HPL DATA block outside a LOD! block');
      if (offset + 4 > content.length) fail('truncated HPL DATA block');
      currentFlag = content.readUInt32LE(offset);
      offset += 4;
      currentLod.datas.push({ flag: currentFlag, meshes: [] });
      continue;
    }
    if (tag === 'MESH') {
      if (!currentLod || currentLod.datas.length === 0) fail('HPL MESH block outside a DATA block');
      const nameLen = readU32(content, offset, 'HPL mesh name length');
      if (nameLen === 0 || nameLen > 4096) fail(`invalid HPL mesh name length ${nameLen}`);
      const name = ascii(content, offset + 4, nameLen, 'HPL mesh name');
      offset += 4 + nameLen;
      offset = align4(offset);
      const count = readU32(content, offset, 'HPL mesh index count');
      offset += 4;
      if (count > 0 && offset + count * 4 > content.length) fail(`HPL mesh ${name} index list overruns the content`);
      const indices = [];
      for (let i = 0; i < count; i += 1) {
        indices.push(content.readUInt32LE(offset));
        offset += 4;
      }
      currentLod.datas[currentLod.datas.length - 1].meshes.push({ name, indices });
      continue;
    }
    fail(`unknown HPL block ${JSON.stringify(tag)} at content offset ${blockStart}`);
  }
  fail('HPL content has no END! terminator');
}

function writeU32Into(buffer, offset, value) {
  buffer.writeUInt32LE(value >>> 0, offset);
  return offset + 4;
}

function encodeHpl(doc) {
  if (!doc || !Array.isArray(doc.lods)) fail('HPL document is missing lods');
  const chunks = [Buffer.from(HPL_TAG, 'latin1')];
  let offset = 4;
  const push = (buffer) => { chunks.push(buffer); offset += buffer.length; };
  const pushU32 = (value) => {
    const buffer = Buffer.alloc(4);
    buffer.writeUInt32LE(value >>> 0);
    push(buffer);
  };

  for (const lod of doc.lods) {
    if (!Number.isInteger(lod.lod)) fail('HPL LOD entry has a non-integer level');
    push(Buffer.from('LOD!', 'latin1'));
    pushU32(lod.lod);
    for (const data of lod.datas) {
      if (!Number.isInteger(data.flag)) fail('HPL DATA entry has a non-integer flag');
      push(Buffer.from('DATA', 'latin1'));
      pushU32(data.flag);
      for (const mesh of data.meshes) {
        if (typeof mesh.name !== 'string' || mesh.name.length === 0 || mesh.name.length > 4096) {
          fail('HPL MESH entry has an invalid name');
        }
        if (!/^[\x20-\x7e]+$/.test(mesh.name)) fail(`HPL MESH name is not ASCII: ${JSON.stringify(mesh.name)}`);
        if (!Array.isArray(mesh.indices) || mesh.indices.length > 0x1000000) fail(`HPL MESH ${mesh.name} has an invalid index list`);
        push(Buffer.from('MESH', 'latin1'));
        pushU32(Buffer.byteLength(mesh.name, 'latin1'));
        push(Buffer.from(mesh.name, 'latin1'));
        while (offset % 4 !== 0) push(Buffer.from([0]));
        pushU32(mesh.indices.length);
        const indices = Buffer.alloc(mesh.indices.length * 4);
        for (let i = 0; i < mesh.indices.length; i += 1) {
          const value = mesh.indices[i];
          if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) fail(`HPL MESH ${mesh.name} has an invalid index ${value}`);
          indices.writeUInt32LE(value, i * 4);
        }
        push(indices);
      }
    }
  }
  push(Buffer.from(END_TAG, 'latin1'));
  pushU32(0);
  return Buffer.concat(chunks);
}

// ---------------------------------------------------------------------------
// Removal planning
// ---------------------------------------------------------------------------

// Normalise a removal request into { mesh, all, vertices }.
// A request is either { mesh, all|vertices } or { part } resolved through partMap.
function resolveRemoval(request, partMap, index) {
  if (!isPlainObject(request)) fail(`removal #${index} is not an object`);
  if (typeof request.part === 'string' && request.part.length > 0) {
    if (!isPlainObject(partMap) || !isPlainObject(partMap[request.part])) {
      fail(`removal #${index} names part ${JSON.stringify(request.part)} but the part map has no entry for it`);
    }
    const mapped = partMap[request.part];
    const resolved = resolveRemoval({ ...mapped, part: undefined }, partMap, index);
    return { ...resolved, part: request.part };
  }
  if (typeof request.mesh !== 'string' || request.mesh.length === 0) {
    fail(`removal #${index} has no mesh and no resolvable part`);
  }
  if (request.all === true) return { mesh: request.mesh, all: true, vertices: null, part: request.part };
  if (Array.isArray(request.vertices)) {
    const vertices = [];
    for (const value of request.vertices) {
      if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) {
        fail(`removal #${index} (${request.mesh}) has an invalid vertex index ${value}`);
      }
      vertices.push(value);
    }
    return { mesh: request.mesh, all: false, vertices, part: request.part };
  }
  fail(`removal #${index} (${request.mesh}) needs either all: true or a vertices array`);
}

function applyRemovals(doc, removals) {
  const refusals = [];
  const summary = [];
  for (const removal of removals) {
    const label = `${removal.part ? removal.part + ' (' : ''}${removal.mesh}${removal.part ? ')' : ''}`;
    const targets = [];
    for (const lod of doc.lods) {
      for (const data of lod.datas) {
        for (const mesh of data.meshes) {
          if (mesh.name === removal.mesh) targets.push(mesh);
        }
      }
    }
    if (targets.length === 0) {
      refusals.push(`${label}: mesh is not present in the HPL sub-stream`);
      continue;
    }
    if (removal.all) {
      let removed = 0;
      for (const mesh of targets) {
        removed += mesh.indices.length;
        mesh.indices = [];
      }
      summary.push({ part: removal.part, mesh: removal.mesh, removed });
      continue;
    }
    // A vertex may legitimately be absent from some LODs/flags; only refuse when
    // it is absent from every LOD/flag that carries the mesh.
    const union = new Set();
    for (const mesh of targets) for (const index of mesh.indices) union.add(index);
    const missing = removal.vertices.filter((index) => !union.has(index));
    if (missing.length > 0) {
      const shown = missing.slice(0, 8).join(', ');
      const suffix = missing.length > 8 ? `, … (+${missing.length - 8} more)` : '';
      refusals.push(`${label}: ${missing.length} requested vertices are not in the HPL mask (${shown}${suffix})`);
      continue;
    }
    const wanted = new Set(removal.vertices);
    let removed = 0;
    for (const mesh of targets) {
      const keep = [];
      for (const index of mesh.indices) {
        if (wanted.has(index)) removed += 1;
        else keep.push(index);
      }
      mesh.indices = keep;
    }
    summary.push({ part: removal.part, mesh: removal.mesh, removed });
  }
  return { refusals, summary };
}

// Drop MESH blocks whose index list became empty. The reference writer skips
// empty MESH blocks (a 0-vertex marker is misread as stray mask data by some
// game builds); set keepEmptyMeshes to preserve them for pack parity.
function pruneEmptyMeshes(doc) {
  for (const lod of doc.lods) {
    for (const data of lod.datas) {
      data.meshes = data.meshes.filter((mesh) => mesh.indices.length > 0);
    }
  }
}

function rebuildMcd(parsed, newHplContent) {
  const chunks = [Buffer.from(MCD_MAGIC, 'latin1')];
  for (const entry of parsed.entries) {
    if (entry.tag === HPL_TAG) {
      const tag = Buffer.from(HPL_TAG, 'latin1');
      const header = Buffer.alloc(8);
      header.writeUInt32LE(tag.length, 0);
      header.writeUInt32LE(newHplContent.length, 4);
      chunks.push(header, tag, newHplContent);
    } else {
      const tag = Buffer.from(entry.tag, 'latin1');
      const header = Buffer.alloc(8);
      header.writeUInt32LE(entry.tagLen, 0);
      header.writeUInt32LE(entry.contentSize, 4);
      chunks.push(header, tag, entry.content);
    }
  }
  return Buffer.concat(chunks);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

function planAttirePartsRemoval(options) {
  if (!isPlainObject(options)) fail('options must be an object');
  if (!Buffer.isBuffer(options.mcd) && !ArrayBuffer.isView(options.mcd)) fail('options.mcd must be a Buffer');
  if (!Array.isArray(options.removals) || options.removals.length === 0) fail('options.removals must be a non-empty array');

  const buffer = Buffer.isBuffer(options.mcd) ? options.mcd : Buffer.from(options.mcd);
  const parsed = parseMcd(buffer);
  if (!parsed.hpl) {
    return {
      ok: false,
      reason: 'no-hpl-substream',
      message: 'this MCD has no HPL! sub-stream; the attire-parts-removal mechanism is not present',
      bytes: buffer.length,
    };
  }

  let doc;
  try {
    doc = parseHpl(parsed.hpl.content);
  } catch (error) {
    return { ok: false, reason: 'malformed-hpl', message: error.message, bytes: buffer.length };
  }

  const partMap = isPlainObject(options.partMap) ? options.partMap : {};
  const removals = [];
  const resolutionRefusals = [];
  for (let index = 0; index < options.removals.length; index += 1) {
    try {
      removals.push(resolveRemoval(options.removals[index], partMap, index));
    } catch (error) {
      resolutionRefusals.push(error.message);
    }
  }
  if (resolutionRefusals.length > 0) {
    return {
      ok: false,
      reason: 'refused',
      message: 'the removal plan cannot be resolved',
      refusals: resolutionRefusals,
      hpl: encodeHpl(doc),
      bytes: buffer.length,
    };
  }
  const { refusals, summary } = applyRemovals(doc, removals);
  if (refusals.length > 0) {
    return {
      ok: false,
      reason: 'refused',
      message: 'the removal plan cannot be applied safely',
      refusals,
      hpl: encodeHpl(doc),
      bytes: buffer.length,
    };
  }

  if (options.keepEmptyMeshes !== true) pruneEmptyMeshes(doc);
  const newHpl = encodeHpl(doc);
  const newMcd = rebuildMcd(parsed, newHpl);
  return {
    ok: true,
    reason: null,
    message: `removed ${summary.reduce((sum, entry) => sum + entry.removed, 0)} masked vertices across ${summary.length} mesh entr${summary.length === 1 ? 'y' : 'ies'}`,
    removals: summary,
    hpl: newHpl,
    mcd: newMcd,
    hplOffset: parsed.hpl.contentOffset,
    previousHplSize: parsed.hpl.contentSize,
    newHplSize: newHpl.length,
    bytes: newMcd.length,
    geometryUntouched: true,
  };
}

// Convenience: extract the HPL content from an MCD buffer (null when absent).
function extractHpl(buffer) {
  const parsed = parseMcd(buffer);
  return parsed.hpl ? parsed.hpl.content : null;
}

module.exports = {
  MCD_MAGIC,
  HPL_TAG,
  END_TAG,
  parseMcd,
  parseHpl,
  encodeHpl,
  planAttirePartsRemoval,
  extractHpl,
};
