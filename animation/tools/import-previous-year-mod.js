'use strict';

// Import a mod authored for an earlier game year into WWE 2K26.
//
// v1 works from an extracted tree (author-supplied BakeMe folder, or a tree obtained
// another way). Decoding an FDIR 9.3 catalog is tracked separately in
// docs/private/aug26/3SERIES-IMPORTER-2026-11-09.md; until that lands, prior-year CAKs
// must be unpacked by other means before they reach this tool.
//
// The value here is the classification: what carries unchanged, what needs a mapping
// we have, and what must be refused rather than guessed.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const CLASSES = [
  { id: 'entitlement', label: 'Entitlement data', extensions: [], carry: false,
    reason: 'HideCtrlData entitlement data is never baked, redistributed or signed. Left out of every import.',
    matches: (relative) => /(?:^|\/)hidectrldata\.hidelink\.jsfb$/i.test(relative) },
  { id: 'motion', label: 'Animation / motion', extensions: ['.clips', '.adefs', '.anim', '.ycl'], carry: false,
    reason: 'Motion needs a per-year decoder; only 2K19 is implemented. Refused rather than guessed.' },
  { id: 'table', label: 'Data table', extensions: ['.jsfb'], carry: true, verify: true,
    reason: 'Table schemas change between years. Carried, but the game may ignore rows whose schema moved.' },
  { id: 'database', label: 'SDB database', extensions: ['.sdb'], carry: true, verify: true,
    reason: 'The SDB container is year-versioned and encrypted at the game layer. Carried as data only.' },
  { id: 'model', label: 'Model / material', extensions: ['.mcd', '.mtls', '.mtrl', '.hkt', '.bin'], carry: true },
  { id: 'texture', label: 'Texture', extensions: ['.dds', '.tex', '.tbn'], carry: true },
  { id: 'audio', label: 'Audio', extensions: ['.wem', '.bnk', '.pck'], carry: true, verify: true,
    reason: 'Audio event ids are year-specific. Carried, but the bank may not resolve without a mapping.' },
  { id: 'other', label: 'Other', extensions: [], carry: true }
];

function classOf(file) {
  const value = String(file || '');
  const matched = CLASSES.find((entry) => (entry.matches ? entry.matches(value) : false))
    || CLASSES.find((entry) => entry.extensions.includes(path.extname(value).toLowerCase()));
  return matched || CLASSES[CLASSES.length - 1];
}

function walk(root) {
  const out = [];
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) { visit(full); continue; }
      if (!entry.isFile()) continue;
      out.push(full);
    }
  };
  visit(root);
  return out;
}

