'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { analyzeAnimationPayload, readPackRegistration } = require('./animation-package-analyzer');

// The cutscene view needs the JSFB graph reader, which ships in the bundled tool
// set for the packaged app and in the repository tools folder for source runs.
function loadCutscenePackageView() {
  const candidates = [
    path.join(__dirname, '..', '..', 'app', 'tools', 'entry-studio', 'tools', 'cutscene-package-view.js'),
    path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'cutscene-package-view.js')
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) return { readCutscenePackageView: null };
  return require(found);
}

function loadRuntimeAddonReport() {
  const candidates = [
    path.join(__dirname, '..', '..', 'app', 'tools', 'entry-studio', 'tools', 'runtime-addon-report.js'),
    path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'runtime-addon-report.js')
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) return { readRuntimeAddons: null };
  return require(found);
}

// Runtime add-ons are classified and described, never installed.
function buildRuntimeReport(root) {
  const loaded = loadRuntimeAddonReport();
  if (!loaded.readRuntimeAddons) return { schema: 'auroraforge-runtime-addon-report/v1', unavailable: 'runtime report is not available in this build', summary: null };
  try {
    return loaded.readRuntimeAddons(root);
  } catch (error) {
    return { schema: 'auroraforge-runtime-addon-report/v1', unavailable: String(error && error.message ? error.message : error), summary: null };
  }
}

// The cutscene view is best-effort: a missing JSFB reader must not stop the rest
// of the package analysis, and an unreadable table is reported, not guessed at.
function buildCutsceneView(root, motionIds, payloadFiles) {
  const loaded = loadCutscenePackageView();
  if (!loaded.readCutscenePackageView) {
    return { schema: 'auroraforge-cutscene-package-view/v1', unavailable: 'JSFB graph reader is not available in this build', summary: null };
  }
  try {
    return loaded.readCutscenePackageView(root, motionIds, payloadFiles);
  } catch (error) {
    return { schema: 'auroraforge-cutscene-package-view/v1', unavailable: String(error && error.message ? error.message : error), summary: null };
  }
}
const PAYLOAD_ROOT_NAMES = new Set(['bakeme', 'modsgohere']);
const NATIVE_ROOT_NAMES = new Set([
  'animation', 'animsystem', 'arena', 'audio', 'belts', 'championship_titles', 'characters',
  'createshow', 'cutscene', 'entrances', 'environment', 'gmmode', 'logo', 'matchcreator',
  'movedata', 'movies', 'msc', 'particle', 'props', 'roster', 'rules', 'sdb',
  'sharedgameplay', 'stable', 'ui'
]);
const normalizeRelative = (value) => String(value || '').split(path.sep).join('/').replace(/^\/+/, '');

function sha256(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  try {
    let bytes = 0;
    do {
      bytes = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (bytes) hash.update(buffer.subarray(0, bytes));
    } while (bytes);
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function walkFiles(root) {
  const files = [];
  const pending = [root];
  while (pending.length) {
    const current = pending.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) pending.push(full);
      else if (entry.isFile()) files.push(full);
    }
  }
  return files;
}

function findPayloadRoots(root) {
  const found = [];
  const pending = [root];
  while (pending.length) {
    const current = pending.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const directoryEntries = entries.filter((entry) => entry.isDirectory() && !entry.isSymbolicLink());
    const nativeChildren = directoryEntries.filter((entry) => NATIVE_ROOT_NAMES.has(entry.name.toLowerCase()));
    if (nativeChildren.length) {
      found.push(current);
      continue;
    }
    for (const entry of directoryEntries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      const full = path.join(current, entry.name);
      if (PAYLOAD_ROOT_NAMES.has(entry.name.toLowerCase())) found.push(full);
      else pending.push(full);
    }
  }
  return found;
}

