'use strict';

// Universe Profile Editor: inspects an Aurora Universe profile JSON, optionally
// merges an overlay on top of it, previews the merged result and saves a new
// merged copy. The base and overlay files are only ever read, never written.

(function () {
  // Keep in step with ARRAY_KEYS in animation/tools/aurora-formats/universe-profile.js.
  const ARRAY_KEYS = ['shows', 'roster', 'rosters', 'titles', 'rivalries', 'divisions', 'statusEffects', 'drafts', 'titleHistory', 'matchTables', 'brands'];
  const state = { base: null, overlay: null, preview: null };

  function api() { return (window.WWE2K26Desktop && window.WWE2K26Desktop.universeProfile) || null; }
  function byId(id) { return document.getElementById(id); }
  function has(object, key) { return !!object && Object.prototype.hasOwnProperty.call(object, key); }
  function clearNode(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
  function messageOf(error) { return (error && error.message) || String(error || 'unknown error'); }

  function basename(file) {
    const parts = String(file || '').split(/[\\/]/);
    return parts[parts.length - 1] || '';
  }

  function bytesText(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return 'not reported';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function jsonBytes(value) {
    try { return new TextEncoder().encode(JSON.stringify(value)).length; }
    catch (error) { return null; }
  }

  function say(text, kind) {
    const el = byId('status');
    if (!el) return;
    el.textContent = text || '';
    el.style.color = kind === 'bad' ? '#ff8c8c' : (kind === 'good' ? '#7ef0c3' : '');
  }

  function paintFacts(target, entries) {
    clearNode(target);
    target.hidden = !entries.length;
    entries.forEach(function (entry) {
      const box = document.createElement('div');
      box.className = 'ue-fact';
      const label = document.createElement('span');
      label.textContent = entry.label;
      box.appendChild(label);
      if (entry.chip) {
        const chip = document.createElement('div');
        chip.className = 'ue-chip ' + entry.chip;
        chip.textContent = entry.value;
        box.appendChild(chip);
      } else {
        const value = document.createElement('strong');
        value.textContent = entry.value;
        box.appendChild(value);
      }
      target.appendChild(box);
    });
  }

  function countArrays(value) {
    const arrays = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return arrays;
    Object.keys(value).forEach(function (key) {
      if (Array.isArray(value[key])) arrays[key] = value[key].length;
    });
    return arrays;
  }

  function countTile(key, count, previous) {
    const tile = document.createElement('div');
    tile.className = 'ue-count';
    const number = document.createElement('b');
    number.textContent = Number(count || 0).toLocaleString();
    if (typeof previous === 'number' && previous !== count) {
      const delta = document.createElement('em');
      const change = count - previous;
      delta.textContent = (change > 0 ? '+' : '−') + Math.abs(change);
      if (change < 0) delta.className = 'down';
      number.appendChild(delta);
    }
    tile.appendChild(number);
    const label = document.createElement('span');
    label.textContent = key;
    tile.appendChild(label);
    return tile;
  }

  function paintCounts(target, absentEl, counts, compare) {
    clearNode(target);
    const present = ARRAY_KEYS.filter(function (key) { return has(counts, key) || has(compare, key); });
    const extras = Object.keys(counts || {}).filter(function (key) { return ARRAY_KEYS.indexOf(key) === -1; });
    if (!present.length && !extras.length) {
      target.hidden = true;
      absentEl.hidden = false;
      absentEl.textContent = 'No known Universe array key is present in this profile.';
      return;
    }
    target.hidden = false;
    present.forEach(function (key) {
      const count = has(counts, key) ? counts[key] : 0;
      const previous = has(compare, key) ? compare[key] : (compare ? 0 : undefined);
      target.appendChild(countTile(key, count, previous));
    });
    extras.forEach(function (key) {
      target.appendChild(countTile(key, counts[key], has(compare, key) ? compare[key] : undefined));
    });
    const missing = ARRAY_KEYS.filter(function (key) { return !has(counts, key); });
    absentEl.hidden = !missing.length;
    absentEl.textContent = missing.length ? 'Not present in this profile: ' + missing.join(', ') + '.' : '';
  }

  function paintInspection(factsEl, countsEl, absentEl, inspection, compareCounts) {
    const validation = inspection.validation || { ok: false, errors: ['Validation was not reported for this file.'] };
    const errors = Array.isArray(validation.errors) ? validation.errors : [];
    const schemaVersion = inspection.schemaVersion;
    paintFacts(factsEl, [
      { label: 'File', value: basename(inspection.file) || 'not reported' },
      { label: 'JSON size', value: bytesText(inspection.bytes) + ' (reserialized)' },
      { label: 'Format', value: inspection.schema || 'not reported' },
      { label: 'Schema version', value: schemaVersion === null || schemaVersion === undefined ? 'not declared' : String(schemaVersion) },
      { label: 'Validation', value: validation.ok ? 'valid' : 'invalid · ' + errors.length + (errors.length === 1 ? ' issue' : ' issues'), chip: validation.ok ? 'ok' : 'bad' },
      { label: 'Top-level keys', value: String((inspection.topLevelKeys || []).length) }
    ]);
    if (!validation.ok && errors.length) {
      const block = document.createElement('div');
      block.className = 'ue-errors';
      block.style.gridColumn = '1 / -1';
      errors.slice(0, 8).forEach(function (error) {
        const line = document.createElement('div');
        line.className = 'ue-chip bad';
        line.textContent = error;
        block.appendChild(line);
      });
      if (errors.length > 8) {
        const more = document.createElement('div');
        more.className = 'muted';
        more.textContent = '…and ' + (errors.length - 8) + ' more.';
        block.appendChild(more);
      }
      factsEl.appendChild(block);
    }
    paintCounts(countsEl, absentEl, inspection.arrays || {}, compareCounts || null);
  }

  function setRaw(value) {
    const pre = byId('output');
    if (!pre) return;
    try { pre.textContent = JSON.stringify(value, null, 2); }
    catch (error) { pre.textContent = 'Raw JSON could not be rendered: ' + messageOf(error); }
  }

  function clearMergeView() {
    byId('mergeSummary').hidden = true;
    byId('saveSummary').hidden = true;
    clearNode(byId('mergeFacts'));
    clearNode(byId('mergeArrays'));
    clearNode(byId('saveFacts'));
    byId('savePath').textContent = '';
    byId('mergeAbsent').hidden = true;
  }

  function clearPreview() {
    state.preview = null;
    clearMergeView();
  }

  function updateControls() {
    const hasBase = !!(state.base && state.base.file);
    const hasOverlay = !!(state.overlay && state.overlay.file);
    byId('inspect').disabled = !hasBase;
    byId('preview').disabled = !(hasBase && hasOverlay);
    byId('save').disabled = !(hasBase && hasOverlay && state.preview);
    byId('clearOverlay').disabled = !hasOverlay;

    let hint;
    if (!hasBase) {
      hint = 'Choose a base profile to enable Inspect. Preview and Save stay disabled until a base and an overlay are both selected.';
    } else if (!hasOverlay) {
      hint = 'Base loaded. Inspect is enabled; Preview and Save stay disabled until you choose an overlay profile.';
    } else if (!state.preview) {
      hint = 'Both files selected. Preview the merge to enable Save — previewing only reads the two files.';
    } else {
      hint = 'Preview is ready. Save writes a separate merged copy that you name; the base and overlay files are left untouched.';
    }
    byId('flowHint').textContent = hint;
  }

  async function inspectBase(announce) {
    if (!state.base) return;
    const bridge = api();
    if (!bridge) { say('The desktop bridge is not available on this page. Open this editor from the AuroraForge app.', 'bad'); return; }
    clearPreview();
    try {
      const inspection = await bridge.inspect(state.base.file);
      state.base.inspection = inspection;
      byId('baseFile').textContent = state.base.file;
      paintInspection(byId('baseFacts'), byId('baseArrays'), byId('baseAbsent'), inspection);
      setRaw(inspection);
      updateControls();
      say(announce
        ? 'Base profile loaded and inspected: ' + basename(inspection.file) + '. Nothing was written.'
        : 'Base profile inspected again. Nothing was written.', 'good');
    } catch (error) {
      state.base.inspection = null;
      byId('baseFacts').hidden = true;
      byId('baseArrays').hidden = true;
      byId('baseAbsent').hidden = true;
      updateControls();
      say('Could not inspect the base profile: ' + messageOf(error), 'bad');
    }
  }

  async function inspectOverlay() {
    if (!state.overlay) return;
    const bridge = api();
    if (!bridge) { say('The desktop bridge is not available on this page. Open this editor from the AuroraForge app.', 'bad'); return; }
    try {
      const inspection = await bridge.inspect(state.overlay.file);
      state.overlay.inspection = inspection;
      byId('overlayFile').textContent = state.overlay.file;
      paintInspection(byId('overlayFacts'), byId('overlayArrays'), byId('overlayAbsent'), inspection);
      setRaw(inspection);
      updateControls();
      say('Overlay loaded and inspected: ' + basename(inspection.file) + '. Preview the merge to enable Save.', 'good');
    } catch (error) {
      state.overlay.inspection = null;
      byId('overlayFacts').hidden = true;
      byId('overlayArrays').hidden = true;
      byId('overlayAbsent').hidden = true;
      updateControls();
      say('Could not inspect the overlay profile: ' + messageOf(error), 'bad');
    }
  }

  function paintMerge(merged) {
    const counts = countArrays(merged);
    const baseCounts = state.base && state.base.inspection ? (state.base.inspection.arrays || {}) : {};
    const changed = ARRAY_KEYS.filter(function (key) {
      const before = has(baseCounts, key) ? baseCounts[key] : 0;
      const after = has(counts, key) ? counts[key] : 0;
      return before !== after;
    });
    paintFacts(byId('mergeFacts'), [
      { label: 'Base file', value: basename(state.base.file) },
      { label: 'Overlay file', value: basename(state.overlay.file) },
      { label: 'Merged JSON size', value: bytesText(jsonBytes(merged)) + ' (reserialized)' },
      { label: 'Array groups changed', value: changed.length ? String(changed.length) : 'none' }
    ]);
    paintCounts(byId('mergeArrays'), byId('mergeAbsent'), counts, baseCounts);
    byId('mergeSummary').hidden = false;
    setRaw(merged);
  }

  function paintSaved(result) {
    const validation = result && result.validation;
    const savedFile = result && (result.file || result.path || result.outputFile);
    byId('saveFacts').hidden = false;
    paintFacts(byId('saveFacts'), [
      { label: 'Saved file', value: savedFile ? basename(savedFile) : 'new copy' },
      { label: 'JSON size', value: bytesText(result && result.bytes) + ' (reserialized)' },
      { label: 'Validation', value: validation && validation.ok ? 'valid' : 'not re-validated', chip: validation && validation.ok ? 'ok' : '' },
      { label: 'Source files', value: 'unchanged' }
    ]);
    byId('savePath').textContent = savedFile || '';
    byId('saveSummary').hidden = false;
    setRaw(result);
  }

  byId('chooseBase').onclick = async function () {
    const bridge = api();
    if (!bridge) { say('The desktop bridge is not available on this page. Open this editor from the AuroraForge app.', 'bad'); return; }
    try {
      const result = await bridge.chooseFile();
      if (!result || result.canceled || !result.path) { say('No base profile chosen. Nothing was read or written.'); return; }
      state.base = { file: result.path, inspection: null };
      byId('baseFile').textContent = result.path;
      byId('baseFacts').hidden = true;
      byId('baseArrays').hidden = true;
      byId('baseAbsent').hidden = true;
      clearPreview();
      updateControls();
      say('Reading ' + basename(result.path) + '…');
      await inspectBase(true);
    } catch (error) {
      say('Could not open the base profile picker: ' + messageOf(error), 'bad');
    }
  };

  byId('chooseOverlay').onclick = async function () {
    const bridge = api();
    if (!bridge) { say('The desktop bridge is not available on this page. Open this editor from the AuroraForge app.', 'bad'); return; }
    try {
      const result = await bridge.chooseFile();
      if (!result || result.canceled || !result.path) { say('No overlay profile chosen. The base profile is unchanged.'); return; }
      state.overlay = { file: result.path, inspection: null };
      byId('overlayFile').textContent = result.path;
      byId('overlayFacts').hidden = true;
      byId('overlayArrays').hidden = true;
      byId('overlayAbsent').hidden = true;
      clearPreview();
      updateControls();
      say('Reading ' + basename(result.path) + '…');
      await inspectOverlay();
    } catch (error) {
      say('Could not open the overlay profile picker: ' + messageOf(error), 'bad');
    }
  };

  byId('clearOverlay').onclick = function () {
    state.overlay = null;
    byId('overlayFile').textContent = 'No overlay selected. Preview and Save stay disabled until an overlay is chosen.';
    byId('overlayFacts').hidden = true;
    byId('overlayArrays').hidden = true;
    byId('overlayAbsent').hidden = true;
    clearPreview();
    updateControls();
    say('Overlay cleared. The base profile is still loaded and nothing was written.');
  };

  byId('inspect').onclick = function () { inspectBase(false); };

  byId('preview').onclick = async function () {
    const bridge = api();
    if (!bridge) { say('The desktop bridge is not available on this page. Open this editor from the AuroraForge app.', 'bad'); return; }
    if (!state.base || !state.overlay) { say('Choose both a base profile and an overlay profile before previewing.', 'bad'); return; }
    try {
      say('Merging ' + basename(state.overlay.file) + ' over ' + basename(state.base.file) + '…');
      const merged = await bridge.mergePreview(state.base.file, state.overlay.file);
      state.preview = merged;
      paintMerge(merged);
      updateControls();
      say('Merge preview ready (' + bytesText(jsonBytes(merged)) + ' of JSON). Nothing has been written yet.', 'good');
    } catch (error) {
      clearPreview();
      updateControls();
      say('Preview failed: ' + messageOf(error), 'bad');
    }
  };

  byId('save').onclick = async function () {
    const bridge = api();
    if (!bridge) { say('The desktop bridge is not available on this page. Open this editor from the AuroraForge app.', 'bad'); return; }
    if (!state.base || !state.overlay || !state.preview) { say('Preview the merge before saving; Save stays disabled until a preview exists.', 'bad'); return; }
    try {
      const result = await bridge.saveCopyAs({ sourceFile: state.base.file, overlayFile: state.overlay.file });
      if (!result || result.canceled) { say('Save canceled. Nothing was written and the source files are unchanged.'); return; }
      if (result.error) { say('Save failed: ' + result.error, 'bad'); return; }
      paintSaved(result);
      say('Saved a new merged copy: ' + (result.file || basename(result.path) || 'new file') + '. The base and overlay files were not modified.', 'good');
    } catch (error) {
      say('Save failed: ' + messageOf(error), 'bad');
    }
  };

  byId('rawToggle').onclick = function () {
    const pre = byId('output');
    const show = pre.hidden;
    pre.hidden = !show;
    byId('rawToggle').textContent = show ? 'Hide raw JSON' : 'Show raw JSON';
    byId('rawToggle').setAttribute('aria-expanded', show ? 'true' : 'false');
  };

  clearPreview();
  updateControls();
})();
