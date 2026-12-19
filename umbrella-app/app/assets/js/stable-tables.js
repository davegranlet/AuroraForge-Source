(function () {
  'use strict';

  var FILES = {
    announce: 'Stable/StableAnnounceStrings.jsfb',
    entrance: 'Cutscene/ListData/StableEntranceListData.jsfb'
  };
  var state = { root: '', report: null, selected: null, field: null };

  function byId(id) { return document.getElementById(id); }
  function api() { return window.WWE2K26Desktop && window.WWE2K26Desktop.teamEditor; }
  function esc(value) {
    return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function say(text, bad) {
    var node = byId('stableStatus');
    node.textContent = text || '';
    node.classList.toggle('error-status', Boolean(bad));
  }

  async function chooseRoot() {
    if (!api()) return say('Open this page in the AuroraForge desktop app.', true);
    try {
      var result = await api().chooseStableRoot();
      if (!result || result.canceled) return;
      state.root = result.root;
      await load();
    } catch (error) { say(error.message, true); }
  }

  async function load() {
    if (!api()) return say('Open this page in the AuroraForge desktop app.', true);
    if (!state.root) {
      var team = byId('teamFile').textContent.trim();
      if (team.toLowerCase().endsWith('teamsTable.jsfb')) {
        state.root = team.replace(/[\\/]Stable[\\/]TeamsTable\.jsfb$/i, '');
      }
    }
    if (!state.root) return say('Choose the folder that contains Stable/StableAnnounceStrings.jsfb.', true);
    try {
      state.report = await api().inspectStable({ root: state.root });
      state.selected = null;
      state.field = null;
      byId('stableSave').disabled = true;
      byId('stableDuplicate').disabled = true;
      render();
      say('Read stable tables from ' + state.report.root + '.');
    } catch (error) { say(error.message, true); }
  }

  function render() {
    var report = state.report;
    if (!report) return;
    var key = byId('stableTable').value;
    var table = report.tables[key];
    if (!table || !table.present) {
      byId('stableRows').innerHTML = '<tr><td colspan="3" class="muted">This table is not present in the chosen folder.</td></tr>';
      byId('stableSummary').textContent = 'table absent';
      return;
    }
    byId('stableSummary').textContent = table.count + ' row(s) · ' + table.file;
    byId('stableRows').innerHTML = table.rows.slice(0, 400).map(function (row) {
      var identity = row.fields.find(function (field) { return field.field === 0; });
      return '<tr data-index="' + row.index + '"><td>' + row.index + '</td><td>' + (identity ? identity.value : '—') + '</td><td>' + row.fields.length + '</td></tr>';
    }).join('') || '<tr><td colspan="3" class="muted">No rows.</td></tr>';
  }

  function showRow(index) {
    var key = byId('stableTable').value;
    var table = state.report.tables[key];
    var row = table.rows[index];
    if (!row) return;
    state.selected = { key: key, index: index, row: row };
    state.field = null;
    byId('stableSave').disabled = true;
    byId('stableDuplicate').disabled = row.table == null;
    var detail = byId('stableDetail');
    detail.textContent = '';
    var grid = document.createElement('table');
    grid.className = 'team-table';
    var head = document.createElement('tr');
    ['Field', 'Size', 'Value'].forEach(function (label) {
      var th = document.createElement('th');
      th.textContent = label;
      head.appendChild(th);
    });
    grid.appendChild(head);
    row.fields.forEach(function (field) {
      var tr = document.createElement('tr');
      tr.setAttribute('data-field', String(field.field));
      tr.setAttribute('data-width', String(field.size));
      tr.setAttribute('data-structural', field.structural ? '1' : '0');
      if (field.structural) {
        tr.title = 'Table or vector reference: the file stores an offset here, so it cannot be typed as data.';
        tr.style.opacity = '0.55';
      }
      var shown = field.structural ? 'reference (offset)' : String(field.value);
      [String(field.field), String(field.size), shown].forEach(function (value) {
        var td = document.createElement('td');
        td.textContent = value;
        tr.appendChild(td);
      });
      grid.appendChild(tr);
    });
    detail.appendChild(grid);
  }

  function pickField(tr) {
    state.field = { field: Number(tr.getAttribute('data-field')), width: Number(tr.getAttribute('data-width')) };
    byId('stableField').value = 'f' + state.field.field + ' (' + state.field.width + ' B)';
    var slots = state.field.width > 4 && state.field.width % 4 === 0 ? state.field.width / 4 : 0;
    byId('stableSlot').value = slots ? '0' : '';
    byId('stableSlot').disabled = !slots;
    byId('stableSlot').placeholder = slots ? '0-' + (slots - 1) : 'n/a';
    byId('stableSave').disabled = false;
    byId('stableValue').focus();
  }

  async function saveField() {
    if (!state.selected || !state.field) return say('Select a row and a field first.', true);
    var raw = String(byId('stableValue').value || '').trim();
    if (!raw) return say('Enter a new value.', true);
    var width = Number(state.field.width);
    if (!(width === 1 || width === 2 || width === 4 || width === 8 || (width > 4 && width % 4 === 0))) {
      return say('This record is ' + width + ' bytes and has no four-byte slot, so the editor cannot write it. Nothing was changed.', true);
    }
    var payload = { root: state.root, tableFile: FILES[state.selected.key], table: state.selected.row.table, field: state.field.field };
    var slots = width > 4 && width % 4 === 0 ? width / 4 : 0;
    if (slots) {
      var slotRaw = String(byId('stableSlot').value || '').trim();
      if (!/^[0-9]+$/.test(slotRaw)) return say('This record is ' + slots + ' four-byte slots; enter the slot (0 to ' + (slots - 1) + ').', true);
      payload.sub = parseInt(slotRaw, 10);
      if (payload.sub > slots - 1) return say('Slot must be between 0 and ' + (slots - 1) + '.', true);
    }
    if (/^f:/i.test(raw)) {
      if (width !== 4 && !slots) return say('A float needs a 4-byte field or a slot of a wider record.', true);
      payload.float = Number(raw.slice(2));
      if (!Number.isFinite(payload.float)) return say('Enter the float after f:, for example f:1.5.', true);
    } else if (width === 8 && !slots) {
      payload.hash = raw;
    } else if (/^0x[0-9a-f]{1,8}$/i.test(raw) && !slots) payload.value = parseInt(raw, 16);
    else if (/^[0-9]+$/.test(raw)) payload.value = parseInt(raw, 10);
    else return say('Enter a decimal, 0x hex, f: float, or a path hash.', true);
    try {
      var result = await api().writeStableField(payload);
      if (!result || result.canceled) return;
      if (!result.originalUnchanged || !result.readBackMatches) return say('The copy did not verify; do not use it.', true);
      var shown = result.readBack && result.readBack.sub !== undefined
        ? 'slot ' + result.readBack.sub + ' = ' + result.readBack.value
        : 'field re-read as ' + result.readBack.value;
      say('Saved ' + result.output + ' · source unchanged · ' + shown + '.');
    } catch (error) { say(error.message, true); }
  }

  async function duplicateRow() {
    if (!state.selected) return say('Select a row first.', true);
    var newId = Number(byId('stableNewId').value);
    if (!Number.isInteger(newId) || newId < 1) return say('Enter a whole-number identity value.', true);
    var table = state.report.tables[state.selected.key];
    try {
      var result = await api().duplicateStableRow({ root: state.root, tableFile: FILES[state.selected.key], vectorOffset: table.vectorOffset, recordIndex: state.selected.index, newId: newId });
      if (!result || result.canceled) return;
      if (!result.originalUnchanged) return say('The duplicate did not verify; do not use the output.', true);
      say('Duplicated row ' + result.countBefore + ' -> ' + result.countAfter + ' into ' + result.output + '. Source unchanged.');
    } catch (error) { say(error.message, true); }
  }

  document.addEventListener('DOMContentLoaded', function () {
    byId('stableRootChoose').addEventListener('click', chooseRoot);
    byId('stableLoad').addEventListener('click', load);
    byId('stableTable').addEventListener('change', function () { state.selected = null; state.field = null; render(); });
    byId('stableRows').addEventListener('click', function (event) {
      var tr = event.target.closest('tr[data-index]');
      if (tr) showRow(Number(tr.getAttribute('data-index')));
    });
    byId('stableDetail').addEventListener('click', function (event) {
      var tr = event.target.closest('tr[data-field]');
      if (tr) pickField(tr);
    });
    byId('stableSave').addEventListener('click', saveField);
    byId('stableDuplicate').addEventListener('click', duplicateRow);
  });
})();
