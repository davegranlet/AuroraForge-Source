(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var state = { files: [], selected: new Set(), entries: [], cak: null, entryId: null, musicLoaded: false, advanced: null };

  function studio() {
    return window.WWE2K26Desktop && window.WWE2K26Desktop.entryStudio ? window.WWE2K26Desktop.entryStudio : null;
  }

  function log(message) {
    var el = $('log');
    if (!el) return;
    el.textContent += (typeof message === 'string' ? message : JSON.stringify(message, null, 2)) + '\n';
    el.scrollTop = el.scrollHeight;
  }

  function setDots(defaults) {
    var map = { binsEntrance: 'dotBinsEntrance', binsVictory: 'dotBinsVictory', extraction: 'dotExtraction', gameRoot: 'dotGameRoot', mods: 'dotMods' };
    Object.keys(map).forEach(function (key) {
      var dot = $(map[key]);
      if (dot) dot.className = 'es-dot' + (defaults.exists && defaults.exists[key] ? ' ok' : '');
    });
  }

  function applyDefaults(defaults) {
    if (!defaults) return;
    if ($('cfgBinsEntrance')) $('cfgBinsEntrance').value = defaults.binsEntrance || '';
    if ($('cfgBinsVictory')) $('cfgBinsVictory').value = defaults.binsVictory || '';
    if ($('cfgExtraction')) $('cfgExtraction').value = defaults.extraction || '';
    if ($('cfgGameRoot')) $('cfgGameRoot').value = defaults.gameRoot || '';
    if ($('cfgMods')) $('cfgMods').value = defaults.mods || '';
    if ($('cfgSharedMods')) $('cfgSharedMods').value = defaults.sharedSdb && defaults.sharedSdb.modsGoHere || '';
    if ($('dotSharedSdb')) $('dotSharedSdb').className = 'es-dot' + (defaults.sharedSdb && defaults.sharedSdb.exists ? ' ok' : '');
    if ($('folder') && !$('folder').value) $('folder').value = defaults.binsEntrance || '';
    if ($('treeBadge')) $('treeBadge').textContent = defaults.treeReady ? 'work tree: ' + defaults.tree : 'work tree: not built';
    setDots(defaults);
  }

  async function refreshDefaults() {
    var api = studio();
    if (!api) return null;
    var defaults = await api.getDefaults();
    applyDefaults(defaults);
    return defaults;
  }

  function renderFiles() {
    var box = $('files');
    if (!box) return;
    box.innerHTML = '';
    state.files.forEach(function (f) {
      var row = document.createElement('div');
      row.className = 'es-file';
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = state.selected.has(f.path);
      cb.onchange = function () {
        if (cb.checked) state.selected.add(f.path); else state.selected.delete(f.path);
        updateCount();
      };
      var name = document.createElement('span');
      name.className = 'name';
      name.textContent = f.name;
      var size = document.createElement('span');
      size.className = 'size';
      size.textContent = (f.size / 1024).toFixed(0) + ' KB';
      row.append(cb, name, size);
      box.append(row);
    });
  }

  function updateCount() {
    if ($('count')) $('count').textContent = state.selected.size + ' selected';
    if ($('convertBtn')) $('convertBtn').disabled = state.selected.size === 0;
  }

  async function scan(folder) {
    var api = studio();
    if (!api) return;
    var data = await api.scan(folder || $('folder').value);
    state.files = data.files || [];
    state.selected.clear();
    renderFiles();
    updateCount();
    log('scan: ' + state.files.length + ' .bin file(s) in ' + data.folder);
  }

  async function refreshEntryPick() {
    var api = studio();
    if (!api) return;
    try {
      var list = await api.listEntries();
      state.entries = list.entries || [];
      renderEntryPick();
    } catch (error) { log('template list failed: ' + (error && error.message ? error.message : error)); }
  }

  function renderEntryPick() {
    var pick = $('entryPick');
    if (!pick) return;
    var query = ($('entrySearch') && $('entrySearch').value || '').trim().toLowerCase();
    var entries = state.entries.filter(function (e) {
      return !query || String(e.id).includes(query) || String(e.name || '').toLowerCase().includes(query);
    });
    pick.innerHTML = '<option value="">— ' + entries.length + ' matching templates —</option>';
    entries.forEach(function (e) {
      var option = document.createElement('option');
      option.value = e.id;
      option.textContent = e.id + '  ' + (e.name || '');
      pick.append(option);
    });
  }

  function renderAdvanced(adv) {
    state.advanced = adv || null;
    var summary = $('advancedSummary');
    var box = $('advancedLights');
    var note = $('advancedNote');
    if (summary) summary.innerHTML = '';
    if (box) box.innerHTML = '';
    if (note) note.textContent = '';
    if (!adv) {
      if (box) box.innerHTML = '<span class="es-muted">Load an entry to read its advanced profile.</span>';
      return;
    }
    if (summary) {
      var lines = [
        'entrance_type (f2): ' + (adv.entranceType.present ? adv.entranceType.value + ' — meaning unverified' : 'not stored'),
        'hide_id (f3): ' + (adv.row.hideId || 'not stored') + ' — read-only',
        'postprocess_id: ' + (adv.lightShow.postprocessId.present ? adv.lightShow.postprocessId.value + ' — unknown effect, read-only' : 'not stored')
      ];
      adv.unknownFields.forEach(function (field) {
        lines.push('field ' + field.field + ' ' + field.label + ' (' + field.type + '): ' + (field.present ? field.value : 'not stored') + ' — unknown, read-only');
      });
      lines.forEach(function (line) {
        var row = document.createElement('div');
        row.className = 'es-adv-line';
        row.textContent = line;
        summary.append(row);
      });
    }
    if (!box) return;
    if (!adv.lightShow.present) {
      box.innerHTML = '<span class="es-muted">This row stores no light_show table.</span>';
      return;
    }
    adv.lightShow.groups.forEach(function (group) {
      var groupBox = document.createElement('div');
      groupBox.className = 'es-adv-group';
      var title = document.createElement('div');
      title.className = 'es-adv-group-title';
      title.textContent = 'Light group ' + group.group;
      groupBox.append(title);
      group.lights.forEach(function (light) {
        var line = document.createElement('div');
        line.className = 'es-adv-light';
        var label = document.createElement('span');
        label.className = 'es-adv-light-label';
        label.textContent = 'L' + light.light;
        line.append(label);
        ['r', 'g', 'b'].forEach(function (channel) {
          var input = document.createElement('input');
          input.type = 'number';
          input.min = '0';
          input.max = '255';
          input.step = '1';
          input.className = 'es-adv-channel';
          input.setAttribute('aria-label', 'light group ' + group.group + ' light ' + light.light + ' ' + channel);
          input.dataset.group = String(group.group);
          input.dataset.light = String(light.light);
          input.dataset.channel = channel;
          var record = light[channel];
          if (record && record.present) {
            input.value = String(record.value);
            input.dataset.original = String(record.value);
          } else {
            input.value = '';
            input.disabled = true;
            input.placeholder = '—';
            input.title = 'not stored in this row (Entry Studio cannot add fields in place)';
          }
          line.append(input);
        });
        groupBox.append(line);
      });
      box.append(groupBox);
    });
  }

  function collectAdvancedLights() {
    var inputs = document.querySelectorAll('#advancedLights input[data-channel]');
    var requests = new Map();
    var problem = null;
    inputs.forEach(function (input) {
      if (input.disabled) return;
      var raw = String(input.value || '').trim();
      if (raw === '') return;
      var value = Number(raw);
      if (!Number.isInteger(value) || value < 0 || value > 255) {
        problem = problem || input.getAttribute('aria-label') + ' must be a whole number between 0 and 255';
        return;
      }
      if (input.dataset.original !== undefined && Number(input.dataset.original) === value) return;
      var key = input.dataset.group + ':' + input.dataset.light;
      if (!requests.has(key)) requests.set(key, { group: Number(input.dataset.group), light: Number(input.dataset.light) });
      requests.get(key)[input.dataset.channel] = value;
    });
    return { lights: Array.from(requests.values()), problem: problem };
  }

  async function loadEntry(id) {
    var api = studio();
    if (!api || !id) return;
    try {
      var s = await api.getEntry(id);
      state.entryId = id;
      if (s.entrance) {
        $('f_name').value = s.name || '';
        $('f_motion').value = s.entrance.field4 != null ? s.entrance.field4 : '';
        $('f_type').value = s.entrance.type != null ? s.entrance.type : '';
        $('f_field5').value = s.entrance.field5 != null ? s.entrance.field5 : '';
        $('f_field6').value = s.entrance.field6 != null ? s.entrance.field6 : '';
        $('f_field7').value = s.entrance.field7 != null ? s.entrance.field7 : '';
        $('f_field8').value = s.entrance.field8 != null ? s.entrance.field8 : '';
        $('f_field9').value = s.entrance.field9 != null ? s.entrance.field9 : '';
        $('f_note').value = 'row id ' + s.entrance.id + ' · nameString ' + s.entrance.nameString + ' · section ' + s.entrance.section + ' idx ' + s.entrance.index;
        renderAdvanced(s.advanced || null);
      } else {
        $('f_note').value = 'no row yet — SAVE will create it';
        $('f_name').value = s.descriptor ? s.descriptor.name : ('AURORA ' + id);
        $('f_motion').value = id;
        renderAdvanced(null);
      }
      log('entry ' + id + ' loaded');
    } catch (error) {
      log('load failed: ' + (error && error.message ? error.message : error));
    }
  }

  async function loadMusic() {
    var api = studio();
    if (!api || state.musicLoaded) return;
    try {
      var list = await api.music();
      var select = $('f_field8');
      select.innerHTML = '';
      list.forEach(function (m) {
        var option = document.createElement('option');
        option.value = m.id;
        option.textContent = m.id + ' — ' + (m.title || '') + ' (' + (m.star || '') + ')';
        select.append(option);
      });
      state.musicLoaded = true;
    } catch (error) {
      log('music list failed: ' + (error && error.message ? error.message : error));
    }
  }

  // ------------------------------------------------------------------ table field editor
  var tfListing = null;
  var tfPick = null;

  function tfRender() {
    var table = Number($('tfTable').value) || 0;
    var rows = ((tfListing && tfListing.fields) || []).filter(function (row) { return row.table === table; }).slice(0, 300);
    $('tfRows').innerHTML = rows.length
      ? '<table class="es-table"><thead><tr><th>Table</th><th>Field</th><th>Width</th><th>Value</th></tr></thead><tbody>' + rows.map(function (row) {
          var shown = row.structural ? 'reference (offset)' : String(row.value);
          return '<tr data-table="' + row.table + '" data-field="' + row.field + '" data-width="' + row.width + '" data-structural="' + (row.structural ? '1' : '0') + '"><td>' + row.table + '</td><td>' + row.field + '</td><td>' + row.width + '</td><td>' + shown + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="es-muted">No addressable field at that table offset.</p>';
    $('tfNote').textContent = rows.length ? rows.length + ' field(s) shown for table ' + table + ' of ' + tfListing.count + '.' : 'No addressable field at that table offset.';
  }

  async function tfList() {
    if (!studio()) return;
    try {
      $('tfNote').textContent = 'Reading table fields…';
      tfListing = await studio().listTableFields({ key: $('tfKey').value });
      tfRender();
    } catch (error) { log('list failed: ' + (error && error.message ? error.message : error)); $('tfNote').textContent = error.message; }
  }

  function tfPickRow(tr) {
    tfPick = {
      table: Number(tr.getAttribute('data-table')),
      field: Number(tr.getAttribute('data-field')),
      width: Number(tr.getAttribute('data-width')),
      structural: tr.getAttribute('data-structural') === '1'
    };
    var slots = tfPick.width > 4 && tfPick.width % 4 === 0 ? tfPick.width / 4 : 0;
    $('tfSlot').value = slots ? '0' : '';
    $('tfSlot').disabled = !slots;
    $('tfSave').disabled = false;
    $('tfNote').textContent = tfPick.structural
      ? 'Field ' + tfPick.field + ' is a table or vector reference; the file stores an offset there, so it cannot be typed as data.'
      : 'Field ' + tfPick.field + ' selected (' + tfPick.width + ' bytes).';
  }

  async function tfSaveField() {
    if (!studio()) return;
    if (!tfPick) { $('tfNote').textContent = 'Select a field row first.'; return; }
    var raw = String($('tfValue').value || '').trim();
    if (!raw) { $('tfNote').textContent = 'Enter a new value.'; return; }
    var width = tfPick.width;
    if (!(width === 1 || width === 2 || width === 4 || width === 8 || (width > 4 && width % 4 === 0))) {
      $('tfNote').textContent = 'This record is ' + width + ' bytes and has no four-byte slot, so the editor cannot write it. Nothing was changed.';
      return;
    }
    var payload = { key: $('tfKey').value, table: tfPick.table, field: tfPick.field };
    var slots = width > 4 && width % 4 === 0 ? width / 4 : 0;
    if (slots) {
      var slot = Number($('tfSlot').value);
      if (!Number.isInteger(slot) || slot < 0 || slot >= slots) { $('tfNote').textContent = 'Slot must be 0 to ' + (slots - 1) + '.'; return; }
      payload.sub = slot;
    }
    if (/^f:/i.test(raw)) payload.float = Number(raw.slice(2));
    else if (width === 8 && !slots) payload.hash = raw;
    else if (/^0x[0-9a-f]{1,8}$/i.test(raw)) payload.value = parseInt(raw, 16);
    else if (/^[0-9]+$/.test(raw)) payload.value = parseInt(raw, 10);
    else { $('tfNote').textContent = 'Enter a decimal, 0x hex, f: float, or a path hash.'; return; }
    try {
      var result = await studio().writeTableField(payload);
      var shown = result.readBack && result.readBack.sub !== undefined ? 'slot ' + result.readBack.sub + ' = ' + result.readBack.value : 'field re-read as ' + result.readBack.value;
      log('Saved ' + result.relativePath + ' · backup ' + result.backup + ' · ' + shown);
      tfRender();
    } catch (error) { log('save failed: ' + (error && error.message ? error.message : error)); $('tfNote').textContent = error.message; }
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!studio()) {
      log('Open this page inside the AuroraForge desktop app.');
      return;
    }

    $('tfList').addEventListener('click', tfList);
    $('tfRows').addEventListener('click', function (event) {
      var tr = event.target && event.target.closest ? event.target.closest('tr') : null;
      if (tr && tr.getAttribute('data-table') !== null) tfPickRow(tr);
    });
    $('tfSave').addEventListener('click', tfSaveField);

    document.querySelectorAll('button[data-cfg]').forEach(function (button) {
      button.addEventListener('click', async function () {
        var key = button.getAttribute('data-cfg');
        var result = await studio().chooseFolder();
        if (!result || !result.ok) return;
        var patch = {};
        patch[key] = result.path;
        await studio().saveConfig(patch);
        await refreshDefaults();
        log(key + ' set to ' + result.path);
      });
    });

    $('scanBtn').onclick = function () { scan().catch(function (e) { log('scan failed: ' + e.message); }); };
    $('entranceBtn').onclick = function () { refreshDefaults().then(function (d) { if (d) { $('folder').value = d.binsEntrance; return scan(d.binsEntrance); } }).catch(function (e) { log(e.message); }); };
    $('victoryBtn').onclick = function () { refreshDefaults().then(function (d) { if (d) { $('folder').value = d.binsVictory; return scan(d.binsVictory); } }).catch(function (e) { log(e.message); }); };
    $('addFilesBtn').onclick = async function () {
      try {
        var result = await studio().addFiles();
        if (!result || !result.files || !result.files.length) { if (result && result.canceled) return; log('no .bin files added'); return; }
        result.files.forEach(function (f) { if (!state.files.some(function (x) { return x.path === f.path; })) state.files.push(f); });
        renderFiles();
        log('added ' + result.files.length + ' file(s) to the work folder');
      } catch (error) { log('add failed: ' + error.message); }
    };
    $('all').onchange = function (e) {
      state.selected = e.target.checked ? new Set(state.files.map(function (f) { return f.path; })) : new Set();
      renderFiles();
      updateCount();
    };

    $('convertBtn').onclick = async function () {
      var files = Array.from(state.selected);
      if (!files.length) return;
      log('converting ' + files.length + ' animation(s)...');
      try {
        var data = await studio().convert({ files: files });
        $('treeBadge').textContent = 'work tree: ' + data.tree;
        data.results.forEach(function (r) {
          log(r.ok ? '✓ ' + r.source + ' → entry ' + r.entryId + ' (' + r.kind + ')' : '✗ ' + r.source + ': ' + r.error);
        });
        var pick = $('entryPick');
        pick.innerHTML = '<option value="">— converted entries —</option>';
        data.results.filter(function (r) { return r.ok; }).forEach(function (r) {
          var option = document.createElement('option');
          option.value = r.entryId;
          option.textContent = r.entryId + ' (' + r.kind + ')';
          pick.append(option);
        });
        var first = data.results.find(function (r) { return r.ok; });
        if (first) { $('entryId').value = first.entryId; loadEntry(first.entryId); }
      } catch (error) { log('convert failed: ' + error.message); }
    };

    $('createEntryBtn').onclick = async function () {
      log('creating new entry from DIRE INTENTIONS clone...');
      try {
        var data = await studio().createEntry({});
        $('created').textContent = 'entry ' + data.created.entryId + ' created (nameString ' + data.created.nameString + ')';
        log('created entry ' + data.created.entryId + ' in: ' + data.created.files.join(', '));
        $('entryId').value = data.created.entryId;
        loadEntry(data.created.entryId);
        refreshEntryPick();
      } catch (error) { log('create failed: ' + error.message); }
    };

    $('saveAsTemplateBtn').onclick = async function () {
      var sourceId = Number($('entryPick').value || $('entryId').value);
      if (!Number.isSafeInteger(sourceId) || sourceId < 1) { log('select or load an entrance template first'); return; }
      log('copying template ' + sourceId + ' as a new entry...');
      try {
        var data = await studio().createEntry({ sourceEntryId: sourceId });
        $('created').textContent = 'entry ' + data.created.entryId + ' copied from ' + sourceId;
        log('saved as entry ' + data.created.entryId + '; backup: ' + data.created.backup);
        $('entryId').value = data.created.entryId;
        await refreshEntryPick();
        await loadEntry(data.created.entryId);
      } catch (error) { log('Save As failed: ' + error.message); }
    };

    $('entryPick').onchange = function (e) {
      if (e.target.value) { $('entryId').value = e.target.value; loadEntry(Number(e.target.value)); }
    };
    $('entrySearch').oninput = renderEntryPick;
    $('loadEntry').onclick = function () { loadEntry(Number($('entryId').value)); };
    $('useSelected').onclick = function () {
      var first = Array.from(state.selected)[0];
      if (!first) { log('nothing selected on the left'); return; }
      $('animPath').value = first;
      log('animation set: ' + first);
    };

    $('f_field8').onfocus = loadMusic;

    $('saveEntry').onclick = async function () {
      var id = Number($('entryId').value);
      if (!id) { log('enter an entry id first'); return; }
      var fields = {
        name: $('f_name').value,
        motion: $('f_motion').value,
        type: $('f_type').value,
        field5: $('f_field5').value,
        field6: $('f_field6').value,
        field7: $('f_field7').value,
        field8: $('f_field8').value,
        field9: $('f_field9').value
      };
      var animationPath = $('animPath').value.trim();
      log('saving entry ' + id + (animationPath ? ' (converting ' + animationPath + ')' : '') + '...');
      try {
        var data = await studio().writeEntry({ entryId: id, fields: fields, animationPath: animationPath || undefined, mode: 'minimal', kind: 'entrance' });
        log('saved:');
        log(data.written);
        if (data.converted) log('converted: ' + JSON.stringify(data.converted).slice(0, 300));
        loadEntry(id);
        refreshEntryPick();
      } catch (error) { log('save failed: ' + error.message); }
    };

    $('saveAdvanced').onclick = async function () {
      var id = Number($('entryId').value);
      if (!id) { log('enter an entry id first'); return; }
      if (!state.advanced) { log('load the entry before saving its lighting'); return; }
      var collected = collectAdvancedLights();
      if (collected.problem) { log('lighting not saved: ' + collected.problem); return; }
      if (!collected.lights.length) { log('lighting not saved: no channel value changed'); return; }
      log('writing ' + collected.lights.length + ' lighting request(s) for entry ' + id + '...');
      try {
        var data = await studio().writeEntry({ entryId: id, fields: {}, advanced: { lights: collected.lights } });
        var advanced = data && data.state ? data.state.advanced : null;
        renderAdvanced(advanced || null);
        log('lighting saved for entry ' + id);
        if (advanced) log(advanced.lightShow.postprocessId.present ? 'postprocess_id stays ' + advanced.lightShow.postprocessId.value + ' (read-only)' : 'row has no postprocess_id');
      } catch (error) { log('lighting save failed: ' + error.message); }
    };

    $('viewRow').onclick = async function () {
      try {
        var s = await studio().getEntry(Number($('entryId').value));
        log(s);
      } catch (error) { log(error.message); }
    };

    $('bakeBtn').onclick = async function () {
      log('baking...');
      try {
        var data = await studio().bake({});
        state.cak = data.out;
        $('stageBtn').disabled = false;
        log('baked: ' + data.out + ' (' + data.bytes + ' bytes)');
      } catch (error) { log('bake failed: ' + error.message); }
    };

    $('stageBtn').onclick = async function () {
      try {
        var data = await studio().stage({ cak: state.cak });
        log('staged: ' + data.staged + '\nmanifest: ' + JSON.stringify(data.manifest));
      } catch (error) { log('stage failed: ' + error.message); }
    };

    (async function () {
      try {
        await refreshDefaults();
        await refreshEntryPick();
        log('ready. scan, pick animations, convert, set fields, save, bake, stage.');
      } catch (error) { log('startup failed: ' + error.message); }
    })();
  });
})();
