'use strict';

// Page smoke harness: loads every app page in a real (hidden) Electron window and fails
// loudly when the page is blank, unstyled, control-less or throws at load.
//
// Run under Electron, from umbrella-app:
//   npx electron scripts/smoke-pages.js
//
// `npm run verify` and the unit tests only read source, so they cannot tell a dead page
// from a working one. This script does the one thing they cannot: execute the page.
//
// The pure helpers below are exported and are covered by scripts/smoke-pages.test.js under
// plain `node --test`; all Electron-only code lives behind a runtime guard, so requiring this
// module under plain node never opens a window.

const fs = require('fs');
const os = require('os');
const path = require('path');

const APP_DIR = path.join(__dirname, '..', 'app');
const REPO_DIR = path.join(__dirname, '..', '..');
const PRELOAD_PATH = path.join(__dirname, '..', 'electron', 'preload.js');
const DEFAULT_TEMP_DIR = path.join(os.tmpdir(), 'opencode');

// Load timeout for one page. A hidden window on a busy machine still finishes in well under this.
const LOAD_TIMEOUT_MS = 20000;
// Rest before asking the page questions, so its own DOMContentLoaded handlers have run.
const SETTLE_MS = 250;
// Late DOM work (a grid built on load) still counts; keep asking for the extra selectors this long.
const EXTRA_RETRY_MS = 3000;
const RETRY_INTERVAL_MS = 150;
// Time for a page's click handlers (and their IPC round trip) to settle before reading results.
const CLICK_SETTLE_MS = 700;
// The deep pass polls for real service data to arrive and render.
const DEEP_TIMEOUT_MS = 6000;
// Whole-page watchdog: load + settle + assertion retries + room for a slow renderer.
const PAGE_TIMEOUT_MS = LOAD_TIMEOUT_MS + EXTRA_RETRY_MS + 10000;

// Pages that are deliberately not loaded as normal pages. One line of reason each.
// access-gate.html is the app's substitute page while access is unverified; it navigates onward.
const PAGE_SKIPS = {
  'access-gate.html': 'access gate: the app serves it instead of a page until access is verified, and it redirects onward'
};

// Pages that are pure documents/handbook content and genuinely have no button, input,
// select or link. Every current page has at least one control, so this is empty on purpose;
// add an entry (with a reason) only for a real document-only page.
const CONTROL_EXEMPT_PAGES = {};

// Per-page extras: CSS selectors (or `expr:` JavaScript expressions evaluated inside the
// page) that must resolve. A page can pass the generic checks and still be dead; this table
// is what pins the editors' real roots. Keep it small and stable - it is an assertion table,
// not a feature inventory.
const ASSERTIONS = [
  { page: 'not-tribute.html', extra: ['#ntGrid'], note: 'capability grid' },
  { page: 'jsfb-editor.html', extra: ['#jsfbSectionGrid'], note: 'JSFB section grid' },
  { page: 'team-editor.html', extra: ['#stableRows'], note: 'team/stable table body' },
  { page: 'audio-studio.html', extra: ['#audTablesRows'], note: 'audio tables body' },
  { page: 'roster-editors.html', extra: ['#rosterTablesRows'], note: 'roster tables body' },
  { page: 'match-type-editor.html', extra: ['#mtRows', 'expr:!!document.querySelector("#mtRows").closest("table")'], note: 'root match-type table' },
  { page: 'cutscene-editor.html', extra: ['#ctRegistryRows', 'expr:!!document.querySelector("#ctRegistryRows").closest("table")'], note: 'root cutscene table' },
  { page: 'universe-editor.html', extra: ['#chooseBase'], note: 'base profile choose button' },
  { page: 'mod-workshop.html', extra: ['#cakImportPanel', '#chooseImportFolder', '#scanImportFolder', '#importRejected', '#commitImport'], note: 'CAK import panel root and controls' },
  { page: 'pyro-effects.html', extra: ['#pyroPanel', '#choosePyroFile', '#scanPyro', '#pyroSlots', '#pyroEffectSearch', '#savePyroCopy'], note: 'custom pyro editor root and controls' },
  { page: 'mod-workshop.html', extra: ['#modsBakePanel', '#modsBakePlan', '#modsBakeRun'], note: 'shared ModsGoHere bake panel' },
  { page: 'audio-studio.html', extra: ['#musicRows', 'expr:(function(){var r=document.querySelector("#musicRows tr"); if(!r) return false; r.dispatchEvent(new MouseEvent("click",{bubbles:true})); var p=document.querySelector("#trackEditor"); return !!p && p.style.display !== "none";})()'], note: 'clicking a picker row opens the track editor' }
];

// A page that legitimately ships no stylesheet at all must be named here with a reason.
// Every current app page links one, so this is empty on purpose.
const STYLESHEET_EXEMPT_PAGES = {
  // 'some-print-page.html': 'reason the page must not load a stylesheet'
};

// Per-page bridge assertion: the namespace+method the page's own script actually calls.
// A missing namespace is the "page loads but every button does nothing" failure, which the
// generic getAppInfo() check above cannot see. Read from each page's script, not guessed.
const BRIDGE_ASSERTIONS = [
  { page: 'not-tribute.html', path: 'notTribute.getCatalog', source: 'assets/js/not-tribute.js' },
  { page: 'jsfb-editor.html', path: 'jsfbEditor.chooseFile', source: 'assets/js/jsfb-editor.js' },
  { page: 'team-editor.html', path: 'teamEditor.inspectStable', source: 'assets/js/stable-tables.js' },
  { page: 'audio-studio.html', path: 'audioStudio.saveConfig', source: 'assets/js/audio-studio-page.js' },
  { page: 'roster-editors.html', path: 'rosterEditor.status', source: 'assets/js/roster-editors.js' },
  { page: 'match-type-editor.html', path: 'matchType.inspect', source: 'assets/js/match-type-editor.js' },
  { page: 'cutscene-editor.html', path: 'cutscene.inspect', source: 'assets/js/cutscene-editor.js' },
  { page: 'universe-editor.html', path: 'universeProfile.chooseFile', source: 'assets/js/universe-editor.js' },
  { page: 'mod-workshop.html', path: 'cakImport.chooseFolder', source: 'assets/js/mod-workshop.js' },
  { page: 'pyro-effects.html', path: 'pyro.write', source: 'assets/js/pyro-effects.js' },
  { page: 'mod-workshop.html', path: 'modsBake.run', source: 'assets/js/mods-bake.js' }
];

