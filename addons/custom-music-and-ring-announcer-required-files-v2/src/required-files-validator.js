#!/usr/bin/env node
'use strict';

// Aurora Forge - required-files validator for the custom-music / ring-announcer
// required-files pack. Read-only: it never writes to the pack or the game.
//
// Contract under test (see SPEC.md):
//   * pack layout: custom_data_<category>.xml at the pack root and
//     sound/<package>.pck beside it;
//   * every XML is a <sounds> list whose ids match its package's WEM ids exactly;
//   * every package is a valid AKPK with contiguous sound ids in the category's
//     reserved band and block-aligned payloads;
//   * the loader contract: mods/manifest.json packageOrder names direct-child
//     Custom*.pck files under <game>/sound, each valid AKPK within the loader's
//     64 MiB package bound, and <game>/sound/music.pck carries the stock music
//     bank id 0x8FD5129D.
//
// CLI:
//   node src/required-files-validator.js --pack <dir> [--game <dir>] [--json]
// Exit codes: 0 valid, 1 findings with error severity, 2 usage error.

const fs = require('node:fs');
const path = require('node:path');

const { inspectAkpkFile } = require('../../../animation/tools/build-music-pck.js');

const SCHEMA = 'aurora-forge/required-files-report/v1';
const MUSIC_BANK_ID = 0x8fd5129d;
// The loader rejects packages larger than MaxFileBytes (max 64 MiB) before it
// registers them; this is a hard contract bound, not a preference.
const LOADER_MAX_PACKAGE_BYTES = 64 * 1024 * 1024;

// Category profile. The numbers are format facts measured from the pack and the
// Audio Studio slot catalogue; they are not content copied from the input.
const DEFAULT_CATEGORIES = [
  { key: 'music', xml: 'custom_data_Music.xml', packages: ['Custom_Music.pck'], base: 1080000000, rows: 2500, slotBase: 3000, label: 'musicId' },
  { key: 'ringAnnouncer', xml: 'custom_data_RA.xml', packages: ['Custom_RingAnnouncer_PS.pck'], base: 1095000000, rows: 35000, slotBase: 50500, label: 'RA_ID' },
  { key: 'belt', xml: 'custom_data_belts.xml', packages: ['Custom_RingAnnouncer_BS.pck'], base: 1097000000, rows: 6800, slotBase: 200, label: 'RA_ID' },
  { key: 'team', xml: 'custom_data_teams.xml', packages: ['Custom_RingAnnouncer_TS.pck'], base: 1098000000, rows: 800, slotBase: 9500, label: 'RA_ID' },
  { key: 'hometown', xml: 'custom_data_hometown.xml', packages: ['Custom_RingAnnouncer_HS.pck'], base: 1099000000, rows: 400, slotBase: 1000, label: 'RA_ID' },
  { key: 'voiceover', xml: 'custom_data_game_mode.xml', packages: ['Custom_VoiceOver.pck'], base: 1085000000, rows: 200, slotBase: 0, label: 'voiceoverId' },
  { key: 'sfx', xml: 'custom_data_sfx.xml', packages: ['Custom_SFX.pck'], base: 1090000000, rows: 500, slotBase: 0, label: 'sfxId' }
];

function walkFiles(root) {
  const out = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      if (entry.isSymbolicLink()) continue;
      out.push(...walkFiles(full));
    } else if (entry.isFile() && !entry.isSymbolicLink()) {
      out.push(full);
    }
  }
  return out;
}

function byDepth(a, b) {
  const da = a.split(path.sep).length;
  const db = b.split(path.sep).length;
  return da - db || a.localeCompare(b);
}

function duplicates(values) {
  const seen = new Set();
  const found = new Set();
  for (const value of values) {
    if (seen.has(value)) found.add(value);
    seen.add(value);
  }
  return [...found].sort((a, b) => a - b);
}

function analyzeXml(text, file) {
  const errors = [];
  const root = text.trim().startsWith('<sounds>') ? '<sounds>' : null;
  if (!root) errors.push('root element is not <sounds>');
  const rows = [];
  const tagRe = /<sound\b([^>]*?)\/>/g;
  let match;
  while ((match = tagRe.exec(text)) !== null) {
    const attrs = {};
    const attrRe = /([A-Za-z_][\w-]*)\s*=\s*"([^"]*)"/g;
    let attr;
    while ((attr = attrRe.exec(match[1])) !== null) attrs[attr[1].toLowerCase()] = attr[2];
    if (!/^\d+$/.test(attrs.id || '')) {
      errors.push(`sound row ${rows.length + 1} has no decimal id`);
      continue;
    }
    rows.push({ id: Number(attrs.id), name: attrs.name == null ? '' : attrs.name });
  }
  if (!rows.length) errors.push('no <sound> rows found');
  const ids = rows.map((row) => row.id);
  const dups = duplicates(ids);
  if (dups.length) errors.push(`${dups.length} duplicate sound id(s)`);
  return {
    file,
    root,
    rows,
    count: rows.length,
    ids,
    minId: ids.length ? Math.min(...ids) : null,
    maxId: ids.length ? Math.max(...ids) : null,
    duplicates: dups,
    errors
  };
}

