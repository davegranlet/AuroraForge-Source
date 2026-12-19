(function () {
  'use strict';
  var state = { file: null, document: null, deleted: new Set(), nextNewId: 0 };
  var byId = function (id) { return document.getElementById(id); };
  function api() { return window.WWE2K26Desktop && window.WWE2K26Desktop.propmapsEditor; }
  function escapeHtml(value) { return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function message(text, error) { byId('propMapMessage').textContent = text || ''; byId('propMapMessage').classList.toggle('error-status', Boolean(error)); }

  function syncButtons() {
    var hasDocument = Boolean(state.document);
    byId('propMapImport').disabled = !hasDocument;
    byId('propMapClone').disabled = !hasDocument || document.querySelectorAll('#propMapRecords input[data-select-record]:checked').length !== 1;
    byId('propMapDelete').disabled = !hasDocument || document.querySelectorAll('#propMapRecords input[data-select-record]:checked').length === 0;
    byId('propMapSave').disabled = !hasDocument;
  }

  function render(data) {
    state.file = data.file;
    state.document = data;
    state.deleted = new Set();
    state.nextNewId = 0;
    byId('propMapMeta').textContent = 'File: ' + data.file + '\nIdentifier: ' + data.identifier + '\nRecords: ' + data.count + '\nBytes: ' + data.bytes;
    if (!data.records.length) {
      byId('propMapRecords').innerHTML = '<div class="prop-empty">This valid prop map contains no records.</div>';
      syncButtons();
      return;
    }
    byId('propMapRecords').innerHTML = data.records.map(function (record) {
      if (record.nullRecord) return '<article class="prop-record" data-record-card="' + record.index + '"><div class="prop-record-head"><input type="checkbox" disabled aria-label="Null record ' + record.index + ' cannot be removed"><strong>Record ' + record.index + ' · null table slot</strong><span>Preserved in output.</span></div></article>';
      var idField = record.fields.find(function (field) { return field.index === 0; });
      var nameField = record.fields.find(function (field) { return field.index === 2; });
      var schema = data.schema || { names: [], types: [] };
      var fieldRows = schema.types.map(function (type, index) {
        var present = record.fields.find(function (field) { return field.index === index; });
        var val = present ? (present.value === null ? '' : String(present.value)) : '';
        var name = schema.names[index] || ('field ' + index);
        return '<tr' + (present ? '' : ' title="This record does not carry this field; type a value to add it."') + '><td>' + index
          + '</td><td><code>' + escapeHtml(name) + '</code></td><td><code>' + escapeHtml(type) + '</code></td><td><input data-record="' + record.index
          + '" data-field="' + index + '" data-absent="' + (present ? '0' : '1') + '" data-original="' + escapeHtml(val)
          + '" data-original-null="' + (present && present.value === null ? 'true' : 'false') + '" value="' + escapeHtml(val)
          + '" placeholder="' + (present ? '' : 'absent — leave blank to keep absent') + '" aria-label="Record ' + record.index + ' ' + escapeHtml(name) + '"></td></tr>';
      }).join('');
      return '<article class="prop-record" data-record-card="' + record.index + '"><div class="prop-record-head"><input type="checkbox" data-select-record="' + record.index + '" aria-label="Select record ' + record.index + '"><strong>Record ' + record.index + '</strong><span>Prop ID: ' + escapeHtml(idField ? idField.value : 'absent') + '</span><span>Name: ' + escapeHtml(nameField ? (nameField.value === null ? '(null)' : nameField.value) : '(absent)') + '</span></div><details><summary>Edit every field (empty absent fields stay absent)</summary><table class="prop-fields"><thead><tr><th>Index</th><th>Field</th><th>Type</th><th>Value</th></tr></thead><tbody>' + fieldRows + '</tbody></table></details></article>';
    }).join('');
    syncButtons();
  }

  function sourceFields(recordKey) {
    var record = state.document.records.find(function (item) { return String(item.index) === String(recordKey); });
    var fields = record.fields.map(function (field) { return Object.assign({}, field); });
    document.querySelectorAll('#propMapRecords input[data-record="' + recordKey + '"]').forEach(function (input) {
      var field = fields.find(function (entry) { return entry.index === Number(input.dataset.field); });
      if (field && input.value !== String(field.value === null ? '' : field.value)) field.value = input.value;
    });
    return fields;
  }

  document.addEventListener('DOMContentLoaded', function () {
    byId('propMapOpen').addEventListener('click', async function () {
      if (!api()) return message('Open this page in the AuroraForge desktop app.', true);
      try { var result = await api().chooseAndInspect(); if (result && !result.canceled) { render(result.map); message('Prop map loaded. Unknown values are shown and preserved without assigning guessed meanings.'); } }
      catch (error) { message(error.message, true); }
    });
    byId('propMapImport').addEventListener('click', async function () {
      if (!api() || !state.file) return message('Open a destination prop map first.', true);
      try {
        var result = await api().importArenaProps({ targetFile: state.file });
        if (result && !result.canceled) {
          render(result.map);
          var messageText = 'Imported ' + result.appendedCount + ' new prop record(s); skipped ' + result.duplicateCount + ' duplicate ID(s). Saved as a separate copy.';
          if (result.weaponWheel && result.weaponWheel.updates && result.weaponWheel.updates.length) {
            messageText += ' Weapon-wheel links: updated ' + result.weaponWheel.updatedCount + ', added ' + result.weaponWheel.appendedCount + '. One merged MatchCreatorTables.jsfb copy was saved at ' + result.weaponWheel.outputFile + '; include that single shared file in the mod workspace.';
          }
          message(messageText);
        }
      } catch (error) { message(error.message, true); }
    });
    byId('propMapRecords').addEventListener('change', function (event) {
      if (event.target.matches('[data-select-record]')) syncButtons();
    });
    byId('propMapClone').addEventListener('click', function () {
      var selected = Array.from(document.querySelectorAll('#propMapRecords input[data-select-record]:checked'));
      if (selected.length !== 1) return message('Select exactly one existing prop record to duplicate.', true);
      var recordKey = selected[0].dataset.selectRecord;
      if (recordKey.indexOf('new-') === 0) return message('Save the current draft copy before duplicating a new row.', true);
      var fields = sourceFields(recordKey);
      var idField = fields.find(function (field) { return field.index === 0; });
      if (!idField) return message('This record has no prop_id field to duplicate safely.', true);
      var nextId = window.prompt('Enter a new unsigned prop ID. Existing IDs are checked again when saving.', '');
      if (nextId === null) return;
      if (!/^\d+$/.test(nextId)) return message('Enter an unsigned numeric prop ID.', true);
      idField.value = nextId;
      var newId = 'new-' + state.nextNewId++;
      state.document.records.push({ index: newId, tableOffset: null, vtableOffset: null, vtableBytes: null, objectBytes: null, fields: fields, newRecord: true });
      render(state.document);
      var box = document.querySelector('[data-select-record="' + newId + '"]');
      if (box) box.checked = true;
      var card = document.querySelector('[data-record-card="' + newId + '"]');
      if (card) card.querySelector('details').open = true;
      syncButtons();
      message('A record copy is ready. Review its references and unknown fields before saving.');
    });
    byId('propMapDelete').addEventListener('click', function () {
      var selected = Array.from(document.querySelectorAll('#propMapRecords input[data-select-record]:checked')).map(function (input) { return input.dataset.selectRecord; });
      if (!selected.length) return message('Select one or more records to remove.', true);
      selected.forEach(function (id) {
        if (id.indexOf('new-') === 0) state.document.records = state.document.records.filter(function (record) { return String(record.index) !== id; });
        else state.deleted.add(Number(id));
      });
      render(state.document);
      state.deleted.forEach(function (index) { var card = document.querySelector('[data-record-card="' + index + '"]'); if (card) card.hidden = true; });
      message('Selected records will be omitted from the separate copy. The input file is unchanged.');
    });
    byId('propMapSave').addEventListener('click', async function () {
      if (!api() || !state.file) return message('Open a prop map first.', true);
      try {
        var edits = Array.from(document.querySelectorAll('#propMapRecords input[data-record]')).filter(function (input) {
          var unchangedNullString = input.dataset.originalNull === 'true' && input.value === '';
          return input.dataset.record.indexOf('new-') !== 0 && !state.deleted.has(Number(input.dataset.record)) && !unchangedNullString && input.value !== input.dataset.original;
        }).map(function (input) { return { recordIndex: Number(input.dataset.record), fieldIndex: Number(input.dataset.field), value: input.value }; });
        var appendRecords = state.document.records.filter(function (record) { return record.newRecord; }).map(function (record) { return { fields: record.fields }; });
        var result = await api().saveCopy({ sourceFile: state.file, edits: edits, deleteRecordIndexes: Array.from(state.deleted), appendRecords: appendRecords });
        if (result && !result.canceled) { render(result.map); message('Saved and reopened separate copy: ' + result.map.file); }
      } catch (error) { message(error.message, true); }
    });
  });
})();