// Click mode: the controls that prove a page responds, and the IPC channels that prove it.
// The page's load button is clicked first where one exists (it may legitimately bail out with
// no data); the root/choose control follows and is the one that must reach the main process.
const CLICK_TESTS = [
  { page: 'not-tribute.html', controls: ['#ntCreate'], expect: ['desktop:mods-state'] },
  { page: 'jsfb-editor.html', controls: ['#jsfbOpen'], expect: ['desktop:jsfb-editor-choose-file'] },
  { page: 'team-editor.html', controls: ['#stableLoad', '#stableRootChoose'], expect: ['desktop:team-editor-stable-choose-root'] },
  { page: 'audio-studio.html', controls: ['#audTablesLoad', '#audTablesChooseRoot'], expect: ['desktop:audio-tables-choose-root'] },
  { page: 'roster-editors.html', controls: ['#rosterTablesLoad', '#rosterTablesChooseRoot'], expect: ['desktop:roster-tables-choose-root'] },
  { page: 'match-type-editor.html', controls: ['#mtLoad', '#mtChooseRoot'], expect: ['desktop:match-type-inspect', 'desktop:match-type-choose-root'] },
  { page: 'cutscene-editor.html', controls: ['#ctLoad', '#ctChooseRoot'], expect: ['desktop:cutscene-inspect', 'desktop:cutscene-choose-root'] },
  { page: 'universe-editor.html', controls: ['#chooseBase'], expect: ['desktop:universe-choose-file'] }
];

// Deep mode: the editors with real fixture data. Each page gets a temp tree under
// %TEMP%\opencode\smoke-deep-<timestamp>\ mirroring the game layout, its chooser channel
// returns that temp path, and the read channel answers from the real service in
// umbrella-app/electron/services (the same service main.js registers) - never a fake.
const FIXTURES_DIR = path.join(REPO_DIR, 'animation', 'tools', 'fixtures');

const DEEP_TESTS = [
  {
    page: 'team-editor.html',
    wiring: 'stable',
    describe: 'Stable/StableAnnounceStrings.jsfb + Cutscene/ListData/StableEntranceListData.jsfb',
    files: [
      { from: 'stable/StableAnnounceStrings.jsfb', to: 'Stable/StableAnnounceStrings.jsfb' },
      { from: 'stable/StableEntranceListData.jsfb', to: 'Cutscene/ListData/StableEntranceListData.jsfb' }
    ],
    channels: ['desktop:team-editor-stable-choose-root', 'desktop:team-editor-stable-inspect'],
    check: { kind: 'rows', selector: '#stableRows', statusSelector: '#stableStatus' }
  },
  {
    page: 'match-type-editor.html',
    wiring: 'matchType',
    describe: 'Rules/GameTypeData.jsfb + Rules/TagRuleData.jsfb + MatchCreator/MatchCreatorTables.jsfb',
    files: [
      { from: 'matchtype/Rules/GameTypeData.jsfb', to: 'Rules/GameTypeData.jsfb' },
      { from: 'matchtype/Rules/TagRuleData.jsfb', to: 'Rules/TagRuleData.jsfb' },
      { from: 'matchtype/MatchCreator/MatchCreatorTables.jsfb', to: 'MatchCreator/MatchCreatorTables.jsfb' }
    ],
    channels: ['desktop:match-type-choose-root', 'desktop:match-type-inspect'],
    check: { kind: 'rows', selector: '#mtRows', statusSelector: '#mtStatus' }
  },
  {
    page: 'roster-editors.html',
    wiring: 'rosterTables',
    describe: 'Roster/LocationsData.jsfb + Roster/RefereeSelect.jsfb',
    files: [
      { from: 'roster/LocationsData.jsfb', to: 'Roster/LocationsData.jsfb' },
      { from: 'roster/RefereeSelect.jsfb', to: 'Roster/RefereeSelect.jsfb' }
    ],
    channels: ['desktop:roster-tables-choose-root', 'desktop:roster-tables-inspect'],
    check: { kind: 'rows', selector: '#rosterTablesRows', statusSelector: '#rosterTablesStatus' }
  },
  {
    page: 'universe-editor.html',
    wiring: 'universe',
    describe: 'generated universe profile (schemaVersion + shows/roster/titles arrays)',
    files: [],
    generatedProfile: 'UniverseProfile.json',
    channels: ['desktop:universe-choose-file', 'desktop:universe-inspect'],
    check: { kind: 'universe', selector: '#baseFacts', statusSelector: '#status' }
  },
  {
    page: 'jsfb-editor.html',
    wiring: 'jsfb',
    describe: 'native/modes/MatchTypeData.jsfb',
    files: [{ from: 'native/modes/MatchTypeData.jsfb', to: 'Reference/MatchTypeData.jsfb' }],
    channels: ['desktop:jsfb-editor-choose-file', 'desktop:jsfb-editor-open-path'],
    check: { kind: 'jsfb', selector: '#jsfbIdentifier', statusSelector: '#jsfbStatus' }
  },
  {
    page: 'cutscene-editor.html',
    wiring: 'cutscene',
    describe: 'Cutscene/CutsceneNoRegistry.jsfb + Cutscene/ListData cast and fallback tables',
    files: [
      { from: 'cutscene/CutsceneNoRegistry.jsfb', to: 'Cutscene/CutsceneNoRegistry.jsfb' },
      { from: 'cutscene/CutsceneCastData.jsfb', to: 'Cutscene/ListData/CutsceneCastData.jsfb' },
      { from: 'cutscene/CutsceneFallbackData.jsfb', to: 'Cutscene/ListData/CutsceneFallbackData.jsfb' }
    ],
    channels: ['desktop:cutscene-choose-root', 'desktop:cutscene-inspect'],
    check: { kind: 'rows', selector: '#ctRegistryRows', statusSelector: '#ctStatus' }
  },
  {
    page: 'audio-studio.html',
    wiring: 'audioTables',
    describe: 'Audio/MusicList.jsfb + Audio/Generated/BnkPckData.jsfb + MSC/Global/Soundtracks.jsfb',
    files: [
      { from: 'audio/MusicList.jsfb', to: 'Audio/MusicList.jsfb' },
      { from: 'audio/BnkPckData.jsfb', to: 'Audio/Generated/BnkPckData.jsfb' },
      { from: 'audio/Soundtracks.jsfb', to: 'MSC/Global/Soundtracks.jsfb' }
    ],
    channels: ['desktop:audio-tables-choose-root', 'desktop:audio-tables-inspect'],
    check: { kind: 'rows', selector: '#audTablesRows', statusSelector: '#audTablesStatus' }
  }
];

// Named honestly rather than faked: no fixture set satisfies these services exactly.
// Empty as of 2026-11-12 - cutscene and audio now have real v116 fixtures and run deep.
// Add an entry only when a service needs data this repository does not have.
const DEEP_UNAVAILABLE = {};

function deepTestFor(page) {
  return DEEP_TESTS.find((item) => item.page === page) || null;
}