function analyzePackage(filePath) {
  const inventory = inspectAkpkFile(filePath);
  const errors = inventory.errors.slice();
  const ids = inventory.sounds.map((entry) => entry.id);
  const dups = duplicates(ids);
  if (dups.length) errors.push(`${dups.length} duplicate sound id(s)`);
  const misaligned = inventory.sounds.filter((entry) => entry.blockSize && entry.offset % entry.blockSize !== 0);
  if (misaligned.length) errors.push(`${misaligned.length} payload(s) are not block-aligned`);

  let firstWem = null;
  if (inventory.sounds.length) {
    const entry = inventory.sounds[0];
    try {
      const fd = fs.openSync(filePath, 'r');
      try {
        const length = Math.min(entry.size, 16);
        const buffer = Buffer.alloc(length);
        fs.readSync(fd, buffer, 0, length, entry.offset);
        firstWem = {
          magic: buffer.toString('ascii', 0, 4),
          wave: buffer.toString('ascii', 8, 12),
          fmtTag: length >= 22 ? buffer.readUInt16LE(20) : null
        };
        if (firstWem.magic !== 'RIFF' || firstWem.wave !== 'WAVE') {
          errors.push('first sound payload is not a RIFF/WAVE WEM');
        }
      } finally {
        fs.closeSync(fd);
      }
    } catch (error) {
      errors.push(`could not read first payload: ${error.message}`);
    }
  }

  return {
    file: filePath,
    bytes: inventory.bytes,
    valid: inventory.valid && errors.length === 0,
    errors,
    header: inventory.header,
    languages: inventory.languages.map((language) => language.name),
    bankCount: inventory.tables.bank.count,
    bankIds: inventory.banks.map((bank) => bank.id),
    soundCount: inventory.tables.sound.count,
    entrySize: inventory.tables.sound.entrySize,
    ids,
    minId: ids.length ? Math.min(...ids) : null,
    maxId: ids.length ? Math.max(...ids) : null,
    duplicates: dups,
    firstWem
  };
}

function finding(severity, code, message, category) {
  return category ? { severity, code, message, category } : { severity, code, message };
}

