(function () {
  'use strict';

  var storageOrder = ['projectsFolder', 'exportsFolder', 'modsFolder', 'backupFolder'];
  var gameOrder = ['gameFolder', 'game25Folder'];
  var externalOrder = ['blender', 'imageEditor', 'audioEditor', 'videoTool'];
  var labels = {
    projectsFolder: 'Projects folder',
    exportsFolder: 'Exports folder',
    modsFolder: 'Mod workspace folder',
    backupFolder: 'Backup folder',
    gameFolder: 'WWE 2K26 game folder',
    game25Folder: 'WWE 2K25 game folder',
    blender: 'Blender',
    imageEditor: 'Image editor',
    audioEditor: 'Audio editor',
    videoTool: 'Video/BK2 tool'
  };
  var descriptions = {
    projectsFolder: 'Main folder for project files, references, notes, screenshots, and working assets.',
    exportsFolder: 'Main folder for final handoff packs and completed exports.',
    gameFolder: 'Used for read-only game and Aurora loader presence checks.',
    game25Folder: 'WWE 2K25 game folder, used for the free 2K25 loader and CAK mods.',
    blender: 'Mesh, UV, material-slot, hierarchy, and weight work through your supported addon workflow.',
    imageEditor: 'Photoshop, GIMP, Krita, or another editor used for PNG and texture work.',
    audioEditor: 'Audio editor used to prepare entrance-music files for your current workflow.',
    videoTool: 'Entrance-video or BK2 helper used by your current workflow.',
    modsFolder: 'Working staging folder for extracted originals, modified copies, and bake input.',
    backupFolder: 'Separate backup location for untouched originals, save backups, and known-good builds.'
  };

  function byId(id) { return document.getElementById(id); }
  function desktop() { return window.WWE2K26Desktop; }
  function status(message, isError) {
    var el = byId('toolCenterStatus');
    if (!el) return;
    el.textContent = message || '';
    el.classList.toggle('error-status', Boolean(isError));
  }
  function escapeHtml(value) {
    return String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  function renderGroup(containerId, ids, config) {
    var grid = byId(containerId);
    if (!grid) return;
    grid.innerHTML = ids.map(function (id) {
      var item = config[id] || { id: id, label: labels[id] || id, kind: 'file', path: '', exists: false };
      var state = !item.path ? 'Not configured' : (item.exists ? 'Ready' : 'Path missing');
      var stateClass = !item.path ? 'neutral' : (item.exists ? 'ready' : 'missing');
      return '<article class="tool-config-card" data-tool-id="' + id + '">' +
        '<div class="tool-config-head"><div><strong>' + escapeHtml(item.label) + '</strong><small>' + escapeHtml(descriptions[id]) + '</small></div>' +
        '<span class="tool-state ' + stateClass + '">' + state + '</span></div>' +
        '<div class="tool-path" title="' + escapeHtml(item.path) + '">' + escapeHtml(item.path || 'Choose a local path') + '</div>' +
        '<div class="ai-actions compact-actions">' +
        '<button class="ai-btn secondary" type="button" data-action="choose">Choose</button>' +
        '<button class="ai-btn secondary" type="button" data-action="open"' + (item.exists ? '' : ' disabled') + '>Open</button>' +
        '<button class="ai-btn ghost" type="button" data-action="clear"' + (item.path ? '' : ' disabled') + '>Clear</button>' +
        '</div></article>';
    }).join('');

    grid.querySelectorAll('.tool-config-card').forEach(function (card) {
      var id = card.dataset.toolId;
      card.querySelector('[data-action="choose"]').addEventListener('click', function () { choose(id); });
      card.querySelector('[data-action="open"]').addEventListener('click', function () { openTool(id); });
      card.querySelector('[data-action="clear"]').addEventListener('click', function () { clearTool(id); });
    });
  }
  function render(config) {
    renderGroup('storageLocationGrid', storageOrder, config);
    renderGroup('gameLocationGrid', gameOrder, config);
    renderGroup('externalToolGrid', externalOrder, config);
    renderGroup('toolGrid', storageOrder.concat(gameOrder, externalOrder), config);
  }

  async function refresh() {
    if (!desktop() || !desktop().getToolConfig) {
      status('Native desktop helpers are unavailable. Run the portable AuroraForge app.', true);
      render({});
      return;
    }
    try {
      render(await desktop().getToolConfig());
      status('Saved locations checked.');
    } catch (error) {
      status('Could not load tool paths: ' + error.message, true);
    }
  }

  async function choose(id) {
    try {
      var result = await desktop().chooseToolPath(id);
      if (result && result.ok) {
        status('Path saved for ' + result.tool.label + '.');
        await refresh();
      }
    } catch (error) {
      status('Could not save path: ' + error.message, true);
    }
  }

  async function openTool(id) {
    try {
      var result = await desktop().openConfiguredTool(id);
      status(result && result.ok ? 'Opened configured tool or folder.' : 'Could not open: ' + (result.error || 'unknown error'), !(result && result.ok));
    } catch (error) {
      status('Could not open configured path: ' + error.message, true);
    }
  }

  async function clearTool(id) {
    try {
      await desktop().clearToolPath(id);
      status('Saved path cleared.');
      await refresh();
    } catch (error) {
      status('Could not clear path: ' + error.message, true);
    }
  }

  function selectedLoaderGame() {
    var select = byId('setupLoaderGame');
    return select && select.value ? select.value : 'wwe2k26';
  }

  async function checkAuroraLoader() {
    var report = byId('auroraLoaderReport');
    if (!desktop() || !desktop().loaderStatus) {
      report.innerHTML = '<div class="validation-result missing"><strong>Desktop bridge unavailable.</strong><span>Run the portable app.</span></div>';
      return;
    }
    try {
      var result = await desktop().loaderStatus(selectedLoaderGame());
      var label = result.gameLabel || 'WWE 2K26';
      if (!result.ok) {
        report.innerHTML = '<div class="validation-result missing"><strong>' + escapeHtml(label) + ' loader not checked.</strong><span>' + escapeHtml(result.reason || 'Choose the game folder in Setup.') + '</span></div>';
        return;
      }
      report.innerHTML = '<div class="validation-summary ' + (result.installed ? 'ready' : 'attention') + '"><strong>Loader ' +
        escapeHtml(result.loaderVersion) + ' · ' + (result.installed ? 'installed and current' : 'not fully installed') + '</strong><span>' +
        escapeHtml(result.gameFolder) + '</span></div>' +
        (result.files || []).map(function (file) {
          var state = file.state === 'current' ? 'ready' : 'missing';
          return '<div class="validation-result ' + state + '"><strong>' + escapeHtml(file.state) + ': ' + escapeHtml(file.relativePath) +
            '</strong><span>' + escapeHtml(file.installed ? file.installed : 'not on disk') + '</span></div>';
        }).join('');
    } catch (error) {
      report.innerHTML = '<div class="validation-result missing"><strong>Check failed.</strong><span>' + escapeHtml(error.message) + '</span></div>';
    }
  }

  async function performLoaderInstall(gameId, gateId) {
    var report = byId('auroraLoaderReport');
    report.innerHTML = '<div class="validation-result neutral"><strong>Installing the loader…</strong><span>The game must be closed. Existing loader files are backed up.</span></div>';
    try {
      var result = await desktop().installLoaders(gameId, gateId ? { gateId: gateId } : undefined);
      report.innerHTML = '<div class="validation-summary ready"><strong>Loader ' + escapeHtml(result.loaderVersion) + ' installed and verified.</strong><span>' +
        escapeHtml(result.gameFolder) + '</span></div>' +
        (result.installed || []).map(function (file) {
          return '<div class="validation-result ready"><strong>Installed: ' + escapeHtml(file.relativePath) + '</strong><span>' + escapeHtml(file.sha256) + '</span></div>';
        }).join('') +
        '<div class="validation-result neutral"><strong>Next</strong><span>Launch WWE 2K26 from Steam. Loader messages go to ' + escapeHtml(result.logPath) + '. If DDR asks, mods are mounted by the CAK Mod Loader plugin.</span></div>' +
        ((result.backups || []).length ? '<div class="validation-result neutral"><strong>Previous files backed up</strong><span>' + escapeHtml(result.backups.join('; ')) + '</span></div>' : '');
    } catch (error) {
      report.innerHTML = '<div class="validation-result missing"><strong>Loader install failed.</strong><span>' + escapeHtml(error.message) + '</span></div>';
    }
  }

  async function installAuroraLoader() {
    var report = byId('auroraLoaderReport');
    if (!desktop() || !desktop().installLoaders) {
      report.innerHTML = '<div class="validation-result missing"><strong>Desktop bridge unavailable.</strong><span>Run the portable app.</span></div>';
      return;
    }
    var gameId = selectedLoaderGame();
    if (!desktop().gameMods || !desktop().gameMods.gatePreflight) {
      await performLoaderInstall(gameId);
      return;
    }
    try {
      var preflight = await desktop().gameMods.gatePreflight(gameId);
      gateUi.gameId = gameId;
      if (!preflight || preflight.ok === false) {
        report.innerHTML = '<div class="validation-result missing"><strong>Loader install not checked.</strong><span>' +
          escapeHtml((preflight && preflight.reason) || 'Choose the game folder in Setup.') + '</span></div>';
        return;
      }
      if (!preflight.hasCaks) {
        report.innerHTML = '<div class="validation-result neutral"><strong>No CAK files found in the game mods folder.</strong><span>There are no previous mods to back up or import. Continuing with the loader install.</span></div>';
        await performLoaderInstall(gameId, preflight.gate ? preflight.gate.gateId : '');
        return;
      }
      if (preflight.needsDecision) {
        gateShowQuestion(preflight);
        return;
      }
      report.innerHTML = '<div class="validation-result neutral"><strong>Previous mods decision already recorded.</strong><span>' +
        escapeHtml(preflight.gate && preflight.gate.status === 'skipped' ? 'The backup/import step was skipped for this folder.' : 'The backup/import step was completed for this folder.') +
        ' Continuing with the loader install.</span></div>';
      await performLoaderInstall(gameId, preflight.gate ? preflight.gate.gateId : '');
    } catch (error) {
      report.innerHTML = '<div class="validation-result missing"><strong>Loader install not started.</strong><span>' + escapeHtml(error.message) + '</span></div>';
    }
  }

  // ---- Pre-install backup/import gate -------------------------------------
  var gateUi = { step: '', gameId: 'wwe2k26', gateId: '', preflight: null, run: null };

  function gateSetStatus(message, isError) {
    var el = byId('importGateStatus');
    if (!el) return;
    el.textContent = message || '';
    el.classList.toggle('error-status', Boolean(isError));
  }

  function gateSetProgress(message) {
    var el = byId('importGateProgress');
    if (!el) return;
    if (!message) { el.hidden = true; el.textContent = ''; return; }
    el.hidden = false;
    el.textContent = message;
  }

  function gateSetButtons(primary, secondary, tertiary) {
    var p = byId('importGatePrimary');
    var s = byId('importGateSecondary');
    var t = byId('importGateTertiary');
    if (p) { p.textContent = primary && primary.label ? primary.label : 'Backup & import'; p.disabled = !primary; p.onclick = primary ? primary.run : null; p.hidden = !primary; }
    if (s) { s.textContent = secondary && secondary.label ? secondary.label : ''; s.disabled = !secondary; s.onclick = secondary ? secondary.run : null; s.hidden = !secondary; }
    if (t) { t.textContent = tertiary && tertiary.label ? tertiary.label : ''; t.disabled = !tertiary; t.onclick = tertiary ? tertiary.run : null; t.hidden = !tertiary; }
  }

  function gateClose() {
    var modal = byId('importGateModal');
    if (modal) modal.hidden = true;
    gateSetProgress('');
    gateSetStatus('');
  }

  function gateShowQuestion(preflight) {
    gateUi.step = 'question';
    gateUi.preflight = preflight;
    gateUi.run = null;
    gateUi.gateId = '';
    var modal = byId('importGateModal');
    var text = byId('importGateText');
    if (text) {
      text.innerHTML = '<strong>' + escapeHtml(String(preflight.caks)) + ' CAK file(s)</strong> are already in <code>' +
        escapeHtml(preflight.modsFolder || '') + '</code>. Aurora can take a verified backup, copy eligible CAKs into <code>imports</code>, ' +
        'scan CAK files and loose mod folders against the current mods, and show every child with its status before anything is imported. Nothing is moved or imported until you choose.';
    }
    var report = byId('importGateReport');
    if (report) report.innerHTML = '';
    gateSetProgress('');
    gateSetStatus('');
    gateSetButtons(
      { label: 'Backup & import', run: gateStartBackup },
      { label: 'Skip for now', run: gateSkipInstall },
      null
    );
    if (modal) modal.hidden = false;
  }

  async function gateStartBackup() {
    gateUi.step = 'working';
    gateSetButtons(null, null, null);
    gateSetStatus('');
    try {
      gateSetProgress('Recording the pre-install decision and checking free space...');
      var decision = await desktop().gameMods.gateDecide({ gameId: gateUi.gameId, decision: 'backup' });
      gateUi.gateId = decision && decision.gate ? decision.gate.gateId : '';
      var preflight = await desktop().gameMods.runPreflight();
      if (!preflight || preflight.ok === false) throw new Error((preflight && preflight.reason) || 'Preflight failed.');
      if (preflight.gameRunning) throw new Error('Close WWE 2K26 before backing up or importing mods.');
      if (preflight.importsValid === false) throw new Error('The game imports folder must be a regular local directory, not a link.');
      if (!preflight.enoughSpace) throw new Error('Not enough free space for a verified backup and import. Free some space and try again.');
      gateSetProgress('Backing up every file in mods, then copying eligible CAKs to imports...');
      gateUi.run = await desktop().gameMods.runStart({ gateId: gateUi.gateId });
      gateRenderReport(gateUi.run, false);
    } catch (error) {
      gateShowFailure(error);
    }
  }

  function gateRow(kind, title, detail) {
    return '<div class="gate-row ' + kind + '"><strong>' + escapeHtml(title) + '</strong><span>' + escapeHtml(detail || '') + '</span></div>';
  }

  function formatLabel(format) {
    if (!format) return 'format unknown';
    if (format.family === 'fdir') return 'FDIR ' + format.major + '.' + format.minor + (format.native2k26 ? ' (native 2K26)' : ' (not native 2K26)');
    return String(format.family || 'unknown');
  }

  function gateRenderReport(run, reviewMode) {
    gateUi.run = run;
    var report = byId('importGateReport');
    var counts = (run && run.report && run.report.counts) || {};
    var accepted = (run && run.report && run.report.accepted) || [];
    var rejected = (run && run.report && run.report.rejected) || [];
    var children = (run && run.report && run.report.children) || [];
    var conflicts = (run && run.report && run.report.conflicts) || { file: [], sdb: [], hideProviders: [], musicProviders: [] };
    var html = '<div class="gate-summary"><strong>Run ' + escapeHtml(run.runId) + ' - ' + escapeHtml(run.state) + '</strong>' +
      '<span>' + Number(counts.children || children.length || 0) + ' import children, ' +
      Number(counts.convertibleAdditive || 0) + ' convertible/additive, ' + Number(counts.mustAsk || 0) + ' must-ask, ' +
      Number(counts.unsupportedAdapter || 0) + ' unsupported-adapter, ' + Number(counts.extractArchive || 0) + ' extract-archive, ' +
      Number(counts.accepted || 0) + ' accepted CAKs, ' + Number(counts.rejected || 0) + ' quarantined/must-ask, ' +
      Number(counts.autoFixable || 0) + ' safely fixable, ' + Number(counts.mustAsk || 0) + ' must ask, ' +
      Number(counts.conflicts || 0) + ' conflict(s). Projected mount ' + Number(counts.projectedMount || 0) + ' / ' + Number(counts.maxCaks || 32) + '.</span></div>';
    if (children.length) {
      html += '<div class="gate-summary"><strong>Imports folder children</strong><span>Every direct child is classified separately. The imports root is never treated as one mod.</span></div>';
      html += children.map(function (child) {
        var kind = child.status === 'accepted' || child.status === 'convertible-additive' ? 'accepted'
          : child.status === 'must-ask' || child.status === 'unsupported-adapter' || child.status === 'extract-archive' ? 'must-ask'
            : 'rejected';
        var detail = (child.reason || '') + (child.additive && child.additive.missingPhases && child.additive.missingPhases.length ? ' Missing phases: ' + child.additive.missingPhases.join(', ') + '.' : '');
        return gateRow(kind, 'Child: ' + child.name + ' [' + child.status + ']', detail);
      }).join('');
    }
    if (run.report && run.report.limits && run.report.limits.overLimit) {
      html += gateRow('conflict', 'Too many CAKs for one mount', 'The final set is over the loader limit. Remove or disable entries before importing.');
    }
    if (reviewMode) {
      html += '<div class="gate-summary"><strong>Choose CAKs to import</strong><span>Only ticked files are copied into mods and listed in the imported manifest.</span></div>';
      html += accepted.map(function (row) {
        return '<label class="gate-row accepted"><input type="checkbox" data-gate-accept="' + escapeHtml(row.file) + '" checked> <strong>' +
          escapeHtml(row.file) + '</strong><span>' + escapeHtml(formatLabel(row.format)) + ', ' + Number(row.bytes || 0) + ' bytes</span></label>';
      }).join('');
      html += rejected.map(function (row) {
        var kind = row.mustAsk ? 'must-ask' : row.autoFixable ? 'accepted' : 'rejected';
        return gateRow(kind, (row.mustAsk ? 'Must ask: ' : row.autoFixable ? 'Safe fix: ' : 'Quarantined: ') + row.file,
          row.reason + (row.detail ? ' - ' + row.detail : ''));
      }).join('');
      gateUi.step = 'review';
      gateSetButtons(
        { label: 'Import selected', run: gateImportSelected },
        { label: 'Back to report', run: function () { gateRenderReport(gateUi.run, false); } },
        { label: 'Skip import & install', run: gateSkipImportInstall }
      );
    } else {
      html += accepted.map(function (row) {
        return gateRow('accepted', 'Accepted: ' + row.file, formatLabel(row.format) + ', ' + Number(row.bytes || 0) + ' bytes');
      }).join('');
      html += rejected.map(function (row) {
        var kind = row.mustAsk ? 'must-ask' : row.autoFixable ? 'accepted' : 'rejected';
        return gateRow(kind, (row.mustAsk ? 'Must ask: ' : row.autoFixable ? 'Safe fix: ' : 'Quarantined: ') + row.file,
          row.reason + (row.detail ? ' - ' + row.detail : ''));
      }).join('');
      (conflicts.file || []).slice(0, 25).forEach(function (entry) {
        html += gateRow('conflict', 'Conflict: ' + entry.virtualPath, 'Provided by ' + (entry.providers || []).map(function (p) { return p.archive; }).join(', '));
      });
      (conflicts.sdb || []).slice(0, 25).forEach(function (entry) {
        html += gateRow('conflict', 'Shared SDB: ' + entry.virtualPath, 'Provided by ' + (entry.providers || []).map(function (p) { return p.archive; }).join(', '));
      });
      if ((conflicts.hideProviders || []).length) html += gateRow('must-ask', 'Hide providers', conflicts.hideProviders.join(', '));
      if ((conflicts.musicProviders || []).length) html += gateRow('must-ask', 'Music providers', conflicts.musicProviders.join(', '));
      gateUi.step = 'report';
      gateSetButtons(
        { label: 'Fix safe issues & import', run: gateFixAndImport },
        { label: 'Review individually', run: function () { gateRenderReport(gateUi.run, true); } },
        { label: 'Skip import & install', run: gateSkipImportInstall }
      );
    }
    if (!accepted.length && !rejected.length && !children.length) {
      html += gateRow('accepted', 'Nothing to import', 'No CAK or loose mod child was found in imports.');
    }
    if (report) report.innerHTML = html;
    gateSetProgress('');
    gateSetStatus('Backup verified. Review the report before importing.', false);
  }

  async function gateFixAndImport() {
    if (!gateUi.run) return;
    gateUi.step = 'working';
    gateSetButtons(null, null, null);
    try {
      gateSetProgress('Applying only the safe fixes, then verifying and importing...');
      gateUi.run = await desktop().gameMods.runFixSafe({ runId: gateUi.run.runId, approve: true });
      await gateCommitRun(undefined);
    } catch (error) {
      gateShowFailure(error);
    }
  }

  async function gateImportSelected() {
    var report = byId('importGateReport');
    if (!report) return;
    var chosen = Array.prototype.slice.call(report.querySelectorAll('input[data-gate-accept]'))
      .filter(function (box) { return box.checked; })
      .map(function (box) { return box.dataset.gateAccept; });
    if (!chosen.length) { gateSetStatus('Tick at least one CAK to import.', true); return; }
    gateUi.step = 'working';
    gateSetButtons(null, null, null);
    try {
      gateSetProgress('Importing ' + chosen.length + ' selected CAK(s)...');
      await gateCommitRun(chosen);
    } catch (error) {
      gateShowFailure(error);
    }
  }

  async function gateCommitRun(cakOrder) {
    var result = await desktop().gameMods.runCommit({
      runId: gateUi.run.runId,
      gateId: gateUi.gateId,
      gameId: gateUi.gameId,
      approve: true,
      cakOrder: cakOrder
    });
    gateUi.run = result;
    gateUi.step = 'committed';
    var report = byId('importGateReport');
    if (report) {
      report.innerHTML = gateRow('accepted', 'Import committed and verified',
        Number(result.result && result.result.caks || 0) + ' imported CAK(s) now listed; ' +
        Number(result.result && result.result.staleRemoved ? result.result.staleRemoved.length : 0) + ' stale entries removed; ' +
        'loader index and catalog rebuilt deterministically.') +
        gateRow('neutral', 'Next', 'Press Continue install to install the loaders with this mod set, or roll back the import.');
    }
    gateSetProgress('');
    gateSetStatus('Import committed. Loader install is ready.', false);
    gateSetButtons(
      { label: 'Continue install', run: gateContinueInstall },
      { label: 'Roll back this import', run: gateRollbackImport },
      { label: 'Close', run: gateClose }
    );
  }

  async function gateContinueInstall() {
    gateClose();
    await performLoaderInstall(gateUi.gameId, gateUi.gateId);
  }

  async function gateRollbackImport() {
    if (!gateUi.run) return;
    gateSetButtons(null, null, null);
    try {
      gateSetProgress('Restoring the pre-import manifests, index, catalog and removing only the files this run copied...');
      var result = await desktop().gameMods.runRollback({ runId: gateUi.run.runId, approve: true });
      gateUi.run = result;
      var report = byId('importGateReport');
      if (report) {
        report.innerHTML = gateRow('accepted', 'Rolled back', 'Removed ' + ((result.rollback && result.rollback.removed) || []).length +
          ' imported file(s); restored the previous control files.') +
          (((result.rollback && result.rollback.kept) || []).length
            ? gateRow('must-ask', 'Kept for safety', (result.rollback.kept || []).map(function (row) { return row.file + ' (' + row.reason + ')'; }).join(', '))
            : '');
      }
      gateSetStatus('Rollback complete.', false);
      gateSetButtons({ label: 'Continue install', run: gateContinueInstall }, null, { label: 'Close', run: gateClose });
    } catch (error) {
      gateShowFailure(error);
    }
  }

  async function gateSkipInstall() {
    try {
      var decision = await desktop().gameMods.gateDecide({ gameId: gateUi.gameId, decision: 'skip' });
      var gateId = decision && decision.gate ? decision.gate.gateId : '';
      gateClose();
      await performLoaderInstall(gateUi.gameId, gateId);
    } catch (error) {
      gateShowFailure(error);
    }
  }

  async function gateSkipImportInstall() {
    if (gateUi.run) {
      try { await desktop().gameMods.runAbandon({ runId: gateUi.run.runId, approve: true }); }
      catch (error) { gateSetStatus('Could not abandon the staged copies: ' + error.message, true); return; }
    }
    await gateSkipInstall();
  }

  function gateShowFailure(error) {
    gateUi.step = 'failed';
    gateSetProgress('');
    gateSetStatus(error && error.message ? error.message : String(error), true);
    var report = byId('importGateReport');
    if (report) report.innerHTML = gateRow('conflict', 'The backup/import step did not finish', error && error.message ? error.message : String(error));
    gateSetButtons(
      gateUi.run && gateUi.run.result ? { label: 'Roll back this import', run: gateRollbackImport } : null,
      { label: 'Skip import & install', run: gateSkipImportInstall },
      { label: 'Close', run: gateClose }
    );
  }

  window.installAuroraLoaderSetup = installAuroraLoader;

  async function checkRuntimeSignatures() {
    var report = byId('auroraLoaderReport');
    if (!desktop() || !desktop().runtimeSignatureSurvey) {
      report.innerHTML = '<div class="validation-result missing"><strong>Desktop bridge unavailable.</strong><span>Run the portable app.</span></div>';
      return;
    }
    report.innerHTML = '<div class="validation-result neutral"><strong>Verifying runtime signatures…</strong><span>Hashing the installed executable. This can take a few seconds.</span></div>';
    try {
      var result = await desktop().runtimeSignatureSurvey();
      if (!result || !result.ok) {
        report.innerHTML = '<div class="validation-result missing"><strong>Could not verify.</strong><span>' + escapeHtml((result && result.error) || 'Unknown error') + '</span></div>';
        return;
      }
      var survey = result.report;
      var stateFor = { resolved: 'ready', blocked: 'missing', unresolved: 'neutral' };
      report.innerHTML = '<div class="validation-summary ' + (survey.verdict === 'ok' ? 'ready' : 'attention') + '"><strong>' +
        escapeHtml(survey.build.known ? ('Build ' + survey.build.name) : 'Unrecognized build') + '</strong><span>' +
        escapeHtml(survey.sha256) + '</span></div>' +
        '<div class="validation-result neutral"><strong>' + survey.summary.resolved + ' resolved · ' + survey.summary.blocked + ' blocked · ' + survey.summary.unresolved + ' unresolved</strong><span>' + escapeHtml(survey.verdict) + '</span></div>' +
        survey.capabilities.map(function (capability) {
          var detail = capability.status === 'blocked' && capability.failedAnchors.length
            ? capability.failedAnchors.map(function (anchor) { return anchor.reason; }).join('; ')
            : (capability.anchors.length + ' anchor(s) verified');
          return '<div class="validation-result ' + (stateFor[capability.status] || 'neutral') + '"><strong>' +
            escapeHtml(capability.title) + ' — ' + escapeHtml(capability.status) + '</strong><span>' + escapeHtml(detail) + '</span></div>';
        }).join('');
    } catch (error) {
      report.innerHTML = '<div class="validation-result missing"><strong>Check failed.</strong><span>' + escapeHtml(error.message) + '</span></div>';
    }
  }

  window.refreshToolCenter = refresh;
  window.checkAuroraLoaderSetup = checkAuroraLoader;
  window.checkRuntimeSignaturesSetup = checkRuntimeSignatures;
  document.addEventListener('DOMContentLoaded', refresh);
})();
