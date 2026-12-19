'use strict';

// Plain-node tests for the pure parts of the page smoke harness. These never open a window;
// the Electron runner is behind the require.main guard in smoke-pages.js.
//
// Run from umbrella-app:  node --test scripts/smoke-pages.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const smoke = require('./smoke-pages.js');

function tempFixture(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-smoke-test-'));
  for (const [name, contents] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), contents, 'utf8');
  }
  return dir;
}

test('module loads under plain node without starting Electron', () => {
  assert.equal(typeof smoke.discoverPages, 'function');
  assert.equal(typeof smoke.classifyPage, 'function');
  assert.ok(!process.versions.electron || typeof process.versions.electron === 'string');
});

test('discoverPages lists every .html file, sorted, ignoring other files', () => {
  const dir = tempFixture({
    'zeta.html': '<html></html>',
    'alpha.html': '<html></html>',
    'notes.txt': 'not a page',
    'sub.html.bak': 'not a page'
  });
  assert.deepEqual(smoke.discoverPages(dir), ['alpha.html', 'zeta.html']);
});

test('discoverPages covers the real app directory and includes redirect shims', () => {
  const pages = smoke.discoverPages(smoke.APP_DIR);
  assert.ok(pages.length > 40, 'expected the full page set, got ' + pages.length);
  assert.ok(pages.includes('not-tribute.html'));
  assert.ok(pages.includes('access-gate.html'), 'redirect shim must be discovered, not hidden from the list');
  for (const page of pages) assert.match(page, /\.html$/);
});

test('access-gate is skipped with a reason', () => {
  const result = smoke.classifyPage('access-gate.html', '<html><title>Access</title></html>');
  assert.equal(result.skip, true);
  assert.ok(result.reason.length > 10);
});

test('meta-refresh pages are skipped and name their target', () => {
  const html = '<head><meta http-equiv="refresh" content="0; url=project-manager.html"></head>';
  const refresh = smoke.parseMetaRefresh(html);
  assert.equal(refresh.target, 'project-manager.html');
  const result = smoke.classifyPage('desktop-dashboard.html', html);
  assert.equal(result.skip, true);
  assert.match(result.reason, /project-manager\.html/);
});

test('normal pages are not skipped and have no reason', () => {
  const result = smoke.classifyPage('not-tribute.html', '<html><head><title>x</title></head><body><button>Go</button></body></html>');
  assert.equal(result.skip, false);
  assert.equal(result.reason, '');
});

test('assertion table shape: unique pages, non-empty extras, and each page exists', () => {
  assert.ok(Array.isArray(smoke.ASSERTIONS));
  assert.ok(smoke.ASSERTIONS.length >= 8, 'required editors must all be listed');
  const seen = new Set();
  for (const entry of smoke.ASSERTIONS) {
    assert.equal(typeof entry.page, 'string');
    assert.match(entry.page, /\.html$/);
    assert.ok(Array.isArray(entry.extra) && entry.extra.length > 0, entry.page + ' needs extras');
    for (const extra of entry.extra) {
      assert.equal(typeof extra, 'string');
      assert.ok(extra.length > 0);
    }
    assert.ok(!seen.has(entry.page), 'duplicate assertion for ' + entry.page);
    seen.add(entry.page);
    assert.ok(fs.existsSync(path.join(smoke.APP_DIR, entry.page)), 'asserted page is missing: ' + entry.page);
  }
});

test('assertion table pins the required editor roots', () => {
  const expected = {
    'not-tribute.html': '#ntGrid',
    'jsfb-editor.html': '#jsfbSectionGrid',
    'team-editor.html': '#stableRows',
    'audio-studio.html': '#audTablesRows',
    'roster-editors.html': '#rosterTablesRows',
    'universe-editor.html': '#chooseBase'
  };
  for (const [page, selector] of Object.entries(expected)) {
    assert.ok(smoke.assertionFor(page).includes(selector), page + ' must assert ' + selector);
  }
  assert.ok(smoke.assertionFor('match-type-editor.html').length > 0);
  assert.ok(smoke.assertionFor('cutscene-editor.html').length > 0);
  assert.deepEqual(smoke.assertionFor('about.html'), [], 'unlisted pages have no extras');
});

