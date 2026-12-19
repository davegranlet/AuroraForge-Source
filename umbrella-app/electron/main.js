const { app, BrowserWindow, Menu, shell, ipcMain, dialog, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs');
const cp = require('child_process');
const crypto = require('crypto');
const http = require('http');
const { pathToFileURL } = require('url');
const cakReader = require('./cak-reader');
const cak20Reader = require('./cak20-reader');
const cakBackend = require('./cak-v93-backend');
const { GAME_CAK_ENGINES, titleForFdir } = require('./cak-engines');
const archiveRepackager = require('./archive-repackager');
const { deriveArchiveKeyV99 } = require('./cak-v99-key');
const { createModsWorkspaceService } = require('./services/mods-workspace-service');
const { createModsBackupService } = require('./services/mods-backup-service');
const { createModsVerifierService } = require('./services/mods-verifier-service');
const { createGameInstallRegistry } = require('./services/game-install-registry');
const { createGameRootSync } = require('./services/game-root-sync');
const { createOperationJournal } = require('./services/operation-journal');
const { createCapabilityRegistry } = require('./services/capability-registry');
const { createSecureLoaderManager } = require('./services/secure-loader-manager');
const { createSecureLoaderReleaseService } = require('./services/secure-loader-release');
const { createLoaderAutoUpdateService } = require('./services/loader-auto-update');
const { createLoaderDiagnostics } = require('./services/loader-diagnostics');
const { createCakCollisionService } = require('./services/cak-collision-service');
const { createModManifestManager } = require('./services/mod-manifest-manager');
const { createCakImportService } = require('./services/cak-import-service');
const { createImportSetupService } = require('./services/import-setup-service');
const { createProductionAdditiveConverter } = require('./services/additive-converter-wiring');
const { createStockAssetService } = require('./services/stock-asset-service');
const { createStockPathGuard } = require('./services/stock-path-guard');
const { createAdditiveIdRegistry, collectUsedAdditiveIds } = require('./services/additive-id-registry');
const { createSharedSdbProvider } = require('./services/shared-sdb-provider-service');
const { createCakEntryExtractor } = require('./services/cak-entry-extractor');
const { createLegacyProviderMigration } = require('./services/legacy-provider-migration');
const { createModOwnershipClassifier } = require('./services/mod-ownership-classifier');
const { createGameModsBackupService } = require('./services/game-mods-backup-service');
const { createGameModsImportService } = require('./services/game-mods-import-service');
const { createImportGateService } = require('./services/import-gate-service');
const { createImportRunService } = require('./services/import-run-service');
const { createModsBakeService } = require('./services/mods-bake-service');
const { createPyroService } = require('./services/pyro-service');
const { createEntryStudioService } = require('./services/entry-studio-service');
const { createHairLabService } = require('./services/hair-lab-service');
const { createAudioStudioService } = require('./services/audio-studio-service');
const { createAnimationConverterService } = require('./services/animation-converter-service');
const { createUpdateService } = require('./services/update-service');
const { createReleaseNoteService } = require('./services/release-note-service');
const { createUniverseProfileService } = require('./services/universe-profile-service');
const { createNotTributeService } = require('./services/not-tribute-service');
const { createProfileTextEditorService } = require('./services/profile-text-editor-service');
const { createPropmapsEditorService } = require('./services/propmaps-editor-service');
const { createPropsMatchEditorService } = require('./services/props-match-editor-service');
const { createRosterEditorService } = require('./services/roster-editor-service');
const { createSharedSdbService } = require('./services/shared-sdb-service');
const { createWorkspaceProvisionService } = require('./services/workspace-provision-service');
const { recordStudioSave } = require('./services/studio-project-record');
const { createJsfbEditorService } = require('./services/jsfb-editor-service');
const { createMovieGfxService } = require('./services/movie-gfx-service');
const { createClipsEditorService } = require('./services/clips-editor-service');
const { createFormatInspectorService } = require('./services/format-inspector-service');const { createGameSaveService } = require('./services/gamesave-service');const { isOwnerBuild, ownerSession } = require('./owner-build');
const { createAccessStart } = require('./access-start');
const { loadOwnerKey } = require('./owner-key');

// GPU-less hosts (VPS/Docker/headless): on Linux the app defaults to software
// rendering. Set AURORA_FORGE_GPU=1 to force hardware acceleration back on; any
// platform can force software rendering with AURORA_FORGE_DISABLE_GPU=1.
const softwareRendering = (process.platform === 'linux' && process.env.AURORA_FORGE_GPU !== '1') || process.env.AURORA_FORGE_DISABLE_GPU === '1';
if (softwareRendering) {
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
}
if (process.platform === 'linux' && typeof process.getuid === 'function' && process.getuid() === 0) {
  app.commandLine.appendSwitch('no-sandbox');
}

const secureDataCtrlLinkManifest = require('../app/data/compatibility/secure-datacrtllink.json');

const ACCESS_CALLBACK_PORT = 53702;
const ACCESS_EXEMPT_CHANNELS = new Set(['desktop:access-status', 'desktop:verify-access', 'desktop:access-grants']);
let verifiedAccessSession = null;
let bannedAccessSession = null;

const APP_ROOT = path.join(__dirname, '..', 'app');
function universeProfileService() {
  return createUniverseProfileService({
    universeModulePath: bundledToolPath('entry-studio', 'tools', 'aurora-formats', 'universe-profile.js')
  });
}
let notTributeServiceCache = null;
function notTributeService() {
  if (notTributeServiceCache) return notTributeServiceCache;
  notTributeServiceCache = createNotTributeService({ catalogPath: path.join(APP_ROOT, 'data', 'not-tribute-2k26.json') });
  return notTributeServiceCache;
}
let workspaceProvisionServiceCache = null;
function workspaceProvisionService() {
  if (workspaceProvisionServiceCache) return workspaceProvisionServiceCache;
  workspaceProvisionServiceCache = createWorkspaceProvisionService({
    openArchive: cakReader.openArchive,
    fnv1a64: cakReader.fnv1a64,
    catalogPath: path.join(APP_ROOT, 'data', 'not-tribute-2k26.json'),
    indexCachePath: path.join(app.getPath('userData'), 'cak-index.json'),
    helperPath: cakHelperPath,
    oodlePath: () => resolveOodlePath(),
    toolDir: bundledToolPath('entry-studio', 'tools'),
    skeletonRoot: path.join(APP_ROOT, 'skeletons', '14000-base', 'BakeMe'),
  });
  return workspaceProvisionServiceCache;
}
let profileTextEditorServiceCache = null;
function profileTextEditorService() {
  if (profileTextEditorServiceCache) return profileTextEditorServiceCache;
  profileTextEditorServiceCache = createProfileTextEditorService({
    modulePath: bundledToolPath('entry-studio', 'tools', 'aurora-formats', 'profile-text.js')
  });
  return profileTextEditorServiceCache;
}
let propmapsEditorServiceCache = null;
function propmapsEditorService() {
  if (propmapsEditorServiceCache) return propmapsEditorServiceCache;
  propmapsEditorServiceCache = createPropmapsEditorService({
    modulePath: bundledToolPath('entry-studio', 'tools', 'aurora-formats', 'propmaps.js'),
    matchCreatorModulePath: bundledToolPath('entry-studio', 'tools', 'aurora-formats', 'matchcreator-weapon-wheel.js')
  });
  return propmapsEditorServiceCache;
}
let propsMatchEditorServiceCache = null;
function propsMatchEditorService() {
  if (propsMatchEditorServiceCache) return propsMatchEditorServiceCache;
  propsMatchEditorServiceCache = createPropsMatchEditorService({
    modulePath: bundledToolPath('entry-studio', 'tools', 'append-props-position.js')
  });
  return propsMatchEditorServiceCache;
}

let rosterEditorServiceCache = null;
let rosterEditorRoot = '';
let activeStudioProjectFile = '';
let sharedSdbServiceCache = null;
function sharedSdbService() {
  if (!sharedSdbServiceCache) sharedSdbServiceCache = createSharedSdbService({ userDataDir: app.getPath('userData') });
  return sharedSdbServiceCache;
}
function rosterEditorService() {
  if (rosterEditorServiceCache) return rosterEditorServiceCache;
  rosterEditorServiceCache = createRosterEditorService({ appRoot: APP_ROOT, bundledToolPath, sharedSdbService: sharedSdbService() });
  return rosterEditorServiceCache;
}

let movieGfxServiceCache = null;
function movieGfxService() {
  if (movieGfxServiceCache) return movieGfxServiceCache;
  movieGfxServiceCache = createMovieGfxService({
    appRoot: APP_ROOT,
    userDataDir: app.getPath('userData'),
    bundledToolPath,
    sharedSdbService: sharedSdbService()
  });
  return movieGfxServiceCache;
}

let jsfbEditorServiceCache = null;
let lastJsfbFile = '';
function jsfbEditorService() {
  if (jsfbEditorServiceCache) return jsfbEditorServiceCache;
  jsfbEditorServiceCache = createJsfbEditorService({ appRoot: APP_ROOT, bundledToolPath });
  return jsfbEditorServiceCache;
}
let clipsEditorServiceCache = null;
let lastClipsFile = '';
function clipsEditorService() {
  if (clipsEditorServiceCache) return clipsEditorServiceCache;
  clipsEditorServiceCache = createClipsEditorService({ appRoot: APP_ROOT, bundledToolPath });
  return clipsEditorServiceCache;
}
let formatInspectorServiceCache = null;
function formatInspectorService() {
  if (formatInspectorServiceCache) return formatInspectorServiceCache;
  formatInspectorServiceCache = createFormatInspectorService({ appRoot: APP_ROOT, bundledToolPath });
  return formatInspectorServiceCache;
}
let adefsFileCache = null;
function adefsFile() {
  if (adefsFileCache) return adefsFileCache;
  adefsFileCache = require(bundledToolPath('entry-studio', 'tools', 'adefs-file.js'));
  return adefsFileCache;
}
// Oodle ADefs need the game codec DLL and a scratch folder; zlib files ignore both. Without
// these the editor could not open a stock 2K26 file at all.
function adefsOptions() {
  return {
    helperPath: cakHelperPath(),
    oodlePath: resolveOodlePath(),
    workRoot: path.join(app.getPath('temp'), 'auroraforge-adefs')
  };
}

handleIpc('desktop:adefs-choose-file', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose an ADEFS file',
    properties: ['openFile'],
    filters: [{ name: 'ADEFS definition files', extensions: ['adefs'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  const file = result.filePaths[0];
  return { ok: true, file, inspection: adefsFile().inspect(file, adefsOptions()) };
});

handleIpc('desktop:adefs-inspect', (_event, file) => {
  if (typeof file !== 'string' || !file) throw new Error('Choose an ADEFS file first.');
  return adefsFile().inspect(file, adefsOptions());
});

handleIpc('desktop:adefs-fields', (_event, file) => {
  if (typeof file !== 'string' || !file) throw new Error('Choose an ADEFS file first.');
  return adefsFile().describeFields(file, adefsOptions());
});

handleIpc('desktop:adefs-export-json', async (_event, file) => {
  if (typeof file !== 'string' || !file) throw new Error('Choose an ADEFS file first.');
  const base = path.basename(file, path.extname(file));
  const result = await dialog.showSaveDialog({
    title: 'Save the ADEFS report',
    defaultPath: path.join(path.dirname(file), `${base}-adefs.json`),
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  const report = adefsFile().inspect(file, adefsOptions());
  fs.mkdirSync(path.dirname(result.filePath), { recursive: true });
  fs.writeFileSync(result.filePath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  return { ok: true, output: result.filePath, definitions: report.definitionCount, events: report.eventCount };
});

handleIpc('desktop:adefs-rename', async (_event, request) => {
  const file = String(request && request.file || '');
  const from = String(request && request.from || '').trim();
  const to = String(request && request.to || '').trim();
  if (!file || !from || !to) throw new Error('Choose a file and enter the current and new identity names.');
  if (from === to) throw new Error('The identity name is unchanged.');
  const base = path.basename(file, path.extname(file));
  const result = await dialog.showSaveDialog({
    title: 'Save the renamed ADEFS copy',
    defaultPath: path.join(path.dirname(file), `${base}-renamed.adefs`),
    filters: [{ name: 'ADEFS definition files', extensions: ['adefs'] }]
  });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  return { ok: true, ...adefsFile().renameFile(file, result.filePath, from, to, adefsOptions()) };
});

handleIpc('desktop:adefs-rescale', async (_event, request) => {
  const file = String(request && request.file || '');
  const newEnd = Number(request && request.newEnd);
  if (!file) throw new Error('Choose an ADEFS file first.');
  if (!Number.isFinite(newEnd) || newEnd <= 0) throw new Error('Enter a positive end frame.');
  const base = path.basename(file, path.extname(file));
  const result = await dialog.showSaveDialog({
    title: 'Save the rescaled ADEFS copy',
    defaultPath: path.join(path.dirname(file), `${base}-rescaled.adefs`),
    filters: [{ name: 'ADEFS definition files', extensions: ['adefs'] }]
  });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  return { ok: true, ...adefsFile().rescaleFile(file, result.filePath, Math.round(newEnd), adefsOptions()) };
});

handleIpc('desktop:adefs-edit-fields', async (_event, request) => {
  const file = String(request && request.file || '');
  const edits = Array.isArray(request && request.edits) ? request.edits : [];
  if (!file) throw new Error('Choose an ADEFS file first.');
  if (!edits.length) throw new Error('Change at least one field value first.');
  const base = path.basename(file, path.extname(file));
  const result = await dialog.showSaveDialog({
    title: 'Save the edited ADEFS copy',
    defaultPath: path.join(path.dirname(file), `${base}-edited.adefs`),
    filters: [{ name: 'ADEFS definition files', extensions: ['adefs'] }]
  });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  return { ok: true, ...adefsFile().editFields(file, edits, result.filePath, adefsOptions()) };
});

handleIpc('desktop:universe-choose-file', async () => {
  const result = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'Universe profile', extensions: ['json'] }, { name: 'All files', extensions: ['*'] }] });
  return result.canceled || !result.filePaths[0] ? { canceled: true } : { canceled: false, path: result.filePaths[0] };
});
handleIpc('desktop:universe-inspect', (_event, file) => universeProfileService().inspect(file));
handleIpc('desktop:universe-merge-preview', (_event, baseFile, overlayFile) => universeProfileService().mergePreview(baseFile, overlayFile));
handleIpc('desktop:universe-save-copy', (_event, payload) => {
  const input = payload || {};
  return recordStudioEditorSave('universe-profile-copy', null, universeProfileService().saveCopy(input.sourceFile, input.outputFile, input.overlay));
});
handleIpc('desktop:universe-save-copy-as', async (_event, payload) => {
  const sourceValue = String(payload && payload.sourceFile || '').trim();
  if (!sourceValue) throw new Error('Choose a base Universe profile before saving.');
  const sourceFile = path.resolve(sourceValue);
  const overlayFile = String(payload && payload.overlayFile || '').trim();
  if (!overlayFile) throw new Error('Choose an overlay profile before saving the merged copy.');
  const output = await dialog.showSaveDialog({
    title: 'Save Universe profile as a separate copy',
    defaultPath: path.join(path.dirname(sourceFile), `${path.basename(sourceFile, path.extname(sourceFile))}-merged.json`),
    filters: [{ name: 'Universe profile JSON', extensions: ['json'] }]
  });
  if (output.canceled || !output.filePath) return { canceled: true };
  return { canceled: false, ...recordStudioEditorSave('universe-profile-merge', null, universeProfileService().saveMergedCopy(sourceFile, overlayFile, output.filePath)) };
});

// --- WWE 2K26 save (WGE) -------------------------------------------------
// Generic JSON-member editing is Save-As-only. The key is supplied by the user
// and stored under app user data; it is never bundled with AuroraForge.
let gameSaveServiceCache = null;
function gameSaveService() {
  if (!gameSaveServiceCache) {
    gameSaveServiceCache = createGameSaveService({
      userDataPath: app.getPath('userData'),
      gamesaveModulePath: bundledToolPath('entry-studio', 'tools', 'aurora-formats', 'gamesave.js'),
      helperPath: () => cakHelperPath(),
      oodlePath: () => resolveOodlePath(),
    });
  }
  return gameSaveServiceCache;
}

handleIpc('desktop:gamesave-status', () => {
  const status = gameSaveService().keyStatus();
  return { ok: true, ...status, readOnly: false, saveAsOnly: true };
});
handleIpc('desktop:gamesave-choose', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose a WWE 2K26 save file',
    properties: ['openFile'],
    filters: [{ name: 'Save data', extensions: ['*'] }],
  });
  return result.canceled || !result.filePaths[0] ? { canceled: true } : { canceled: false, path: result.filePaths[0] };
});
handleIpc('desktop:gamesave-store-key', (_event, key) => gameSaveService().storeKey(key));
handleIpc('desktop:gamesave-clear-key', () => gameSaveService().clearKey());
handleIpc('desktop:gamesave-inspect', (_event, file) => gameSaveService().inspect(file));
handleIpc('desktop:gamesave-open', (_event, file) => gameSaveService().open(file));
handleIpc('desktop:gamesave-save-copy', async (_event, payload = {}) => {
  const inputFile = String(payload.file || '');
  if (!inputFile) throw new Error('Open a save file before saving an edited copy.');
  const parsed = path.parse(inputFile);
  const result = await dialog.showSaveDialog({
    title: 'Save edited WWE 2K26 data as a new copy',
    defaultPath: path.join(parsed.dir, `${parsed.name}_aurora${parsed.ext}`),
    filters: [{ name: 'Save data', extensions: parsed.ext ? [parsed.ext.slice(1)] : ['*'] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  const saved = gameSaveService().saveCopy(inputFile, result.filePath, payload.edits || []);
  return recordStudioEditorSave('wge-generic-save-copy', null, saved);
});
handleIpc('desktop:gamesave-derive-key', async (_event, saveFile) => {
  const result = await dialog.showOpenDialog({
    title: "Choose your WGE_SaveData.dll (it contains the save key)",
    properties: ['openFile'],
    filters: [{ name: 'WWE 2K26 save library', extensions: ['dll'] }],
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
  return gameSaveService().deriveKeyFromDll(result.filePaths[0], saveFile);
});

const IS_FREE_RELEASE = /^2\./.test(app.getVersion());
// The 3-Series opens straight into the editor layer; the free line keeps its home page.
const START_PAGE = process.env.AURORA_START_PAGE || (IS_FREE_RELEASE ? 'index.html' : 'not-tribute.html');
const RELEASE_LABEL = IS_FREE_RELEASE ? 'Stable' : app.getVersion();
const WINDOW_TITLE = process.env.AURORA_WINDOW_TITLE || (IS_FREE_RELEASE ? 'AuroraForge Stable' : 'AuroraForge 3');
const STANDALONE_TOOL = process.env.AURORA_STANDALONE_TOOL || '';
// Keep 3.x settings and verifier sessions separate from the stable 2.x line.
// Standalone tools continue to receive their own namespaced profile as before.
const LEGACY_USER_DATA = path.join(app.getPath('appData'), IS_FREE_RELEASE ? 'AuroraForge NT100' : 'AuroraForge NT100 3');
const USER_DATA_DIR = path.join(app.getPath('appData'), WINDOW_TITLE);
try {
  // Carry an existing profile across the rename so settings, projects and stored
  // verification survive the first launch under the new name.
  if (!fs.existsSync(USER_DATA_DIR) && fs.existsSync(LEGACY_USER_DATA)) {
    fs.cpSync(LEGACY_USER_DATA, USER_DATA_DIR, { recursive: true });
  }
} catch (_error) { /* a fresh profile is still usable */ }
app.setName(WINDOW_TITLE);
app.setPath('userData', USER_DATA_DIR);
const DEFAULT_PROJECTS_DIR_NAME = 'AuroraForge Projects';
const DEFAULT_EXPORTS_DIR_NAME = 'AuroraForge Exports';
let lastDdsConverterOutputDir = '';
let lastBuiltCakPath = '';
let lastBuiltCakSource = '';
let currentCakSession = null;
let lastCakOutputDir = '';
let currentPac19Archive = '';
let lastPac19OutputDir = '';
let lastCak20OutputDir = '';
let selectedSecureLoaderSource = '';

let workshopServiceCache = null;
const MOD_SUITE_BAKEME_ROOTS = Object.freeze([
  'Animation', 'AnimSystem', 'Arena', 'Audio', 'Belts', 'Characters', 'CreateShow',
  'Cutscene', 'Entrances', 'Environment', 'GMMode', 'Hide', 'Logo', 'MatchCreator',
  'MoveData', 'Movies', 'MSC', 'Particle', 'Props', 'Roster', 'Rules', 'Sdb',
  'SharedGameplay', 'Stable', 'UI'
]);
const MOD_SUITE_RECOGNIZED_EXTENSIONS = Object.freeze(new Set([
  '.adefs', '.bk2', '.cak', '.clip', '.clips', '.dds', '.hkt', '.hpl', '.jsfb',
  '.jmtl', '.json', '.mcd', '.mdl', '.mtls', '.ogg', '.pck', '.png', '.txt',
  '.wem', '.wav', '.ycl'
]));
const DDS_FORMATS = Object.freeze({
  R8_UNORM: 61,
  R8G8_UNORM: 49,
  R8G8B8A8_UNORM: 28,
  R8G8B8A8_UNORM_SRGB: 29,
  B8G8R8A8_UNORM: 87,
  B8G8R8X8_UNORM: 88,
  B8G8R8A8_UNORM_SRGB: 91,
  B8G8R8X8_UNORM_SRGB: 93,
  BC1_UNORM: 71,
  BC1_UNORM_SRGB: 72,
  BC2_UNORM: 74,
  BC2_UNORM_SRGB: 75,
  BC3_UNORM: 77,
  BC3_UNORM_SRGB: 78,
  BC4_UNORM: 80,
  BC4_SNORM: 81,
  BC5_UNORM: 83,
  BC5_SNORM: 84,
  BC6H_UF16: 95,
  BC6H_SF16: 96,
  BC7_UNORM: 98,
  BC7_UNORM_SRGB: 99
});
const DXGI_TO_FORMAT = Object.freeze(Object.fromEntries(Object.entries(DDS_FORMATS).map(([name, value]) => [value, name])));
const FOURCC_TO_FORMAT = Object.freeze({ DXT1: 'BC1_UNORM', DXT3: 'BC2_UNORM', DXT5: 'BC3_UNORM', ATI1: 'BC4_UNORM', BC4U: 'BC4_UNORM', ATI2: 'BC5_UNORM', BC5U: 'BC5_UNORM' });
const TOOL_DEFINITIONS = Object.freeze({
  projectsFolder: { label: 'Projects folder', kind: 'directory' },
  exportsFolder: { label: 'Exports folder', kind: 'directory' },
  gameFolder: { label: 'WWE 2K26 game folder', kind: 'directory' },
  game25Folder: { label: 'WWE 2K25 game folder', kind: 'directory' },
  game19Folder: { label: 'WWE 2K19 game folder', kind: 'directory' },
  game20Folder: { label: 'WWE 2K20 game folder', kind: 'directory' },
  blender: { label: 'Blender', kind: 'file' },
  imageEditor: { label: 'Image editor', kind: 'file' },
  audioEditor: { label: 'Audio editor', kind: 'file' },
  videoTool: { label: 'Video/BK2 tool', kind: 'file' },
  modsFolder: { label: 'Mod workspace folder', kind: 'directory' },
  backupFolder: { label: 'Backup folder', kind: 'directory' }
});

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'wwe2k26',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true
    }
  }
]);

function sanitizeName(name) {
  return String(name || 'New Project')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'New Project';
}

function defaultProjectsPath() {
  const configured = readToolConfig().projectsFolder;
  return configured || path.join(app.getPath('documents'), DEFAULT_PROJECTS_DIR_NAME);
}

// Everything the app asks for now defaults to the one configured mods folder, so a user
// never has to think about a project folder. The free 2-Series line never configures one
// (its Setup page does not offer it), so it keeps the legacy projects path.
function modsDefaultPath() {
  try {
    const state = modsWorkspace().getState();
    if (state.configured && state.modsGoHere) return state.modsGoHere;
  } catch (_error) {
    // fall through to the legacy path
  }
  return defaultProjectsPath();
}

function defaultExportsPath() {
  const configured = readToolConfig().exportsFolder;
  return configured || path.join(app.getPath('documents'), DEFAULT_EXPORTS_DIR_NAME);
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function isWwe2K26Running() {
  if (process.platform !== 'win32') return false;
  try {
    const result = cp.spawnSync('tasklist.exe', ['/FI', 'IMAGENAME eq WWE2K26_x64.exe', '/NH', '/FO', 'CSV'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    return result.status === 0 && /WWE2K26_x64\.exe/i.test(String(result.stdout || ''));
  } catch (_error) { return true; }
}

function workshopServices() {
  if (workshopServiceCache) return workshopServiceCache;
  const registry = createGameInstallRegistry(path.join(app.getPath('userData'), 'aurora-workshop.json'));
  const journal = createOperationJournal(app.getPath('userData'));
  const capabilities = createCapabilityRegistry({ installRegistry: registry, manifest: secureDataCtrlLinkManifest, isGameRunning: isWwe2K26Running, cakHelperPath, directXTexPath: () => bundledToolPath('texconv', 'texconv.exe') });
  const loader = createSecureLoaderManager({ installRegistry: registry, capabilityRegistry: capabilities, journal, manifest: secureDataCtrlLinkManifest, isGameRunning: isWwe2K26Running });
  const releases = createSecureLoaderReleaseService({ userDataPath: app.getPath('userData'), manifest: secureDataCtrlLinkManifest, sha256: capabilities.sha256, helperPath: path.join(__dirname, 'helpers', 'secure-loader-zip.ps1') });
  const diagnostics = createLoaderDiagnostics({ installRegistry: registry });
  const collisions = createCakCollisionService({ installRegistry: registry, openArchive: cakReader.openArchive, readDictionary: readCakDictionary });
  const modManifest = createModManifestManager({ installRegistry: registry, journal, isGameRunning: isWwe2K26Running, scanCakCollisions: (options) => collisions.scan(options) });
  workshopServiceCache = { registry, journal, capabilities, loader, releases, diagnostics, collisions, modManifest };
  syncGameRoots(registry);
  return workshopServiceCache;
}

let loaderAutoUpdateCache = null;
function loaderAutoUpdate() {
  if (loaderAutoUpdateCache) return loaderAutoUpdateCache;
  const services = workshopServices();
  loaderAutoUpdateCache = createLoaderAutoUpdateService({
    capabilities: services.capabilities,
    loader: services.loader,
    releases: services.releases,
    manifest: secureDataCtrlLinkManifest,
    isGameRunning: isWwe2K26Running,
    log: (text) => console.log(String(text))
  });
  return loaderAutoUpdateCache;
}

let stockPathGuardCache = null;
function mainStockPathGuard() {
  if (stockPathGuardCache) return stockPathGuardCache;
  stockPathGuardCache = createStockPathGuard({ getStockPaths: () => readCakDictionary() });
  return stockPathGuardCache;
}

let cakImportServiceCache = null;
// CAK import stage: owns the scan cache and writes mods/manifest.imported.json.
// The scanner/classifier live under animation/tools (they are the engine); this
// service only wires them to the app and enforces the guards.
function cakImportService() {
  if (cakImportServiceCache) return cakImportServiceCache;
  cakImportServiceCache = createCakImportService({
    dialog,
    getGameRoot: () => {
      const install = workshopServices().registry.getAll().wwe2k26;
      return install && install.root ? install.root : '';
    },
    getModsRoot: modsDefaultPath,
    isGameRunning: isWwe2K26Running,
    scanCakCollisions: (options) => workshopServices().collisions.scan(options),
    getBackupsRoot: () => {
      try {
        const state = modsWorkspace().getState();
        return state && state.backupsRoot ? state.backupsRoot : '';
      } catch (_error) {
        return '';
      }
    },
    getRollbackRoot: () => workshopServices().journal.rollbackRoot,
    getJournal: () => workshopServices().journal,
    openArchive: cakReader.openArchive,
    readDictionary: readCakDictionary,
    stockPathGuard: mainStockPathGuard(),
    log: (text) => console.log(String(text))
  });
  return cakImportServiceCache;
}

function gameModsRoot() {
  const install = workshopServices().registry.getAll().wwe2k26;
  return install && install.root ? install.root : '';
}

let gameModsClassifierCache = null;
function gameModsClassifier() {
  if (gameModsClassifierCache) return gameModsClassifierCache;
  gameModsClassifierCache = createModOwnershipClassifier({
    openArchive: cakReader.openArchive,
    readDictionary: readCakDictionary,
    log: (text) => console.log(String(text))
  });
  return gameModsClassifierCache;
}

let gameModsBackupCache = null;
function gameModsBackup() {
  if (gameModsBackupCache) return gameModsBackupCache;
  gameModsBackupCache = createGameModsBackupService({
    getGameRoot: gameModsRoot,
    getJournal: () => workshopServices().journal,
    classifier: gameModsClassifier(),
    log: (text) => console.log(String(text))
  });
  return gameModsBackupCache;
}

let gameModsImportCache = null;
function gameModsImport() {
  if (gameModsImportCache) return gameModsImportCache;
  gameModsImportCache = createGameModsImportService({
    getGameRoot: gameModsRoot,
    isGameRunning: isWwe2K26Running,
    getJournal: () => workshopServices().journal,
    classifier: gameModsClassifier(),
    log: (text) => console.log(String(text))
  });
  return gameModsImportCache;
}

let importGateCache = null;
function importGate() {
  if (importGateCache) return importGateCache;
  importGateCache = createImportGateService({
    getGameRoot: gameModsRoot,
    getAppDataRoot: () => app.getPath('appData'),
    // The gate's completed record is only accepted when a real verified backup
    // manifest with that hash exists for this game root. The renderer never
    // supplies or completes that record itself.
    verifyBackupManifest: (request) => gameModsBackup().verifyManifest(request),
    log: (text) => console.log(String(text))
  });
  return importGateCache;
}

function additiveWorkRoot() {
  const root = path.join(app.getPath('appData'), 'AuroraForge', 'additive-entries');
  fs.mkdirSync(root, { recursive: true });
  return root;
}

function stockAssetCacheRoot() {
  const root = path.join(app.getPath('appData'), 'AuroraForge', 'stock-assets');
  fs.mkdirSync(root, { recursive: true });
  return root;
}

let stockAssetServiceCache = null;
function stockAssets() {
  const currentGameRoot = gameModsRoot();
  if (stockAssetServiceCache && stockAssetServiceCache.__gameRoot === currentGameRoot) return stockAssetServiceCache;
  stockAssetServiceCache = createStockAssetService({
    getGameRoot: gameModsRoot,
    getCacheRoot: stockAssetCacheRoot,
    getHelperPath: () => cakHelperPath(),
    getOodlePath: () => {
      const root = gameModsRoot();
      return root ? path.join(root, 'oo2core_9_win64.dll') : cakV93OodlePath();
    },
    openArchive: cakReader.openArchive,
    log: (text) => console.log(String(text))
  });
  stockAssetServiceCache.__gameRoot = currentGameRoot;
  return stockAssetServiceCache;
}

let additiveIdRegistryCache = null;
function additiveIdRegistry() {
  if (additiveIdRegistryCache) return additiveIdRegistryCache;
  const file = path.join(app.getPath('appData'), 'AuroraForge', 'additive-ids.json');
  additiveIdRegistryCache = createAdditiveIdRegistry({
    file,
    getLiveUsedIds: () => {
      const root = gameModsRoot();
      if (!root) return new Set();
      return collectUsedAdditiveIds({
        modsRoot: path.join(root, 'mods'),
        openArchive: cakReader.openArchive
      });
    }
  });
  return additiveIdRegistryCache;
}

function baseSharedSdbPath() {
  try {
    const state = modsWorkspace().getState();
    const workspaceSdb = state && state.modsGoHere ? path.join(state.modsGoHere, 'Sdb', 'ENG.sdb') : '';
    if (workspaceSdb && fs.existsSync(workspaceSdb)) return workspaceSdb;
  } catch (_error) { /* fall through */ }
  // Production base: the current stock container. The 14000-base skeleton is
  // stale (it is missing stock registry rows), so it is no longer a fallback.
  // If the stock SDB cannot be read the provider fails closed instead of
  // silently seeding a skeleton that would drop stock ids.
  try {
    const stock = stockAssets().engSdb();
    if (stock && fs.existsSync(stock)) return stock;
  } catch (_error) { /* the provider reports the missing stock source */ }
  return '';
}

let sharedSdbProviderCache = null;
function sharedSdbProvider() {
  const currentGameRoot = gameModsRoot();
  if (sharedSdbProviderCache && sharedSdbProviderCache.__gameRoot === currentGameRoot) return sharedSdbProviderCache;
  sharedSdbProviderCache = createSharedSdbProvider({
    getBaseSdbPath: baseSharedSdbPath,
    accumulatedPath: path.join(app.getPath('appData'), 'AuroraForge', 'shared-sdb', 'Sdb', 'ENG.sdb'),
    // Fresh providers seed every shared table from the current stock archives.
    // No skeleton fallback: the stock tables preserve the full registry set.
    getBaseTable: (key) => stockAssets().table(key),
    buildCak: archiveRepackager.buildCak,
    getOodlePath: () => {
      const root = gameModsRoot();
      return root ? path.join(root, 'oo2core_9_win64.dll') : cakV93OodlePath();
    },
    getHelperPath: () => cakHelperPath(),
    log: (text) => console.log(String(text))
  });
  sharedSdbProviderCache.__gameRoot = currentGameRoot;
  return sharedSdbProviderCache;
}

let additiveConverterCache = null;
function additiveConverter() {
  const currentGameRoot = gameModsRoot();
  if (additiveConverterCache && additiveConverterCache.__gameRoot === currentGameRoot) return additiveConverterCache;
  const workRoot = additiveWorkRoot();
  const texturesTdb = path.join(workRoot, '_textures.tdb');
  if (!fs.existsSync(texturesTdb)) fs.writeFileSync(texturesTdb, archiveRepackager.EMPTY_TEXTURE_DATABASE);
  let userSdb = '';
  try {
    const state = modsWorkspace().getState();
    if (state && state.modsGoHere) userSdb = path.join(state.modsGoHere, 'Sdb', 'ENG.sdb');
  } catch (_error) { userSdb = ''; }
  if (!userSdb || !fs.existsSync(userSdb)) {
    try { userSdb = stockAssets().engSdb(); } catch (_error) { userSdb = ''; }
  }
  // Resolve the table path map once. tablePaths() is memoized, but capturing it
  // here also removes the per-lookup adapter call that made import-p0 spin.
  const sharedTables = sharedSdbProvider().tablePaths();
  additiveConverterCache = createProductionAdditiveConverter({
    appRoot: APP_ROOT,
    workRoot,
    texturesTdb,
    gameRoot: currentGameRoot,
    userSdb,
    stockAssets: stockAssets(),
    assembliesDir: path.join(stockAssetCacheRoot(), 'Cutscene', 'CutsceneAssembly'),
    catalogPath: path.join(APP_ROOT, 'data', 'cak-known-paths.json'),
    oodlePath: currentGameRoot ? path.join(currentGameRoot, 'oo2core_9_win64.dll') : cakV93OodlePath(),
    helperPath: cakHelperPath(),
    idRegistry: additiveIdRegistry(),
    includeSharedSdb: false,
    includeSharedTables: false,
    sharedTablesDir: sharedSdbProvider().providerRoot,
    resolveStockTable: (key) => sharedTables[key],
    log: (text) => console.log(String(text))
  });
  additiveConverterCache.__gameRoot = currentGameRoot;
  return additiveConverterCache;
}

let legacyProviderMigrationCache = null;
function legacyProviderMigration() {
  if (legacyProviderMigrationCache) return legacyProviderMigrationCache;
  const extractor = createCakEntryExtractor({
    openArchive: cakReader.openArchive,
    getHelperPath: () => cakHelperPath(),
    getOodlePath: () => {
      const root = gameModsRoot();
      return root ? path.join(root, 'oo2core_9_win64.dll') : cakV93OodlePath();
    }
  });
  legacyProviderMigrationCache = createLegacyProviderMigration({
    openArchive: cakReader.openArchive,
    buildCak: archiveRepackager.buildCak,
    getOodlePath: () => {
      const root = gameModsRoot();
      return root ? path.join(root, 'oo2core_9_win64.dll') : cakV93OodlePath();
    },
    getHelperPath: () => cakHelperPath(),
    extractor,
    log: (text) => console.log(String(text))
  });
  return legacyProviderMigrationCache;
}

let importSetupCache = null;
function importSetup() {
  const currentGameRoot = gameModsRoot();
  if (importSetupCache && importSetupCache.__gameRoot === currentGameRoot) return importSetupCache;
  importSetupCache = createImportSetupService({
    getGameRoot: gameModsRoot,
    cakImport: cakImportService(),
    additiveConverter: additiveConverter(),
    workRoot: additiveWorkRoot(),
    gate: importGate(),
    backupService: gameModsBackup(),
    isGameRunning: isWwe2K26Running,
    getCollisionReport: (options) => workshopServices().collisions.scan(options),
    ensureStockAssembly: (id) => stockAssets().assembly(id),
    sharedSdbProvider: sharedSdbProvider(),
    legacyProviderMigration: legacyProviderMigration(),
    stockPathGuard: mainStockPathGuard(),
    buildCak: archiveRepackager.buildCak,
    oodlePath: currentGameRoot ? path.join(currentGameRoot, 'oo2core_9_win64.dll') : cakV93OodlePath(),
    helperPath: cakHelperPath(),
    log: (text) => console.log(String(text))
  });
  importSetupCache.__gameRoot = currentGameRoot;
  return importSetupCache;
}

let importRunCache = null;
function importRuns() {
  const currentGameRoot = gameModsRoot();
  if (importRunCache && importRunCache.__gameRoot === currentGameRoot) return importRunCache;
  importRunCache = createImportRunService({
    getGameRoot: gameModsRoot,
    isGameRunning: isWwe2K26Running,
    getAppDataRoot: () => app.getPath('appData'),
    backupService: gameModsBackup(),
    stageService: gameModsImport(),
    cakImport: cakImportService(),
    additiveConverter: additiveConverter(),
    scanFinalMods: () => workshopServices().collisions.scan(),
    getCollisionReport: (options) => workshopServices().collisions.scan(options),
    getRollbackRoot: () => workshopServices().journal.rollbackRoot,
    log: (text) => console.log(String(text))
  });
  importRunCache.__gameRoot = currentGameRoot;
  try { importRunCache.recoverInterrupted(); }
  catch (error) { console.log('import-run recovery skipped: ' + String(error.message || error)); }
  return importRunCache;
}

let modsBakeServiceCache = null;
// Shared ModsGoHere bake: packs the whole workspace into one CAK in mods\ and replaces it each time,
// refusing any file that another enabled CAK already provides. Contract: AGENTS.md "Mod flow".
function modsGameRoot() {
  const install = workshopServices().registry.getAll().wwe2k26;
  return install && install.root ? install.root : '';
}
function modsBakeService() {
  if (modsBakeServiceCache) return modsBakeServiceCache;
  modsBakeServiceCache = createModsBakeService({
    getModsGoHere: () => {
      try {
        const state = modsWorkspace().getState();
        return state && state.modsGoHere ? state.modsGoHere : '';
      } catch (_error) { return ''; }
    },
    getModsFolder: () => {
      const root = modsGameRoot();
      return root ? path.join(root, 'mods') : '';
    },
    buildCak: archiveRepackager.buildCak,
    openArchive: cakReader.openArchive,
    readDictionary: readCakDictionary,
    isGameRunning: isWwe2K26Running,
    readManifest: () => {
      const root = modsGameRoot();
      if (!root) return { cakOrder: [], packageOrder: [] };
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(root, 'mods', 'manifest.json'), 'utf8'));
        return { cakOrder: Array.isArray(parsed.cakOrder) ? parsed.cakOrder : [], packageOrder: Array.isArray(parsed.packageOrder) ? parsed.packageOrder : [] };
      } catch (_error) { return { cakOrder: [], packageOrder: [] }; }
    },
    saveManifest: (request) => workshopServices().modManifest.save(request),
    log: (text) => console.log(String(text))
  });
  return modsBakeServiceCache;
}

let pyroServiceCache = null;// Custom pyro effects: reads a character pyro slot list (Particle/Superstar/*.jsfb),
// names every effect through the shipped catalogue, and writes a same-size copy with
// the chosen references replaced. It never writes in place and never touches the
// game install; the trigger itself is engine logic and is not claimed.
function pyroService() {
  if (pyroServiceCache) return pyroServiceCache;
  const pyroCacheRoot = path.join(app.getPath('userData'), 'pyro-cache');
  pyroServiceCache = createPyroService({
    dialog,
    getGameRoot: () => {
      const install = workshopServices().registry.getAll().wwe2k26;
      return install && install.root ? install.root : '';
    },
    isGameRunning: isWwe2K26Running,
    log: (text) => console.log(String(text)),
    modsGoHereProvider: () => {
      try { const state = modsWorkspace().getState(); return state && state.modsGoHere ? state.modsGoHere : ''; }
      catch (_error) { return ''; }
    },
    backupsRootProvider: () => {
      try { const state = modsWorkspace().getState(); return state && state.backupsRoot ? state.backupsRoot : ''; }
      catch (_error) { return ''; }
    },
    cacheRoot: pyroCacheRoot,
    textureHeadersPath: path.join(APP_ROOT, 'data', 'pyro-texture-headers.json'),
    colourToolPath: bundledToolPath('entry-studio', 'tools', 'pyro-colour.js'),
    fetchGameFiles: (relativePaths) => {
      const config = readToolConfig();
      const gameFolder = config.gameFolder && fs.existsSync(config.gameFolder) ? config.gameFolder : '';
      if (!gameFolder) throw new Error('Choose your WWE 2K26 folder in Setup first.');
      return workspaceProvisionService().fetchFiles({ gameFolder, relativePaths, targetRoot: pyroCacheRoot });
    }
  });
  return pyroServiceCache;
}

let entryStudioServiceCache = null;
function entryStudioService() {
  if (entryStudioServiceCache) return entryStudioServiceCache;
  entryStudioServiceCache = createEntryStudioService({
    appRoot: APP_ROOT,
    userDataDir: app.getPath('userData'),
    bundledToolPath,
    sharedSdbService: sharedSdbService(),
    openArchive: cakReader.openArchive,
    recoverPayload: archiveRepackager.recoverPayload,
    derivePayloadKey: archiveRepackager.derivePayloadKey
  });
  return entryStudioServiceCache;
}

let hairLabServiceCache = null;
function hairLabService() {
  if (hairLabServiceCache) return hairLabServiceCache;
  hairLabServiceCache = createHairLabService({
    userDataDir: app.getPath('userData'),
    bundledToolPath,
  });
  return hairLabServiceCache;
}

let audioStudioServiceCache = null;
function audioStudioService() {
  if (audioStudioServiceCache) return audioStudioServiceCache;
  audioStudioServiceCache = createAudioStudioService({
    appRoot: APP_ROOT,
    userDataDir: app.getPath('userData'),
    bundledToolPath,
    buildCak: archiveRepackager.buildCak,
    verifyCak: archiveRepackager.verifyCak,
    openArchive: cakReader.openArchive,
    recoverPayload: archiveRepackager.recoverPayload,
    derivePayloadKey: archiveRepackager.derivePayloadKey,
    fetchGameFiles: (request) => workspaceProvisionService().fetchFiles(request),
    fetchGameFiles: (request) => workspaceProvisionService().fetchFiles(request),
    modsGoHereProvider: () => {
      // The workspace path set in Setup is the only source of truth. The shared-SDB setting is a
      // different field and can be empty, which is how a bake ended up saving rows to the wrong
      // folder.
      try {
        const state = modsWorkspace().getState();
        if (state && state.modsGoHere) return state.modsGoHere;
      } catch (_error) { /* fall through */ }
      try { return sharedSdbService().readModsGoHere() || ''; } catch (_error) { return ''; }
    }
  });
  return audioStudioServiceCache;
}

let animationConverterServiceCache = null;
function animationConverterService() {
  if (animationConverterServiceCache) return animationConverterServiceCache;
  animationConverterServiceCache = createAnimationConverterService({
    appRoot: APP_ROOT,
    userDataDir: app.getPath('userData'),
    bundledToolPath,
    onLog: (text) => {
      try {
        for (const window of BrowserWindow.getAllWindows()) {
          if (!window.isDestroyed()) window.webContents.send('converter-log', String(text) + '\n');
        }
      } catch (_error) { /* renderer already gone */ }
    }
  });
  return animationConverterServiceCache;
}

// One mods folder for the whole app, plus automatic restore points and folder checks.
// These replace the old "pick a project" model, so they are cached like the other services.
let modsWorkspaceCache = null;
function modsWorkspace() {
  if (modsWorkspaceCache) return modsWorkspaceCache;
  modsWorkspaceCache = createModsWorkspaceService({
    userDataPath: app.getPath('userData'),
    documentsPath: app.getPath('documents'),
    log: (text) => console.log(String(text))
  });
  return modsWorkspaceCache;
}

let modsBackupCache = null;
function modsBackup() {
  if (modsBackupCache) return modsBackupCache;
  modsBackupCache = createModsBackupService({
    workspace: modsWorkspace(),
    keep: 20,
    log: (text) => console.log(String(text))
  });
  return modsBackupCache;
}

let modsVerifierCache = null;
function modsVerifier() {
  if (modsVerifierCache) return modsVerifierCache;
  modsVerifierCache = createModsVerifierService({
    workspace: modsWorkspace(),
    openArchive: cakReader.openArchive,
    deriveKey: deriveArchiveKeyV99,
    log: (text) => console.log(String(text))
  });
  return modsVerifierCache;
}

let updateServiceCache = null;
function updateService() {
  if (updateServiceCache) return updateServiceCache;
  updateServiceCache = createUpdateService({
    app,
    dialog,
    getWindow: () => BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0] || null,
    log: (text) => console.log(String(text))
  });
  return updateServiceCache;
}

let releaseNoteServiceCache = null;
function releaseNoteService() {
  if (releaseNoteServiceCache) return releaseNoteServiceCache;
  releaseNoteServiceCache = createReleaseNoteService({
    app,
    dialog,
    getWindow: () => BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0] || null,
    userDataDir: app.getPath('userData'),
    notesPath: path.join(APP_ROOT, 'data', 'release-notes.json'),
    log: (text) => console.log(String(text))
  });
  return releaseNoteServiceCache;
}


