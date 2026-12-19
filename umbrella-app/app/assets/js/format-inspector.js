(function () {
  'use strict';
  var state = { file: null, inspection: null };
  var byId = function (id) { return document.getElementById(id); };
  function api() { return window.WWE2K26Desktop && window.WWE2K26Desktop.formatInspector; }
  function message(text, error) {
    var node = byId('fiMessage');
    if (!node) return;
    node.textContent = text || '';
    node.classList.toggle('error-status', Boolean(error));
  }
  function number(value) {
    if (value === null || value === undefined) return '—';
    return Number(value).toLocaleString();
  }
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  function renderCapabilities(caps) {
    var box = byId('fiFormats');
    if (!box || !caps) return;
    box.innerHTML = caps.formats.map(function (entry) {
      return '<span class="fi-chip" title="' + escapeHtml(entry.reader) + '">' + escapeHtml(entry.format) + '</span>';
    }).join('');
  }

  // Summaries stay small and factual: counts and identifiers, never inferred labels.
  function summarize(inspection) {
    var report = inspection.report;
    if (!report) return 'No proven reader exists for this format yet.\n\n' + (inspection.notes || []).join('\n');
    var lines = [];
    if (report.schema === 'aurora-forge-inst/v1') {
      lines.push('Chunks: ' + report.chunks.map(function (chunk) { return chunk.id + ' (' + number(chunk.size) + ' B)'; }).join(', '));
      lines.push('Strings: ' + number(report.stringCount));
      if (report.groups) {
        lines.push('Group entries: ' + number(report.groups.firstWord) + ' at ' + (report.groups.entryBytes === null ? 'an unknown' : report.groups.entryBytes) + ' bytes each');
        if (report.groups.wordRanges) {
          lines.push('Group word ranges: ' + report.groups.wordRanges.map(function (row) { return 'w' + row.word + ' ' + row.min + '..' + row.max; }).join(', '));
        }
      }
      lines.push('');
      lines.push('First strings: ' + (report.strings.slice(0, 12).join(', ') || 'none'));
    } else if (report.schema === 'aurora-forge-ycl-chunks/v1') {
      lines.push('Header: word0=' + report.header.word0 + ' headerSize=' + report.header.headerSize + ' fileSize=' + number(report.header.fileSize) + ' chunks=' + report.header.chunkCount);
      report.chunks.forEach(function (chunk) {
        lines.push('  chunk ' + chunk.index + ' type=0x' + chunk.type.toString(16) + ' flags=0x' + chunk.flags.toString(16) + ' size=' + number(chunk.size) + ' count=' + chunk.count + (chunk.strings.length ? ' strings=' + chunk.strings.slice(0, 3).map(function (entry) { return JSON.stringify(entry.value); }).join(',') : ''));
      });
    } else if (report.schema === 'aurora-forge-moveset25-static/v1') {
      lines.push('Header words: ' + report.header.words.map(function (word) { return '@' + word.offset + '=' + word.u32; }).join(' '));
      lines.push('Identifier candidate: ' + report.identifier.forms.mixed);
      lines.push('Top values: ' + report.valueHistogram.slice(0, 6).map(function (row) { return row.hex + ' x' + row.count; }).join(', '));
      lines.push('Zero runs >= 8 bytes: ' + report.zeroRuns.count + ' (' + number(report.zeroRuns.totalBytes) + ' bytes)');
      lines.push('Strongest byte stride: ' + report.strideCandidates[0].stride + ' at ' + report.strideCandidates[0].ratio.toFixed(3));
    } else if (report.schema === 'aurora-forge-arena-scene/v1') {
      lines.push('Identifier: ' + report.identifier + '   tables: ' + number(report.tableCount) + '   layers: ' + number(report.layerCount));
      if (report.layerSignatures) {
        report.layerSignatures.forEach(function (layer) {
          lines.push('  layer ' + String(layer.index).padStart(2) + ' fields=' + layer.fieldCount + ' nested=' + (layer.nested || 'none') + (layer.strings.length ? ' strings=' + layer.strings.slice(0, 3).join(',') : ''));
        });
      }
      lines.push('Table shapes: ' + (report.shapes || []).slice(0, 8).map(function (row) { return row.shape + ' x' + row.count; }).join(', '));
    } else if (report.schema === 'aurora-forge-props-placement/v1') {
      lines.push('Records: ' + report.recordCount + '   placed: ' + report.placedCount + '   rejected: ' + report.rejectedCount);
      lines.push('Bounds: X ' + report.bounds.min[0] + '..' + report.bounds.max[0] + '   Y ' + report.bounds.min[1] + '..' + report.bounds.max[1] + '   Z ' + report.bounds.min[2] + '..' + report.bounds.max[2]);
      if (report.duplicatePropIds.length) lines.push('Duplicate prop ids: ' + report.duplicatePropIds.map(function (row) { return row.propId + ' x' + row.count; }).join(', '));
    } else if (report.schema === 'aurora-forge-propmaps-inspection/v1') {
      lines.push('Identifier: ' + report.identifier + '   records: ' + number(report.count) + '   bytes: ' + number(report.bytes));
      lines.push('Root field 0 points to the record list. Known fields use reference schema names; unk_14 and unk_15 remain unresolved.');
      report.records.slice(0, 100).forEach(function (record) {
        if (record.nullRecord) {
          lines.push('  record ' + record.index + ': null');
          return;
        }
        lines.push('  record ' + record.index + ' fields: ' + record.fields.map(function (field) {
          return (field.schemaName || ('f' + field.index)) + '=' + (field.interpretation === 'flatbuffer-string-reference'
            ? JSON.stringify(field.string.value)
            : '0x' + field.rawHex + (field.schemaName && !/^unk_/.test(field.schemaName) ? '' : ' (unresolved)'));
        }).join(' '));
      });
      if (report.records.length > 100) lines.push('  ... ' + number(report.records.length - 100) + ' more records in exported JSON report');
    } else if (report.schema === 'aurora-forge-profile-text-summary/v1') {
      lines.push('Format: ' + report.format + '   records: ' + report.records + '   fields: ' + report.fields);
      lines.push('EOL: ' + report.eol + '   BOM: ' + report.bom + '   dirty: ' + report.dirty);
      lines.push('Validation: ' + (report.validation.ok ? 'ok' : report.validation.errors.join('; ')));
    } else if (report.schema === 'aurora-forge-akpk-inventory/v1') {
      lines.push('Header: ' + JSON.stringify(report.header));
      lines.push('Tables: banks ' + report.totals.banks + ' / sounds ' + report.totals.sounds + ' / externals ' + report.totals.externals);
      lines.push('Languages: ' + report.languages.map(function (row) { return row.name + ' (id ' + row.languageId + ')'; }).join(', '));
      lines.push('WEM ids: ' + (report.sounds.length ? report.sounds[0].id + ' .. ' + report.sounds[report.sounds.length - 1].id : 'none'));
    } else if (report.schema === 'aurora-forge-particle-set/v1') {
      lines.push('Identifier: ' + report.identifier + '   tables: ' + report.tables.length);
      lines.push('Root fields: ' + report.root.fields.map(function (field) { return 'f' + field.id + '=' + field.kind + (field.vectorCount !== null ? '(' + field.vectorCount + ')' : ''); }).join(' '));
      lines.push('Table field counts: ' + report.tables.map(function (table) { return table.fieldCount; }).join(', '));
      lines.push('Strings: ' + (report.strings.length ? report.strings.join(', ') : 'none'));
    } else if (report.schema === 'aurora-forge/arena-scene-diff/v1') {
      var summary = report.summary;
      lines.push('layers: ' + summary.layerCountA + ' -> ' + summary.layerCountB + '  (' + summary.layersSame + ' same, ' + summary.layersChanged + ' changed, ' + summary.layersAdded + ' added, ' + summary.layersRemoved + ' removed)');
      lines.push('tables delta: ' + summary.tableCountDelta + '   shape deltas: ' + summary.shapeDeltaCount + '   strings +' + summary.stringsAdded + ' / -' + summary.stringsRemoved);
      lines.push('');
      report.layers.filter(function (layer) { return layer.status !== 'same'; }).slice(0, 24).forEach(function (layer) {
        lines.push('  layer ' + layer.index + ' ' + layer.status + (layer.changes ? ' (' + layer.changes.map(function (change) { return change.kind + (change.field !== undefined ? ' f' + change.field : '') + (change.a !== undefined ? ' ' + change.a + '->' + change.b : ''); }).join(', ') + ')' : ''));
      });
    } else if (report.schema === 'aurora-forge/prop-dependency-check/v1') {
      lines.push('profile: ' + report.profile);
      lines.push('asset root: ' + report.assetRoot);
      lines.push('props: ' + report.propCount + '   unique ids: ' + report.uniqueIds + '   assets scanned: ' + report.assetsScanned);
      lines.push('present: ' + report.present.length + '   missing: ' + report.missing.length + '   ambiguous: ' + report.ambiguous.length);
      if (report.missing.length) lines.push('missing ids: ' + report.missing.map(function (entry) { return entry.propId; }).join(', '));
      report.present.slice(0, 20).forEach(function (entry) {
        lines.push('  prop ' + entry.propId + ' -> ' + entry.files.join(', '));
      });
      if (report.ambiguous.length) lines.push('ambiguous ids: ' + report.ambiguous.map(function (entry) { return entry.propId; }).join(', '));
    } else if (report.rootFields) {
      lines.push('Identifier: ' + report.identifier + '   tables: ' + number(report.tableCount) + '   bytes: ' + number(report.bytes));
      lines.push('Root fields: ' + report.rootFields.map(function (field) {
        return 'f' + field.id + '=' + field.kind + (field.vectorCount !== null ? '(' + field.vectorCount + ')' : '');
      }).join(' '));
    } else {
      lines.push(JSON.stringify(report, null, 2).slice(0, 4000));
    }
    if (inspection.notes && inspection.notes.length) {
      lines.push('');
      inspection.notes.forEach(function (note) { lines.push('note: ' + note); });
    }
    return lines.join('\n');
  }

  function render(inspection) {
    state.inspection = inspection;
    state.file = inspection.file;
    byId('fiSummaryPanel').hidden = false;
    byId('fiReader').textContent = inspection.reader || 'No proven reader';
    byId('fiFile').textContent = inspection.file;
    byId('fiBytes').textContent = number(inspection.bytes);
    byId('fiFormat').textContent = inspection.detected.format;
    byId('fiConfidence').textContent = inspection.detected.confidence;
    byId('fiReason').textContent = inspection.detected.reason;
    byId('fiReport').textContent = summarize(inspection);
    byId('fiExport').disabled = false;
    message('Inspected ' + inspection.detected.format + ' with ' + (inspection.reader || 'no reader') + '.');
  }

  function renderStandalone(title, report) {
    state.inspection = null;
    byId('fiSummaryPanel').hidden = false;
    byId('fiReader').textContent = title;
    byId('fiFile').textContent = (report.a && report.a.file) || report.profile || '-';
    byId('fiBytes').textContent = report.a && report.a.bytes ? number(report.a.bytes) : '-';
    byId('fiFormat').textContent = report.schema;
    byId('fiConfidence').textContent = report.valid === false ? 'invalid' : 'reported';
    byId('fiReason').textContent = report.valid === false ? (report.errors || []).join('; ') : 'structural report';
    byId('fiReport').textContent = summarize({ detected: {}, report: report, notes: report.notes || [] });
    byId('fiExport').disabled = true;
    message(title + ' complete.');
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!api()) {
      message('Open this page inside the AuroraForge desktop app.', true);
      return;
    }
    api().capabilities().then(renderCapabilities).catch(function (error) { message(error.message, true); });

    byId('fiCompareScenes').addEventListener('click', async function () {
      try {
        var result = await api().compareScenes();
        if (!result || result.canceled) return;
        renderStandalone('Arena scene comparison', result.report);
      } catch (error) { message(error.message, true); }
    });

    byId('fiCheckProps').addEventListener('click', async function () {
      try {
        var result = await api().checkProps();
        if (!result || result.canceled) return;
        renderStandalone('Prop dependency check', result.report);
      } catch (error) { message(error.message, true); }
    });

    byId('fiOpen').addEventListener('click', async function () {
      try {
        var result = await api().chooseAndInspect();
        if (!result || result.canceled) return;
        render(result.inspection);
      } catch (error) { message(error.message, true); }
    });

    byId('fiExport').addEventListener('click', async function () {
      try {
        if (!state.file) return;
        var result = await api().exportReport(state.file);
        if (!result || result.canceled) return;
        message('Report saved: ' + result.output);
      } catch (error) { message(error.message, true); }
    });
  });
})();