// A small valid profile: schemaVersion plus three arrays the universe format already knows.
function buildUniverseProfileFixture() {
  return {
    schemaVersion: 1,
    profile: { name: 'Smoke Universe', promotion: 'Raw' },
    shows: [{ id: 1, name: 'Monday Night Raw' }, { id: 2, name: 'Friday Night SmackDown' }],
    roster: [{ id: 1, name: 'Smoke Tester' }],
    titles: [{ id: 1, name: 'Smoke Championship' }]
  };
}

// Copy the real fixtures into a temp game-layout tree. Missing fixture = unavailable with the
// missing path named; any other setup error (including a service-shaped profile we cannot
// write) is also unavailable, because the deep pass could not be attempted at all.
function prepareDeepFixtures(options) {
  const settings = options || {};
  const tempRoot = settings.tempRoot;
  const fixturesDir = settings.fixturesDir || FIXTURES_DIR;
  const wanted = settings.pages || DEEP_TESTS.map((entry) => entry.page);
  const prepared = {};
  const unavailable = {};
  for (const entry of DEEP_TESTS) {
    if (!wanted.includes(entry.page)) continue;
    try {
      const missing = (entry.files || []).find((file) => !fs.existsSync(path.join(fixturesDir, ...file.from.split('/'))));
      if (missing) {
        unavailable[entry.page] = 'no fixture for ' + missing.from;
        continue;
      }
      const pageRoot = path.join(tempRoot, entry.page.replace(/\.html$/, ''));
      fs.mkdirSync(pageRoot, { recursive: true });
      const files = [];
      for (const file of entry.files || []) {
        const source = path.join(fixturesDir, ...file.from.split('/'));
        const target = path.join(pageRoot, ...file.to.split('/'));
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(source, target);
        files.push({ from: file.from, to: file.to, bytes: fs.statSync(target).size, target });
      }
      let profilePath = '';
      if (entry.generatedProfile) {
        profilePath = path.join(pageRoot, entry.generatedProfile);
        fs.writeFileSync(profilePath, JSON.stringify(buildUniverseProfileFixture(), null, 2) + '\n', 'utf8');
      }
      prepared[entry.page] = { root: pageRoot, profilePath, files, describe: entry.describe };
    } catch (error) {
      unavailable[entry.page] = 'fixture setup failed: ' + String((error && error.message) || error);
    }
  }
  return { pages: prepared, unavailable };
}

// Runs in the renderer after the deep click: proves the page shows the data it read.
function buildDeepCheckScript(check) {
  const selector = JSON.stringify(check.selector);
  const statusSelector = JSON.stringify(check.statusSelector || '');
  const status = 'const statusNode = ' + statusSelector + ' ? document.querySelector(' + statusSelector + ') : null;'
    + ' const statusText = statusNode ? String(statusNode.textContent || "").trim() : "";';

  if (check.kind === 'rows') {
    return `(() => {
  ${status}
  const rows = Array.from(document.querySelectorAll(${selector} + ' tr')).filter((row) => String(row.textContent || '').trim().length > 0);
  return { ok: rows.length > 0, rows: rows.length, metric: rows.length + ' rows', detail: 'rows=' + rows.length, status: statusText };
})()`;
  }
  if (check.kind === 'universe') {
    return `(() => {
  ${status}
  const facts = document.querySelector(${selector});
  const text = facts ? String(facts.innerText || facts.textContent || '') : '';
  const visible = !!facts && !facts.hidden;
  const ok = visible && /Schema version\\s*\\d/i.test(text) && /Validation\\s*valid/i.test(text);
  return { ok, rows: 0, metric: 'schema version shown', detail: (visible ? 'visible' : 'not visible') + ': ' + text.replace(/\\s+/g, ' ').trim().slice(0, 180), status: statusText };
})()`;
  }
  return `(() => {
  ${status}
  const node = document.querySelector(${selector});
  const panel = document.querySelector('#jsfbTreePanel');
  const text = node ? String(node.textContent || '').trim() : '';
  const ok = /^Identifier:\\s*\\S+/.test(text) && !!panel && !panel.hidden;
  return { ok, rows: 0, metric: 'identifier shown', detail: 'identifier=' + (text || '(empty)') + ' panel=' + (panel ? (panel.hidden ? 'hidden' : 'visible') : 'missing'), status: statusText };
})()`;
}

// Dialog/chooser channels take the clean cancel path; everything else gets an empty object,
// except channels whose real handler returns a structured payload. A bare {} there breaks the
// page before any control exists to click, which would be a harness artifact rather than a
// page defect, so those few get the smallest faithful shape.
const STUB_PAYLOADS = {
  'desktop:mods-state': { state: { configured: false, exists: false, modsGoHere: '', workspaceRoot: null } },
  'desktop:not-tribute-get-catalog': {
    capabilities: [],
    parityRoadmap: [],
    modsGoHere: { payloadRoot: 'mods', supportFolders: [], starterFiles: [] }
  },
  'desktop:converter-conversion-matrix': { pairs: [], sourceGames: [], targetGames: [] }
};

const CHOOSER_CHANNEL_PATTERN = /choose|pick/i;

function channelResponseFor(channel) {
  if (CHOOSER_CHANNEL_PATTERN.test(String(channel))) return { canceled: true };
  return STUB_PAYLOADS[channel] || {};
}

function parsePreloadBridge(source) {
  const text = String(source || '');
  const channels = new Set();
  const channelPattern = /ipcRenderer\.invoke\(\s*['"]([^'"]+)['"]/g;
  let match;
  while ((match = channelPattern.exec(text))) channels.add(match[1]);

  const bridge = {};
  const namespacePattern = /(?:^|[,{\s])([A-Za-z0-9_]+)\s*:\s*\{([^{}]*)\}/g;
  while ((match = namespacePattern.exec(text))) {
    const name = match[1];
    const body = match[2];
    if (!body.includes('ipcRenderer.invoke(')) continue;
    const methods = [];
    const methodPattern = /([A-Za-z0-9_]+)\s*:\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z0-9_$]+)?\s*=>/g;
    let methodMatch;
    while ((methodMatch = methodPattern.exec(body))) methods.push(methodMatch[1]);
    bridge[name] = methods;
  }
  return { channels: Array.from(channels).sort(), bridge };
}

function discoverPreloadChannels(preloadPath) {
  return parsePreloadBridge(fs.readFileSync(preloadPath, 'utf8')).channels;
}

function bridgeAssertionFor(page) {
  const entry = BRIDGE_ASSERTIONS.find((item) => item.page === page);
  return entry ? entry.path : '';
}

function clickTestFor(page) {
  return CLICK_TESTS.find((item) => item.page === page) || null;
}

