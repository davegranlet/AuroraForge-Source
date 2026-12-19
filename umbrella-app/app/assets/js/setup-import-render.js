(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuroraImportRender = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function escapeHtml(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  var LABELS = {
    'accepted': 'Accepted CAK',
    'convertible-additive': 'Convertible additive CAE',
    'must-ask': 'Must ask',
    'unsupported-adapter': 'Unsupported adapter',
    'extract-archive': 'Extract archive first',
    'quarantined': 'Quarantined'
  };
  function kindClass(status) {
    if (status === 'accepted' || status === 'convertible-additive') return 'ready';
    if (status === 'must-ask' || status === 'unsupported-adapter' || status === 'extract-archive') return 'neutral';
    return 'missing';
  }
  function renderLedger(plan) {
    if (!plan || !plan.ok) {
      return plan && plan.error ? '<span><b>Overwrite plan:</b> ' + escapeHtml(plan.error) + '</span>' : '';
    }
    var html = '<span><b>Overwrite ledger:</b> ' + Number(plan.fileCount || 0) + ' file(s), ' +
      Number(plan.totalBytes || 0) + ' bytes. Paths are baked exactly as listed; no new ids, table or SDB edits.</span>';
    if ((plan.stockHits || []).length) {
      html += '<span style="color:#f0b132"><b>Stock paths this will overwrite:</b> ' +
        escapeHtml(plan.stockHits.slice(0, 8).join(', ')) + (plan.stockHits.length > 8 ? ' and ' + (plan.stockHits.length - 8) + ' more' : '') + '</span>';
    }
    if ((plan.conflicts || []).length) {
      html += '<span style="color:#f0b132"><b>Files already supplied by enabled mods:</b> ' +
        escapeHtml(plan.conflicts.slice(0, 8).map(function (entry) { return entry.path + ' (' + entry.providers.join(', ') + ')'; }).join('; ')) +
        (plan.conflicts.length > 8 ? ' and ' + (plan.conflicts.length - 8) + ' more' : '') + '</span>';
    }
    html += '<details><summary>Show every file that will be written</summary><ul>' +
      (plan.files || []).slice(0, 200).map(function (file) {
        return '<li>' + escapeHtml(file.relative) + ' &middot; ' + Number(file.bytes || 0) + ' bytes</li>';
      }).join('') +
      ((plan.files || []).length > 200 ? '<li>and ' + ((plan.files || []).length - 200) + ' more</li>' : '') +
      '</ul></details>';
    return html;
  }

  function render(result, options) {
    result = result || {};
    options = options || {};
    var mode = options.mode === 'overwrite' ? 'overwrite' : 'additive';
    var children = Array.isArray(result.children) ? result.children : [];
    var imported = Array.isArray(result.imported) ? result.imported : [];
    var rejected = Array.isArray(result.rejected) ? result.rejected : [];
    var counts = result.counts || {};
    var html = '<div class="validation-summary neutral"><strong>' + Number(counts.children || children.length || 0) + ' import children</strong>' +
      '<span>' + (mode === 'overwrite' ? 'Overwrite mode: bake original paths, explicit consent required. ' : 'Additive mode: new ids, shared SDB/table merge. ') +
      Number(counts.accepted || 0) + ' accepted, ' + Number(counts.convertibleAdditive || 0) + ' convertible/additive, ' +
      Number(counts.mustAsk || 0) + ' must-ask, ' + Number(counts.unsupportedAdapter || 0) + ' unsupported-adapter, ' +
      Number(counts.extractArchive || 0) + ' extract-archive, ' + Number(counts.quarantined || 0) + ' quarantined.</span></div>';
    if (!children.length && !imported.length && !rejected.length) {
      return html + '<div class="validation-result neutral"><strong>Nothing importable.</strong><span>No CAK or loose mod child was found in this folder.</span></div>';
    }
    for (var i = 0; i < children.length; i += 1) {
      var child = children[i] || {};
      var status = String(child.status || 'quarantined');
      var label = LABELS[status] || status;
      var reason = child.reason || '';
      var rows = imported.filter(function (row) {
        var name = String(child.name || '').replace(/\\/g, '/');
        var candidates = [row.file, row.relative, row.name]
          .map(function (value) { return String(value || '').replace(/\\/g, '/'); })
          .filter(Boolean);
        return candidates.some(function (file) { return file === name || file.indexOf(name + '/') === 0; });
      });
      html += '<div class="validation-result ' + kindClass(status) + '" data-import-child="' + escapeHtml(child.name || '') + '" data-status="' + escapeHtml(status) + '">' +
        '<strong>' + escapeHtml(child.name || '(unnamed)') + '</strong>' +
        '<span><b>' + escapeHtml(label) + '</b>' + (reason ? ' &mdash; ' + escapeHtml(reason) : '') + '</span>';
      for (var r = 0; r < rows.length; r += 1) {
        var file = rows[r].file || rows[r].name || '';
        // Stock-guard rows are never pre-checked: the user must deliberately
        // tick a file that would replace a stock path.
        var guarded = Boolean((rows[r].stockPathHits || []).length || rows[r].stockPathGuardError);
        html += '<label class="check-row"><input type="checkbox" data-import="' + escapeHtml(file) + '"' + (guarded ? '' : ' checked') + '> ' + escapeHtml(file) + '</label>';
        if ((rows[r].stockPathHits || []).length || rows[r].stockPathGuardError) {
          html += '<span style="color:#f0b132"><b>Stock guard:</b> ' +
            escapeHtml(rows[r].stockPathGuardError || ('stock asset path(s) require explicit overwrite mode: ' + rows[r].stockPathHits.slice(0, 5).join(', '))) + '</span>';
        }
      }
      if (mode === 'overwrite') {
        html += '<span style="color:#f0b132"><b>Overwrite mode overwrites stock paths.</b> Every file below is baked at its original path with no new ids and no table/SDB edits.</span>';
        if (child.overwrite) html += renderLedger(child.overwrite);
        if (child.overwrite && child.overwrite.ok) {
          html += '<button class="ai-btn" type="button" data-overwrite-convert="' + escapeHtml(child.path || '') + '">Overwrite bake &amp; import (explicit)</button>';
        }
      } else if (status === 'convertible-additive') {
        html += '<button class="ai-btn" type="button" data-additive-convert="' + escapeHtml(child.path || '') + '">Bake &amp; import (additive)</button>' +
          '<button class="ai-btn secondary" type="button" data-additive-plan="' + escapeHtml(child.path || '') + '">Plan only</button>';
      } else if (status === 'unsupported-adapter') {
        html += '<span><b>Next action (not imported):</b> no 3.6.3 adapter for this model/attire/prop layout. Additive mode will not half-import it or resolve it to stock. Package it in Entry Studio, or wait for the 3.6.4 adapter.</span>';
      } else if (status === 'extract-archive') {
        html += '<span><b>Next action (not imported):</b> extract this archive with 7-Zip, put the extracted folder in imports, then Scan imports again.</span>';
      } else if (status === 'must-ask') {
        html += '<span><b>Not imported in additive mode.</b> Resolve the reason above; Aurora will not silently fall back to stock bytes.</span>';
      }
      html += '</div>';
    }
    if (!children.length && imported.length) {
      html += imported.map(function (row) {
        var file = row.file || row.name || '';
        var guarded = Boolean((row.stockPathHits || []).length || row.stockPathGuardError);
        return '<label class="validation-result ready"><input type="checkbox" data-import="' + escapeHtml(file) + '"' + (guarded ? '' : ' checked') + '><span><strong>' + escapeHtml(file) + '</strong></span></label>';
      }).join('');
    }
    return html;
  }
  return { render: render, labels: LABELS };
}));
