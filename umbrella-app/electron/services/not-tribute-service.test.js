'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createNotTributeService, safeProjectName } = require('./not-tribute-service');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-not-tribute-'));
try {
  const service = createNotTributeService({ catalogPath: path.join(__dirname, '..', '..', 'app', 'data', 'not-tribute-2k26.json') });
  const result = service.createWorkspace(temp, 'My: 2K26/Test');
  assert.strictEqual(path.basename(result.workspace), 'My- 2K26-Test');
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.payloadRoot, path.join(result.workspace, 'ModsGoHere'));
  assert.deepStrictEqual(result.starterFiles, ['project.json', 'README.txt']);
  assert.strictEqual(result.createdDirectories, 0);
  assert.deepStrictEqual(fs.readdirSync(result.workspace).sort(), ['Backup', 'Builds', 'ModsGoHere', 'README.txt', 'project.json']);
  assert.deepStrictEqual(fs.readdirSync(result.payloadRoot), []);
  assert.strictEqual(fs.existsSync(path.join(result.workspace, 'README_MODSGOHERE.txt')), false);
  assert.strictEqual(fs.existsSync(path.join(result.workspace, 'EDITOR-CAPABILITIES.json')), false);
  assert.strictEqual(fs.existsSync(path.join(result.workspace, 'MODSGOHERE-MAP.json')), false);
  assert.strictEqual(fs.existsSync(path.join(result.workspace, 'REQUIRED-BASE-FILES.json')), false);
  assert.strictEqual(fs.existsSync(path.join(result.workspace, 'mods-go-here-manifest.json')), false);
  for (const legacy of ['00_Backups', '01_Source_References', '02_Working_Files', '03_Profiles_JSON', '04_Audit_Reports', '05_Test_Builds', '06_Release_Package']) {
    assert.strictEqual(fs.existsSync(path.join(result.workspace, legacy)), false, `${legacy} must not be created`);
  }
  const project = JSON.parse(fs.readFileSync(path.join(result.workspace, 'project.json'), 'utf8'));
  assert.deepStrictEqual(Object.keys(project).sort(), ['createdAt', 'game', 'name', 'schema']);
  assert.strictEqual(project.name, 'My- 2K26-Test');
  const readmeLines = fs.readFileSync(path.join(result.workspace, 'README.txt'), 'utf8').trimEnd().split('\n');
  assert.ok(readmeLines.length <= 8, `README.txt must stay short (got ${readmeLines.length} lines)`);
  assert.strictEqual(readmeLines.some((line) => /0\d_/.test(line)), false, 'README.txt must not name numbered folders');
  assert.strictEqual(safeProjectName('..'), 'AuroraForge WWE 2K26 Mod');
  const packageRoot = path.join(temp, 'reference-package');
  fs.mkdirSync(path.join(packageRoot, 'Manual Install', 'BakeMe', 'Entrances'), { recursive: true });
  fs.mkdirSync(path.join(packageRoot, 'sound'), { recursive: true });
  fs.mkdirSync(path.join(packageRoot, 'Manual Install', 'BakeMe', 'Hide'), { recursive: true });
  fs.writeFileSync(path.join(packageRoot, 'Manual Install', 'BakeMe', 'Entrances', 'VictoryListData.jsfb'), 'victory');
  fs.mkdirSync(path.join(packageRoot, 'Manual Install', 'BakeMe', 'Animation', 'Entrance'), { recursive: true });
  fs.writeFileSync(path.join(packageRoot, 'Manual Install', 'BakeMe', 'Animation', 'Entrance', '14000.clips'), 'clips');
  fs.writeFileSync(path.join(packageRoot, 'Manual Install', 'BakeMe', 'Animation', 'Entrance', '14000.adefs'), 'adefs');
  fs.writeFileSync(path.join(packageRoot, 'sound', 'voice.pck'), 'audio');
  fs.writeFileSync(path.join(packageRoot, 'Manual Install', 'BakeMe', 'Hide', 'HideCtrlData.hidelink.jsfb'), 'blocked');
  fs.writeFileSync(path.join(packageRoot, 'installer.exe'), 'do not run');
  fs.writeFileSync(path.join(packageRoot, 'example.arenaprofile'), 'ProfileStart,1,TEST;');
  const analysis = service.analyzeReferencePackage(packageRoot);
  assert.strictEqual(analysis.totals.payload, 3);
  assert.strictEqual(analysis.animation.completePairs, 1);
  assert.strictEqual(analysis.totals.audioPackages, 1);
  assert.strictEqual(analysis.totals.blocked, 1);
  assert.strictEqual(analysis.totals.runtimePlugins, 1);
  assert.strictEqual(analysis.totals.supportArtifacts, 1);
  const imported = service.importReferencePackage(packageRoot, result.workspace);
  assert.strictEqual(imported.copied, 5);
  assert.strictEqual(imported.blocked, 1);
  assert.strictEqual(fs.readFileSync(path.join(result.payloadRoot, 'Entrances', 'VictoryListData.jsfb'), 'utf8'), 'victory');
  assert.strictEqual(fs.readFileSync(path.join(result.workspace, 'AudioPackages', 'voice.pck'), 'utf8'), 'audio');
  assert.strictEqual(fs.existsSync(path.join(result.payloadRoot, 'Hide', 'HideCtrlData.hidelink.jsfb')), false);
  assert.ok(fs.existsSync(path.join(result.workspace, 'EditorProfiles', 'Imported', 'reference-package', 'example.arenaprofile')), 'imported editor profiles go to EditorProfiles on demand');
  assert.strictEqual(fs.readdirSync(path.join(result.workspace, 'Reports')).filter((name) => name.startsWith('reference-package-import-')).length, 1);
  for (const legacy of ['03_Profiles_JSON', '04_Audit_Reports', '01_Source_References', '02_Working_Files', '05_Test_Builds', '06_Release_Package', '00_Backups']) {
    assert.strictEqual(fs.existsSync(path.join(result.workspace, legacy)), false, `${legacy} must not appear just from importing`);
  }
  const provenance = JSON.parse(fs.readFileSync(path.join(result.workspace, 'mods-go-here-manifest.json'), 'utf8'));
  assert.strictEqual(provenance.files.length, 5);
  assert.ok(provenance.files.every((row) => row.acceptance === 'byte-identical-copy'));
  assert.strictEqual(service.importReferencePackage(packageRoot, result.workspace).conflicts, 5);
  // Legacy projects keep their numbered folders: import must follow the folders that exist.
  const legacyWorkspace = path.join(temp, 'Legacy Project');
  fs.mkdirSync(path.join(legacyWorkspace, 'ModsGoHere'), { recursive: true });
  fs.mkdirSync(path.join(legacyWorkspace, '03_Profiles_JSON'), { recursive: true });
  fs.mkdirSync(path.join(legacyWorkspace, '04_Audit_Reports'), { recursive: true });
  const legacyImport = service.importReferencePackage(packageRoot, legacyWorkspace);
  assert.strictEqual(legacyImport.copied, 5);
  assert.ok(fs.existsSync(path.join(legacyWorkspace, '03_Profiles_JSON', 'Imported', 'reference-package', 'example.arenaprofile')));
  assert.strictEqual(fs.readdirSync(path.join(legacyWorkspace, '04_Audit_Reports')).filter((name) => name.startsWith('reference-package-import-')).length, 1);
  assert.strictEqual(fs.existsSync(path.join(legacyWorkspace, 'EditorProfiles')), false);
  assert.strictEqual(fs.existsSync(path.join(legacyWorkspace, 'Reports')), false);
  fs.mkdirSync(path.join(packageRoot, 'Variant', 'BakeMe', 'Entrances'), { recursive: true });
  fs.writeFileSync(path.join(packageRoot, 'Variant', 'BakeMe', 'Entrances', 'VictoryListData.jsfb'), 'different');
  const duplicateAnalysis = service.analyzeReferencePackage(packageRoot);
  assert.strictEqual(duplicateAnalysis.totals.duplicatePayloadPaths, 1);
  assert.throws(() => service.importReferencePackage(packageRoot, result.workspace), /duplicate payload path/);
  console.log(`Not Tribute workspace test passed (minimal layout, ${result.createdDirectories} payload directories).`);
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
