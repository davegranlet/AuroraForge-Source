(function () {
  'use strict';

  var state = { inspection: null, scan: null, compare: { a: '', b: '' }, sections: null };

  function byId(id) { return document.getElementById(id); }
  function api() { return window.WWE2K26Desktop && window.WWE2K26Desktop.jsfbEditor; }
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }
  function setMessage(text, error) {
    var node = byId('jsfbStatus');
    node.textContent = text || '';
    node.classList.toggle('error-status', Boolean(error));
  }
  function number(value) {
    return typeof value === 'number' ? value.toLocaleString() : String(value == null ? '—' : value);
  }

  function normalizePath(value) {
    return String(value || '').replace(/\\/g, '/').toLowerCase();
  }

  function findSection(filePath) {
    if (!state.sections) return null;
    var normalized = normalizePath(filePath);
    var best = null;
    (state.sections.tables || []).forEach(function (table) {
      var wanted = normalizePath(table.path);
      if (normalized.slice(-wanted.length) === wanted && (!best || wanted.length > normalizePath(best.table.path).length)) {
        var section = (state.sections.sections || []).filter(function (item) { return item.id === table.section; })[0] || null;
        best = { table: table, section: section };
      }
    });
    return best;
  }

  function renderSections() {
    var map = state.sections;
    if (!map) return;
    var filter = String(byId('jsfbSectionFilter').value || '').toLowerCase();
    var structural = (map.tables || []).filter(function (table) {
      return table.writer !== 'field' && table.writer !== 'refused';
    }).length;
    var cards = (map.sections || []).map(function (section) {
      var tables = (map.tables || []).filter(function (table) { return table.section === section.id; });
      var shown = tables.filter(function (table) {
        if (!filter) return true;
        return (table.path + ' ' + table.purpose + ' ' + section.title + ' ' + section.purpose).toLowerCase().indexOf(filter) !== -1;
      });
      if (filter && !shown.length) return '';
      var rows = shown.map(function (table) {
        var badge = (table.writer === 'field' || table.writer === 'refused') ? 'inspect' : 'writer';
        return '<li><code>' + escapeHtml(table.path) + '</code> · ' + escapeHtml(table.purpose) +
          ' <span class="jsfb-badge ' + badge + '">' + escapeHtml(table.writer) + '</span></li>';
      }).join('');
      return '<article class="jsfb-section"><h3>' + escapeHtml(section.title) + '</h3>' +
        '<div class="jsfb-actions"><span class="jsfb-badge ' + escapeHtml(section.coverage) + '">' + escapeHtml(section.coverage) + ' coverage</span>' +
        '<a class="ai-btn secondary" href="' + escapeHtml(section.editor.route) + '">' + escapeHtml(section.editor.title) + '</a></div>' +
        '<p class="jsfb-muted">' + escapeHtml(section.purpose) + '</p>' +
        '<ul class="jsfb-section-tables">' + rows + '</ul>' +
        '<p class="jsfb-muted"><b>Gap:</b> ' + escapeHtml(section.gap) + '</p></article>';
    }).filter(Boolean).join('');
    byId('jsfbSectionGrid').innerHTML = cards || '<p class="jsfb-muted">No table matches that filter.</p>';
    byId('jsfbSectionSummary').textContent = (map.tables || []).length + ' tables · ' + (map.sections || []).length +
      ' sections · ' + structural + ' with a structural writer';
  }

  async function loadSections() {
    try {
      var response = await fetch('data/jsfb-sections.json');
      if (!response.ok) throw new Error('HTTP ' + response.status);
      state.sections = await response.json();
      renderSections();
    } catch (error) {
      byId('jsfbSectionSummary').textContent = 'section map unavailable: ' + error.message;
    }
  }

  function scalarText(field) {
    var scalar = field.scalar || {};
    var parts = [];
    if (scalar.u8 !== undefined) parts.push('u8=' + scalar.u8);
    if (scalar.u16 !== undefined) parts.push('u16=' + scalar.u16);
    if (scalar.u32 !== undefined) parts.push('u32=' + scalar.u32);
    if (scalar.i32 !== undefined && scalar.i32 !== scalar.u32) parts.push('i32=' + scalar.i32);
    if (scalar.f32 !== undefined && Number.isFinite(scalar.f32)) parts.push('f32=' + scalar.f32.toFixed(4));
    if (scalar.u64 !== undefined) parts.push('u64=' + scalar.u64);
    if (scalar.error) parts.push(scalar.error);
    return parts.join(' · ') || '—';
  }

  function renderNode(node) {
    if (!node) return '';
    if (node.kind === 'truncated') return '<div class="jsfb-field">… tree limit reached</div>';
    if (node.kind !== 'table') return '';
    if (node.repeated) return '<div class="jsfb-field">↩ table @' + node.offset + ' (already shown)</div>';
    var html = '<details open><summary>table @' + node.offset + ' · vtable @' + node.vtableOffset + ' · object ' + node.objectBytes + ' B</summary>';
    for (var index = 0; index < node.fields.length; index += 1) {
      var field = node.fields[index];
      html += '<div class="jsfb-field"><b>f' + field.field + '</b> @' + field.offset + ' · ' + field.size + ' B · <code>' + escapeHtml(scalarText(field)) + '</code>';
      if (field.pointer) {
        if (field.pointer.kind === 'vector') {
          html += ' → <span>vector @' + field.pointer.offset + ' × ' + number(field.pointer.count) + '</span>';
          if (field.children) {
            for (var child = 0; child < field.children.length; child += 1) html += renderNode(field.children[child]);
          }
        } else if (field.pointer.kind === 'table') {
          html += ' → <span>table @' + field.pointer.offset + '</span>';
          if (field.child) html += renderNode(field.child);
        }
      }
      html += '</div>';
    }
    return html + '</details>';
  }

  function renderRecords(inspection) {
    var rows = inspection.records || [];
    byId('jsfbRecordsNote').textContent = rows.length
      ? 'Showing ' + rows.length.toLocaleString() + ' root-vector record(s)' + (inspection.truncated ? ', truncated at the inspection limit.' : '.')
      : 'No root vector records were resolved for this table.';
    byId('jsfbRecords').innerHTML = rows.map(function (record) {
      var preview = (record.fields || []).slice(0, 5).map(function (field) {
        return 'f' + field.field + '=' + scalarText(field);
      }).join(' · ');
      return '<tr><td>' + record.index + '</td><td>' + record.offset + '</td><td>' + record.vtableOffset + '</td><td>' + record.objectBytes + '</td><td>' + escapeHtml(preview) + '</td></tr>';
    }).join('');
    byId('jsfbRecordsPanel').hidden = false;
  }

  function renderInspection(inspection) {
    state.inspection = inspection;
    byId('jsfbInspectionPanel').hidden = false;
    byId('jsfbTreePanel').hidden = false;
    byId('jsfbExport').disabled = false;
    byId('jsfbFieldsLoad').disabled = false;
    byId('jsfbFieldsSave').disabled = true;
    byId('jsfbFieldList').hidden = true;
    state.fields = null;
    state.duplicate = null;
    byId('jsfbDupLoad').disabled = !structureApi();
    byId('jsfbDupRun').disabled = true;
    byId('jsfbDupStructRun').disabled = !structureApi();
    byId('jsfbDupVector').innerHTML = '';
    byId('jsfbDupRecord').innerHTML = '';
    byId('jsfbDupVector').disabled = true;
    byId('jsfbDupRecord').disabled = true;
    byId('jsfbDupReport').hidden = true;
    byId('jsfbDupInfo').textContent = 'no targets loaded';
    byId('jsfbSource').textContent = inspection.file;
    byId('jsfbSchemaName').textContent = inspection.schemaInfo.name;
    byId('jsfbSchemaPurpose').textContent = inspection.schemaInfo.purpose;
    byId('jsfbIdentifier').textContent = 'Identifier: ' + inspection.identifier + ' · SHA-256 ' + inspection.sha256;
    var sectionHit = findSection(inspection.file);
    var sectionInfo = byId('jsfbSectionInfo');
    if (sectionHit && sectionHit.section) {
      sectionInfo.hidden = false;
      sectionInfo.textContent = 'Section: ' + sectionHit.section.title + ' · owner: ' + sectionHit.section.editor.title +
        ' · writer: ' + sectionHit.table.writer + ' · gap: ' + sectionHit.section.gap;
    } else {
      sectionInfo.hidden = true;
      sectionInfo.textContent = '';
    }
    var badge = byId('jsfbSchemaBadge');
    var protectedFile = Boolean(inspection.schemaInfo.protected);
    badge.textContent = protectedFile ? 'Protected — read only' : (inspection.schemaInfo.status === 'writer' ? 'Writer available' : 'Read-only here');
    badge.className = 'jsfb-badge ' + (protectedFile ? 'unknown' : (inspection.schemaInfo.status === 'writer' ? 'writer' : 'inspect'));
    var action = byId('jsfbSchemaAction');
    if (!protectedFile && inspection.schemaInfo.route) {
      action.hidden = false;
      action.href = inspection.schemaInfo.route;
      action.textContent = inspection.schemaInfo.action || 'Open Dedicated Editor';
    } else {
      action.hidden = true;
      action.href = '#';
    }
    byId('jsfbBytes').textContent = number(inspection.bytes);
    byId('jsfbFields').textContent = number(inspection.rootTable.fieldCount);
    byId('jsfbRoot').textContent = number(inspection.rootOffset);
    byId('jsfbRecordCount').textContent = number(inspection.recordCount) + (inspection.truncated ? '+' : '');
    byId('jsfbSha').textContent = inspection.file;
    byId('jsfbTree').innerHTML = renderNode(inspection.tree);
    renderRecords(inspection);
    if (protectedFile) {
      setMessage('Protected entitlement/hide-control data. This editor is read-only and will not copy, patch, package, or load it.', true);
    } else {
      setMessage('Opened ' + inspection.identifier + ' table: ' + inspection.schemaInfo.name + '.', false);
    }
  }

  function renderScan(scan) {
    state.scan = scan;
    byId('jsfbScanPanel').hidden = false;
    byId('jsfbScanSummary').textContent = scan.total.toLocaleString() + ' JSFB file(s) across ' + scan.groups.length + ' top-level folder(s)' + (scan.truncated ? '; scan limit reached.' : '.');
    byId('jsfbGroups').innerHTML = scan.groups.map(function (group) {
      var counts = Object.keys(group.identifiers).sort().map(function (id) {
        return escapeHtml(id) + ' (' + group.identifiers[id] + ')';
      }).join(', ');
      var files = group.files.map(function (file) {
        return '<li><button type="button" data-jsfb-path="' + escapeHtml(file.relativePath) + '">' + escapeHtml(file.relativePath) + ' <span class="jsfb-muted">· ' + escapeHtml(file.identifier || '?') + ' · ' + number(file.bytes) + ' B</span></button></li>';
      }).join('');
      return '<article class="jsfb-group"><h3>' + escapeHtml(group.folder) + '</h3><small>' + group.count.toLocaleString() + ' file(s) · ' + counts + '</small><ul class="jsfb-file-list">' + files + '</ul></article>';
    }).join('');
    setMessage('Scanned ' + scan.root + '.', false);
  }

  async function openFile() {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    try {
      var result = await api().chooseFile();
      if (!result || result.canceled) return;
      renderInspection(result.inspection);
    } catch (error) { setMessage(error.message, true); }
  }

  async function scanFolder() {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    try {
      var result = await api().scanFolder();
      if (!result || result.canceled) return;
      renderScan(result.scan);
    } catch (error) { setMessage(error.message, true); }
  }

  async function openPath(relativePath) {
    if (!api() || !state.scan) return;
    var full = state.scan.root.replace(/[\\/]+$/, '') + '\\' + relativePath.replace(/\//g, '\\');
    try {
      var result = await api().openPath(full);
      renderInspection(result.inspection);
    } catch (error) { setMessage(error.message, true); }
  }

  async function exportStructure() {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    try {
      var result = await api().exportStructure();
      if (!result || result.canceled) return;
      setMessage('Structure report saved: ' + result.output, false);
    } catch (error) { setMessage(error.message, true); }
  }

  function compareValue(side) {
    if (!side) return '—';
    if (side.fields) return '[' + side.fields.join(', ') + ']';
    if (side.count !== undefined && side.count !== null) return 'count ' + side.count + (side.tableEntries !== undefined ? ' / ' + side.tableEntries + ' tables' : '');
    if (side.storageBytes === undefined) return '—';
    return side.storageBytes + (side.storageWidth ? ' (' + side.storageWidth + ' B)' : '');
  }

  function renderCompare(report) {
    state.compare = report;
    var summary = byId('jsfbCompareSummary');
    summary.hidden = false;
    var lines = [
      'base:    ' + report.a.file + '  (' + number(report.a.bytes) + ' B, ' + report.a.identifier + ', ' + report.a.tableCount + ' tables, ' + report.a.recordCount + ' records)',
      'changed: ' + report.b.file + '  (' + number(report.b.bytes) + ' B, ' + report.b.identifier + ', ' + report.b.tableCount + ' tables, ' + report.b.recordCount + ' records)',
      ''
    ];
    lines.push('identical bytes: ' + (report.summary.byteEqual ? 'yes' : 'no') + '   same identifier: ' + (report.summary.identifierEqual ? 'yes' : 'no') + '   bytes ' + (report.summary.bytesDelta >= 0 ? '+' : '') + report.summary.bytesDelta);
    lines.push('records: ' + report.summary.recordsSame + ' unchanged, ' + report.summary.recordsChanged + ' changed, ' + report.summary.recordsAdded + ' added, ' + report.summary.recordsRemoved + ' removed');
    lines.push('nested vector changes: ' + report.summary.nestedVectorChanges + '   table count delta: ' + report.summary.tableCountDelta);
    if (report.summary.stringsAdded.length) lines.push('strings only in changed: ' + report.summary.stringsAdded.join(', '));
    if (report.summary.stringsRemoved.length) lines.push('strings only in base: ' + report.summary.stringsRemoved.join(', '));
    if (report.summary.shapeDeltas.length) lines.push('table shape deltas: ' + report.summary.shapeDeltas.map(function (row) { return row.shape + ' ' + (row.delta >= 0 ? '+' : '') + row.delta; }).join(', '));
    if (report.truncated) lines.push('note: large table truncated to ' + number(report.a.recordCount) + ' records for display.');
    summary.textContent = lines.join('\n');
    var rows = [];
    report.changes.forEach(function (record) {
      record.changes.forEach(function (change) {
        rows.push('<tr><td>' + record.index + ' @ ' + record.tableOffset + '</td><td>' + escapeHtml(change.path + ' · ' + change.kind) + '</td><td>' + escapeHtml(compareValue(change.a)) + '</td><td>' + escapeHtml(compareValue(change.b)) + '</td></tr>');
      });
    });
    byId('jsfbCompareRows').innerHTML = rows.join('');
    byId('jsfbCompareChanges').hidden = rows.length === 0;
    byId('jsfbCompareExport').disabled = false;
    setMessage('Compared ' + report.a.recordCount + ' base records against ' + report.b.recordCount + ' changed records: ' + report.summary.recordsChanged + ' changed.', false);
  }

  async function chooseCompareSide(side) {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    try {
      var result = side === 'a' ? await api().chooseCompareA() : await api().chooseCompareB();
      if (!result || result.canceled) return;
      state.compare[side] = result.path;
      byId(side === 'a' ? 'jsfbCompareAInfo' : 'jsfbCompareBInfo').textContent = (side === 'a' ? 'base: ' : 'changed: ') + result.path;
      byId('jsfbCompareRun').disabled = !(state.compare.a && state.compare.b);
    } catch (error) { setMessage(error.message, true); }
  }

  async function runCompare() {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    try {
      var result = await api().compare({ a: state.compare.a, b: state.compare.b });
      if (!result || result.canceled) return;
      renderCompare(result);
    } catch (error) { setMessage(error.message, true); }
  }

  async function exportCompare() {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    try {
      var result = await api().exportCompare({ a: state.compare.a, b: state.compare.b });
      if (!result || result.canceled) return;
      setMessage('Comparison report saved: ' + result.output, false);
    } catch (error) { setMessage(error.message, true); }
  }

  async function loadFields() {
    if (!state.inspection) return;
    try {
      var result = await api().fields(state.inspection.file);
      state.fields = result.fields || [];
      byId('jsfbFieldsFilter').value = '';
      renderFields();
      byId('jsfbFieldsInfo').textContent = state.fields.length + ' field(s) addressable';
      byId('jsfbFieldsSave').disabled = false;
    } catch (error) { setMessage('Could not load fields: ' + error.message, true); }
  }

  function renderFields() {
    var filter = String(byId('jsfbFieldsFilter').value || '').toLowerCase();
    var rows = (state.fields || []).filter(function (row) {
      if (!filter) return true;
      return String(row.table).indexOf(filter) !== -1 || String(row.field).indexOf(filter) !== -1;
    }).slice(0, 400);
    byId('jsfbFieldRows').innerHTML = rows.map(function (row) {
      var current = row.kind === 'u32' && row.hex ? row.hex : row.value;
      return '<tr data-table="' + row.table + '" data-field="' + row.field + '" data-width="' + row.width + '">' +
        '<td>' + row.table + '</td><td>f' + row.field + '</td><td>' + row.width + ' B</td><td><code>' + escapeHtml(current) + '</code></td>' +
        '<td><input type="text" class="jsfb-field-input" placeholder="new value" style="width:100%"></td></tr>';
    }).join('');
    byId('jsfbFieldList').hidden = !rows.length;
    byId('jsfbFieldsInfo').textContent = rows.length + ' of ' + (state.fields || []).length + ' field(s) shown';
  }

  function collectPatches() {
    var inputs = document.querySelectorAll('#jsfbFieldRows tr');
    var patches = [];
    for (var index = 0; index < inputs.length; index += 1) {
      var row = inputs[index];
      var input = row.querySelector('.jsfb-field-input');
      var raw = input && input.value.trim();
      if (!raw) continue;
      var width = Number(row.getAttribute('data-width'));
      var patch = { table: Number(row.getAttribute('data-table')), field: Number(row.getAttribute('data-field')) };
      if (width >= 8) {
        patch.value = /^[0-9a-f]{16}$/i.test(raw) ? raw.toLowerCase() : undefined;
        if (!patch.value) patch.hash = raw;
      } else if (/^0x[0-9a-f]+$/i.test(raw)) {
        patch.value = parseInt(raw, 16);
      } else if (/^[0-9]+$/.test(raw)) {
        patch.value = parseInt(raw, 10);
      } else if (width === 4 && /^-?[0-9]*\.[0-9]+$/.test(raw)) {
        patch.float = Number(raw);
        patch.value = 0;
      } else {
        throw new Error('Field ' + patch.field + ': enter a number or 0x hex value.');
      }
      patches.push(patch);
    }
    return patches;
  }

  async function saveFields() {
    if (!state.inspection) return;
    var patches;
    try { patches = collectPatches(); }
    catch (error) { return setMessage(error.message, true); }
    if (!patches.length) return setMessage('Change at least one field before saving.', true);
    try {
      var result = await api().writeFields({ file: state.inspection.file, patches: patches });
      if (!result || result.canceled) return;
      setMessage('Saved ' + patches.length + ' field change(s) to ' + result.output + '. SHA-256 ' + result.sha256Before + ' -> ' + result.sha256After + '.');
    } catch (error) { setMessage('Could not save the edited copy: ' + error.message, true); }
  }

  function structureApi() {
    return window.WWE2K26Desktop && window.WWE2K26Desktop.jsfbStructure;
  }

  function renderDuplicateVectors(targets) {
    state.duplicate = targets;
    var select = byId('jsfbDupVector');
    var vectors = (targets && targets.vectors) || [];
    select.innerHTML = vectors.map(function (vector, index) {
      return '<option value="' + index + '">vector @' + vector.vectorOffset + ' · ' + number(vector.count) + ' row(s) · table @' + vector.ownerTable + ' f' + vector.field + '</option>';
    }).join('');
    select.disabled = !vectors.length;
    byId('jsfbDupRecord').disabled = !vectors.length;
    byId('jsfbDupRun').disabled = !vectors.length;
    byId('jsfbDupLoad').disabled = false;
    renderDuplicateRecords();
    if (!vectors.length) {
      byId('jsfbDupInfo').textContent = targets && targets.truncated
        ? 'no record vector found within the reachable levels; supply an offset'
        : 'no record vectors found';
      return;
    }
    var note = targets.vectors.length + ' vector(s) found';
    if (targets.truncated) note += '; deeper levels were not scanned';
    byId('jsfbDupInfo').textContent = note;
  }

  function renderDuplicateRecords() {
    var targets = state.duplicate;
    var vectorSelect = byId('jsfbDupVector');
    var recordSelect = byId('jsfbDupRecord');
    var vector = targets && targets.vectors[Number(vectorSelect.value || 0)];
    if (!vector) {
      recordSelect.innerHTML = '';
      recordSelect.disabled = true;
      byId('jsfbDupRun').disabled = true;
      return;
    }
    recordSelect.innerHTML = (vector.records || []).map(function (record) {
      var identity = record.idField ? 'f' + record.idField.field + '=' + record.idField.value + ' (' + record.idField.width + ' B)' : 'no f0';
      var offset = record.offset === null ? 'null slot' : '@' + record.offset;
      return '<option value="' + record.index + '">#' + record.index + ' · ' + offset + ' · ' + escapeHtml(identity) + '</option>';
    }).join('');
    recordSelect.disabled = !(vector.records || []).length;
    byId('jsfbDupRun').disabled = false;
    byId('jsfbDupStructRun').disabled = false;
    var last = vector.records && vector.records.length ? vector.records[vector.records.length - 1] : null;
    if (last) recordSelect.value = String(last.index);
    updateDuplicateInfo();
  }

  function updateDuplicateInfo() {
    var targets = state.duplicate;
    var vector = targets && targets.vectors[Number(byId('jsfbDupVector').value || 0)];
    var record = vector && vector.records[Number(byId('jsfbDupRecord').value || 0)];
    if (!record) { byId('jsfbDupInfo').textContent = 'no record selected'; return; }
    var identity = record.idField ? 'f' + record.idField.field + ' width ' + record.idField.width + ', current ' + record.idField.value : 'no identity field 0';
    byId('jsfbDupInfo').textContent = 'record #' + record.index + ' @' + record.offset + ' · ' + identity;
  }

  async function loadDuplicateTargets() {
    if (!state.inspection || !structureApi()) {
      return setMessage('Open this page in the AuroraForge desktop app and open a JSFB file first.', true);
    }
    try {
      var result = await structureApi().targets({ file: state.inspection.file });
      if (!result || result.ok === false) return;
      renderDuplicateVectors(result.targets);
      setMessage('Loaded ' + result.targets.vectorCount + ' duplicate target vector(s).', false);
    } catch (error) { setMessage('Could not list duplicate targets: ' + error.message, true); }
  }

  async function runDuplicateRecord() {
    if (!state.inspection || !structureApi()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    var vector = state.duplicate && state.duplicate.vectors[Number(byId('jsfbDupVector').value || 0)];
    if (!vector) return setMessage('Load duplicate targets and pick a vector first.', true);
    var newId = byId('jsfbDupNewId').value.trim();
    if (!newId) return setMessage('Enter the new identity value.', true);
    var payload = {
      file: state.inspection.file,
      vectorOffset: vector.vectorOffset,
      idField: byId('jsfbDupIdField').value.trim() || '0',
      newId: newId
    };
    var offsetText = byId('jsfbDupOffset').value.trim();
    if (offsetText) payload.recordOffset = offsetText;
    else payload.recordIndex = Number(byId('jsfbDupRecord').value || 0);
    try {
      var result = await structureApi().duplicateRecord(payload);
      if (!result || result.canceled) return;
      if (result.ok === false) return;
      renderDuplicateReport(result);
      setMessage('Duplicated record into ' + result.output + '.', false);
    } catch (error) { setMessage('Could not duplicate the record: ' + error.message, true); }
  }

  async function runDuplicateStruct() {
    if (!state.inspection || !structureApi()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    var offset = byId('jsfbDupStructOffset').value.trim();
    var value = byId('jsfbDupStructValue').value.trim();
    if (!offset || !value) return setMessage('Enter a value offset and a new identity value for the struct entry.', true);
    var payload = { file: state.inspection.file, valueOffset: offset, newValue: value };
    var size = byId('jsfbDupStructSize').value.trim();
    if (size) payload.structSize = size;
    try {
      var result = await structureApi().duplicateStruct(payload);
      if (!result || result.canceled) return;
      if (result.ok === false) return;
      renderDuplicateReport(result);
      setMessage('Duplicated struct entry into ' + result.output + '.', false);
    } catch (error) { setMessage('Could not duplicate the struct entry: ' + error.message, true); }
  }

  function renderDuplicateReport(report) {
    var lines = [
      'kind:        ' + report.kind,
      'input:       ' + report.input,
      'output:      ' + report.output,
      'bytes:       ' + number(report.bytesBefore) + ' -> ' + number(report.bytesAfter) + ' (' + (report.bytesDelta >= 0 ? '+' : '') + report.bytesDelta + ')',
      'sha256:      ' + report.sha256Before,
      '        ->   ' + report.sha256After
    ];
    if (report.kind === 'table') {
      lines.push('vector:      @' + report.vector.offset + ' (owner table @' + report.vector.ownerTable + ', field f' + report.vector.field + ')');
      lines.push('rows:        ' + number(report.countBefore) + ' -> ' + number(report.countAfter));
      lines.push('template:    record #' + report.template.index + ' @' + report.template.offset + ' (' + report.template.objectBytes + ' B)');
      lines.push('appended:    record #' + report.appended.index + ' @' + report.appended.offset + ' (' + report.appended.objectBytes + ' B)');
      lines.push('identity:    f' + report.appended.identity.field + ' width ' + report.appended.identity.width + ' = ' + report.appended.identity.value + ' (was ' + report.template.idField.value + ')');
      lines.push('shared:      ' + report.sharedChildTargets.length + ' child target(s) reused' + (report.sharedChildTargets.length ? ': ' + report.sharedChildTargets.map(function (target) { return 'f' + target.field + ' ' + target.kind + ' @' + target.targetBefore; }).join(', ') : ''));
    } else {
      lines.push('array:       @' + report.vector.arrayStart + ' · struct ' + report.vector.structSize + ' B · ' + number(report.countBefore) + ' -> ' + number(report.countAfter) + ' entries');
      lines.push('appended:    entry #' + report.appended.index + ' @' + report.appended.offset + ' · field +' + report.appended.fieldOffset + ' = ' + report.appended.value);
    }
    var verification = report.verification || {};
    lines.push('verified:    re-read yes · count delta ' + verification.countDelta
      + ' · existing identical ' + number(verification.existingRowsIdentical !== undefined ? verification.existingRowsIdentical : verification.previousEntriesIdentical)
      + ' · references ' + number(verification.referencesVerified !== undefined ? verification.referencesVerified : verification.referencesShifted)
      + ' · tables ' + number(verification.tablesBefore) + ' -> ' + number(verification.tablesAfter));
    if (report.warnings && report.warnings.length) {
      lines.push('');
      report.warnings.forEach(function (warning) { lines.push('note: ' + warning); });
    }
    var node = byId('jsfbDupReport');
    node.textContent = lines.join('\n');
    node.hidden = false;
  }

  document.addEventListener('DOMContentLoaded', function () {
    byId('jsfbSectionFilter').addEventListener('input', renderSections);
    loadSections();
    byId('jsfbOpen').addEventListener('click', openFile);
    byId('jsfbScan').addEventListener('click', scanFolder);
    byId('jsfbExport').addEventListener('click', exportStructure);
    byId('jsfbFieldsLoad').addEventListener('click', loadFields);
    byId('jsfbFieldsSave').addEventListener('click', saveFields);
    byId('jsfbFieldsFilter').addEventListener('input', renderFields);
    byId('jsfbDupLoad').addEventListener('click', loadDuplicateTargets);
    byId('jsfbDupVector').addEventListener('change', renderDuplicateRecords);
    byId('jsfbDupRecord').addEventListener('change', updateDuplicateInfo);
    byId('jsfbDupRun').addEventListener('click', runDuplicateRecord);
    byId('jsfbDupStructRun').addEventListener('click', runDuplicateStruct);
    byId('jsfbCompareA').addEventListener('click', function () { chooseCompareSide('a'); });
    byId('jsfbCompareB').addEventListener('click', function () { chooseCompareSide('b'); });
    byId('jsfbCompareRun').addEventListener('click', runCompare);
    byId('jsfbCompareExport').addEventListener('click', exportCompare);
    byId('jsfbGroups').addEventListener('click', function (event) {
      var button = event.target.closest('button[data-jsfb-path]');
      if (!button) return;
      openPath(button.getAttribute('data-jsfb-path'));
    });
    if (!api()) setMessage('Open this page in the AuroraForge desktop app to read JSFB tables.', true);
  });
})();