function analyzeReferencePackage(packageRoot) {
  const root = path.resolve(String(packageRoot || ''));
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error('Choose an existing extracted package folder.');  const payloadRoots = findPayloadRoots(root);
  const payloadFiles = [];
  const blocked = [];
  for (const payloadRoot of payloadRoots) {
    for (const file of walkFiles(payloadRoot)) {
      const relativePath = normalizeRelative(path.relative(payloadRoot, file));
      const row = { source: file, payloadRoot, relativePath, bytes: fs.statSync(file).size };
      if (relativePath.toLowerCase() === 'hide/hidectrldata.hidelink.jsfb') {
        blocked.push(row);
        continue;
      }
      payloadFiles.push(row);
    }
  }
  const payloadPathCounts = new Map();
  for (const row of payloadFiles) {
    const key = row.relativePath.toLowerCase();
    if (!payloadPathCounts.has(key)) payloadPathCounts.set(key, []);
    payloadPathCounts.get(key).push(row.source);
  }
  const duplicatePayloadPaths = Array.from(payloadPathCounts.entries())
    .filter((entry) => entry[1].length > 1)
    .map(([relativePath, sources]) => ({ relativePath, sources }))
    .sort((a, b) => a.relativePath.localeCompare(b.relativePath, undefined, { numeric: true }));
  const allFiles = walkFiles(root);
  const animationAnalysis = analyzeAnimationPayload(payloadFiles);
  const payloadSourceSet = new Set(payloadFiles.concat(blocked).map((row) => path.resolve(row.source).toLowerCase()));  const audioPackages = [];
  const archives = [];
  const runtimePlugins = [];
  const sourceTools = [];
  const supportArtifacts = [];
  const documentation = [];
  const other = [];
  for (const file of allFiles) {
    if (payloadSourceSet.has(path.resolve(file).toLowerCase())) continue;
    const relativePath = normalizeRelative(path.relative(root, file));
    const ext = path.extname(file).toLowerCase();
    const bytes = fs.statSync(file).size;
    const row = { source: file, relativePath, bytes };
    if (ext === '.pck') audioPackages.push(row);
    else if (ext === '.cak' || ext === '.pac') archives.push(row);
    else if (['.asi', '.dll', '.exe', '.luac'].includes(ext) || /(^|\/)(plugins|scripts)(\/|$)/i.test(relativePath)) runtimePlugins.push(row);
    else if (['.py', '.js', '.cmd', '.bat'].includes(ext)) sourceTools.push(row);
    else if (['.arenaprofile', '.propsprofile', '.propmaps', '.moveset25'].includes(ext)) supportArtifacts.push(row);
    else if (['.txt', '.md', '.pdf', '.html'].includes(ext)) documentation.push(row);
    else other.push(row);
  }
  return {
    packageRoot: root,
    payloadRoots,
    payloadFiles,
    audioPackages,
    archives,
    runtimePlugins,
    sourceTools,
    supportArtifacts,
    documentation,
    blocked,
    duplicatePayloadPaths,
    otherCount: other.length,
    animation: animationAnalysis,
    registration: readPackRegistration(root, animationAnalysis.motionIds),
    cutscene: buildCutsceneView(root, animationAnalysis.motionIds, payloadFiles),
    runtime: buildRuntimeReport(root),
    totals: {
      files: allFiles.length,
      payload: payloadFiles.length,
      audioPackages: audioPackages.length,
      archives: archives.length,
      runtimePlugins: runtimePlugins.length,
      sourceTools: sourceTools.length,
      supportArtifacts: supportArtifacts.length,
      blocked: blocked.length
      ,duplicatePayloadPaths: duplicatePayloadPaths.length
    }
  };
}