function validatePack(root, options = {}) {
  const categories = options.categories || DEFAULT_CATEGORIES;
  const files = walkFiles(root);
  const findings = [];
  const reports = categories.map((category) => {
    const expectedMax = category.base + category.rows - 1;

    const xmlMatches = files
      .filter((file) => path.basename(file).toLowerCase() === category.xml.toLowerCase())
      .sort(byDepth);
    const xmlFile = xmlMatches[0] || null;
    if (!xmlFile) {
      findings.push(finding('error', 'xml-missing', `${category.xml} not found`, category.key));
    } else if (xmlMatches.length > 1) {
      findings.push(finding('warning', 'xml-duplicate', `${category.xml} found ${xmlMatches.length} times; using ${path.relative(root, xmlFile)}`, category.key));
    }

    let xml = null;
    if (xmlFile) {
      try {
        xml = analyzeXml(fs.readFileSync(xmlFile, 'utf8'), xmlFile);
        for (const message of xml.errors) findings.push(finding('error', 'xml-invalid', `${category.xml}: ${message}`, category.key));
        if (xml.count !== category.rows) {
          findings.push(finding('error', 'xml-row-count', `${category.xml}: ${xml.count} rows, expected ${category.rows}`, category.key));
        }
        if (xml.count && (xml.minId !== category.base || xml.maxId !== expectedMax)) {
          findings.push(finding('error', 'xml-id-range', `${category.xml}: ids ${xml.minId}..${xml.maxId}, expected ${category.base}..${expectedMax}`, category.key));
        }
      } catch (error) {
        findings.push(finding('error', 'xml-unreadable', `${category.xml}: ${error.message}`, category.key));
      }
    }

    const packages = category.packages.map((name) => {
      const matches = files
        .filter((file) => path.basename(file).toLowerCase() === name.toLowerCase())
        .sort(byDepth);
      const file = matches[0] || null;
      if (!file) {
        findings.push(finding('error', 'package-missing', `${name} not found`, category.key));
        return { name, missing: true };
      }
      if (matches.length > 1) {
        findings.push(finding('warning', 'package-duplicate', `${name} found ${matches.length} times; using ${path.relative(root, file)}`, category.key));
      }
      const pkg = analyzePackage(file);
      if (pkg.bytes > LOADER_MAX_PACKAGE_BYTES) {
        // Structural fact about the pack, not a defect: our loader refuses to
        // register packages over its 64 MiB bound, so this is a compatibility
        // warning here and a hard error in the game-contract check.
        findings.push(finding('warning', 'package-exceeds-loader-bound',
          `${name}: ${pkg.bytes} bytes exceeds the loader's ${LOADER_MAX_PACKAGE_BYTES} byte package bound`, category.key));
      }
      if (!pkg.valid) {
        findings.push(finding('error', 'package-invalid', `${name}: ${pkg.errors.join('; ')}`, category.key));
      }
      if (pkg.soundCount !== category.rows) {
        findings.push(finding('error', 'package-sound-count', `${name}: ${pkg.soundCount} sound entries, expected ${category.rows}`, category.key));
      }
      if (pkg.soundCount && (pkg.minId !== category.base || pkg.maxId !== expectedMax)) {
        findings.push(finding('error', 'package-id-range', `${name}: ids ${pkg.minId}..${pkg.maxId}, expected ${category.base}..${expectedMax}`, category.key));
      }
      return { name, path: path.relative(root, file), ...pkg };
    });

    if (xml && xml.count && packages.length && packages.every((pkg) => !pkg.missing)) {
      const xmlIds = new Set(xml.ids);
      for (const pkg of packages) {
        const pkgIds = new Set(pkg.ids);
        const missing = [...xmlIds].filter((id) => !pkgIds.has(id));
        const extra = [...pkgIds].filter((id) => !xmlIds.has(id));
        if (missing.length || extra.length) {
          findings.push(finding('error', 'xml-package-id-mismatch',
            `${category.xml} vs ${pkg.name}: ${missing.length} id(s) missing from the package, ${extra.length} unexpected`, category.key));
        }
      }
    }

    return {
      key: category.key,
      label: category.label,
      slotBase: category.slotBase,
      rows: category.rows,
      idRange: [category.base, expectedMax],
      xml: xmlFile ? path.relative(root, xmlFile) : null,
      packages: packages.map((pkg) => ({
        name: pkg.name,
        path: pkg.path,
        missing: Boolean(pkg.missing),
        bytes: pkg.bytes,
        valid: pkg.valid,
        soundCount: pkg.soundCount,
        minId: pkg.minId,
        maxId: pkg.maxId,
        firstWem: pkg.firstWem,
        errors: pkg.errors
      }))
    };
  });

  return {
    schema: SCHEMA,
    root,
    valid: !findings.some((item) => item.severity === 'error'),
    loaderCompatible: !findings.some((item) => item.code === 'package-exceeds-loader-bound'),
    findings,
    categories: reports
  };
}

function validateGame(gameDir, options = {}) {
  const findings = [];
  const soundDir = path.join(gameDir, 'sound');
  const manifestPath = path.join(gameDir, 'mods', 'manifest.json');

  let manifest = null;
  let manifestError = null;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    manifestError = error.message;
    findings.push(finding('error', 'manifest-missing', `mods/manifest.json: ${manifestError}`));
  }

  let musicCoverage = null;
  if (manifest) {
    if (manifest.version !== 1) findings.push(finding('error', 'manifest-version', `manifest version ${manifest.version} is not 1`));
    const order = Array.isArray(manifest.packageOrder) ? manifest.packageOrder : [];
    if (!order.length) findings.push(finding('error', 'manifest-package-order-empty', 'manifest packageOrder is empty'));
    for (const name of order) {
      if (typeof name !== 'string' || /[\\/]/.test(name) || name.includes(':')) {
        findings.push(finding('error', 'manifest-entry-unsafe', `packageOrder entry ${JSON.stringify(name)} is not a direct-child filename`));
        continue;
      }
      if (!/^custom.*\.pck$/i.test(name)) {
        findings.push(finding('error', 'manifest-entry-not-custom-pck', `packageOrder entry ${name} does not match Custom*.pck`));
        continue;
      }
      const file = path.join(soundDir, name);
      if (!fs.existsSync(file)) {
        findings.push(finding('error', 'manifest-package-missing', `packageOrder entry ${name} is not present under sound/`));
        continue;
      }
      const pkg = analyzePackage(file);
      if (pkg.bytes > LOADER_MAX_PACKAGE_BYTES) {
        findings.push(finding('error', 'package-too-large-for-loader',
          `${name}: ${pkg.bytes} bytes exceeds the loader's ${LOADER_MAX_PACKAGE_BYTES} byte package bound`));
      }
      if (!pkg.valid) {
        findings.push(finding('error', 'package-invalid', `${name}: ${pkg.errors.join('; ')}`));
      }
      if (/^custom_music(\.\d+)?\.pck$/i.test(name)) {
        musicCoverage = {
          package: name,
          soundCount: pkg.soundCount,
          minId: pkg.minId,
          maxId: pkg.maxId,
          coversSlotBand: pkg.minId != null && pkg.minId <= 1080000000 && pkg.maxId >= 1080002499
        };
      }
    }
  }

  let stock = null;
  const stockPath = path.join(soundDir, 'music.pck');
  if (!fs.existsSync(stockPath)) {
    findings.push(finding('error', 'stock-music-pck-missing', 'sound/music.pck (stock music package) is missing'));
  } else {
    stock = analyzePackage(stockPath);
    if (!stock.valid) findings.push(finding('error', 'stock-music-pck-invalid', `sound/music.pck: ${stock.errors.join('; ')}`));
    if (!stock.bankIds.includes(MUSIC_BANK_ID)) {
      findings.push(finding('error', 'stock-music-bank-id-missing',
        `sound/music.pck has no bank id 0x${MUSIC_BANK_ID.toString(16)} (found ${stock.bankIds.map((id) => `0x${id.toString(16)}`).join(', ') || 'none'})`));
    }
  }

  return {
    schema: SCHEMA,
    gameDir,
    valid: !findings.some((item) => item.severity === 'error'),
    findings,
    manifest: {
      path: manifestPath,
      present: manifest !== null,
      error: manifestError,
      version: manifest ? manifest.version : null,
      packageOrder: manifest && Array.isArray(manifest.packageOrder) ? manifest.packageOrder : [],
      cakOrder: manifest && Array.isArray(manifest.cakOrder) ? manifest.cakOrder : []
    },
    stockMusicPck: stock ? {
      path: path.relative(gameDir, stockPath),
      bytes: stock.bytes,
      valid: stock.valid,
      bankIds: stock.bankIds,
      hasMusicBankId: stock.bankIds.includes(MUSIC_BANK_ID)
    } : null,
    musicCoverage
  };
}