// Electron rejects `ipcRenderer.invoke` when no handler is registered. The smoke harness
// stubs every preload channel, so this should now only appear if a page invents a channel the
// preload never declared. Kept as a warning: a stubbed call resolves, a missing handler is an
// Electron message, not necessarily a page bug.
const IPC_NOISE_PATTERN = /No handler registered for 'desktop:|Error invoking remote method/i;

function normalizeLevel(level) {
  if (typeof level === 'string') {
    const lowered = level.toLowerCase();
    return lowered === 'warn' ? 'warning' : lowered;
  }
  // Legacy console-message levels: 0 verbose, 1 info, 2 warning, 3 error.
  return ['debug', 'info', 'warning', 'error'][Number(level)] || 'info';
}

// Electron has moved console-message from (event, level, message, line, sourceId) to a single
// event object with .level/.message. Accept both so the harness works across versions.
function readConsoleMessage(args) {
  const first = args && args[0];
  if (first && typeof first === 'object' && typeof first.message === 'string' && first.level !== undefined) {
    return {
      level: normalizeLevel(first.level),
      message: String(first.message),
      sourceId: String(first.sourceId || ''),
      line: Number(first.lineNumber || 0)
    };
  }
  return {
    level: normalizeLevel(args && args[1]),
    message: String((args && args[2]) || ''),
    sourceId: String((args && args[4]) || ''),
    line: Number((args && args[3]) || 0)
  };
}

function isHarnessNoise(message) {
  return IPC_NOISE_PATTERN.test(String(message || ''));
}

function discoverPages(appDir) {
  return fs.readdirSync(appDir)
    .filter((name) => /\.html$/i.test(name))
    .sort((left, right) => left.localeCompare(right));
}