function importReferencePackage(packageRoot, workspaceRoot) {
  const analysis = analyzeReferencePackage(packageRoot);
  if (analysis.duplicatePayloadPaths.length) {
    throw new Error(`Package contains ${analysis.duplicatePayloadPaths.length} duplicate payload path(s). Choose a narrower variant folder before importing.`);
  }
  const workspace = path.resolve(String(workspaceRoot || ''));
  const payloadRoot = path.join(workspace, 'ModsGoHere');
  if (!fs.existsSync(payloadRoot) || !fs.statSync(payloadRoot).isDirectory()) throw new Error('Choose an Aurora workspace containing ModsGoHere.');
  const audioRoot = path.join(workspace, 'AudioPackages');
  // New projects route imported editor profiles and reports to on-demand folders.
  // Legacy projects that still carry the numbered folders keep using them, so old
  // workspaces are never migrated, moved, or written somewhere unexpected.
  const profilesRoot = fs.existsSync(path.join(workspace, 'EditorProfiles'))
    ? path.join(workspace, 'EditorProfiles', 'Imported')
    : (fs.existsSync(path.join(workspace, '03_Profiles_JSON'))
      ? path.join(workspace, '03_Profiles_JSON', 'Imported')
      : path.join(workspace, 'EditorProfiles', 'Imported'));
  const reportsRoot = fs.existsSync(path.join(workspace, 'Reports'))
    ? path.join(workspace, 'Reports')
    : (fs.existsSync(path.join(workspace, '04_Audit_Reports'))
      ? path.join(workspace, '04_Audit_Reports')
      : path.join(workspace, 'Reports'));
  const provenancePath = path.join(workspace, 'mods-go-here-manifest.json');
  let provenance = { schema: 'auroraforge-modsgohere-provenance-v1', game: 'WWE 2K26', files: [] };
  if (fs.existsSync(provenancePath)) {
    provenance = JSON.parse(fs.readFileSync(provenancePath, 'utf8'));
    if (!provenance || provenance.schema !== 'auroraforge-modsgohere-provenance-v1' || !Array.isArray(provenance.files)) {
      throw new Error('The existing mods-go-here-manifest.json is not a supported Aurora provenance manifest.');
    }
  }
  fs.mkdirSync(audioRoot, { recursive: true });
  fs.mkdirSync(profilesRoot, { recursive: true });
  fs.mkdirSync(reportsRoot, { recursive: true });
  const copied = [];
  const conflicts = [];
  const seenDestinations = new Set();
  function copyOne(row, destination) {
    const resolved = path.resolve(destination);
    if (seenDestinations.has(resolved.toLowerCase()) || fs.existsSync(resolved)) {
      conflicts.push({ source: row.source, destination: resolved, reason: 'destination already exists' });
      return;
    }
    seenDestinations.add(resolved.toLowerCase());
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.copyFileSync(row.source, resolved, fs.constants.COPYFILE_EXCL);
    const sourceHash = sha256(row.source);
    const destinationHash = sha256(resolved);
    if (sourceHash !== destinationHash) throw new Error(`Hash verification failed after copying ${row.relativePath}`);
    copied.push({ source: row.source, destination: resolved, relativePath: row.relativePath, bytes: row.bytes, sha256: destinationHash });
  }
  for (const row of analysis.payloadFiles) copyOne(row, path.join(payloadRoot, ...row.relativePath.split('/')));
  for (const row of analysis.audioPackages) copyOne(row, path.join(audioRoot, path.basename(row.source)));
  const packageName = safeProjectName(path.basename(analysis.packageRoot));
  for (const row of analysis.supportArtifacts) copyOne(row, path.join(profilesRoot, packageName, ...row.relativePath.split('/')));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const report = {
    schema: 'auroraforge-reference-package-import-v1',
    createdAt: new Date().toISOString(),
    packageRoot: analysis.packageRoot,
    workspace,
    copied,
    conflicts,
    blocked: analysis.blocked,
    excluded: {
      archives: analysis.archives,
      runtimePlugins: analysis.runtimePlugins,
      sourceTools: analysis.sourceTools,
      note: 'Executables, DLL/ASI plugins, scripts, and prebuilt archives are reference-only and are never imported automatically.'
    }
  };
  const reportPath = path.join(reportsRoot, `reference-package-import-${stamp}.json`);
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  for (const row of copied) {
    const relativeDestination = normalizeRelative(path.relative(workspace, row.destination));
    provenance.files.push({
      destination: relativeDestination,
      source: row.source,
      sha256: row.sha256,
      bytes: row.bytes,
      category: relativeDestination.startsWith('ModsGoHere/') ? 'payload' : (relativeDestination.startsWith('AudioPackages/') ? 'audio-package' : 'editor-profile'),
      importedAt: report.createdAt,
      acceptance: 'byte-identical-copy'
    });
  }
  provenance.files.sort((a, b) => a.destination.localeCompare(b.destination, undefined, { numeric: true }));
  fs.writeFileSync(provenancePath, JSON.stringify(provenance, null, 2) + '\n', 'utf8');
  return { ok: true, packageRoot: analysis.packageRoot, workspace, copied: copied.length, conflicts: conflicts.length, blocked: analysis.blocked.length, reportPath };
}