// Classify a tree without touching it. Pure apart from reading file names/sizes.
function classifyTree(sourceRoot, options = {}) {
  const root = path.resolve(sourceRoot);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error('Choose a readable source folder first.');
  const allowMotion = options.allowMotion === true;
  const files = walk(root).map((full) => {
    const relative = path.relative(root, full).split(path.sep).join('/');
    const entry = classOf(relative);
    const used = entry.carry || (entry.id === 'motion' && allowMotion);
    return {
      relative,
      bytes: fs.statSync(full).size,
      class: entry.id,
      label: entry.label,
      carry: used,
      reason: used ? (entry.reason || '') : entry.reason
    };
  });

  const byClass = {};
  for (const file of files) {
    const bucket = byClass[file.class] || (byClass[file.class] = { count: 0, bytes: 0, carried: 0, refused: 0 });
    bucket.count += 1;
    bucket.bytes += file.bytes;
    if (file.carry) bucket.carried += 1; else bucket.refused += 1;
  }

  return {
    sourceRoot: root,
    allowMotion,
    files,
    byClass,
    carried: files.filter((f) => f.carry).length,
    refused: files.filter((f) => !f.carry).length,
    needsVerification: files.filter((f) => f.carry && classOf(f.relative).verify).length
  };
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

// Our own bundled CakeTool reads every cake generation up to 9.3, including the FDIR
// 9.3 variant the JavaScript reader cannot decode. Extraction must run WITH texture
// conversion: a raw .tex dump is still an encrypted payload, not a TEX! container, so
// baking it straight back produces an archive full of garbage textures.
function unpackCak(cakPath, outDir, options = {}) {
  const cp = require('node:child_process');
  const tool = options.ftribPath || path.join(options.appRoot || 'C:/nt100-codebasemain/umbrella-app', 'app', 'tools', 'cak-v93', 'FTribTool.exe');
  if (!fs.existsSync(tool)) throw new Error(`FTribTool was not found at ${tool}; it ships with the app under app/tools/cak-v93.`);
  if (!fs.existsSync(cakPath)) throw new Error(`CAK not found: ${cakPath}`);
  const args = ['unpack-cak', '-i', path.resolve(cakPath), '-o', outDir];
  if (options.rawTextures === true) args.push('--no-convert-dds');
  const result = cp.spawnSync(tool, args, {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024
  });
  if (result.status !== 0) {
    throw new Error(`FTribTool could not unpack ${path.basename(cakPath)}: ${(result.stderr || result.stdout || '').trim().split(/\r?\n/).slice(-3).join(' ')}`);
  }
  if (!fs.existsSync(outDir)) throw new Error('FTribTool reported success but wrote no output folder.');
  return outDir;
}

// Import from either an extracted tree or a .cak of any supported generation.
function importAny(sourcePath, outputPath, options = {}) {
  const source = path.resolve(sourcePath);
  if (fs.statSync(source).isFile()) {
    if (path.extname(source).toLowerCase() !== '.cak') throw new Error('A file source must be a .cak archive.');
    const staging = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'aurora-unpack-'));
    try {
      unpackCak(source, staging, options);
      const result = importTree(staging, outputPath, options);
      return { ...result, sourceType: 'cak', sourcePath: source };
    } finally {
      fs.rmSync(staging, { recursive: true, force: true });
    }
  }
  const result = importTree(source, outputPath, options);
  return { ...result, sourceType: 'folder', sourcePath: source };
}

// Build a 2K26 CAK from the carried subset. Refused files are left out of the staging
// tree, never deleted from the source.
function importTree(sourceRoot, outputPath, options = {}) {
  const plan = classifyTree(sourceRoot, options);
  const out = path.resolve(outputPath);
  if (path.extname(out).toLowerCase() !== '.cak') throw new Error('The output filename must end in .cak.');
  if (out.startsWith(plan.sourceRoot + path.sep)) throw new Error('Write the imported CAK outside the source folder.');

  const staging = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'aurora-import-'));
  try {
    for (const file of plan.files) {
      if (!file.carry) continue;
      const target = path.join(staging, file.relative);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(plan.sourceRoot, file.relative), target);
    }
    const repackager = require(path.join(options.foundryRoot || 'C:/nt100-codebasemain/cak-foundry/electron', 'archive-repackager.js'));
    const built = repackager.buildCak(staging, out, options.buildOptions || {});
    return {
      output: out,
      bytes: built.bytes,
      sha256: sha256(out),
      entries: built.fileCount,
      folders: built.folderCount,
      verified: built.verified === true && built.payloadVerified === true,
      plan,
      warnings: built.warnings || []
    };
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

// Collect every .cak in a folder, optionally including subfolders.
function discoverCaks(sourceDir, options = {}) {
  const root = path.resolve(sourceDir);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error('Choose a readable folder of .cak archives first.');
  const found = [];
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) { if (options.recursive) visit(full); continue; }
      if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.cak') found.push(full);
    }
  };
  visit(root);
  return found.sort();
}