function parseMetaRefresh(html) {
  const match = String(html || '').match(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/i);
  if (!match) return null;
  const contentMatch = match[0].match(/content\s*=\s*["']([^"']*)["']/i);
  const content = contentMatch ? contentMatch[1] : '';
  const urlMatch = content.match(/url\s*=\s*([^"'\s;]+)/i);
  return { tag: match[0], target: urlMatch ? urlMatch[1] : '' };
}

// Decide whether a page is loaded and asserted, or skipped with a recorded reason.
function classifyPage(page, html) {
  if (PAGE_SKIPS[page]) return { page, skip: true, reason: PAGE_SKIPS[page] };
  const refresh = parseMetaRefresh(html);
  if (refresh) {
    return {
      page,
      skip: true,
      reason: 'meta-refresh shim: redirects immediately to ' + (refresh.target || 'another page')
    };
  }
  if (CONTROL_EXEMPT_PAGES[page]) return { page, skip: true, reason: CONTROL_EXEMPT_PAGES[page] };
  return { page, skip: false, reason: '' };
}

function assertionFor(page) {
  const entry = ASSERTIONS.find((item) => item.page === page);
  return entry ? entry.extra : [];
}

// Built once per page, run inside the renderer. No eval: expression extras are inlined at
// build time so the page's own CSP (`script-src 'self'`) cannot block them.
// options: { bridgePath, stylesheetExemptReason }
function buildAssertionScript(extras, options) {
  const settings = options || {};
  const extraBlocks = (extras || []).map((raw) => {
    const name = JSON.stringify(raw);
    if (raw.startsWith('expr:')) {
      return '  { let ok = false; let detail = ""; try { ok = Boolean(' + raw.slice(5) + '); } catch (error) { detail = String((error && error.message) || error); } extras.push({ name: ' + name + ', ok, detail }); }';
    }
    return '  { const el = document.querySelector(' + name + '); extras.push({ name: ' + name + ', ok: !!el, detail: el ? (el.tagName.toLowerCase() + " children=" + el.children.length) : "not found" }); }';
  }).join('\n');

  const bridgeBlock = settings.bridgePath
    ? `  const bridgePath = ${JSON.stringify(settings.bridgePath)};
  let bridgeNode = window.WWE2K26Desktop;
  let bridgeMissing = '';
  for (const part of bridgePath.split('.')) {
    if (!bridgeNode || typeof bridgeNode[part] === 'undefined') { bridgeMissing = part; break; }
    bridgeNode = bridgeNode[part];
  }
  const pageBridgeOk = !bridgeMissing && typeof bridgeNode === 'function';
  checks.push({ name: 'bridge:' + bridgePath, ok: pageBridgeOk, detail: bridgeMissing ? 'missing ' + bridgeMissing + ' on WWE2K26Desktop' : typeof bridgeNode });`
    : '  // no per-page bridge assertion for this page';

  const stylesheetBlock = settings.stylesheetExemptReason
    ? `  checks.push({ name: 'stylesheets', ok: true, detail: 'exempt: ' + ${JSON.stringify(settings.stylesheetExemptReason)} });`
    : `  const linked = document.querySelectorAll('link[rel="stylesheet"]').length;
  let loaded = 0;
  let ruleCount = 0;
  for (const sheet of Array.from(document.styleSheets)) {
    loaded += 1;
    try { ruleCount += sheet.cssRules ? sheet.cssRules.length : 0; } catch (error) { /* cross-origin sheet */ }
  }
  checks.push({ name: 'stylesheets', ok: linked > 0 && loaded > 0 && ruleCount > 0, detail: 'loaded=' + loaded + '/' + linked + ' rules=' + ruleCount });`;

  return `(() => {
  const extras = [];
  const checks = [];
  const title = String(document.title || '').trim();
  checks.push({ name: 'title', ok: title.length > 0, detail: title || '(empty)' });
  const body = document.body;
  const text = body ? String(body.innerText || '').trim() : '';
  const elementCount = body ? body.querySelectorAll('*').length : 0;
  checks.push({ name: 'body', ok: !!body && (text.length > 0 || elementCount > 0), detail: 'text=' + text.length + ' elements=' + elementCount });
  const controlCount = document.querySelectorAll('button, input, select, a').length;
  checks.push({ name: 'controls', ok: controlCount > 0, detail: 'count=' + controlCount });
  const desktop = window.WWE2K26Desktop;
  const bridgeOk = !!desktop && typeof desktop.getAppInfo === 'function';
  checks.push({ name: 'preload-bridge', ok: bridgeOk, detail: bridgeOk ? 'WWE2K26Desktop ready' : 'WWE2K26Desktop missing (every button would be dead)' });
${stylesheetBlock}
${bridgeBlock}
${extraBlocks}
  return { title, url: String(location.href), readyState: document.readyState, controlCount, checks, extras };
})()`;
}

// Click script: installs page-error listeners, clicks each control, and leaves the recorded
// errors on window for the main process to read after async handlers settle.
function buildClickScript(controls) {
  return `(() => {
  window.__smokeClickErrors = [];
  window.__smokeClicked = [];
  window.addEventListener('error', function (event) { window.__smokeClickErrors.push('page error: ' + String((event && event.message) || event)); });
  window.addEventListener('unhandledrejection', function (event) { window.__smokeClickErrors.push('unhandled rejection: ' + String((event && event.reason && event.reason.message) || (event && event.reason) || 'unknown')); });
  for (const selector of ${JSON.stringify(controls || [])}) {
    const el = document.querySelector(selector);
    if (!el) { window.__smokeClickErrors.push('missing control ' + selector); continue; }
    try { el.click(); window.__smokeClicked.push(selector); } catch (error) { window.__smokeClickErrors.push('click ' + selector + ' threw: ' + String((error && error.message) || error)); }
  }
  return { clicked: window.__smokeClicked.slice(), errors: window.__smokeClickErrors.slice() };
})()`;
}


function validateAssertionPayload(payload) {
  if (!payload || typeof payload !== 'object') return { ok: false, reasons: ['assertion returned no result'] };
  if (!Array.isArray(payload.checks) || !Array.isArray(payload.extras)) {
    return { ok: false, reasons: ['assertion result missing checks/extras'] };
  }
  const reasons = [];
  for (const check of payload.checks) {
    if (check && check.ok === false) reasons.push(check.name + ': ' + (check.detail || 'failed'));
  }
  for (const extra of payload.extras) {
    if (extra && extra.ok === false) reasons.push('missing ' + extra.name + (extra.detail && extra.detail !== 'not found' ? ' (' + extra.detail + ')' : ''));
  }
  return { ok: reasons.length === 0, reasons };
}

function formatResultLine(result) {
  const duration = typeof result.durationMs === 'number' ? ', ' + result.durationMs + 'ms' : '';
  if (result.status === 'skip') return 'SKIP ' + result.page + ' (' + (result.reasons[0] || 'skipped') + ')';
  const notes = [];
  if (result.responds) notes.push(result.responds);
  if (Array.isArray(result.channelsFired) && result.channelsFired.length) notes.push('ipc: ' + result.channelsFired.join(','));
  if (result.deep) notes.push(formatDeepNote(result.deep));
  const suffix = notes.length ? '; ' + notes.join('; ') : '';
  const detail = result.status === 'pass'
    ? (result.controlCount || 0) + ' controls' + duration + suffix
    : (result.reasons.join('; ') || 'unknown failure') + suffix;
  return result.status.toUpperCase() + ' ' + result.page + ' (' + detail + ')';
}

function formatDeepNote(deep) {
  if (!deep) return '';
  if (deep.status === 'proven') return 'deep: proven (' + (deep.metric || (deep.rows || 0) + ' rows') + ')';
  if (deep.status === 'unavailable') return 'deep: unavailable (' + (deep.reason || 'no fixture') + ')';
  return 'deep: FAIL (' + (deep.reason || 'unknown') + ')';
}

function summarizeResults(results) {
  const passed = results.filter((result) => result.status === 'pass').length;
  const failed = results.filter((result) => result.status === 'fail').length;
  const skipped = results.filter((result) => result.status === 'skip').length;
  return { total: results.length, passed, failed, skipped, exitCode: failed > 0 || results.length === 0 ? 1 : 0 };
}

function timestampFor(date) {
  return date.toISOString().replace(/[:.]/g, '-');
}

function reportPath(date, tempDir) {
  return path.join(tempDir || DEFAULT_TEMP_DIR, 'page-smoke-' + timestampFor(date) + '.json');
}

// ---------------------------------------------------------------------------------------
// Electron runner. buildReport/writeReport below stay pure and are used by the node tests;
// startSmokeTest() only runs when the module is loaded by Electron (see the guard at the end).
// ---------------------------------------------------------------------------------------

function buildReport({ startedAt, finishedAt, results, skipped, appDir, error }) {
  return {
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    electron: process.versions.electron || null,
    chromium: process.versions.chrome || null,
    node: process.versions.node || null,
    appDir,
    summary: summarizeResults(results),
    skipped,
    results,
    error: error ? String(error.message || error) : null
  };
}

function writeReport(report, tempDir, date) {
  const target = reportPath(date || new Date(), tempDir);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(report, null, 2) + '\n', 'utf8');
  return target;
}

function startSmokeTest() {
  const { app, BrowserWindow, ipcMain, net, protocol } = require('electron');
  const { pathToFileURL } = require('url');

  const startedAt = new Date();
  // Default is always the real app directory; the override exists only so the harness itself
  // can be proven to fail on a broken page without touching a shipped page.
  const appDir = process.env.PAGE_SMOKE_APP_DIR ? path.resolve(process.env.PAGE_SMOKE_APP_DIR) : APP_DIR;
  const results = [];
  const skipped = [];
  const failures = [];
  const reportTarget = reportPath(startedAt);
  const logTarget = reportTarget.replace(/\.json$/i, '.log');
  const deepRoot = path.join(DEFAULT_TEMP_DIR, 'smoke-deep-' + timestampFor(startedAt));
  const deepPlan = prepareDeepFixtures({ tempRoot: deepRoot });
  const channelEvents = [];
  let activePage = '';
  let clickPhase = false;
  let activeOverrides = {};

  function registerIpcStubs(channels) {
    for (const channel of channels) {
      try { ipcMain.removeHandler(channel); } catch (error) { /* none registered yet */ }
      ipcMain.handle(channel, async (event, ...args) => {
        channelEvents.push({ page: activePage, channel, phase: clickPhase ? 'click' : 'load' });
        const override = activeOverrides[channel];
        if (typeof override === 'function') return override(...args);
        return channelResponseFor(channel);
      });
    }
  }

  // The real service behind each deep page, wired exactly like main.js: the chooser returns the
  // temp path and the read channel calls the service from umbrella-app/electron/services.
  function createDeepOverrides(entry, prepared) {
    const bundledToolPath = (...parts) => path.join(APP_DIR, 'tools', ...parts);
    const serviceDir = path.join(__dirname, '..', 'electron', 'services');
    const root = prepared.root;
    if (entry.wiring === 'stable') {
      const service = require(path.join(serviceDir, 'team-editor-service')).createTeamEditorService({ appRoot: APP_DIR, bundledToolPath });
      return {
        'desktop:team-editor-stable-choose-root': () => ({ ok: true, canceled: false, root }),
        'desktop:team-editor-stable-inspect': (payload) => service.inspectStableTables({ ...(payload || {}), root })
      };
    }
    if (entry.wiring === 'matchType') {
      const service = require(path.join(serviceDir, 'match-type-service')).createMatchTypeService({ appRoot: APP_DIR, bundledToolPath, getModsRoot: () => '' });
      return {
        'desktop:match-type-choose-root': () => ({ ok: true, canceled: false, root }),
        'desktop:match-type-inspect': (payload) => service.inspect({ ...(payload || {}), root })
      };
    }
    if (entry.wiring === 'rosterTables') {
      const service = require(path.join(serviceDir, 'roster-tables-service')).createRosterTablesService({ appRoot: APP_DIR, bundledToolPath, getModsRoot: () => '' });
      return {
        'desktop:roster-tables-choose-root': () => ({ ok: true, canceled: false, root }),
        'desktop:roster-tables-inspect': (payload) => service.inspectRosterTables({ ...(payload || {}), root })
      };
    }
    if (entry.wiring === 'universe') {
      const service = require(path.join(serviceDir, 'universe-profile-service')).createUniverseProfileService({});
      return {
        'desktop:universe-choose-file': () => ({ ok: true, canceled: false, path: prepared.profilePath }),
        'desktop:universe-inspect': (file) => service.inspect(file || prepared.profilePath)
      };
    }
    if (entry.wiring === 'jsfb') {
      const service = require(path.join(serviceDir, 'jsfb-editor-service')).createJsfbEditorService({ appRoot: APP_DIR, bundledToolPath });
      const target = prepared.files[0].target;
      return {
        'desktop:jsfb-editor-choose-file': () => ({ ok: true, canceled: false, inspection: service.inspectFile(target) }),
        'desktop:jsfb-editor-open-path': (file) => ({ ok: true, inspection: service.inspectFile(path.resolve(String(file || target))) })
      };
    }
    if (entry.wiring === 'cutscene') {
      const service = require(path.join(serviceDir, 'cutscene-service')).createCutsceneService({ appRoot: APP_DIR, bundledToolPath, getModsRoot: () => '' });
      return {
        'desktop:cutscene-choose-root': () => ({ ok: true, canceled: false, root }),
        'desktop:cutscene-inspect': (payload) => service.inspect({ ...(payload || {}), root })
      };
    }
    if (entry.wiring === 'audioTables') {
      const service = require(path.join(serviceDir, 'audio-tables-service')).createAudioTablesService({ appRoot: APP_DIR, bundledToolPath, getModsRoot: () => '' });
      return {
        'desktop:audio-tables-choose-root': () => ({ ok: true, canceled: false, root }),
        'desktop:audio-tables-inspect': (payload) => service.inspectAudioTables({ ...(payload || {}), root })
      };
    }
    throw new Error('Unknown deep wiring: ' + entry.wiring);
  }

  // Electron's stdout is not attached to the parent console on Windows, so every line is
  // also appended to a log beside the JSON report. The report is still authoritative.
  function log(line) {
    const text = String(line);
    try { console.log(text); } catch (error) { /* no attached stdout */ }
    try {
      fs.mkdirSync(path.dirname(logTarget), { recursive: true });
      fs.appendFileSync(logTarget, text + '\n', 'utf8');
    } catch (error) { /* the JSON report below still records the result */ }
  }

  function writeIncrementalReport() {
    const report = buildReport({ startedAt, finishedAt: new Date(), results, skipped, appDir, error: null });
    report.reportPath = reportTarget;
    report.logPath = logTarget;
    report.deepRoot = deepRoot;
    report.deepUnavailable = { ...DEEP_UNAVAILABLE, ...deepPlan.unavailable };
    writeReport(report, DEFAULT_TEMP_DIR, startedAt);
  }

  function withTimeout(promise, ms, label) {
    let timer = null;
    return Promise.race([
      promise,
      new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error(label + ' timed out after ' + ms + 'ms')), ms);
        timer.unref();
      })
    ]).finally(() => clearTimeout(timer));
  }

  app.disableHardwareAcceleration();
  app.setPath('userData', path.join(DEFAULT_TEMP_DIR, 'page-smoke-userdata'));
  // Without this, Electron quits as soon as the first page's window is destroyed.
  app.on('window-all-closed', () => { /* keep running between pages */ });

  // Same privileges electron/main.js grants, so pages behave as they do in the app.
  protocol.registerSchemesAsPrivileged([
    { scheme: 'wwe2k26', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
  ]);

  // Mirror of registerAppProtocol() in electron/main.js (APP_ROOT join, hostname fold-in,
  // traversal guard, 404). One deliberate difference: this harness never substitutes
  // access-gate.html for an app page. The gate exists for users, not for page smoke tests -
  // serving it here would make every page look identical and assert the gate instead of the page.
  function registerSmokeProtocol() {
    protocol.handle('wwe2k26', async (request) => {
      const url = new URL(request.url);
      let pathname = decodeURIComponent(url.pathname || '/index.html');
      if (pathname === '/' || pathname === '') pathname = '/index.html';
      if (url.hostname && url.hostname !== 'app') pathname = '/' + url.hostname + pathname;
      const filePath = path.normalize(path.join(appDir, pathname));
      if (!isPathInside(filePath, appDir)) return new Response('Forbidden', { status: 403 });
      if (!fs.existsSync(filePath)) return new Response('Not found: ' + pathname, { status: 404 });
      return net.fetch(pathToFileURL(filePath).toString());
    });
  }

  function isPathInside(childPath, parentPath) {
    const relative = path.relative(path.resolve(parentPath), path.resolve(childPath));
    return relative === '' || (!!relative && !relative.startsWith('..') && !path.isAbsolute(relative));
  }

  function pageUrl(page) {
    return 'wwe2k26://app/' + encodeURIComponent(page);
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function testPage(page) {
    const pageStartedAt = Date.now();
    const pageChannelStart = channelEvents.length;
    activePage = page;
    clickPhase = false;
    const deepEntry = deepTestFor(page);
    const prepared = deepPlan.pages[page] || null;
    const unavailableReason = DEEP_UNAVAILABLE[page] || deepPlan.unavailable[page] || (deepEntry && !prepared ? 'fixture tree was not prepared' : '');
    let deepSetupError = '';
    activeOverrides = {};
    if (deepEntry && prepared) {
      try {
        activeOverrides = createDeepOverrides(deepEntry, prepared);
      } catch (error) {
        deepSetupError = String((error && error.message) || error);
      }
    }
    const result = {
      page,
      status: 'fail',
      url: pageUrl(page),
      reasons: [],
      checks: [],
      extras: [],
      consoleErrors: [],
      consoleWarnings: [],
      preloadErrors: [],
      controlCount: 0,
      channelsFired: [],
      responds: '',
      click: null,
      deep: null,
      durationMs: 0
    };

    const window = new BrowserWindow({
      show: false,
      width: 1280,
      height: 900,
      backgroundColor: '#11131a',
      webPreferences: {
        preload: PRELOAD_PATH,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });
    const contents = window.webContents;

    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event, url) => {
      if (url !== pageUrl(page)) result.reasons.push('navigated away to ' + url);
    });
    contents.on('console-message', (...args) => {
      const entry = readConsoleMessage(args);
      if (entry.level !== 'error') {
        if (entry.level === 'warning') result.consoleWarnings.push(entry.message);
        return;
      }
      if (isHarnessNoise(entry.message)) {
        result.consoleWarnings.push('harness: ' + entry.message);
        return;
      }
      result.consoleErrors.push(entry.message);
    });
    contents.on('preload-error', (event, preloadPath, error) => {
      result.preloadErrors.push(preloadPath + ': ' + String((error && error.message) || error));
    });

    const loadOutcome = await new Promise((resolve) => {
      let settled = false;
      const settle = (outcome) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(outcome);
      };
      const timer = setTimeout(() => settle({ ok: false, reason: 'timed out after ' + LOAD_TIMEOUT_MS + 'ms waiting for did-finish-load' }), LOAD_TIMEOUT_MS);
      timer.unref();
      contents.once('did-finish-load', () => settle({ ok: true }));
      contents.once('did-fail-load', (event, code, description, failedUrl, isMainFrame) => {
        if (isMainFrame === false) return;
        settle({ ok: false, reason: 'did-fail-load ' + code + ' ' + description + ' (' + failedUrl + ')' });
      });
      contents.once('render-process-gone', (event, details) => {
        settle({ ok: false, reason: 'render-process-gone: ' + ((details && details.reason) || 'unknown') });
      });
      window.loadURL(pageUrl(page)).catch((error) => {
        settle({ ok: false, reason: 'loadURL rejected: ' + String((error && error.message) || error) });
      });
    });

    try {
      let payload = null;
      if (loadOutcome.ok) {
        await delay(SETTLE_MS);
        const script = buildAssertionScript(assertionFor(page), {
          bridgePath: bridgeAssertionFor(page),
          stylesheetExemptReason: STYLESHEET_EXEMPT_PAGES[page] || ''
        });
        const deadline = Date.now() + EXTRA_RETRY_MS;
        let evaluationError = '';
        for (;;) {
          try {
            payload = await withTimeout(contents.executeJavaScript(script), EXTRA_RETRY_MS + 2000, 'page assertion');
            evaluationError = '';
          } catch (error) {
            evaluationError = String((error && error.message) || error);
            payload = null;
          }
          if (evaluationError) break;
          const extrasOk = !payload || (payload.extras || []).every((extra) => extra.ok);
          if (extrasOk || Date.now() >= deadline) break;
          await delay(RETRY_INTERVAL_MS);
        }

        if (evaluationError) {
          result.reasons.push('page script failed: ' + evaluationError);
        } else {
          const verdict = validateAssertionPayload(payload);
          result.checks = (payload && payload.checks) || [];
          result.extras = (payload && payload.extras) || [];
          result.controlCount = (payload && payload.controlCount) || 0;
          result.url = (payload && payload.url) || result.url;
          result.reasons.push(...verdict.reasons);
        }
      } else {
        result.reasons.push(loadOutcome.reason);
      }

      // Click mode. A page that rendered but never reaches the main process is still broken;
      // this is the only check that proves a control responds.
      const clickTest = clickTestFor(page);
      if (clickTest) {
        result.click = {
          controls: clickTest.controls,
          expectedChannels: clickTest.expect,
          clicked: [],
          firedChannels: [],
          errors: [],
          responded: false
        };
        if (!payload) {
          result.click.errors.push('click not attempted: page did not evaluate');
          result.reasons.push('responds unproven: click not attempted (page did not evaluate)');
          result.responds = 'render-only (click not attempted)';
        } else {
          clickPhase = true;
          const clickChannelStart = channelEvents.length;
          try {
            const clickOutcome = await withTimeout(contents.executeJavaScript(buildClickScript(clickTest.controls)), 5000, 'click');
            await delay(CLICK_SETTLE_MS);
            const clickErrors = await withTimeout(contents.executeJavaScript('(window.__smokeClickErrors || []).slice()'), 3000, 'click errors');
            result.click.clicked = (clickOutcome && clickOutcome.clicked) || [];
            result.click.errors = (clickErrors || []).concat((clickOutcome && clickOutcome.errors) || []);
          } catch (error) {
            result.click.errors.push('click script failed: ' + String((error && error.message) || error));
          } finally {
            clickPhase = false;
          }
          result.click.firedChannels = Array.from(new Set(
            channelEvents.slice(clickChannelStart).filter((event) => event.page === page).map((event) => event.channel)
          ));
          const hit = result.click.expectedChannels.filter((channel) => result.click.firedChannels.includes(channel));
          result.click.responded = hit.length > 0 && result.click.errors.length === 0;
          result.responds = 'clicked ' + (result.click.clicked.join(' + ') || '(none)')
            + (hit.length ? ' -> ' + hit.join(', ') : ' -> no expected channel fired');
          if (!hit.length) {
            result.reasons.push('click: none of [' + result.click.expectedChannels.join(', ') + '] fired'
              + (result.click.firedChannels.length ? ' (fired: ' + result.click.firedChannels.join(', ') + ')' : ' (no IPC reached main)'));
          }
          if (result.click.errors.length) result.reasons.push('click error: ' + result.click.errors.join(' | '));
        }
      } else {
        result.responds = 'render-only (no click entry)';
      }

      // Deep pass: did the page actually render the data the real service returned?
      if (unavailableReason) {
        result.deep = { status: 'unavailable', reason: unavailableReason, describe: deepEntry ? deepEntry.describe : '' };
      } else if (deepEntry) {
        if (deepSetupError) {
          result.deep = { status: 'fail', reason: 'deep setup failed: ' + deepSetupError, describe: deepEntry.describe };
          result.reasons.push('deep: ' + result.deep.reason);
        } else if (!payload) {
          result.deep = { status: 'fail', reason: 'page did not evaluate; deep check not attempted', describe: deepEntry.describe };
          result.reasons.push('deep: ' + result.deep.reason);
        } else {
          try {
            const deepScript = buildDeepCheckScript(deepEntry.check);
            const deepDeadline = Date.now() + DEEP_TIMEOUT_MS;
            let outcome = null;
            for (;;) {
              outcome = await withTimeout(contents.executeJavaScript(deepScript), DEEP_TIMEOUT_MS, 'deep check');
              if (outcome && outcome.ok) break;
              if (Date.now() >= deepDeadline) break;
              await delay(200);
            }
            if (outcome && outcome.ok) {
              result.deep = {
                status: 'proven',
                rows: outcome.rows || 0,
                metric: outcome.metric || '',
                detail: outcome.detail || '',
                root: prepared.root,
                describe: deepEntry.describe
              };
            } else {
              const reason = (outcome && outcome.detail) || 'no rendered data';
              const pageStatus = outcome && outcome.status ? ' | page status: ' + outcome.status : '';
              result.deep = { status: 'fail', reason: reason + pageStatus, detail: outcome && outcome.detail, root: prepared && prepared.root, describe: deepEntry.describe };
              result.reasons.push('deep: ' + reason + pageStatus);
            }
          } catch (error) {
            result.deep = { status: 'fail', reason: 'deep check failed: ' + String((error && error.message) || error), describe: deepEntry.describe };
            result.reasons.push('deep: ' + result.deep.reason);
          }
        }
      }
    } finally {
      clickPhase = false;
      activeOverrides = {};
      activePage = '';
      result.channelsFired = Array.from(new Set(channelEvents.slice(pageChannelStart).map((event) => event.channel)));
      if (!window.isDestroyed()) window.destroy();
    }

    if (result.preloadErrors.length) result.reasons.push('preload-error: ' + result.preloadErrors.join('; '));
    if (result.consoleErrors.length) result.reasons.push('console error: ' + result.consoleErrors.join(' | '));
    result.status = result.reasons.length === 0 ? 'pass' : 'fail';
    result.durationMs = Date.now() - pageStartedAt;
    return result;
  }

  async function run() {
    // Debug escape hatch only; the default run always discovers the whole app directory.
    const only = String(process.env.PAGE_SMOKE_ONLY || '').split(',').map((item) => item.trim()).filter(Boolean);
    const pages = discoverPages(appDir).filter((page) => only.length === 0 || only.includes(page));
    log('smoke: ' + pages.length + ' page(s) under test in ' + appDir);
    log('deep: fixtures under ' + deepRoot + ' (' + Object.keys(deepPlan.pages).length + ' page(s) prepared)');
    for (const [page, reason] of Object.entries({ ...DEEP_UNAVAILABLE, ...deepPlan.unavailable })) {
      log('deep: ' + page + ' unavailable (' + reason + ')');
    }

    for (const page of pages) {
      let html = '';
      try {
        html = fs.readFileSync(path.join(appDir, page), 'utf8');
      } catch (error) {
        const result = { page, status: 'fail', reasons: ['could not read page: ' + String(error.message || error)], checks: [], extras: [], consoleErrors: [], consoleWarnings: [], preloadErrors: [], durationMs: 0 };
        results.push(result);
        failures.push(result);
        log(formatResultLine(result));
        writeIncrementalReport();
        continue;
      }

      const classification = classifyPage(page, html);
      if (classification.skip) {
        skipped.push({ page, reason: classification.reason });
        results.push({ page, status: 'skip', reasons: [classification.reason], checks: [], extras: [], consoleErrors: [], consoleWarnings: [], preloadErrors: [], durationMs: 0 });
        log(formatResultLine({ page, status: 'skip', reasons: [classification.reason] }));
        writeIncrementalReport();
        continue;
      }

      let result;
      try {
        result = await withTimeout(testPage(page), PAGE_TIMEOUT_MS, page);
      } catch (error) {
        // A page that wedges its renderer must not wedge the whole run.
        for (const window of BrowserWindow.getAllWindows()) {
          if (!window.isDestroyed()) window.destroy();
        }
        result = {
          page,
          status: 'fail',
          url: pageUrl(page),
          reasons: ['harness watchdog: ' + String((error && error.message) || error)],
          checks: [],
          extras: [],
          consoleErrors: [],
          consoleWarnings: [],
          preloadErrors: [],
          controlCount: 0,
          durationMs: PAGE_TIMEOUT_MS
        };
      }
      results.push(result);
      if (result.status === 'fail') failures.push(result);
      log(formatResultLine(result));
      // Written per page so a run killed from outside still leaves usable evidence.
      writeIncrementalReport();
    }

    const summary = summarizeResults(results);
    log('');
    log('pages: ' + summary.total + ' total, ' + summary.passed + ' passed, ' + summary.failed + ' failed, ' + summary.skipped + ' skipped');
    if (failures.length) {
      log('failures:');
      for (const failure of failures) log('  ' + failure.page + ' -> ' + failure.reasons.join('; '));
    }
    return summary.exitCode;
  }

  async function main() {
    let report = null;
    let exitCode = 1;
    let fatal = null;
    try {
      await app.whenReady();
      registerSmokeProtocol();
      const channels = discoverPreloadChannels(PRELOAD_PATH);
      registerIpcStubs(channels);
      log('ipc: stubbed ' + channels.length + ' channel(s) parsed from preload.js');
      exitCode = await run();
    } catch (error) {
      fatal = error;
      log('smoke-pages: fatal: ' + String((error && error.stack) || error));
      exitCode = 1;
    } finally {
      const finishedAt = new Date();
      report = buildReport({ startedAt, finishedAt, results, skipped, appDir, error: fatal });
      report.reportPath = reportTarget;
      report.logPath = logTarget;
      report.deepRoot = deepRoot;
      report.deepUnavailable = { ...DEEP_UNAVAILABLE, ...deepPlan.unavailable };
      try {
        writeReport(report, DEFAULT_TEMP_DIR, startedAt);
        log('report: ' + reportTarget);
      } catch (error) {
        log('report write failed: ' + String((error && error.message) || error));
      }
    }
    app.exit(exitCode);
  }

  main();
}

