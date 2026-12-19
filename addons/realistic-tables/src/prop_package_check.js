#!/usr/bin/env node
'use strict';
// Aurora Forge — prop package validator.
//
// Validates a prop replacement folder (BakeMe\Props\<id>_<name>) by following
// the same chain the game data uses:
//
//   PropsData_AssetMap.jsfb row
//     field 4 mdl        -> 64-bit path hash -> <stem>.mcd
//     field 5 mtls       -> <stem>.mtls
//     field 6 prop_config-> <id>_PropConfig.jsfb
//     field 7 ycl        -> <stem>.ycl
//     field 8 textures   -> <folder>/Textures (directory hash)
//     field 9 havok      -> <folder>/havok    (directory hash)
//
// Hashes are 64-bit path hashes stored little-endian; they only resolve when
// the folder and file names stay identical to stock. MTLS material texture
// names are resolved to <Textures>/<name>.dds; MCD part names must cover the
// MTLS materials; HKT files are tag files whose record map is inspected.
//
// Read-only. Reuses the existing format modules; adds no parser.

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..', '..');
const j = require(path.join(root, 'animation', 'tools', 'aurora-formats', 'jsfb'));
const mtls = require(path.join(root, 'animation', 'tools', 'aurora-formats', 'mtls'));
const dds = require(path.join(root, 'animation', 'tools', 'aurora-formats', 'dds-meta'));
const mcd = require(path.join(root, 'animation', 'tools', 'mcd-2k26'));
const hkt = require(path.join(root, 'animation', 'tools', 'hkt-2k26'));
const propmaps = require(path.join(root, 'animation', 'tools', 'aurora-formats', 'propmaps'));

const SCHEMA = 'aurora-forge/prop-package-check/v1';
const PRINTABLE = /[\x20-\x7e]{4,}/g;

function read(file) { return fs.readFileSync(file); }
function sha(buf) {
  return require('node:crypto').createHash('sha256').update(buf).digest('hex').toUpperCase();
}
function rel(root, file) { return path.relative(root, file).split(path.sep).join('/'); }

function printableStrings(buf) {
  const text = buf.toString('latin1');
  return [...new Set(text.match(PRINTABLE) || [])];
}

function scanFolder(dir) {
  const files = [];
  const walk = (current) => {
    let entries = [];
    try { entries = fs.readdirSync(current, { withFileTypes: true }); } catch (_e) { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) files.push(rel(dir, full));
    }
  };
  walk(dir);
  return files;
}

function classify(files) {
  const out = { mcd: [], mtls: [], ycl: [], propConfig: [], textures: [], havok: [], other: [] };
  for (const file of files) {
    const low = file.toLowerCase();
    if (low.endsWith('.mcd')) out.mcd.push(file);
    else if (low.endsWith('.mtls')) out.mtls.push(file);
    else if (low.endsWith('.ycl')) out.ycl.push(file);
    else if (/_propconfig\.jsfb$/i.test(file)) out.propConfig.push(file);
    else if (low.startsWith('textures/') && low.endsWith('.dds')) out.textures.push(file);
    else if (low.startsWith('havok/') && low.endsWith('.hkt')) out.havok.push(file);
    else out.other.push(file);
  }
  return out;
}

function lookupKnownPaths(knownPathsFile) {
  if (!knownPathsFile) {
    const fallback = path.join(root, 'cak-foundry', 'app', 'data', 'cak-known-paths.json');
    if (fs.existsSync(fallback)) knownPathsFile = fallback;
  }
  if (!knownPathsFile || !fs.existsSync(knownPathsFile)) return null;
  return JSON.parse(fs.readFileSync(knownPathsFile, 'utf8'));
}

function hashKey(value) {
  return BigInt(value).toString(16).padStart(16, '0');
}

function resolvePropRow(assetMapFile, propId) {
  const map = propmaps.inspectFile(assetMapFile);
  const row = map.records.find((record) => (record.fields || []).some(
    (field) => field.index === 0 && field.unsigned32 === Number(propId)));
  if (!row) return null;
  const get = (index) => row.fields.find((field) => field.index === index);
  return {
    recordIndex: row.index,
    propId: get(0) ? get(0).unsigned32 : null,
    name: get(2) && get(2).string ? get(2).string.value : null,
    links: {
      mdl: get(4) ? hashKey(get(4).unsigned64) : null,
      mtls: get(5) ? hashKey(get(5).unsigned64) : null,
      propConfig: get(6) ? hashKey(get(6).unsigned64) : null,
      ycl: get(7) ? hashKey(get(7).unsigned64) : null,
      textures: get(8) ? hashKey(get(8).unsigned64) : null,
      havok: get(9) ? hashKey(get(9).unsigned64) : null,
      render1: get(11) ? hashKey(get(11).unsigned64) : null,
      render2: get(12) ? hashKey(get(12).unsigned64) : null,
    },
  };
}