function auditModSuiteFolder(selectedPath) {
  const selected = path.resolve(String(selectedPath || ''));
  if (!selected || !fs.existsSync(selected) || !fs.statSync(selected).isDirectory()) throw new Error('The selected audit folder is unavailable.');
  const childModsGoHere = path.join(selected, 'ModsGoHere');
  const childBakeMe = path.join(selected, 'BakeMe');
  const root = fs.existsSync(childModsGoHere) && fs.statSync(childModsGoHere).isDirectory()
    ? childModsGoHere
    : (fs.existsSync(childBakeMe) && fs.statSync(childBakeMe).isDirectory() ? childBakeMe : selected);
  const knownRoots = new Set(MOD_SUITE_BAKEME_ROOTS.map((name) => name.toLowerCase()));
  const roots = [];
  const extensions = {};
  let totalFiles = 0;
  let totalDirectories = 0;
  let totalBytes = 0;
  const maxEntries = 100000;

  function walkAudit(directory, rootRecord) {
    if (totalFiles + totalDirectories >= maxEntries) return;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (totalFiles + totalDirectories >= maxEntries) break;
      const fullPath = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        totalDirectories += 1;
        walkAudit(fullPath, rootRecord);
      } else if (entry.isFile()) {
        const stat = fs.statSync(fullPath);
        const extension = path.extname(entry.name).toLowerCase() || '[no extension]';
        totalFiles += 1;
        totalBytes += stat.size;
        rootRecord.files += 1;
        rootRecord.bytes += stat.size;
        extensions[extension] = (extensions[extension] || 0) + 1;
      }
    }
  }

  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const record = { name: entry.name, recognized: entry.isDirectory() && knownRoots.has(entry.name.toLowerCase()), files: 0, bytes: 0 };
    if (entry.isDirectory()) {
      totalDirectories += 1;
      walkAudit(path.join(root, entry.name), record);
    } else if (entry.isFile()) {
      const fullPath = path.join(root, entry.name);
      const stat = fs.statSync(fullPath);
      const extension = path.extname(entry.name).toLowerCase() || '[no extension]';
      record.files = 1;
      record.bytes = stat.size;
      totalFiles += 1;
      totalBytes += stat.size;
      extensions[extension] = (extensions[extension] || 0) + 1;
    }
    roots.push(record);
  }
  const recognizedRoots = roots.filter((item) => item.recognized).map((item) => item.name);
  const unrecognizedRoots = roots.filter((item) => !item.recognized).map((item) => item.name);
  const unknownExtensions = Object.keys(extensions).filter((extension) => extension !== '[no extension]' && !MOD_SUITE_RECOGNIZED_EXTENSIONS.has(extension));
  const notes = [];
  if (root !== selected) notes.push(`A ${path.basename(root)} payload folder was detected and audited instead of the surrounding project folder.`);
  if (!recognizedRoots.length) notes.push('No recognized WWE 2K26 BakeMe roots were found. Confirm that the correct staging folder was selected.');
  if (unrecognizedRoots.length) notes.push('Unrecognized top-level entries are not automatically unsafe, but should be documented before packaging.');
  if (unknownExtensions.length) notes.push('Unrecognized extensions found: ' + unknownExtensions.sort().join(', ') + '.');
  if (totalFiles + totalDirectories >= maxEntries) notes.push('The audit stopped at the 100,000-entry safety limit.');
  if (!notes.length) notes.push('The folder uses recognized roots and file types. This structural check does not prove that binary records or IDs are correct.');
  return { path: root, selectedPath: selected, scannedAt: new Date().toISOString(), totalFiles, totalDirectories, totalBytes, roots, recognizedRoots, unrecognizedRoots, extensions, notes };
}

function toolConfigPath() {
  return path.join(app.getPath('userData'), 'aurora-external-tools.json');
}

function readCakDictionary() {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'data', 'cak-known-paths.json'), 'utf8'));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch (_error) { return {}; }
}

function resolveOodlePath(archivePath = '') {
  const config = readToolConfig();
  const candidates = [
    config.gameFolder ? path.join(config.gameFolder, 'oo2core_9_win64.dll') : '',
    archivePath ? path.join(path.dirname(archivePath), 'oo2core_9_win64.dll') : ''
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()) || '';
}

function bundledToolPath(...parts) {
  if (app.isPackaged) {
    const direct = path.join(process.resourcesPath, ...parts);
    if (fs.existsSync(direct)) return direct;
    const unpacked = path.join(process.resourcesPath, 'app.asar.unpacked', 'app', 'tools', ...parts);
    if (fs.existsSync(unpacked)) return unpacked;
  }
  return path.join(APP_ROOT, 'tools', ...parts);
}

