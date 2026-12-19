(function () {
  'use strict';
  var state = { positions: null, propsSet: null };
  var byId = function (id) { return document.getElementById(id); };
  function api() { return window.WWE2K26Desktop && window.WWE2K26Desktop.propsMatchEditor; }
  function message(text, error) { byId('pmMessage').textContent = text || ''; byId('pmMessage').classList.toggle('error-status', Boolean(error)); }
  function sync() { byId('pmSave').disabled = !(state.positions && state.propsSet); }
  function renderPositions(value) {
    state.positions = value;
    byId('pmPositionsMeta').textContent = 'File: ' + value.file + '\nIdentifier: ' + value.identifier + '\nBytes: ' + value.bytes + '\nMatch rows: ' + value.matchRows.length + '\nLabels: ' + value.reference.version;
    if (!value.matchRows.length) { byId('pmRows').textContent = 'No match rows found.'; sync(); return; }
    byId('pmRows').innerHTML = '<table class="pm-table"><thead><tr><th>Row</th><th>Numeric match ID</th><th>v116 reference option</th><th>PropsSet file in v116</th><th>Hash</th></tr></thead><tbody>' + value.matchRows.map(function (row) {
      return '<tr><td>' + row.rowIndex + '</td><td>' + row.matchId + '</td><td>' + (row.v116MatchOption || 'Unknown in v116 reference') + '</td><td>' + (row.v116PropsSetName || 'Unknown filename') + '</td><td><code>' + row.propsSetHash + '</code></td></tr>';
    }).join('') + '</tbody></table>';
    sync();
  }
  function fillReferenceOptions(options) {
    byId('pmReferenceMatch').innerHTML = '<option value="">Choose a v116 reference option…</option>' + options.map(function (option) {
      return '<option value="' + option.id + '">' + option.id + ' · ' + option.label + '</option>';
    }).join('');
  }
  document.addEventListener('DOMContentLoaded', function () {
    byId('pmOpenPositions').addEventListener('click', async function () {
      if (!api()) return message('Open this page in the AuroraForge desktop app.', true);
      try { var result = await api().choosePositions(); if (result && !result.canceled) { renderPositions(result.positions); fillReferenceOptions(result.positions.referenceMatchOptions || []); message('PropsPositions opened. v116 labels are reference hints; the numeric ID is what is written.'); } }
      catch (error) { message(error.message, true); }
    });
    byId('pmReferenceMatch').addEventListener('change', function () {
      if (byId('pmReferenceMatch').value) byId('pmMatchId').value = byId('pmReferenceMatch').value;
    });
    byId('pmOpenSet').addEventListener('click', async function () {
      if (!api()) return message('Open this page in the AuroraForge desktop app.', true);
      try {
        var result = await api().choosePropsSet();
        if (result && !result.canceled) {
          state.propsSet = result.propsSet;
          byId('pmSetMeta').textContent = 'File: ' + result.propsSet.file + '\nIdentifier: Prop\nBytes: ' + result.propsSet.bytes + '\nVirtual game path: ' + result.propsSet.virtualPath + '\nHash: ' + result.propsSet.hash + '\nSHA-256: ' + result.propsSet.sha256;
          message('PropsSet accepted by identifier and filename pattern.');
          sync();
        }
      } catch (error) { message(error.message, true); }
    });
    byId('pmSave').addEventListener('click', async function () {
      var rawId = byId('pmMatchId').value;
      if (!state.positions || !state.propsSet) return message('Choose both files first.', true);
      if (!/^\d+$/.test(rawId) || Number(rawId) > 255) return message('Enter a numeric match ID from 0 to 255.', true);
      if (!api()) return message('Open this page in the AuroraForge desktop app.', true);
      try {
        var result = await api().saveCopy({ sourceFile: state.positions.file, propsSetFile: state.propsSet.file, matchId: Number(rawId) });
        if (result && !result.canceled) { renderPositions(result.positions); message('Saved and reopened a separate copy: ' + result.positions.file + '\nSource SHA-256: ' + result.positions.sourceSha256 + '\nOutput SHA-256: ' + result.positions.outputSha256); }
      } catch (error) { message(error.message, true); }
    });

    var pmFieldListing = null;
    var pmFieldPick = null;

    function renderPmFieldRows() {
      var table = Number(byId('pmFieldTable').value) || 0;
      var rows = ((pmFieldListing && pmFieldListing.fields) || []).filter(function (row) { return row.table === table; }).slice(0, 300);
      byId('pmFieldRows').innerHTML = rows.length
        ? '<table class="pm-table"><thead><tr><th>Table</th><th>Field</th><th>Width</th><th>Value</th></tr></thead><tbody>' + rows.map(function (row) {
            var shown = row.structural ? 'reference (offset)' : String(row.value);
            return '<tr data-table="' + row.table + '" data-field="' + row.field + '" data-width="' + row.width + '" data-structural="' + (row.structural ? '1' : '0') + '"><td>' + row.table + '</td><td>' + row.field + '</td><td>' + row.width + '</td><td>' + shown + '</td></tr>';
          }).join('') + '</tbody></table>'
        : 'No addressable field at that table offset.';
      byId('pmFieldNote').textContent = rows.length ? rows.length + ' field(s) shown for table ' + table + '.' : 'No addressable field at that table offset.';
    }

    async function listPmFields() {
      if (!state.positions) return message('Open PropsPositions first.', true);
      try {
        pmFieldListing = await api().listFields({ file: state.positions.file });
        renderPmFieldRows();
      } catch (error) { message(error.message, true); }
    }

    function pickPmField(tr) {
      pmFieldPick = {
        table: Number(tr.getAttribute('data-table')),
        field: Number(tr.getAttribute('data-field')),
        width: Number(tr.getAttribute('data-width')),
        structural: tr.getAttribute('data-structural') === '1'
      };
      var slots = pmFieldPick.width > 4 && pmFieldPick.width % 4 === 0 ? pmFieldPick.width / 4 : 0;
      byId('pmFieldSlot').value = slots ? '0' : '';
      byId('pmFieldSlot').disabled = !slots;
      byId('pmFieldNote').textContent = pmFieldPick.structural
        ? 'Field ' + pmFieldPick.field + ' is a table or vector reference; the file stores an offset there, so it cannot be typed as data.'
        : 'Field ' + pmFieldPick.field + ' selected (' + pmFieldPick.width + ' bytes).';
    }

    async function savePmField() {
      if (!state.positions || !pmFieldPick) return message('Select a field row first.', true);
      var raw = String(byId('pmFieldValue').value || '').trim();
      if (!raw) return message('Enter a new value.', true);
      var width = pmFieldPick.width;
      if (!(width === 1 || width === 2 || width === 4 || width === 8 || (width > 4 && width % 4 === 0))) {
        return message('This record is ' + width + ' bytes and has no four-byte slot, so the editor cannot write it. Nothing was changed.', true);
      }
      var payload = { file: state.positions.file, table: pmFieldPick.table, field: pmFieldPick.field };
      var slots = width > 4 && width % 4 === 0 ? width / 4 : 0;
      if (slots) {
        var slot = Number(byId('pmFieldSlot').value);
        if (!Number.isInteger(slot) || slot < 0 || slot >= slots) return message('Slot must be 0 to ' + (slots - 1) + '.', true);
        payload.sub = slot;
      }
      if (/^f:/i.test(raw)) payload.float = Number(raw.slice(2));
      else if (width === 8 && !slots) payload.hash = raw;
      else if (/^0x[0-9a-f]{1,8}$/i.test(raw)) payload.value = parseInt(raw, 16);
      else if (/^[0-9]+$/.test(raw)) payload.value = parseInt(raw, 10);
      else return message('Enter a decimal, 0x hex, f: float, or a path hash.', true);
      try {
        var result = await api().writeField(payload);
        if (!result || result.canceled) return;
        if (!result.readBackMatches || !result.sourceUnchanged) return message('The copy did not verify; do not use it.', true);
        var shown = result.readBack && result.readBack.sub !== undefined ? 'slot ' + result.readBack.sub + ' = ' + result.readBack.value : 'field re-read as ' + result.readBack.value;
        renderPositions(result);
        message('Saved ' + result.file + ' · source unchanged · ' + shown + '.');
      } catch (error) { message(error.message, true); }
    }

    byId('pmFieldList').addEventListener('click', listPmFields);
    byId('pmFieldRows').addEventListener('click', function (event) {
      var tr = event.target && event.target.closest ? event.target.closest('tr') : null;
      if (tr && tr.getAttribute('data-table') !== null) pickPmField(tr);
    });
    byId('pmFieldSave').addEventListener('click', savePmField);
  });
})();
