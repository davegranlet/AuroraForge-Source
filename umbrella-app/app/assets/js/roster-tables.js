(function () {
  'use strict';

  var FILES = ['Roster/LocationsData.jsfb', 'Roster/RefereeSelect.jsfb'];
  var state = { root: '', report: null, selected: null, field: null };

  function byId(id) { return document.getElementById(id); }
  function api() { return window.WWE2K26Desktop && window.WWE2K26Desktop.rosterTables; }
  function say(text, bad) {
    var node = byId('rosterTablesStatus');
    node.textContent = text || '';
    node.classList.toggle('error-status', Boolean(bad));
  }

  async function chooseRoot() {
    if (!api()) return say('Open this page in the AuroraForge desktop app.', true);
    try {
      var result = await api().chooseRoot();
      if (!result || result.canceled) return;
      state.root = result.root;
      await load();
    } catch (error) { say(error.message, true); }
  }

  async function load() {
    if (!api()) return say('Open this page in the AuroraForge desktop app.', true);
    if (!state.root) return say('Choose the folder that contains Roster/LocationsData.jsfb.', true);
    try {
      state.report = await api().inspect({ root: state.root });
      state.selected = null;
      state.field = null;
      byId('rosterTablesSave').disabled = true;
      byId('rosterTablesDuplicate').disabled = true;
      render();
      say('Read roster tables from ' + state.report.root + '.');
    } catch (error) { say(error.message, true); }
  }

  function render() {
    var report = state.report;
    if (!report) return;
    var key = byId('rosterTablesTable').value;
    var table = report.tables[key];
    if (!table || !table.present) {
      byId('rosterTablesRows').innerHTML = '<tr><td colspan="4" style="padding:8px">This table is not present in the chosen folder.</td></tr>';
      byId('rosterTablesSummary').textContent = 'table absent';
      return;
    }
    byId('rosterTablesSummary').textContent = table.count + ' row(s) · ' + table.file;
    byId('rosterTablesRows').innerHTML = table.rows.slice(0, 400).map(function (row) {
      return '<tr data-index="' + row.index + '"><td style="padding:6px 8px">' + row.index + '</td><td style="padding:6px 8px">' + (row.identity == null ? '—' : row.identity) + '</td><td style="padding:6px 8px">' + (row.supported ? 'yes' : 'no') + '</td><td style="padding:6px 8px">' + row.fields.length + '</td></tr>';
    }).join('') || '<tr><td colspan="4" style="padding:8px">No rows.</td></tr>';
  }

  function showRow(index) {
    var key = byId('rosterTablesTable').value;
    var table = state.report.tables[key];
    var row = table.rows[index];
    if (!row) return;
    state.selected = { key: key, index: index, row: row };
    state.field = null;
    byId('rosterTablesSave').disabled = true;
    byId('rosterTablesDuplicate').disabled = !row.supported;
    var detail = byId('rosterTablesDetail');
    detail.textContent = '';
    var grid = document.createElement('table');
    grid.style.width = '100%';
    grid.style.borderCollapse = 'collapse';
    var head = document.createElement('tr');
    ['Field', 'Size', 'Value'].forEach(function (label) {
      var th = document.createElement('th');
      th.style.textAlign = 'left';
      th.style.padding = '5px 8px';
      th.textContent = label;
      head.appendChild(th);
    });
    grid.appendChild(head);
    row.fields.forEach(function (field) {
      var tr = document.createElement('tr');
      tr.style.cursor = 'pointer';
      tr.setAttribute('data-field', String(field.field));
      tr.setAttribute('data-width', String(field.size));
      [String(field.field), String(field.size), String(field.value)].forEach(function (value) {
        var td = document.createElement('td');
        td.style.padding = '5px 8px';
        td.textContent = value;
        tr.appendChild(td);
      });
      grid.appendChild(tr);
    });
    detail.appendChild(grid);
    if (!row.supported) say('Row ' + index + ' has no identity field; it can be inspected but not duplicated.', true);
  }

  function pickField(tr) {
    state.field = { field: Number(tr.getAttribute('data-field')), width: Number(tr.getAttribute('data-width')) };
    byId('rosterTablesField').value = 'f' + state.field.field + ' (' + state.field.width + ' B)';
    byId('rosterTablesSave').disabled = false;
    byId('rosterTablesValue').focus();
  }

  async function saveField() {
    if (!state.selected || !state.field) return say('Select a row and a field first.', true);
    var raw = String(byId('rosterTablesValue').value || '').trim();
    if (!raw) return say('Enter a new value.', true);
    var payload = { root: state.root, tableFile: state.selected.key, table: state.selected.row.table, field: state.field.field };
    if (/^f:/i.test(raw)) {
      if (state.field.width !== 4) return say('A float needs a 4-byte field.', true);
      payload.float = Number(raw.slice(2));
      if (!Number.isFinite(payload.float)) return say('Enter the float after f:, for example f:1.5.', true);
    } else if (/^0x[0-9a-f]+$/i.test(raw)) payload.value = parseInt(raw, 16);
    else if (/^[0-9]+$/.test(raw)) payload.value = parseInt(raw, 10);
    else return say('Enter a decimal, 0x hex, or f: float value.', true);
    try {
      var result = await api().writeField(payload);
      if (!result || result.canceled) return;
      if (!result.originalUnchanged || !result.readBackMatches) return say('The copy did not verify; do not use it.', true);
      say('Saved ' + result.output + ' · source unchanged · field re-read as ' + result.readBack.value + '.');
    } catch (error) { say(error.message, true); }
  }

  async function duplicateRow() {
    if (!state.selected) return say('Select a row first.', true);
    if (!state.selected.row.supported) return say('That row has no identity field; choose a supported row.', true);
    var newId = Number(byId('rosterTablesNewId').value);
    if (!Number.isInteger(newId) || newId < 1) return say('Enter a whole-number identity value.', true);
    var table = state.report.tables[state.selected.key];
    try {
      var result = await api().duplicateRow({ root: state.root, tableFile: state.selected.key, vectorOffset: table.vectorOffset, recordIndex: state.selected.index, newId: newId });
      if (!result || result.canceled) return;
      if (!result.originalUnchanged) return say('The duplicate did not verify; do not use the output.', true);
      say('Duplicated row ' + result.countBefore + ' -> ' + result.countAfter + ' into ' + result.output + '. Source unchanged.');
    } catch (error) { say(error.message, true); }
  }

  document.addEventListener('DOMContentLoaded', function () {
    byId('rosterTablesChooseRoot').addEventListener('click', chooseRoot);
    byId('rosterTablesLoad').addEventListener('click', load);
    byId('rosterTablesTable').addEventListener('change', function () { state.selected = null; state.field = null; render(); });
    byId('rosterTablesRows').addEventListener('click', function (event) {
      var tr = event.target.closest('tr[data-index]');
      if (tr) showRow(Number(tr.getAttribute('data-index')));
    });
    byId('rosterTablesDetail').addEventListener('click', function (event) {
      var tr = event.target.closest('tr[data-field]');
      if (tr) pickField(tr);
    });
    byId('rosterTablesSave').addEventListener('click', saveField);
    byId('rosterTablesDuplicate').addEventListener('click', duplicateRow);
  });
})();
