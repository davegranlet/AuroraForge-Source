(function () {
  'use strict';

  var TABLE_FILES = {
    registry: 'Cutscene/CutsceneNoRegistry.jsfb',
    cast: 'Cutscene/ListData/CutsceneCastData.jsfb',
    fallback: 'Cutscene/ListData/CutsceneFallbackData.jsfb'
  };
  var state = { report: null, root: '', selected: null };

  function byId(id) { return document.getElementById(id); }
  function api() { return window.WWE2K26Desktop && window.WWE2K26Desktop.cutscene; }
  function esc(value) {
    return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function setStatus(text, error) {
    var node = byId('ctStatus');
    node.textContent = text || '';
    node.classList.toggle('error-status', Boolean(error));
  }

  async function chooseRoot() {
    if (!api()) return setStatus('Open this page in the AuroraForge desktop app.', true);
    try {
      var result = await api().chooseRoot();
      if (!result || result.canceled) return;
      state.root = result.root;
      byId('ctRoot').textContent = state.root;
      await load();
    } catch (error) { setStatus(error.message, true); }
  }

  async function load() {
    if (!api()) return setStatus('Open this page in the AuroraForge desktop app.', true);
    try {
      var report = await api().inspect(state.root ? { root: state.root } : {});
      state.report = report;
      state.root = report.root;
      state.selected = null;
      byId('ctRoot').textContent = report.root;
      byId('ctDetail').classList.remove('open');
      render();
      setStatus('Read ' + report.tables.registry.count + ' registry rows.');
    } catch (error) { setStatus(error.message, true); }
  }

  function render() {
    var report = state.report;
    if (!report) return;
    byId('ctRegistryCount').textContent = report.tables.registry.count;
    byId('ctCastCount').textContent = report.tables.cast.present ? report.tables.cast.count : '—';
    byId('ctFallbackCount').textContent = report.tables.fallback.present ? report.tables.fallback.count : '—';
    byId('ctCodec').textContent = report.sdbEncoding || '—';
    byId('ctSdb').textContent = report.sdbPath ? 'SDB: ' + report.sdbPath : 'No ENG.sdb was read.';
    var first = report.tables.registry.rows[0];
    if (first) {
      byId('ctAppTemplate').value = String(first.id);
      byId('ctAppName').value = String(first.nameId);
    }
    var maxId = report.tables.registry.rows.reduce(function (max, row) { return Math.max(max, typeof row.id === 'number' ? row.id : 0); }, 0);
    byId('ctAppId').value = String(maxId + 1);
    renderRegistry();
    renderList();
  }

  function renderRegistry() {
    var report = state.report;
    var filter = String(byId('ctRegistryFilter').value || '').toLowerCase();
    var rows = report.tables.registry.rows.filter(function (row) {
      return !filter || (row.index + ' ' + row.id + ' ' + row.name).toLowerCase().indexOf(filter) !== -1;
    }).slice(0, 400);
    byId('ctRegistryRows').innerHTML = rows.map(function (row) {
      return '<tr data-key="registry" data-index="' + row.index + '"><td>' + row.index + '</td><td>' + row.id + '</td><td>' + row.nameId + '</td><td>' + esc(row.name) + '</td></tr>';
    }).join('') || '<tr><td colspan="4">No row matches that filter.</td></tr>';
  }

  function renderList() {
    var report = state.report;
    var key = byId('ctListTable').value;
    var table = report.tables[key];
    if (!table || !table.present) {
      byId('ctListRows').innerHTML = '<tr><td colspan="3">This list table is not present in the chosen folder.</td></tr>';
      byId('ctDuplicate').disabled = true;
      return;
    }
    var filter = String(byId('ctListFilter').value || '').toLowerCase();
    var rows = table.rows.filter(function (row) {
      return !filter || (row.index + ' ' + row.nameId + ' ' + row.name).toLowerCase().indexOf(filter) !== -1;
    }).slice(0, 400);
    byId('ctListRows').innerHTML = rows.map(function (row) {
      return '<tr data-key="' + key + '" data-index="' + row.index + '"><td>' + row.index + '</td><td>' + row.nameId + '</td><td>' + esc(row.name) + '</td></tr>';
    }).join('') || '<tr><td colspan="3">No row matches that filter.</td></tr>';
    byId('ctDuplicate').disabled = !state.selected || state.selected.key !== key;
  }

  function showRow(key, index) {
    var table = state.report.tables[key];
    var row = table && table.rows[index];
    if (!row || row.table == null) return;
    state.selected = { key: key, index: index, row: row };
    byId('ctDetailTitle').textContent = (key === 'registry' ? 'Registry row ' + row.id : table.file + ' row ' + index) + (row.name ? ' — ' + row.name : '');
    var body = byId('ctDetailBody');
    body.textContent = '';
    var grid = document.createElement('table');
    var head = document.createElement('tr');
    ['Field', 'Size', 'Value'].forEach(function (label) {
      var th = document.createElement('th');
      th.textContent = label;
      head.appendChild(th);
    });
    grid.appendChild(head);
    row.fields.forEach(function (field) {
      var tr = document.createElement('tr');
      tr.setAttribute('data-table', String(row.table));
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
    body.appendChild(grid);
    byId('ctDetail').classList.add('open');
    byId('ctEditSave').disabled = true;
    byId('ctEditValue').value = '';
    if (key === 'registry') {
      byId('ctAppTemplate').value = String(row.id);
      byId('ctAppName').value = String(row.nameId);
    }
    byId('ctDuplicate').disabled = key === 'registry';
    renderList();
  }

  function pickField(tr) {
    var table = Number(tr.getAttribute('data-table'));
    var field = Number(tr.getAttribute('data-field'));
    var width = Number(tr.getAttribute('data-width'));
    if (tr.getAttribute('data-structural') === '1') {
      state.selected.field = null;
      byId('ctEditSave').disabled = true;
      return setStatus('Field ' + field + ' is a table or vector reference: the file stores an offset there, so it cannot be typed as data. Pick a data field.', true);
    }
    state.selected.field = { table: table, field: field, width: width };
    byId('ctEditTable').value = TABLE_FILES[state.selected.key];
    byId('ctEditField').value = String(field);
    byId('ctEditWidth').value = String(width);
    // Records wider than four bytes are runs of four-byte slots: say which slot is being edited
    // instead of pretending the whole record is one number.
    var slots = width > 4 && width % 4 === 0 ? width / 4 : 0;
    byId('ctEditSlot').value = slots ? '0' : '';
    byId('ctEditSlot').disabled = !slots;
    byId('ctEditSlot').placeholder = slots ? '0-' + (slots - 1) : 'n/a';
    byId('ctEditSave').disabled = false;
    byId('ctEditValue').focus();
  }

  async function saveField() {
    if (!state.selected || !state.selected.field) return setStatus('Click a field row first.', true);
    var raw = String(byId('ctEditValue').value || '').trim();
    if (!raw) return setStatus('Enter a new value.', true);
    var width = Number(state.selected.field.width);
    if (!(width === 1 || width === 2 || width === 4 || width === 8 || (width > 4 && width % 4 === 0))) {
      return setStatus('This record is ' + width + ' bytes and has no four-byte slot, so the editor cannot write it. Nothing was changed.', true);
    }
    var payload = { root: state.root, tableFile: TABLE_FILES[state.selected.key], table: state.selected.field.table, field: state.selected.field.field };
    var slots = width > 4 && width % 4 === 0 ? width / 4 : 0;
    if (slots) {
      var slotRaw = String(byId('ctEditSlot').value || '').trim();
      if (!/^[0-9]+$/.test(slotRaw)) return setStatus('This record is ' + slots + ' four-byte slots; enter the slot to change (0 to ' + (slots - 1) + ').', true);
      payload.sub = parseInt(slotRaw, 10);
      if (payload.sub > slots - 1) return setStatus('Slot must be between 0 and ' + (slots - 1) + '.', true);
    }
    if (/^f:/i.test(raw)) {
      if (width !== 4 && !slots) return setStatus('A float needs a 4-byte field or a slot of a wider record.', true);
      payload.float = Number(raw.slice(2));
      if (!Number.isFinite(payload.float)) return setStatus('Enter the float after f:, for example f:1.5.', true);
    } else if (width === 8 && !slots) {
      // An 8-byte field is a 64-bit path id; a hash string is the only honest input.
      payload.hash = raw;
    } else if (/^0x[0-9a-f]{1,8}$/i.test(raw) && !slots) {
      payload.value = parseInt(raw, 16);
    } else if (/^[0-9]+$/.test(raw)) {
      payload.value = parseInt(raw, 10);
      if (payload.value < 0 || payload.value > 4294967295) return setStatus('Value must be between 0 and 4294967295.', true);
    } else if (slots) {
      return setStatus('Enter a decimal number or f: float for the slot.', true);
    } else {
      return setStatus('This record is ' + width + ' bytes and has no four-byte slot; the editor cannot write it. Use an 8-byte hash for 64-bit ids.', true);
    }
    try {
      var result = await api().writeField(payload);
      if (!result || result.canceled) return;
      if (!result.originalUnchanged || !result.readBackMatches) return setStatus('The copy did not verify (source unchanged ' + result.originalUnchanged + ', read-back ' + result.readBackMatches + ').', true);
      var shown = result.readBack && result.readBack.slot !== undefined ? 'slot ' + result.readBack.sub + ' = ' + result.readBack.value : 'field re-read as ' + result.readBack.value;
      setStatus('Saved ' + result.output + ' · source unchanged · ' + shown + '.');
    } catch (error) { setStatus(error.message, true); }
  }

  async function appendRegistry() {
    var templateId = Number(byId('ctAppTemplate').value);
    var newId = Number(byId('ctAppId').value);
    var nameId = Number(byId('ctAppName').value);
    if (!Number.isInteger(templateId) || !Number.isInteger(newId) || !Number.isInteger(nameId)) return setStatus('Enter whole-number template, new id and name id values.', true);
    try {
      var result = await api().appendRegistry({ root: state.root, templateId: templateId, newId: newId, nameId: nameId });
      if (!result || result.canceled) return;
      if (!result.verified || !result.originalUnchanged) return setStatus('The append did not verify; do not use the output.', true);
      setStatus('Appended cutscene ' + result.newId + ' (' + result.countBefore + ' -> ' + result.countAfter + ') to ' + result.output + '. Source unchanged.');
    } catch (error) { setStatus(error.message, true); }
  }

  async function duplicateRow() {
    if (!state.selected || state.selected.key === 'registry') return setStatus('Select a cast or fallback row first.', true);
    var newId = Number(byId('ctDupId').value);
    if (!Number.isInteger(newId) || newId < 1) return setStatus('Enter a whole-number identity value.', true);
    var table = state.report.tables[state.selected.key];
    try {
      var result = await api().duplicateRow({ root: state.root, tableFile: TABLE_FILES[state.selected.key], vectorOffset: table.vectorOffset, recordIndex: state.selected.row.index, newId: newId });
      if (!result || result.canceled) return;
      if (!result.originalUnchanged) return setStatus('The duplicate did not verify; do not use the output.', true);
      setStatus('Duplicated row ' + result.countBefore + ' -> ' + result.countAfter + ' into ' + result.output + '. Source unchanged.');
    } catch (error) { setStatus(error.message, true); }
  }

  document.addEventListener('DOMContentLoaded', function () {
    byId('ctChooseRoot').addEventListener('click', chooseRoot);
    byId('ctLoad').addEventListener('click', load);
    byId('ctRegistryFilter').addEventListener('input', renderRegistry);
    byId('ctListFilter').addEventListener('input', renderList);
    byId('ctListTable').addEventListener('change', function () { state.selected = null; renderList(); });
    byId('ctRegistryRows').addEventListener('click', function (event) {
      var tr = event.target.closest('tr[data-index]');
      if (tr) showRow('registry', Number(tr.getAttribute('data-index')));
    });
    byId('ctListRows').addEventListener('click', function (event) {
      var tr = event.target.closest('tr[data-index]');
      if (tr) showRow(tr.getAttribute('data-key'), Number(tr.getAttribute('data-index')));
    });
    byId('ctDetailBody').addEventListener('click', function (event) {
      var tr = event.target.closest('tr[data-field]');
      if (tr) pickField(tr);
    });
    byId('ctEditSave').addEventListener('click', saveField);
    byId('ctAppend').addEventListener('click', appendRegistry);
    byId('ctDuplicate').addEventListener('click', duplicateRow);
    if (!api()) setStatus('Open this page in the AuroraForge desktop app to read cutscenes.', true);
    else load();
  });
})();
