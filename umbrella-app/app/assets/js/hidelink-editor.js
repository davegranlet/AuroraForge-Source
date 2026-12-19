(function () {
  'use strict';

  function byId(id) { return document.getElementById(id); }
  function desktop() { return window.WWE2K26Desktop || null; }
  function say(message, isError) {
    var el = byId('hlStatus');
    if (!el) return;
    el.textContent = message || '';
    el.classList.toggle('error-status', Boolean(isError));
  }
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  var state = { model: null, edited: new Map() };

  function render() {
    var host = byId('hlSections');
    if (!host) return;
    if (!state.model) return;
    host.innerHTML = state.model.sections.map(function (section) {
      if (!section.entriesShown.length) {
        return '<div class="hl-section"><strong>' + escapeHtml(section.label) + '</strong>' +
          ' <span class="hl-ref">no entries</span></div>';
      }
      var rows = section.entriesShown.map(function (entry) {
        var cells = entry.values.map(function (value) {
          var key = entry.offset + ':' + value.field;
          var current = state.edited.has(key) ? state.edited.get(key) : value.value;
          var changed = state.edited.has(key) && state.edited.get(key) !== value.value;
          return '<label class="hl-row">' +
            '<span class="hl-ref">entry ' + entry.index + '</span>' +
            '<span class="hl-ref">field ' + value.field + '</span>' +
            '<input class="hl-input' + (changed ? ' changed' : '') + '" type="number" data-table="' + entry.offset +
            '" data-field="' + value.field + '" data-original="' + value.value + '" value="' + current + '">' +
            '<span></span></label>';
        }).join('');
        return cells;
      }).join('');
      return '<details class="hl-section"' + (section.entries > 200 ? '' : ' open') + '>' +
        '<summary>' + escapeHtml(section.label) + ' · ' + section.total + ' entries' +
        (section.entriesShown.length < section.total ? ' (showing ' + section.entriesShown.length + ')' : '') + '</summary>' +
        '<div class="hl-scroll"><div class="hl-row header"><span>entry</span><span>field</span><span>value</span><span></span></div>' +
        rows + '</div></details>';
    }).join('');
    host.querySelectorAll('input.hl-input').forEach(function (input) {
      input.addEventListener('change', function () {
        var table = Number(input.getAttribute('data-table'));
        var field = Number(input.getAttribute('data-field'));
        var original = Number(input.getAttribute('data-original'));
        var value = Number(input.value);
        var key = table + ':' + field;
        if (!Number.isInteger(value) || value < 0) { input.value = original; return; }
        if (value === original) { state.edited.delete(key); input.classList.remove('changed'); }
        else { state.edited.set(key, value); input.classList.add('changed'); }
        say(state.edited.size + ' value(s) changed.');
      });
    });
  }

  async function openFile() {
    if (!desktop() || !desktop().hidelink) return say('Open this page in the AuroraForge desktop app.', true);
    say('Opening…');
    try {
      var result = await desktop().hidelink.open();
      if (!result || !result.ok) { say(result && result.reason ? result.reason : 'No file chosen.'); return; }
      state.model = result.model;
      state.edited.clear();
      byId('hlFile').textContent = result.model.file + ' · ' + (result.model.tables || result.model.sections.length) + ' tables · ' + result.model.bytes + ' bytes';
      byId('hlSave').disabled = false;
      byId('hlUnlock').disabled = false;
      render();
      say('Opened. Edit a value, then save a new copy.');
    } catch (error) { say('Could not open: ' + error.message, true); }
  }

  // Resolve the byte position and width for an edited value from the model that was read,
  // so the writer can patch in place instead of walking the whole graph.
  function lookupPatch(table, field) {
    var sections = state.model ? state.model.sections : [];
    for (var i = 0; i < sections.length; i += 1) {
      var entries = sections[i].entriesShown || [];
      for (var j = 0; j < entries.length; j += 1) {
        if (entries[j].offset !== table) continue;
        var values = entries[j].values || [];
        for (var k = 0; k < values.length; k += 1) {
          if (values[k].field === field) return { at: values[k].at, width: values[k].width || 4 };
        }
      }
    }
    return null;
  }

  async function saveFile() {
    if (!desktop() || !desktop().hidelink || !state.model) return;
    var patches = [];
    state.edited.forEach(function (stored, key) {
      var parts = String(key).split(':');
      var table = Number(parts[0]);
      var field = Number(parts[1]);
      var position = lookupPatch(table, field);
      var value = (stored && typeof stored === 'object') ? stored.value : stored;
      if (!position) return;
      patches.push({ table: table, field: field, at: position.at, width: position.width, value: value });
    });
    say(patches.length ? 'Writing ' + patches.length + ' change(s)…' : 'Writing an unchanged copy…');
    try {
      var result = await desktop().hidelink.save({
        source: state.model.file,
        patches: patches
      });
      if (!result || !result.ok) { say(result && result.reason ? result.reason : 'Not saved.', true); return; }
      byId('hlFile').textContent = result.output + ' · ' + result.bytes + ' bytes';
      say('Saved ' + result.touched.length + ' change(s) to ' + result.output +
        (result.unchanged ? ' (identical to the source).' : '.'));
      state.edited.clear();
    } catch (error) { say('Could not save: ' + error.message, true); }
  }

  async function unlockFile() {
    if (!desktop() || !desktop().hidelink || !state.model) return;
    say('Applying the unlock…');
    try {
      var result = await desktop().hidelink.unlock({ source: state.model.file });
      if (!result || !result.ok) { say(result && result.reason ? result.reason : 'Not saved.', true); return; }
      var perSection = (result.sections || []).filter(function (s) { return s.typeFieldsZeroed > 0; })
        .map(function (s) { return 'section ' + s.rootField + ': ' + s.typeFieldsZeroed; }).join(', ');
      byId('hlFile').textContent = result.output + ' · ' + result.bytes + ' bytes';
      say('Unlocked. ' + result.typeFieldsZeroed + ' type field(s) cleared, ' +
        (result.fieldsRemoved || 0) + ' table(s) rebuilt without the removed fields' +
        (perSection ? ' (' + perSection + ')' : '') + '. Saved to ' + result.output + '.');
    } catch (error) { say('Could not unlock: ' + error.message, true); }
  }

  document.addEventListener('DOMContentLoaded', function () {
    var open = byId('hlOpen');
    var save = byId('hlSave');
    var unlock = byId('hlUnlock');
    if (open) open.addEventListener('click', openFile);
    if (save) save.addEventListener('click', saveFile);
    if (unlock) unlock.addEventListener('click', unlockFile);
  });
})();
