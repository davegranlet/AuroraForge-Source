#!/usr/bin/env node
'use strict';
// Aurora Forge — render preview validator.
//
// Render previews are content, not code: the capability Aurora needs is the
// naming/placement contract and a checker for it, not a copy of anyone's
// images. This tool validates a preview folder (or a CAK payload root) against
// the contract measured from the stock game trees:
//
//   UI/Assets/Roster/TypeA/<stem>.dds
//     bound by Roster/CharProfileTable.jsfb -> profile -> Attires field 6
//     render_hash = FNV-1a64(lowercase "ui/assets/roster/typea/<stem>.tex")
//
//   UI/Assets/Textures/referee_select/<male|female>/referee_<id>_<kit>.dds
//     bound by Roster/RefereeSelect.jsfb rows, preview path hash in field 7
//     (male) or field 8 (female)
//
// The .dds file is the source; the hash names the .tex archive path the bake
// produces. The validator never writes and never copies an image.
//
// Read-only. Reuses the existing format modules; adds no parser.

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..', '..');
const dds = require(path.join(root, 'animation', 'tools', 'aurora-formats', 'dds-meta'));
const { fnv1a64Utf8 } = require(path.join(root, 'animation', 'tools', 'csa-2k26-id'));
const { profiles, readProfileAttires } = require(path.join(root, 'animation', 'tools', 'append-2k26-profile-attire'));
const lib = require(path.join(root, 'animation', 'tools', 'jsfb-append-lib'));

const SCHEMA = 'aurora-forge/render-preview-check/v1';

// Legacy FourCC block sizes (bytes per 4x4 block). DX10 formats are looked up
// by DXGI value. Uncompressed formats are not block-compressed and are not
// part of the observed contract; they are reported as unsupported rather than
// silently accepted.
const LEGACY_BLOCK = new Map([
  ['DXT1', 8], ['DXT2', 16], ['DXT3', 16], ['DXT4', 16], ['DXT5', 16],
  ['ATI1', 8], ['BC4U', 8], ['BC4S', 8], ['BC4 ', 8],
  ['ATI2', 16], ['BC5U', 16], ['BC5S', 16], ['BC5 ', 16],
]);
const DXGI_BLOCK = new Map([
  [70, 8], [71, 8], [72, 8], [73, 16], [74, 16], [75, 16],
  [76, 16], [77, 16], [78, 16], [79, 8], [80, 8], [81, 8],
  [82, 16], [83, 16], [84, 16], [94, 16], [95, 16], [96, 16],
  [97, 16], [98, 16], [99, 16],
]);

const TYPEA_ROOT = 'UI/Assets/Roster/TypeA';
const REFEREE_ROOT = 'UI/Assets/Textures/referee_select';
const SPECIAL_TYPEA_STEMS = new Set([
  'placeholder', 'mysteryopponent_men_01', 'mysteryopponent_women_01',
  'broken_dummy_a_man', 'broken_dummy_a_woman',
]);

function walk(dir) {
  const out = [];
  const visit = (current, prefix) => {
    let entries = [];
    try { entries = fs.readdirSync(current, { withFileTypes: true }); } catch (_e) { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) visit(full, rel);
      else if (entry.isFile()) out.push({ rel, full });
    }
  };
  visit(dir, '');
  return out;
}

