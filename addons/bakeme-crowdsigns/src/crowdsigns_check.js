'use strict';

// Aurora Forge — BakeMe crowd-sign pack validator.
//
// The pack is a naming contract, not a codec: every sign is
//   Logo/CAS/Logo_CrowdSigns/<logo-id>/<variant-id>/Textures/sign.dds
// and the game binds those paths through Logo/CrowdSigns.jsfb. This tool
// checks the contract, the stock DDS profile, duplicates and completeness
// against the stock folder and the stock table. It reads only; it never
// copies a texture.
//
// DDS header facts are read with the existing aurora-formats reader; the
// extra u32 fields (flags, pitch, caps, pixel-format size/flags) are read
// from the same header, not by a second parser.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const REPO = path.resolve(__dirname, '..', '..', '..');
const dds = require(path.join(REPO, 'animation', 'tools', 'aurora-formats', 'dds-meta.js'));
const jsfb = require(path.join(REPO, 'animation', 'tools', 'jsfb-append-lib.js'));

const PACK_REL = path.join('BakeMe_CrowdSigns', 'BakeMe_CrowdSigns', 'Logo', 'CAS', 'Logo_CrowdSigns');
const STOCK_REL = path.join('Logo', 'CAS', 'Logo_CrowdSigns');
const TABLE_REL = path.join('Logo', 'CrowdSigns.jsfb');
const PATH_PREFIX = 'Assets/Logo/CAS/Logo_CrowdSigns/';

// The stock profile, measured across all 1 802 stock signs. The header's
// declared DXT5 fourCC and its 22 000-byte size do not match a standard DXT5
// mip chain; this is the game's own stock profile, so the validator checks
// the measured profile rather than deriving a size from the fourCC.
const PROFILE = {
  bytes: 22000,
  width: 128,
  height: 128,
  depth: 1,
  mipCount: 8,
  fourCC: 'DXT5',
  flags: 0x000a1007,
  pitchOrLinearSize: 0x70550000,
  caps: 0x70550000,
  pixelFormatSize: 32,
  pixelFormatFlags: 4,
  rgbBits: 0,
};

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function isFiveDigit(value) {
  return /^\d{5}$/.test(value);
}

function readHeader(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(148);
    const read = fs.readSync(fd, buffer, 0, 148, 0);
    return buffer.subarray(0, read);
  } finally {
    fs.closeSync(fd);
  }
}

function checkDds(file) {
  const errors = [];
  const warnings = [];
  const stat = fs.statSync(file);
  if (stat.size !== PROFILE.bytes) {
    errors.push(`${file}: size ${stat.size} does not match the stock profile ${PROFILE.bytes}`);
  }
  let header;
  try {
    header = dds.inspect(readHeader(file));
  } catch (error) {
    return { ok: false, errors: [`${file}: ${error.message}`], warnings, header: null };
  }
  const raw = readHeader(file);
  const fields = {
    width: header.width,
    height: header.height,
    depth: header.depth,
    mipCount: header.mipCount,
    fourCC: header.fourCC,
    flags: raw.readUInt32LE(8),
    pitchOrLinearSize: raw.readUInt32LE(20),
    caps: raw.readUInt32LE(108),
    pixelFormatSize: raw.readUInt32LE(76),
    pixelFormatFlags: raw.readUInt32LE(80),
    rgbBits: header.rgbBits,
  };
  for (const [name, expected] of Object.entries(PROFILE)) {
    if (name === 'bytes') continue;
    if (fields[name] !== expected) {
      errors.push(`${file}: ${name} is ${String(fields[name])}, stock profile is ${String(expected)}`);
    }
  }
  if (!header.hasFourCC) errors.push(`${file}: pixel format does not declare a FourCC`);
  if (!header.mipmapsDeclared) errors.push(`${file}: header does not declare a mipmap count`);
  if (header.dataOffset !== 128) errors.push(`${file}: data offset ${header.dataOffset} is not the legacy 128-byte header`);
  return { ok: errors.length === 0, errors, warnings, header: fields };
}