function inspectPackage(dir, options = {}) {
  const result = {
    schema: SCHEMA,
    folder: path.resolve(dir),
    ok: false,
    errors: [],
    warnings: [],
    info: [],
    files: [],
    categories: {},
    links: {},
    counts: {},
  };
  const error = (code, message) => result.errors.push({ code, message });
  const warn = (code, message) => result.warnings.push({ code, message });
  const info = (message) => result.info.push(message);

  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    error('E000', `not a folder: ${dir}`);
    return result;
  }
  const folderName = path.basename(path.resolve(dir));
  const match = /^([0-9]{4})_(.+)$/.exec(folderName);
  if (!match) error('E001', `folder name must look like <4-digit id>_<name>; saw "${folderName}"`);
  const propId = match ? Number(match[1]) : (options.propId ? Number(options.propId) : null);
  const stem = folderName;

  const files = scanFolder(dir);
  const cats = classify(files);
  result.files = files;
  result.categories = cats;

  const expect = [
    [`${stem}.mcd`, cats.mcd],
    [`${stem}.mtls`, cats.mtls],
    [`${stem}.ycl`, cats.ycl],
    [`${folderName.split('_')[0]}_PropConfig.jsfb`, cats.propConfig],
  ];
  for (const [name, list] of expect) {
    if (!list.length) error('E002', `missing required file ${name}`);
  }
  if (cats.textures.length === 0) warn('W010', 'no Textures/*.dds in the package');
  if (cats.havok.length === 0) warn('W011', 'no havok/*.hkt in the package');

  // PropConfig: identifier + rigid-body names
  result.links.rigidBodies = [];
  if (cats.propConfig.length) {
    const file = path.join(dir, cats.propConfig[0]);
    try {
      const parsed = j.inspectFile(file);
      if (parsed.identifier !== 'Conf') error('E003', `PropConfig identifier is "${parsed.identifier}", expected "Conf"`);
      const strings = printableStrings(read(file));
      result.links.rigidBodies = strings.filter((s) => /^RB_[A-Za-z0-9_]+$/.test(s)).sort();
      result.links.sfx = strings.filter((s) => /^Play_sfx_/i.test(s)).sort();
      info(`PropConfig parsed: ${parsed.bytes} bytes, ${parsed.rootTable.fields.length} root fields, ${result.links.rigidBodies.length} rigid-body names`);
    } catch (e) {
      error('E003', `PropConfig parse failed: ${e.message}`);
    }
  }

  // MTLS: material names and texture stems
  result.links.materials = [];
  result.links.textureStems = [];
  if (cats.mtls.length) {
    const file = path.join(dir, cats.mtls[0]);
    try {
      const parsed = mtls.inspect(read(file));
      result.links.materials = parsed.names.slice();
      if (!parsed.materialCount) error('E005', 'MTLS declares no materials');
      for (const material of parsed.materials) {
        for (const property of material.properties || []) {
          if (!/Map$/.test(property.name) || typeof property.value !== 'string') continue;
          if (!property.value) continue;
          result.links.textureStems.push(property.value);
        }
      }
      result.links.textureStems = [...new Set(result.links.textureStems)].sort();
      info(`MTLS parsed: ${parsed.materialCount} material(s) ${JSON.stringify(parsed.names)}; texture stems ${JSON.stringify(result.links.textureStems)}`);
    } catch (e) {
      error('E005', `MTLS parse failed: ${e.message}`);
    }
  }

  // texture stems must exist as Textures/<stem>.dds
  const textureFiles = new Set(cats.textures.map((f) => path.basename(f, path.extname(f)).toLowerCase()));
  for (const stemName of result.links.textureStems) {
    if (!textureFiles.has(String(stemName).toLowerCase())) {
      error('E007', `MTLS texture "${stemName}" has no Textures/${stemName}.dds`);
    }
  }
  for (const file of cats.textures) {
    try {
      const parsed = dds.readFile(path.join(dir, file));
      if (!parsed.width || !parsed.height) warn('W012', `${file}: DDS dimensions are unreadable`);
    } catch (e) {
      error('E006', `${file}: DDS parse failed: ${e.message}`);
    }
  }

  // MCD header and part names
  if (cats.mcd.length) {
    const file = path.join(dir, cats.mcd[0]);
    try {
      const parsed = mcd.inspectMcd(file);
      const declared = read(file).readUInt32LE(8);
      const actual = fs.statSync(file).size;
      if (declared !== actual - 28) {
        warn('W013', `${path.basename(file)}: header size ${declared} != file size - 28 (${actual - 28})`);
      }
      const parts = parsed.parts.map((p) => p.replace(/:skinned$/, ''));
      result.links.mcdParts = parts;
      for (const material of result.links.materials) {
        if (!parts.includes(material)) error('E009', `MCD has no part for MTLS material "${material}"`);
      }
    } catch (e) {
      error('E004', `MCD parse failed: ${e.message}`);
    }
  }

  // HKT files
  result.links.havok = [];
  for (const file of cats.havok) {
    try {
      const parsed = hkt.inspect(path.join(dir, file));
      result.links.havok.push({ file, bytes: parsed.bytes, sdkVersion: parsed.sdkVersion,
        sections: parsed.sections.map((section) => section.tag) });
    } catch (e) {
      error('E008', `${file}: HKT parse failed: ${e.message}`);
    }
  }

  // Asset-map resolution (optional): every link must resolve inside this folder
  if (options.assetMap && propId !== null) {
    try {
      const row = resolvePropRow(options.assetMap, propId);
      if (!row) error('E010', `PropsData_AssetMap has no row for prop id ${propId}`);
      else {
        const dictionary = lookupKnownPaths(options.knownPaths);
        result.links.assetMap = { recordIndex: row.recordIndex, name: row.name, resolved: {} };
        for (const [key, hash] of Object.entries(row.links)) {
          const target = dictionary ? dictionary[hash] : null;
          result.links.assetMap.resolved[key] = { hash: '0x' + hash.toUpperCase(), path: target };
          if (!target) { warn('W014', `${key}: path hash 0x${hash.toUpperCase()} is not in the known-path dictionary`); continue; }
          const low = target.toLowerCase();
          const mustBeInside = ['mdl', 'mtls', 'propConfig', 'ycl', 'textures', 'havok'].includes(key);
          if (mustBeInside && !low.startsWith(`props/${folderName.toLowerCase()}/`)) {
            error('E011', `${key} resolves to ${target}, outside Props/${folderName}/`);
          }
        }
        if (row.name && row.name.toLowerCase() !== folderName.toLowerCase()) {
          error('E012', `AssetMap name "${row.name}" does not match folder "${folderName}"`);
        }
      }
    } catch (e) {
      error('E013', `AssetMap check failed: ${e.message}`);
    }
  }

  // Optional stock comparison
  if (options.stock) {
    if (!fs.existsSync(options.stock)) {
      error('E014', `stock folder not found: ${options.stock}`);
    } else {
      const stockFiles = scanFolder(options.stock);
      const stockCats = classify(stockFiles);
      result.links.stock = { folder: path.resolve(options.stock), counts: {} };
      const compare = (label, a, b) => {
        const missing = b.filter((x) => !a.includes(x));
        const extra = a.filter((x) => !b.includes(x));
        result.links.stock.counts[label] = { candidate: a.length, stock: b.length };
        if (missing.length) error('E015', `${label}: missing vs stock: ${missing.join(', ')}`);
        if (extra.length) warn('W015', `${label}: extra vs stock: ${extra.join(', ')}`);
      };
      compare('mcd', cats.mcd, stockCats.mcd);
      compare('mtls', cats.mtls, stockCats.mtls);
      compare('ycl', cats.ycl, stockCats.ycl);
      compare('propConfig', cats.propConfig, stockCats.propConfig);
      compare('textures', cats.textures, stockCats.textures);
      compare('havok', cats.havok, stockCats.havok);

      // rigid bodies: count/name delta is expected for artwork but must be reported
      try {
        const stockStrings = printableStrings(read(path.join(options.stock, stockCats.propConfig[0])));
        const stockBodies = stockStrings.filter((s) => /^RB_[A-Za-z0-9_]+$/.test(s)).sort();
        result.links.stock.rigidBodies = { candidate: result.links.rigidBodies.length, stock: stockBodies.length,
          added: result.links.rigidBodies.filter((x) => !stockBodies.includes(x)),
          removed: stockBodies.filter((x) => !result.links.rigidBodies.includes(x)) };
        if (result.links.rigidBodies.length !== stockBodies.length) {
          info(`rigid bodies ${stockBodies.length} -> ${result.links.rigidBodies.length}`);
        }
      } catch (_e) { /* stock PropConfig already reported by compare */ }

      // identical / changed file map
      const changed = [];
      for (const file of files) {
        if (!stockFiles.includes(file)) continue;
        const a = sha(read(path.join(dir, file)));
        const b = sha(read(path.join(options.stock, file)));
        if (a !== b) changed.push(file);
      }
      result.links.stock.changed = changed;
    }
  }

  result.counts = {
    files: files.length,
    mcd: cats.mcd.length,
    mtls: cats.mtls.length,
    ycl: cats.ycl.length,
    propConfig: cats.propConfig.length,
    textures: cats.textures.length,
    havok: cats.havok.length,
    materials: result.links.materials.length,
    rigidBodies: result.links.rigidBodies.length,
  };
  result.ok = result.errors.length === 0;
  return result;
}

function main(argv) {
  const [cmd, dir] = argv;
  const opt = (name) => {
    const i = argv.indexOf('--' + name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  if (cmd !== 'check' || !dir) throw new Error('usage: prop_package_check.js check <propFolder> [--stock <stockFolder>] [--asset-map <file>] [--prop-id <n>] [--known-paths <file>]');
  const result = inspectPackage(dir, {
    stock: opt('stock'),
    assetMap: opt('asset-map'),
    knownPaths: opt('known-paths'),
    propId: opt('prop-id'),
  });
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  return result.ok ? 0 : 1;
}

module.exports = { inspectPackage, resolvePropRow, classify, scanFolder, SCHEMA };

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(String(error && error.message ? error.message : error));
    process.exitCode = 2;
  }
}