function formatHuman(report) {
  const lines = [];
  if (report.pack) {
    lines.push(`pack ${report.pack.root}: ${report.pack.valid ? 'VALID' : 'INVALID'} (${report.pack.findings.length} finding(s), loaderCompatible=${report.pack.loaderCompatible})`);
    for (const item of report.pack.findings) lines.push(`  [${item.severity}] ${item.code}: ${item.message}`);
    for (const category of report.pack.categories) {
      const pkg = category.packages.map((entry) => `${entry.name}=${entry.missing ? 'missing' : entry.soundCount}`).join(', ');
      lines.push(`  ${category.key}: rows=${category.rows} ids=${category.idRange[0]}..${category.idRange[1]} xml=${category.xml || 'missing'} packages=${pkg}`);
    }
  }
  if (report.game) {
    lines.push(`game ${report.game.gameDir}: ${report.game.valid ? 'VALID' : 'INVALID'} (${report.game.findings.length} finding(s))`);
    for (const item of report.game.findings) lines.push(`  [${item.severity}] ${item.code}: ${item.message}`);
    if (report.game.stockMusicPck) {
      lines.push(`  stock music.pck: bankIds=${report.game.stockMusicPck.bankIds.map((id) => `0x${id.toString(16)}`).join(', ') || 'none'} musicBankId=${report.game.stockMusicPck.hasMusicBankId}`);
    }
    if (report.game.musicCoverage) {
      lines.push(`  music coverage: ${report.game.musicCoverage.package} ids ${report.game.musicCoverage.minId}..${report.game.musicCoverage.maxId} (${report.game.musicCoverage.soundCount} entries)`);
    }
  }
  return lines.join('\n');
}

function parseArgs(argv) {
  const options = { pack: null, game: null, json: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--pack') options.pack = argv[++index];
    else if (arg === '--game') options.game = argv[++index];
    else if (arg === '--json') options.json = true;
    else throw new Error(`unknown argument ${arg}`);
  }
  if (!options.pack && !options.game) throw new Error('--pack <dir> or --game <dir> is required');
  return options;
}

function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const report = { schema: SCHEMA, pack: null, game: null };
  if (options.pack) {
    if (!fs.existsSync(options.pack)) {
      console.error(`pack directory not found: ${options.pack}`);
      return 2;
    }
    report.pack = validatePack(options.pack);
  }
  if (options.game) {
    if (!fs.existsSync(options.game)) {
      console.error(`game directory not found: ${options.game}`);
      return 2;
    }
    report.game = validateGame(options.game);
  }
  console.log(options.json ? JSON.stringify(report, null, 2) : formatHuman(report));
  const valid = (!report.pack || report.pack.valid) && (!report.game || report.game.valid);
  return valid ? 0 : 1;
}

module.exports = {
  SCHEMA,
  DEFAULT_CATEGORIES,
  MUSIC_BANK_ID,
  LOADER_MAX_PACKAGE_BYTES,
  analyzeXml,
  analyzePackage,
  validatePack,
  validateGame
};

if (require.main === module) {
  process.exit(main());
}