// Animation tools ship inside the app but live under animation/tools in the
// repository. Resolve the bundled copy first: a packaged install has no animation/
// folder beside resources/, which is how runtime-signature-survey broke in 2.2.8.
function animationToolPath(...parts) {
  const candidates = [
    bundledToolPath('entry-studio', 'tools', ...parts),
    path.join(APP_ROOT, '..', '..', 'animation', 'tools', ...parts)
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

function accessGate() {
  return require(path.join(APP_ROOT, 'tools', 'access-gate', 'patreon-access.js'));
}

let ownerBuildCache = null;
function ownerBuild() {
  if (ownerBuildCache !== null) return ownerBuildCache;
  try {
    const trustedDirs = [];
    try { trustedDirs.push(app.getAppPath()); } catch (_error) { /* ignore */ }
    ownerBuildCache = isOwnerBuild(process.env, trustedDirs);
  } catch (_error) {
    ownerBuildCache = false;
  }
  return ownerBuildCache;
}

function releaseAccessId() {
  return `AuroraForge|${RELEASE_LABEL}|${app.getVersion()}`;
}

function accessSessionPath() {
  return path.join(app.getPath('userData'), 'aurora-access-session.json');
}

function accessGrantsPath() {
  return path.join(app.getPath('userData'), 'aurora-access-grants.json');
}

// Every release a user has unlocked stays unlocked. Verifying a new release must never
// overwrite an earlier grant, so grants are kept per release id in one ledger and the
// current release is only one entry in it.
function readGrantLedger() {
  try {
    const parsed = JSON.parse(fs.readFileSync(accessGrantsPath(), 'utf8'));
    if (parsed && parsed.schema === 'auroraforge-access-grants/v1' && parsed.grants && typeof parsed.grants === 'object') return parsed;
  } catch (_error) { /* fall through to migration */ }
  try {
    const legacy = JSON.parse(fs.readFileSync(accessSessionPath(), 'utf8'));
    if (legacy && legacy.releaseId) {
      return { schema: 'auroraforge-access-grants/v1', grants: { [legacy.releaseId]: legacy } };
    }
  } catch (_error) { /* no earlier grant */ }
  return { schema: 'auroraforge-access-grants/v1', grants: {} };
}

function writeGrantLedger(ledger) {
  ensureDir(path.dirname(accessGrantsPath()));
  const temporary = `${accessGrantsPath()}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(ledger, null, 2) + '\n', 'utf8');
  fs.renameSync(temporary, accessGrantsPath());
}

function currentReleaseChallengeId() {
  try {
    const gate = accessGate();
    return typeof gate.currentReleaseChallenge === 'function' ? gate.currentReleaseChallenge() : '';
  } catch (_error) {
    return '';
  }
}

// How long a stored access record keeps the app open after the verifier's own token expires.
// The hosted verifier issues a short-lived token (hours); without this, every user is asked to
// verify again at every token expiry, which is what the owner reported repeatedly. Set
// AURORA_ACCESS_GRACE_DAYS=0 to fall back to the token lifetime only.
const ACCESS_GRACE_DAYS = Math.max(0, Number(process.env.AURORA_ACCESS_GRACE_DAYS || 30));
const ACCESS_GRACE_MS = ACCESS_GRACE_DAYS * 24 * 60 * 60 * 1000;

// A paid entitlement outlives a release. While the verifier's expiry is still in the future, or
// the record is younger than the grace period, the stored record stays valid, so an update or a
// token refresh does not force the user through verification again.
function sessionEntitlementLive(session) {
  if (!session) return false;
  // Campaign ownership is not a subscription and has no paid-through date. The verifier marks
  // the owner's own account, so it never returns to the sign-in screen on a token lifetime or
  // a grace counter that has nothing to do with its entitlement.
  if (session.creatorOwned === true) return true;
  const expiry = Date.parse(session.verifierExpiresAt || session.expiresAt || '');
  if (Number.isFinite(expiry) && expiry > Date.now()) return true;
  if (!ACCESS_GRACE_MS) return false;
  const verified = Date.parse(session.verifiedAt || session.issuedAt || '');
  return Number.isFinite(verified) && (Date.now() - verified) < ACCESS_GRACE_MS;
}

function validReleaseAccessSession(session) {
  const challenge = currentReleaseChallengeId();
  if (!session || session.ok !== true || session.releasePermanent !== true) return false;
  if (session.releaseId !== releaseAccessId()) return false;
  if (session.entitlementMethod !== 'patreon_discord_role') return false;
  if (sessionEntitlementLive(session)) return true;
  return !challenge || session.releaseChallenge === challenge;
}

function readStoredAccessSession() {
  const ledger = readGrantLedger();
  const current = ledger.grants[releaseAccessId()];
  if (validReleaseAccessSession(current)) return current;
  // The grant key contains the version, so a new release would otherwise look like a new user.
  // Any live entitlement carries across versions; newest check wins.
  const live = Object.entries(ledger.grants)
    .filter(([key]) => key.startsWith('AuroraForge|'))
    .map(([, grant]) => grant)
    .filter((grant) => grant
      && grant.ok === true
      && grant.releasePermanent === true
      && grant.entitlementMethod === 'patreon_discord_role'
      && sessionEntitlementLive(grant))
    .sort((left, right) => Date.parse(right.verifiedAt || 0) - Date.parse(left.verifiedAt || 0));
  return live[0] || null;
}

function writeStoredAccessSession(result) {
  const stored = {
    ...result,
    ok: true,
    releasePermanent: true,
    releaseId: releaseAccessId(),
    app: 'AuroraForge',
    build: RELEASE_LABEL,
    appVersion: app.getVersion(),
    releaseChallenge: currentReleaseChallengeId() || null,
    verifiedAt: result.verifiedAt || result.issuedAt || new Date().toISOString(),
    storedAt: new Date().toISOString(),
    // Prefer the membership date from the verifier (paid-through). Until the verifier returns it,
    // fall back to the token's own expiry.
    verifierExpiresAt: result.entitlementExpiresAt || result.expiresAt || null
  };
  delete stored.expiresAt;
  const ledger = readGrantLedger();
  ledger.grants[releaseAccessId()] = stored;
  writeGrantLedger(ledger);
  return stored;
}

// Removing access for one release must not revoke releases the user already unlocked.
function clearStoredAccessSession() {
  const ledger = readGrantLedger();
  delete ledger.grants[releaseAccessId()];
  writeGrantLedger(ledger);
}

function unlockedReleaseLabels() {
  const ledger = readGrantLedger();
  return Object.values(ledger.grants)
    .filter((grant) => grant && grant.appVersion)
    .map((grant) => String(grant.appVersion))
    .sort((left, right) => (left < right ? 1 : -1));
}

// The owner key is checked once at startup, before the normal stored-session
// and Patreon verifier path. A missing or invalid key falls through to the
// existing gate unchanged. See docs/OWNER-KEY.md.
let accessStartCache = null;
function accessStart() {
  if (accessStartCache) return accessStartCache;
  accessStartCache = createAccessStart({
    isFreeRelease: () => IS_FREE_RELEASE,
    isOwnerBuild: ownerBuild,
    checkOwnerKey: () => {
      try {
        return loadOwnerKey({
          getMachineId: () => accessGate().computeMachineId(),
          logger: (line) => console.log(line)
        });
      } catch (_error) {
        console.log('owner key ignored: owner key check failed');
        return { ok: false, reason: 'owner key check failed' };
      }
    },
    hasExistingAccess: hasStoredVerifiedAccess
  });
  return accessStartCache;
}

function hasStoredVerifiedAccess() {
  if (bannedAccessSession) return false;
  if (!verifiedAccessSession?.ok) {
    verifiedAccessSession = readStoredAccessSession();
  }
  if (!verifiedAccessSession?.ok) return false;
  if (validReleaseAccessSession(verifiedAccessSession)) return true;
  // The entitlement record is the authority: a live one keeps the app open, and only a record
  // older than the grace period sends the user back to verification.
  if (sessionEntitlementLive(verifiedAccessSession)) return true;
  if (verifiedAccessSession.expiresAt && Date.parse(verifiedAccessSession.expiresAt) <= Date.now()) {
    verifiedAccessSession = null;
    return false;
  }
  if (verifiedAccessSession.verifierExpiresAt) {
    // A dated entitlement that has lapsed must be refreshed, not carried on an age counter.
    verifiedAccessSession = null;
    return false;
  }
  const verifiedAt = Date.parse(verifiedAccessSession.verifiedAt || verifiedAccessSession.issuedAt || '');
  if (!Number.isNaN(verifiedAt) && Date.now() - verifiedAt > accessGate().REMOTE_SESSION_MAX_AGE_MS) {
    verifiedAccessSession = null;
    return false;
  }
  return true;
}

function hasVerifiedAccess() {
  return accessStart().hasVerifiedAccess();
}

function requireVerifiedAccess() {
  if (hasVerifiedAccess()) return;
  if (bannedAccessSession) throw new Error('Access to AuroraForge has been revoked for this account.');
  throw new Error(`Verify access before using AuroraForge ${RELEASE_LABEL}.`);
}

function accessStatus() {
  if (IS_FREE_RELEASE) {
    return { ok: true, owner: false, method: 'free_release', session: null, banned: false, config: { configured: true, method: 'free_release' } };
  }
  if (ownerBuild()) {
    return {
      ok: true,
      owner: true,
      session: ownerSession(),
      banned: false,
      config: accessGate().configStatus()
    };
  }
  const ownerKey = accessStart().ownerKeyStatus();
  if (ownerKey && ownerKey.ok) {
    return {
      ok: true,
      owner: true,
      method: 'owner_key',
      session: {
        ok: true,
        owner: true,
        method: 'owner_key',
        verifiedAt: new Date().toISOString()
      },
      banned: false,
      config: { configured: true, method: 'owner_key' }
    };
  }
  return {
    ok: hasVerifiedAccess(),
    session: bannedAccessSession || verifiedAccessSession,
    banned: Boolean(bannedAccessSession),
    config: accessGate().configStatus()
  };
}

function handleIpc(channel, listener) {
  return ipcMain.handle(channel, (event, ...args) => {
    if (!ACCESS_EXEMPT_CHANNELS.has(channel) && !hasVerifiedAccess()) {
      throw new Error(`Verify access before using AuroraForge ${RELEASE_LABEL}.`);
    }
    return listener(event, ...args);
  });
}

async function startAccessOAuthLogin() {
  const gate = accessGate();
  const config = gate.readConfig();
  const verifyUrl = config.verifyUrl || (process.env.AURORA_PATREON_DISABLE_DEFAULT_VERIFY_URL ? '' : gate.DEFAULT_VERIFY_URL);
  if (!verifyUrl) throw new Error('Remote Patreon verifier is required for secure OAuth login.');
  const state = crypto.randomBytes(24).toString('hex');
  let markReady;
  let rejectReady;
  let callbackServer;
  const callbackReady = new Promise((resolve, reject) => {
    markReady = resolve;
    rejectReady = reject;
  });
  const callbackPromise = new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const url = new URL(req.url, 'http://127.0.0.1');
        if (url.pathname !== '/patreon-callback') {
          res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
          res.end('Not found.');
          return;
        }
        const returnedState = url.searchParams.get('state');
        const code = url.searchParams.get('code');
        const error = url.searchParams.get('error');
        if (returnedState !== state) {
          res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
          res.end('AuroraForge login failed: invalid state. You can close this tab.');
          reject(new Error('Patreon OAuth state mismatch.'));
          server.close();
          return;
        }
        if (error) {
          res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
          res.end('AuroraForge login was cancelled or denied. You can close this tab.');
          reject(new Error(`Patreon OAuth error: ${error}`));
          server.close();
          return;
        }
        if (!code) {
          res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
          res.end('AuroraForge login failed: missing code. You can close this tab.');
          reject(new Error('Patreon OAuth callback did not include a code.'));
          server.close();
          return;
        }
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><title>AuroraForge</title><body style="font-family:Segoe UI,Arial,sans-serif;background:#07131f;color:#e6f3ff"><h1>AuroraForge access verified</h1><p>You can close this tab and return to AuroraForge.</p></body>');
        resolve({ code });
        server.close();
      } catch (error) {
        reject(error);
        server.close();
      }
    });
    callbackServer = server;
    const timer = setTimeout(() => {
      server.close();
      reject(new Error('Patreon login timed out.'));
    }, 120000);
    server.on('close', () => clearTimeout(timer));
    server.on('error', error => {
      rejectReady(error);
      reject(error);
    });
    server.listen(ACCESS_CALLBACK_PORT, '127.0.0.1', () => {
      markReady({ redirectUri: `http://127.0.0.1:${ACCESS_CALLBACK_PORT}/patreon-callback` });
    });
  });
  callbackPromise.catch(() => {});
  const { redirectUri } = await callbackReady;
  const loginUrl = gate.buildOAuthStartUrl({ verifyUrl, redirectUri, state, releaseChallenge: gate.currentReleaseChallenge ? gate.currentReleaseChallenge() : undefined });
  try {
    await shell.openExternal(loginUrl);
  } catch (error) {
    callbackServer?.close();
    throw error;
  }
  const { code } = await callbackPromise;
  return gate.remoteOAuthVerify({
    verifyUrl,
    code,
    redirectUri,
    state,
    machineId: gate.computeMachineId(),
    appVersion: app.getVersion()
  });
}

function appPageUrl(page) {
  return `wwe2k26://app/${page || START_PAGE}`;
}

function loadAppPage(window, page) {
  window.loadURL(appPageUrl(accessStart().startupPage(page)));
}

function cakHelperPath() {
  return bundledToolPath('cak-helper', 'AuroraCakHelper.exe');
}

function cakV93ToolPath() {
  return bundledToolPath('cak-v93', 'FTribTool.exe');
}

function cakV93OodlePath() {
  const candidate = bundledToolPath('cak-v93', 'oo2core_9_win64.dll');
  return fs.existsSync(candidate) ? candidate : '';
}

// The native FDIR 9.3 backend returns its own catalog shape; adapt it to the
// same session shape the explorer UI and its search/summary helpers consume.
function adaptV93Session(native, version) {
  const files = (native.files || []).map((file, index) => {
    const name = String(file.nativeName || file.name || '').replace(/\\/g, '/');
    const storedSize = Number(file.storedSize ?? file.size ?? file.compressedSize ?? 0) || 0;
    const expandedSize = Number(file.expandedSize ?? file.decompressedSize ?? file.uncompressedSize ?? storedSize) || 0;
    const offset = Number(file.offset ?? file.dataOffset ?? 0) || 0;
    const type = String(file.type || (name.includes('.') ? name.split('.').pop() : '')).toLowerCase();
    const extractable = file.extractable !== false && file.availability !== 'external-reference';
    return {
      id: Number.isInteger(file.id) ? file.id : index,
      folderIndex: Number(file.folderIndex) || 0,
      storedSize,
      expandedSize,
      offset: String(offset),
      type,
      chunkCount: 0,
      chunks: [],
      compressed: Boolean(file.compressed),
      protected: Boolean(file.protected ?? file.protectedPayload),
      flags: [],
      hash: String(file.hash || ''),
      name: name || `Unresolved/entry_${index}`,
      nameResolved: Boolean(name),
      folderName: String(file.folderName || ''),
      availability: extractable ? 'ready' : 'external-reference',
      extractable,
      sourceBackend: 'v93',
      sourceArchivePath: native.archivePath,
      sourceArchiveName: native.archiveName,
      sourceArchiveKey: native.key,
      nativeName: name
    };
  });
  const folders = (native.folders || []).map((folder, index) => ({
    id: Number.isInteger(folder.id) ? folder.id : index,
    stringOffset: 0,
    children: [],
    files: [],
    hash: String(folder.hash || ''),
    name: String(folder.name || folder.path || ''),
    nameResolved: true
  }));
  return {
    archivePath: native.archivePath,
    archiveName: native.archiveName,
    archiveSize: native.archiveSize,
    magic: 'FDIR',
    key: native.key,
    keyRecovered: false,
    payloadStart: 0,
    header: [],
    files,
    folders,
    fileHashes: [],
    folderHashes: [],
    warnings: native.warnings || [],
    backend: 'v93',
    format: native.format,
    game: native.game,
    versionMajor: version.major,
    versionMinor: version.minor
  };
}

// Version-aware opener: detects the FDIR generation in the archive header and
// routes to the right engine. 9.3 (2K25) uses the bundled native backend,
// everything else the built-in JavaScript reader.
function openCakAny(archivePath, options = {}) {
  const selected = path.resolve(String(archivePath || ''));
  const version = cakBackend.detectFdirVersion(selected);
  if (!version) throw new Error('Not a valid FDIR CAK archive.');
  const title = titleForFdir(version.major, version.minor);
  const selectedGame = options.gameVersion ? GAME_CAK_ENGINES[String(options.gameVersion)] : null;
  if (selectedGame && selectedGame.kind === 'pac') {
    throw new Error('WWE 2K19 stores PAC archives, not CAK files. Use the PAC Explorer for 2K19.');
  }
  if (version.major === 9 && version.minor === 3) {
    const tool = cakV93ToolPath();
    if (!fs.existsSync(tool)) throw new Error('The bundled FDIR 9.3 backend (cak-v93/FTribTool.exe) is missing from this build.');
    const native = cakBackend.openArchive(selected, tool);
    return adaptV93Session(native, version);
  }
  try {
    return cakReader.openArchive(selected, readCakDictionary());
  } catch (error) {
    throw new Error(`${title} archive (FDIR ${version.major}.${version.minor}): ${error.message}`);
  }
}

function pac19HelperPath() {
  return bundledToolPath('pac19-helper', 'AuroraPac19Helper.exe');
}

function pac19GameFolder() {
  const configured = readToolConfig().game19Folder || '';
  if (configured && fs.existsSync(configured)) return configured;
  const normalSteamPath = 'D:\\Program Files (x86)\\Steam\\steamapps\\common\\WWE 2K19';
  return fs.existsSync(normalSteamPath) ? normalSteamPath : '';
}

function pac19OodlePath(archivePath = '') {
  const candidates = [];
  const gameFolder = pac19GameFolder();
  if (gameFolder) candidates.push(path.join(gameFolder, 'oo2core_6_win64.dll'));
  let cursor = archivePath ? path.dirname(path.resolve(archivePath)) : '';
  for (let level = 0; cursor && level < 6; level += 1) {
    candidates.push(path.join(cursor, 'oo2core_6_win64.dll'));
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  return candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()) || '';
}

function cak20GameFolder() {
  const configured = readToolConfig().game20Folder || '';
  if (configured && fs.existsSync(configured)) return configured;
  const normalSteamPath = 'D:\\Program Files (x86)\\Steam\\steamapps\\common\\WWE2K20';
  return fs.existsSync(normalSteamPath) ? normalSteamPath : '';
}

function cak20OodlePath() {
  const gameFolder = cak20GameFolder();
  const candidate = gameFolder ? path.join(gameFolder, 'oo2core_7_win64.dll') : '';
  return candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile() ? candidate : '';
}

function cak20ArchiveSummary() {
  const gameFolder = cak20GameFolder();
  if (!gameFolder || !fs.existsSync(gameFolder) || !fs.statSync(gameFolder).isDirectory()) return [];
  return fs.readdirSync(gameFolder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.cak$/i.test(entry.name))
    .map((entry) => {
      const fullPath = path.join(gameFolder, entry.name);
      const header = Buffer.alloc(4);
      const fd = fs.openSync(fullPath, 'r');
      try { fs.readSync(fd, header, 0, 4, 0); } finally { fs.closeSync(fd); }
      const signature = header.toString('ascii');
      return { name: entry.name, path: fullPath, bytes: fs.statSync(fullPath).size, signature };
    })
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true }));
}

function openCak20Sessions() {
  const archives = cak20ArchiveSummary().filter((archive) => archive.signature === 'FDIR');
  return archives.map((archive) => cak20Reader.openArchive(archive.path));
}

function safeCak20RelativePath(file) {
  const fallback = `Unresolved/${String(file.id).padStart(6, '0')}.bin`;
  const normalized = String(file.name || fallback).replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || path.isAbsolute(normalized) || normalized.split('/').includes('..')) return fallback;
  return normalized;
}

function cak20FileSummary(session, file) {
  const expected = cak20Reader.expectedFirstWord(file);
  return {
    archiveName: session.archiveName,
    id: file.id,
    name: safeCak20RelativePath(file),
    type: file.type || path.extname(file.name || '').replace('.', '').toUpperCase() || 'RAW',
    storedSize: file.storedSize,
    offset: file.offset,
    extractable: Boolean(file.extractable && expected),
    decodeRule: expected ? expected.source : 'coming-soon'
  };
}

function runPac19Helper(request) {
  const helper = pac19HelperPath();
  if (!fs.existsSync(helper)) throw new Error('The WWE 2K19 PAC helper has not been built. Run npm run build:pac19-helper, then reopen AuroraForge.');
  const folder = fs.mkdtempSync(path.join(app.getPath('temp'), 'aurora-pac19-'));
  const requestPath = path.join(folder, 'request.json');
  fs.writeFileSync(requestPath, JSON.stringify(request), 'utf8');
  return new Promise((resolve, reject) => {
    cp.execFile(helper, [requestPath], { windowsHide: true, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      fs.rmSync(folder, { recursive: true, force: true });
      if (error) return reject(new Error(String(stderr || stdout || error.message).trim()));
      try { resolve(JSON.parse(String(stdout || '').trim())); }
      catch (parseError) { reject(new Error(`The PAC helper returned an unreadable response: ${parseError.message}`)); }
    });
  });
}

function readToolConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(toolConfigPath(), 'utf8'));
    const clean = {};
    Object.keys(TOOL_DEFINITIONS).forEach((id) => {
      if (raw && typeof raw[id] === 'string' && raw[id].trim()) clean[id] = raw[id].trim();
    });
    return clean;
  } catch (_error) {
    return {};
  }
}

function writeToolConfig(config) {
  const clean = {};
  Object.keys(TOOL_DEFINITIONS).forEach((id) => {
    if (config && typeof config[id] === 'string' && config[id].trim()) clean[id] = config[id].trim();
  });
  ensureDir(path.dirname(toolConfigPath()));
  fs.writeFileSync(toolConfigPath(), JSON.stringify(clean, null, 2) + '\n', 'utf8');
  return clean;
}

function assertKnownToolId(id) {
  if (!Object.prototype.hasOwnProperty.call(TOOL_DEFINITIONS, id)) {
    throw new Error('Unknown external tool identifier.');
  }
}

function toolConfigForRenderer() {
  const config = readToolConfig();
  const result = {};
  Object.keys(TOOL_DEFINITIONS).forEach((id) => {
    const configuredPath = config[id] || '';
    result[id] = {
      id,
      label: TOOL_DEFINITIONS[id].label,
      kind: TOOL_DEFINITIONS[id].kind,
      path: configuredPath,
      exists: Boolean(configuredPath && fs.existsSync(configuredPath))
    };
  });
  return result;
}

function findCaseInsensitiveEntry(directory, matcher) {
  if (!directory || !fs.existsSync(directory)) return '';
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  const match = entries.find(matcher);
  return match ? path.join(directory, match.name) : '';
}

function findOnPath(executableName) {
  try {
    const locator = process.platform === 'win32' ? 'where.exe' : 'which';
    const result = cp.spawnSync(locator, [executableName], { encoding: 'utf8', windowsHide: true });
    if (result.status !== 0) return '';
    const first = String(result.stdout || '').split(/\r?\n/).map((line) => line.trim()).find(Boolean) || '';
    return first && fs.existsSync(first) ? path.resolve(first) : '';
  } catch (_error) {
    return '';
  }
}

function resolveTexconvPath() {
  if (process.platform !== 'win32') return { path: '', source: '', reason: 'DirectXTex texconv is Windows-only. Prompt building, projects, exports, reference tools, and CAK catalog browsing remain available on Linux.' };
  const bundled = bundledToolPath('texconv', 'texconv.exe');
  if (fs.existsSync(bundled) && fs.statSync(bundled).isFile()) {
    return { path: bundled, source: 'Included Microsoft DirectXTex converter' };
  }
  const discovered = findOnPath('texconv.exe') || findOnPath('texconv');
  return discovered ? { path: discovered, source: 'Windows PATH' } : { path: '', source: '' };
}

function readFourCC(buffer, offset) {
  return buffer.toString('ascii', offset, offset + 4).replace(/\0/g, '').trim();
}

function inspectDdsFile(filePath) {
  const buffer = fs.readFileSync(filePath);
  if (buffer.length < 128 || buffer.toString('ascii', 0, 4) !== 'DDS ') throw new Error('Not a valid DDS file: ' + path.basename(filePath));
  const height = buffer.readUInt32LE(12);
  const width = buffer.readUInt32LE(16);
  const mipmaps = Math.max(1, buffer.readUInt32LE(28) || 1);
  const fourCC = readFourCC(buffer, 84);
  let dxgiFormat = null;
  let format = FOURCC_TO_FORMAT[fourCC] || '';
  let certainty = format ? 'legacy-inferred' : 'unknown';
  if (fourCC === 'DX10') {
    if (buffer.length < 148) throw new Error('DDS DX10 header is incomplete: ' + path.basename(filePath));
    dxgiFormat = buffer.readUInt32LE(128);
    format = DXGI_TO_FORMAT[dxgiFormat] || '';
    certainty = format ? 'exact' : 'unknown';
  }
  return { path: filePath, name: path.basename(filePath), width, height, mipmaps, fourCC: fourCC || 'none', dxgiFormat, format, certainty };
}

