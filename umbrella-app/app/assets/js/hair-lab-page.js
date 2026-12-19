(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var state = {
    root: '',
    entries: [],
    selected: new Set(),
    overrides: {},
    settings: { radiusScale: 1.1, marginCm: 0.5, iterations: 3, mesh: true, meshMarginCm: 0.5, friction: 0.2 },
    saveTimer: null
  };

  function api() {
    return window.WWE2K26Desktop && window.WWE2K26Desktop.hairLab ? window.WWE2K26Desktop.hairLab : null;
  }

  function log(message) {
    var box = $('hlLog');
    if (!box) return;
    var prefix = new Date().toLocaleTimeString();
    box.textContent += '[' + prefix + '] ' + message + '\n';
    box.scrollTop = box.scrollHeight;
  }

  function num(id, fallback) {
    var value = Number($(id) && $(id).value);
    return Number.isFinite(value) ? value : fallback;
  }

  function settingsFromInputs() {
    return {
      radiusScale: num('hlScale', 1.1),
      marginCm: num('hlMargin', 0.5),
      iterations: Math.max(1, Math.round(num('hlIterations', 3))),
      mesh: Boolean($('hlMesh') && $('hlMesh').checked),
      meshMarginCm: num('hlMeshMargin', 0.5),
      friction: num('hlFriction', 0.2)
    };
  }

  function applySettingsToInputs(settings) {
    var value = settings || state.settings;
    if ($('hlScale')) $('hlScale').value = value.radiusScale;
    if ($('hlMargin')) $('hlMargin').value = value.marginCm;
    if ($('hlIterations')) $('hlIterations').value = value.iterations;
    if ($('hlMesh')) $('hlMesh').checked = Boolean(value.mesh);
    if ($('hlMeshMargin')) $('hlMeshMargin').value = value.meshMarginCm;
    if ($('hlFriction')) $('hlFriction').value = value.friction;
  }

  function scheduleSave() {
    if (state.saveTimer) clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(function () {
      var service = api();
      if (!service) return;
      service.saveConfig({ settings: settingsFromInputs(), overrides: state.overrides }).catch(function () { /* non-fatal */ });
    }, 400);
  }

  function selectedIds() {
    return state.entries.filter(function (entry) { return state.selected.has(entry.id); }).map(function (entry) { return entry.id; });
  }

  function updateActions() {
    var hasEntries = state.entries.length > 0;
    var hasSelection = selectedIds().length > 0;
    if ($('hlPreview')) $('hlPreview').disabled = !hasSelection;
    if ($('hlApplySelected')) $('hlApplySelected').disabled = !hasSelection;
    if ($('hlApplyAll')) $('hlApplyAll').disabled = !hasEntries;
    if ($('hlExport')) $('hlExport').disabled = !hasEntries;
    if ($('hlCount')) $('hlCount').textContent = hasEntries
      ? state.entries.length + ' hair YCLs, ' + selectedIds().length + ' selected'
      : '0 hair YCLs';
  }

  function cell(text, className) {
    var td = document.createElement('td');
    if (className) td.className = className;
    td.textContent = text == null ? '' : String(text);
    return td;
  }

  function renderRows() {
    var body = $('hlRows');
    if (!body) return;
    body.innerHTML = '';
    var query = ($('hlSearch') && $('hlSearch').value || '').trim().toLowerCase();
    var rows = state.entries.filter(function (entry) {
      if (!query) return true;
      return (entry.character + ' ' + entry.attire + ' ' + entry.file).toLowerCase().indexOf(query) >= 0;
    });
    if (!rows.length) {
      var empty = document.createElement('tr');
      var td = document.createElement('td');
      td.colSpan = 10;
      td.className = 'hl-muted';
      td.textContent = state.entries.length ? 'No rows match the filter.' : 'Scan a folder to list hair YCLs.';
      empty.appendChild(td);
      body.appendChild(empty);
      return;
    }
    var global = settingsFromInputs();
    rows.forEach(function (entry) {
      var tr = document.createElement('tr');
      var checkCell = document.createElement('td');
      var check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = state.selected.has(entry.id);
      check.onchange = function () {
        if (check.checked) state.selected.add(entry.id); else state.selected.delete(entry.id);
        updateActions();
      };
      checkCell.appendChild(check);
      tr.appendChild(checkCell);
      tr.appendChild(cell(entry.character));
      tr.appendChild(cell(entry.attire));
      tr.appendChild(cell(entry.file, 'hl-file'));
      tr.appendChild(cell(entry.shapes));
      tr.appendChild(cell(entry.boxes + ' / ' + entry.capsules));
      tr.appendChild(cell(entry.version));
      var override = state.overrides[entry.id] || null;

      var overrideCell = document.createElement('td');
      var overrideCheck = document.createElement('input');
      overrideCheck.type = 'checkbox';
      overrideCheck.checked = Boolean(override);
      overrideCell.appendChild(overrideCheck);
      tr.appendChild(overrideCell);

      var scaleCell = document.createElement('td');
      var scaleInput = document.createElement('input');
      scaleInput.type = 'number';
      scaleInput.min = '0.25';
      scaleInput.max = '3';
      scaleInput.step = '0.05';
      scaleInput.className = 'num';
      scaleInput.value = override ? override.radiusScale : global.radiusScale;
      scaleInput.disabled = !override;
      scaleCell.appendChild(scaleInput);
      tr.appendChild(scaleCell);

      var marginCell = document.createElement('td');
      var marginInput = document.createElement('input');
      marginInput.type = 'number';
      marginInput.min = '0';
      marginInput.max = '10';
      marginInput.step = '0.1';
      marginInput.className = 'num';
      marginInput.value = override ? override.marginCm : global.marginCm;
      marginInput.disabled = !override;
      marginCell.appendChild(marginInput);
      tr.appendChild(marginCell);

      function writeOverride() {
        if (!overrideCheck.checked) {
          delete state.overrides[entry.id];
          scaleInput.disabled = true;
          marginInput.disabled = true;
          scaleInput.value = settingsFromInputs().radiusScale;
          marginInput.value = settingsFromInputs().marginCm;
        } else {
          var scale = Number(scaleInput.value);
          var margin = Number(marginInput.value);
          state.overrides[entry.id] = {
            radiusScale: Number.isFinite(scale) ? scale : settingsFromInputs().radiusScale,
            marginCm: Number.isFinite(margin) ? margin : settingsFromInputs().marginCm
          };
          scaleInput.disabled = false;
          marginInput.disabled = false;
        }
        scheduleSave();
      }

      overrideCheck.onchange = writeOverride;
      scaleInput.onchange = writeOverride;
      marginInput.onchange = writeOverride;
      body.appendChild(tr);
    });
  }

  function formatChange(item) {
    if (!item) return '';
    var before = item.before.map(function (value) { return value.toFixed(2); }).join(', ');
    var after = item.after.map(function (value) { return value.toFixed(2); }).join(', ');
    return item.name + ': ' + before + ' -> ' + after;
  }

  async function scan(root) {
    var service = api();
    if (!service) { log('Hair Lab is only available inside AuroraForge.'); return; }
    var folder = root || ($('hlRoot') && $('hlRoot').value || '').trim();
    if (!folder) { log('Choose an extracted Characters folder first.'); return; }
    state.root = folder;
    if ($('hlRoot')) $('hlRoot').value = folder;
    if ($('hlScanSummary')) $('hlScanSummary').textContent = 'Scanning...';
    try {
      var result = await service.scan(folder);
      state.entries = result.entries || [];
      state.selected.clear();
      if ($('hlSelectAll')) $('hlSelectAll').checked = false;
      if ($('hlScanSummary')) {
        $('hlScanSummary').textContent = result.entries.length + ' hair YCLs found in ' + result.scanned + ' YCL files'
          + (result.skippedCount ? ' (' + result.skippedCount + ' skipped)' : '') + '.';
      }
      renderRows();
      updateActions();
      log('Scanned ' + result.scanned + ' YCL files; ' + result.entries.length + ' hair files.');
      if (result.skippedCount) log('Skipped ' + result.skippedCount + ' unreadable files; first reason: ' + (result.skipped[0] && result.skipped[0].reason || 'unknown'));
    } catch (error) {
      log('Scan failed: ' + (error && error.message ? error.message : error));
      if ($('hlScanSummary')) $('hlScanSummary').textContent = 'Scan failed.';
    }
  }

  async function preview() {
    var service = api();
    if (!service) return;
    var ids = selectedIds();
    if (!ids.length) { log('Select at least one model.'); return; }
    try {
      log('Previewing ' + ids.length + ' model(s)...');
      var result = await service.apply({
        root: state.root,
        ids: ids,
        settings: settingsFromInputs(),
        overrides: state.overrides,
        dryRun: true
      });
      var changes = 0;
      result.results.forEach(function (item) { changes += (item.changes || []).length; });
      log('Preview: ' + changes + ' collision shapes would change across ' + result.previewed + ' file(s).');
      var first = result.results[0];
      if (first && first.changes) first.changes.slice(0, 8).forEach(function (change) { log('  ' + formatChange(change)); });
      if (result.failed) result.failures.forEach(function (failure) { log('  FAILED ' + failure.id + ': ' + failure.reason); });
    } catch (error) {
      log('Preview failed: ' + (error && error.message ? error.message : error));
    }
  }

  async function apply(ids, label) {
    var service = api();
    if (!service) return;
    if (!ids.length) { log('Select at least one model.'); return; }
    if (!window.confirm('Apply hair collision changes to ' + ids.length + ' YCL file(s)?\n\nA timestamped backup is created beside each file.')) return;
    try {
      log('Applying to ' + ids.length + ' model(s)...');
      var result = await service.apply({
        root: state.root,
        ids: ids,
        settings: settingsFromInputs(),
        overrides: state.overrides
      });
      log(label + ': ' + result.applied + ' applied, ' + result.failed + ' failed.');
      result.results.forEach(function (item) {
        log('  OK ' + item.file + ': ' + item.changed + ' shapes, ' + item.shapes + ' total; backup ' + item.backup);
      });
      result.failures.forEach(function (failure) { log('  FAILED ' + failure.id + ': ' + failure.reason); });
    } catch (error) {
      log(label + ' failed: ' + (error && error.message ? error.message : error));
    }
  }

  async function applySelected() {
    await apply(selectedIds(), 'Apply selected');
  }

  async function applyAll() {
    var ids = state.entries.map(function (entry) { return entry.id; });
    await apply(ids, 'Apply all hair');
  }

  async function exportProfiles() {
    var service = api();
    if (!service) return;
    var chosen = await service.chooseOutput();
    if (!chosen || chosen.canceled || !chosen.path) return;
    var ids = selectedIds();
    if (!ids.length) ids = state.entries.map(function (entry) { return entry.id; });
    try {
      log('Exporting Blender profiles for ' + ids.length + ' model(s)...');
      var result = await service.exportProfiles({
        root: state.root,
        ids: ids,
        settings: settingsFromInputs(),
        overrides: state.overrides,
        outputDir: chosen.path
      });
      log('Exported ' + result.written.length + ' profile(s) to ' + chosen.path);
      if (result.failed) result.failures.forEach(function (failure) { log('  FAILED ' + failure.id + ': ' + failure.reason); });
    } catch (error) {
      log('Export failed: ' + (error && error.message ? error.message : error));
    }
  }

  async function load() {
    var service = api();
    if (!service) {
      log('Hair Lab is only available inside AuroraForge.');
      return;
    }
    try {
      var config = await service.getConfig();
      state.settings = config.settings || state.settings;
      state.overrides = config.overrides || {};
      applySettingsToInputs(state.settings);
      if (config.root) {
        state.root = config.root;
        if ($('hlRoot')) $('hlRoot').value = config.root;
        await scan(config.root);
      }
    } catch (error) {
      log('Could not load saved Hair Lab settings: ' + (error && error.message ? error.message : error));
    }
  }

  function wire() {
    if ($('hlChoose')) $('hlChoose').onclick = async function () {
      var chosen = await api().chooseFolder();
      if (chosen && chosen.ok && chosen.path) {
        state.root = chosen.path;
        if ($('hlRoot')) $('hlRoot').value = chosen.path;
        await scan(chosen.path);
      }
    };
    if ($('hlScan')) $('hlScan').onclick = function () { scan(); };
    if ($('hlPreview')) $('hlPreview').onclick = preview;
    if ($('hlApplySelected')) $('hlApplySelected').onclick = applySelected;
    if ($('hlApplyAll')) $('hlApplyAll').onclick = applyAll;
    if ($('hlExport')) $('hlExport').onclick = exportProfiles;
    if ($('hlSearch')) $('hlSearch').oninput = renderRows;
    if ($('hlSelectAll')) $('hlSelectAll').onchange = function () {
      state.selected.clear();
      if ($('hlSelectAll').checked) state.entries.forEach(function (entry) { state.selected.add(entry.id); });
      renderRows();
      updateActions();
    };
    ['hlScale', 'hlMargin', 'hlIterations', 'hlMesh', 'hlMeshMargin', 'hlFriction'].forEach(function (id) {
      var input = $(id);
      if (!input) return;
      input.onchange = function () {
        renderRows();
        scheduleSave();
      };
    });
  }

  wire();
  load();
})();