function sha256(file) {
  return require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function expectedPixels(info) {
  const block = info.fourCC === 'DX10' ? DXGI_BLOCK.get(info.dxgiFormat) : LEGACY_BLOCK.get(info.fourCC);
  if (!block) return null;
  let total = 0;
  let w = info.width;
  let h = info.height;
  for (let i = 0; i < info.mipCount; i += 1) {
    total += Math.ceil(w / 4) * Math.ceil(h / 4) * block;
    w = Math.max(1, Math.floor(w / 2));
    h = Math.max(1, Math.floor(h / 2));
  }
  return total;
}

function inspectDds(file) {
  const result = { file, ok: false, info: null, problem: null, payloadExpected: null, payloadActual: null };
  let bytes;
  try { bytes = fs.readFileSync(file); } catch (e) { result.problem = `unreadable: ${e.message}`; return result; }
  try { result.info = dds.inspect(bytes); } catch (e) { result.problem = e.message; return result; }
  result.payloadActual = bytes.length - result.info.dataOffset;
  result.payloadExpected = expectedPixels(result.info);
  if (result.payloadExpected === null) {
    result.problem = `unsupported DDS format ${result.info.fourCC}/${result.info.dxgiFormat}`;
  } else if (result.payloadActual !== result.payloadExpected) {
    result.problem = `payload ${result.payloadActual} != expected ${result.payloadExpected}`;
  } else {
    result.ok = true;
  }
  return result;
}

function typeAStemKind(stem) {
  const lower = stem.toLowerCase();
  if (SPECIAL_TYPEA_STEMS.has(lower)) return { kind: 'special', id: null, name: stem };
  const match = /^(\d+)[_-](.+)$/.exec(stem);
  if (!match) return { kind: 'invalid', id: null, name: null, idDigits: 0 };
  return { kind: 'standard', id: Number(match[1]), name: match[2], idDigits: match[1].length };
}

function refereeKind(stem) {
  const match = /^referee_(\d+)_(\d{3})$/.exec(stem);
  if (!match) return null;
  return { id: Number(match[1]), kit: match[2] };
}

function typeAHash(stem) {
  return fnv1a64Utf8(`ui/assets/roster/typea/${stem.toLowerCase()}.tex`).toString();
}

function refereeHash(sex, id, kit) {
  return fnv1a64Utf8(`ui/assets/textures/referee_select/${sex}/referee_${id}_${kit}.tex`).toString();
}

function readProfileRenderHashes(profileFile) {
  const buf = fs.readFileSync(profileFile);
  const rows = [];
  for (const profile of profiles(buf)) {
    for (const attire of readProfileAttires(buf, profile.id)) {
      rows.push({ wrestlerId: profile.id, renderHash: attire.renderHash });
    }
  }
  return rows;
}

function readRefereeHashes(refereeFile) {
  const buf = fs.readFileSync(refereeFile);
  const { root } = lib.readHeader(buf, null);
  const rootTable = lib.tableAt(buf, root);
  if (!rootTable) throw new Error('RefereeSelect root is not a table');
  const vectorField = rootTable.fields.find((field) => field.field === 0);
  if (!vectorField) throw new Error('RefereeSelect root has no field 0 vector');
  const vector = lib.readVector(buf, vectorField.at + buf.readUInt32LE(vectorField.at));
  const hashes = [];
  for (const table of vector.tables) {
    if (table === null) continue;
    const resolved = lib.tableAt(buf, table);
    if (!resolved) continue;
    for (const field of resolved.fields) {
      if (field.size < 8) continue;
      const value = buf.readBigUInt64LE(field.at).toString();
      // Only fields 7 and 8 are preview path hashes in the measured schema.
      if (field.field === 7 || field.field === 8) hashes.push({ field: field.field, hash: value });
    }
  }
  return hashes;
}

function inspectPreviewFolder(dir, options = {}) {
  const folder = path.resolve(dir);
  const result = {
    schema: SCHEMA,
    folder,
    ok: false,
    errors: [],
    warnings: [],
    info: [],
    files: { typeA: [], referee: [] },
    variants: [],
    binding: null,
    stock: null,
  };
  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
    result.errors.push({ code: 'E000', message: `not a directory: ${folder}` });
    return result;
  }

  const entries = walk(folder);
  const ddsFiles = entries.filter((entry) => entry.rel.toLowerCase().endsWith('.dds'));
  if (ddsFiles.length === 0) result.errors.push({ code: 'E001', message: 'no .dds files found' });

  const variantMap = new Map();
  for (const entry of ddsFiles) {
    const rel = entry.rel.replaceAll('\\', '/');
    const lower = rel.toLowerCase();
    let family = null;
    if (lower.startsWith(`${TYPEA_ROOT.toLowerCase()}/`)) family = 'typeA';
    else if (lower.startsWith(`${REFEREE_ROOT.toLowerCase()}/`)) family = 'referee';
    else {
      result.errors.push({ code: 'E001', message: `${rel}: outside ${TYPEA_ROOT}/ or ${REFEREE_ROOT}/` });
      continue;
    }

    const parts = rel.split('/');
    const name = parts[parts.length - 1];
    const stem = name.replace(/\.dds$/i, '');
    const inspection = inspectDds(entry.full);
    if (!inspection.ok) {
      result.errors.push({ code: 'E004', message: `${rel}: ${inspection.problem}` });
    }

    const record = { rel, full: entry.full, bytes: fs.statSync(entry.full).size, stem, dds: inspection };
    if (family === 'typeA') {
      const kind = typeAStemKind(stem);
      if (kind.kind === 'invalid') {
        result.errors.push({ code: 'E002', message: `${rel}: stem is not <id>_<NAME>, <id>-<NAME> or a known special stem` });
      } else if (kind.kind === 'standard' && !Number.isInteger(kind.id)) {
        result.errors.push({ code: 'E002', message: `${rel}: character id is not an integer` });
      } else if (kind.kind === 'standard' && kind.idDigits < 4) {
        result.warnings.push({ code: 'W001', message: `${rel}: character id has fewer than 4 digits` });
      }
      record.kind = kind;
      record.hash = typeAHash(stem);
      result.files.typeA.push(record);
    } else {
      const sex = parts.length >= 2 ? parts[parts.length - 2].toLowerCase() : '';
      if (sex !== 'male' && sex !== 'female') {
        result.errors.push({ code: 'E003', message: `${rel}: referee preview must be under male/ or female/` });
      }
      const kind = refereeKind(stem);
      if (!kind) {
        result.errors.push({ code: 'E003', message: `${rel}: referee stem is not referee_<id>_<kit>.dds` });
      } else {
        record.hash = refereeHash(sex, kind.id, kind.kit);
      }
      record.kind = kind;
      record.sex = sex;
      result.files.referee.push(record);
    }

    if (inspection.info) {
      const info = inspection.info;
      const key = [info.fourCC, info.dxgiName ?? '-', info.width, info.height, info.depth, info.mipCount, info.mipmapsDeclared ? 1 : 0].join('|');
      if (!variantMap.has(key)) {
        variantMap.set(key, { fourCC: info.fourCC, dxgiName: info.dxgiName, width: info.width, height: info.height, depth: info.depth, mipCount: info.mipCount, mipmapsDeclared: info.mipmapsDeclared, count: 0, bytes: 0 });
      }
      const variant = variantMap.get(key);
      variant.count += 1;
      variant.bytes += record.bytes;
      if (info.fourCC === 'DX10') result.warnings.push({ code: 'W003', message: `${rel}: DX10 header (stock previews use a legacy FourCC)` });
      // Block-compressed formats pad the final 4x4 block; the stock set uses
      // multiples of four (1024, 1536). A non-multiple is still decodable but
      // is unusual for this slot, so report it without failing.
      const isBlock = LEGACY_BLOCK.has(info.fourCC) || (info.fourCC === 'DX10' && DXGI_BLOCK.has(info.dxgiFormat));
      if (isBlock && (info.width % 4 !== 0 || info.height % 4 !== 0)) {
        result.warnings.push({ code: 'W002', message: `${rel}: ${info.width}x${info.height} is not a multiple of four` });
      }
    }
  }
  result.variants = [...variantMap.values()].sort((a, b) => b.count - a.count);

  // Optional binding checks.
  if (options.profiles || options.referees) {
    const binding = { typeA: null, referee: null };
    if (options.profiles) {
      const rows = readProfileRenderHashes(options.profiles);
      const hashes = new Map();
      for (const row of rows) if (row.renderHash !== '0') hashes.set(row.renderHash, row.wrestlerId);
      const bound = result.files.typeA.filter((record) => hashes.has(record.hash));
      const unbound = result.files.typeA.filter((record) => !hashes.has(record.hash));
      for (const record of unbound) result.warnings.push({ code: 'W004', message: `${record.rel}: render_hash not present in CharProfileTable` });
      binding.typeA = {
        table: path.resolve(options.profiles),
        rows: rows.length,
        boundFiles: bound.length,
        unboundFiles: unbound.length,
        boundStems: bound.map((record) => record.stem),
        unboundStems: unbound.map((record) => record.stem),
      };
    }
    if (options.referees) {
      const entries2 = readRefereeHashes(options.referees);
      const hashes = new Set(entries2.map((entry) => entry.hash));
      const bound = result.files.referee.filter((record) => record.hash && hashes.has(record.hash));
      const unbound = result.files.referee.filter((record) => !record.hash || !hashes.has(record.hash));
      for (const record of unbound) result.warnings.push({ code: 'W005', message: `${record.rel}: preview hash not present in RefereeSelect` });
      binding.referee = {
        table: path.resolve(options.referees),
        rows: entries2.length,
        boundFiles: bound.length,
        unboundFiles: unbound.length,
        bound: bound.map((record) => record.rel),
        unbound: unbound.map((record) => record.rel),
      };
    }
    result.binding = binding;
  }

  // Optional stock comparison (same relative path, hash equality).
  if (options.stock) {
    const stockRoot = path.resolve(options.stock);
    const stockFiles = new Map(walk(stockRoot).map((entry) => [entry.rel.replaceAll('\\', '/'), entry.full]));
    const identical = [];
    const different = [];
    const missingInStock = [];
    for (const record of [...result.files.typeA, ...result.files.referee]) {
      const stockFile = stockFiles.get(record.rel);
      if (!stockFile) { missingInStock.push(record.rel); continue; }
      if (sha256(record.full) === sha256(stockFile)) identical.push(record.rel);
      else different.push(record.rel);
    }
    const stockOnly = [...stockFiles.keys()].filter((rel) => {
      const lower = rel.toLowerCase();
      return (lower.startsWith(`${TYPEA_ROOT.toLowerCase()}/`) || lower.startsWith(`${REFEREE_ROOT.toLowerCase()}/`))
        && ![...result.files.typeA, ...result.files.referee].some((record) => record.rel === rel);
    });
    result.stock = { root: stockRoot, identical, different, missingInStock, stockOnly };
  }

  result.ok = result.errors.length === 0;
  result.info.push(`${result.files.typeA.length} TypeA preview(s), ${result.files.referee.length} referee preview(s), ${result.errors.length} error(s), ${result.warnings.length} warning(s)`);
  return result;
}