// Enumerate the pack. Returns a map of "<a>/<b>" -> absolute file path.
function enumeratePack(root) {
  const pairs = new Map();
  const errors = [];
  if (!fs.existsSync(root)) return { pairs, errors: [`pack root does not exist: ${root}`] };
  for (const a of fs.readdirSync(root, { withFileTypes: true })) {
    const aPath = path.join(root, a.name);
    if (!a.isDirectory()) { errors.push(`unexpected file in pack root: ${a.name}`); continue; }
    if (!isFiveDigit(a.name)) errors.push(`logo id is not five digits: ${a.name}`);
    for (const b of fs.readdirSync(aPath, { withFileTypes: true })) {
      const bPath = path.join(aPath, b.name);
      if (!b.isDirectory()) { errors.push(`unexpected file in ${a.name}: ${b.name}`); continue; }
      if (!isFiveDigit(b.name)) errors.push(`variant id is not five digits: ${a.name}/${b.name}`);
      const textures = path.join(bPath, 'Textures');
      if (!fs.existsSync(textures)) { errors.push(`missing Textures folder: ${a.name}/${b.name}`); continue; }
      if (!fs.statSync(textures).isDirectory()) { errors.push(`Textures is not a folder: ${a.name}/${b.name}`); continue; }
      const entries = fs.readdirSync(textures);
      if (entries.length !== 1 || entries[0].toLowerCase() !== 'sign.dds') {
        errors.push(`Textures for ${a.name}/${b.name} must contain exactly sign.dds, found ${entries.join(', ') || '(empty)'}`);
        continue;
      }
      const sign = path.join(textures, entries[0]);
      if (!fs.statSync(sign).isFile()) { errors.push(`sign.dds is not a file: ${a.name}/${b.name}`); continue; }
      pairs.set(`${a.name}/${b.name}`, sign);
    }
  }
  return { pairs, errors };
}

function enumerateStock(root) {
  const pairs = new Set();
  if (!fs.existsSync(root)) return { pairs, errors: [`stock root does not exist: ${root}`] };
  for (const a of fs.readdirSync(root, { withFileTypes: true })) {
    if (!a.isDirectory()) continue;
    for (const b of fs.readdirSync(path.join(root, a.name), { withFileTypes: true })) {
      if (!b.isDirectory()) continue;
      const sign = path.join(root, a.name, b.name, 'Textures', 'sign.dds');
      if (fs.existsSync(sign)) pairs.add(`${a.name}/${b.name}`);
    }
  }
  return { pairs, errors: [] };
}

// Read Logo/CrowdSigns.jsfb with the existing JSFB reader. The record layout
// used here is measured: id at +8, relative string offset at +12, and the
// string is a length-prefixed path at (field address + relative offset).
function readTable(file) {
  const errors = [];
  const ids = new Set();
  const paths = new Map();
  const aliases = [];
  let records = 0;
  try {
    const buffer = fs.readFileSync(file);
    const { root } = jsfb.readHeader(buffer, 'Logo');
    const vector = jsfb.readVector(buffer, jsfb.followChain(buffer, root, [0]));
    for (let index = 0; index < vector.count; index += 1) {
      const table = vector.tables[index];
      if (table === null) continue;
      records += 1;
      const record = jsfb.tableAt(buffer, table);
      const id = buffer.readUInt32LE(record.table + 8);
      const rel = buffer.readUInt32LE(record.table + 12);
      const stringAt = record.table + 12 + rel;
      const length = buffer.readUInt32LE(stringAt);
      if (stringAt + 4 + length > buffer.length) {
        errors.push(`record ${index}: string at ${stringAt} is out of bounds`);
        continue;
      }
      const text = buffer.toString('latin1', stringAt + 4, stringAt + 4 + length).replace(/\0.*$/s, '');
      ids.add(id);
      if (!paths.has(text)) paths.set(text, []);
      paths.get(text).push(id);
      const match = text.match(/^Assets\/Logo\/CAS\/Logo_CrowdSigns\/(\d+)\/(\d+)$/);
      if (match) {
        const pathId = (Number(match[1]) * 100000 + Number(match[2])) >>> 0;
        if (pathId !== id) aliases.push({ id, path: text, pathId });
      }
    }
  } catch (error) {
    errors.push(`cannot read table: ${error.message}`);
  }
  return { ids, paths, aliases, records, errors };
}

