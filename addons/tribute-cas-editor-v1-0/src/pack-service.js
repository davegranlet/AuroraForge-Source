'use strict';
// Aurora Forge — open/save service for TCAW packs and folder exports
// (clean-room). Implements SPEC §6.7/§6.8 and §7 open/save behaviour:
//   * .tcaw: open requires member 3; save replaces only member 3 and keeps
//     every other member byte-identical; the container is rewritten atomically.
//   * folder export: only <base>.attire.json is rewritten; slot/meta JSON are
//     never created or rewritten.
//   * open precedence for cawType/cawSlotId and display name.

const fs = require('node:fs');
const path = require('node:path');
const tcaw = require('./tcaw.js');
const model = require('./attire-model.js');

class PackServiceError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'PackServiceError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

const ATTIRE_MEMBER_ID = 3;

// SPEC §6.8: display name comes from name:object -> 3007808898:object ->
// Array:int8[] in the slot JSON (ASCII, NUL-terminated).
function readNameFromSlotJson(slotPath) {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(slotPath, 'utf8'));
  } catch {
    return null;
  }
  const nameObject = raw && typeof raw === 'object' ? raw['name:object'] : null;
  if (!nameObject || typeof nameObject !== 'object') return null;
  const inner = nameObject['3007808898:object'];
  if (!inner || typeof inner !== 'object') return null;
  const bytes = inner['Array:int8[]'];
  if (!Array.isArray(bytes)) return null;
  const chars = [];
  for (const value of bytes) {
    const byte = Number(value) & 0xff;
    if (byte === 0) break;
    chars.push(String.fromCharCode(byte));
  }
  return chars.join('');
}

function findSlotJson(folder) {
  let entries;
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true });
  } catch (err) {
    throw new PackServiceError('FOLDER_NOT_FOUND', `could not read folder ${folder}: ${err.message}`);
  }
  const candidates = entries
    .filter((e) => e.isFile() && /^CAWSlot.*\.json$/i.test(e.name))
    .map((e) => e.name)
    .filter((name) => !/\.meta\.json$/i.test(name) && !/\.attire\.json$/i.test(name))
    .sort();
  if (candidates.length === 0) {
    throw new PackServiceError('NO_SLOT_JSON', `no CAWSlot*.json found in ${folder}`);
  }
  return path.join(folder, candidates[0]);
}

function openPack(filePath) {
  const result = tcaw.readPackDetailed(filePath);
  if (!result.ok) {
    throw new PackServiceError(result.code, `could not open ${filePath}: ${result.message}`);
  }
  const pack = result.pack;
  if (!pack.members.has(ATTIRE_MEMBER_ID)) {
    throw new PackServiceError('MISSING_ATTIRE_MEMBER', `${filePath} has no AttireJson member (id 3)`);
  }
  let attire;
  try {
    attire = model.openDocument(pack.members.get(ATTIRE_MEMBER_ID).toString('utf8'));
  } catch (err) {
    throw new PackServiceError('BAD_ATTIRE_JSON', `could not parse AttireJson in ${filePath}: ${err.message}`, err.details);
  }
  const base = path.basename(filePath, path.extname(filePath)) || 'CAW';
  const displayName = pack.header.displayName && pack.header.displayName.trim() !== ''
    ? pack.header.displayName
    : base;
  return {
    kind: 'tcaw',
    path: filePath,
    attirePath: null,
    header: pack.header,
    nonce: pack.nonce,
    members: pack.members,
    inner: pack.inner,
    ciphertext: pack.ciphertext,
    tag: pack.tag,
    uncompressedLen: pack.uncompressedLen,
    compressedLen: pack.compressedLen,
    fileLength: pack.fileLength,
    sha256: pack.sha256,
    displayName,
    // SPEC §6.8: header values win when non-zero, else the document.
    cawType: pack.header.cawType !== 0 ? pack.header.cawType : attire.cawType,
    slotId: pack.header.slotId !== 0 ? pack.header.slotId : attire.cawSlotId,
    uniqueId: pack.header.uniqueId,
    attire,
  };
}

