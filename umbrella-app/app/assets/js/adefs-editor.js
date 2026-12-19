'use strict';

// ADEFS editor: opens a definition file, reports its graphs, edits any field value, and writes
// validated copies. The source file is never modified; every write goes to a new path chosen
// by the user.

(function () {
  var FIELD_RENDER_LIMIT = 300;
  var state = {
    file: '',
    inspection: null,
    fields: [],
    original: new Map(),
    changes: new Map(),
    listing: null
  };

  function api() { return window.WWE2K26Desktop && window.WWE2K26Desktop.adefs; }
  function byId(id) { return document.getElementById(id); }

  function say(message, bad) {
    var el = byId('adefsStatus');
    if (!el) return;
    el.textContent = message || '';
    el.style.color = bad ? '#ff8080' : '';
  }

  function renderInspection(inspection) {
    var report = byId('adefsReport');
    var summary = [
      'File: ' + inspection.file,
      'Codec: ' + inspection.codec + (inspection.type6Width4 ? ' (type 6 / width 4)' : ''),
      'Container bytes: ' + inspection.containerBytes + ' | payload bytes: ' + inspection.payloadBytes,
      'Definitions: ' + inspection.definitionCount + ' | arguments: ' + inspection.argumentCount + ' | events: ' + inspection.eventCount
    ];
    (inspection.definitions || []).forEach(function (definition, index) {
      var states = (definition.states || []).map(function (s) {
        return '   - ' + s.name + ' (clips ' + s.clips.join(', ') + ', events ' + s.events + ')';
      });
      summary.push('Definition ' + (index + 1) + ':\n' + states.join('\n'));
    });
    report.textContent = summary.join('\n');
  }

  function enable(enabled) {
    ['adefsExport', 'adefsRename', 'adefsRescale'].forEach(function (id) {
      var el = byId(id);
      if (el) el.disabled = !enabled;
    });
    var save = byId('adefsSaveFields');
    if (save) save.disabled = !enabled || !(state.listing && state.listing.writable);
  }

  // --- field editing -------------------------------------------------------

  function valueInput(entry, current) {
    var input;
    if (entry.kind === 'boolean') {
      input = document.createElement('select');
      ['false', 'true'].forEach(function (option) {
        var el = document.createElement('option');
        el.value = option;
        el.textContent = option;
        input.appendChild(el);
      });
      input.value = String(current);
      input.addEventListener('change', function () { recordChange(entry, input.value === 'true', input); });
      return input;
    }
    input = document.createElement('input');
    input.type = entry.kind === 'number' ? 'number' : 'text';
    if (entry.kind === 'number') input.step = 'any';
    input.value = String(current);
    input.style.width = '100%';
    input.addEventListener('input', function () {
      var typed;
      if (entry.kind === 'number') {
        if (input.value.trim() === '') { input.style.borderColor = '#ff8080'; return; }
        typed = Number(input.value);
        if (!Number.isFinite(typed)) { input.style.borderColor = '#ff8080'; return; }
      } else {
        typed = input.value;
      }
      input.style.borderColor = '';
      recordChange(entry, typed, input);
    });
    return input;
  }

  function recordChange(entry, typed, input) {
    if (typed === entry.value) state.changes.delete(entry.path);
    else state.changes.set(entry.path, typed);
    var row = input.closest('tr');
    if (row) row.style.background = state.changes.has(entry.path) ? 'rgba(120,190,255,0.12)' : '';
    renderCount();
  }

  function buildRow(entry) {
    var tr = document.createElement('tr');
    var pathCell = document.createElement('td');
    pathCell.textContent = entry.path;
    pathCell.title = entry.group || '';
    pathCell.style.padding = '4px 6px';
    pathCell.style.wordBreak = 'break-all';
    if (state.changes.has(entry.path)) tr.style.background = 'rgba(120,190,255,0.12)';

    var originalCell = document.createElement('td');
    originalCell.textContent = String(entry.value);
    originalCell.style.padding = '4px 6px';
    originalCell.style.color = '#9aa7b4';
    originalCell.style.wordBreak = 'break-all';

    var editCell = document.createElement('td');
    editCell.style.padding = '4px 6px';
    var current = state.changes.has(entry.path) ? state.changes.get(entry.path) : entry.value;
    if (entry.readOnly) {
      var note = document.createElement('span');
      note.textContent = 'read only';
      note.title = entry.reason || 'This value is derived and cannot be written.';
      note.style.color = '#9aa7b4';
      editCell.appendChild(note);
    } else {
      editCell.appendChild(valueInput(entry, current));
    }

    tr.appendChild(pathCell);
    tr.appendChild(originalCell);
    tr.appendChild(editCell);
    return tr;
  }

  function matchingFields() {
    var filter = String(byId('adefsFieldFilter').value || '').trim().toLowerCase();
    if (!filter) return state.fields;
    return state.fields.filter(function (entry) {
      return entry.path.toLowerCase().indexOf(filter) !== -1
        || String(entry.value).toLowerCase().indexOf(filter) !== -1
        || String(entry.group || '').toLowerCase().indexOf(filter) !== -1
        || String(entry.reason || '').toLowerCase().indexOf(filter) !== -1;
    });
  }

  function renderCount() {
    var count = byId('adefsFieldCount');
    if (!count) return;
    if (!state.fields.length) {
      count.textContent = 'Open a file to list its values.';
      return;
    }
    var shown = Math.min(FIELD_RENDER_LIMIT, matchingFields().length);
    count.textContent = 'Showing ' + shown + ' of ' + matchingFields().length + ' matching value(s) ('
      + state.fields.length + ' in the file, ' + state.changes.size + ' changed). '
      + (state.fields.length > FIELD_RENDER_LIMIT ? 'Use the filter to reach the rest.' : '');
  }

  function renderFields() {
    var rows = byId('adefsFieldRows');
    if (!rows) return;
    rows.textContent = '';
    matchingFields().slice(0, FIELD_RENDER_LIMIT).forEach(function (entry) {
      rows.appendChild(buildRow(entry));
    });
    renderCount();
  }

  async function loadFields(file) {
    try {
      var listing = await api().fields(file);
      state.listing = listing;
      state.fields = listing.fields || [];
      state.original = new Map();
      state.fields.forEach(function (entry) { state.original.set(entry.path, entry.value); });
      state.changes = new Map();
      byId('adefsFieldNotice').textContent = listing.writable ? '' : (listing.reason || 'This file cannot be written yet.');
      byId('adefsFieldFilter').value = '';
      enable(true);
      renderFields();
    } catch (error) {
      state.fields = [];
      state.listing = null;
      renderFields();
      say('Could not list field values: ' + error.message, true);
    }
  }

  async function saveFields() {
    if (!state.file) return;
    if (!state.changes.size) return say('Change at least one value before saving.', true);
    var edits = Array.from(state.changes.entries()).map(function (pair) {
      return { path: pair[0], value: pair[1] };
    });
    try {
      var response = await api().editFields({ file: state.file, edits: edits });
      if (!response || response.canceled) return;
      say('Edited copy saved to ' + response.output + ' (' + response.changed + ' value(s) changed).');
      state.changes = new Map();
      await loadFields(state.file);
    } catch (error) {
      say('Save failed: ' + error.message, true);
    }
  }

  async function openFile() {
    var bridge = api();
    if (!bridge) return say('Open this page in the desktop app to use the ADEFS editor.', true);
    try {
      var response = await bridge.chooseFile();
      if (!response || response.canceled) return;
      state.file = response.file;
      state.inspection = response.inspection;
      byId('adefsFile').textContent = response.file;
      renderInspection(response.inspection);
      enable(true);
      await loadFields(response.file);
      say('Opened ' + response.inspection.definitionCount + ' definition(s).');
    } catch (error) {
      say('Could not open that file: ' + error.message, true);
    }
  }

  async function exportJson() {
    if (!state.file) return;
    try {
      var response = await api().exportJson(state.file);
      if (!response || response.canceled) return;
      say('Report saved to ' + response.output + ' (' + response.definitions + ' definitions, ' + response.events + ' events).');
    } catch (error) {
      say('Could not save the report: ' + error.message, true);
    }
  }

  async function renameCopy() {
    if (!state.file) return;
    var from = byId('adefsFrom').value.trim();
    var to = byId('adefsTo').value.trim();
    if (!from || !to) return say('Enter the current and the new identity name.', true);
    try {
      var response = await api().rename({ file: state.file, from: from, to: to });
      if (!response || response.canceled) return;
      say('Renamed copy saved to ' + response.output + ' (' + response.stringsChanged + ' string(s) changed).');
    } catch (error) {
      say('Rename failed: ' + error.message, true);
    }
  }

  async function rescaleCopy() {
    if (!state.file) return;
    var value = Number(byId('adefsEnd').value);
    if (!Number.isFinite(value) || value <= 0) return say('Enter a positive end frame.', true);
    try {
      var response = await api().rescale({ file: state.file, newEnd: value });
      if (!response || response.canceled) return;
      say('Rescaled copy saved to ' + response.output + ' (end ' + response.oldEnd + ' -> ' + response.newEnd + ').');
    } catch (error) {
      say('Rescale failed: ' + error.message, true);
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    byId('adefsOpen').addEventListener('click', openFile);
    byId('adefsExport').addEventListener('click', exportJson);
    byId('adefsRename').addEventListener('click', renameCopy);
    byId('adefsRescale').addEventListener('click', rescaleCopy);
    byId('adefsSaveFields').addEventListener('click', saveFields);
    byId('adefsFieldFilter').addEventListener('input', renderFields);
    enable(false);
  });
})();