function inspectPngFile(filePath) {
  const buffer = fs.readFileSync(filePath);
  const signature = '89504e470d0a1a0a';
  if (buffer.length < 24 || buffer.subarray(0, 8).toString('hex') !== signature) throw new Error('Not a valid PNG file: ' + path.basename(filePath));
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function runNativeProcess(executable, args) {
  return new Promise((resolve, reject) => {
    const isCommandScript = /\.(cmd|bat)$/i.test(executable);
    const quote = (value) => '"' + String(value).replace(/"/g, '""') + '"';
    const command = isCommandScript ? (process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe') : executable;
    const processArgs = isCommandScript ? ['/d', '/s', '/c', [quote(executable), ...args.map(quote)].join(' ')] : args;
    const child = cp.spawn(command, processArgs, { windowsHide: true, shell: false });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function assertExistingFiles(paths, extension) {
  if (!Array.isArray(paths) || !paths.length || paths.length > 250) throw new Error('Choose between 1 and 250 input files.');
  return paths.map((candidate) => {
    const resolved = path.resolve(String(candidate || ''));
    if (path.extname(resolved).toLowerCase() !== extension) throw new Error('Unexpected input type: ' + path.basename(resolved));
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) throw new Error('Input file was not found: ' + path.basename(resolved));
    return resolved;
  });
}

function isPathInside(childPath, parentPath) {
  const relative = path.relative(path.resolve(parentPath), path.resolve(childPath));
  return relative === '' || (!!relative && !relative.startsWith('..') && !path.isAbsolute(relative));
}

function uniquePath(baseDir, baseName) {
  let candidate = path.join(baseDir, baseName);
  if (!fs.existsSync(candidate)) return candidate;
  for (let i = 2; i < 1000; i += 1) {
    candidate = path.join(baseDir, `${baseName} ${i}`);
    if (!fs.existsSync(candidate)) return candidate;
  }
  throw new Error('Could not create a unique project folder name.');
}

function defaultReferenceModelsPath() {
  return path.join(app.getPath('documents'), 'AuroraForge Reference Models');
}

function safeInsideAllowedRoots(filePath) {
  const allowedRoots = [modsDefaultPath(), app.getPath('documents'), app.getPath('desktop')];
  return allowedRoots.some((rootPath) => isPathInside(filePath, rootPath));
}

function assertProjectJsonShape(project) {
  if (!project || typeof project !== 'object') throw new Error('Project JSON must be an object.');
  const candidate = project.project || project;
  if (!candidate || typeof candidate !== 'object') throw new Error('Project JSON missing project object.');
  if (!candidate.name && !project.name) throw new Error('Project JSON missing project name.');
  return true;
}

function registerAppProtocol() {
  protocol.handle('wwe2k26', async (request) => {
    const url = new URL(request.url);
    let pathname = decodeURIComponent(url.pathname || '/index.html');
    if (pathname === '/' || pathname === '') pathname = '/index.html';
    if (url.hostname && url.hostname !== 'app') pathname = '/' + url.hostname + pathname;
    const isHtmlPage = /\.html$/i.test(pathname);
    const servedPathname = isHtmlPage && pathname !== '/access-gate.html' && !hasVerifiedAccess()
      ? '/access-gate.html'
      : pathname;
    const filePath = path.normalize(path.join(APP_ROOT, servedPathname));
    if (!isPathInside(filePath, APP_ROOT)) {
      return new Response('Forbidden', { status: 403 });
    }
    if (!fs.existsSync(filePath)) {
      return new Response('Not found: ' + servedPathname, { status: 404 });
    }
    return net.fetch(pathToFileURL(filePath).toString());
  });
}

function createWindow() {
  const mainWindow = new BrowserWindow({
    title: WINDOW_TITLE,
    width: 1280,
    height: 900,
    minWidth: 960,
    minHeight: 720,
    icon: path.join(APP_ROOT, 'assets', 'img', 'app-icon.ico'),
    backgroundColor: '#11131a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  loadAppPage(mainWindow, START_PAGE);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('wwe2k26://')) {
      event.preventDefault();
      if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url);
    }
  });

  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'Setup', click: () => loadAppPage(mainWindow, 'setup.html') },
        { label: 'Editors', click: () => loadAppPage(mainWindow, START_PAGE) },
        { label: '100% Not Tribute', click: () => loadAppPage(mainWindow, 'not-tribute.html') },
        { label: 'About', click: () => loadAppPage(mainWindow, 'about.html') },
        { type: 'separator' },
        { label: 'Open Mods Folder', click: () => { ensureDir(modsDefaultPath()); shell.openPath(modsDefaultPath()); } },
        { label: 'Open Default Exports Folder', click: () => { ensureDir(defaultExportsPath()); shell.openPath(defaultExportsPath()); } },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
    {
      label: 'Help',
      submenu: [
        { label: 'Check for Updates...', click: () => updateService().check({ manual: true }) },
        { label: 'Release Notes', click: () => releaseNoteService().showPending({ force: true }).catch((error) => console.log('release note failed: ' + String(error.message || error))) },
        { type: 'separator' },
        { label: 'About', click: () => dialog.showMessageBox(mainWindow, { type: 'info', title: 'About AuroraForge', message: `AuroraForge ${RELEASE_LABEL}`, detail: `Build ${app.getVersion()} (${RELEASE_LABEL})\nA WWE PC modding workspace folding the supporting converter, loader, archive, texture, tutorial, and prompt-builder work into one ${RELEASE_LABEL} app experience.` }) }
      ]
    }
  ];
  Menu.setApplicationMenu(STANDALONE_TOOL ? null : Menu.buildFromTemplate(template));
  return mainWindow;
}

// Parallel editor work registers its IPC in its own module so concurrent work never edits
// this file. Each module owns one feature's channels.
for (const modulePath of ['./ipc/jsfb-structure-ipc', './ipc/roster-extras-ipc', './ipc/team-editor-ipc', './ipc/match-type-ipc', './ipc/cutscene-ipc', './ipc/audio-tables-ipc', './ipc/roster-tables-ipc']) {
  const feature = require(modulePath);
  if (feature && typeof feature.register === 'function') {
    feature.register(handleIpc, {
      app, dialog, fs, path, bundledToolPath, modsDefaultPath,
      getRosterProjectRoot: () => rosterEditorRoot,
      getModsRoot: () => {
        try { const state = modsWorkspace().getState(); return state && state.modsGoHere ? state.modsGoHere : ''; } catch (_error) { return ''; }
      }
    });
  }
}

app.whenReady().then(() => {
  accessStart().initialize();
  ensureDir(defaultExportsPath());

  // Automatic restore point: only for a mods folder the user has actually chosen. The app
  // never assigns or creates a location on its own.
  if (!/^2\./.test(app.getVersion())) {
    setTimeout(() => {
      try {
        const state = modsWorkspace().getState();
        if (!state.configured || !state.exists) return;
        const result = modsBackup().autoSnapshotIfChanged();
        if (result.created) console.log('mods-backup: automatic restore point ' + result.id + ' (' + result.files + ' file(s))');
        // The loader reads mods/aurora-cak-index.txt; write it on startup so a user who
        // never pressed Save in Mod Workshop can still mount their CAKs.
        try {
          const index = workshopServices().modManifest.ensureIndex();
          console.log(index.ok
            ? 'loader index: wrote ' + index.index.files + ' file(s) for ' + index.index.caks + ' CAK(s)'
            : 'loader index: ' + index.reason);
        } catch (indexError) {
          console.log('loader index skipped (' + String(indexError.message || indexError) + ')');
        }
      } catch (error) {
        console.log('mods-backup: automatic snapshot skipped (' + String(error.message || error) + ')');
      }
    }, 4000).unref();
  }

  registerAppProtocol();
  const mainWindow = createWindow();
  mainWindow.webContents.once('did-finish-load', () => {
    releaseNoteService().showPending().catch((error) => console.log('release note failed: ' + String(error.message || error)));
    // Support diagnostic: if the preload bridge did not load, every button on every page
    // silently does nothing, so make that visible in the log.
    mainWindow.webContents.executeJavaScript('Boolean(window.WWE2K26Desktop && window.WWE2K26Desktop.mods)')
      .then((ready) => console.log('renderer bridge: ' + (ready ? 'ready' : 'MISSING')))
      .catch(() => console.log('renderer bridge: MISSING (evaluation failed)'));
  });
  updateService().init();
  if (app.isPackaged) {
    setTimeout(() => {
      updateService().check().catch((error) => console.log('update check failed: ' + String(error.message || error)));
    }, 8000);
    // Keep the installed loader in step with the pinned release, but only for users
    // who already installed one, and never while the game is running.
    setTimeout(() => {
      loaderAutoUpdate().updateIfNeeded({ confirm: true })
        .then((result) => { if (result.updated) console.log('loader auto-update: installed ' + result.version); })
        .catch((error) => console.log('loader auto-update failed: ' + String(error.message || error)));
    }, 12000);
  }
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

handleIpc('desktop:get-app-info', async () => ({
  name: app.getName(),
  version: app.getVersion(),
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node,
  platform: process.platform,
  userDataPath: app.getPath('userData'),
  defaultProjectsPath: modsDefaultPath(),
  defaultExportsPath: defaultExportsPath()
}));

handleIpc('desktop:update-check', async (_event, payload) => updateService().check(payload || {}));
handleIpc('desktop:update-download', async () => updateService().download());
handleIpc('desktop:update-install', async () => updateService().install());
handleIpc('desktop:update-status', async () => updateService().getStatus());

handleIpc('desktop:open-animation-converter', async () => {
  const window = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
  if (!window) throw new Error('No app window is available');
  loadAppPage(window, 'animation-converter.html');
  return { ok: true, page: 'animation-converter.html', implementation: 'current-source' };
});
handleIpc('desktop:entry-studio-defaults', () => {
  return entryStudioService().getDefaults();
});

handleIpc('desktop:entry-studio-save-config', (_event, patch) => {
  return entryStudioService().saveConfig(patch);
});

handleIpc('desktop:shared-sdb-state', () => sharedSdbService().getState());
handleIpc('desktop:shared-sdb-set-folder', (_event, folder) => sharedSdbService().setModsGoHere(folder));

handleIpc('desktop:entry-studio-choose-folder', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose Entry Studio folder',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
  return { ok: true, path: result.filePaths[0] };
});

handleIpc('desktop:entry-studio-scan', (_event, folder) => {
  return entryStudioService().scanBins(folder);
});

handleIpc('desktop:entry-studio-add-files', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Add 2K19 animation .bin files',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: '2K19 animation', extensions: ['bin'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true, files: [] };
  return entryStudioService().addFiles(result.filePaths);
});

handleIpc('desktop:entry-studio-convert', (_event, payload) => {
  return entryStudioService().convertFiles(payload || {});
});

handleIpc('desktop:entry-studio-entries', () => {
  return entryStudioService().listEntries();
});

handleIpc('desktop:entry-studio-list-table-fields', (_event, payload) => {
  return entryStudioService().listTableFields(payload || {});
});

handleIpc('desktop:entry-studio-write-table-field', (_event, payload) => {
  return entryStudioService().writeTableField(payload || {});
});

handleIpc('desktop:entry-studio-create', (_event, payload) => {
  const input = payload || {};
  return recordStudioEditorSave('entry-create', input.entryId, entryStudioService().createEntry(input));
});

handleIpc('desktop:entry-studio-get-entry', (_event, entryId) => {
  return entryStudioService().getEntry(entryId);
});

handleIpc('desktop:entry-studio-write-entry', (_event, payload) => {
  const input = payload || {};
  return recordStudioEditorSave('entry-write', input.entryId, entryStudioService().writeEntry(input));
});
handleIpc('desktop:entry-studio-roster-action', (_event, payload) => {
  const input = payload || {};
  return recordStudioEditorSave('entry-roster-action', input.entryId || input.wrestlerId, entryStudioService().applyRosterAction(input));
});

handleIpc('desktop:entry-studio-music', () => {
  return entryStudioService().musicList();
});

handleIpc('desktop:entry-studio-bake', (_event, payload) => {
  const input = payload || {};
  return recordStudioEditorSave('entry-bake', input.entryId, entryStudioService().bake(input));
});

handleIpc('desktop:entry-studio-stage', (_event, payload) => {
  const input = payload || {};
  return recordStudioEditorSave('entry-stage', input.entryId, entryStudioService().stage(input));
});

handleIpc('desktop:hair-lab-config', () => hairLabService().getConfig());
handleIpc('desktop:hair-lab-save-config', (_event, patch) => hairLabService().saveConfig(patch || {}));
handleIpc('desktop:hair-lab-choose-folder', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose an extracted Characters folder',
    properties: ['openDirectory']
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
  return { ok: true, path: result.filePaths[0] };
});
handleIpc('desktop:hair-lab-choose-output', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose a folder for Hair Lab Blender profiles',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
  return { ok: true, path: result.filePaths[0] };
});
handleIpc('desktop:hair-lab-scan', (_event, folder) => hairLabService().scan(folder));
handleIpc('desktop:hair-lab-apply', (_event, payload) => hairLabService().apply(payload || {}));
handleIpc('desktop:hair-lab-export', (_event, payload) => hairLabService().exportProfiles(payload || {}));

handleIpc('desktop:audio-studio-defaults', () => {
  return audioStudioService().getDefaults();
});

handleIpc('desktop:audio-studio-save-config', (_event, patch) => {
  return audioStudioService().saveConfig(patch);
});

handleIpc('desktop:audio-studio-choose-folder', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose Audio Studio folder',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
  return { ok: true, path: result.filePaths[0] };
});

handleIpc('desktop:audio-studio-choose-musiclist', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose MusicList.jsfb',
    properties: ['openFile'],
    filters: [{ name: 'MusicList.jsfb', extensions: ['jsfb'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
  return { ok: true, path: result.filePaths[0] };
});

handleIpc('desktop:audio-studio-new-musiclist', async () => {
  // Default into the app's own workspace, never into whatever folder was last browsed for audio.
  let defaultPath = 'MusicList.jsfb';
  try {
    const state = modsWorkspace().getState();
    if (state && state.modsGoHere) defaultPath = path.join(state.modsGoHere, 'Audio', 'MusicList.jsfb');
  } catch (_error) { /* fall back below */ }
  if (!path.isAbsolute(defaultPath)) defaultPath = path.join(app.getPath('documents'), 'MusicList.jsfb');
  const saved = await dialog.showSaveDialog({
    title: 'Create a new MusicList.jsfb',
    defaultPath,
    filters: [{ name: 'JSFB table', extensions: ['jsfb'] }]
  });
  if (saved.canceled || !saved.filePath) return { ok: false, canceled: true };
  return audioStudioService().newMusicList(saved.filePath);
});

handleIpc('desktop:audio-studio-list', () => {
  return audioStudioService().listMusic();
});
handleIpc('desktop:audio-studio-rename', async (_event, request) => {
  if (!request || request.confirm !== true) throw new Error('Renaming a track needs your confirmation.');
  return audioStudioService().renameTrack(request);
});
handleIpc('desktop:audio-studio-edit-track', async (_event, request) => {
  if (!request || request.confirm !== true) throw new Error('Saving a track edit needs your confirmation.');
  return audioStudioService().editTrack(request);
});

handleIpc('desktop:audio-studio-add-files', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Add custom music audio',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac', 'wma'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true, files: [] };
  return audioStudioService().addFiles(result.filePaths);
});

handleIpc('desktop:audio-studio-build', (_event, payload) => {
  return recordStudioEditorSave('audio-package-build', null, audioStudioService().build(payload || {}));
});

