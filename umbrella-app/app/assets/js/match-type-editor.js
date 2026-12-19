(function () {
  'use strict';

  var state = { report: null, root: '', selected: null, edit: null };
  var TABLE_FILES = {
    gameType: 'Rules/GameTypeData.jsfb',
    tagRule: 'Rules/TagRuleData.jsfb',
    matchCreator: 'MatchCreator/MatchCreatorTables.jsfb'
  };

  function byId(id) { return document.getElementById(id); }
  function api() { return window.WWE2K26Desktop && window.WWE2K26Desktop.matchType; }
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }
  function number(value) { return typeof value === 'number' ? value.toLocaleString() : String(value == null ? '—' : value); }
  function setStatus(text, error) {
    var node = byId('mtStatus');
    node.textContent = text || '';
    node.classList.toggle('error-status', Boolean(error));
  }

  async function chooseRoot() {
    if (!api()) return setStatus('Open this page in the AuroraForge desktop app.', true);
    try {
      var result = await api().chooseRoot();
      if (!result || result.canceled) return;
      state.root = result.root;
      byId('mtRoot').textContent = state.root;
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
      byId('mtRoot').textContent = report.root;
      byId('mtExport').disabled = false;
      byId('mtDetail').classList.remove('open');
      byId('mtEditSave').disabled = true;
      byId('mtEditInfo').textContent = 'no field selected';
      state.edit = null;
      render();
      setStatus('Read ' + report.matchTypes.length + ' match-type rows from ' + report.root + '.');
    } catch (error) { setStatus(error.message, true); }
  }

  function render() {
    var report = state.report;
    if (!report) return;
    var named = report.matchTypes.filter(function (row) { return row.composition || row.rule; });
    byId('mtCount').textContent = number(report.matchTypes.length);
    byId('mtNamed').textContent = number(named.length);
    byId('mtCodec').textContent = report.sdbEncoding || '—';
    byId('mtSdbCount').textContent = number(report.sdbRecords);
    byId('mtSdb').textContent = report.sdbPath
      ? 'SDB: ' + report.sdbPath + (report.sdbFallback ? ' (bundled reference, not beside the tables)' : '')
      : 'No ENG.sdb was read; names show as raw ids.';
    var ids = report.matchTypes.map(function (row) { return row.id; }).filter(function (value) { return typeof value === 'number'; });
    byId('mtAppId').value = ids.length ? String(Math.max.apply(null, ids) + 1) : '157';
    byId('mtAppTemplate').value = String(Math.max(0, report.matchTypes.length - 1));
    renderRows();
  }

  function renderRows() {
    var report = state.report;
    if (!report) return;
    var filter = String(byId('mtFilter').value || '').toLowerCase();
    var rows = report.matchTypes.filter(function (row) {
      if (!filter) return true;
      return (row.index + ' ' + (row.id == null ? '' : row.id) + ' ' + row.composition + ' ' + row.rule).toLowerCase().indexOf(filter) !== -1;
    }).slice(0, 400);
    byId('mtRows').innerHTML = rows.map(function (row) {
      return '<tr data-index="' + row.index + '"' + (state.selected === row.index ? ' class="active"' : '') + '>' +
        '<td>' + row.index + '</td><td>' + (row.id == null ? '—' : row.id) + '</td>' +
        '<td>' + escapeHtml(row.composition || '—') + '</td><td>' + escapeHtml(row.rule || '—') + '</td>' +
        '<td>' + number(row.names.length) + '</td></tr>';
    }).join('') || '<tr><td colspan="5">No match type matches that filter.</td></tr>';
  }

  function showDetail(index) {
    var report = state.report;
    var row = report && report.matchTypes.filter(function (item) { return item.index === index; })[0];
    if (!row) return;
    state.selected = index;
    renderRows();
    byId('mtDetailTitle').textContent = 'Match type ' + (row.id == null ? '#' + index : '#' + index + ' · id ' + row.id) +
      ' — ' + (row.composition || 'unnamed') + ' / ' + (row.rule || 'unnamed');
    var body = byId('mtDetailBody');
    body.textContent = '';
    Object.keys(TABLE_FILES).forEach(function (key) {
      var table = row.rows[key];
      var heading = document.createElement('h3');
      heading.textContent = TABLE_FILES[key] + ' · row @' + (table.offset == null ? 'empty slot' : table.offset);
      body.appendChild(heading);
      var grid = document.createElement('table');
      var head = document.createElement('tr');
      ['Field', 'Size', 'Value', 'Name text'].forEach(function (label) {
        var th = document.createElement('th');
        th.textContent = label;
        head.appendChild(th);
      });
      grid.appendChild(head);
      table.fields.forEach(function (field) {
        var tr = document.createElement('tr');
        tr.setAttribute('data-key', key);
        tr.setAttribute('data-table', String(table.offset));
        tr.setAttribute('data-field', String(field.field));
        tr.setAttribute('data-width', String(field.size));
        tr.title = 'Click to edit this field into a copy';
        [String(field.field), String(field.size), String(field.value), field.text || ''].forEach(function (value) {
          var td = document.createElement('td');
          td.textContent = value;
          tr.appendChild(td);
        });
        grid.appendChild(tr);
      });
      body.appendChild(grid);
    });
    byId('mtDetail').classList.add('open');
  }

  function pickField(tr) {
    var key = tr.getAttribute('data-key');
    var table = Number(tr.getAttribute('data-table'));
    var field = Number(tr.getAttribute('data-field'));
    var width = Number(tr.getAttribute('data-width'));
    if (!TABLE_FILES[key] || !Number.isFinite(table) || table < 0) return setStatus('This row has no table to edit.', true);
    state.edit = { key: key, table: table, field: field, width: width };
    byId('mtEditTable').value = TABLE_FILES[key];
    byId('mtEditField').value = String(field);
    byId('mtEditWidth').value = String(width);
    byId('mtEditValue').value = '';
    byId('mtEditSave').disabled = false;
    byId('mtEditInfo').textContent = 'selected ' + TABLE_FILES[key] + ' · table @' + table + ' · field ' + field + ' · ' + width + ' B';
    byId('mtEditValue').focus();
  }

  async function saveField() {
    if (!api()) return setStatus('Open this page in the AuroraForge desktop app.', true);
    if (!state.edit) return setStatus('Click a field row first.', true);
    var raw = String(byId('mtEditValue').value || '').trim();
    if (!raw) return setStatus('Enter a new value.', true);
    var payload = { root: state.root, tableFile: TABLE_FILES[state.edit.key], table: state.edit.table, field: state.edit.field };
    if (/^f:/i.test(raw)) {
      if (state.edit.width !== 4) return setStatus('A float needs a 4-byte field.', true);
      payload.float = Number(raw.slice(2));
      if (!Number.isFinite(payload.float)) return setStatus('Enter the float after f:, for example f:1.5.', true);
    } else if (/^0x[0-9a-f]+$/i.test(raw)) {
      payload.value = parseInt(raw, 16);
    } else if (/^[0-9]+$/.test(raw)) {
      payload.value = parseInt(raw, 10);
    } else {
      return setStatus('Enter a decimal, 0x hex, or f: float value.', true);
    }
    if (payload.value !== undefined) {
      var max = state.edit.width === 1 ? 255 : state.edit.width === 2 ? 65535 : 4294967295;
      if (state.edit.width > 4) return setStatus('This first version edits 1-, 2- and 4-byte fields only.', true);
      if (payload.value < 0 || payload.value > max) return setStatus('Value must be between 0 and ' + max + ' for a ' + state.edit.width + '-byte field.', true);
    }
    try {
      var result = await api().writeField(payload);
      if (!result || result.canceled) return;
      if (!result.originalUnchanged || !result.readBackMatches) {
        return setStatus('The copy did not verify (source unchanged: ' + result.originalUnchanged + ', read-back: ' + result.readBackMatches + '). Do not use it.', true);
      }
      setStatus('Saved ' + result.output + ' · source unchanged · field re-read as ' + result.readBack.value + ' · SHA-256 ' + result.sha256Before + ' -> ' + result.sha256After + '.');
    } catch (error) { setStatus(error.message, true); }
  }

  function setAppendStatus(text, error) {
    var node = byId('mtAppendStatus');
    node.textContent = text || '';
    node.classList.toggle('error-status', Boolean(error));
  }

  async function appendMatchType() {
    if (!api()) return setAppendStatus('Open this page in the AuroraForge desktop app.', true);
    if (!state.report) return setAppendStatus('Load a match-type folder first.', true);
    var template = Number(byId('mtAppTemplate').value);
    var id = Number(byId('mtAppId').value);
    var composition = String(byId('mtAppComposition').value || '').trim();
    var rule = String(byId('mtAppRule').value || '').trim();
    if (!Number.isInteger(template) || template < 0 || template >= state.report.matchTypes.length) {
      return setAppendStatus('Template row must be between 0 and ' + (state.report.matchTypes.length - 1) + '.', true);
    }
    if (!Number.isInteger(id) || id < 1) return setAppendStatus('Enter a whole-number id for the new match type.', true);
    if (!composition) return setAppendStatus('Enter the composition name, for example ONE ON ONE.', true);
    if (!rule) return setAppendStatus('Enter the rule name, for example NORMAL.', true);
    var payload = { root: state.root, template: template, id: id, composition: composition, rule: rule };
    if (state.report.sdbEncoding === '2k26-offset-keyed' && state.report.sdbPath) payload.sdbPath = state.report.sdbPath;
    try {
      var result = await api().appendMatchType(payload);
      if (!result || result.canceled) return;
      if (!result.sourceUnchanged || !result.namesResolved) {
        return setAppendStatus('Created but verification failed: source unchanged ' + result.sourceUnchanged + ', names resolved ' + result.namesResolved + '. Do not use that folder.', true);
      }
      setAppendStatus('Created ' + result.added.composition + ' / ' + result.added.rule + ' as id ' + result.added.id + ' (' + result.rowsBefore + ' -> ' + result.rowsAfter + ' rows) in ' + result.outputDir + '. Loading the new folder…');
      state.root = result.outputDir;
      await load();
    } catch (error) { setAppendStatus(error.message, true); }
  }

  async function exportReport() {
    if (!api()) return setStatus('Open this page in the AuroraForge desktop app.', true);
    try {
      var result = await api().exportReport(state.root ? { root: state.root } : {});
      if (!result || result.canceled) return;
      setStatus('Report saved: ' + result.output + ' (' + number(result.matchTypes) + ' match types).');
    } catch (error) { setStatus(error.message, true); }
  }

  document.addEventListener('DOMContentLoaded', function () {
    byId('mtChooseRoot').addEventListener('click', chooseRoot);
    byId('mtLoad').addEventListener('click', load);
    byId('mtExport').addEventListener('click', exportReport);
    byId('mtFilter').addEventListener('input', renderRows);
    byId('mtRows').addEventListener('click', function (event) {
      var tr = event.target.closest('tr[data-index]');
      if (tr) showDetail(Number(tr.getAttribute('data-index')));
    });
    byId('mtDetailBody').addEventListener('click', function (event) {
      var tr = event.target.closest('tr[data-field]');
      if (tr) pickField(tr);
    });
    byId('mtEditSave').addEventListener('click', saveField);
    byId('mtAppend').addEventListener('click', appendMatchType);
    if (!api()) setStatus('Open this page in the AuroraForge desktop app to read match types.', true);
    else load();
  });
})();