test('buildAssertionScript embeds selectors and expressions, returns an IIFE', () => {
  const script = smoke.buildAssertionScript(['#ntGrid', 'expr:!!document.querySelector("#mtRows").closest("table")']);
  assert.match(script, /^\(\(\) => \{/);
  assert.ok(script.includes('"#ntGrid"'));
  assert.ok(script.includes('document.querySelector("#mtRows").closest("table")'));
  assert.ok(script.includes('document.querySelectorAll(\'button, input, select, a\')'));
  assert.ok(script.includes('link[rel="stylesheet"]'));
  assert.ok(script.includes('WWE2K26Desktop'), 'must assert the preload bridge, or dead buttons go unnoticed');
  assert.ok(!/eval\(/.test(script), 'page CSP blocks eval; expressions must be inlined');
});

test('stylesheet check requires a link, a loaded sheet and real rules', () => {
  const script = smoke.buildAssertionScript([]);
  assert.ok(script.includes('linked > 0 && loaded > 0 && ruleCount > 0'), 'a page with no stylesheet must fail');
  assert.ok(script.includes("' rules=' + ruleCount"), 'rule count must stay visible in the detail');

  const exempt = smoke.buildAssertionScript([], { stylesheetExemptReason: 'print-only page with no css' });
  assert.ok(exempt.includes('exempt: '), 'exempt pages must say why');
  assert.ok(!exempt.includes('linked > 0 && loaded > 0'), 'exemption replaces the check');
});

test('stylesheet exemption table is documented: every entry has a page and a reason', () => {
  for (const [page, reason] of Object.entries(smoke.STYLESHEET_EXEMPT_PAGES)) {
    assert.match(page, /\.html$/);
    assert.equal(typeof reason, 'string');
    assert.ok(reason.length > 10, page + ' needs a one-line reason');
    assert.ok(fs.existsSync(path.join(smoke.APP_DIR, page)), 'exempt page does not exist: ' + page);
  }
});

test('per-page bridge table names real namespaces/methods from the pages and preload', () => {
  const parsed = smoke.parsePreloadBridge(fs.readFileSync(smoke.PRELOAD_PATH, 'utf8'));
  const expected = {
    'not-tribute.html': 'notTribute.getCatalog',
    'jsfb-editor.html': 'jsfbEditor.chooseFile',
    'team-editor.html': 'teamEditor.inspectStable',
    'audio-studio.html': 'audioStudio.saveConfig',
    'roster-editors.html': 'rosterEditor.status',
    'match-type-editor.html': 'matchType.inspect',
    'cutscene-editor.html': 'cutscene.inspect',
    'universe-editor.html': 'universeProfile.chooseFile'
  };
  for (const [page, bridgePath] of Object.entries(expected)) {
    assert.equal(smoke.bridgeAssertionFor(page), bridgePath);
    const [namespace, method] = bridgePath.split('.');
    assert.ok(parsed.bridge[namespace], 'preload lacks namespace ' + namespace);
    assert.ok(parsed.bridge[namespace].includes(method), 'preload lacks ' + namespace + '.' + method);
  }
  const seen = new Set();
  for (const entry of smoke.BRIDGE_ASSERTIONS) {
    assert.ok(fs.existsSync(path.join(smoke.APP_DIR, entry.page)), 'bridge page missing: ' + entry.page);
    assert.ok(!seen.has(entry.page));
    seen.add(entry.page);
    assert.ok(entry.source && fs.existsSync(path.join(smoke.APP_DIR, entry.source)), 'source missing for ' + entry.page);
    const source = fs.readFileSync(path.join(smoke.APP_DIR, entry.source), 'utf8');
    assert.ok(source.includes(entry.path.split('.')[1] + '('), entry.source + ' never calls ' + entry.path);
  }
  assert.equal(smoke.bridgeAssertionFor('about.html'), '', 'unlisted pages have no bridge assertion');
});

test('buildAssertionScript asserts a specific bridge path when given one', () => {
  const script = smoke.buildAssertionScript([], { bridgePath: 'matchType.inspect' });
  assert.ok(script.includes('"matchType.inspect"'));
  assert.ok(script.includes("name: 'bridge:' + bridgePath"));
  assert.ok(script.includes('missing '), 'a missing namespace must be named in the detail');
  const none = smoke.buildAssertionScript([]);
  assert.ok(none.includes('no per-page bridge assertion'));
});

test('parsePreloadBridge finds every invoke channel and bridge namespace', () => {
  const parsed = smoke.parsePreloadBridge(fs.readFileSync(smoke.PRELOAD_PATH, 'utf8'));
  assert.ok(parsed.channels.length > 100, 'expected the full preload channel set, got ' + parsed.channels.length);
  assert.ok(parsed.channels.includes('desktop:match-type-inspect'));
  assert.ok(parsed.channels.includes('desktop:universe-choose-file'));
  assert.ok(parsed.bridge.matchType.includes('inspect'));
  assert.ok(parsed.bridge.universeProfile.includes('chooseFile'));
  assert.equal(parsed.channels.filter((channel) => !channel.startsWith('desktop:')).length, 0);
});

test('parsePreloadBridge handles both quote styles, deduplicates and ignores listeners', () => {
  const source = `
    const bridge = {
      alpha: {
        one: () => ipcRenderer.invoke('desktop:alpha-one'),
        two: (x) => ipcRenderer.invoke("desktop:alpha-two", x)
      },
      beta: {
        three: () => ipcRenderer.invoke('desktop:alpha-one')
      },
      listeners: {
        onLog: (callback) => ipcRenderer.on('some-event', callback)
      }
    };
  `;
  const parsed = smoke.parsePreloadBridge(source);
  assert.deepEqual(parsed.channels, ['desktop:alpha-one', 'desktop:alpha-two']);
  assert.deepEqual(parsed.bridge.alpha.sort(), ['one', 'two']);
  assert.deepEqual(parsed.bridge.beta, ['three']);
  assert.equal(parsed.bridge.listeners, undefined, 'event listeners are not invoke channels');
});

test('chooser channels take the cancel path, everything else gets an empty object', () => {
  assert.deepEqual(smoke.channelResponseFor('desktop:universe-choose-file'), { canceled: true });
  assert.deepEqual(smoke.channelResponseFor('desktop:mods-choose'), { canceled: true });
  assert.deepEqual(smoke.channelResponseFor('desktop:match-type-inspect'), {});
  assert.deepEqual(smoke.channelResponseFor('desktop:mod-suite-create-workspace'), {});
});

test('structured stub payloads are minimal, serializable and declared by preload', () => {
  const channels = smoke.discoverPreloadChannels(smoke.PRELOAD_PATH);
  for (const [channel, payload] of Object.entries(smoke.STUB_PAYLOADS)) {
    assert.ok(channels.includes(channel), 'stub payload channel is not in preload: ' + channel);
    assert.deepEqual(JSON.parse(JSON.stringify(payload)), payload, channel + ' payload must be structured-clone safe');
    assert.ok(payload && typeof payload === 'object');
    assert.ok(Object.keys(payload).length > 0, channel + ' needs a real shape, not {}');
  }
  assert.equal(smoke.channelResponseFor('desktop:mods-state').state.configured, false);
  assert.deepEqual(smoke.channelResponseFor('desktop:converter-conversion-matrix').pairs, []);
});

test('click table pins real controls and real preload channels', () => {
  const channels = smoke.discoverPreloadChannels(smoke.PRELOAD_PATH);
  const required = ['not-tribute.html', 'jsfb-editor.html', 'team-editor.html', 'audio-studio.html', 'roster-editors.html', 'match-type-editor.html', 'cutscene-editor.html', 'universe-editor.html'];
  const seen = new Set();
  for (const entry of smoke.CLICK_TESTS) {
    assert.ok(fs.existsSync(path.join(smoke.APP_DIR, entry.page)), 'click page missing: ' + entry.page);
    assert.ok(!seen.has(entry.page), 'duplicate click entry: ' + entry.page);
    seen.add(entry.page);
    assert.ok(entry.controls.length > 0);
    for (const control of entry.controls) assert.match(control, /^#[A-Za-z0-9_-]+$/);
    assert.ok(entry.expect.length > 0, entry.page + ' must expect a channel');
    for (const channel of entry.expect) {
      assert.ok(channels.includes(channel), channel + ' is not declared in preload.js');
    }
  }
  for (const page of required) assert.ok(seen.has(page), 'missing click entry for ' + page);
  assert.equal(smoke.clickTestFor('about.html'), null);
});

test('buildClickScript clicks the listed controls and records page errors', () => {
  const script = smoke.buildClickScript(['#mtLoad', '#mtChooseRoot']);
  assert.match(script, /^\(\(\) => \{/);
  assert.ok(script.includes('["#mtLoad","#mtChooseRoot"]'));
  assert.ok(script.includes("addEventListener('error'"));
  assert.ok(script.includes("addEventListener('unhandledrejection'"));
  assert.ok(script.includes('missing control'));
  assert.ok(script.includes('return { clicked:'), 'must return what was clicked');
});

test('deep table wiring is complete and uses real preload channels', () => {
  const channels = smoke.discoverPreloadChannels(smoke.PRELOAD_PATH);
  const required = {
    'team-editor.html': '#stableRows',
    'match-type-editor.html': '#mtRows',
    'roster-editors.html': '#rosterTablesRows',
    'universe-editor.html': '#baseFacts',
    'jsfb-editor.html': '#jsfbIdentifier',
    'cutscene-editor.html': '#ctRegistryRows',
    'audio-studio.html': '#audTablesRows'
  };
  const seen = new Set();
  for (const entry of smoke.DEEP_TESTS) {
    assert.ok(fs.existsSync(path.join(smoke.APP_DIR, entry.page)), 'deep page missing: ' + entry.page);
    assert.ok(!seen.has(entry.page), 'duplicate deep entry: ' + entry.page);
    seen.add(entry.page);
    assert.ok(smoke.clickTestFor(entry.page), entry.page + ' needs a click entry so deep data can load');
    assert.ok(smoke.bridgeAssertionFor(entry.page), entry.page + ' needs a per-page bridge assertion');
    assert.equal(entry.check.selector, required[entry.page]);
    assert.ok(['rows', 'universe', 'jsfb'].includes(entry.check.kind));
    assert.ok(entry.channels.length >= 2, entry.page + ' needs chooser + read channels');
    for (const channel of entry.channels) {
      assert.ok(channels.includes(channel), channel + ' is not declared in preload.js');
    }
    for (const file of entry.files) {
      assert.ok(fs.existsSync(path.join(smoke.FIXTURES_DIR, ...file.from.split('/'))), 'fixture missing: ' + file.from);
      assert.match(file.to, /\.(jsfb|json)$/);
    }
  }
  for (const page of Object.keys(required)) assert.ok(seen.has(page), 'missing deep entry for ' + page);
  assert.equal(smoke.deepTestFor('about.html'), null);
});

test('deep-unavailable pages are named with a concrete reason and never have a deep entry', () => {
  for (const [page, reason] of Object.entries(smoke.DEEP_UNAVAILABLE)) {
    assert.ok(fs.existsSync(path.join(smoke.APP_DIR, page)));
    assert.ok(reason.length > 20, page + ' needs a specific reason');
    assert.ok(/no fixture for/.test(reason), page + ' must say which fixture is missing');
    assert.equal(smoke.deepTestFor(page), null, page + ' must not be silently deep-tested');
  }
  for (const entry of smoke.DEEP_TESTS) {
    assert.equal(smoke.DEEP_UNAVAILABLE[entry.page], undefined, entry.page + ' has fixtures and must not be marked unavailable');
  }
});

test('the cutscene and audio v116 fixtures are pinned by size and SHA-256', () => {
  const crypto = require('node:crypto');
  const expected = {
    'cutscene/CutsceneNoRegistry.jsfb': ['585CA0EC5AFFA627C3F8904730A88266AC932EEDF1407AA45781F7E80A150064', 103416],
    'cutscene/CutsceneCastData.jsfb': ['6AAC349EDC0FE5BDB3122DC91466F48A831B0171ED7E282A9B0DD34E305F4C7E', 28240],
    'audio/MusicList.jsfb': ['95B9FBF1F4AE32178D27ADDB2A62FDF3EBA09216CA8BFEB948C786AEC917BF39', 67128],
    'audio/BnkPckData.jsfb': ['66FCD3D5CA6DD748CE874A47DE601D7BFCAC5C129C1924BE735DC9EFE8BC0B5D', 5492],
    'audio/Soundtracks.jsfb': ['E6CF95F5E164EC4E1B82A7DD9B06597E14C8E671A91DA1F38F18A3E6B0B69D15', 928]
  };
  for (const [rel, [hash, bytes]] of Object.entries(expected)) {
    const file = path.join(smoke.FIXTURES_DIR, ...rel.split('/'));
    assert.ok(fs.existsSync(file), 'fixture missing: ' + rel);
    assert.equal(fs.statSync(file).size, bytes, rel + ' size changed');
    const actual = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
    assert.equal(actual, hash, rel + ' SHA-256 changed');
    assert.ok(fs.existsSync(path.join(path.dirname(file), 'PROVENANCE.md')), rel + ' needs provenance beside it');
  }
});

test('prepareDeepFixtures copies real fixtures into a temp game layout', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-smoke-deep-'));
  try {
    const plan = smoke.prepareDeepFixtures({ tempRoot: dir });
    assert.deepEqual(Object.keys(plan.unavailable), []);
    for (const entry of smoke.DEEP_TESTS) {
      const prepared = plan.pages[entry.page];
      assert.ok(prepared, 'not prepared: ' + entry.page);
      assert.equal(prepared.root, path.join(dir, entry.page.replace(/\.html$/, '')));
      for (const file of entry.files) {
        const target = path.join(prepared.root, ...file.to.split('/'));
        assert.ok(fs.existsSync(target), 'missing copied fixture: ' + target);
        assert.ok(fs.readFileSync(target).equals(fs.readFileSync(path.join(smoke.FIXTURES_DIR, ...file.from.split('/')))), 'copy differs: ' + file.to);
      }
    }
    const universe = plan.pages['universe-editor.html'];
    const parsed = JSON.parse(fs.readFileSync(universe.profilePath, 'utf8'));
    assert.equal(parsed.schemaVersion, 1);
    assert.ok(Array.isArray(parsed.shows) && parsed.shows.length >= 2);
    assert.ok(Array.isArray(parsed.roster));
    const universeFormat = require(path.join(smoke.REPO_DIR, 'animation', 'tools', 'aurora-formats', 'universe-profile.js'));
    assert.equal(universeFormat.validate(parsed).ok, true);
    const inspected = universeFormat.inspect(parsed);
    assert.equal(inspected.schemaVersion, 1);
    assert.ok(inspected.arrays.shows >= 2);
    assert.ok(plan.pages['jsfb-editor.html'].files[0].target.endsWith('.jsfb'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a missing fixture makes a page deep-unavailable, naming the exact path', () => {
  const emptyFixtures = fs.mkdtempSync(path.join(os.tmpdir(), 'page-smoke-empty-fixtures-'));
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'page-smoke-deep-missing-'));
  try {
    const plan = smoke.prepareDeepFixtures({ tempRoot, fixturesDir: emptyFixtures, pages: ['team-editor.html'] });
    assert.deepEqual(Object.keys(plan.pages), []);
    assert.equal(plan.unavailable['team-editor.html'], 'no fixture for stable/StableAnnounceStrings.jsfb');
  } finally {
    fs.rmSync(emptyFixtures, { recursive: true, force: true });
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('deep check scripts target the real panel selectors and report a metric', () => {
  const rows = smoke.buildDeepCheckScript({ kind: 'rows', selector: '#stableRows', statusSelector: '#stableStatus' });
  assert.ok(rows.includes('"#stableRows"'));
  assert.ok(rows.includes('"#stableStatus"'));
  assert.ok(rows.includes('metric:'));

  const universe = smoke.buildDeepCheckScript({ kind: 'universe', selector: '#baseFacts', statusSelector: '#status' });
  assert.ok(universe.includes('"#baseFacts"'));
  assert.ok(universe.includes('Schema version'));
  assert.ok(universe.includes('Validation'), 'must require the validation row, not just any text');

  const jsfb = smoke.buildDeepCheckScript({ kind: 'jsfb', selector: '#jsfbIdentifier', statusSelector: '#jsfbStatus' });
  assert.ok(jsfb.includes('"#jsfbIdentifier"'));
  assert.ok(jsfb.includes('#jsfbTreePanel'));
  assert.ok(jsfb.includes('Identifier'));
});

test('formatDeepNote reports proven, FAIL and unavailable exactly', () => {
  assert.equal(smoke.formatDeepNote({ status: 'proven', rows: 276, metric: '276 rows' }), 'deep: proven (276 rows)');
  assert.equal(smoke.formatDeepNote({ status: 'proven', metric: 'identifier shown' }), 'deep: proven (identifier shown)');
  assert.equal(smoke.formatDeepNote({ status: 'fail', reason: 'rows=0' }), 'deep: FAIL (rows=0)');
  assert.equal(smoke.formatDeepNote({ status: 'unavailable', reason: 'no fixture for X' }), 'deep: unavailable (no fixture for X)');
  assert.equal(smoke.formatDeepNote(null), '');
  const line = smoke.formatResultLine({ page: 'team-editor.html', status: 'pass', controlCount: 23, responds: 'render-only (no click entry)', deep: { status: 'proven', rows: 276, metric: '276 rows' } });
  assert.ok(line.includes('deep: proven (276 rows)'));
});



test('validateAssertionPayload reports each failed check and extra', () => {
  const good = {
    checks: [{ name: 'title', ok: true }, { name: 'controls', ok: true }],
    extras: [{ name: '#ntGrid', ok: true }]
  };
  assert.deepEqual(smoke.validateAssertionPayload(good), { ok: true, reasons: [] });

  const bad = {
    checks: [{ name: 'title', ok: false, detail: '(empty)' }, { name: 'body', ok: true }],
    extras: [{ name: '#ntGrid', ok: false, detail: 'not found' }]
  };
  const verdict = smoke.validateAssertionPayload(bad);
  assert.equal(verdict.ok, false);
  assert.deepEqual(verdict.reasons, ['title: (empty)', 'missing #ntGrid']);

  assert.equal(smoke.validateAssertionPayload(null).ok, false);
  assert.equal(smoke.validateAssertionPayload({ checks: [] }).ok, false);
});

test('formatResultLine is one line per page and states the failure reason', () => {
  assert.equal(
    smoke.formatResultLine({ page: 'about.html', status: 'pass', controlCount: 6, durationMs: 120 }),
    'PASS about.html (6 controls, 120ms)'
  );
  assert.equal(
    smoke.formatResultLine({ page: 'jsfb-editor.html', status: 'fail', reasons: ['missing #jsfbSectionGrid', 'console error: boom'] }),
    'FAIL jsfb-editor.html (missing #jsfbSectionGrid; console error: boom)'
  );
  assert.equal(
    smoke.formatResultLine({ page: 'index.html', status: 'skip', reasons: ['meta-refresh shim'] }),
    'SKIP index.html (meta-refresh shim)'
  );
  for (const line of [
    smoke.formatResultLine({ page: 'a.html', status: 'pass', controlCount: 1 }),
    smoke.formatResultLine({ page: 'a.html', status: 'fail', reasons: ['x'] })
  ]) assert.ok(!line.includes('\n'));
});

test('formatResultLine states click outcome and fired channels, and render-only pages say so', () => {
  const clicked = smoke.formatResultLine({
    page: 'universe-editor.html',
    status: 'pass',
    controlCount: 10,
    responds: 'clicked #chooseBase -> desktop:universe-choose-file',
    channelsFired: ['desktop:universe-choose-file']
  });
  assert.ok(clicked.startsWith('PASS universe-editor.html ('));
  assert.ok(clicked.includes('clicked #chooseBase -> desktop:universe-choose-file'));
  assert.ok(clicked.includes('ipc: desktop:universe-choose-file'));
  assert.ok(!clicked.includes('\n'));

  const renderOnly = smoke.formatResultLine({ page: 'about.html', status: 'pass', controlCount: 6, responds: 'render-only (no click entry)' });
  assert.ok(renderOnly.includes('render-only (no click entry)'));

  const failed = smoke.formatResultLine({
    page: 'match-type-editor.html',
    status: 'fail',
    reasons: ['click: none of [desktop:match-type-inspect] fired'],
    responds: 'clicked #mtLoad + #mtChooseRoot -> no expected channel fired'
  });
  assert.ok(failed.startsWith('FAIL match-type-editor.html (click: none of'));
  assert.ok(failed.includes('responds') || failed.includes('clicked #mtLoad'));
});

test('summarizeResults sets exit code 1 on failure or an empty run', () => {
  assert.deepEqual(smoke.summarizeResults([]), { total: 0, passed: 0, failed: 0, skipped: 0, exitCode: 1 });
  assert.deepEqual(
    smoke.summarizeResults([{ status: 'pass' }, { status: 'skip' }]),
    { total: 2, passed: 1, failed: 0, skipped: 1, exitCode: 0 }
  );
  assert.deepEqual(
    smoke.summarizeResults([{ status: 'pass' }, { status: 'fail' }]),
    { total: 2, passed: 1, failed: 1, skipped: 0, exitCode: 1 }
  );
});

test('reportPath writes a timestamped json outside the repo', () => {
  const target = smoke.reportPath(new Date('2026-11-12T05:06:07.089Z'), smoke.DEFAULT_TEMP_DIR);
  assert.match(path.basename(target), /^page-smoke-2026-11-12T05-06-07-089Z\.json$/);
  assert.ok(target.includes('opencode'), 'report must live under the opencode temp dir');
  const relative = path.relative(smoke.REPO_DIR, target);
  assert.ok(relative.startsWith('..') || path.isAbsolute(relative), 'report must never be inside the repo');
});

test('readConsoleMessage accepts both Electron console-message signatures', () => {
  assert.deepEqual(
    smoke.readConsoleMessage([{ level: 'error', message: 'boom', sourceId: 'page.js', lineNumber: 7 }]),
    { level: 'error', message: 'boom', sourceId: 'page.js', line: 7 }
  );
  assert.deepEqual(
    smoke.readConsoleMessage([{}, 3, 'legacy boom', 12, 'legacy.js']),
    { level: 'error', message: 'legacy boom', sourceId: 'legacy.js', line: 12 }
  );
  assert.equal(smoke.readConsoleMessage([{}, 2, 'careful']).level, 'warning');
  assert.equal(smoke.readConsoleMessage([{}, 0, 'noise']).level, 'debug');
});

test('harness IPC noise is recognized so it is not reported as a page failure', () => {
  assert.equal(smoke.isHarnessNoise("Error: No handler registered for 'desktop:access-status'"), true);
  assert.equal(smoke.isHarnessNoise('Error invoking remote method \'desktop:get-app-info\''), true);
  assert.equal(smoke.isHarnessNoise('Uncaught TypeError: Cannot read properties of null'), false);
});

test('buildReport and writeReport produce a complete json report', () => {
  const started = new Date('2026-11-12T05:00:00.000Z');
  const finished = new Date('2026-11-12T05:00:02.500Z');
  const results = [
    { page: 'a.html', status: 'pass', reasons: [] },
    { page: 'b.html', status: 'fail', reasons: ['missing #grid'] }
  ];
  const report = smoke.buildReport({ startedAt: started, finishedAt: finished, results, skipped: [], appDir: smoke.APP_DIR });
  assert.equal(report.summary.failed, 1);
  assert.equal(report.summary.exitCode, 1);
  assert.equal(report.durationMs, 2500);
  assert.equal(report.appDir, smoke.APP_DIR);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-smoke-report-'));
  const target = smoke.writeReport(report, dir);
  const parsed = JSON.parse(fs.readFileSync(target, 'utf8'));
  assert.equal(parsed.results.length, 2);
  assert.ok(Array.isArray(parsed.results[1].reasons));
  fs.rmSync(dir, { recursive: true, force: true });
});