function check(packRoot, options = {}) {
  const errors = [];
  const warnings = [];
  const stockRoot = options.stockRoot || null;
  const tableFile = options.tableFile || null;
  const requireFullStock = Boolean(options.requireFullStock);

  const pack = enumeratePack(packRoot);
  errors.push(...pack.errors);

  const headers = new Map();
  const hashGroups = new Map();
  for (const [pair, file] of pack.pairs) {
    const result = checkDds(file);
    headers.set(pair, result.header);
    errors.push(...result.errors);
    warnings.push(...result.warnings);
    const hash = sha256(file);
    if (!hashGroups.has(hash)) hashGroups.set(hash, []);
    hashGroups.get(hash).push(pair);
  }
  const duplicateContent = [...hashGroups.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([sha256Hash, list]) => ({ sha256: sha256Hash, pairs: list.sort() }))
    .sort((a, b) => a.sha256.localeCompare(b.sha256));
  for (const group of duplicateContent) {
    warnings.push(`duplicate content ${group.sha256.slice(0, 16)}… shared by ${group.pairs.join(', ')}`);
  }

  const result = {
    schema: 'aurora-forge-crowdsigns-check/v1',
    packRoot,
    ok: errors.length === 0,
    errors,
    warnings,
    counts: {
      pairs: pack.pairs.size,
      logos: new Set([...pack.pairs.keys()].map((pair) => pair.split('/')[0])).size,
      variantsPerLogo: null,
      duplicateContentGroups: duplicateContent.length,
    },
    duplicateContent,
    stock: null,
    table: null,
  };

  const perLogo = new Map();
  for (const pair of pack.pairs.keys()) {
    const logo = pair.split('/')[0];
    perLogo.set(logo, (perLogo.get(logo) || 0) + 1);
  }
  result.counts.variantsPerLogo = {
    min: perLogo.size ? Math.min(...perLogo.values()) : 0,
    max: perLogo.size ? Math.max(...perLogo.values()) : 0,
  };

  if (stockRoot) {
    const stock = enumerateStock(stockRoot);
    const missing = [...stock.pairs].filter((pair) => !pack.pairs.has(pair)).sort();
    const extra = [...pack.pairs.keys()].filter((pair) => !stock.pairs.has(pair)).sort();
    let identical = 0;
    let different = 0;
    const differentPairs = [];
    for (const pair of pack.pairs.keys()) {
      if (!stock.pairs.has(pair)) continue;
      if (sha256(pack.pairs.get(pair)) === sha256(path.join(stockRoot, pair, 'Textures', 'sign.dds'))) identical += 1;
      else { different += 1; differentPairs.push(pair); }
    }
    result.stock = {
      stockRoot,
      stockPairs: stock.pairs.size,
      missingFromPack: missing,
      extra,
      identicalToStock: identical,
      differentFromStock: different,
      differentPairs: differentPairs.sort(),
    };
    if (requireFullStock && missing.length) {
      errors.push(`${missing.length} stock pairs are missing from the pack (first: ${missing[0]})`);
    } else if (missing.length) {
      warnings.push(`${missing.length} stock pairs are not in this pack (first: ${missing[0]})`);
    }
    if (extra.length) errors.push(`${extra.length} pack pairs are not in the stock folder (first: ${extra[0]})`);
    result.ok = errors.length === 0;
  }

  if (tableFile) {
    const table = readTable(tableFile);
    errors.push(...table.errors);
    const packPairsWithoutPath = [...pack.pairs.keys()]
      .filter((pair) => !table.paths.has(PATH_PREFIX + pair))
      .sort();
    const packPairsWithoutId = [...pack.pairs.keys()]
      .filter((pair) => !table.ids.has((Number(pair.split('/')[0]) * 100000 + Number(pair.split('/')[1])) >>> 0))
      .sort();
    result.table = {
      tableFile,
      records: table.records,
      uniquePaths: table.paths.size,
      packPairsWithoutTablePath: packPairsWithoutPath,
      packPairsWithoutTableId: packPairsWithoutId,
      tablePathIdAliases: table.aliases,
    };
    for (const pair of packPairsWithoutPath) {
      warnings.push(`pack pair ${pair} has no path in Logo/CrowdSigns.jsfb`);
    }
    for (const pair of packPairsWithoutId) {
      warnings.push(`pack pair ${pair} has no id in Logo/CrowdSigns.jsfb`);
    }
    result.ok = errors.length === 0;
  }

  result.ok = errors.length === 0;
  return result;
}