function safeProjectName(value) {
  const cleaned = String(value || 'AuroraForge WWE 2K26 Mod')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return !cleaned || cleaned === '.' || cleaned === '..' ? 'AuroraForge WWE 2K26 Mod' : cleaned;
}

function uniquePath(parent, baseName) {
  let candidate = path.join(parent, baseName);
  let suffix = 2;
  while (fs.existsSync(candidate)) candidate = path.join(parent, `${baseName} ${suffix++}`);
  return candidate;
}

function createNotTributeService(options) {
  const catalogPath = path.resolve(options.catalogPath);

  function catalog() {
    const parsed = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
    if (!parsed || parsed.schemaVersion !== 1 || !Array.isArray(parsed.capabilities) || !parsed.modsGoHere) {
      throw new Error('The 100% Not Tribute capability catalog is invalid.');
    }
    return parsed;
  }

  function createWorkspace(parentPath, requestedName) {
    const parent = path.resolve(String(parentPath || ''));
    if (!fs.existsSync(parent) || !fs.statSync(parent).isDirectory()) throw new Error('Choose an existing parent folder.');
    const data = catalog();
    const workspace = uniquePath(parent, safeProjectName(requestedName));
    const payloadRoot = path.join(workspace, data.modsGoHere.payloadRoot);
    fs.mkdirSync(payloadRoot, { recursive: true });
    for (const folder of data.modsGoHere.supportFolders) fs.mkdirSync(path.join(workspace, folder), { recursive: true });
    for (const folder of data.modsGoHere.directories) fs.mkdirSync(path.join(payloadRoot, ...folder.split('/')), { recursive: true });

    const createdAt = new Date().toISOString();
    const project = {
      schema: 'auroraforge-not-tribute-project-v1',
      game: data.game,
      name: path.basename(workspace),
      createdAt
    };
    const readme = [
      'Aurora Forge mod project',
      '',
      '1. Put your mod files in ModsGoHere, using the same folder names the game uses.',
      '2. Open CAK Forge and bake ModsGoHere into a .cak. The baked file goes in Builds.',
      '3. Install that .cak the same way you install your other mods.',
      'Backup holds copies of files you replace. Keep them until your mod works in game.'
    ].join('\n') + '\n';

    fs.writeFileSync(path.join(workspace, 'project.json'), JSON.stringify(project, null, 2) + '\n', 'utf8');
    fs.writeFileSync(path.join(workspace, 'README.txt'), readme, 'utf8');
    return { ok: true, workspace, payloadRoot, createdDirectories: data.modsGoHere.directories.length, starterFiles: data.modsGoHere.starterFiles };
  }

  return { catalog, createWorkspace, analyzeReferencePackage, importReferencePackage };
}

module.exports = { createNotTributeService, safeProjectName, analyzeReferencePackage, importReferencePackage };