// Import every CAK in a folder. One bad archive must not stop the batch: it is
// recorded as `failed` and the next one runs.
function importBatch(sourceDir, outputDir, options = {}) {
  const caks = options.caks || discoverCaks(sourceDir, options);
  const outRoot = path.resolve(outputDir);
  fs.mkdirSync(outRoot, { recursive: true });
  const importer = options.importer || importAny;
  const results = [];

  for (const cak of caks) {
    const name = path.basename(cak);
    const target = path.join(outRoot, name);
    if (fs.existsSync(target) && options.force !== true) {
      results.push({ source: cak, output: target, status: 'skipped', reason: 'output already exists (use --force to overwrite)' });
      continue;
    }
    try {
      const run = importer(cak, target, options);
      results.push({
        source: cak,
        output: target,
        status: 'imported',
        bytes: run.bytes,
        sha256: run.sha256,
        carried: run.plan.carried,
        refused: run.plan.refused,
        verified: run.verified,
        warnings: run.warnings || []
      });
    } catch (error) {
      results.push({ source: cak, output: target, status: 'failed', error: String(error.message || error) });
    }
  }

  const count = (status) => results.filter((r) => r.status === status).length;
  return {
    batch: true,
    sourceDir: path.resolve(sourceDir),
    outDir: outRoot,
    total: caks.length,
    imported: count('imported'),
    skipped: count('skipped'),
    failed: count('failed'),
    results
  };
}

// Classify without producing a CAK. Unpacks a .cak into a temporary tree first.
function classifyAny(sourcePath, options = {}) {
  const source = path.resolve(sourcePath);
  if (fs.statSync(source).isFile()) {
    if (path.extname(source).toLowerCase() !== '.cak') throw new Error('A file source must be a .cak archive.');
    const staging = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'aurora-unpack-'));
    try {
      unpackCak(source, staging, options);
      return { ...classifyTree(staging, options), sourceType: 'cak', sourcePath: source };
    } finally {
      fs.rmSync(staging, { recursive: true, force: true });
    }
  }
  return { ...classifyTree(source, options), sourceType: 'folder', sourcePath: source };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const source = arg('--source');
  const batch = arg('--batch');
  const output = arg('--out');
  const allowMotion = args.includes('--allow-motion');
  const reportPath = arg('--report');

  if (!source && !batch) {
    console.error('usage:');
    console.error('  node import-previous-year-mod.js --source <folder|file.cak> --out <file.cak> [--allow-motion] [--report r.json]');
    console.error('  node import-previous-year-mod.js --batch <folder-of-caks> --out <output-folder> [--recursive] [--force] [--allow-motion] [--report r.json]');
    process.exit(2);
  }

  try {
    if (batch) {
      if (!output) throw new Error('--batch needs --out <output-folder>.');
      const report = importBatch(batch, output, {
        recursive: args.includes('--recursive'),
        force: args.includes('--force'),
        allowMotion
      });
      if (reportPath) fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
      for (const row of report.results) {
        const name = path.basename(row.source);
        if (row.status === 'imported') {
          console.log(`imported  ${name}  ${row.bytes} bytes  carried ${row.carried}  refused ${row.refused}${row.verified ? '' : '  UNVERIFIED'}`);
        } else if (row.status === 'skipped') {
          console.log(`skipped   ${name}  ${row.reason}`);
        } else {
          console.log(`FAILED    ${name}  ${row.error}`);
        }
      }
      console.log(`\ntotal ${report.total}  imported ${report.imported}  skipped ${report.skipped}  failed ${report.failed}`);
      process.exit(report.failed ? 1 : 0);
    }

    if (!output) {
      const plan = classifyAny(source, { allowMotion });
      console.log(JSON.stringify({ plan: { carried: plan.carried, refused: plan.refused, byClass: plan.byClass } }, null, 2));
      process.exit(0);
    }
    const result = importAny(source, output, { allowMotion });
    if (reportPath) fs.writeFileSync(reportPath, JSON.stringify(result, null, 2) + '\n', 'utf8');
    console.log(JSON.stringify({
      output: result.output,
      bytes: result.bytes,
      sha256: result.sha256,
      entries: result.entries,
      verified: result.verified,
      carried: result.plan.carried,
      refused: result.plan.refused,
      byClass: result.plan.byClass,
      warnings: result.warnings
    }, null, 2));
  } catch (error) {
    console.error('import failed: ' + String(error.message || error));
    process.exit(1);
  }
}

module.exports = {
  classifyTree, classifyAny, importTree, importAny, importBatch, discoverCaks, unpackCak, classOf, CLASSES
};
