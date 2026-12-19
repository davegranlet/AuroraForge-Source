(function () {
  'use strict';

  const api = window.WWE2K26Desktop && window.WWE2K26Desktop.movieGfx;
  const $ = (id) => document.getElementById(id);
  const fields = [
    ['titantron', 1], ['banner', 2], ['apron', 4], ['stage', 3], ['barricade', 5]
  ];
  let state = null;

  function showResult(message, detail, isError) {
    const node = $('gfxResult');
    node.textContent = message + (detail ? '\n' + JSON.stringify(detail, null, 2) : '');
    node.className = 'copy-status' + (isError ? ' error' : '');
  }

  function renderStatus(result) {
    state = result;
    const workspace = $('gfxWorkspace');
    if (!result || !result.configured) {
      workspace.textContent = 'No shared ModsGoHere folder is configured. Select it in Roster Editors first.';
      $('gfxSave').disabled = true;
      $('gfxCounts').textContent = '';
      return;
    }
    if (result.error) {
      workspace.textContent = 'Configured folder: ' + (result.root || 'unknown') + '\nGFX setup error: ' + result.error;
      $('gfxSave').disabled = true;
      return;
    }
    workspace.textContent = 'Movie table: ' + result.movieFile + '\nShared English names: ' + result.sharedSdb.engSdb;
    $('gfxCounts').textContent = `Current rows — GFX ${result.counts.gfx}; Superstar templates ${result.counts.superstar}; Arena ${result.counts.arena}`;
    $('gfxSave').disabled = false;
  }

  async function refresh() {
    if (!api) {
      $('gfxWorkspace').textContent = 'Desktop GFX service is unavailable in this app build.';
      return;
    }
    try { renderStatus(await api.status()); }
    catch (error) {
      $('gfxWorkspace').textContent = 'Could not read GFX workspace: ' + (error && error.message || error);
      $('gfxSave').disabled = true;
    }
  }

  $('gfxAutoAssign').addEventListener('click', function () {
    if (!state || !Array.isArray(state.nextIds) || state.nextIds.length < 5) {
      showResult('Load a valid shared MovieDataTable before auto-assigning IDs.', null, true);
      return;
    }
    fields.forEach(([key], index) => { $('gfx' + key[0].toUpperCase() + key.slice(1) + 'Id').value = String(state.nextIds[index]); });
    showResult('Assigned the first five IDs from Aurora’s compatible six-ID sequence.', { ids: state.nextIds.slice(0, 5) }, false);
  });

  $('gfxCreateTemplate').addEventListener('change', function () {
    $('gfxWrestlerId').disabled = !this.checked;
    if (!this.checked) $('gfxWrestlerId').value = '';
  });

  $('gfxSave').addEventListener('click', async function () {
    if (!api) return;
    const name = $('gfxName').value.trim();
    const payload = { name };
    for (const [key] of fields) {
      const idText = $('gfx' + key[0].toUpperCase() + key.slice(1) + 'Id').value.trim();
      const hashText = $('gfx' + key[0].toUpperCase() + key.slice(1) + 'Hash').value;
      if (idText && !/^\d+$/.test(idText)) {
        showResult(`Check the media ID for ${key}.`, null, true);
        return;
      }
      const mediaId = idText ? Number(idText) : 0;
      if (!Number.isSafeInteger(mediaId) || mediaId < 0 || mediaId > 0xFFFFFFFF) {
        showResult(`Media ID for ${key} must be from 0 to 4294967295.`, null, true);
        return;
      }
      if (mediaId === 0) {
        payload[key] = { mediaId: 0, bk2Hash: '0000000000000000' };
        continue;
      }
      let hash;
      if (hashText.trim()) {
        try { hash = window.AuroraGfxHash.parseBk2Hash(hashText); }
        catch (error) {
          showResult(`${error.message} (${key})`, null, true);
          return;
        }
      } else {
        hash = '0000000000000000';
      }
      payload[key] = { mediaId, bk2Hash: hash };
    }
    if (!fields.some(([key]) => payload[key].mediaId > 0)) {
      showResult('Enter at least one media ID greater than zero.', null, true);
      return;
    }
    if ($('gfxCreateTemplate').checked) {
      const wrestlerId = $('gfxWrestlerId').value.trim();
      if (!/^\d+$/.test(wrestlerId) || Number(wrestlerId) > 65535) {
        showResult('Enter a wrestler ID from 0 to 65535 for the Superstar GFX template.', null, true);
        return;
      }
      payload.superstarTemplate = {
        wrestlerId: Number(wrestlerId),
        titantronId: payload.titantron.mediaId,
        bannerId: payload.banner.mediaId,
        stageId: payload.stage.mediaId,
        apronId: payload.apron.mediaId,
        barricadeId: payload.barricade.mediaId
      };
    }
    $('gfxSave').disabled = true;
    const selectedCategories = fields.filter(([key]) => payload[key].mediaId > 0).map(([key]) => key);
    showResult(payload.superstarTemplate
      ? `Adding ${selectedCategories.length} GFX registration(s), shared English name, and Superstar template…`
      : `Adding ${selectedCategories.length} GFX registration(s) and shared English name…`, null, false);
    try {
      const result = await api.save(payload);
      showResult(`Added ${result.addedCategories.join(', ')} for “${result.name}” (SDB name ID ${result.nameId}).`, result, false);
      await refresh();
      $('gfxName').value = '';
    } catch (error) {
      showResult(error && error.message || String(error), null, true);
      await refresh();
    }
  });

  let gfxFieldListing = null;
  let gfxFieldPick = null;

  function renderFieldRows() {
    const table = Number($('gfxFieldTable').value) || 0;
    const rows = ((gfxFieldListing && gfxFieldListing.fields) || []).filter((row) => row.table === table).slice(0, 300);
    $('gfxFieldRows').innerHTML = rows.map((row) => {
      const shown = row.structural ? 'reference (offset)' : String(row.value);
      return '<tr data-table="' + row.table + '" data-field="' + row.field + '" data-width="' + row.width
        + '" data-structural="' + (row.structural ? '1' : '0') + '"><td>' + row.table + '</td><td>' + row.field
        + '</td><td>' + row.width + '</td><td>' + shown + '</td></tr>';
    }).join('') || '<tr><td colspan="4">No fields for that table offset.</td></tr>';
    $('gfxFieldNote').textContent = rows.length
      ? rows.length + ' field(s) shown for table ' + table + '.'
      : 'No addressable field at that table offset.';
  }

  async function listGfxFields() {
    try {
      $('gfxFieldNote').textContent = 'Reading MovieDataTable…';
      gfxFieldListing = await api.listFields();
      renderFieldRows();
    } catch (error) { showResult(error && error.message || String(error), null, true); }
  }

  function selectGfxField(tr) {
    gfxFieldPick = {
      table: Number(tr.getAttribute('data-table')),
      field: Number(tr.getAttribute('data-field')),
      width: Number(tr.getAttribute('data-width')),
      structural: tr.getAttribute('data-structural') === '1'
    };
    const slots = gfxFieldPick.width > 4 && gfxFieldPick.width % 4 === 0 ? gfxFieldPick.width / 4 : 0;
    $('gfxFieldSlot').value = slots ? '0' : '';
    $('gfxFieldSlot').disabled = !slots;
    $('gfxFieldNote').textContent = gfxFieldPick.structural
      ? 'Field ' + gfxFieldPick.field + ' is a table or vector reference; the file stores an offset there, so it cannot be typed as data.'
      : 'Field ' + gfxFieldPick.field + ' selected (' + gfxFieldPick.width + ' bytes).';
  }

  async function saveGfxField() {
    try {
      if (!gfxFieldPick) throw new Error('Select a field row first.');
      const raw = String($('gfxFieldValue').value || '').trim();
      if (!raw) throw new Error('Enter a new value.');
      const payload = { table: gfxFieldPick.table, field: gfxFieldPick.field };
      const slots = gfxFieldPick.width > 4 && gfxFieldPick.width % 4 === 0 ? gfxFieldPick.width / 4 : 0;
      if (slots) {
        const slot = Number($('gfxFieldSlot').value);
        if (!Number.isInteger(slot) || slot < 0 || slot >= slots) throw new Error('Slot must be 0 to ' + (slots - 1) + '.');
        payload.sub = slot;
      }
      if (/^f:/i.test(raw)) payload.float = Number(raw.slice(2));
      else if (gfxFieldPick.width === 8 && !slots) payload.hash = raw;
      else if (/^0x[0-9a-f]{1,8}$/i.test(raw)) payload.value = parseInt(raw, 16);
      else if (/^[0-9]+$/.test(raw)) payload.value = parseInt(raw, 10);
      else throw new Error('Enter a decimal, 0x hex, f: float, or a path hash.');
      const result = await api.writeField(payload);
      showResult('Saved table ' + result.table + ' field ' + result.field + ' = '
        + (result.readBack && result.readBack.value) + ' · backup kept · movie graph unchanged', result, false);
      await refresh();
      await listGfxFields();
    } catch (error) { showResult(error && error.message || String(error), null, true); }
  }

  $('gfxFieldList').addEventListener('click', listGfxFields);
  $('gfxFieldRows').addEventListener('click', (event) => {
    const tr = event.target && event.target.closest ? event.target.closest('tr') : null;
    if (tr && tr.getAttribute('data-table') !== null) selectGfxField(tr);
  });
  $('gfxFieldSave').addEventListener('click', saveGfxField);

  refresh();
})();
