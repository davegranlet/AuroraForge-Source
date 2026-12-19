#!/usr/bin/env node
'use strict';

// Aurora Forge - CLI for the audio slot registry validator.
//
//   node src/validate-audio-slots.js --input <dir> [--pck-tool <path>] [--json] [--out <file>]
//
// <dir> is the folder that directly contains the `custom_data_<category>.xml`
// files and the `sound/` subfolder. When --input is omitted, the CLI resolves
// AURORA_ADDONS_INPUT + the item folder name.
//
// The package reader is the repo's own AKPK inspector
// (animation/tools/build-music-pck.js). It is loaded by relative path so no
// machine path is baked into this file.
//
// Exit codes: 0 valid, 1 findings with error severity, 2 usage error.

const fs = require('node:fs');
const path = require('node:path');

const { CATEGORY_SPECS, validateSlotRegistry, formatHumanReport } = require('./audio-slot-registry');

const DEFAULT_ITEM_FOLDER = path.join('AudioSlotsFiles_TeamBeltHometownSFXEtc', 'AudioSlotsFiles_TeamBeltHometownSFXEtc');
const DEFAULT_PCK_TOOL = path.resolve(__dirname, '..', '..', '..', 'animation', 'tools', 'build-music-pck.js');

function parseArgs(argv) {
  const options = { input: null, pckTool: DEFAULT_PCK_TOOL, categories: null, json: false, out: null, skipPackages: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--input') options.input = argv[++index];
    else if (arg === '--pck-tool') options.pckTool = argv[++index];
    else if (arg === '--categories') options.categories = argv[++index];
    else if (arg === '--out') options.out = argv[++index];
    else if (arg === '--json') options.json = true;
    else if (arg === '--skip-packages') options.skipPackages = true;
    else throw new Error(`unknown argument ${arg}`);
  }
  return options;
}

function resolveInput(explicit) {
  if (explicit) {
    const resolved = path.resolve(explicit);
    if (!fs.existsSync(resolved)) throw new Error(`input folder not found: ${resolved}`);
    return resolved;
  }
  const root = process.env.AURORA_ADDONS_INPUT;
  if (!root) throw new Error('set AURORA_ADDONS_INPUT or pass --input <dir>');
  const candidates = [
    path.join(root, DEFAULT_ITEM_FOLDER),
    path.join(root, 'AudioSlotsFiles_TeamBeltHometownSFXEtc')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`input folder not found under ${root}`);
}

function loadPackageInspector(toolPath) {
  const resolved = path.resolve(toolPath);
  if (!fs.existsSync(resolved)) throw new Error(`package inspector not found: ${resolved}`);
  const tool = require(resolved);
  if (typeof tool.inspectAkpkFile !== 'function') throw new Error(`package inspector has no inspectAkpkFile: ${resolved}`);
  return tool;
}

function readRegistries(input, categories) {
  const xml = {};
  for (const category of categories) {
    const file = path.join(input, category.file);
    if (!fs.existsSync(file)) {
      xml[category.key] = { file: category.file, text: null };
      continue;
    }
    xml[category.key] = { file: category.file, text: fs.readFileSync(file, 'utf8') };
  }
  return xml;
}

function readPackages(input, inspector) {
  const packages = {};
  const soundDir = path.join(input, 'sound');
  if (!fs.existsSync(soundDir)) return packages;
  for (const name of fs.readdirSync(soundDir).filter((entry) => entry.toLowerCase().endsWith('.pck')).sort()) {
    const file = path.join(soundDir, name);
    try {
      const inventory = inspector.inspectAkpkFile(file);
      packages[name] = {
        file: name,
        valid: Boolean(inventory.valid),
        errors: Array.isArray(inventory.errors) ? inventory.errors.slice() : [],
        soundIds: Array.isArray(inventory.sounds) ? inventory.sounds.map((entry) => entry.id) : []
      };
    } catch (error) {
      packages[name] = { file: name, valid: false, errors: [error.message], soundIds: [] };
    }
  }
  return packages;
}

function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  let input;
  try {
    input = resolveInput(options.input);
  } catch (error) {
    console.error(error.message);
    return 2;
  }

  let inspector = null;
  if (!options.skipPackages) {
    try {
      inspector = loadPackageInspector(options.pckTool);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
  }

  let categories = CATEGORY_SPECS;
  if (options.categories) {
    const categoryFile = path.resolve(options.categories);
    if (!fs.existsSync(categoryFile)) {
      console.error(`category file not found: ${categoryFile}`);
      return 2;
    }
    try {
      categories = JSON.parse(fs.readFileSync(categoryFile, 'utf8'));
    } catch (error) {
      console.error(`category file is not valid JSON: ${error.message}`);
      return 2;
    }
    if (!Array.isArray(categories) || !categories.length) {
      console.error('category file must be a non-empty JSON array');
      return 2;
    }
  }

  const xml = readRegistries(input, categories);
  const packages = inspector ? readPackages(input, inspector) : {};
  const report = validateSlotRegistry({ categories, xml, packages, root: input });
  const text = options.json ? JSON.stringify(report, null, 2) : formatHumanReport(report);
  if (options.out) {
    fs.mkdirSync(path.dirname(path.resolve(options.out)), { recursive: true });
    fs.writeFileSync(options.out, `${text}\n`, 'utf8');
  }
  console.log(text);
  return report.valid ? 0 : 1;
}

module.exports = { parseArgs, resolveInput, readRegistries, readPackages, main };

if (require.main === module) {
  process.exit(main());
}