function defaultPaths() {
  const addons = process.env.AURORA_ADDONS_INPUT || '';
  const extract = process.env.AURORA_2K26_EXTRACT || '';
  return {
    packRoot: addons ? path.join(addons, PACK_REL) : '',
    stockRoot: extract ? path.join(extract, STOCK_REL) : '',
    tableFile: extract ? path.join(extract, TABLE_REL) : '',
  };
}

module.exports = {
  PACK_REL,
  STOCK_REL,
  TABLE_REL,
  PATH_PREFIX,
  PROFILE,
  check,
  checkDds,
  enumeratePack,
  enumerateStock,
  readTable,
  defaultPaths,
};

if (require.main === module) {
  const args = process.argv.slice(2);
  const command = args[0];
  const get = (name) => {
    const index = args.indexOf(name);
    return index < 0 ? '' : args[index + 1];
  };
  const json = args.includes('--json');
  const defaults = defaultPaths();
  const packRoot = get('--pack') || defaults.packRoot;
  const stockRoot = get('--stock') || defaults.stockRoot;
  const tableFile = get('--table') || defaults.tableFile;
  if (command !== 'check' || !packRoot) {
    console.error('usage: node crowdsigns_check.js check [--pack <dir>] [--stock <dir>] [--table <file>] [--require-full-stock] [--json]');
    process.exit(2);
  }
  const result = check(packRoot, {
    stockRoot: stockRoot || null,
    tableFile: tableFile || null,
    requireFullStock: args.includes('--require-full-stock'),
  });
  if (json) console.log(JSON.stringify(result, null, 2));
  else {
    console.log(`ok: ${result.ok}`);
    console.log(`pairs: ${result.counts.pairs}; logos: ${result.counts.logos}; duplicate content groups: ${result.counts.duplicateContentGroups}`);
    for (const error of result.errors) console.log(`error: ${error}`);
    for (const warning of result.warnings) console.log(`warning: ${warning}`);
    if (result.stock) {
      console.log(`stock pairs: ${result.stock.stockPairs}; identical: ${result.stock.identicalToStock}; different: ${result.stock.differentFromStock}; missing: ${result.stock.missingFromPack.length}; extra: ${result.stock.extra.length}`);
    }
    if (result.table) {
      console.log(`table records: ${result.table.records}; unique paths: ${result.table.uniquePaths}; pack pairs without path: ${result.table.packPairsWithoutTablePath.length}; without id: ${result.table.packPairsWithoutTableId.length}; path/id aliases: ${result.table.tablePathIdAliases.length}`);
    }
  }
  process.exit(result.ok ? 0 : 1);
}