function openFolder(target) {
  let slotPath;
  let stat;
  try {
    stat = fs.statSync(target);
  } catch (err) {
    throw new PackServiceError('NOT_FOUND', `could not open ${target}: ${err.message}`);
  }
  if (stat.isDirectory()) {
    slotPath = findSlotJson(target);
  } else if (stat.isFile()) {
    if (!/\.json$/i.test(target) || /\.attire\.json$/i.test(target) || /\.meta\.json$/i.test(target)) {
      throw new PackServiceError('NOT_A_SLOT', `${target} is not a CAWSlot*.json file`);
    }
    slotPath = target;
  } else {
    throw new PackServiceError('NOT_FOUND', `${target} is neither a file nor a folder`);
  }

  const dir = path.dirname(slotPath);
  const base = path.basename(slotPath, path.extname(slotPath));
  const attirePath = path.join(dir, base + '.attire.json');
  if (!fs.existsSync(attirePath)) {
    throw new PackServiceError('MISSING_ATTIRE_JSON', `no ${base}.attire.json next to ${slotPath}`);
  }

  let slotNumber = 0;
  if (/^CAWSlot/i.test(base)) {
    const parsed = parseInt(base.slice('CAWSlot'.length), 10);
    slotNumber = Number.isNaN(parsed) ? 0 : parsed;
  }

  let metaCawType;
  let metaSlotId;
  const metaPath = path.join(dir, base + '.meta.json');
  if (fs.existsSync(metaPath)) {
    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      if (meta && typeof meta === 'object') {
        if (Number.isInteger(meta.cawType)) metaCawType = meta.cawType;
        if (Number.isInteger(meta.cawSlotId)) metaSlotId = meta.cawSlotId;
      }
    } catch {
      // The reference ignores an unparsable meta.json and falls back.
    }
  }

  let attire;
  try {
    attire = model.openDocument(fs.readFileSync(attirePath, 'utf8'));
  } catch (err) {
    throw new PackServiceError('BAD_ATTIRE_JSON', `could not parse ${attirePath}: ${err.message}`, err.details);
  }

  const displayName = readNameFromSlotJson(slotPath) || base;
  return {
    kind: 'folder',
    path: slotPath,
    attirePath,
    metaPath: fs.existsSync(metaPath) ? metaPath : null,
    displayName,
    // SPEC §6.8: meta.json wins when present and non-zero, else the filename
    // number, else the document.
    cawType: metaCawType !== undefined && metaCawType !== 0 ? metaCawType : attire.cawType,
    slotId: metaSlotId !== undefined && metaSlotId !== 0
      ? metaSlotId
      : (slotNumber !== 0 ? slotNumber : attire.cawSlotId),
    uniqueId: 0,
    attire,
  };
}

function openTarget(target) {
  let stat;
  try {
    stat = fs.statSync(target);
  } catch (err) {
    throw new PackServiceError('NOT_FOUND', `could not open ${target}: ${err.message}`);
  }
  if (stat.isFile() && /\.tcaw$/i.test(target)) return openPack(target);
  if (stat.isDirectory()) return openFolder(target);
  if (stat.isFile() && /\.json$/i.test(target)) return openFolder(target);
  throw new PackServiceError('NOT_A_PACK', `${target} is not a .tcaw file or a folder export`);
}

// SPEC §6.7 save. For .tcaw the container is rewritten atomically with a fresh
// random nonce (the documented behaviour); only member 3 is replaced.
function savePack(pack, options = {}) {
  const json = model.prepareForSave(pack.attire, { cawSlotId: pack.slotId, cawType: pack.cawType });
  if (pack.kind === 'tcaw') {
    const members = new Map(pack.members);
    members.set(ATTIRE_MEMBER_ID, Buffer.from(json, 'utf8'));
    const outPath = options.outPath || pack.path;
    const info = tcaw.writePack({
      path: outPath,
      header: {
        slotId: pack.slotId,
        cawType: pack.cawType,
        uniqueId: pack.uniqueId,
        displayName: pack.displayName,
      },
      members,
    });
    pack.members = members;
    pack.path = outPath;
    pack.fileLength = info.fileLength;
    pack.sha256 = info.sha256;
    pack.inner = tcaw.buildInner(members);
    return info;
  }
  if (pack.kind === 'folder') {
    const outPath = options.outPath || pack.attirePath;
    try {
      fs.writeFileSync(outPath, json);
    } catch (err) {
      throw new PackServiceError('WRITE_FAILED', `could not write ${outPath}: ${err.message}`);
    }
    return { path: outPath, bytes: Buffer.byteLength(json, 'utf8'), fileLength: Buffer.byteLength(json, 'utf8') };
  }
  throw new PackServiceError('BAD_PACK_KIND', `unknown pack kind ${pack.kind}`);
}

module.exports = {
  PackServiceError,
  readNameFromSlotJson,
  findSlotJson,
  openPack,
  openFolder,
  openTarget,
  savePack,
};
