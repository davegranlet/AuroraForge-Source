(function () {
  'use strict';
  var state = { file: null, data: null, deleted: new Set(), nextNewId: 0 };
  var byId = function (id) { return document.getElementById(id); };
  function api() { return window.WWE2K26Desktop && window.WWE2K26Desktop.profileTextEditor; }
  function message(text, error) { byId('profileMessage').textContent = text || ''; byId('profileMessage').classList.toggle('error-status', Boolean(error)); }
  function escapeHtml(value) { return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function render(data) {
    state.data = data; state.file = data.file;
    state.deleted = new Set(); state.nextNewId = 0;
    byId('profileMeta').textContent = 'File: ' + data.file + '\nFormat: ' + data.format + '\nRecords: ' + data.summary.records + '\nFields: ' + data.summary.fields + '\nWarnings: ' + data.summary.validation.warnings.length;
    var rows = [];
    data.records.forEach(function (record) {
      if (record.blank) return;
      record.fields.forEach(function (value, fieldIndex) {
        rows.push('<tr data-record-row="' + record.index + '"><td><input type="checkbox" class="placement-select" aria-label="Select record ' + record.index + '"></td><td>' + record.index + ' / ' + escapeHtml(record.recordType) + '</td><td>' + fieldIndex + '</td><td><input data-record="' + record.index + '" data-field="' + fieldIndex + '" value="' + escapeHtml(value) + '"></td></tr>');
      });
    });
    byId('profileRows').innerHTML = rows.length ? rows.join('') : '<tr><td colspan="4">No records to display.</td></tr>';
    var tools = byId('placementTools');
    if (tools) tools.hidden = data.format !== 'propsprofile';
    var contract = byId('placementContract');
    if (contract) contract.hidden = data.format !== 'propsprofile';
    byId('profileSave').disabled = false;
    renderPlacement(data.placement);
  }

  function renderPlacement(placement) {
    var panel = byId('profilePlacementPanel');
    var meta = byId('profilePlacementMeta');
    if (!placement) {
      if (panel) panel.hidden = true;
      window.dispatchEvent(new CustomEvent('aurora:profile-placement', { detail: null }));
      return;
    }
    if (panel) panel.hidden = false;
    var lines = [
      'Records: ' + placement.recordCount,
      'Placed (all eight fields numeric): ' + placement.placedCount,
      'Rejected (non-numeric or missing field): ' + placement.rejectedCount
    ];
    if (placement.placedCount) {
      lines.push('Bounds X: ' + placement.bounds.min[0] + ' .. ' + placement.bounds.max[0]);
      lines.push('Bounds Y: ' + placement.bounds.min[1] + ' .. ' + placement.bounds.max[1]);
      lines.push('Bounds Z: ' + placement.bounds.min[2] + ' .. ' + placement.bounds.max[2]);
    }
    if (placement.duplicatePropIds.length) lines.push('Duplicate prop ids: ' + placement.duplicatePropIds.map(function (row) { return row.propId + ' x' + row.count; }).join(', '));
    if (placement.stateCounts.length) lines.push('State values: ' + placement.stateCounts.map(function (row) { return row.state + ' x' + row.count; }).join(', '));
    var problems = placement.props.filter(function (prop) { return prop.issues.length; });
    if (problems.length) {
      lines.push('');
      lines.push('Records that could not be placed:');
      problems.slice(0, 12).forEach(function (prop) { lines.push('  record ' + prop.recordIndex + ': ' + prop.issues.join('; ')); });
      if (problems.length > 12) lines.push('  ... ' + (problems.length - 12) + ' more');
    }
    if (meta) meta.textContent = lines.join('\n');
    window.dispatchEvent(new CustomEvent('aurora:profile-placement', { detail: placement }));
  }
  document.addEventListener('DOMContentLoaded', function () {
    byId('profileGenerate').addEventListener('click', async function () {
      if (!api()) return message('Open this page in the AuroraForge desktop app.', true);
      try {
        var plan = JSON.parse(byId('profilePlan').value);
        if (!Array.isArray(plan)) throw new Error('The JSON plan must be an array of prop rows.');
        var result = await api().generatePropProfile({ plan: plan });
        if (result && !result.canceled) { render(result.profile); message('Generated and reopened ' + result.rows + ' prop placement row(s): ' + result.profile.file); }
      } catch (error) { message(error.message, true); }
    });
    byId('profileOpen').addEventListener('click', async function () {
      if (!api()) return message('Open this page in the AuroraForge desktop app.', true);
      try { var result = await api().chooseAndInspect(); if (result && !result.canceled) { render(result.profile); message('Profile loaded. Field labels remain numeric until their meaning is proven.'); } }
      catch (error) { message(error.message, true); }
    });
    byId('profileSave').addEventListener('click', async function () {
      try {
        var edits = Array.from(document.querySelectorAll('#profileRows input[data-record]')).filter(function (input) { return !input.closest('tr').dataset.new && !state.deleted.has(Number(input.dataset.record)); }).map(function (input) { return { recordIndex: Number(input.dataset.record), fieldIndex: Number(input.dataset.field), value: input.value }; });
        var newRows = Array.from(document.querySelectorAll('#profileRows tr[data-new="true"]'));
        var newIds = Array.from(new Set(newRows.map(function (row) { return row.dataset.new; })));
        var appendRecords = newIds.map(function (id) { return { fields: newRows.filter(function (row) { return row.dataset.new === id; }).map(function (row) { return row.querySelector('input[data-field]').value; }) }; });
        var result = await api().saveCopy({ sourceFile: state.file, edits: edits, deleteRecordIndexes: Array.from(state.deleted), appendRecords: appendRecords });
        if (result && !result.canceled) { render(result.profile); message('Saved separate copy: ' + result.profile.file); }
      } catch (error) { message(error.message, true); }
    });
    byId('placementAdd').addEventListener('click', function () {
      if (!state.data || state.data.format !== 'propsprofile') return;
      var id = 'new-' + state.nextNewId++;
      var fields = ['', '0', '0', '0', '0', '0', '0', '0'];
      var html = '';
      fields.forEach(function (value, fieldIndex) { html += '<tr class="profile-row-new" data-record-row="' + id + '" data-new="' + id + '"><td><input type="checkbox" class="placement-select" aria-label="Select new placement"></td><td>New placement</td><td>' + fieldIndex + '</td><td><input data-record="' + id + '" data-field="' + fieldIndex + '" value="' + value + '" aria-label="New placement field ' + fieldIndex + '"></td></tr>'; });
      byId('profileRows').insertAdjacentHTML('beforeend', html);
      message('New row added. Enter its prop ID and numeric values; field meanings follow the displayed interchange contract.');
    });
    byId('placementDelete').addEventListener('click', function () {
      var selected = Array.from(document.querySelectorAll('#profileRows .placement-select:checked'));
      if (!selected.length) return message('Select one or more placement rows first.', true);
      var rows = Array.from(new Set(selected.map(function (box) { return box.closest('tr').dataset.recordRow; })));
      rows.forEach(function (recordId) {
        var matching = Array.from(document.querySelectorAll('#profileRows tr[data-record-row]')).filter(function (row) { return row.dataset.recordRow === recordId; });
        if (recordId.indexOf('new-') === 0) matching.forEach(function (row) { row.remove(); });
        else { state.deleted.add(Number(recordId)); matching.forEach(function (row) { row.hidden = true; }); }
      });
      message('Selected rows will be omitted from the separate saved copy. The source file is unchanged.');
    });
    byId('placementLine').addEventListener('click', function () {
      var rows = Array.from(new Set(Array.from(document.querySelectorAll('#profileRows .placement-select:checked')).map(function (box) { return box.closest('tr').dataset.recordRow; }))).map(function (recordId) { return Array.from(document.querySelectorAll('#profileRows tr[data-record-row]')).find(function (row) { return row.dataset.recordRow === recordId; }); }).filter(function (row) { return row && !state.deleted.has(Number(row.dataset.recordRow)); });
      var axisField = Number(byId('placementAxis').value);
      var spacing = Number(byId('placementSpacing').value);
      if (rows.length < 2) return message('Select at least two placement rows to arrange a line.', true);
      if (!Number.isFinite(spacing)) return message('Enter a finite spacing value.', true);
      var coordinate = rows[0].querySelector('input[data-field="' + axisField + '"]');
      var start = coordinate ? Number(coordinate.value) : NaN;
      if (!Number.isFinite(start)) return message('The first selected row needs a numeric coordinate on the chosen axis.', true);
      rows.forEach(function (row, index) { var input = row.querySelector('input[data-field="' + axisField + '"]'); if (input) input.value = String(start + spacing * index); });
      message('Selected rows arranged along ' + byId('placementAxis').selectedOptions[0].text + ' using the file interchange coordinates.');
    });
  });
})();
