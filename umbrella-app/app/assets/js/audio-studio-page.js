(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var state = { rows: [], tracks: [], nextId: 3000, defaults: null, packageInspection: null, slotCatalog: null, slotNextFreeCells: {} };

  function api() {
    return window.WWE2K26Desktop && window.WWE2K26Desktop.audioStudio ? window.WWE2K26Desktop.audioStudio : null;
  }

  function log(message) {
    var el = $('log');
    if (!el) return;
    el.textContent += (typeof message === 'string' ? message : JSON.stringify(message, null, 2)) + '\n';
    el.scrollTop = el.scrollHeight;
  }

  function setDots(defaults) {
    var map = { gameFolder: 'dotGameFolder', modsFolder: 'dotModsFolder', musicListSource: 'dotMusicListSource', ffmpegPath: 'dotFfmpegPath' };
    Object.keys(map).forEach(function (key) {
      var dot = $(map[key]);
      if (dot) dot.className = 'as-dot' + (defaults.exists && defaults.exists[key] ? ' ok' : '');
    });
  }

  function formatBytes(value) {
    var units = ['B', 'KB', 'MB', 'GB', 'TB'];
    var size = Number(value) || 0;
    var unit = 0;
    while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit += 1; }
    return (unit === 0 ? size.toFixed(0) : size.toFixed(1)) + ' ' + units[unit];
  }

  function showPackageInspection(inspection) {
    var box = $('packageSummary');
    if (!box) return;
    var lines = [
      'package: ' + inspection.source,
      'size: ' + formatBytes(inspection.bytes) + ' (' + inspection.bytes + ' bytes)',
      'valid AKPK: ' + (inspection.valid ? 'yes' : 'no')
    ];
    if (inspection.errors && inspection.errors.length) lines.push('errors: ' + inspection.errors.join('; '));
    if (inspection.header) {
      lines.push('header: languages ' + inspection.header.languagesSize + ' / banks ' + inspection.header.banksSize + ' / sounds ' + inspection.header.soundsSize + ' / externals ' + inspection.header.externalsSize + ' bytes');
      lines.push('payload area starts at ' + inspection.header.dataOffset);
    }
    if (inspection.languages && inspection.languages.length) {
      lines.push('languages: ' + inspection.languages.map(function (language) { return language.name + ' (id ' + language.languageId + ')'; }).join(', '));
    }
    if (inspection.tables) {
      lines.push('tables: banks ' + inspection.tables.bank.count + ' / sounds ' + inspection.tables.sound.count + ' (entry ' + inspection.tables.sound.entrySize + ' bytes) / externals ' + inspection.tables.external.count);
    }
    if (inspection.wemIdRange) lines.push('WEM ids: ' + inspection.wemIdRange.first + ' .. ' + inspection.wemIdRange.last);
    if (inspection.totals) lines.push('payload bytes: ' + formatBytes(inspection.totals.payloadBytes) + ' across ' + inspection.totals.entryCount + ' entries');
    box.hidden = false;
    box.textContent = lines.join('\n');
  }

  function applyDefaults(defaults) {
    state.defaults = defaults;
    if ($('cfgGameFolder')) $('cfgGameFolder').value = defaults.gameFolder || '';
    if ($('cfgModsFolder')) $('cfgModsFolder').value = defaults.modsFolder || '';
    if ($('cfgMusicListSource')) $('cfgMusicListSource').value = defaults.musicListSource || '';
    setDots(defaults);
    if ($('buildHint')) $('buildHint').textContent = defaults.toolsReady ? '' : 'Audio tools are missing from this build.';
  }

  async function refreshDefaults() {
    var a = api();
    if (!a) return null;
    var defaults = await a.getDefaults();
    applyDefaults(defaults);
    return defaults;
  }

  function renderMusic() {
    var body = $('musicRows');
    if (!body) return;
    body.innerHTML = '';
    // New custom tracks go on top (newest first); stock rows keep their order below.
    state.rows.sort(function (a, b) {
      var aCustom = a.musicId >= 3000;
      var bCustom = b.musicId >= 3000;
      if (aCustom !== bCustom) return aCustom ? -1 : 1;
      return aCustom ? b.musicId - a.musicId : a.musicId - b.musicId;
    });
    state.rows.forEach(function (row) {
      var tr = document.createElement('tr');
      if (row.musicId >= 3000) tr.className = 'custom';
      [row.musicId, row.trackTitle || '', row.starName || '', row.cuePoint != null ? row.cuePoint.toFixed(2) : ''].forEach(function (value) {
        var td = document.createElement('td');
        td.textContent = value;
        tr.append(td);
      });
      tr.addEventListener('click', function () { document.dispatchEvent(new CustomEvent('aurora-track-selected', { detail: row })); });
      body.append(tr);
    });
    var custom = state.rows.filter(function (row) { return row.musicId >= 3000; }).length;
    if ($('musicCounts')) $('musicCounts').textContent = '— ' + state.rows.length + ' rows (' + custom + ' custom)';
    var taken = new Set(state.rows.map(function (row) { return row.musicId; }));
    var next = 3000;
    while (taken.has(next)) next += 1;
    state.nextId = next;
  }

  async function refreshMusic() {
    var a = api();
    if (!a) return;
    var result = await a.listMusic();
    if (!result || !result.ok) {
      state.rows = [];
      renderMusic();
      if (result && result.error) log(result.error);
      return;
    }
    state.rows = result.rows || [];
    renderMusic();
    log('music list loaded: ' + result.count + ' rows (' + result.customCount + ' custom)' + (result.fromCak ? ' from CustomMusic.cak' : (result.bundled ? ' from the bundled base' : ' from ' + result.source)));
  }

  function renderTracks() {
    var box = $('tracks');
    if (!box) return;
    box.innerHTML = '';
    state.tracks.forEach(function (track, index) {
      var card = document.createElement('div');
      card.className = 'as-track';
      var name = document.createElement('div');
      name.className = 'name';
      name.textContent = track.sourceName + '  (' + (track.size / 1024).toFixed(0) + ' KB)';
      card.append(name);
      var fields = document.createElement('div');
      fields.className = 'fields';
      var defs = [
        ['id', track.musicId, 'ID'],
        ['title', track.trackTitle, 'Title'],
        ['star', track.starName, 'Star'],
        ['cue', track.cuePoint, 'Cue'],
        ['type', track.type, 'Type']
      ];
      defs.forEach(function (def) {
        var label = document.createElement('label');
        label.textContent = def[2];
        var input = document.createElement('input');
        input.type = def[0] === 'title' || def[0] === 'star' ? 'text' : 'number';
        input.value = def[1];
        input.onchange = function () {
          if (def[0] === 'id' || def[0] === 'cue' || def[0] === 'type') track[def[0] === 'id' ? 'musicId' : def[0]] = Number(input.value);
          else track[def[0] === 'title' ? 'trackTitle' : 'starName'] = input.value;
        };
        var wrap = document.createElement('div');
        wrap.append(label, input);
        fields.append(wrap);
      });
      var remove = document.createElement('button');
      remove.className = 'ai-btn ghost';
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = 'Remove';
      remove.onclick = function () { state.tracks.splice(index, 1); renderTracks(); };
      var removeWrap = document.createElement('div');
      removeWrap.className = 'as-remove';
      removeWrap.append(remove);
      fields.append(removeWrap);
      card.append(fields);
      box.append(card);
    });
  }

  function showQueryReport(report, label) {
    var box = $('querySummary');
    if (!box) return;
    var lines = [label + ': ' + report.source, 'valid: ' + (report.valid ? 'yes' : 'no')];
    if (report.error) lines.push('error: ' + report.error);
    if (report.problems && report.problems.length) lines.push('problems: ' + report.problems.join('; '));
    if (report.schema && report.schema.indexOf('audio-query') !== -1 && report.summary) {
      lines.push('banks: ' + report.summary.bankCount + '   audio folders: ' + report.summary.folderCount + '   languages: ' + (report.summary.languages.join(', ') || 'none'));
      lines.push('');
      lines.push('index  bank                    description                                  audio folder');
      report.summary.categories.forEach(function (category) {
        lines.push(
          String(category.indexOrder == null ? '-' : category.indexOrder).padStart(5) + '  ' +
          category.name.padEnd(22).slice(0, 22) + '  ' +
          String(category.description || '').padEnd(42).slice(0, 42) + '  ' +
          category.folderspecs.join(', ')
        );
      });
    } else if (report.schema && report.schema.indexOf('audio-event') !== -1) {
      lines.push('event names: ' + report.count);
      lines.push('families: ' + report.families.map(function (family) { return family.name + '=' + family.count; }).join(', '));
      lines.push('largest groups: ' + report.groups.slice(0, 12).map(function (group) { return group.name + '=' + group.count; }).join(', '));
      if (report.duplicates.length) lines.push('duplicates: ' + report.duplicates.map(function (row) { return row.name + ' x' + row.count; }).join(', '));
    }
    box.hidden = false;
    box.textContent = lines.join('\n');
  }

  // ------------------------------------------------- slot registration
  // Offline only: reads the confirmed slot ranges and can append one
  // ring-announcer choice. Nothing on this page proves in-game visibility.

  function setBox(id, lines) {
    var box = $(id);
    if (!box) return;
    box.hidden = false;
    box.textContent = lines.filter(function (line) { return line !== null && line !== undefined; }).join('\n');
  }

  function describeSources(sources) {
    if (!Array.isArray(sources) || !sources.length) return [];
    return sources.map(function (source) {
      var parts = [];
      if (source.kind) parts.push(source.kind);
      if (source.status) parts.push(source.status);
      if (source.path) parts.push(source.path);
      if (source.table) parts.push(source.table);
      if (source.slots !== undefined && source.slots !== null) parts.push(source.slots + ' slot(s)');
      if (source.rows !== undefined && source.rows !== null) parts.push(source.rows + ' row(s)');
      if (source.detail) parts.push(source.detail);
      return 'checked: ' + parts.join(' — ');
    });
  }

  function slotRange(category) {
    return category.slotLabel + ' ' + category.slotBase + ' .. ' + (category.slotBase + category.slotCount - 1);
  }

  function renderSlotCatalog(catalog) {
    var body = $('slotCatalogRows');
    if (!body) return;
    body.innerHTML = '';
    state.slotNextFreeCells = {};
    var categories = Array.isArray(catalog.categories) ? catalog.categories : [];
    categories.forEach(function (category) {
      var tr = document.createElement('tr');
      var name = document.createElement('td');
      name.textContent = category.name + ' (' + category.key + ')';
      var base = document.createElement('td');
      base.textContent = String(category.slotBase);
      var count = document.createElement('td');
      count.textContent = String(category.slotCount);
      var next = document.createElement('td');
      next.textContent = 'checking…';
      tr.append(name, base, count, next);
      body.append(tr);
      state.slotNextFreeCells[category.key] = next;
    });
    if ($('slotCatalogHint')) $('slotCatalogHint').textContent = '— ' + categories.length + ' confirmed ranges';

    var select = $('slotAllocateCategory');
    if (select) {
      var previous = select.value;
      select.innerHTML = '';
      categories.forEach(function (category) {
        var option = document.createElement('option');
        option.value = category.key;
        option.textContent = category.name + ' (' + category.slotLabel + ' ' + category.slotBase + '..' + (category.slotBase + category.slotCount - 1) + ')';
        select.append(option);
      });
      if (previous) select.value = previous;
    }

    var lines = [];
    if (catalog.ringAnnouncer) {
      var announcer = catalog.ringAnnouncer;
      if (announcer.status === 'ok') {
        lines.push('ring-announcer choice list: ' + announcer.choices.length + ' row(s) from ' + announcer.table);
        if (announcer.writesToWorkspaceCopy) lines.push('new choices are written to the workspace copy: ' + announcer.target);
      } else {
        lines.push('ring-announcer choice list: not readable');
        if (announcer.table || announcer.target) lines.push('  table: ' + (announcer.table || announcer.target));
        if (announcer.detail) lines.push('  ' + announcer.detail);
      }
    }
    if (Array.isArray(catalog.unsupported) && catalog.unsupported.length) {
      lines.push('not offered (no custom slot base is registered):');
      catalog.unsupported.forEach(function (entry) { lines.push('  ' + entry.key + ' — ' + entry.reason); });
    }
    if (lines.length) setBox('slotCatalogLog', lines);
    if ($('announcerLog') && catalog.ringAnnouncer && catalog.ringAnnouncer.status !== 'ok') {
      setBox('announcerLog', [
        'Ring-announcer registration is not available yet.',
        catalog.ringAnnouncer.detail || 'The ring-announcer table or the shared ENG.sdb could not be found.',
        'Expected table: ' + (catalog.ringAnnouncer.target || '(ModsGoHere/Audio/RingAnnouncer.jsfb)'),
        'Expected SDB: ModsGoHere/Sdb/ENG.sdb'
      ]);
    }
  }

  async function probeNextFree(catalog) {
    var a = api();
    if (!a || !a.allocateSlots) return;
    var categories = Array.isArray(catalog.categories) ? catalog.categories : [];
    await Promise.all(categories.map(async function (category) {
      var cell = state.slotNextFreeCells[category.key];
      try {
        var result = await a.allocateSlots({ category: category.key, count: 1 });
        if (!cell) return;
        if (result && result.ok && result.slots && result.slots.length) {
          cell.textContent = String(result.slots[0].slot);
          cell.title = result.slots[0].label + ' is free; ' + result.free + ' free slot(s) remain in ' + slotRange(category);
        } else {
          cell.textContent = 'none free';
          cell.title = (result && result.conflicts && result.conflicts.length)
            ? result.conflicts.map(function (conflict) { return conflict.reason; }).join('; ')
            : 'no free slot was reported';
        }
      } catch (error) {
        if (cell) {
          cell.textContent = 'error';
          cell.title = String(error.message || error);
        }
      }
    }));
  }

  async function refreshSlotCatalog() {
    var a = api();
    if (!a) return;
    if (!a.slotCatalog) {
      setBox('slotCatalogLog', ['This build does not expose slot registration.']);
      return;
    }
    try {
      var catalog = await a.slotCatalog();
      state.slotCatalog = catalog;
      renderSlotCatalog(catalog);
      await probeNextFree(catalog);
      log('slot catalog loaded: ' + catalog.categories.length + ' ranges' + (catalog.ringAnnouncer && catalog.ringAnnouncer.status === 'ok' ? ', ' + catalog.ringAnnouncer.choices.length + ' ring-announcer choice(s)' : ', ring-announcer list unavailable'));
    } catch (error) {
      setBox('slotCatalogLog', ['slot catalog could not be read: ' + String(error.message || error)]);
      log('slot catalog could not be read: ' + String(error.message || error));
    }
  }

  function showAllocation(result) {
    var lines = [];
    var category = (result && result.category) || {};
    if (category.name) lines.push('Category: ' + category.name + ' (' + category.key + ')');
    if (category.slotLabel) lines.push('Range: ' + slotRange(category));
    if (!result) {
      lines.push('No result was returned.');
    } else if (!result.ok) {
      lines.push('Refused — nothing was allocated.');
      if (result.exhausted) lines.push('Not enough free slots remain for this request (' + (result.requested || '?') + ' requested).');
      (result.conflicts || []).forEach(function (conflict) {
        lines.push('  ' + (conflict.slot === null || conflict.slot === undefined ? 'slots' : 'slot ' + conflict.slot) + ': ' + conflict.reason);
      });
    } else {
      lines.push('Free to use: ' + result.slots.map(function (entry) { return entry.slot; }).join(', '));
      result.slots.forEach(function (entry) {
        var ids = Array.isArray(entry.wwiseIds) ? entry.wwiseIds : [];
        var idText = ids.length === 0 ? 'no Wwise ids' : (ids.length === 1 ? 'Wwise sound id ' + ids[0] : 'Wwise sound ids ' + ids[0] + '..' + ids[ids.length - 1]);
        lines.push('  ' + entry.label + '  (' + idText + ')');
      });
      lines.push('Free slots remaining in this range: ' + result.free);
    }
    lines = lines.concat(describeSources(result && result.sources));
    lines.push('Offline check only — allocating a slot does not create audio or prove in-game visibility.');
    setBox('slotAllocationLog', lines);
  }

  async function allocateSlots() {
    var a = api();
    if (!a || !a.allocateSlots) { setBox('slotAllocationLog', ['This build does not expose slot allocation.']); return; }
    var category = $('slotAllocateCategory') ? $('slotAllocateCategory').value : '';
    var count = $('slotAllocateCount') ? Number($('slotAllocateCount').value) : 1;
    if (!category) { setBox('slotAllocationLog', ['Choose a category first.']); return; }
    if (!Number.isInteger(count) || count < 1) { setBox('slotAllocationLog', ['How many must be a whole number of 1 or more.']); return; }
    try {
      var result = await a.allocateSlots({ category: category, count: count });
      showAllocation(result);
      if (result && result.ok) {
        log('allocated ' + result.slots.length + ' ' + category + ' slot(s): ' + result.slots.map(function (entry) { return entry.slot; }).join(', ') + ' (' + result.free + ' free left)');
      } else {
        log('slot allocation refused for ' + category + ': ' + (result && result.conflicts ? result.conflicts.map(function (conflict) { return conflict.reason; }).join('; ') : 'unknown reason'));
      }
    } catch (error) {
      setBox('slotAllocationLog', ['slot allocation failed: ' + String(error.message || error)]);
      log('slot allocation failed: ' + String(error.message || error));
    }
  }

  var ANNOUNCER_CHECKS = {
    rowAppended: 'one row was appended',
    stockRowsUnchanged: 'existing rows are unchanged',
    newRow: 'the new row holds this name id and choice index',
    nameReadable: 'the name reads back from ENG.sdb',
    nameIdsUnique: 'ENG.sdb name ids are unique',
    existingNamesUnchanged: 'existing ENG.sdb names are unchanged'
  };

  function showAnnouncerResult(result) {
    var lines = ['Offline registration — in-game visibility and playback are not verified.'];
    if (!result) {
      lines.push('No result was returned.');
      setBox('announcerLog', lines);
      return;
    }
    if (!result.ok) {
      lines.push('Refused: ' + (result.message || 'the choice could not be registered.'));
      if (result.existingText !== undefined) lines.push('  ENG.sdb id ' + result.sdbId + ' already holds "' + result.existingText + '".');
      if (result.existingChoiceIndex !== undefined) lines.push('  already registered as choice index ' + result.existingChoiceIndex + '.');
      if (result.conflictingRow) lines.push('  choice index ' + result.conflictingRow.choiceIndex + ' is used by ENG.sdb id ' + result.conflictingRow.sdbId + '.');
      if (result.table) lines.push('  table: ' + (result.table.path || result.table));
      setBox('announcerLog', lines);
      return;
    }
    lines.push('Name: ' + result.name + (result.sdbId !== undefined ? '  (ENG.sdb id ' + result.sdbId + ', ' + result.nameIdRule + ')' : ''));
    if (result.choiceIndex !== undefined) lines.push('Choice index: ' + result.choiceIndex);
    if (result.unchanged) {
      lines.push('Already registered — no files were changed.');
    } else if (result.dryRun) {
      lines.push('Dry run — no files were written.');
      if (result.rowsBefore !== undefined) lines.push('Rows would go from ' + result.rowsBefore + ' to ' + result.rowsAfter + '.');
    } else if (result.rowsBefore !== undefined) {
      lines.push('Rows: ' + result.rowsBefore + ' -> ' + result.rowsAfter + '   ENG.sdb records: ' + result.sdbRecordsBefore + ' -> ' + result.sdbRecordsAfter);
    }
    if (result.checks) {
      lines.push('');
      lines.push('Reopen verification:');
      Object.keys(result.checks).forEach(function (key) {
        lines.push('  ' + (result.checks[key] ? 'OK  ' : 'FAIL') + '  ' + (ANNOUNCER_CHECKS[key] || key));
      });
    }
    if (Array.isArray(result.written) && result.written.length) {
      lines.push('');
      lines.push('Written files:');
      result.written.forEach(function (entry) {
        lines.push('  ' + entry.path + '  (' + entry.bytes + ' bytes, sha256 ' + String(entry.sha256 || '').slice(0, 16) + '…)');
        if (entry.backup) lines.push('    previous file backed up to ' + entry.backup);
      });
    }
    if (result.table && result.table.path) {
      lines.push('');
      lines.push('ring-announcer table: ' + result.table.path + (result.table.writesToWorkspaceCopy ? ' (workspace copy; game copy untouched)' : ''));
    }
    if (result.sdb && result.sdb.path) lines.push('shared SDB: ' + result.sdb.path);
    if (Array.isArray(result.limits) && result.limits.length) {
      lines.push('');
      result.limits.forEach(function (limit) { lines.push('limit: ' + limit); });
    }
    setBox('announcerLog', lines);
  }

  async function registerAnnouncerChoice() {
    var a = api();
    if (!a || !a.registerRingAnnouncer) { setBox('announcerLog', ['This build does not expose ring-announcer registration.']); return; }
    var name = $('announcerName') ? $('announcerName').value.trim() : '';
    if (!name) { setBox('announcerLog', ['Type the ring-announcer name to register.']); return; }
    var payload = { name: name, dryRun: Boolean($('announcerDryRun') && $('announcerDryRun').checked) };
    var choiceText = $('announcerChoiceIndex') ? $('announcerChoiceIndex').value.trim() : '';
    var sdbText = $('announcerSdbId') ? $('announcerSdbId').value.trim() : '';
    if (choiceText !== '') payload.choiceIndex = Number(choiceText);
    if (sdbText !== '') payload.sdbId = Number(sdbText);
    try {
      var result = await a.registerRingAnnouncer(payload);
      showAnnouncerResult(result);
      if (result && result.ok) {
        log('ring-announcer choice ' + (result.unchanged ? 'already registered: ' : (result.dryRun ? 'dry-run ok: ' : 'registered: ')) + name + ' (ENG.sdb id ' + result.sdbId + ', choice ' + result.choiceIndex + ')');
        if (!result.unchanged) await refreshSlotCatalog();
      } else {
        log('ring-announcer choice refused: ' + (result && result.message ? result.message : 'unknown reason'));
      }
    } catch (error) {
      setBox('announcerLog', ['ring-announcer registration failed: ' + String(error.message || error)]);
      log('ring-announcer registration failed: ' + String(error.message || error));
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!api()) {
      log('Open this page inside the AuroraForge desktop app.');
      return;
    }

    document.querySelectorAll('button[data-cfg]').forEach(function (button) {
      button.addEventListener('click', async function () {
        var key = button.getAttribute('data-cfg');
        var result = await api().chooseFolder();
        if (!result || !result.ok) return;
        var patch = {};
        patch[key] = result.path;
        await api().saveConfig(patch);
        await refreshDefaults();
        log(key + ' set to ' + result.path);
      });
    });

    $('newMusicList').onclick = async function () {
      try {
        var created = await api().newMusicList();
        if (!created || !created.ok) return;
        if ($('cfgMusicListSource')) $('cfgMusicListSource').value = created.path;
        await refreshDefaults();
        await refreshMusic();
        log('new MusicList.jsfb created and selected: ' + created.path + ' (' + created.rows + ' stock rows)');
      } catch (error) { log('create failed: ' + error.message); }
    };

    $('chooseMusicList').onclick = async function () {
      var result = await api().chooseMusicList();
      if (!result || !result.ok) return;
      await api().saveConfig({ musicListSource: result.path });
      await refreshDefaults();
      log('MusicList source set to ' + result.path);
      await refreshMusic();
    };

    $('inspectPackageBtn').onclick = async function () {
      try {
        var result = await api().choosePackage();
        if (!result || result.canceled) return;
        state.packageInspection = result.inspection;
        showPackageInspection(result.inspection);
        $('importPackageBtn').disabled = !result.inspection || !result.inspection.valid;
        log('package inspected: ' + result.inspection.name + ' (' + result.inspection.totals.sounds + ' sounds, ' + result.inspection.totals.banks + ' banks)' + (result.inspection.valid ? '' : ' — invalid: ' + result.inspection.errors.join('; ')));
      } catch (error) { log('package inspection failed: ' + error.message); }
    };

    $('importPackageBtn').onclick = async function () {
      var inspection = state.packageInspection;
      if (!inspection) return;
      try {
        var result = await api().importPackage({ source: inspection.source });
        if (result && result.conflict) {
          if (!window.confirm(result.message)) return;
          result = await api().importPackage({ source: inspection.source, overwrite: true });
        }
        if (!result || !result.ok) { if (result && result.canceled) return; return; }
        if (result.unchanged) {
          log('package already present and byte-identical: ' + result.destination);
        } else {
          log('imported ' + inspection.name + ' -> ' + result.destination + ' (' + result.bytes + ' bytes, sha256 ' + result.sha256 + ')');
          if (result.backup) log('previous package backed up to ' + result.backup);
          log('receipt: ' + result.receiptPath);
          if (result.manifest) log('packageOrder: ' + JSON.stringify(result.manifest.packageOrder));
        }
      } catch (error) { log('package import failed: ' + error.message); }
    };

    $('inspectQueryBtn').onclick = async function () {
      try {
        var result = await api().chooseQuery();
        if (!result || result.canceled) return;
        showQueryReport(result.report, 'bank/query file');
        log('audio query read: ' + (result.report.summary ? result.report.summary.bankCount + ' banks' : 'unusable') + (result.report.valid ? '' : ' — ' + result.report.error));
      } catch (error) { log('audio query read failed: ' + error.message); }
    };

    $('inspectEventsBtn').onclick = async function () {
      try {
        var result = await api().chooseEvents();
        if (!result || result.canceled) return;
        showQueryReport(result.report, 'event-name list');
        log('event list read: ' + result.report.count + ' names in ' + result.report.families.length + ' families');
      } catch (error) { log('event list read failed: ' + error.message); }
    };

    if ($('refreshSlotsBtn')) $('refreshSlotsBtn').onclick = async function () { await refreshSlotCatalog(); };
    if ($('slotAllocateBtn')) $('slotAllocateBtn').onclick = async function () { await allocateSlots(); };
    if ($('announcerRegisterBtn')) $('announcerRegisterBtn').onclick = async function () { await registerAnnouncerChoice(); };

    $('addFilesBtn').onclick = async function () {
      try {
        var result = await api().addFiles();
        if (!result || !result.files || !result.files.length) { if (result && result.canceled) return; log('no audio files added'); return; }
        var taken = new Set(state.rows.map(function (row) { return row.musicId; }));
        var next = state.nextId;
        result.files.forEach(function (file) {
          while (taken.has(next)) next += 1;
          taken.add(next);
          state.tracks.push({
            sourcePath: file.path,
            sourceName: file.name,
            size: file.size,
            musicId: next,
            trackTitle: file.name.replace(/\.[^.]+$/, ''),
            starName: file.name.replace(/\.[^.]+$/, ''),
            cuePoint: 0,
            type: 4
          });
          next += 1;
        });
        state.nextId = next;
        renderTracks();
        log('added ' + result.files.length + ' track(s)');
      } catch (error) { log('add failed: ' + error.message); }
    };

    $('buildBtn').onclick = async function () {
      var hasLoadedCustom = state.rows.some(function (row) { return row.musicId >= 3000; });
      if (!state.tracks.length && !hasLoadedCustom) { log('add at least one custom track first'); return; }
      log(state.tracks.length
        ? 'building ' + state.tracks.length + ' custom track(s)... this encodes audio and can take a moment per track.'
        : 're-baking the loaded list (' + state.rows.length + ' rows)...');
      try {
        var report = await api().build({ tracks: state.tracks });
        log('WEMs: ' + report.wems.map(function (w) { return w.musicId + ' -> ' + w.bytes + ' bytes'; }).join(', '));
        if (report.musicList) {
          log('MusicList base: ' + (report.musicList.baseIsBundled ? 'bundled default' : report.musicList.base));
          log('working copy: ' + report.musicList.workingCopy);
          log('baked: ' + report.musicList.edited + ' -> ' + report.musicList.bakedInto);
        }
        log('package: ' + report.package.path + ' (' + report.package.bytes + ' bytes)');
        if (report.missingWems && report.missingWems.length) log('warning: no WEM found for musicId(s): ' + report.missingWems.join(', '));
        log('cak: ' + report.cak.path + ' (' + report.cak.bytes + ' bytes)' + (report.cak.verified ? ' [verified]' : ''));
        log('manifest: ' + report.manifest.path);
        log('cakOrder: ' + JSON.stringify(report.manifest.cakOrder));
        log('packageOrder: ' + JSON.stringify(report.manifest.packageOrder));
        if (report.addon) {
          log(report.addon.ok
            ? ('music loader addon: ' + (report.addon.changed ? 'enabled now (backup: ' + report.addon.backup + ')' : 'already enabled'))
            : ('music loader addon problem: ' + report.addon.reason));
        }
        if (report.removedStaleCaks && report.removedStaleCaks.length) log('removed stale music CAKs: ' + report.removedStaleCaks.join(', '));
        state.tracks = [];
        renderTracks();
        await refreshMusic();
        log('done. Launch the game with the loader to test the new music.');
      } catch (error) { log('build failed: ' + error.message); }
    };

      function bindTrackEditor() {
      var renameButton = $('renameTrackBtn');
      if (renameButton) {
        renameButton.addEventListener('click', async function () {
          var musicId = Number($('renameMusicId').value);
          var title = String($('renameTitle').value || '').trim();
          if (!Number.isInteger(musicId) || musicId < 3000) { log('enter the track id to rename, for example 3000'); return; }
          if (!title) { log('enter the new title'); return; }
          try {
            var renamed = await api().renameTrack({ musicId: musicId, title: title, confirm: true });
            log('renamed ' + renamed.musicId + ' from "' + renamed.previousTitle + '" to "' + renamed.title + '" (backup: ' + renamed.backup + ')');
            await refreshMusic();
          } catch (error) { log('rename failed: ' + error.message); }
        });
      }
      var save = $('trackEditSave');
      if (save) {
        save.addEventListener('click', async function () {
          if (!state.editingMusicId) { log('click a track in the picker first'); return; }
          try {
            var saved = await api().editTrack({
              musicId: state.editingMusicId,
              title: $('trackEditTitle').value,
              star: $('trackEditStar').value,
              cue: Number($('trackEditCue').value),
              type: Number($('trackEditType').value),
              confirm: true
            });
            log('saved track ' + saved.musicId + ': title "' + saved.before.title + '" -> "' + saved.after.title + '", star "' + saved.after.star + '", cue ' + saved.after.cue + ', type ' + saved.after.type);
            log('backup: ' + saved.backup);
            state.editingMusicId = null;
            $('trackEditor').style.display = 'none';
            await refreshMusic();
          } catch (error) { log('save failed: ' + error.message); }
        });
      }
      var cancel = $('trackEditCancel');
      if (cancel) {
        cancel.addEventListener('click', function () {
          state.editingMusicId = null;
          $('trackEditor').style.display = 'none';
        });
      }
    }

    // Clicking a track in the picker opens every editable field of that record.
    function selectTrack(row) {
      state.editingMusicId = row.musicId;
      $('trackEditorId').textContent = String(row.musicId);
      ['trackEditTitle', 'trackEditStar', 'trackEditCue', 'trackEditType'].forEach(function (id) {
        if ($(id)) $(id).disabled = false;
      });
      $('trackEditTitle').value = row.trackTitle || '';
      $('trackEditStar').value = row.starName || '';
      $('trackEditCue').value = row.cuePoint != null ? row.cuePoint : 0;
      $('trackEditType').value = row.type != null ? row.type : 4;
      $('trackEditor').style.display = 'flex';
    }

  document.addEventListener('aurora-track-selected', function (event) { selectTrack(event.detail); });

  bindTrackEditor();

  (async function () {
      try {
        await refreshDefaults();
        await refreshMusic();
        await refreshSlotCatalog();
        log('ready. Choose your game folder, then add audio files. The bundled MusicList base is used automatically and baked into CustomMusic.cak.');
      } catch (error) { log('startup failed: ' + error.message); }
    })();
  });
})();