module.exports = {
  APP_DIR,
  ASSERTIONS,
  BRIDGE_ASSERTIONS,
  CLICK_TESTS,
  CONTROL_EXEMPT_PAGES,
  DEEP_TESTS,
  DEEP_UNAVAILABLE,
  DEFAULT_TEMP_DIR,
  FIXTURES_DIR,
  PAGE_SKIPS,
  PRELOAD_PATH,
  REPO_DIR,
  STUB_PAYLOADS,
  STYLESHEET_EXEMPT_PAGES,
  assertionFor,
  bridgeAssertionFor,
  buildAssertionScript,
  buildClickScript,
  buildDeepCheckScript,
  buildReport,
  buildUniverseProfileFixture,
  channelResponseFor,
  classifyPage,
  clickTestFor,
  deepTestFor,
  discoverPages,
  discoverPreloadChannels,
  formatDeepNote,
  formatResultLine,
  isHarnessNoise,
  parseMetaRefresh,
  parsePreloadBridge,
  prepareDeepFixtures,
  readConsoleMessage,
  reportPath,
  summarizeResults,
  timestampFor,
  validateAssertionPayload,
  writeReport
};

// Electron loads the app's main script from its own bootstrap, so `require.main === module`
// is false inside Electron even when this file is the entry point. Branch on the runtime,
// not on require.main: under plain node (the unit test) nothing Electron-specific runs.
if (process.versions.electron) {
  startSmokeTest();
} else if (require.main === module) {
  console.error('smoke-pages.js needs Electron (BrowserWindow + protocol).');
  console.error('Run it as: npx electron scripts/smoke-pages.js   (from umbrella-app)');
  process.exitCode = 2;
}