handleIpc('desktop:audio-studio-choose-package', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose a Wwise package to inspect',
    properties: ['openFile'],
    filters: [{ name: 'Wwise packages', extensions: ['pck'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
  return { ok: true, inspection: audioStudioService().inspectPackage(result.filePaths[0]) };
});

handleIpc('desktop:audio-studio-import-package', (_event, payload) => {
  const source = String(payload && payload.source || '');
  return recordStudioEditorSave('audio-package-import', null, audioStudioService().importExistingPackage(source, payload || {}));
});

handleIpc('desktop:audio-studio-choose-query', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose a Wwise bank/query configuration',
    properties: ['openFile'],
    filters: [{ name: 'Audio query', extensions: ['audioquery', 'json'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
  return { ok: true, report: audioStudioService().inspectAudioQuery(result.filePaths[0]) };
});

handleIpc('desktop:audio-studio-choose-events', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose a Wwise event-name list',
    properties: ['openFile'],
    filters: [{ name: 'Event names', extensions: ['txt'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
  return { ok: true, report: audioStudioService().inspectEventNames(result.filePaths[0]) };
});

handleIpc('desktop:audio-studio-slot-catalog', () => {
  return audioStudioService().getAudioSlotCatalog();
});

handleIpc('desktop:audio-studio-allocate-slots', (_event, payload) => {
  return audioStudioService().allocateAudioSlots(payload || {});
});

handleIpc('desktop:audio-studio-register-ring-announcer', (_event, payload) => {
  const input = payload || {};
  const result = audioStudioService().registerRingAnnouncerChoice(input);
  if (input.dryRun) return result;
  return recordStudioEditorSave('audio-ring-announcer-choice', null, result);
});

handleIpc('desktop:converter-defaults', () => {
  return animationConverterService().getDefaults();
});

handleIpc('desktop:converter-conversion-matrix', () => {
  const file = path.join(APP_ROOT, 'data', 'conversion-matrix.json');
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    return { schema: 'aurora-forge-conversion-matrix-v1', sourceGames: [], targetGames: [], pairs: [], error: String(error.message || error) };
  }
});

handleIpc('desktop:converter-save-config', (_event, patch) => {
  return animationConverterService().saveConfig(patch || {});
});

handleIpc('desktop:converter-game-version', (_event, folder) => {
  return animationConverterService().gameVersion(folder);
});

handleIpc('desktop:converter-choose-folder', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose game folder',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  return { ok: true, path: result.filePaths[0] };
});

handleIpc('desktop:converter-choose-output', async () => {
  const result = await dialog.showSaveDialog({
    title: 'Save the new entry library CAK',
    defaultPath: 'aurora-2k26-library.cak',
    filters: [{ name: 'WWE CAK archive', extensions: ['cak'] }]
  });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  const target = result.filePath.toLowerCase().endsWith('.cak') ? result.filePath : result.filePath + '.cak';
  return { ok: true, path: target };
});

handleIpc('desktop:converter-extract', (_event, payload) => {
  return animationConverterService().extract19(payload || {});
});

async function fileSha256(filePath) {
  const hash = crypto.createHash('sha256');
  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', resolve);
    stream.on('error', reject);
  });
  return hash.digest('hex').toUpperCase();
}

handleIpc('desktop:converter-build', async (_event, payload) => {
  const built = animationConverterService().buildLibrary(payload || {});
  let sha256 = null;
  try { if (built && built.outputCak && fs.existsSync(built.outputCak)) sha256 = await fileSha256(built.outputCak); } catch (_error) { sha256 = null; }
  // A converted package is a produced artifact, not archive verification or game acceptance.
  return recordStudioEditorSave('converter-build', null, {
    ...built,
    root: built && built.outputCak,
    sha256,
    receipt: built ? { outputCak: built.outputCak, bytes: built.bytes, extracted: built.extracted, skeleton: built.skeleton, validation: built.validation } : null
  });
});


handleIpc('desktop:choose-project-folder', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose AuroraForge project folder',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths.length) return { ok: false };
  return { ok: true, path: result.filePaths[0] };
});

// One mods folder, automatic restore points, and folder checks. The UI asks for the
// folder once; every later call uses the saved choice.
handleIpc('desktop:mods-state', async () => ({ ok: true, state: modsWorkspace().getState() }));

// A chosen mods folder starts empty: the base tables only exist inside the game's
// own archives. Extract them from the user's install as soon as the folder is set,
// in the background, so no editor opens onto an empty workspace. The outcome lands
// in PROVISION-REPORT.json beside ModsGoHere and in a log in the app data folder.
// Fill a workspace from the bundled base tables before it is used. The app ships the
// required set, so this is a file copy (about a second); the game archives are only
// consulted for anything the bundle does not carry. A folder is never handed back to
// the user empty: if the base set cannot be completed, the caller reports why instead
// of remembering an unusable workspace.
function provisionWorkspaceNow(workspaceRoot) {
  const config = readToolConfig();
  const gameFolder = config.gameFolder && fs.existsSync(config.gameFolder) ? config.gameFolder : '';
  try {
    const report = workspaceProvisionService().provision({
      workspaceRoot,
      gameFolder,
      skeletonRoot: path.join(APP_ROOT, 'skeletons', '14000-base', 'BakeMe')
    });
    const counts = report.counts || {};
    const failed = (report.files || []).filter((file) => ['missing-from-game', 'skeleton-refused', 'refused'].includes(file.status));
    if (failed.length) {
      const needsGameFolder = failed.every((file) => file.status === 'missing-from-game');
      return {
        ok: false,
        counts,
        needsGameFolder,
        reason: needsGameFolder
          ? 'The bundled base tables do not cover every editor yet and no game folder is configured. Choose your WWE 2K26 folder in Setup, then choose the mods folder again.'
          : 'Some base tables could not be placed: ' + failed.map((file) => file.relative + ' (' + (file.reason || file.status) + ')').join('; ')
      };
    }
    return { ok: true, counts };
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    if (/no bakedfile/i.test(message)) {
      return { ok: false, needsGameFolder: true, reason: 'Choose your WWE 2K26 folder in Setup first so the base tables can be extracted from your own game.' };
    }
    return { ok: false, reason: message };
  }
}

function autoProvisionWorkspace(workspaceRoot) {
  try {
    const config = readToolConfig();
    const hasGameFolder = Boolean(config.gameFolder) && fs.existsSync(config.gameFolder);
    if (!hasGameFolder) {
      // The bundled base set covers every required table, so a workspace can be seeded before the
      // game folder is chosen. Skipping here is what left ModsGoHere empty.
      console.log('[workspace] no game folder yet; seeding from the bundled base set only');
    }
    const root = path.basename(String(workspaceRoot)).toLowerCase() === 'modsgohere'
      ? path.dirname(String(workspaceRoot))
      : String(workspaceRoot);
    const required = workspaceProvisionService().requiredFiles();
    const missing = required.filter((rel) => !fs.existsSync(path.join(root, 'ModsGoHere', ...rel.split('/'))));
    if (!missing.length) return;
    const logPath = path.join(app.getPath('userData'), 'workspace-provision.log');
    const record = (line) => {
      try { fs.appendFileSync(logPath, new Date().toISOString() + ' ' + line + '\n'); } catch (_error) { /* best effort */ }
      console.log('[workspace] ' + line);
    };
    record('provisioning ' + missing.length + ' missing base file(s) into ' + path.join(root, 'ModsGoHere'));
    setImmediate(() => {
      try {
        const report = workspaceProvisionService().provision({ workspaceRoot: root, gameFolder: hasGameFolder ? config.gameFolder : '' });
        record('provisioned ' + JSON.stringify(report.counts || {}));
      } catch (error) {
        record('provisioning failed: ' + (error && error.message ? error.message : String(error)));
      }
    });
  } catch (_error) {
    // Provisioning is best effort; the folder choice itself must still succeed.
  }
}

handleIpc('desktop:mods-create', async () => {
  // The user chooses where the folder goes. AuroraForge never assigns a location and
  // never creates a folder the user did not ask for.
  const result = await dialog.showOpenDialog({
    title: 'Choose where to create your mods folder',
    defaultPath: app.getPath('documents'),
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  const parent = result.filePaths[0];
  const workspaceRoot = path.basename(parent).toLowerCase() === 'modsgohere' ? path.dirname(parent) : parent;
  const provisioning = provisionWorkspaceNow(workspaceRoot);
  if (!provisioning.ok) return { ok: false, ...provisioning };
  const state = modsWorkspace().setRoot(path.join(workspaceRoot, 'ModsGoHere'));
  return { ok: true, state, provisioning };
});

handleIpc('desktop:mods-choose', async () => {
  const current = modsWorkspace().getState();
  const result = await dialog.showOpenDialog({
    title: 'Choose the folder your mods live in',
    defaultPath: current.modsGoHere || current.defaultRoot,
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  const chosen = path.resolve(result.filePaths[0]);
  const workspaceRoot = path.basename(chosen).toLowerCase() === 'modsgohere' ? path.dirname(chosen) : chosen;
  const provisioning = provisionWorkspaceNow(workspaceRoot);
  if (!provisioning.ok) return { ok: false, ...provisioning };
  const state = modsWorkspace().setRoot(chosen);
  return { ok: true, state, provisioning };
});

handleIpc('desktop:mods-open-folder', async () => {
  const state = modsWorkspace().requireRoot();
  const error = await shell.openPath(state.modsGoHere);
  return { ok: !error, error: error || null };
});

handleIpc('desktop:mods-backup-now', async () => {
  const snapshot = modsBackup().snapshot({ reason: 'manual', label: 'Manual restore point' });
  return { ok: true, snapshot, state: modsWorkspace().getState() };
});

handleIpc('desktop:mods-backups', async (_event, request) => ({
  ok: true,
  backups: modsBackup().list(request && request.limit)
}));

handleIpc('desktop:mods-restore', async (_event, request) => {
  if (!request || typeof request.id !== 'string' || request.confirm !== true) {
    throw new Error('Choose a restore point and confirm before restoring.');
  }
  return { ok: true, result: modsBackup().restore(request.id, { confirm: true }), state: modsWorkspace().getState() };
});

handleIpc('desktop:mods-verify', async () => ({ ok: true, report: modsVerifier().verify() }));

handleIpc('desktop:open-default-projects-folder', async () => {
  ensureDir(modsDefaultPath());
  const error = await shell.openPath(modsDefaultPath());
  return { ok: !error, error };
});

handleIpc('desktop:open-default-exports-folder', async () => {
  ensureDir(defaultExportsPath());
  const error = await shell.openPath(defaultExportsPath());
  return { ok: !error, error };
});

handleIpc('desktop:get-tool-config', async () => toolConfigForRenderer());

handleIpc('desktop:choose-tool-path', async (_event, toolId) => {
  assertKnownToolId(toolId);
  const definition = TOOL_DEFINITIONS[toolId];
  const result = await dialog.showOpenDialog({
    title: 'Choose ' + definition.label,
    properties: definition.kind === 'directory' ? ['openDirectory', 'createDirectory'] : ['openFile'],
    filters: definition.kind === 'file'
      ? [{ name: 'Applications', extensions: ['exe', 'cmd', 'bat'] }, { name: 'All files', extensions: ['*'] }]
      : undefined
  });
  if (result.canceled || !result.filePaths.length) return { ok: false };
  const selectedPath = path.resolve(result.filePaths[0]);
  if (!fs.existsSync(selectedPath)) throw new Error('Selected path does not exist.');
  const stat = fs.statSync(selectedPath);
  if (definition.kind === 'directory' && !stat.isDirectory()) throw new Error('A folder is required for this entry.');
  if (definition.kind === 'file' && !stat.isFile()) throw new Error('An executable file is required for this entry.');
  const config = readToolConfig();
  config[toolId] = selectedPath;
  writeToolConfig(config);
  if (toolId === 'gameFolder' || toolId === 'game25Folder') syncGameRoots(workshopServices().registry);
  return { ok: true, tool: toolConfigForRenderer()[toolId] };
});

handleIpc('desktop:clear-tool-path', async (_event, toolId) => {
  assertKnownToolId(toolId);
  const config = readToolConfig();
  delete config[toolId];
  writeToolConfig(config);
  if (toolId === 'gameFolder' || toolId === 'game25Folder') syncGameRoots(workshopServices().registry);
  return { ok: true, tool: toolConfigForRenderer()[toolId] };
});

handleIpc('desktop:open-configured-tool', async (_event, toolId) => {
  assertKnownToolId(toolId);
  const config = readToolConfig();
  const configuredPath = config[toolId];
  if (!configuredPath || !fs.existsSync(configuredPath)) throw new Error('Configure this tool or folder first.');
  const error = await shell.openPath(configuredPath);
  return { ok: !error, error };
});

handleIpc('desktop:check-aurora-loader', async () => {
  const config = readToolConfig();
  const gameFolder = config.gameFolder || '';
  const folderExists = Boolean(gameFolder && fs.existsSync(gameFolder) && fs.statSync(gameFolder).isDirectory());
  if (!folderExists) {
    return {
      ok: false,
      gameFolder,
      checks: [],
      summary: 'Choose the WWE 2K26 game folder first.'
    };
  }
  const gameExe = findCaseInsensitiveEntry(gameFolder, (entry) => entry.isFile() && /^wwe2k26.*\.exe$/i.test(entry.name));
  const loaderDll = findCaseInsensitiveEntry(gameFolder, (entry) => entry.isFile() && /^dinput8\.dll$/i.test(entry.name));
  const pluginsFolder = findCaseInsensitiveEntry(gameFolder, (entry) => entry.isDirectory() && /^plugins$/i.test(entry.name));
  const auroraPlugin = pluginsFolder ? findCaseInsensitiveEntry(pluginsFolder, (entry) => entry.isFile() && /^AuroraForge\.CAKModLoader\.ftrib$/i.test(entry.name)) : '';
  const checks = [
    { id: 'gameExe', label: 'WWE 2K26 executable', found: Boolean(gameExe), path: gameExe },
    { id: 'loaderDll', label: 'Aurora loader dinput8.dll', found: Boolean(loaderDll), path: loaderDll },
    { id: 'pluginsFolder', label: 'Plugins folder', found: Boolean(pluginsFolder), path: pluginsFolder },
    { id: 'auroraPlugin', label: 'AuroraForge.CAKModLoader.ftrib', found: Boolean(auroraPlugin), path: auroraPlugin }
  ];
  const foundCount = checks.filter((item) => item.found).length;
  return {
    ok: foundCount === checks.length,
    gameFolder,
    checks,
    summary: foundCount + ' of ' + checks.length + ' expected Aurora loader entries detected.'
  };
});

// --- Free loader installation (Setup) ------------------------------------
// The app carries the free loaders for WWE 2K26 and WWE 2K25 and installs them into
// the chosen game folder transactionally, with hash verification and backups.
const LOADER_GAMES = Object.freeze({
  wwe2k26: { label: 'WWE 2K26', bundle: 'wwe26-loader', folderKey: 'gameFolder', exe: /^wwe2k26.*\.exe$/i, running: () => isWwe2K26Running(), writeIndex: true },
  wwe2k25: { label: 'WWE 2K25', bundle: 'wwe2k25-loader', folderKey: 'game25Folder', exe: /^wwe2k25.*\.exe$/i, running: () => false, writeIndex: false }
});
function loaderGame(gameId) {
  return LOADER_GAMES[String(gameId || '')] || LOADER_GAMES.wwe2k26;
}
function loaderBundleInfo(gameId) {
  const game = loaderGame(gameId);
  const root = path.join(APP_ROOT, 'tools', game.bundle);
  const manifestPath = path.join(root, 'manifest.json');
  if (!fs.existsSync(manifestPath)) throw new Error(`This build does not contain the ${game.label} loader files. Reinstall AuroraForge.`);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest.schema !== 'aurora-forge-app-loader-bundle-v1' || !Array.isArray(manifest.files) || !manifest.files.length) {
    throw new Error('The bundled loader manifest is invalid.');
  }
  for (const record of manifest.files) {
    const source = path.join(root, ...String(record.relativePath).split('/'));
    if (!fs.existsSync(source) || !fs.statSync(source).isFile()) throw new Error(`The bundled loader file is missing: ${record.relativePath}`);
    const hash = crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex').toUpperCase();
    if (hash !== String(record.sha256).toUpperCase()) throw new Error(`The bundled loader file failed verification: ${record.relativePath}`);
  }
  return { root, manifest, version: manifest.loaderVersion || '', game };
}
function loaderGameFolder(gameId) {
  const game = loaderGame(gameId);
  const config = readToolConfig();
  const gameFolder = config[game.folderKey] || '';
  if (!gameFolder || !fs.existsSync(gameFolder) || !fs.statSync(gameFolder).isDirectory()) {
    throw new Error(`Choose the ${game.label} game folder in Setup first.`);
  }
  const exe = findCaseInsensitiveEntry(gameFolder, (entry) => entry.isFile() && game.exe.test(entry.name));
  if (!exe) throw new Error(`That folder does not contain the ${game.label} executable. Choose the ${game.label} game folder.`);
  return gameFolder;
}
function loaderInstallStatus(gameId) {
  const game = loaderGame(gameId);
  const bundle = loaderBundleInfo(gameId);
  let gameFolder = '';
  try { gameFolder = loaderGameFolder(gameId); } catch (error) {
    return { ok: false, gameId: game === LOADER_GAMES.wwe2k25 ? 'wwe2k25' : 'wwe2k26', gameLabel: game.label, gameFolder: (readToolConfig()[game.folderKey] || ''), loaderVersion: bundle.version, reason: error.message, files: [], installed: false, gameRunning: false };
  }
  const files = bundle.manifest.files.map((record) => {
    const target = path.join(gameFolder, ...String(record.relativePath).split('/'));
    let installed = '';
    try { if (fs.existsSync(target)) installed = crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex').toUpperCase(); } catch (_error) { installed = ''; }
    return {
      relativePath: record.relativePath,
      expected: String(record.sha256).toUpperCase(),
      installed,
      state: !installed ? 'missing' : installed === String(record.sha256).toUpperCase() ? 'current' : 'different'
    };
  });
  return { ok: true, gameId: game === LOADER_GAMES.wwe2k25 ? 'wwe2k25' : 'wwe2k26', gameLabel: game.label, gameFolder, loaderVersion: bundle.version, files, installed: files.every((file) => file.state === 'current'), gameRunning: game.running() };
}
function installAppLoaders(gameId, request) {
  const game = loaderGame(gameId);
  if (game.running()) throw new Error(`Close ${game.label} before installing the loader.`);
  if (gameId !== 'wwe2k25') importGate().assertInstallAllowed(gameId, request && request.gateId);
  const gameFolder = loaderGameFolder(gameId);
  const bundle = loaderBundleInfo(gameId);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupRoot = path.join(gameFolder, `aurora-loader-backup-${stamp}`);
  const installed = [];
  const backups = [];
  for (const record of bundle.manifest.files) {
    const relative = String(record.relativePath);
    const source = path.join(bundle.root, ...relative.split('/'));
    const target = path.join(gameFolder, ...relative.split('/'));
    if (fs.existsSync(target)) {
      const stat = fs.lstatSync(target);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`Refusing to replace a non-regular file: ${target}`);
      const current = crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex').toUpperCase();
      if (current !== String(record.sha256).toUpperCase()) {
        const backup = path.join(backupRoot, ...relative.split('/'));
        fs.mkdirSync(path.dirname(backup), { recursive: true });
        fs.copyFileSync(target, backup);
        backups.push(backup);
      }
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const temporary = `${target}.aurora-${process.pid}.tmp`;
    fs.copyFileSync(source, temporary);
    try { fs.renameSync(temporary, target); }
    catch (error) { try { fs.unlinkSync(temporary); } catch (_e) {} throw error; }
    const written = crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex').toUpperCase();
    if (written !== String(record.sha256).toUpperCase()) throw new Error(`The installed loader file did not verify: ${relative}`);
    installed.push({ relativePath: relative, sha256: written });
  }
  let cakIndex = null;
  // Older CAKs are dropped here; the app selects this folder for imports.
  const importsFolder = path.join(gameFolder, 'imports');
  fs.mkdirSync(importsFolder, { recursive: true });
  if (game.writeIndex) {
    // The loader still decides whether to mount at game start. The app can at
    // least refuse to finish a loader install when it cannot write and verify
    // the index the loader consumes; a missing/corrupt index is not a success.
    let indexResult;
    try { indexResult = workshopServices().modManifest.ensureIndex(); }
    catch (indexError) { throw new Error('The loader CAK index could not be written: ' + String(indexError.message || indexError) + '. Restore the mods folder or re-run Setup before installing the loader.'); }
    if (!indexResult || !indexResult.ok || !indexResult.index || !indexResult.index.ok) {
      throw new Error('The loader CAK index could not be verified (' + String((indexResult && indexResult.reason) || 'no index') + '). Restore the mods folder or re-run Setup before installing the loader.');
    }
    cakIndex = indexResult;
  }
  return { ok: true, gameId: game === LOADER_GAMES.wwe2k25 ? 'wwe2k25' : 'wwe2k26', gameLabel: game.label, gameFolder, importsFolder, loaderVersion: bundle.version, installed, backups, logPath: path.join(gameFolder, 'DataCtrlLink.log'), cakIndex };
}
handleIpc('desktop:loaders-status', async (_event, gameId) => loaderInstallStatus(gameId));
handleIpc('desktop:loaders-install', async (_event, gameId, request) => installAppLoaders(gameId, request));

// Hide/Unlock editor: opens a .hidelink.jsfb as sections + entries and writes a new copy.
handleIpc('desktop:hidelink-open', async () => {
  const picked = await dialog.showOpenDialog({
    title: 'Open a Hide/Unlock table',
    properties: ['openFile'],
    filters: [{ name: 'Hide table', extensions: ['jsfb'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (picked.canceled || !picked.filePaths.length) return { ok: false, reason: 'No file chosen.' };
  const service = require('./services/hidelink-editor-service');
  return { ok: true, model: service.read(picked.filePaths[0], { entriesPerSection: 200 }) };
});

handleIpc('desktop:hidelink-save', async (_event, request) => {
  const input = request || {};
  const source = String(input.source || '');
  if (!source) return { ok: false, reason: 'Open a file first.' };
  const picked = await dialog.showSaveDialog({
    title: 'Save the edited table as a new file',
    defaultPath: source.replace(/\.jsfb$/i, '') + '.edited.jsfb',
    filters: [{ name: 'Hide table', extensions: ['jsfb'] }]
  });
  if (picked.canceled || !picked.filePath) return { ok: false, reason: 'Not saved.' };
  const service = require('./services/hidelink-editor-service');
  return service.write(source, picked.filePath, Array.isArray(input.patches) ? input.patches : []);
});

handleIpc('desktop:dds-converter-status', async () => {
  const resolved = resolveTexconvPath();
  return { ready: Boolean(resolved.path), path: resolved.path, source: resolved.source, reason: resolved.reason || '' };
});

handleIpc('desktop:cak-explorer-status', async () => {
  const config = readToolConfig();
  const gameFolder = config.gameFolder || '';
  const helper = cakHelperPath();
  const oodle = resolveOodlePath();
  let archives = [];
  if (gameFolder && fs.existsSync(gameFolder) && fs.statSync(gameFolder).isDirectory()) {
    archives = fs.readdirSync(gameFolder, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.cak$/i.test(entry.name))
      .map((entry) => ({ name: entry.name, path: path.join(gameFolder, entry.name), bytes: fs.statSync(path.join(gameFolder, entry.name)).size }))
      .sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true }));
  }
  return { ready: process.platform === 'win32' && fs.existsSync(helper), extractionSupported: process.platform === 'win32', platform: process.platform, gameFolder, oodle, archives, dictionaryEntries: Object.keys(readCakDictionary()).length };
});

handleIpc('desktop:cak-explorer-choose-archive', async () => {
  const config = readToolConfig();
  const result = await dialog.showOpenDialog({
    title: 'Choose a WWE 2K26 CAK archive',
    defaultPath: config.gameFolder || undefined,
    properties: ['openFile'],
    filters: [{ name: 'WWE 2K archives', extensions: ['cak'] }]
  });
  if (result.canceled || !result.filePaths.length) return { ok: false };
  return { ok: true, path: path.resolve(result.filePaths[0]) };
});

handleIpc('desktop:cak-explorer-open', async (_event, archivePath, gameVersion) => {
  const selected = path.resolve(String(archivePath || ''));
  currentCakSession = openCakAny(selected, { gameVersion });
  return {
    ok: true,
    backend: currentCakSession.backend || 'js-reader',
    detected: {
      format: currentCakSession.format || (currentCakSession.versionMajor ? `FDIR ${currentCakSession.versionMajor}.${currentCakSession.versionMinor}` : ''),
      game: currentCakSession.game || '',
      versionMajor: currentCakSession.versionMajor,
      versionMinor: currentCakSession.versionMinor
    },
    summary: cakReader.publicSummary(currentCakSession),
    results: cakReader.searchFiles(currentCakSession, { scope: 'resolved' })
  };
});

handleIpc('desktop:cak-explorer-open-all', async (_event, gameVersion) => {
  const gameFolder = readToolConfig().gameFolder || '';
  if (!gameFolder || !fs.existsSync(gameFolder) || !fs.statSync(gameFolder).isDirectory()) throw new Error('Choose your game folder at the top of the extractor first.');
  const archivePaths = fs.readdirSync(gameFolder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.cak$/i.test(entry.name))
    .map((entry) => path.join(gameFolder, entry.name))
    .sort((left, right) => path.basename(left).localeCompare(path.basename(right), undefined, { numeric: true }));
  if (!archivePaths.length) throw new Error('No .cak archives were found in the configured game folder.');
  const dictionary = readCakDictionary();
  const sessions = [];
  const rejectedArchives = [];
  for (const archivePath of archivePaths) {
    try { sessions.push(openCakAny(archivePath, { gameVersion })); }
    catch (error) { rejectedArchives.push({ archive: path.basename(archivePath), error: error.message }); }
  }
  if (!sessions.length) throw new Error('Every CAK archive was rejected by the safety checks. No archive was opened.');
  const files = [];
  const folders = [];
  for (const session of sessions) {
    const folderOffset = folders.length;
    folders.push(...session.folders.map((folder) => ({ ...folder, archiveName: session.archiveName })));
    for (const file of session.files) files.push({
      ...file,
      id: files.length,
      sourceId: file.id,
      sourceArchivePath: session.archivePath,
      sourceArchiveName: session.archiveName,
      sourceArchiveKey: session.key,
      folderIndex: folderOffset + file.folderIndex
    });
  }
  currentCakSession = {
    archiveName: `All ${sessions.length} game archives`,
    archivePath: gameFolder,
    archiveSize: sessions.reduce((sum, session) => sum + session.archiveSize, 0),
    files,
    folders,
    sessions,
    keyRecovered: sessions.some((session) => session.keyRecovered),
    warnings: [
      ...sessions.flatMap((session) => session.warnings.map((warning) => `${session.archiveName}: ${warning}`)),
      ...rejectedArchives.map((item) => `${item.archive}: rejected safely — ${item.error}`)
    ]
  };
  return { ok: true, archiveCount: sessions.length, rejectedArchives, summary: cakReader.publicSummary(currentCakSession), results: cakReader.searchFiles(currentCakSession, { scope: 'all' }) };
});

handleIpc('desktop:cak-explorer-search', async (_event, options) => {
  if (!currentCakSession) throw new Error('Open a CAK archive first.');
  return cakReader.searchFiles(currentCakSession, options || {});
});

handleIpc('desktop:cak-explorer-choose-output', async () => {
  const result = await dialog.showOpenDialog({ title: 'Choose a separate extraction folder', properties: ['openDirectory', 'createDirectory'] });
  if (result.canceled || !result.filePaths.length) return { ok: false };
  const selected = path.resolve(result.filePaths[0]);
  const gameFolder = readToolConfig().gameFolder || '';
  if (gameFolder && (selected.toLowerCase() === path.resolve(gameFolder).toLowerCase() || selected.toLowerCase().startsWith(path.resolve(gameFolder).toLowerCase() + path.sep))) {
    throw new Error('Choose an extraction folder outside the WWE 2K26 game folder.');
  }
  return { ok: true, path: selected };
});

handleIpc('desktop:cak-explorer-extract', async (_event, payload) => {
  if (process.platform !== 'win32') throw new Error('Native CAK extraction is currently Windows-only because WWE 2K26 supplies a Windows Oodle library. Linux can still browse and search the archive catalog safely.');
  if (!currentCakSession) throw new Error('Open a CAK archive first.');
  const ids = [...new Set(payload && payload.all ? currentCakSession.files.filter((file) => file && file.nameResolved && file.extractable !== false).map((file) => Number(file.id)) : (Array.isArray(payload && payload.ids) ? payload.ids.map(Number) : []))];
  if (!ids.length || (!(payload && payload.all) && ids.length > 5000)) throw new Error('Choose between 1 and 5,000 files per extraction job.');
  const outputRoot = path.resolve(String(payload && payload.outputRoot || ''));
  if (!fs.existsSync(outputRoot) || !fs.statSync(outputRoot).isDirectory()) throw new Error('Choose a valid extraction folder.');
  const config = readToolConfig();
  if (config.gameFolder && (outputRoot.toLowerCase() === path.resolve(config.gameFolder).toLowerCase() || outputRoot.toLowerCase().startsWith(path.resolve(config.gameFolder).toLowerCase() + path.sep))) throw new Error('Extraction into the game folder is blocked.');
  const files = ids.map((id) => currentCakSession.files[id]).filter(Boolean);
  if (files.length !== ids.length) throw new Error('One or more selected entries no longer exist. Reopen the archive.');
  if (files.some((file) => !file.extractable)) throw new Error('One or more selected catalog entries store their payload in another archive and cannot be extracted from this CAK alone.');
  const v93Files = files.filter((file) => file.sourceBackend === 'v93');
  const helperFiles = files.filter((file) => file.sourceBackend !== 'v93');
  const totalBytes = files.reduce((sum, file) => sum + file.expandedSize, 0);
  if (!(payload && payload.all) && totalBytes > 20 * 1024 * 1024 * 1024) throw new Error('This extraction job is larger than 20 GB. Choose a smaller group.');
  if (typeof fs.statfsSync === 'function') {
    const storage = fs.statfsSync(outputRoot);
    const freeBytes = Number(storage.bavail) * Number(storage.bsize);
    if (freeBytes < totalBytes + 64 * 1024 * 1024) throw new Error('The output drive does not have enough free space for this extraction job.');
  }
  const oodlePath = helperFiles.length ? resolveOodlePath(helperFiles[0].sourceArchivePath || currentCakSession.archivePath) : '';
  if (helperFiles.some((file) => file.compressed) && !oodlePath) throw new Error('oo2core_9_win64.dll was not found. Choose the game folder at the top of the extractor.');
  const helper = cakHelperPath();
  if (helperFiles.length && !fs.existsSync(helper)) throw new Error('The included AuroraForge extraction helper is missing.');
  const groups = new Map();
  for (const file of helperFiles) {
    const archivePath = file.sourceArchivePath || currentCakSession.archivePath;
    if (!groups.has(archivePath)) groups.set(archivePath, []);
    groups.get(archivePath).push(file);
  }
  const results = [];
  if (v93Files.length) {
    const nativeTool = cakV93ToolPath();
    if (!fs.existsSync(nativeTool)) throw new Error('The bundled FDIR 9.3 backend is missing from this build.');
    const nativeOodle = cakV93OodlePath();
    const v93Groups = new Map();
    for (const file of v93Files) {
      const key = file.sourceArchivePath || currentCakSession.archivePath;
      if (!v93Groups.has(key)) v93Groups.set(key, []);
      v93Groups.get(key).push(file);
    }
    for (const [archivePath, archiveFiles] of v93Groups) {
      const fullArchive = Boolean(payload && payload.all);
      if (fullArchive) {
        try {
          cakBackend.extractAll(archivePath, outputRoot, nativeTool, nativeOodle);
          for (const file of archiveFiles) {
            results.push({ ok: true, id: file.id, archive: path.basename(archivePath), path: path.join(outputRoot, ...String(file.nativeName || file.name).split('/')), bytes: file.expandedSize });
          }
        } catch (error) {
          for (const file of archiveFiles) {
            results.push({ ok: false, id: file.id, archive: path.basename(archivePath), path: '', bytes: 0, error: String((error && error.message) || error) });
          }
        }
      } else {
        for (const file of archiveFiles) {
          try {
            cakBackend.extractFile(archivePath, String(file.nativeName || file.name), outputRoot, nativeTool, nativeOodle);
            results.push({ ok: true, id: file.id, archive: path.basename(archivePath), path: path.join(outputRoot, ...String(file.nativeName || file.name).split('/')), bytes: file.expandedSize });
          } catch (error) {
            results.push({ ok: false, id: file.id, archive: path.basename(archivePath), path: '', bytes: 0, error: String((error && error.message) || error) });
          }
        }
      }
    }
  }
  for (const [archivePath, archiveFiles] of groups) {
    const request = {
      archivePath,
      oodlePath: resolveOodlePath(archivePath),
      outputRoot,
      archiveKey: archiveFiles[0].sourceArchiveKey === undefined ? currentCakSession.key : archiveFiles[0].sourceArchiveKey,
      overwrite: Boolean(payload && payload.overwrite),
      entries: archiveFiles.map((file) => ({ id: file.sourceId === undefined ? file.id : file.sourceId, offset: Number(file.offset), storedSize: file.storedSize, expandedSize: file.expandedSize, compressed: file.compressed, protected: file.protected, relativePath: file.name }))
    };
    const requestPath = path.join(app.getPath('temp'), `aurora-cak-${process.pid}-${Date.now()}-${results.length}.json`);
    fs.writeFileSync(requestPath, JSON.stringify(request), 'utf8');
    try {
      const run = await runNativeProcess(helper, [requestPath]);
      let parsed;
      try { parsed = JSON.parse(String(run.stdout || '').trim()); } catch (_error) { throw new Error((run.stderr || run.stdout || 'The extraction helper returned no readable report.').trim()); }
      results.push(...(parsed.results || []).map((item) => ({ ok: Boolean(item.Ok), id: item.Id, archive: path.basename(archivePath), path: item.Path || '', bytes: item.Bytes || 0, error: item.Error || '' })));
    } finally { try { fs.unlinkSync(requestPath); } catch (_error) {} }
  }
    // 2K26 stores texture payloads as bare block-compressed data with no header, so a
    // freshly extracted `.dds` would not open. Give each one a real header; use
    // _textures.tdb for exact metadata when the archive ships it.
    const textureTool = animationToolPath('texture-raw-to-dds.js');
    if (textureTool) {
      try {
        const { parseTextureDatabase, finalizeTexturePayload } = require(textureTool);
        let database = null;
        const tdb = results.find((item) => item.ok && /_textures\.tdb$/i.test(item.path));
        if (tdb && fs.existsSync(tdb.path)) {
          try { database = parseTextureDatabase(fs.readFileSync(tdb.path)); } catch (_error) { database = null; }
        }
        for (const item of results) {
          if (!item.ok || !/\.(dds|tex)$/i.test(item.path) || !fs.existsSync(item.path)) continue;
          try {
            const raw = fs.readFileSync(item.path);
            if (raw.length >= 4 && raw.toString('ascii', 0, 4) === 'DDS ') continue;
            const relative = path.relative(outputRoot, item.path).split(path.sep).join('/');
            const built = finalizeTexturePayload(raw, { virtualPath: relative, database });
            fs.writeFileSync(item.path, built.buffer);
            item.texture = { width: built.width, height: built.height, mips: built.mips, format: built.format, source: built.source };
          } catch (error) {
            item.textureError = String(error.message || error);
          }
        }
      } catch (error) {
        console.log('texture finalize skipped: ' + String(error.message || error));
      }
    }

    const succeeded = results.filter((item) => item.ok).length;
    lastCakOutputDir = outputRoot;
    const report = [
      'AuroraForge CAK Extraction Report', '',
      'Archive source: ' + currentCakSession.archivePath,
      'Output: ' + outputRoot,
      `Requested: ${files.length}`, `Succeeded: ${succeeded}`, `Failed: ${results.length - succeeded}`, '',
      ...results.map((item) => item.ok ? `OK  ${item.archive || currentCakSession.archiveName}  ${item.id}  ${item.bytes} bytes  ${item.path}` : `FAILED  ${item.archive || currentCakSession.archiveName}  ${item.id}  ${item.error}`)
    ].join('\n');
    fs.writeFileSync(path.join(outputRoot, 'Aurora_Forge_Extraction_Report.txt'), report + '\n', 'utf8');
    return { ok: succeeded === results.length, succeeded, failed: results.length - succeeded, total: results.length, outputRoot, results };
});

handleIpc('desktop:cak-explorer-open-output', async () => {
  if (!lastCakOutputDir || !fs.existsSync(lastCakOutputDir)) throw new Error('No extraction output folder is available yet.');
  const error = await shell.openPath(lastCakOutputDir);
  return { ok: !error, error };
});

handleIpc('desktop:pac19-status', async () => {
  const gameFolder = pac19GameFolder();
  const helper = pac19HelperPath();
  const oodle = pac19OodlePath();
  const executable = gameFolder ? path.join(gameFolder, 'WWE2K19_x64.exe') : '';
  const ready = Boolean(gameFolder && fs.existsSync(executable) && oodle && fs.existsSync(helper));
  return {
    ready, gameFolder, oodle, helperReady: fs.existsSync(helper),
    message: ready
      ? 'WWE 2K19, its Oodle library, and the AuroraForge PAC helper are ready.'
      : !fs.existsSync(helper)
        ? 'The PAC helper source is present but its executable still needs to be compiled.'
        : !gameFolder ? 'Choose your WWE 2K19 installation folder.' : 'The selected folder must contain WWE2K19_x64.exe and oo2core_6_win64.dll.'
  };
});

handleIpc('desktop:pac19-choose-game-folder', async () => {
  const result = await dialog.showOpenDialog({ title: 'Choose the WWE 2K19 game folder', defaultPath: pac19GameFolder() || undefined, properties: ['openDirectory'] });
  if (result.canceled || !result.filePaths[0]) return { ok: false };
  const selected = path.resolve(result.filePaths[0]);
  if (!fs.existsSync(path.join(selected, 'WWE2K19_x64.exe')) || !fs.existsSync(path.join(selected, 'oo2core_6_win64.dll'))) throw new Error('Choose the folder containing WWE2K19_x64.exe and oo2core_6_win64.dll.');
  const config = readToolConfig();
  config.game19Folder = selected;
  writeToolConfig(config);
  return { ok: true, path: selected };
});

handleIpc('desktop:pac19-choose-archive', async () => {
  const gameFolder = pac19GameFolder();
  const result = await dialog.showOpenDialog({
    title: 'Choose a WWE 2K19 PAC', defaultPath: gameFolder ? path.join(gameFolder, 'pac') : undefined, properties: ['openFile'],
    filters: [{ name: 'WWE PAC archives', extensions: ['pac'] }, { name: 'All files', extensions: ['*'] }]
  });
  return result.canceled || !result.filePaths[0] ? { ok: false } : { ok: true, path: path.resolve(result.filePaths[0]) };
});

handleIpc('desktop:pac19-open', async (_event, archivePath) => {
  const selected = path.resolve(String(archivePath || ''));
  const response = await runPac19Helper({ action: 'inspect', archivePath: selected });
  currentPac19Archive = selected;
  return response;
});

handleIpc('desktop:pac19-preview', async (_event, payload) => {
  if (!currentPac19Archive) throw new Error('Open a PAC before previewing export files.');
  return runPac19Helper({ action: 'preview', archivePath: currentPac19Archive, oodlePath: pac19OodlePath(currentPac19Archive), entryIds: payload?.entryIds || [] });
});

handleIpc('desktop:pac19-choose-output', async () => {
  const result = await dialog.showOpenDialog({ title: 'Choose a separate extraction folder', defaultPath: lastPac19OutputDir || app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] });
  if (result.canceled || !result.filePaths[0]) return { ok: false };
  lastPac19OutputDir = path.resolve(result.filePaths[0]);
  return { ok: true, path: lastPac19OutputDir };
});

handleIpc('desktop:pac19-extract', async (_event, payload) => {
  if (!currentPac19Archive) throw new Error('Open a PAC before extracting files.');
  const outputRoot = path.resolve(String(payload?.outputRoot || ''));
  const response = await runPac19Helper({ action: 'extract', archivePath: currentPac19Archive, oodlePath: pac19OodlePath(currentPac19Archive), outputRoot, entryIds: payload?.entryIds || [], overwrite: Boolean(payload?.overwrite) });
  lastPac19OutputDir = outputRoot;
  return response;
});

handleIpc('desktop:pac19-open-output', async () => {
  if (!lastPac19OutputDir || !fs.existsSync(lastPac19OutputDir)) throw new Error('No PAC output folder is available yet.');
  const error = await shell.openPath(lastPac19OutputDir);
  if (error) throw new Error(error);
  return { ok: true };
});

handleIpc('desktop:pac19-choose-replacement', async () => {
  const result = await dialog.showOpenDialog({ title: 'Choose the edited replacement file', properties: ['openFile'], filters: [{ name: 'All files', extensions: ['*'] }] });
  return result.canceled || !result.filePaths[0] ? { ok: false } : { ok: true, path: path.resolve(result.filePaths[0]) };
});

handleIpc('desktop:pac19-replace', async (_event, payload) => {
  if (!currentPac19Archive) throw new Error('Open a PAC before building a replacement.');
  const parsed = path.parse(currentPac19Archive);
  const result = await dialog.showSaveDialog({ title: 'Save the rebuilt PAC as a new file', defaultPath: path.join(parsed.dir, `${parsed.name}_aurora${parsed.ext || '.pac'}`), filters: [{ name: 'WWE PAC archives', extensions: ['pac'] }] });
  if (result.canceled || !result.filePath) return { ok: false };
  const outputPath = result.filePath.toLowerCase().endsWith('.pac') ? result.filePath : result.filePath + '.pac';
  const response = await runPac19Helper({ action: 'replace', archivePath: currentPac19Archive, oodlePath: pac19OodlePath(currentPac19Archive), entryId: payload?.entryId, replacementPath: payload?.replacementPath, outputPath });
  lastPac19OutputDir = path.dirname(outputPath);
  return response;
});

handleIpc('desktop:cak20-status', async () => {
  const gameFolder = cak20GameFolder();
  const executable = gameFolder ? path.join(gameFolder, 'WWE2K20_x64.exe') : '';
  const oodle = cak20OodlePath();
  const archives = cak20ArchiveSummary();
  const installReady = Boolean(gameFolder && fs.existsSync(executable) && oodle && archives.length);
  return {
    ready: installReady,
    engineReady: installReady,
    rebuildReady: false,
    gameFolder,
    executable: fs.existsSync(executable) ? executable : '',
    oodle,
    archives,
    message: installReady
      ? 'WWE 2K20 is detected. Load the decoded CAK file list, choose an output folder, and extract verified file families.'
      : !gameFolder
        ? 'Choose your WWE 2K20 installation folder.'
        : 'The selected folder must contain WWE2K20_x64.exe, oo2core_7_win64.dll, and bakedfile*.cak archives.'
  };
});

handleIpc('desktop:cak20-list-files', async (_event, options) => {
  const query = String(options && options.query || '').trim().toLowerCase();
  const archiveFilter = String(options && options.archiveName || '').trim().toLowerCase();
  const sessions = openCak20Sessions();
  const items = [];
  let totalDecoded = 0;
  let totalMatches = 0;
  let extractableMatches = 0;
  for (const session of sessions) {
    totalDecoded += session.files.length;
    if (archiveFilter && session.archiveName.toLowerCase() !== archiveFilter) continue;
    for (const file of session.files) {
      const summary = cak20FileSummary(session, file);
      if (query && !summary.name.toLowerCase().includes(query) && !summary.type.toLowerCase().includes(query)) continue;
      totalMatches += 1;
      if (summary.extractable) extractableMatches += 1;
      if (items.length < 500) items.push(summary);
    }
  }
  return {
    ok: true,
    archives: sessions.map((session) => cak20Reader.publicSummary(session)),
    items,
    totalDecoded,
    totalMatches,
    extractableMatches,
    totalShown: items.length,
    truncated: totalMatches > items.length
  };
});

handleIpc('desktop:cak20-choose-output', async () => {
  const result = await dialog.showOpenDialog({ title: 'Choose a separate WWE 2K20 extraction folder', properties: ['openDirectory', 'createDirectory'] });
  if (result.canceled || !result.filePaths.length) return { ok: false };
  const selected = path.resolve(result.filePaths[0]);
  const gameFolder = cak20GameFolder();
  if (gameFolder && isPathInside(selected, gameFolder)) throw new Error('Choose an extraction folder outside the WWE 2K20 game folder.');
  lastCak20OutputDir = selected;
  return { ok: true, path: selected };
});

handleIpc('desktop:cak20-extract', async (_event, payload) => {
  const outputRoot = path.resolve(String(payload && payload.outputRoot || lastCak20OutputDir || ''));
  if (!outputRoot || !fs.existsSync(outputRoot) || !fs.statSync(outputRoot).isDirectory()) throw new Error('Choose a valid extraction folder.');
  const gameFolder = cak20GameFolder();
  if (gameFolder && isPathInside(outputRoot, gameFolder)) throw new Error('Extraction into the WWE 2K20 game folder is blocked.');
  const extractAll = Boolean(payload && payload.all);
  const selected = Array.isArray(payload && payload.entries) ? payload.entries : [];
  if (!extractAll && (!selected.length || selected.length > 5000)) throw new Error('Choose between 1 and 5,000 files per extraction job.');
  const wanted = extractAll ? null : new Map(selected.map((entry) => [`${String(entry.archiveName || '').toLowerCase()}::${Number(entry.id)}`, entry]));
  const sessions = openCak20Sessions();
  const results = [];
  let requested = extractAll ? 0 : selected.length;
  let totalBytes = 0;
  for (const session of sessions) {
    for (const file of session.files) {
      const key = `${session.archiveName.toLowerCase()}::${file.id}`;
      if (wanted && !wanted.has(key)) continue;
      const expected = cak20Reader.expectedFirstWord(file);
      if (extractAll && (!file.extractable || !expected)) continue;
      if (extractAll) requested += 1;
      if (!file.extractable || !expected) {
        results.push({ ok: false, archive: session.archiveName, id: file.id, error: 'This entry needs one more decode rule before extraction.' });
        continue;
      }
      totalBytes += file.storedSize;
      const relative = safeCak20RelativePath(file);
      const targetPath = path.resolve(outputRoot, relative);
      if (!isPathInside(targetPath, outputRoot)) throw new Error('A selected file tried to write outside the output folder.');
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      if (fs.existsSync(targetPath) && !(payload && payload.overwrite)) {
        results.push({ ok: false, archive: session.archiveName, id: file.id, path: targetPath, error: 'File already exists. Enable overwrite or choose another folder.' });
        continue;
      }
      const data = cak20Reader.extractFile(session, file);
      fs.writeFileSync(targetPath, data);
      results.push({ ok: true, archive: session.archiveName, id: file.id, path: targetPath, bytes: data.length, rule: file.decodeSeedSource || '' });
    }
  }
  if (extractAll && requested < 1) throw new Error('No verified WWE 2K20 files are available to extract yet.');
  const missing = requested - results.length;
  for (let index = 0; index < missing; index += 1) results.push({ ok: false, error: 'One selected entry was not found. Refresh the list and try again.' });
  const succeeded = results.filter((item) => item.ok).length;
  lastCak20OutputDir = outputRoot;
  const report = [
    'AuroraForge WWE 2K20 CAK Extraction Report', '',
    'Game folder: ' + gameFolder,
    'Output: ' + outputRoot,
    `Requested: ${requested}`, `Succeeded: ${succeeded}`, `Failed: ${results.length - succeeded}`, '',
    ...results.map((item) => item.ok ? `OK  ${item.archive}  ${item.id}  ${item.bytes} bytes  ${item.path}` : `FAILED  ${item.archive || ''}  ${item.id || ''}  ${item.error}`)
  ].join('\n');
  fs.writeFileSync(path.join(outputRoot, 'Aurora_Forge_WWE2K20_Extraction_Report.txt'), report + '\n', 'utf8');
  return { ok: succeeded === results.length, succeeded, failed: results.length - succeeded, total: results.length, outputRoot, results };
});

handleIpc('desktop:cak20-open-output', async () => {
  if (!lastCak20OutputDir || !fs.existsSync(lastCak20OutputDir)) throw new Error('No WWE 2K20 extraction output folder is available yet.');
  const error = await shell.openPath(lastCak20OutputDir);
  return { ok: !error, error };
});

handleIpc('desktop:cak20-choose-game-folder', async () => {
  const result = await dialog.showOpenDialog({ title: 'Choose the WWE 2K20 game folder', defaultPath: cak20GameFolder() || undefined, properties: ['openDirectory'] });
  if (result.canceled || !result.filePaths[0]) return { ok: false };
  const selected = path.resolve(result.filePaths[0]);
  const exe = path.join(selected, 'WWE2K20_x64.exe');
  const oodle = path.join(selected, 'oo2core_7_win64.dll');
  const archives = fs.existsSync(selected) && fs.statSync(selected).isDirectory()
    ? fs.readdirSync(selected, { withFileTypes: true }).filter((entry) => entry.isFile() && /\.cak$/i.test(entry.name))
    : [];
  if (!fs.existsSync(exe) || !fs.existsSync(oodle) || !archives.length) {
    throw new Error('Choose the folder containing WWE2K20_x64.exe, oo2core_7_win64.dll, and bakedfile*.cak archives.');
  }
  const config = readToolConfig();
  config.game20Folder = selected;
  writeToolConfig(config);
  return { ok: true, path: selected };
});

handleIpc('desktop:repackager-choose-source', async () => {
  const result = await dialog.showOpenDialog({ title: 'Choose the BakeMe or complete ModsGoHere payload folder to package', properties: ['openDirectory'] });
  return result.canceled || !result.filePaths.length ? { ok: false } : { ok: true, path: path.resolve(result.filePaths[0]) };
});

handleIpc('desktop:repackager-build', async (_event, sourceRoot) => {
  const source = path.resolve(String(sourceRoot || ''));
  if (!fs.existsSync(source) || !fs.statSync(source).isDirectory()) throw new Error('Choose a readable BakeMe folder first.');
  const result = await dialog.showSaveDialog({ title: 'Save the new CAK archive', defaultPath: path.basename(source).replace(/^bakeme(?:_|-)?/i, '') || 'AuroraForge-Mod', filters: [{ name: 'WWE 2K26 CAK archive', extensions: ['cak'] }] });
  if (result.canceled || !result.filePath) return { ok: false };
  const built = archiveRepackager.buildCak(source, result.filePath.endsWith('.cak') ? result.filePath : result.filePath + '.cak');
  lastBuiltCakPath = built.outputPath;
  lastBuiltCakSource = source;
  let sha256 = null;
  try { sha256 = await fileSha256(built.outputPath); } catch (_error) { sha256 = null; }
  const receipt = {
    outputPath: built.outputPath,
    bytes: built.bytes,
    fileCount: built.fileCount,
    folderCount: built.folderCount,
    verified: Boolean(built.verified),
    payloadVerified: Boolean(built.payloadVerified),
    textureDatabase: built.textureDatabase || null,
    warnings: built.warnings || []
  };
  // A bake is a produced artifact, not archive verification and not game acceptance.
  return { ok: true, ...recordStudioEditorSave('cak-bake', null, { ...built, root: built.outputPath, sha256, receipt }) };
});

handleIpc('desktop:repackager-verify', async () => {
  if (!lastBuiltCakPath || !fs.existsSync(lastBuiltCakPath)) throw new Error('Build a new CAK first.');
  if (!lastBuiltCakSource || !fs.existsSync(lastBuiltCakSource)) throw new Error('The BakeMe source folder is no longer available for byte-for-byte verification.');
  const expected = archiveRepackager.prepareScanPayloads(archiveRepackager.scanBakeFolder(lastBuiltCakSource), { oodlePath: resolveOodlePath(), helperPath: cakHelperPath() });
  return { ok: true, ...archiveRepackager.verifyCak(lastBuiltCakPath, expected), outputPath: lastBuiltCakPath };
});

handleIpc('desktop:repackager-open-output', async () => {
  if (!lastBuiltCakPath || !fs.existsSync(lastBuiltCakPath)) throw new Error('Build a new CAK first.');
  const error = await shell.openPath(path.dirname(lastBuiltCakPath));
  return { ok: !error, error };
});

handleIpc('desktop:dds-converter-choose-inputs', async (_event, mode) => {
  const normalizedMode = mode === 'png-to-dds' ? 'png-to-dds' : 'dds-to-png';
  const extension = normalizedMode === 'png-to-dds' ? 'png' : 'dds';
  const result = await dialog.showOpenDialog({
    title: normalizedMode === 'png-to-dds' ? 'Choose PNG files to convert' : 'Choose DDS files to convert',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: extension.toUpperCase() + ' textures', extensions: [extension] }]
  });
  if (result.canceled || !result.filePaths.length) return { ok: false };
  const paths = assertExistingFiles(result.filePaths, '.' + extension);
  return { ok: true, paths, names: paths.map((item) => path.basename(item)) };
});

handleIpc('desktop:dds-converter-choose-folder', async (_event, mode) => {
  const normalizedMode = mode === 'png-to-dds' ? 'png-to-dds' : 'dds-to-png';
  const extension = normalizedMode === 'png-to-dds' ? 'png' : 'dds';
  const result = await dialog.showOpenDialog({
    title: `Choose a folder containing ${extension.toUpperCase()} files`,
    properties: ['openDirectory']
  });
  if (result.canceled || !result.filePaths.length) return { ok: false };
  const folder = path.resolve(result.filePaths[0]);
  const paths = fs.readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && path.extname(entry.name).toLowerCase() === '.' + extension)
    .map((entry) => path.join(folder, entry.name))
    .sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base' }));
  if (!paths.length) throw new Error(`No ${extension.toUpperCase()} files were found in that folder.`);
  return { ok: true, folder, paths, names: paths.map((item) => path.basename(item)) };
});

handleIpc('desktop:dds-converter-choose-output', async () => {
  const result = await dialog.showOpenDialog({ title: 'Choose a separate output folder', properties: ['openDirectory', 'createDirectory'] });
  if (result.canceled || !result.filePaths.length) return { ok: false };
  return { ok: true, path: path.resolve(result.filePaths[0]) };
});

handleIpc('desktop:dds-converter-choose-reference-folder', async () => {
  const result = await dialog.showOpenDialog({ title: 'Choose folder containing original DDS textures', properties: ['openDirectory'] });
  if (result.canceled || !result.filePaths.length) return { ok: false };
  return { ok: true, path: path.resolve(result.filePaths[0]) };
});

handleIpc('desktop:dds-converter-run', async (_event, payload) => {
  const resolvedTool = resolveTexconvPath();
  if (!resolvedTool.path) throw new Error('The included DirectXTex converter could not be found.');
  const mode = payload && payload.mode === 'png-to-dds' ? 'png-to-dds' : 'dds-to-png';
  const inputExtension = mode === 'png-to-dds' ? '.png' : '.dds';
  const inputs = assertExistingFiles(payload && payload.inputPaths, inputExtension);
  const outputValue = String(payload && payload.outputDir || '').trim();
  if (!outputValue) throw new Error('Choose a separate output folder.');
  const outputDir = path.resolve(outputValue);
  if (!fs.existsSync(outputDir) || !fs.statSync(outputDir).isDirectory()) throw new Error('Choose a valid output folder.');
  const duplicateNames = inputs.map((item) => path.basename(item).toLowerCase()).filter((name, index, all) => all.indexOf(name) !== index);
  if (duplicateNames.length) throw new Error('Selected files contain duplicate names from different folders. Convert each same-name group separately.');
  const overwrite = Boolean(payload && payload.overwrite);
  const referenceFolder = payload && payload.referenceFolder ? path.resolve(String(payload.referenceFolder)) : '';
  if (referenceFolder && (!fs.existsSync(referenceFolder) || !fs.statSync(referenceFolder).isDirectory())) throw new Error('The original DDS reference folder was not found.');
  if (referenceFolder && outputDir.toLowerCase() === referenceFolder.toLowerCase()) throw new Error('Choose an output folder that is separate from the original DDS reference folder.');
  const requestedFormat = String(payload && payload.manualFormat || '').toUpperCase();
  if (requestedFormat && !Object.prototype.hasOwnProperty.call(DDS_FORMATS, requestedFormat)) throw new Error('The selected DDS format is not allowed.');
  const mipMode = ['match', 'full', 'none'].includes(payload && payload.mipMode) ? payload.mipMode : 'match';
  const results = [];

  for (const inputPath of inputs) {
    const baseName = path.basename(inputPath, path.extname(inputPath));
    const outputExtension = mode === 'png-to-dds' ? '.dds' : '.png';
    const expectedOutput = path.join(outputDir, baseName + outputExtension);
    let reference = null;
    let format = '';
    let mipmaps = mipMode === 'none' ? 1 : 0;
    let note = '';
    try {
      if (fs.existsSync(expectedOutput) && !overwrite) throw new Error('Output already exists. Enable overwrite or choose another folder.');
      const args = ['-nologo'];
      if (overwrite) args.push('-y');
      if (mode === 'dds-to-png') {
        args.push('-ft', 'png', '-o', outputDir, inputPath);
      } else {
        const png = inspectPngFile(inputPath);
        if (referenceFolder) {
          const referencePath = path.join(referenceFolder, baseName + '.dds');
          if (fs.existsSync(referencePath)) {
            reference = inspectDdsFile(referencePath);
            if (path.resolve(expectedOutput).toLowerCase() === path.resolve(referencePath).toLowerCase()) {
              throw new Error('Output folder cannot overwrite the original DDS reference folder.');
            }
            if (png.width !== reference.width || png.height !== reference.height) {
              throw new Error(`PNG is ${png.width}x${png.height}; original DDS is ${reference.width}x${reference.height}. Resize or correct the PNG first.`);
            }
            format = reference.format;
            if (!format) throw new Error('Original DDS format is not recognized. Choose a manual format after checking the original.');
            if (mipMode === 'match') mipmaps = reference.mipmaps;
            if (reference.certainty === 'legacy-inferred') note = 'Legacy FourCC mapped to ' + format + '; verify color-space expectations.';
          }
        }
        if (!format) {
          format = requestedFormat;
          if (!format) throw new Error('No matching original DDS was found. Choose a manual output format.');
          if (mipMode === 'match') mipmaps = 0;
          note = referenceFolder ? 'No same-name original DDS found; manual format used.' : 'Manual format used.';
        }
        if (format.startsWith('BC') && (png.width % 4 !== 0 || png.height % 4 !== 0)) {
          throw new Error(`BC-compressed DDS textures require width and height divisible by 4. This PNG is ${png.width}x${png.height}.`);
        }
        args.push('-ft', 'dds', '-f', format, '-m', String(mipmaps), '-o', outputDir, inputPath);
      }
      const run = await runNativeProcess(resolvedTool.path, args);
      if (run.code !== 0) throw new Error((run.stderr || run.stdout || 'texconv returned an error.').trim());
      const created = fs.existsSync(expectedOutput);
      if (!created) throw new Error('texconv finished but the expected output file was not found.');
      results.push({ ok: true, input: inputPath, output: expectedOutput, format: format || 'PNG', mipmaps: mode === 'png-to-dds' ? mipmaps : null, reference, note });
    } catch (error) {
      results.push({ ok: false, input: inputPath, output: expectedOutput, format, mipmaps: mode === 'png-to-dds' ? mipmaps : null, reference, error: error.message, note });
    }
  }
  lastDdsConverterOutputDir = outputDir;
  const succeeded = results.filter((item) => item.ok).length;
  const summary = { ok: succeeded === results.length, succeeded, failed: results.length - succeeded, total: results.length, tool: resolvedTool, outputDir, results };
  return recordStudioEditorSave('dds-converter', null, {
    ...summary,
    root: outputDir,
    receipt: {
      mode,
      outputDir,
      total: summary.total,
      succeeded: summary.succeeded,
      failed: summary.failed,
      files: results.map((item) => ({ output: item.output, ok: item.ok, format: item.format, error: item.error || null }))
    }
  });
});

handleIpc('desktop:dds-converter-open-output', async () => {
  if (!lastDdsConverterOutputDir || !fs.existsSync(lastDdsConverterOutputDir)) throw new Error('No converter output folder is available yet.');
  const error = await shell.openPath(lastDdsConverterOutputDir);
  return { ok: !error, error };
});

handleIpc('desktop:open-reference-models-folder', async () => {
  const modelRoot = defaultReferenceModelsPath();
  ensureDir(modelRoot);
  ensureDir(path.join(modelRoot, 'MCDS'));
  ensureDir(path.join(modelRoot, 'MTLS'));
  const readmePath = path.join(modelRoot, 'README.txt');
  if (!fs.existsSync(readmePath)) fs.writeFileSync(readmePath, [
    'AuroraForge Reference Models',
    '',
    'Place downloaded reference-model folders in the matching locations:',
    '- MCD files and their character folders: MCDS/',
    '- MTLS reference files and folders: MTLS/',
    '',
    'AuroraForge treats these as read-only reference points. Keep original downloads unchanged.'
  ].join('\n') + '\n', 'utf8');
  const error = await shell.openPath(modelRoot);
  return { ok: !error, path: modelRoot, error };
});

handleIpc('desktop:save-text-file', async (_event, payload) => {
  const defaultName = sanitizeName(payload && payload.defaultName ? payload.defaultName : 'wwe2k26-note.txt');
  const result = await dialog.showSaveDialog({
    title: 'Save text file',
    defaultPath: path.join(modsDefaultPath(), defaultName),
    filters: [{ name: 'Text files', extensions: ['txt'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePath) return { ok: false };
  fs.writeFileSync(result.filePath, String(payload && payload.text ? payload.text : ''), 'utf8');
  return { ok: true, path: result.filePath };
});

handleIpc('desktop:create-project-folder', async (_event, payload) => {
  const root = modsDefaultPath();
  ensureDir(root);
  const projectName = sanitizeName(payload && payload.name ? payload.name : 'New Luchador Mask Project');
  const projectPath = uniquePath(root, projectName);
  ensureDir(projectPath);
  const projectType = payload && payload.type ? payload.type : 'lmask';
  const folders = projectType === 'complete_caw'
    ? ['00_Backups', '01_References', '02_Model', '03_Textures', '04_Attire', '05_Audio', '06_Profiles_JSON', '07_Ready_To_Bake', '08_Test_Builds', '09_Screenshots']
    : ['approved-images', 'profiles', 'prompts', 'handoff-packs', 'outputs', 'exports', 'notes'];
  folders.forEach((folder) => ensureDir(path.join(projectPath, folder)));
  const project = {
    app: 'AuroraForge',
    release: `AuroraForge ${RELEASE_LABEL}`,
    name: projectName,
    type: projectType,
    notes: payload && payload.notes ? payload.notes : '',
    created_at: new Date().toISOString(),
    expected_lmask_outputs: ['mask_color.png', 'mask_mask1.png', 'mask_nrm.png']
  };
  fs.writeFileSync(path.join(projectPath, 'project.json'), JSON.stringify(project, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(projectPath, 'README_PROJECT.txt'), [
    'AuroraForge Project',
    '',
    'Project: ' + projectName,
    'Type: ' + project.type,
    '',
    'Created folders:',
    ...folders.map((folder) => '- ' + folder),
    '',
    'Suggested workflow:',
    '1. Keep untouched source and extracted files in a separate backup.',
    '2. Store project profiles, prompts, working images, DDS files, and reports in their matching folders.',
    '3. Use the Creator Suite plan and the current Knowledgebase workflow for the selected project type.',
    '4. Put final-chat handoff ZIPs in handoff-packs/.',
    '5. Put final PNG outputs in outputs/.',
    '',
    'Expected Luchador Mask outputs:',
    '- mask_color.png',
    '- mask_mask1.png',
    '- mask_nrm.png',
    '',
    'Notes:',
    project.notes
  ].join('\n') + '\n', 'utf8');
  await shell.openPath(projectPath);
  return { ok: true, projectPath };
});


handleIpc('desktop:save-project-json', async (_event, payload) => {
  const project = payload && payload.project ? payload.project : {};
  assertProjectJsonShape(project);
  const defaultName = sanitizeName(payload && payload.defaultName ? payload.defaultName : 'project.json').replace(/\s+/g, '-').toLowerCase();
  let targetPath = payload && payload.existingPath ? String(payload.existingPath) : '';
  if (!targetPath) {
    const result = await dialog.showSaveDialog({
      title: 'Save AuroraForge project.json',
      defaultPath: path.join(modsDefaultPath(), defaultName.endsWith('.json') ? defaultName : defaultName + '.json'),
      filters: [{ name: 'Project JSON', extensions: ['json'] }, { name: 'All files', extensions: ['*'] }]
    });
    if (result.canceled || !result.filePath) return { ok: false };
    targetPath = result.filePath;
  }
  if (!safeInsideAllowedRoots(targetPath)) throw new Error('Selected save path is outside the allowed local document/desktop roots.');
  ensureDir(path.dirname(targetPath));
  fs.writeFileSync(targetPath, JSON.stringify(project, null, 2) + '\n', 'utf8');
  return { ok: true, path: targetPath };
});

handleIpc('desktop:save-studio-project', async (_event, project) => {
  assertProjectJsonShape(project);
  if (!project.workflow || !project.workflow.brief) throw new Error('Studio brief is missing.');
  const selected = await dialog.showOpenDialog({title:'Choose the project containing ModsGoHere',defaultPath:modsDefaultPath(),properties:['openDirectory']});
  if (selected.canceled || !selected.filePaths.length) return {ok:false};
  const folder=selected.filePaths[0];
  if (!safeInsideAllowedRoots(folder)) throw new Error('Project folder is outside allowed local folders.');
  // Resolve the payload before writing anything so this file belongs to an editable project.
  rosterEditorService().status(folder);
  const name=sanitizeName(project.project.name).replace(/\s+/g,'-').toLowerCase();
  const filePath=path.join(folder,'aurora-studio-'+name+'.json');
  if (fs.existsSync(filePath)) {
    if (fs.lstatSync(filePath).isSymbolicLink()) throw new Error('Studio project file cannot be a link.');
    const previous=JSON.parse(fs.readFileSync(filePath,'utf8'));
    if (previous.project?.name!==project.project.name || previous.workflow?.brief?.workflow!==project.workflow.brief.workflow) throw new Error('A different project already uses this file name.');
    project.workflow.editor_results=Array.isArray(previous.workflow.editor_results)?previous.workflow.editor_results:[];
  }
  const temporary=filePath+'.'+crypto.randomUUID()+'.tmp';
  try {fs.writeFileSync(temporary,JSON.stringify(project,null,2)+'\n',{encoding:'utf8',flag:'wx'});fs.renameSync(temporary,filePath);}
  finally {if(fs.existsSync(temporary))fs.unlinkSync(temporary);}
  return {ok:true,path:filePath};
});

handleIpc('desktop:open-project-json', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Open AuroraForge project.json',
    defaultPath: modsDefaultPath(),
    properties: ['openFile'],
    filters: [{ name: 'Project JSON', extensions: ['json'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths.length) return { ok: false };
  const filePath = result.filePaths[0];
  const raw = fs.readFileSync(filePath, 'utf8');
  const project = JSON.parse(raw);
  assertProjectJsonShape(project);
  return { ok: true, path: filePath, project };
});

handleIpc('desktop:mod-suite-create-workspace', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose where to create the AuroraForge mod project',
    defaultPath: modsDefaultPath(),
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths.length) return { ok: false };
  const parent = path.resolve(result.filePaths[0]);
  const workspace = uniquePath(parent, 'AuroraForge WWE 2K26 Mod');
  ensureDir(workspace);
  ['ModsGoHere', 'Builds', 'Backup'].forEach((folder) => ensureDir(path.join(workspace, folder)));
  const project = {
    schema: 'auroraforge-not-tribute-project-v1',
    game: 'WWE 2K26',
    name: path.basename(workspace),
    createdAt: new Date().toISOString()
  };
  fs.writeFileSync(path.join(workspace, 'project.json'), JSON.stringify(project, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(workspace, 'README.txt'), [
    'Aurora Forge mod project', '',
    '1. Put your mod files in ModsGoHere, using the same folder names the game uses.',
    '2. Open CAK Forge and bake ModsGoHere into a .cak. The baked file goes in Builds.',
    '3. Install that .cak the same way you install your other mods.',
    'Backup holds copies of files you replace. Keep them until your mod works in game.'
  ].join('\n') + '\n', 'utf8');
  const config = readToolConfig();
  let provisioning = null;
  let needsGameFolder = false;
  if (config.gameFolder && fs.existsSync(config.gameFolder) && fs.statSync(config.gameFolder).isDirectory()) {
    try {
      provisioning = workspaceProvisionService().provision({ workspaceRoot: workspace, gameFolder: config.gameFolder });
    } catch (error) {
      provisioning = { schema: 'auroraforge-workspace-provision-v2', error: error.message, files: [], counts: {} };
    }
  } else {
    needsGameFolder = true;
  }
  const openError = await shell.openPath(workspace);
  return { ok: !openError, path: workspace, error: openError, provisioning, needsGameFolder };
});

handleIpc('desktop:not-tribute-get-catalog', () => notTributeService().catalog());

handleIpc('desktop:not-tribute-create-workspace', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose where to create the 100% Not Tribute workspace',
    defaultPath: modsDefaultPath(),
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  const created = notTributeService().createWorkspace(result.filePaths[0], 'AuroraForge WWE 2K26 Mod');
  const config = readToolConfig();
  let provisioning = null;
  let needsGameFolder = false;
  if (config.gameFolder && fs.existsSync(config.gameFolder) && fs.statSync(config.gameFolder).isDirectory()) {
    try {
      provisioning = workspaceProvisionService().provision({ workspaceRoot: created.workspace, gameFolder: config.gameFolder });
    } catch (error) {
      provisioning = { schema: 'auroraforge-workspace-provision-v2', error: error.message, files: [], counts: {} };
    }
  } else {
    needsGameFolder = true;
  }
  const openError = await shell.openPath(created.workspace);
  return { ...created, openError, provisioning, needsGameFolder };
});

handleIpc('desktop:workspace-provision', async (_event, payload) => {
  const request = payload && typeof payload === 'object' ? payload : {};
  const config = readToolConfig();
  if (!config.gameFolder || !fs.existsSync(config.gameFolder)) return { ok: false, needsGameFolder: true };
  let workspaceRoot = request.workspaceRoot ? path.resolve(String(request.workspaceRoot)) : '';
  if (!workspaceRoot) {
    const picked = await dialog.showOpenDialog({
      title: 'Choose the Aurora workspace that contains ModsGoHere',
      defaultPath: modsDefaultPath(),
      properties: ['openDirectory']
    });
    if (picked.canceled || !picked.filePaths.length) return { ok: false, canceled: true };
    workspaceRoot = path.resolve(picked.filePaths[0]);
  }
  const provisioner = workspaceProvisionService();
  let root = workspaceRoot;
  if (path.basename(root).toLowerCase() === 'modsgohere') root = path.dirname(root);
  const report = provisioner.provision({ workspaceRoot: root, gameFolder: config.gameFolder, overwrite: Boolean(request.overwrite) });
  return { ok: true, report };
});

handleIpc('desktop:not-tribute-analyze-reference-package', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose an extracted mod or tool package to analyze',
    defaultPath: modsDefaultPath(),
    properties: ['openDirectory']
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  return { ok: true, analysis: notTributeService().analyzeReferencePackage(result.filePaths[0]) };
});

handleIpc('desktop:not-tribute-import-reference-package', async (_event, packageRoot, workspaceRoot) => {
  // Everything now happens in the one mods folder, so the workspace that contains
  // ModsGoHere is derived from it. The folder picker only appears when nothing is
  // configured yet (for example in the free line).
  let root = workspaceRoot ? path.resolve(String(workspaceRoot)) : '';
  if (!root) {
    const state = modsWorkspace().getState();
    if (state.configured && state.exists) root = path.dirname(state.modsGoHere);
  }
  if (!root) {
    const result = await dialog.showOpenDialog({
      title: 'Choose the Aurora workspace that contains ModsGoHere',
      defaultPath: modsDefaultPath(),
      properties: ['openDirectory']
    });
    if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
    root = result.filePaths[0];
  }
  const imported = notTributeService().importReferencePackage(packageRoot, root);
  const payloadRoot = path.join(imported.workspace, 'ModsGoHere');
  // An import writes many payload files plus one report, so there is no single
  // artifact to hash; the receipt names the report and counts the copies.
  return recordStudioEditorSave('reference-package-import', null, {
    ...imported,
    root: payloadRoot,
    sha256: null,
    receipt: {
      packageRoot: imported.packageRoot,
      workspace: imported.workspace,
      payloadRoot,
      copied: imported.copied,
      conflicts: imported.conflicts,
      blocked: imported.blocked,
      reportPath: imported.reportPath
    }
  });
});

handleIpc('desktop:profile-text-choose-inspect', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Open an arena or prop profile',
    properties: ['openFile'],
    filters: [{ name: 'Arena and prop profiles', extensions: ['arenaprofile', 'propsprofile'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths.length) return { canceled: true };
  return { canceled: false, profile: profileTextEditorService().inspect(result.filePaths[0]) };
});

handleIpc('desktop:profile-text-save-copy', async (_event, payload) => {
  const sourceFile = path.resolve(String(payload && payload.sourceFile || ''));
  const extension = path.extname(sourceFile) || '.profile';
  const result = await dialog.showSaveDialog({
    title: 'Save an edited profile copy',
    defaultPath: path.join(path.dirname(sourceFile), `${path.basename(sourceFile, extension)}-aurora${extension}`),
    filters: [{ name: 'Profile', extensions: [extension.replace(/^\./, '')] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  const saved = profileTextEditorService().saveCopy(sourceFile, result.filePath, payload);
  let sha256 = null;
  try { sha256 = await fileSha256(saved.file); } catch (_error) { sha256 = null; }
  // A saved profile copy is a produced file, not package or game acceptance.
  return { canceled: false, profile: recordStudioEditorSave('arena-profile-copy', null, {
    ...saved,
    root: saved.file,
    sha256,
    receipt: {
      output: saved.file,
      format: saved.format,
      records: Array.isArray(saved.records) ? saved.records.length : null,
      placement: Boolean(saved.placement)
    }
  }) };
});

handleIpc('desktop:profile-text-generate-prop', async (_event, payload) => {
  const result = await dialog.showSaveDialog({
    title: 'Save generated prop profile',
    defaultPath: 'generated.propsprofile',
    filters: [{ name: 'Prop profiles', extensions: ['propsprofile'] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  const plan = payload && payload.plan;
  const generated = profileTextEditorService().generatePropProfile(plan, result.filePath, payload && payload.catalogFile);
  return { canceled: false, profile: generated.profile, rows: generated.rows, resolved: generated.resolved };
});

handleIpc('desktop:propmaps-choose-inspect', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Open an arena prop map',
    defaultPath: modsDefaultPath(),
    properties: ['openFile'],
    filters: [{ name: 'Prop maps', extensions: ['propmaps'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths.length) return { canceled: true };
  return { canceled: false, map: propmapsEditorService().inspect(result.filePaths[0]) };
});

handleIpc('desktop:propmaps-save-copy', async (_event, payload) => {
  const sourceFile = path.resolve(String(payload && payload.sourceFile || ''));
  const result = await dialog.showSaveDialog({
    title: 'Save edited prop map as a separate copy',
    defaultPath: path.join(path.dirname(sourceFile), `${path.basename(sourceFile, path.extname(sourceFile))}-aurora.propmaps`),
    filters: [{ name: 'Prop maps', extensions: ['propmaps'] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  const saved = propmapsEditorService().saveCopy(sourceFile, result.filePath, payload);
  return { canceled: false, map: recordStudioEditorSave('prop-map-copy', null, saved) };
});

handleIpc('desktop:propmaps-import-arena-props', async (_event, payload) => {
  const targetInput = String(payload && payload.targetFile || '').trim();
  if (!targetInput) throw new Error('Open the destination prop map before importing.');
  const targetFile = path.resolve(targetInput);
  if (!fs.existsSync(targetFile) || !fs.statSync(targetFile).isFile()) throw new Error('The destination prop map is not a readable file.');
  const source = await dialog.showOpenDialog({
    title: 'Choose a prop map to import',
    defaultPath: modsDefaultPath(),
    properties: ['openFile'],
    filters: [{ name: 'Prop maps', extensions: ['propmaps'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (source.canceled || !source.filePaths.length) return { canceled: true };
  const importFile = source.filePaths[0];
  const preview = propmapsEditorService().previewArenaPropsImport(targetFile, importFile);
  let matchCreatorFile = '';
  let matchCreatorOutputFile = '';
  if (preview.weaponWheelUpdateCount > 0) {
    const shared = await dialog.showOpenDialog({
      title: 'Choose the shared MatchCreatorTables.jsfb used by this mod workspace',
      defaultPath: path.dirname(targetFile),
      properties: ['openFile'],
      filters: [{ name: 'MatchCreatorTables', extensions: ['jsfb'] }, { name: 'All files', extensions: ['*'] }]
    });
    if (shared.canceled || !shared.filePaths.length) return { canceled: true };
    matchCreatorFile = shared.filePaths[0];
    if (path.basename(matchCreatorFile).toLowerCase() !== 'matchcreatortables.jsfb') {
      throw new Error('Select the shared MatchCreatorTables.jsfb file.');
    }
  }
  const result = await dialog.showSaveDialog({
    title: 'Save merged prop map as a separate copy',
    defaultPath: path.join(path.dirname(targetFile), `${path.basename(targetFile, path.extname(targetFile))}-imported.propmaps`),
    filters: [{ name: 'Prop maps', extensions: ['propmaps'] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  if (matchCreatorFile) {
    const folder = await dialog.showOpenDialog({
      title: 'Choose the mod workspace folder for its one shared MatchCreatorTables.jsfb output',
      defaultPath: path.dirname(targetFile),
      properties: ['openDirectory', 'createDirectory']
    });
    if (folder.canceled || !folder.filePaths.length) return { canceled: true };
    matchCreatorOutputFile = path.join(folder.filePaths[0], 'MatchCreator', 'MatchCreatorTables.jsfb');
  }
  const saved = propmapsEditorService().importArenaProps(targetFile, importFile, result.filePath, {
      matchCreatorFile,
      matchCreatorOutputFile
    });
  let sha256 = null;
  try { sha256 = await fileSha256(saved.map.file); } catch (_error) { sha256 = null; }
  // A merged prop map is a produced file, not package or game acceptance.
  return { canceled: false, ...recordStudioEditorSave('prop-map-import', null, {
    ...saved,
    root: saved.map.file,
    sha256,
    receipt: {
      output: saved.map.file,
      appendedCount: saved.appendedCount,
      duplicateCount: saved.duplicateCount,
      importedRecordCount: saved.importedRecordCount,
      weaponWheelOutput: saved.weaponWheel && saved.weaponWheel.outputFile ? saved.weaponWheel.outputFile : null,
      weaponWheelUpdated: saved.weaponWheel ? saved.weaponWheel.updatedCount : 0
    }
  }) };
});

handleIpc('desktop:props-match-choose-positions', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Open PropsPositions.jsfb',
    defaultPath: modsDefaultPath(),
    properties: ['openFile'],
    filters: [{ name: 'PropsPositions', extensions: ['jsfb'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths.length) return { canceled: true };
  return { canceled: false, positions: propsMatchEditorService().inspectPositions(result.filePaths[0]) };
});

handleIpc('desktop:props-match-choose-set', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose a PropsSet_*.jsfb file',
    defaultPath: modsDefaultPath(),
    properties: ['openFile'],
    filters: [{ name: 'PropsSet JSFB', extensions: ['jsfb'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths.length) return { canceled: true };
  return { canceled: false, propsSet: propsMatchEditorService().inspectPropsSet(result.filePaths[0]) };
});

handleIpc('desktop:props-match-save-copy', async (_event, payload) => {
  const sourceFile = path.resolve(String(payload && payload.sourceFile || ''));
  const result = await dialog.showSaveDialog({
    title: 'Save PropsPositions as a separate copy',
    defaultPath: path.join(path.dirname(sourceFile), `${path.basename(sourceFile, '.jsfb')}-aurora.jsfb`),
    filters: [{ name: 'JSFB', extensions: ['jsfb'] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  const saved = propsMatchEditorService().saveCopy(sourceFile, payload.propsSetFile, result.filePath, payload.matchId);
  return { canceled: false, positions: recordStudioEditorSave('props-positions-copy', payload.matchId ?? null, saved) };
});

handleIpc('desktop:props-match-list-fields', (_event, payload) => {
  const file = String((payload && payload.file) || '');
  if (!file) throw new Error('Open PropsPositions first.');
  return propsMatchEditorService().listPositionFields(file);
});

handleIpc('desktop:props-match-write-field', async (_event, payload) => {
  const input = payload || {};
  const file = String(input.file || '');
  if (!file) throw new Error('Open PropsPositions first.');
  const result = await dialog.showSaveDialog({
    title: 'Save PropsPositions with the edited field as a copy',
    defaultPath: path.join(path.dirname(file), `${path.basename(file, '.jsfb')}-field.jsfb`),
    filters: [{ name: 'JSFB', extensions: ['jsfb'] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  return { canceled: false, ...propsMatchEditorService().writePositionField({ ...input, file, output: result.filePath }) };
});

handleIpc('desktop:roster-editor-choose-folder', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose a ModsGoHere project or payload folder',
    defaultPath: modsDefaultPath(),
    properties: ['openDirectory']
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  const sharedSdb = sharedSdbService().setModsGoHere(result.filePaths[0]);
  rosterEditorRoot = result.filePaths[0];
  activeStudioProjectFile = '';
  return { ok: true, sharedSdb, ...rosterEditorService().status(rosterEditorRoot) };
});

handleIpc('desktop:roster-editor-open-studio-project', (_event, filePath) => {
  if (typeof filePath !== 'string' || !safeInsideAllowedRoots(filePath)) throw new Error('Project file is outside the allowed project area.');
  const project = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  assertProjectJsonShape(project);
  if (!project.workflow || !project.workflow.brief) throw new Error('This project has no studio brief.');
  const folder = path.dirname(filePath);
  const sharedSdb = sharedSdbService().setModsGoHere(folder);
  const status = rosterEditorService().status(folder);
  rosterEditorRoot = folder;
  activeStudioProjectFile = filePath;
  return { ok: true, sharedSdb, project: { name: project.project.name, brief: project.workflow.brief, prompt: project.workflow.prompt, targetWrestlerId: project.workflow.target_wrestler_id }, ...status };
});

function recordStudioEditorSave(operation, wrestlerId, result) {
  return recordStudioSave({ projectFile: activeStudioProjectFile, operation, wrestlerId, result });
}

handleIpc('desktop:roster-editor-status', () => {
  if (!rosterEditorRoot || !fs.existsSync(rosterEditorRoot)) return null;
  return rosterEditorService().status(rosterEditorRoot);
});

handleIpc('desktop:roster-editor-tables', () => Object.entries(rosterEditorService().tables)
  .map(([key, table]) => ({ key, label: table.label, relativePath: table.relativePath })));

handleIpc('desktop:roster-editor-list-table-fields', (_event, payload) => {
  if (!rosterEditorRoot) throw new Error('Choose a project folder first.');
  return rosterEditorService().listTableFields({ ...(payload || {}), root: rosterEditorRoot });
});

handleIpc('desktop:roster-editor-write-table-field', async (_event, payload) => {
  if (!rosterEditorRoot) throw new Error('Choose a project folder first.');
  const input = payload || {};
  const target = await dialog.showSaveDialog({
    title: 'Save the edited registration table copy',
    defaultPath: path.join(rosterEditorRoot, `${String(input.key || 'table')}-field.jsfb`),
    filters: [{ name: 'JSFB', extensions: ['jsfb'] }]
  });
  if (target.canceled || !target.filePath) return { canceled: true };
  return {
    canceled: false,
    ...rosterEditorService().writeTableField({ ...input, root: rosterEditorRoot, output: target.filePath })
  };
});

handleIpc('desktop:roster-editor-preview-attire', (_event, payload) => {
  if (!rosterEditorRoot) throw new Error('Choose a project folder before adding an attire.');
  return rosterEditorService().preparedAttire(rosterEditorRoot, payload || {}, false);
});

handleIpc('desktop:roster-editor-read-attributes', (_event, wrestlerId) => {
  if (!rosterEditorRoot) throw new Error('Choose a project folder before loading attributes.');
  return rosterEditorService().readAttributes(rosterEditorRoot, wrestlerId);
});
handleIpc('desktop:roster-editor-read-moveset', (_event, id) => {
  if (!rosterEditorRoot) throw new Error('Choose a project before loading a moveset.');
  return rosterEditorService().readMovesetProfile(rosterEditorRoot, id);
});
handleIpc('desktop:roster-editor-read-entvic', (_event, id) => {
  if(!rosterEditorRoot)throw new Error('Choose a project before loading entrance/victory settings.');
  return rosterEditorService().readEntVicProfile(rosterEditorRoot,id);
});
handleIpc('desktop:roster-editor-preview-entvic', (_event,payload)=>{
  if(!rosterEditorRoot)throw new Error('Choose a project first.');return rosterEditorService().prepareEntVicProfile(rosterEditorRoot,payload,false);
});
handleIpc('desktop:roster-editor-save-entvic', (_event,payload)=>{
  if(!rosterEditorRoot)throw new Error('Choose a project first.');return recordStudioEditorSave('entvic',payload.wrestlerId,rosterEditorService().prepareEntVicProfile(rosterEditorRoot,payload,true));
});
handleIpc('desktop:roster-editor-import-entvic', async()=>{
  const selected=await dialog.showOpenDialog({title:'Import entrance/victory profile JSON',properties:['openFile'],filters:[{name:'Profile JSON',extensions:['json']}]});
  if(selected.canceled||!selected.filePaths.length)return {canceled:true};
  if(fs.statSync(selected.filePaths[0]).size>1024*1024)throw new Error('Profile JSON exceeds 1 MiB.');
  return {canceled:false,document:JSON.parse(fs.readFileSync(selected.filePaths[0],'utf8').replace(/^\uFEFF/,''))};
});
handleIpc('desktop:roster-editor-export-entvic', async(_event,document)=>{
  const selected=await dialog.showSaveDialog({title:'Export entrance/victory profile as a new JSON file',defaultPath:path.join(modsDefaultPath(),'PROFILE_ENTVIC.json'),filters:[{name:'Profile JSON',extensions:['json']}]});
  if(selected.canceled||!selected.filePath)return {canceled:true};
  // Export uses the same schema validator as the production transfer operation.
  const normalized=rosterEditorService().normalizeEntVicDocument(document);
  fs.writeFileSync(selected.filePath,JSON.stringify(normalized,null,2)+'\n',{encoding:'utf8',flag:'wx'});return {canceled:false,file:selected.filePath};
});
handleIpc('desktop:roster-editor-save-moveset', (_event, payload) => {
  if (!rosterEditorRoot) throw new Error('Choose a project before saving a moveset.');
  return recordStudioEditorSave('moveset',payload.wrestlerId,rosterEditorService().saveMovesetProfile(rosterEditorRoot, payload));
});
handleIpc('desktop:roster-editor-import-moveset', async (_event, payload) => {
  const selected = await dialog.showOpenDialog({title:'Import named moveset or Aurora graph JSON',properties:['openFile'],filters:[{name:'Moveset JSON',extensions:['json']}]});
  if (selected.canceled || !selected.filePaths.length) return {canceled:true};
  const file = selected.filePaths[0];
  if (fs.statSync(file).size > 16*1024*1024) throw new Error('Moveset JSON exceeds 16 MiB.');
  return {canceled:false,...rosterEditorService().importMovesetDocument(payload?.document,JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')),payload?.mode)};
});
handleIpc('desktop:roster-editor-export-moveset', async (_event, input) => {
  const document = rosterEditorService().exportMovesetDocument(input);
  const selected = await dialog.showSaveDialog({title:'Export moveset as a new JSON file',defaultPath:path.join(modsDefaultPath(),input.format==='tribute'?'MOVES_NAMED.json':'MOVES_AURORA.json'),filters:[{name:'Moveset JSON',extensions:['json']}]});
  if (selected.canceled || !selected.filePath) return {canceled:true};
  fs.writeFileSync(selected.filePath,JSON.stringify(document,null,2)+'\n',{encoding:'utf8',flag:'wx'});
  return {canceled:false,file:selected.filePath};
});
handleIpc('desktop:roster-editor-save-attributes', (_event, payload) => {
  if (!rosterEditorRoot) throw new Error('Choose a project folder before saving attributes.');
  return recordStudioEditorSave('attributes',payload && payload.wrestlerId,rosterEditorService().saveAttributes(rosterEditorRoot, payload || {}));
});

handleIpc('desktop:roster-editor-calculate-rating', (_event, values) => rosterEditorService().calculateAttributesRating(values));
handleIpc('desktop:roster-editor-import-attributes', async (_event, payload) => {
  if (!rosterEditorRoot) throw new Error('Choose a project before importing attributes.');
  const result=await dialog.showOpenDialog({title:'Import mapped attribute JSON',properties:['openFile'],filters:[{name:'Attribute JSON',extensions:['json']}]});
  if(result.canceled||!result.filePaths.length)return {canceled:true};
  const file=result.filePaths[0];
  if(fs.statSync(file).size>2*1024*1024)throw new Error('Attribute JSON exceeds the 2 MiB limit.');
  const document=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  return {canceled:false,sourceFile:file,...rosterEditorService().previewAttributesImport(rosterEditorRoot,payload||{},document)};
});
handleIpc('desktop:roster-editor-export-attributes', async (_event, payload) => {
  if (!rosterEditorRoot) throw new Error('Choose a project before exporting attributes.');
  const document=rosterEditorService().exportAttributes(rosterEditorRoot,payload||{});
  const result=await dialog.showSaveDialog({title:'Export mapped attributes as a new JSON file',defaultPath:path.join(modsDefaultPath(),`${payload.wrestlerId}_ATTRIBUTES.json`),filters:[{name:'Attribute JSON',extensions:['json']}]});
  if(result.canceled||!result.filePath)return {canceled:true};
  fs.writeFileSync(result.filePath,JSON.stringify(document,null,2)+'\n',{encoding:'utf8',flag:'wx'});
  return {canceled:false,file:result.filePath};
});

handleIpc('desktop:roster-editor-choose-attire-source', async () => {
  const result = await dialog.showOpenDialog({ title: 'Choose a native single-outfit asset folder', properties: ['openDirectory'] });
  return { canceled: result.canceled, file: result.filePaths[0] || '' };
});

handleIpc('desktop:roster-editor-choose-attire-render', async () => {
  const result = await dialog.showOpenDialog({ title: 'Choose an attire render', properties: ['openFile'], filters: [{ name: 'DDS render', extensions: ['dds'] }] });
  return { canceled: result.canceled, file: result.filePaths[0] || '' };
});

handleIpc('desktop:roster-editor-save-prepared-attire', (_event, payload) => {
  if (!rosterEditorRoot) throw new Error('Choose a project folder before adding an attire.');
  const input = payload || {};
  return recordStudioEditorSave('attire', input.wrestlerId, rosterEditorService().preparedAttire(rosterEditorRoot, input, true));
});

handleIpc('desktop:roster-editor-apply', (_event, payload) => {
  if (!rosterEditorRoot) throw new Error('Choose a project folder before editing roster tables.');
  if (!payload || !payload.action) throw new Error('Choose a roster action.');
  const input = payload.payload || {};
  return recordStudioEditorSave(String(payload.action), input.wrestlerId ?? input.arenaId ?? null, rosterEditorService().apply(rosterEditorRoot, payload.action, input));
});

handleIpc('desktop:roster-editor-apply-wrestler', (_event, payload) => {
  if (!rosterEditorRoot) throw new Error('Choose a project folder before editing wrestler slots.');
  const input = payload || {};
  return recordStudioEditorSave('wrestler-slot', input.wrestlerId, rosterEditorService().applyWrestlerSlot(rosterEditorRoot, input));
});

handleIpc('desktop:roster-editor-apply-details', (_event, payload) => {
  if (!rosterEditorRoot) throw new Error('Choose a project folder before editing character details.');
  const input = payload || {};
  return recordStudioEditorSave('character-details', input.wrestlerId, rosterEditorService().applyCharacterDetails(rosterEditorRoot, input));
});

handleIpc('desktop:roster-editor-apply-charmapping-edit', (_event, payload) => {
  if (!rosterEditorRoot) throw new Error('Choose a project folder before editing CharacterMapping rows.');
  const input = payload || {};
  return recordStudioEditorSave('character-mapping-edit', input.wrestlerId, rosterEditorService().applyCharacterMappingEdit(rosterEditorRoot, input));
});

handleIpc('desktop:roster-editor-apply-charmapping-new', (_event, payload) => {
  if (!rosterEditorRoot) throw new Error('Choose a project folder before creating CharacterMapping rows.');
  const input = payload || {};
  return recordStudioEditorSave('character-mapping-new', input.wrestlerId, rosterEditorService().applyCharacterMappingNew(rosterEditorRoot, input));
});

handleIpc('desktop:roster-editor-apply-arena-slot', (_event, payload) => {
  if (!rosterEditorRoot) throw new Error('Choose a project folder before adding an arena slot.');
  const input = payload || {};
  return recordStudioEditorSave('arena-slot', input.arenaId, rosterEditorService().applyArenaSlot(rosterEditorRoot, input));
});

handleIpc('desktop:roster-editor-rename-arena', (_event, payload) => {
  if (!rosterEditorRoot) throw new Error('Choose a project folder before renaming an arena.');
  const input = payload || {};
  return recordStudioEditorSave('arena-rename', input.arenaId, rosterEditorService().applyArenaRename(rosterEditorRoot, input));
});

handleIpc('desktop:movie-gfx-status', () => movieGfxService().status());

handleIpc('desktop:movie-gfx-save', (_event, payload) => {
  const input = payload || {};
  return recordStudioEditorSave('movie-gfx', input.wrestlerId, movieGfxService().save(input));
});

handleIpc('desktop:movie-gfx-list-fields', () => movieGfxService().listMovieFields());

handleIpc('desktop:movie-gfx-write-field', (_event, payload) => movieGfxService().writeMovieField(payload || {}));

handleIpc('desktop:jsfb-editor-choose-file', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Open a JSFB table',
    defaultPath: modsDefaultPath(),
    properties: ['openFile'],
    filters: [{ name: 'JSFB tables', extensions: ['jsfb'] }]
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  lastJsfbFile = result.filePaths[0];
  return { ok: true, inspection: jsfbEditorService().inspectFile(lastJsfbFile) };
});

handleIpc('desktop:jsfb-editor-open-path', (_event, file) => {
  const target = path.resolve(String(file || ''));
  if (!target.toLowerCase().endsWith('.jsfb')) throw new Error('Only .jsfb files can be opened here.');
  lastJsfbFile = target;
  return { ok: true, inspection: jsfbEditorService().inspectFile(target) };
});

handleIpc('desktop:jsfb-editor-fields', (_event, file) => {
  const target = path.resolve(String(file || lastJsfbFile || ''));
  if (!target.toLowerCase().endsWith('.jsfb')) throw new Error('Open a .jsfb file first.');
  return { ok: true, ...jsfbEditorService().listFields(target) };
});

handleIpc('desktop:jsfb-editor-write-fields', async (_event, payload) => {
  const file = path.resolve(String(payload && payload.file || lastJsfbFile || ''));
  if (!file.toLowerCase().endsWith('.jsfb')) throw new Error('Open a .jsfb file first.');
  const patches = Array.isArray(payload && payload.patches) ? payload.patches : [];
  if (!patches.length) throw new Error('Change at least one field before saving.');
  const base = path.basename(file, path.extname(file));
  const result = await dialog.showSaveDialog({
    title: 'Save the edited JSFB copy',
    defaultPath: path.join(path.dirname(file), `${base}-edited.jsfb`),
    filters: [{ name: 'JSFB table', extensions: ['jsfb'] }]
  });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  const written = jsfbEditorService().writeFields(file, result.filePath, patches);
  return { ok: true, ...written };
});

handleIpc('desktop:jsfb-editor-scan-folder', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose a game extraction or ModsGoHere folder to scan for JSFB tables',
    defaultPath: modsDefaultPath(),
    properties: ['openDirectory']
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  return { ok: true, scan: jsfbEditorService().scanFolder(result.filePaths[0]) };
});

handleIpc('desktop:jsfb-editor-export', async () => {
  if (!lastJsfbFile) throw new Error('Open a JSFB file before exporting its structure.');
  const result = await dialog.showSaveDialog({
    title: 'Save JSFB structure report',
    defaultPath: path.join(app.getPath('documents'), `${path.basename(lastJsfbFile, '.jsfb')}-structure.json`),
    filters: [{ name: 'JSON report', extensions: ['json'] }]
  });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  const exported = jsfbEditorService().exportStructure(lastJsfbFile, result.filePath);
  let sha256 = null;
  try { sha256 = await fileSha256(exported.output); } catch (_error) { sha256 = null; }
  return { ok: true, ...recordStudioEditorSave('jsfb-structure-export', null, {
    ...exported,
    root: exported.output,
    sha256,
    receipt: { output: exported.output, bytes: exported.bytes, identifier: exported.identifier }
  }) };
});

handleIpc('desktop:jsfb-editor-choose-compare-a', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose the base JSFB table',
    properties: ['openFile'],
    filters: [{ name: 'JSFB tables', extensions: ['jsfb'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
  return { ok: true, path: result.filePaths[0] };
});

handleIpc('desktop:jsfb-editor-choose-compare-b', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose the changed JSFB table',
    properties: ['openFile'],
    filters: [{ name: 'JSFB tables', extensions: ['jsfb'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
  return { ok: true, path: result.filePaths[0] };
});

handleIpc('desktop:jsfb-editor-compare', (_event, payload) => {
  const files = payload || {};
  if (!files.a || !files.b) throw new Error('Choose both JSFB files before comparing.');
  return jsfbEditorService().compareFiles(files.a, files.b);
});

handleIpc('desktop:jsfb-editor-export-compare', async (_event, payload) => {
  const files = (payload && payload.files) || {};
  if (!files.a || !files.b) throw new Error('Choose both JSFB files before comparing.');
  const result = await dialog.showSaveDialog({
    title: 'Export the table comparison report',
    defaultPath: path.join(app.getPath('documents'), 'jsfb-table-compare.json'),
    filters: [{ name: 'JSON report', extensions: ['json'] }]
  });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  const report = jsfbEditorService().compareFiles(files.a, files.b);
  fs.writeFileSync(result.filePath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  return { ok: true, output: result.filePath, bytes: fs.statSync(result.filePath).size };
});

handleIpc('desktop:clips-editor-choose-file', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Open a CLIPS container',
    defaultPath: modsDefaultPath(),
    properties: ['openFile'],
    filters: [{ name: 'WWE CLIPS containers', extensions: ['clips'] }]
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  lastClipsFile = result.filePaths[0];
  return { ok: true, inspection: clipsEditorService().inspectFile(lastClipsFile) };
});

handleIpc('desktop:clips-editor-search', (_event, query) => {
  if (!lastClipsFile) throw new Error('Open a CLIPS file before searching.');
  return clipsEditorService().search(lastClipsFile, query);
});

handleIpc('desktop:clips-editor-export-record', async (_event, recordIndex) => {
  if (!lastClipsFile) throw new Error('Open a CLIPS file before exporting a record.');
  const result = await dialog.showSaveDialog({
    title: 'Export CLIPS record',
    defaultPath: path.join(app.getPath('documents'), `${path.basename(lastClipsFile, '.clips')}-record-${Number(recordIndex)}.clip`),
    filters: [{ name: 'Aurora CLIPS record', extensions: ['clip'] }]
  });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  return { ok: true, ...clipsEditorService().exportRecord(lastClipsFile, recordIndex, result.filePath) };
});

handleIpc('desktop:clips-editor-replace-record', async (_event, recordIndex) => {
  if (!lastClipsFile) throw new Error('Open a CLIPS file before replacing a record.');
  const replacement = await dialog.showOpenDialog({
    title: 'Choose a matching exported CLIPS record',
    defaultPath: path.dirname(lastClipsFile),
    properties: ['openFile'],
    filters: [{ name: 'Aurora CLIPS record', extensions: ['clip'] }]
  });
  if (replacement.canceled || !replacement.filePaths.length) return { ok: false, canceled: true };
  const output = await dialog.showSaveDialog({
    title: 'Save edited CLIPS as a new copy',
    defaultPath: path.join(path.dirname(lastClipsFile), `${path.basename(lastClipsFile, '.clips')}-edited.clips`),
    filters: [{ name: 'WWE CLIPS container', extensions: ['clips'] }]
  });
  if (output.canceled || !output.filePath) return { ok: false, canceled: true };
  return { ok: true, ...recordStudioEditorSave('clips-replace', null, clipsEditorService().replaceRecord(lastClipsFile, recordIndex, replacement.filePaths[0], output.filePath)) };
});

handleIpc('desktop:clips-editor-retime-record', async (_event, payload) => {
  if (!lastClipsFile) throw new Error('Open a CLIPS file before retiming a record.');
  const recordIndex = Number(payload && payload.recordIndex);
  const targetFrames = Number(payload && payload.targetFrames);
  const output = await dialog.showSaveDialog({
    title: 'Save retimed CLIPS as a new copy',
    defaultPath: path.join(path.dirname(lastClipsFile), `${path.basename(lastClipsFile, '.clips')}-retimed.clips`),
    filters: [{ name: 'WWE CLIPS container', extensions: ['clips'] }]
  });
  if (output.canceled || !output.filePath) return { ok: false, canceled: true };
  const frameRange = {
    startFrame: payload && payload.startFrame != null ? Number(payload.startFrame) : undefined,
    endFrame: payload && payload.endFrame != null ? Number(payload.endFrame) : undefined,
  };
  return { ok: true, ...recordStudioEditorSave('clips-retime', null, clipsEditorService().retimeRecord(lastClipsFile, recordIndex, targetFrames, output.filePath, frameRange)) };
});

handleIpc('desktop:clips-editor-inspect-frame', (_event, payload) => {
  if (!lastClipsFile) throw new Error('Open a CLIPS file before inspecting a frame.');
  const recordIndex = Number(payload && payload.recordIndex);
  const frameIndex = Number(payload && payload.frameIndex);
  return clipsEditorService().inspectFrame(lastClipsFile, recordIndex, frameIndex);
});

handleIpc('desktop:clips-editor-group90', (_event, payload) => {
  if (!lastClipsFile) throw new Error('Open a CLIPS file before reading Group90 entries.');
  return clipsEditorService().inspectGroup90(
    lastClipsFile,
    Number(payload && payload.recordIndex),
    Number(payload && payload.offset) || 0,
    Number(payload && payload.limit) || 50
  );
});

handleIpc('desktop:clips-editor-write-group90', async (_event, payload) => {
  if (!lastClipsFile) throw new Error('Open a CLIPS file before editing a Group90 entry.');
  const recordIndex = Number(payload && payload.recordIndex);
  const entryIndex = Number(payload && payload.entryIndex);
  const value = String((payload && payload.value) || '').trim();
  const output = await dialog.showSaveDialog({
    title: 'Save the CLIPS copy with the edited Group90 entry',
    defaultPath: path.join(app.getPath('documents'), `${path.basename(lastClipsFile, '.clips')}-group90-${entryIndex}.clips`),
    filters: [{ name: 'CLIPS container', extensions: ['clips'] }]
  });
  if (output.canceled || !output.filePath) return { canceled: true };
  return {
    ok: true,
    ...clipsEditorService().writeGroup90({ file: lastClipsFile, recordIndex, entryIndex, value, output: output.filePath })
  };
});

handleIpc('desktop:clips-editor-export-slice', async (_event, payload) => {
  if (!lastClipsFile) throw new Error('Open a CLIPS file before exporting a slice.');
  const recordIndex = Number(payload && payload.recordIndex);
  const startFrame = Number(payload && payload.startFrame);
  const endFrame = Number(payload && payload.endFrame);
  const output = await dialog.showSaveDialog({
    title: 'Export the selected frame range as an Aurora CLIPS slice',
    defaultPath: path.join(app.getPath('documents'), `${path.basename(lastClipsFile, '.clips')}-record-${recordIndex}-slice.clips`),
    filters: [{ name: 'Aurora one-record CLIPS slice', extensions: ['clips'] }]
  });
  if (output.canceled || !output.filePath) return { canceled: true };
  return { ok: true, ...clipsEditorService().exportSlice(lastClipsFile, recordIndex, startFrame, endFrame, output.filePath) };
});

handleIpc('desktop:clips-editor-splice-record', async (_event, payload) => {
  if (!lastClipsFile) throw new Error('Open a target CLIPS file before splicing.');
  const recordIndex = Number(payload && payload.recordIndex);
  const insertionFrame = Number(payload && payload.insertionFrame);
  const slice = await dialog.showOpenDialog({
    title: 'Choose one or more one-record Aurora .clips slices with the same clip ID',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Aurora CLIPS slice', extensions: ['clips'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (slice.canceled || !slice.filePaths.length) return { canceled: true };
  const output = await dialog.showSaveDialog({
    title: 'Save the spliced CLIPS container as a new copy',
    defaultPath: path.join(path.dirname(lastClipsFile), `${path.basename(lastClipsFile, '.clips')}-spliced.clips`),
    filters: [{ name: 'WWE CLIPS container', extensions: ['clips'] }]
  });
  if (output.canceled || !output.filePath) return { canceled: true };
  return { ok: true, ...recordStudioEditorSave('clips-splice', null, clipsEditorService().spliceRecord(lastClipsFile, recordIndex, slice.filePaths, insertionFrame, output.filePath)) };
});

handleIpc('desktop:format-inspector-capabilities', () => formatInspectorService().capabilities());

handleIpc('desktop:format-inspector-choose', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose a file to inspect',
    defaultPath: modsDefaultPath(),
    properties: ['openFile'],
    filters: [{ name: 'All supported formats', extensions: ['jsfb', 'inst', 'ycl', 'pck', 'moveset25', 'propsprofile', 'propmaps', 'arenaprofile'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  return { ok: true, inspection: formatInspectorService().inspect(result.filePaths[0]) };
});

handleIpc('desktop:format-inspector-export', async (_event, payload) => {
  const result = await dialog.showSaveDialog({
    title: 'Export the format report',
    defaultPath: path.join(app.getPath('documents'), 'aurora-format-report.json'),
    filters: [{ name: 'JSON report', extensions: ['json'] }]
  });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  const inspection = formatInspectorService().inspect(String((payload && payload.file) || ''));
  fs.writeFileSync(result.filePath, JSON.stringify(inspection, null, 2) + '\n', 'utf8');
  return { ok: true, output: result.filePath, bytes: fs.statSync(result.filePath).size };
});

handleIpc('desktop:runtime-signature-survey', async () => {
  const config = readToolConfig();
  const gameFolder = config.gameFolder || '';
  if (!gameFolder || !fs.existsSync(gameFolder) || !fs.statSync(gameFolder).isDirectory()) {
    return { ok: false, error: 'Choose the WWE 2K26 game folder first.' };
  }
  const gameExe = findCaseInsensitiveEntry(gameFolder, (entry) => entry.isFile() && /^wwe2k26.*\.exe$/i.test(entry.name));
  if (!gameExe) return { ok: false, error: 'WWE2K26_x64.exe was not found in the selected game folder.' };
  // The packaged app ships these under app/tools/entry-studio/tools; the repo keeps
  // them under animation/tools. Resolve the bundled copy first, because a packaged
  // install has no animation/ folder next to resources/.
  const manifestCandidates = [
    animationToolPath('runtime-signatures', 'wwe2k26.json')
  ];
  const toolPath = animationToolPath('runtime-signature-survey.js');
  const manifest = manifestCandidates.find(Boolean);
  if (!manifest || !toolPath) {
    return { ok: false, error: 'The runtime signature survey data is missing from this build. Reinstall AuroraForge, or run it from the source tree.' };
  }
  let survey;
  try {
    survey = require(toolPath);
  } catch (error) {
    return { ok: false, error: 'The runtime signature survey could not load: ' + String(error.message || error) };
  }
  return { ok: true, exe: gameExe, report: survey.survey(gameExe, manifest) };
});

handleIpc('desktop:format-inspector-compare-scenes', async () => {
  const first = await dialog.showOpenDialog({
    title: 'Choose the base arena scene .jsfb',
    defaultPath: modsDefaultPath(),
    properties: ['openFile'],
    filters: [{ name: 'Arena scene', extensions: ['jsfb'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (first.canceled || !first.filePaths.length) return { ok: false, canceled: true };
  const second = await dialog.showOpenDialog({
    title: 'Choose the changed arena scene .jsfb',
    defaultPath: path.dirname(first.filePaths[0]),
    properties: ['openFile'],
    filters: [{ name: 'Arena scene', extensions: ['jsfb'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (second.canceled || !second.filePaths.length) return { ok: false, canceled: true };
  return { ok: true, report: formatInspectorService().compareScenes(first.filePaths[0], second.filePaths[0]) };
});

handleIpc('desktop:format-inspector-check-props', async () => {
  const profile = await dialog.showOpenDialog({
    title: 'Choose a .propsprofile',
    defaultPath: modsDefaultPath(),
    properties: ['openFile'],
    filters: [{ name: 'Prop profile', extensions: ['propsprofile'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (profile.canceled || !profile.filePaths.length) return { ok: false, canceled: true };
  const root = await dialog.showOpenDialog({
    title: 'Choose the project or payload folder that holds the prop assets',
    properties: ['openDirectory']
  });
  if (root.canceled || !root.filePaths.length) return { ok: false, canceled: true };
  return { ok: true, report: formatInspectorService().checkPropDependencies(profile.filePaths[0], root.filePaths[0]) };
});

handleIpc('desktop:access-status', async () => accessStatus());
handleIpc('desktop:access-grants', async () => ({ ok: true, releases: unlockedReleaseLabels() }));
handleIpc('desktop:verify-access', async () => {
  if (accessStart().ownerKeyAccepted()) {
    return { ok: true, owner: true, method: 'owner_key', verifiedAt: new Date().toISOString() };
  }
  try {
    const result = await startAccessOAuthLogin();
    if (result && result.terminal && result.code === 'banned') {
      bannedAccessSession = result;
      verifiedAccessSession = null;
      clearStoredAccessSession();
      return result;
    }
    bannedAccessSession = null;
    verifiedAccessSession = result.ok ? writeStoredAccessSession({ ...result, verifiedAt: new Date().toISOString() }) : null;
    if (verifiedAccessSession) loadAppPage(BrowserWindow.getAllWindows()[0], START_PAGE);
    return result;
  } catch (error) {
    verifiedAccessSession = null;
    throw error;
  }
});

handleIpc('desktop:mod-suite-plan-update-merge', async () => {
  const update=await dialog.showOpenDialog({title:'Choose an UPDATE folder to inspect',properties:['openDirectory']});
  if(update.canceled||!update.filePaths.length)return {ok:false,canceled:true};
  const project=await dialog.showOpenDialog({title:'Choose the destination project with ModsGoHere',defaultPath:modsDefaultPath(),properties:['openDirectory']});
  if(project.canceled||!project.filePaths.length)return {ok:false,canceled:true};
  const toolPath = animationToolPath('plan-2k26-update-merge.js');
  if (!toolPath) return { ok: false, error: 'The UPDATE merge tool is missing from this build. Reinstall AuroraForge, or run it from the source tree.' };
  return {ok:true,plan:require(toolPath).plan(update.filePaths[0],project.filePaths[0])};
});

handleIpc('desktop:mod-suite-apply-update-merge', async (_event, groups) => {
  const update=await dialog.showOpenDialog({title:'Choose an UPDATE folder to merge',properties:['openDirectory']});
  if(update.canceled||!update.filePaths.length)return {ok:false,canceled:true};
  const project=await dialog.showOpenDialog({title:'Choose the destination project with ModsGoHere',defaultPath:modsDefaultPath(),properties:['openDirectory']});
  if(project.canceled||!project.filePaths.length)return {ok:false,canceled:true};
  const toolPath=animationToolPath('plan-2k26-update-merge.js');
  if(!toolPath)return {ok:false,error:'The UPDATE merge tool is missing from this build. Reinstall AuroraForge, or run it from the source tree.'};
  const tool=require(toolPath);
  return {ok:true,result:tool.apply(update.filePaths[0],project.filePaths[0],Array.isArray(groups)?groups:[])};
});

handleIpc('desktop:mod-suite-choose-audit-folder', async () => {
  const result = await dialog.showOpenDialog({ title: 'Choose a BakeMe or mod workspace folder to audit', properties: ['openDirectory'] });
  if (result.canceled || !result.filePaths.length) return { ok: false };
  return { ok: true, report: auditModSuiteFolder(result.filePaths[0]) };
});

handleIpc('desktop:mod-suite-open-folder', async (_event, folderPath) => {
  const target = path.resolve(String(folderPath || ''));
  if (!target || !fs.existsSync(target) || !fs.statSync(target).isDirectory()) throw new Error('The selected folder is unavailable.');
  const error = await shell.openPath(target);
  return { ok: !error, path: target, error };
});

handleIpc('desktop:workshop-capabilities', async () => workshopServices().capabilities.summarize());

// Setup owns the game folder in the tool config. The workshop services read a separate
// install registry file, so that registry is now a projection of the config: rebuilt on
// every access, including removal when a folder is cleared. This is the single place that
// decides "where is the game", which is what kept Setup and Mod Workshop disagreeing.
function syncGameRoots(registry) {
  if (!registry) return null;
  try {
    const sync = createGameRootSync({
      registry,
      readConfig: readToolConfig,
      isDirectory: (candidate) => {
        try { return fs.statSync(candidate).isDirectory(); } catch (_error) { return false; }
      },
      verify: (gameId, root) => {
        if (gameId !== 'wwe2k26') return {};
        try {
          const exe = findCaseInsensitiveEntry(root, (entry) => entry.isFile() && /^wwe2k26.*\.exe$/i.test(entry.name));
          if (!exe) return {};
          const hash = workshopServiceCache.capabilities.sha256(exe);
          return hash && hash === secureDataCtrlLinkManifest.gameExeSha256 ? { lastVerifiedExeSha256: hash } : {};
        } catch (_error) { return {}; }
      }
    });
    return sync.sync();
  } catch (error) {
    console.log('game-root sync skipped: ' + String(error.message || error));
    return null;
  }
}

handleIpc('desktop:workshop-choose-wwe2k26', async () => {
  const result = await dialog.showOpenDialog({ title: 'Choose your WWE 2K26 installation', properties: ['openDirectory'] });
  if (result.canceled || !result.filePaths.length) return { ok: false };
  const root = path.resolve(result.filePaths[0]);
  const executable = path.join(root, secureDataCtrlLinkManifest.hostExecutable);
  if (!fs.existsSync(executable) || !fs.lstatSync(executable).isFile() || fs.lstatSync(executable).isSymbolicLink()) throw new Error('That folder does not contain a regular WWE2K26_x64.exe file.');
  const config = readToolConfig();
  config.gameFolder = root;
  writeToolConfig(config);
  syncGameRoots(workshopServices().registry);
  return { ok: true, capabilities: workshopServices().capabilities.summarize() };
});

handleIpc('desktop:workshop-choose-secure-loader', async () => {
  const result = await dialog.showOpenDialog({ title: 'Choose the verified Secure DataCtrlLink dinput8.dll', properties: ['openFile'], filters: [{ name: 'Secure DataCtrlLink', extensions: ['dll'] }] });
  if (result.canceled || !result.filePaths.length) return { ok: false };
  const selected = path.resolve(result.filePaths[0]);
  const stat = fs.lstatSync(selected);
  if (!stat.isFile() || stat.isSymbolicLink() || path.basename(selected).toLowerCase() !== 'dinput8.dll') throw new Error('Select the regular release file named dinput8.dll.');
  const sha256 = workshopServices().capabilities.sha256(selected);
  if (sha256 !== secureDataCtrlLinkManifest.dllSha256) throw new Error('Selection blocked: this DLL checksum is not the checksum pinned by the compatibility manifest.');
  selectedSecureLoaderSource = selected;
  return { ok: true, name: path.basename(selected), sha256, version: secureDataCtrlLinkManifest.loaderVersion };
});

handleIpc('desktop:workshop-choose-secure-loader-zip', async () => {
  const result = await dialog.showOpenDialog({ title: 'Choose the Secure DataCtrlLink release ZIP pinned by the compatibility manifest', properties: ['openFile'], filters: [{ name: 'Secure DataCtrlLink release', extensions: ['zip'] }] });
  if (result.canceled || !result.filePaths.length) return { ok: false };
  const staged = workshopServices().releases.validateAndStage(result.filePaths[0]);
  workshopServices().releases.cleanupStagedDll(selectedSecureLoaderSource);
  selectedSecureLoaderSource = staged.dllPath;
  return { ok: true, zipSha256: staged.zipSha256, dllSha256: staged.dllSha256, version: staged.version, entryCount: staged.entryCount };
});

handleIpc('desktop:workshop-download-secure-loader', async (_event, request) => {
  if (!request || request.confirm !== true || Object.keys(request).some((key) => key !== 'confirm')) throw new Error('Explicit download confirmation is required.');
  const staged = await workshopServices().releases.downloadAndStage();
  workshopServices().releases.cleanupStagedDll(selectedSecureLoaderSource);
  selectedSecureLoaderSource = staged.dllPath;
  return { ok: true, zipSha256: staged.zipSha256, dllSha256: staged.dllSha256, version: staged.version, entryCount: staged.entryCount };
});

handleIpc('desktop:workshop-install-secure-loader', async (_event, request) => {
  if (!request || request.confirm !== true || Object.keys(request).some((key) => key !== 'confirm')) throw new Error('Explicit install confirmation is required.');
  if (!selectedSecureLoaderSource) throw new Error('Choose and verify the Secure DataCtrlLink release DLL first.');
  const installedSource = selectedSecureLoaderSource;
  const operation = workshopServices().loader.install(installedSource);
  selectedSecureLoaderSource = '';
  workshopServices().releases.cleanupStagedDll(installedSource);
  return { ok: true, operation, capabilities: workshopServices().capabilities.summarize() };
});

handleIpc('desktop:workshop-rollback-secure-loader', async (_event, request) => {
  if (!request || request.confirm !== true || typeof request.operationId !== 'string' || Object.keys(request).some((key) => !['confirm', 'operationId'].includes(key))) throw new Error('A verified operation and explicit rollback confirmation are required.');
  const operation = workshopServices().loader.rollback(request.operationId);
  return { ok: true, operation, capabilities: workshopServices().capabilities.summarize() };
});

handleIpc('desktop:workshop-journal', async () => workshopServices().journal.list(50));
handleIpc('desktop:workshop-redacted-report', async () => workshopServices().journal.redactedReport(workshopServices().capabilities.summarize()));
handleIpc('desktop:workshop-loader-diagnostics', async () => workshopServices().diagnostics.read());
handleIpc('desktop:workshop-cak-collisions', async () => workshopServices().collisions.scan());
handleIpc('desktop:workshop-mod-manifest', async () => workshopServices().modManifest.read());
// CAK import panel (loaders/Secure-DataCtrlLink-WWE2K26/docs/CAK-IMPORT-UI.md).
handleIpc('desktop:cak-import-default-folder', async () => {
  const gameFolder = readToolConfig().gameFolder || '';
  if (!gameFolder || !fs.existsSync(gameFolder)) return { ok: false, folder: '', reason: 'Choose the WWE 2K26 game folder in Setup first.' };
  const folder = path.join(gameFolder, 'imports');
  fs.mkdirSync(folder, { recursive: true });
  return { ok: true, folder };
});
handleIpc('desktop:cak-import-choose-folder', async () => cakImportService().chooseFolder());
handleIpc('desktop:cak-import-scan', async (_event, request) => cakImportService().scan(request));
handleIpc('desktop:cak-import-rejects', async (_event, request) => cakImportService().rejects(request));
handleIpc('desktop:cak-import-plan-fixes', async (_event, request) => cakImportService().planFixes(request));
handleIpc('desktop:cak-import-apply-fixes', async (_event, request) => cakImportService().applyFixes(request));
// The plain commit path uses the same gate/backup service as the gated one; it
// no longer forces approval or bypasses the pre-install decision.
handleIpc('desktop:cak-import-commit', async (_event, request) => importSetup().commitCaks(request || {}));
handleIpc('desktop:cak-import-discard', async (_event, request) => cakImportService().discard(request));
handleIpc('desktop:cak-import-normalize-manifest', async (_event, request) => cakImportService().normalizeImportedManifest(request));
handleIpc('desktop:import-setup-preflight', async () => importSetup().preflight());
handleIpc('desktop:import-scan-children', async (_event, request) => importSetup().scanChildren(request || {}));
handleIpc('desktop:import-additive-plan', async (_event, request) => importSetup().planAdditive(request || {}));
handleIpc('desktop:import-additive-convert', async (_event, request) => importSetup().convertAdditive(request || {}));
handleIpc('desktop:import-overwrite-plan', async (_event, request) => importSetup().planOverwrite(request || {}));
handleIpc('desktop:import-overwrite-import', async (_event, request) => importSetup().convertOverwrite(request || {}));
handleIpc('desktop:import-cak-commit-gated', async (_event, request) => importSetup().commitCaks(request || {}));
// Pre-install backup/import services (Phase 1: no modal; service/IPC only).
handleIpc('desktop:game-mods-classify', async () => ({ ok: true, inventory: gameModsClassifier().classifyFolder(gameModsRoot()) }));
handleIpc('desktop:game-mods-backup', async (_event, request) => {
  if (!request || request.confirm !== true) throw new Error('Backing up the game mods folder needs explicit confirmation.');
  return gameModsBackup().backup(request);
});
handleIpc('desktop:game-mods-backups', async () => ({ ok: true, runs: gameModsBackup().listRuns() }));
handleIpc('desktop:game-mods-stage-imports', async (_event, request) => {
  if (!request || request.approve !== true) throw new Error('Staging import copies needs explicit confirmation.');
  return gameModsImport().stageFromMods(request);
});
handleIpc('desktop:game-mods-stage-rollback', async (_event, request) => {
  if (!request || request.approve !== true) throw new Error('Rolling back an import stage needs explicit confirmation.');
  return gameModsImport().rollbackStage(request);
});
handleIpc('desktop:game-mods-stages', async () => ({ ok: true, stages: gameModsImport().listStages() }));
// Pre-install gate + one-run orchestrator (Phase 2).
handleIpc('desktop:import-gate-preflight', async (_event, gameId) => importGate().preflight(gameId || 'wwe2k26'));
handleIpc('desktop:import-gate-decide', async (_event, request) => importGate().decide(request || {}));
// There is deliberately no renderer "gate complete/fail" channel. Completion
// happens in the main process after the verified backup or import run returns;
// a renderer can neither mint a completed record nor a backup hash.
handleIpc('desktop:import-run-preflight', async () => importRuns().preflight());
handleIpc('desktop:import-detect-source', async (_event, request) => importRuns().planSource(request || {}));
handleIpc('desktop:import-run-start', async (_event, request) => importRuns().start(request || {}));
handleIpc('desktop:import-run-status', async (_event, request) => importRuns().status(request && request.runId));
handleIpc('desktop:import-run-list', async () => ({ ok: true, runs: importRuns().listRuns(), active: importRuns().activeRun() }));
handleIpc('desktop:import-run-commit', async (_event, request) => {
  const input = request || {};
  const result = importRuns().commit(input);
  if (!input.gateId) return { ...result, gate: null };
  // The gate record is completed only after a main-side verified backup with
  // the exact manifest hash exists. A failure here is not swallowed: the run is
  // committed but the caller must see that the install gate could not be
  // completed, and rollback stays available.
  const gate = importGate().complete({
    gameId: input.gameId || 'wwe2k26',
    gateId: input.gateId,
    runId: result.runId,
    backupManifestSha256: result.backup && result.backup.manifestSha256
  });
  return { ...result, gate };
});
handleIpc('desktop:import-run-rollback', async (_event, request) => importRuns().rollback(request || {}));
handleIpc('desktop:import-run-fix-safe', async (_event, request) => importRuns().fixSafe(request || {}));
handleIpc('desktop:import-run-abandon', async (_event, request) => importRuns().abandon(request || {}));
// Shared ModsGoHere bake (AGENTS.md "Mod flow").
handleIpc('desktop:mods-bake-plan', async (_event, request) => modsBakeService().plan(request || {}));
handleIpc('desktop:mods-bake-run', async (_event, request) => modsBakeService().bake(request || {}));
// Custom pyro effects: character pyro slot lists.
handleIpc('desktop:pyro-catalogue', async () => pyroService().catalogue());
handleIpc('desktop:pyro-choose-file', async () => pyroService().chooseFile());
handleIpc('desktop:pyro-choose-placement-file', async () => pyroService().choosePlacementFile());
handleIpc('desktop:pyro-choose-output', async () => pyroService().chooseOutputFolder());
handleIpc('desktop:pyro-scan', async (_event, request) => pyroService().scan(request));
handleIpc('desktop:pyro-plan', async (_event, request) => pyroService().plan(request));
handleIpc('desktop:pyro-write', async (_event, request) => pyroService().write(request));
handleIpc('desktop:pyro-list-placements', async (_event, request) => pyroService().listPlacements(request || {}));
handleIpc('desktop:pyro-write-placement', async (_event, request) => pyroService().writePlacement(request || {}));
handleIpc('desktop:pyro-inspect-sequence', async (_event, request) => pyroService().inspectSequence(request || {}));
handleIpc('desktop:pyro-write-sequence-timing', async (_event, request) => pyroService().writeSequenceTiming(request || {}));
handleIpc('desktop:pyro-save-report', async (_event, request) => pyroService().saveReport(request));
handleIpc('desktop:pyro-characters', async () => pyroService().characters());
handleIpc('desktop:pyro-effect-colours', async (_event, request) => pyroService().effectColours(request || {}));
handleIpc('desktop:pyro-recolour', async (_event, request) => pyroService().recolourEffect(request || {}));
handleIpc('desktop:pyro-write-workspace', async (_event, request) => pyroService().writeIntoWorkspace(request || {}));
handleIpc('desktop:pyro-prepare-characters', async () => {
  const state = modsWorkspace().getState();
  if (!state || !state.modsGoHere) throw new Error('Choose your mods folder in Setup first.');
  const workspaceRoot = path.basename(String(state.modsGoHere)).toLowerCase() === 'modsgohere'
    ? path.dirname(String(state.modsGoHere))
    : String(state.modsGoHere);
  const provisioning = provisionWorkspaceNow(workspaceRoot);
  return { ok: provisioning.ok, provisioning, characters: pyroService().characters() };
});
handleIpc('desktop:workshop-save-mod-manifest', async (_event, request) => {
  const saved = workshopServices().modManifest.save(request);
  const operation = saved.operation || {};
  const manifestPath = operation.target || null;
  let sha256 = operation.installedSha256 || null;
  if (!sha256 && manifestPath) {
    try { sha256 = await fileSha256(manifestPath); } catch (_error) { sha256 = null; }
  }
  const enabledCount = (items) => Array.isArray(items) ? items.filter((item) => item && item.enabled).length : null;
  // Changing the manifest changes what the loader mounts; it is still not a
  // package verification or an owner-observed game run.
  return recordStudioEditorSave('workshop-save-manifest', null, {
    ...saved,
    root: manifestPath,
    sha256,
    receipt: {
      manifestPath,
      caks: enabledCount(saved.manifest && saved.manifest.caks),
      packages: enabledCount(saved.manifest && saved.manifest.packages),
      previousSha256: operation.previousSha256 || null,
      backup: operation.backup || null,
      operationId: operation.id || null
    }
  });
});