function formatText(result) {
  const lines = [`render-preview-check: ${result.folder}`, ...result.info.map((line) => `  ${line}`)];
  for (const variant of result.variants) {
    lines.push(`  variant ${variant.count}x ${variant.width}x${variant.height} mips=${variant.mipCount} ${variant.fourCC}/${variant.dxgiName ?? '-'}`);
  }
  for (const error of result.errors) lines.push(`  ERROR ${error.code}: ${error.message}`);
  for (const warning of result.warnings) lines.push(`  WARN  ${warning.code}: ${warning.message}`);
  if (result.binding) {
    if (result.binding.typeA) lines.push(`  binding TypeA: ${result.binding.typeA.boundFiles} bound, ${result.binding.typeA.unboundFiles} unbound`);
    if (result.binding.referee) lines.push(`  binding referee: ${result.binding.referee.boundFiles} bound, ${result.binding.referee.unboundFiles} unbound`);
  }
  if (result.stock) lines.push(`  stock: ${result.stock.identical.length} identical, ${result.stock.different.length} different, ${result.stock.missingInStock.length} missing in stock, ${result.stock.stockOnly.length} stock-only`);
  lines.push(result.ok ? '  OK' : '  FAILED');
  return lines.join('\n');
}

function main(argv) {
  const [command, folder] = argv;
  if (command !== 'check' || !folder) {
    console.log('usage: render-preview-check.js check <folder> [--stock <dir>] [--profiles <CharProfileTable.jsfb>] [--referees <RefereeSelect.jsfb>] [--json]');
    return 2;
  }
  const options = {};
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === '--stock') options.stock = argv[++i];
    else if (argv[i] === '--profiles') options.profiles = argv[++i];
    else if (argv[i] === '--referees') options.referees = argv[++i];
    else if (argv[i] === '--json') options.json = true;
  }
  const result = inspectPreviewFolder(folder, options);
  console.log(options.json ? JSON.stringify(result, null, 2) : formatText(result));
  return result.ok ? 0 : 1;
}

module.exports = {
  SCHEMA,
  TYPEA_ROOT,
  REFEREE_ROOT,
  SPECIAL_TYPEA_STEMS,
  inspectPreviewFolder,
  inspectDds,
  typeAStemKind,
  refereeKind,
  typeAHash,
  refereeHash,
  expectedPixels,
  readProfileRenderHashes,
  readRefereeHashes,
};

if (require.main === module) process.exit(main(process.argv.slice(2)));
