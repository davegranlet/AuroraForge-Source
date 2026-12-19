(function () {
  'use strict';

  var state = { status: null };

  function byId(id) { return document.getElementById(id); }
  function api() { return window.WWE2K26Desktop && window.WWE2K26Desktop.rosterEditor; }
  function extras() { return window.WWE2K26Desktop && window.WWE2K26Desktop.rosterExtras; }
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }
  function setMessage(text, error) {
    var node = byId('reStatus');
    node.textContent = text || '';
    node.classList.toggle('error-status', Boolean(error));
  }
  function readNumber(id) {
    var value = Number(byId(id).value);
    if (!Number.isFinite(value)) throw new Error('Enter a numeric value for ' + id + '.');
    return value;
  }
  function fillSelect(id, values, label) {
    var select = byId(id);
    select.innerHTML = values.map(function (value) {
      return '<option value="' + escapeHtml(value) + '">' + escapeHtml(label ? label(value) : value) + '</option>';
    }).join('');
    select.disabled = values.length === 0;
  }

  function renderStatus(status) {
    state.status = status;
    byId('reStatusPanel').hidden = false;
    byId('reRoot').textContent = status.payloadRoot;
    byId('reSharedSdb').textContent = status.sharedSdb && status.sharedSdb.engSdb || 'not configured';
    var labels = {
      arena: 'Arena slots',
      charmapping: 'Character mapping',
      charprofiletable: 'Character profile table',
      charprofilepro: 'Character profile pro',
      facetextures: 'Face textures',
      teams: 'Teams and stables',
      cammove: 'CAM move data',
      charmoveset: 'Character movesets'
    };
    byId('reTables').innerHTML = Object.keys(labels).map(function (action) {
      var table = status.tables[action];
      return '<div class="re-table-card"><strong>' + escapeHtml(labels[action]) + '</strong><small class="' + (table.exists ? 'ok' : 'missing') + '">' + (table.exists ? table.count.toLocaleString() + ' rows · ' + table.bytes.toLocaleString() + ' bytes' : 'Missing in this project') + '</small><small>' + escapeHtml(table.relativePath || '') + '</small>' + (table.error ? '<small class="missing">' + escapeHtml(table.error) + '</small>' : '') + '</div>';
    }).join('');

    var arenas = status.tables.arena;
    fillSelect('arenaTemplateId', arenas.ids || [], function (id) { return 'Arena ' + id; });
    byId('arenaApply').disabled = !arenas.exists || !arenas.nameTableExists || !(arenas.ids || []).length;
    byId('arenaHint').textContent = arenas.error || (!arenas.exists ? 'Arena/ArenaData.jsfb is required.' : !arenas.nameTableExists ? 'Sdb/ENG.sdb is required to create the name.' : 'Stage, models, thumbnail, and show assets are separate work.');
    fillSelect('arenaRenameId', arenas.ids || [], function (id) { return 'Arena ' + id; });
    byId('arenaRenameApply').disabled = !arenas.exists || !arenas.nameTableExists || !(arenas.ids || []).length;
    byId('arenaRenameHint').textContent = arenas.error || (!arenas.exists ? 'Arena/ArenaData.jsfb is required.' : !arenas.nameTableExists ? 'Sdb/ENG.sdb is required to create the replacement name.' : 'Renaming leaves the old SDB string in place.');

    var mapping = status.tables.charmapping;
    renderRosterList(mapping.rosterSlots || [], mapping.rosterNames || {});
    fillSelect('wsTemplateId', mapping.ids || [], function (id) { return 'ID ' + id; });
    byId('wsProfileTable').disabled = !status.tables.charprofiletable.exists;
    byId('wsProfilePro').disabled = !status.tables.charprofilepro.exists;
    byId('wsFaceTexture').disabled = !status.tables.facetextures.exists;
    byId('wsHint').textContent = mapping.exists ? '' : 'CharacterMapping.jsfb is required.';
    byId('wsApply').disabled = !mapping.exists || !(mapping.ids || []).length;
    if (mapping.exists && !status.sharedSdb.exists) byId('wsHint').textContent = 'Set the shared ModsGoHere folder to create a readable name; slot rows can still be cloned without one.';
    byId('deleteWrestlerPanel').hidden = !mapping.exists;
    updateDeleteSlotState();

    var mappingRows = mapping.entries || [];
    fillSelect('cmRow', mappingRows.map(function (row) { return row.rowIndex; }), function (index) {
      var row = mappingRows.find(function (item) { return item.rowIndex === Number(index); });
      return 'Row ' + index + ' · Wrestler ' + (row ? row.wrestlerId : '?') + (row && row.name ? ' · ' + row.name : '');
    });
    byId('characterMappingEditor').hidden = !mapping.exists;
    byId('cmSave').disabled = !mappingRows.length;
    byId('cmSaveNew').disabled = !mappingRows.length;
    byId('cmReplaceApply').disabled = !mappingRows.length;
    byId('cmHint').textContent = 'Only fields present in the selected row can be changed. The source row shape is preserved.';
    renderCharacterMappingFields();

    var details = status.tables.charprofiletable.exists ? status.tables.charprofiletable : status.tables.charprofilepro;
    fillSelect('attributeWrestler', status.tables.charprofiletable.ids || [], function (id) { return 'Wrestler ' + id; });
    fillSelect('evWrestler',status.tables.charprofiletable.ids||[],function(id){return 'Wrestler '+id;});
    invalidateEntVic();
    byId('attributeLoad').disabled = !status.tables.charprofiletable.exists;
    invalidateAttributes();
    fillSelect('cdTemplateId', details.ids || [], function (id) { return 'ID ' + id; });
    byId('cdProfileTable').disabled = !status.tables.charprofiletable.exists;
    byId('cdProfilePro').disabled = !status.tables.charprofilepro.exists;
    byId('cdApply').disabled = !details.exists || !(details.ids || []).length || (!status.tables.charprofiletable.exists && !status.tables.charprofilepro.exists);

    var teams = status.tables.teams;
    fillSelect('teamTemplateId', teams.ids || [], function (id) { return 'Team ' + id; });
    byId('teamApply').disabled = !teams.exists || !(teams.ids || []).length;

    var faces = status.tables.facetextures;
    fillSelect('renderTemplateId', faces.ids || [], function (id) { return 'Face ' + id; });
    byId('renderApply').disabled = !faces.exists || !(faces.ids || []).length;

    var movesets = status.tables.charmoveset;
    fillSelect('msWrestler', (movesets.wrestlers || []).map(function (item) { return item.id; }), function (id) { return 'Wrestler ' + id; });
    byId('msApply').disabled = !movesets.exists || !(movesets.wrestlers || []).length;
    updateMovesetSlots();

    var cammove = status.tables.cammove;
    fillSelect('mdShape', (cammove.shapes || []).map(function (shape) { return shape.vsize + ':' + shape.osize; }), function (value) {
      var shape = (cammove.shapes || []).find(function (item) { return item.vsize + ':' + item.osize === value; });
      return value + ' · ' + (shape ? shape.count.toLocaleString() : '0') + ' rows';
    });
    byId('mdApply').disabled = !cammove.exists || !(cammove.shapes || []).length;
    updateMoveTemplates();

    var attireRows = status.attires && status.attires.entries || [];
    var attireIds = Array.from(new Set(attireRows.filter(function (row) { return row.rosterId !== null; }).map(function (row) { return row.rosterId; }))).sort(function (a, b) { return a - b; });
    fillSelect('attireWrestler', attireIds, function (id) { return 'Wrestler ' + id; });
    fillSelect('attireEditWrestler', attireIds, function (id) { return 'Wrestler ' + id; });
    byId('attireInventoryHint').textContent = !status.attires || !status.attires.exists
      ? 'Characters/CostumesTable.jsfb is required.'
      : (status.attires.error || (status.attires.unreadableRows ? status.attires.unreadableRows + ' unreadable table row(s).' : 'Measured costume links. Use the form below for supported native attire intake.'));
    byId('attires').hidden = false;
    renderAttireInventory();
    renderAttireEditRows();

    fillSelect('addAttireWrestler', status.tables.charprofiletable.ids || [], function (id) { return 'Wrestler ' + id; });
    byId('addAttireCheck').disabled = !status.attires.exists || !status.tables.charmapping.exists || !status.tables.charprofiletable.exists || !status.sharedSdb.exists;
    byId('addAttireSave').disabled = true;

    setMessage('Loaded ' + status.payloadRoot + '.', false);
  }

  function renderAttireInventory() {
    var inventory = state.status && state.status.attires;
    var selectedWrestler = byId('attireWrestler').value;
    var wrestlerId = Number(selectedWrestler);
    var entries = inventory && inventory.entries || [];
    var selected = selectedWrestler === '' ? [] : entries.filter(function (row) { return row.rosterId === wrestlerId; });
    byId('attireInventoryCount').textContent = selectedWrestler !== '' ? selected.length + ' CostumesTable row(s) for wrestler ' + wrestlerId + '. Missing optional values are shown as “not set”; they are not inferred.' : 'Choose a wrestler to inspect linked CostumesTable rows.';
    byId('attireInventoryRows').innerHTML = selected.map(function (row) {
      var link = row.linkId === null ? 'not set' : '0x' + (row.linkId >>> 0).toString(16).toUpperCase().padStart(8, '0');
      return '<div class="re-roster-id">Row ' + escapeHtml(row.row) + ' · attire_num ' + escapeHtml(row.attireNum === null ? 'not set' : row.attireNum) + ' · link_id ' + escapeHtml(link) + ' · unk_1 ' + escapeHtml(row.unk1 === null ? 'not set' : row.unk1) + '</div>';
    }).join('') || '<small>No rows for this wrestler ID.</small>';
  }

  function renderAttireEditRows() {
    var inventory = state.status && state.status.attires;
    var selected = byId('attireEditWrestler').value;
    var wrestlerId = Number(selected);
    var rows = (inventory && inventory.entries || []).filter(function (row) {
      return selected !== '' && row.rosterId === wrestlerId && row.linkId !== null && row.attireNum !== null && row.attireNum !== undefined;
    });
    state.attireEditRows = rows;
    var select = byId('attireEditRow');
    var previous = select.value;
    select.innerHTML = rows.map(function (row) {
      var link = '0x' + (row.linkId >>> 0).toString(16).toUpperCase().padStart(8, '0');
      return '<option value="' + escapeHtml(row.row) + '">Row ' + escapeHtml(row.row) + ' · attire ' + escapeHtml(row.attireNum === 0 ? '0 (default)' : row.attireNum) + ' · link ' + link + '</option>';
    }).join('') || '<option value="">No measurable costume row</option>';
    select.disabled = rows.length === 0;
    select.value = rows.some(function (row) { return String(row.row) === previous; }) ? previous : (rows.length ? String(rows[0].row) : '');
    var bridge = extras();
    var selectedRow = selectedAttireEditRow();
    byId('attireDuplicateApply').disabled = !bridge || rows.length === 0;
    byId('attireRemoveApply').disabled = !bridge || !selectedRow || !(selectedRow.attireNum >= 1);
    byId('attireEditHint').textContent = rows.some(function (row) { return row.attireNum >= 1; })
      ? (bridge ? 'Duplicate writes the three registration tables; remove refuses the default slot and any row whose link is missing from the mapping or profile table.' : 'The roster extras bridge is unavailable; restart the desktop app.')
      : 'No alternate attire row to change; slot 0 is the default attire.';
  }

  function selectedAttireEditRow() {
    var rowIndex = Number(byId('attireEditRow').value);
    return (state.attireEditRows || []).find(function (row) { return row.row === rowIndex; }) || null;
  }

  async function duplicateAttireEntry() {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    if (!extras()) return setMessage('The roster extras bridge is unavailable; restart the desktop app.', true);
    if (!state.status) return setMessage('Choose a project folder first.', true);
    var row = selectedAttireEditRow();
    if (!row) return setMessage('Choose a CostumesTable row to duplicate.', true);
    var payload = {
      wrestlerId: Number(byId('attireEditWrestler').value),
      sourceAttireNum: row.attireNum,
      copyProject: Boolean(byId('attireWorkOnCopy') && byId('attireWorkOnCopy').checked)
    };
    var slot = byId('attireDupSlot').value.trim();
    var notice = '';
    try {
      if (slot) payload.targetAttireNum = readNumber('attireDupSlot');
      byId('attireDuplicateApply').disabled = true;
      var result = await extras().duplicateAttire(payload);
      showResult('Duplicated attire ' + result.duplicate.sourceAttireNum + ' as slot ' + result.duplicate.attireNum + ' (link ' + result.duplicate.linkId + ')', result);
      notice = (result.copyRoot ? 'Saved into the project copy ' + result.copyRoot + '; the original project is untouched. ' : 'Saved three registration tables. Backup: ' + result.backupDir + '. ') + 'Shared SDB unchanged.';
      var refreshed = await api().status();
      if (refreshed) renderStatus(refreshed);
    } catch (error) {
      notice = error.message;
      setMessage(error.message, true);
    } finally {
      renderAttireEditRows();
      if (notice) byId('attireEditHint').textContent = notice;
    }
  }

  async function removeAttireEntry() {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    if (!extras()) return setMessage('The roster extras bridge is unavailable; restart the desktop app.', true);
    if (!state.status) return setMessage('Choose a project folder first.', true);
    var row = selectedAttireEditRow();
    if (!row) return setMessage('Choose a CostumesTable row to remove.', true);
    if (!(row.attireNum >= 1)) return setMessage('The default attire (slot 0) cannot be removed.', true);
    var notice = '';
    try {
      byId('attireRemoveApply').disabled = true;
      var result = await extras().removeAttire({
        wrestlerId: Number(byId('attireEditWrestler').value),
        costumeRow: row.row,
        expectedLinkId: row.linkId >>> 0,
        expectedAttireNum: row.attireNum,
        copyProject: Boolean(byId('attireWorkOnCopy') && byId('attireWorkOnCopy').checked)
      });
      showResult('Removed attire ' + result.removal.attireNum + ' (link ' + result.removal.linkId + ')', result);
      notice = (result.copyRoot ? 'Removed the rows in the project copy ' + result.copyRoot + '; the original project is untouched. ' : 'Removed the three registration rows. Backup: ' + result.backupDir + '. ') + 'Outfit files and shared SDB unchanged.';
      var refreshed = await api().status();
      if (refreshed) renderStatus(refreshed);
    } catch (error) {
      notice = error.message;
      setMessage(error.message, true);
    } finally {
      renderAttireEditRows();
      if (notice) byId('attireEditHint').textContent = notice;
    }
  }

  function deleteSlotInfo(wrestlerId) {
    var status = state.status;
    if (!status) return null;
    var mapping = status.tables.charmapping || {};
    var names = mapping.rosterNames || {};
    var rows = (mapping.entries || []).filter(function (row) { return row.wrestlerId === wrestlerId; });
    var costumes = ((status.attires && status.attires.entries) || []).filter(function (row) { return row.rosterId === wrestlerId; });
    var hit = names[String(wrestlerId)];
    return { rows: rows, costumes: costumes, name: hit ? hit.name : null };
  }

  // The delete control stays disabled until the typed confirmation matches the
  // ID in the box, so a single stray click cannot remove a registration. It also
  // reports the measured attire/costume rows before anything is sent.
  function updateDeleteSlotState() {
    var panel = byId('deleteWrestlerPanel');
    if (!state.status) { panel.hidden = true; return; }
    var mapping = state.status.tables.charmapping || {};
    panel.hidden = !mapping.exists;
    var hint = byId('deleteWrestlerHint');
    var apply = byId('deleteWrestlerApply');
    apply.disabled = true;
    var idText = byId('deleteWrestlerId').value.trim();
    var wrestlerId = Number(idText);
    if (!idText || !Number.isInteger(wrestlerId) || wrestlerId < 0 || wrestlerId > 65535) {
      hint.textContent = 'Enter the wrestler ID to inspect it.';
      return;
    }
    if (wrestlerId < 100 || wrestlerId === 65535) {
      hint.textContent = 'Wrestler ID ' + wrestlerId + ' is a protected/default slot and cannot be deleted.';
      return;
    }
    var info = deleteSlotInfo(wrestlerId);
    if (!info || !info.rows.length) {
      hint.textContent = 'No CharacterMapping row for wrestler ' + wrestlerId + ' in this project.';
      return;
    }
    var attires = info.rows.map(function (row) {
      return row.fields && row.fields.attireNum !== undefined ? row.fields.attireNum : 0;
    });
    var removeAll = Boolean(byId('deleteWrestlerRemoveAll').checked);
    hint.textContent = 'Wrestler ' + wrestlerId + (info.name ? ' (' + info.name + ')' : '')
      + ' has ' + info.rows.length + ' CharacterMapping attire row(s) [' + attires.join(', ') + '] and '
      + info.costumes.length + ' CostumesTable row(s).';
    if (info.rows.length > 1 && !removeAll) {
      hint.textContent += ' Check "delete every attire" to continue.';
      return;
    }
    if (!extras()) {
      hint.textContent += ' The roster extras bridge is unavailable; restart the desktop app.';
      return;
    }
    var typed = byId('deleteWrestlerConfirm').value.replace(/\s+/g, ' ').trim();
    if (typed !== 'DELETE ' + wrestlerId) {
      hint.textContent += ' Type DELETE ' + wrestlerId + ' to confirm.';
      return;
    }
    apply.disabled = false;
  }

  async function deleteWrestlerSlotEntry() {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    if (!extras()) return setMessage('The roster extras bridge is unavailable; restart the desktop app.', true);
    if (!state.status) return setMessage('Choose a project folder first.', true);
    var wrestlerId = Number(byId('deleteWrestlerId').value);
    if (!Number.isInteger(wrestlerId) || wrestlerId < 0 || wrestlerId > 65535) return setMessage('Enter the wrestler ID to delete.', true);
    if (wrestlerId < 100 || wrestlerId === 65535) return setMessage('Wrestler ID ' + wrestlerId + ' is a protected/default slot and cannot be deleted.', true);
    var typed = byId('deleteWrestlerConfirm').value.replace(/\s+/g, ' ').trim();
    if (typed !== 'DELETE ' + wrestlerId) return setMessage('Type DELETE ' + wrestlerId + ' exactly to confirm.', true);
    var info = deleteSlotInfo(wrestlerId);
    if (!info || !info.rows.length) return setMessage('No CharacterMapping row for wrestler ' + wrestlerId + ' in this project.', true);
    var removeAll = Boolean(byId('deleteWrestlerRemoveAll').checked);
    if (info.rows.length > 1 && !removeAll) return setMessage('Wrestler ' + wrestlerId + ' still has ' + info.rows.length + ' attires; check "delete every attire" to continue.', true);
    var notice = '';
    try {
      byId('deleteWrestlerApply').disabled = true;
      var result = await extras().deleteWrestlerSlot({
        wrestlerId: wrestlerId,
        expectedWrestlerId: wrestlerId,
        removeAll: removeAll,
        copyProject: Boolean(byId('deleteWrestlerWorkOnCopy').checked)
      });
      showResult('Deleted wrestler slot ' + wrestlerId, result);
      byId('deleteWrestlerConfirm').value = '';
      var refreshed = await api().status();
      if (refreshed) renderStatus(refreshed);
      notice = (result.copyRoot
        ? 'Deleted the slot in the project copy ' + result.copyRoot + '; the original project is untouched. '
        : 'Deleted the slot. Journal: ' + result.journalFile + '. ')
        + 'Shared SDB, movesets, entrance/victory data and asset files unchanged.';
    } catch (error) {
      notice = error.message;
      setMessage(error.message, true);
    } finally {
      updateDeleteSlotState();
      if (notice) byId('deleteWrestlerHint').textContent = notice;
    }
  }

  function renderRosterList(ids, names) {
    var panel = byId('rosterListPanel');
    panel.hidden = false;
    var entries = ids.map(function (id) {
      var hit = names && names[String(id)];
      return { id: id, name: hit ? hit.name : null };
    });
    panel.dataset.slots = JSON.stringify(entries);
    filterRosterList();
  }

  var characterMappingFieldLabels = {
    wrestlerId: 'Wrestler ID (u16)', newUnk2: 'Unknown field 1 (u32)', attireNum: 'Attire number (u8)',
    characterFolderHash: 'Character folder hash (u64)', attireFolderHash: 'Attire folder hash (u64)',
    basemodelMdlHash: 'Base model MDL hash (u64)', basemodelMtlsHash: 'Base model MTLS hash (u64)',
    attireMdlHash: 'Attire MDL hash (u64)', attireMtlsHash: 'Attire MTLS hash (u64)',
    casBasemodelMdlHash: 'CAS base model MDL hash (u64)', unk9: 'Unknown field 9 (u8)',
    unk10: 'Unknown field 10 (u8)', unk11: 'Unknown field 11 (u64)'
  };

  function renderCharacterMappingFields() {
    var rows = state.status && state.status.tables.charmapping.entries || [];
    var row = rows.find(function (item) { return item.rowIndex === Number(byId('cmRow').value); });
    var container = byId('cmFields');
    if (!row) {
      container.innerHTML = '';
      byId('cmSave').disabled = true;
      byId('cmReplaceApply').disabled = true;
      byId('cmReplaceHint').textContent = 'Choose a mapping row.';
      return;
    }
    container.innerHTML = Object.keys(characterMappingFieldLabels).map(function (key) {
      var present = Object.prototype.hasOwnProperty.call(row.fields, key);
      if (!present) return '<label>' + escapeHtml(characterMappingFieldLabels[key]) + '<input type="text" disabled value="not present in this row"></label>';
      return '<label>' + escapeHtml(characterMappingFieldLabels[key]) + '<input data-charmap-field="' + escapeHtml(key) + '" type="text" required value="' + escapeHtml(row.fields[key]) + '"></label>';
    }).join('');
    byId('cmSave').disabled = false;
    byId('cmReplaceApply').disabled = false;
    byId('cmReplaceHint').textContent = 'Row ' + row.rowIndex + ' currently holds wrestler ID ' + (row.fields.wrestlerId === undefined ? '(not readable)' : row.fields.wrestlerId) + '.';
  }

  async function saveCharacterMapping() {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    var rows = state.status && state.status.tables.charmapping.entries || [];
    var row = rows.find(function (item) { return item.rowIndex === Number(byId('cmRow').value); });
    if (!row) return setMessage('Choose a readable CharacterMapping row.', true);
    var values;
    try { values = readCharacterMappingForm(); }
    catch (error) { return setMessage(error.message, true); }
    try {
      var result = await api().applyCharacterMappingEdit({ rowIndex: row.rowIndex, expectedWrestlerId: row.wrestlerId, values: values });
      showResult('Saved CharacterMapping row ' + row.rowIndex, result.operation);
      var refreshed = await api().status();
      if (refreshed) renderStatus(refreshed);
    } catch (error) { setMessage(error.message, true); }
  }

  function readCharacterMappingForm() {
    var values = {};
    var inputs = document.querySelectorAll('[data-charmap-field]');
    for (var i = 0; i < inputs.length; i += 1) {
      if (!inputs[i].value.trim()) throw new Error('Every shown field must have a value. Use 0 to clear a numeric field.');
      values[inputs[i].dataset.charmapField] = inputs[i].value.trim();
    }
    return values;
  }

  async function saveNewCharacterMapping() {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    var rows = state.status && state.status.tables.charmapping.entries || [];
    var row = rows.find(function (item) { return item.rowIndex === Number(byId('cmRow').value); });
    if (!row) return setMessage('Choose a readable CharacterMapping row to clone.', true);
    try {
      var values = readCharacterMappingForm();
      var result = await api().applyCharacterMappingNew({
        templateRowIndex: row.rowIndex,
        newId: readNumber('cmNewId'),
        values: values
      });
      showResult('Created CharacterMapping row for wrestler ' + result.operation.newId, result.operation);
      var refreshed = await api().status();
      if (refreshed) renderStatus(refreshed);
    } catch (error) { setMessage(error.message, true); }
  }

  async function replaceCharacterMappingId() {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    var rows = state.status && state.status.tables.charmapping.entries || [];
    var row = rows.find(function (item) { return item.rowIndex === Number(byId('cmRow').value); });
    if (!row) return setMessage('Choose a readable CharacterMapping row.', true);
    var text = byId('cmReplaceId').value.trim();
    if (!text) return setMessage('Enter the replacement wrestler ID.', true);
    var replacement = Number(text);
    if (!Number.isInteger(replacement) || replacement < 0 || replacement > 65535) return setMessage('The replacement wrestler ID must be an integer from 0 to 65535.', true);
    if (replacement === row.wrestlerId) return setMessage('Row ' + row.rowIndex + ' already holds wrestler ID ' + row.wrestlerId + '.', true);
    try {
      var bridge = extras();
      var result = bridge && bridge.assignWrestlerSlot
        ? await bridge.assignWrestlerSlot({
          operation: 'replace-wrestler-id',
          rowIndex: row.rowIndex,
          expectedWrestlerId: row.wrestlerId,
          newWrestlerId: replacement
        })
        : await api().applyCharacterMappingEdit({
          operation: 'replace-wrestler-id',
          rowIndex: row.rowIndex,
          expectedWrestlerId: row.wrestlerId,
          newWrestlerId: replacement
        });
      showResult('Replaced wrestler ID ' + result.operation.previousWrestlerId + ' with ' + result.operation.wrestlerId + ' on CharacterMapping row ' + result.operation.rowIndex, result.operation);
      var checked = result.operation.collisionTablesChecked || [];
      if (checked.length) byId('cmReplaceHint').textContent = 'ID ' + result.operation.wrestlerId + ' was free in ' + checked.map(function (item) { return item.label; }).join(', ') + '. Same-table duplicates are also refused.';
      byId('cmReplaceId').value = '';
      var refreshed = await api().status();
      if (refreshed) renderStatus(refreshed);
    } catch (error) { setMessage(error.message, true); }
  }

  function filterRosterList() {
    var slots = JSON.parse(byId('rosterListPanel').dataset.slots || '[]');
    var query = byId('rosterFilter').value.trim().toLowerCase();
    var filtered = slots.filter(function (slot) {
      return !query || String(slot.id).indexOf(query) !== -1 || (slot.name && slot.name.toLowerCase().indexOf(query) !== -1);
    });
    var named = slots.filter(function (slot) { return Boolean(slot.name); }).length;
    byId('rosterListCount').textContent = filtered.length.toLocaleString() + ' of ' + slots.length.toLocaleString()
      + ' roster slots shown · ' + named.toLocaleString() + ' resolved to a readable name; unresolved slots fall back to the ID.';
    byId('rosterList').innerHTML = filtered.map(function (slot) {
      return '<div class="re-roster-id">ID ' + escapeHtml(slot.id) + (slot.name ? ' · ' + escapeHtml(slot.name) : '') + '</div>';
    }).join('');
  }

  function updateMovesetSlots() {
    state.movesetVersion = (state.movesetVersion || 0) + 1;
    state.moveset = null;
    byId('msDocument').value = '';
    byId('msDocument').disabled = true;
    ['msApply','msImport','msExport'].forEach(function(id){byId(id).disabled=true;});
    byId('msLoad').disabled = byId('msWrestler').disabled;
    byId('msHint').textContent = 'Load the selected wrestler before editing or importing.';
  }

  function movesetSelection(version,id) {
    return version === state.movesetVersion && id === readNumber('msWrestler');
  }

  function invalidateEntVic(){state.evVersion=(state.evVersion||0)+1;state.ev=null;state.evChecked=null;byId('evDocument').value='';byId('evDocument').disabled=true;byId('evLoad').disabled=byId('evWrestler').disabled;['evImport','evExport','evCheck','evSave'].forEach(function(id){byId(id).disabled=true;});byId('evHint').textContent='Load a profile to begin.';}
  async function entVicAction(action){
    if(state.evBusy)return;
    var version=state.evVersion,id=readNumber('evWrestler'),text=byId('evDocument').value;
    state.evBusy=true;['evLoad','evImport','evExport','evCheck','evSave'].forEach(function(key){byId(key).disabled=true;});
    function current(){return version===state.evVersion&&id===readNumber('evWrestler');}
    try{
      if(action==='load'){
        var loaded=await api().readEntVic(id);if(!current())return;
        state.ev=loaded;state.evChecked=null;byId('evDocument').value=JSON.stringify(loaded.document,null,2);byId('evDocument').disabled=false;byId('evHint').textContent='Loaded. Import or edit, then Check Transfer.'+(loaded.missingTemplates?.length?' Missing templates will be created: '+loaded.missingTemplates.join(', ')+'.':'');
      }else{
        if(!state.ev)throw new Error('Load a profile first.');
        if(action==='import'){
          var imported=await api().importEntVic();if(imported.canceled||!current())return;
          if(text!==byId('evDocument').value)throw new Error('Form changed during import; your edits were retained.');
          byId('evDocument').value=JSON.stringify(imported.document,null,2);state.evChecked=null;byId('evHint').textContent='Imported into the form. Check Transfer before saving.';
        }else if(action==='export'){
          var exported=await api().exportEntVic(JSON.parse(text));if(!exported.canceled&&current())showResult('Exported entrance/victory JSON',exported);
        }else{
          if(action==='save'&&state.evChecked!==text)throw new Error('Check the current transfer before saving.');
          var result=await api()[action==='save'?'saveEntVic':'previewEntVic']({wrestlerId:id,expectedHashes:state.ev.hashes,document:JSON.parse(text)});
          if(!current())return;
          if(action==='check'){
            if(text!==byId('evDocument').value)throw new Error('Form changed during checking; check again.');
            state.evChecked=text;byId('evHint').textContent='Transfer checked. Save Linked Files applies all four project files with backups.';
          }else{
            state.ev=result;state.evChecked=null;
            if(text===byId('evDocument').value)byId('evDocument').value=JSON.stringify(result.document,null,2);
            byId('evHint').textContent='Saved linked files with verified backups. Newer form edits, if any, remain unsaved.'+(result.studioProjectWarning?' '+result.studioProjectWarning:'');
          }
          showResult(action==='save'?'Saved entrance/victory profile':'Checked entrance/victory transfer',result);
        }
      }
    }catch(error){setMessage(error.message,true);}
    finally{state.evBusy=false;byId('evLoad').disabled=byId('evWrestler').disabled;['evImport','evExport','evCheck'].forEach(function(key){byId(key).disabled=!state.ev;});byId('evSave').disabled=!state.ev||state.evChecked!==byId('evDocument').value;}
  }

  async function movesetAction(action) {
    if(state.movesetBusy)return;
    var version=state.movesetVersion,id=readNumber('msWrestler'),submittedText=byId('msDocument').value;
    state.movesetBusy=true;
    ['msLoad','msImport','msExport','msApply'].forEach(function(key){byId(key).disabled=true;});
    try {
      if(action==='load') {
        var loaded=await api().readMoveset(id);
        if(!movesetSelection(version,id))return;
        state.moveset=loaded;
        byId('msDocument').value=JSON.stringify(loaded.document,null,2);
        byId('msDocument').disabled=false;
        ['msApply','msImport','msExport'].forEach(function(key){byId(key).disabled=false;});
        byId('msHint').textContent='Loaded wrestler '+id+'. Save writes only this wrestler’s moveset; a backup is retained.';
      } else {
        if(!state.moveset)throw new Error('Load the selected moveset first.');
        if(action==='import') {
          var imported=await api().importMoveset({document:JSON.parse(submittedText),mode:byId('msImportMode').value});
          if(imported.canceled||!movesetSelection(version,id))return;
          if(byId('msDocument').value!==submittedText)throw new Error('Moveset form changed while importing. Your edits were retained; retry import when ready.');
          byId('msDocument').value=JSON.stringify(imported.document,null,2);
          var importLabel=imported.format==='tribute'?'named moveset JSON':imported.format==='aurora'?'complete Aurora graph JSON':'moveset JSON';
          var warnings=Array.isArray(imported.warnings)?imported.warnings.join('; '):String(imported.warnings||'');
          byId('msHint').textContent='Imported '+importLabel+' into the form. Review, then Save to apply to wrestler '+id+'.'+(warnings?' Warnings: '+warnings:'');
        } else if(action==='export') {
          var exported=await api().exportMoveset({document:JSON.parse(submittedText),format:byId('msFormat').value});
          if(!exported.canceled)showResult('Exported moveset JSON',exported);
        } else {
          var saved=await api().saveMoveset({wrestlerId:id,expectedSha256:state.moveset.sha256,document:JSON.parse(submittedText)});
          if(!movesetSelection(version,id))return;
          state.moveset=saved;
          var newerEdits=byId('msDocument').value!==submittedText;
          if(!newerEdits)byId('msDocument').value=JSON.stringify(saved.document,null,2);
          byId('msHint').textContent='Saved wrestler '+id+'. '+(newerEdits?'Newer form edits remain unsaved. ':'')+'Verified backup: '+saved.backup+(saved.studioProjectWarning?' '+saved.studioProjectWarning:'');
          showResult('Saved moveset for wrestler '+id,saved);
        }
      }
    }catch(error){setMessage(error.message,true);}
    finally {
      state.movesetBusy=false;
      byId('msLoad').disabled=byId('msWrestler').disabled;
      ['msImport','msExport','msApply'].forEach(function(key){byId(key).disabled=!state.moveset;});
    }
  }

  function updateMoveTemplates() {
    var cammove = state.status && state.status.tables.cammove;
    var key = byId('mdShape').value;
    var shape = (cammove && cammove.shapes || []).find(function (item) { return item.vsize + ':' + item.osize === key; });
    fillSelect('mdTemplateMotion', shape ? shape.samples : [], function (id) { return 'Motion ' + id; });
  }

  function showResult(title, result) {
    byId('reResultPanel').hidden = false;
    var text = title + '\n\n' + JSON.stringify(result, null, 2);
    byId('reResult').textContent = text;
    setMessage(title, false);
  }

  async function chooseFolder() {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    try {
      var result = await api().chooseFolder();
      if (!result || result.canceled) return;
      renderStatus(result);
    } catch (error) { setMessage(error.message, true); }
  }

  async function applySingle(action, payload) {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    try {
      var result = await api().apply({ action: action, payload: payload });
      showResult('Wrote ' + result.operation.label + ' (' + result.operation.bytesBefore.toLocaleString() + ' → ' + result.operation.bytesAfter.toLocaleString() + ' bytes)', result.operation);
      var refreshed = await api().status();
      if (refreshed) renderStatus(refreshed);
    } catch (error) { setMessage(error.message, true); }
  }

  async function applyWrestlerSlot() {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    try {
      var entranceText=byId('wsEntranceTemplateId').value.trim(),victoryText=byId('wsVictoryTemplateId').value.trim();
      if(Boolean(entranceText)!==Boolean(victoryText))throw new Error('Enter both entrance and victory template IDs, or leave both blank.');
      var result = await api().applyWrestlerSlot({
        newId: readNumber('wsNewId'),
        templateId: readNumber('wsTemplateId'),
        ...(entranceText?{entranceTemplateId:readNumber('wsEntranceTemplateId'),victoryTemplateId:readNumber('wsVictoryTemplateId')}:{}),
        name: byId('wsName').value.trim(),
        profileTable: byId('wsProfileTable').checked && !byId('wsProfileTable').disabled,
        profilePro: byId('wsProfilePro').checked && !byId('wsProfilePro').disabled,
        faceTexture: byId('wsFaceTexture').checked && !byId('wsFaceTexture').disabled
      });
      showResult('Created wrestler slot ' + result.newId
        + (result.nameId !== null && result.nameId !== undefined ? ' — ' + result.name + ' (name ID ' + result.nameId + (result.nameReused ? ', reused existing string' : '') + ')' : '')
        + ' with ' + result.operations.length + ' table write(s)', result);
      var refreshed = await api().status();
      if (refreshed) renderStatus(refreshed);
    } catch (error) { setMessage(error.message, true); }
  }

  // ---------------------------------------------------------------- table field editor
  var tfListing = null;
  var tfPick = null;

  function tfRender() {
    var table = Number(byId('tfTable').value) || 0;
    var rows = ((tfListing && tfListing.fields) || []).filter(function (row) { return row.table === table; }).slice(0, 300);
    byId('tfRows').innerHTML = rows.length
      ? '<table class="re-table"><thead><tr><th>Table</th><th>Field</th><th>Width</th><th>Value</th></tr></thead><tbody>' + rows.map(function (row) {
          var shown = row.structural ? 'reference (offset)' : String(row.value);
          return '<tr data-table="' + row.table + '" data-field="' + row.field + '" data-width="' + row.width + '" data-structural="' + (row.structural ? '1' : '0') + '"><td>' + row.table + '</td><td>' + row.field + '</td><td>' + row.width + '</td><td>' + escapeHtml(shown) + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p>No addressable field at that table offset.</p>';
    var note = rows.length + ' field(s) shown for table ' + table + ' of ' + (tfListing ? tfListing.count : 0) + '.';
    if (tfListing && tfListing.truncated) note += ' This table is very large, so the listing is a bounded view of its first ' + tfListing.tables + ' tables.';
    byId('tfNote').textContent = rows.length ? note : 'No addressable field at that table offset.';
  }

  async function tfList() {
    if (!api()) return;
    try {
      byId('tfNote').textContent = 'Reading table fields…';
      tfListing = await api().listTableFields({ key: byId('tfKey').value });
      tfRender();
    } catch (error) { byId('tfNote').textContent = error.message; }
  }

  function tfPickRow(tr) {
    tfPick = {
      table: Number(tr.getAttribute('data-table')),
      field: Number(tr.getAttribute('data-field')),
      width: Number(tr.getAttribute('data-width')),
      structural: tr.getAttribute('data-structural') === '1'
    };
    var slots = tfPick.width > 4 && tfPick.width % 4 === 0 ? tfPick.width / 4 : 0;
    byId('tfSlot').value = slots ? '0' : '';
    byId('tfSlot').disabled = !slots;
    byId('tfSave').disabled = false;
    byId('tfNote').textContent = tfPick.structural
      ? 'Field ' + tfPick.field + ' is a table or vector reference; the file stores an offset there, so it cannot be typed as data.'
      : 'Field ' + tfPick.field + ' selected (' + tfPick.width + ' bytes).';
  }

  async function tfSaveField() {
    if (!tfPick) { byId('tfNote').textContent = 'Select a field row first.'; return; }
    var raw = String(byId('tfValue').value || '').trim();
    if (!raw) { byId('tfNote').textContent = 'Enter a new value.'; return; }
    var width = tfPick.width;
    if (!(width === 1 || width === 2 || width === 4 || width === 8 || (width > 4 && width % 4 === 0))) {
      byId('tfNote').textContent = 'This record is ' + width + ' bytes and has no four-byte slot, so the editor cannot write it. Nothing was changed.';
      return;
    }
    var payload = { key: byId('tfKey').value, table: tfPick.table, field: tfPick.field };
    var slots = width > 4 && width % 4 === 0 ? width / 4 : 0;
    if (slots) {
      var slot = Number(byId('tfSlot').value);
      if (!Number.isInteger(slot) || slot < 0 || slot >= slots) { byId('tfNote').textContent = 'Slot must be 0 to ' + (slots - 1) + '.'; return; }
      payload.sub = slot;
    }
    if (/^f:/i.test(raw)) payload.float = Number(raw.slice(2));
    else if (width === 8 && !slots) payload.hash = raw;
    else if (/^0x[0-9a-f]{1,8}$/i.test(raw)) payload.value = parseInt(raw, 16);
    else if (/^[0-9]+$/.test(raw)) payload.value = parseInt(raw, 10);
    else { byId('tfNote').textContent = 'Enter a decimal, 0x hex, f: float, or a path hash.'; return; }
    try {
      var result = await api().writeTableField(payload);
      if (!result || result.canceled) return;
      if (!result.readBackMatches || !result.originalUnchanged) { byId('tfNote').textContent = 'The copy did not verify; do not use it.'; return; }
      var shown = result.readBack && result.readBack.sub !== undefined ? 'slot ' + result.readBack.sub + ' = ' + result.readBack.value : 'field re-read as ' + result.readBack.value;
      byId('tfNote').textContent = 'Saved ' + result.output + ' · source unchanged · ' + shown + '.';
    } catch (error) { byId('tfNote').textContent = error.message; }
  }

  document.addEventListener('DOMContentLoaded', function () {
    byId('attributeLoad').addEventListener('click', loadAttributes);
    byId('attributeSave').addEventListener('click', saveAttributes);
    if (byId('typeLoad')) byId('typeLoad').addEventListener('click', loadCharacterType);
    if (byId('typeSave')) byId('typeSave').addEventListener('click', saveCharacterType);
    byId('attributeImport').addEventListener('click', importAttributes);
    byId('attributeExport').addEventListener('click', exportAttributes);
    byId('attributeCalculate').addEventListener('click', calculateAttributesRating);
    byId('attributeWrestler').addEventListener('change', invalidateAttributes);

    // Table field editor
    (async function initTableFields() {
      try {
        var tables = await api().tables();
        byId('tfKey').innerHTML = tables.map(function (table) {
          return '<option value="' + escapeHtml(table.key) + '">' + escapeHtml(table.label) + ' (' + escapeHtml(table.relativePath) + ')</option>';
        }).join('');
      } catch (error) { byId('tfNote').textContent = error.message; }
    })();
    byId('tfList').addEventListener('click', tfList);
    byId('tfRows').addEventListener('click', function (event) {
      var tr = event.target && event.target.closest ? event.target.closest('tr') : null;
      if (tr && tr.getAttribute('data-table') !== null) tfPickRow(tr);
    });
    byId('tfSave').addEventListener('click', tfSaveField);
    ['addAttireWrestler', 'addAttireName', 'addAttireFolder', 'addAttireSlot', 'addAttireRender', 'addAttireAssetMode', 'addAttireSourceVirtual'].forEach(function (id) {
      function changed() { state.attireEditVersion = (state.attireEditVersion || 0) + 1; byId('addAttireSave').disabled = true; }
      byId(id).addEventListener('input', changed);
      byId(id).addEventListener('change', changed);
    });
    byId('addAttireChooseSource').addEventListener('click', function () { return chooseAttireFile(false); });
    byId('addAttireChooseRender').addEventListener('click', function () { return chooseAttireFile(true); });
    byId('addAttireWrestler').addEventListener('change', function () {
      byId('attireWrestler').value = byId('addAttireWrestler').value;
      byId('attireEditWrestler').value = byId('addAttireWrestler').value;
      renderAttireInventory();
      renderAttireEditRows();
    });
    byId('attireEditWrestler').addEventListener('change', renderAttireEditRows);
    byId('attireEditRow').addEventListener('change', function () {
      var row = selectedAttireEditRow();
      byId('attireRemoveApply').disabled = !extras() || !row || !(row.attireNum >= 1);
    });
    byId('attireDuplicateApply').addEventListener('click', duplicateAttireEntry);
    byId('attireRemoveApply').addEventListener('click', removeAttireEntry);
    byId('addAttireCheck').addEventListener('click', function () { return preparedAttire(false); });
    byId('addAttireSave').addEventListener('click', function () { return preparedAttire(true); });
    byId('reChoose').addEventListener('click', chooseFolder);
    try {
      var studio = JSON.parse(sessionStorage.getItem('auroraActiveStudioProject') || 'null');
      if (studio && studio.path && api() && api().openStudioProject) {
        api().openStudioProject(studio.path).then(function(result){
          renderStatus(result);
          var target=result.project.targetWrestlerId;
          if(Number.isInteger(target))['addAttireWrestler','attributeWrestler','evWrestler','msWrestler'].forEach(function(id){var el=byId(id);if(el&&Array.from(el.options).some(function(option){return Number(option.value)===target;})){el.value=String(target);el.dispatchEvent(new Event('change'));}});
          setMessage('Studio project: ' + result.project.name + '. Brief and prompt saved in the project file.', false);
        }).catch(function(error){setMessage('Studio project saved. Choose its ModsGoHere folder to edit: ' + error.message, true);});
      }
    } catch (error) { setMessage('Could not reopen studio project: ' + error.message, true); }
    byId('rosterFilter').addEventListener('input', filterRosterList);
    byId('attireWrestler').addEventListener('change', function () {
      byId('attireEditWrestler').value = byId('attireWrestler').value;
      renderAttireInventory();
      renderAttireEditRows();
    });
    byId('cmRow').addEventListener('change', renderCharacterMappingFields);
    byId('cmSave').addEventListener('click', saveCharacterMapping);
    byId('cmSaveNew').addEventListener('click', saveNewCharacterMapping);
    byId('cmReplaceApply').addEventListener('click', replaceCharacterMappingId);
    byId('wsApply').addEventListener('click', applyWrestlerSlot);
    byId('deleteWrestlerId').addEventListener('input', updateDeleteSlotState);
    byId('deleteWrestlerConfirm').addEventListener('input', updateDeleteSlotState);
    byId('deleteWrestlerRemoveAll').addEventListener('change', updateDeleteSlotState);
    byId('deleteWrestlerApply').addEventListener('click', deleteWrestlerSlotEntry);
    byId('cdApply').addEventListener('click', async function () {
      if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
      try {
        var result = await api().applyCharacterDetails({
          newCharId: readNumber('cdNewId'),
          templateCharId: readNumber('cdTemplateId'),
          profileTable: byId('cdProfileTable').checked && !byId('cdProfileTable').disabled,
          profilePro: byId('cdProfilePro').checked && !byId('cdProfilePro').disabled
        });
        showResult('Wrote ' + result.operations.length + ' character profile table(s) for ID ' + result.newCharId, result);
        var refreshed = await api().status();
        if (refreshed) renderStatus(refreshed);
      } catch (error) { setMessage(error.message, true); }
    });
    byId('teamApply').addEventListener('click', function () {
      applySingle('teams', { templateTeamId: readNumber('teamTemplateId'), newTeamId: readNumber('teamNewId') });
    });
    byId('renderApply').addEventListener('click', function () {
      applySingle('facetextures', { templateId: readNumber('renderTemplateId'), newId: readNumber('renderNewId') });
    });
    byId('msLoad').addEventListener('click',function(){movesetAction('load');});
    byId('evWrestler').addEventListener('change',invalidateEntVic);
    ['load','import','export','check','save'].forEach(function(action){byId('ev'+action[0].toUpperCase()+action.slice(1)).addEventListener('click',function(){entVicAction(action);});});
    byId('evDocument').addEventListener('input',function(){state.evChecked=null;byId('evSave').disabled=true;});
    byId('msImport').addEventListener('click',function(){movesetAction('import');});
    byId('msExport').addEventListener('click',function(){movesetAction('export');});
    byId('msApply').addEventListener('click',function(){movesetAction('save');});
    byId('mdApply').addEventListener('click', function () {
      var key = byId('mdShape').value.split(':').map(Number);
      applySingle('cammove', {
        templateMotionId: readNumber('mdTemplateMotion'),
        newId: readNumber('mdNewId'),
        vsize: key[0],
        osize: key[1]
      });
    });
    byId('arenaApply').addEventListener('click', function () {
      applyArenaSlot();
    });
    byId('arenaRenameApply').addEventListener('click', function () {
      applyArenaRename();
    });
    byId('msWrestler').addEventListener('change', updateMovesetSlots);
    byId('mdShape').addEventListener('change', updateMoveTemplates);
    if (!api()) setMessage('Open this page in the AuroraForge desktop app to edit roster tables.', true);
  });

  async function applyArenaSlot() {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    try {
      var result = await api().applyArenaSlot({
        templateId: readNumber('arenaTemplateId'),
        newId: readNumber('arenaNewId'),
        name: byId('arenaName').value
      });
      showResult('Created arena ' + result.arenaId + ' — ' + result.name + ' (name ID ' + result.nameId + ')', result);
      var refreshed = await api().status();
      if (refreshed) renderStatus(refreshed);
    } catch (error) { setMessage(error.message, true); }
  }

  async function applyArenaRename() {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    try {
      var result = await api().applyArenaRename({
        arenaId: readNumber('arenaRenameId'),
        name: byId('arenaRenameName').value
      });
      showResult('Renamed arena ' + result.arenaId + ' to ' + result.name + ' (new name ID ' + result.nameId + ')', result);
      var refreshed = await api().status();
      if (refreshed) renderStatus(refreshed);
    } catch (error) { setMessage(error.message, true); }
  }

  async function preparedAttire(save) {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    byId('addAttireSave').disabled = true;
    byId('addAttireCheck').disabled = true;
    var version = state.attireEditVersion || 0;
    try {
    var payload = {
      wrestlerId: readNumber('addAttireWrestler'), name: byId('addAttireName').value,
      folderName: byId('addAttireFolder').value, renderMode: byId('addAttireRender').value,
      attireNum: byId('addAttireSlot').value === '' ? undefined : readNumber('addAttireSlot')
    };
      if (byId('addAttireAssetMode').value === 'import') {
        if (!state.attireSourceFolder) throw new Error('Choose an outfit source folder first.');
        payload.sourceFolder = state.attireSourceFolder;
        payload.customDdsFile = state.attireCustomDds || '';
        payload.sourceVirtualFolder = byId('addAttireSourceVirtual').value.trim() || undefined;
      }
      var result = await (save ? api().savePreparedAttire(payload) : api().previewAttire(payload));
      if (save) {
        showResult('Registered attire ' + result.attireNum + ' — ' + result.name, result);
        var refreshed = await api().status();
        if (refreshed) renderStatus(refreshed);
        byId('addAttireWrestler').value = String(result.wrestlerId);
        byId('attireWrestler').value = String(result.wrestlerId);
        renderAttireInventory();
        byId('addAttireHint').textContent = 'Saved attire ' + result.attireNum + '. Backups: ' + result.backupDir;
      } else {
        if (version !== (state.attireEditVersion || 0)) {
          byId('addAttireHint').textContent = 'Choices changed; check the prepared attire again.';
          return;
        }
        byId('addAttireHint').textContent = 'File/header checks passed for ' + result.assets.length + ' prepared files for attire ' + result.plan.attireNum + '. Ready to register.';
        if (result.sharedDependencies && result.sharedDependencies.length) {
          byId('addAttireHint').textContent += ' Uses existing game material(s): ' + result.sharedDependencies.map(item => item.relativePath).join(', ') + '. These remain shared and are not copied into this outfit.';
        }
        byId('addAttireSave').disabled = false;
      }
    } catch (error) {
      byId('addAttireHint').textContent = error.message;
      setMessage(error.message, true);
    } finally { byId('addAttireCheck').disabled = false; }
  }

  async function chooseAttireFile(render) {
    if (!api()) return setMessage('Open this page in the AuroraForge desktop app.', true);
    try {
      var result = await (render ? api().chooseAttireRender() : api().chooseAttireSource());
      if (!result || result.canceled) return;
      if (render) { state.attireCustomDds = result.file; byId('addAttireRenderPath').textContent = result.file; byId('addAttireRender').value = 'custom'; }
      else { state.attireSourceFolder = result.file; byId('addAttireSourcePath').textContent = result.file; byId('addAttireAssetMode').value = 'import'; }
      state.attireEditVersion = (state.attireEditVersion || 0) + 1;
      byId('addAttireSave').disabled = true;
    } catch (error) { setMessage(error.message, true); }
  }

  var characterTypeState = { wrestlerId: null, sha256: null };

  async function loadCharacterType() {
    if (!api() || !api().rosterEditor) return setMessage('Open this page in the AuroraForge desktop app.', true);
    var id = Number(byId('typeWrestlerId').value);
    try {
      var result = await api().rosterEditor.readCharacterType(id);
      characterTypeState = { wrestlerId: id, sha256: result.sha256 };
      byId('typeValue').value = String(result.type);
      byId('typeHint').textContent = 'Wrestler ' + id + ' is ' + result.types[result.type] +
        (result.hasTypeField ? '.' : ' (no type byte yet; saving adds one).');
    } catch (error) { setMessage(error.message, true); }
  }

  async function saveCharacterType() {
    if (!api() || !api().rosterEditor) return setMessage('Open this page in the AuroraForge desktop app.', true);
    var id = Number(byId('typeWrestlerId').value);
    var type = Number(byId('typeValue').value);
    try {
      var result = await api().rosterEditor.saveCharacterType({
        wrestlerId: id,
        type: type,
        expectedSha256: characterTypeState.wrestlerId === id ? characterTypeState.sha256 : undefined
      });
      characterTypeState = { wrestlerId: id, sha256: result.sha256After };
      byId('typeHint').textContent = 'Saved: wrestler ' + id + ' is now ' + result.typeName + '. Backup: ' + result.backup;
    } catch (error) { setMessage(error.message, true); }
  }

  function invalidateAttributes() {
    state.attributeVersion = (state.attributeVersion || 0) + 1;
    state.attributes = null;
    byId('attributeSave').disabled = true;
    ['attributeImport','attributeExport','attributeCalculate'].forEach(function(id){byId(id).disabled=true;});
    byId('attributeFields').innerHTML = '';
    byId('attributeRating').textContent = 'Load attributes to calculate the reference overall rating.';
    byId('attributeHint').textContent = 'Choose a wrestler and load the project attributes.';
  }
  function displayAttributes(result, keepBaseline) {
    if (!keepBaseline) state.attributes = result;
    byId('attributeFields').innerHTML = result.fields.map(function (field) {
      return '<label>' + escapeHtml(field.group + ': ' + field.label) + '<input data-profile-attribute="' + escapeHtml(field.index) + '" type="number" min="' + (field.min === undefined ? 0 : field.min) + '" max="' + (field.max === undefined ? 255 : field.max) + '" step="1" value="' + (field.value === null ? '' : field.value) + '"' + (field.editable ? '' : ' disabled') + '></label>';
    }).join('');
    byId('attributeSave').disabled = false;
    ['attributeImport','attributeExport','attributeCalculate'].forEach(function(id){byId(id).disabled=false;});
    if(result.referenceRating)byId('attributeRating').textContent='Reference OVR: '+result.referenceRating.overall+' · '+result.referenceRating.basis;
  }
  async function loadAttributes() {
    if (!api()) return;
    invalidateAttributes();
    var version = state.attributeVersion, wrestlerId = readNumber('attributeWrestler');
    try {
      var result = await api().readAttributes(wrestlerId);
      if (version !== state.attributeVersion) return;
      displayAttributes(result);
      byId('attributeHint').textContent = 'Loaded wrestler ' + result.wrestlerId + '. Attributes/ratios use 0–255 byte storage; personality uses −100 to +100. Unmapped or absent fields are read-only.';
    } catch (error) { if (version === state.attributeVersion) byId('attributeHint').textContent = error.message; }
  }
  async function saveAttributes() {
    var loaded = state.attributes;
    if (!loaded || !api()) return;
    var version = state.attributeVersion;
    byId('attributeSave').disabled = true;
    byId('attributeLoad').disabled = true;
    try {
      var changes = {};
      var nodes = document.querySelectorAll('[data-profile-attribute]');
      for (var i = 0; i < nodes.length; i++) {
        if (nodes[i].disabled) continue;
        if (!nodes[i].value.trim()) throw new Error('Every editable attribute needs an integer value.');
        var value = Number(nodes[i].value), key = nodes[i].dataset.profileAttribute;
        var field = loaded.fields.find(function (item) { return String(item.index) === key; });
        if (!field || !field.editable) throw new Error('Reload the mapped attribute fields before saving.');
        if (value === field.value) continue;
        var min = field.min === undefined ? 0 : field.min, max = field.max === undefined ? 255 : field.max;
        if (!Number.isInteger(value) || value < min || value > max) throw new Error(field.label + ' must be an integer from ' + min + ' to ' + max + '.');
        changes[key] = value;
      }
      if (!Object.keys(changes).length) throw new Error('No attribute values changed.');
      var result = await api().saveAttributes({wrestlerId:loaded.wrestlerId,expectedSha256:loaded.sha256,changes:changes});
      if (version !== state.attributeVersion) return;
      displayAttributes(result);
      byId('attributeHint').textContent = 'Saved ' + result.changed.length + ' attribute change(s). Backup: ' + result.backup + (result.studioProjectWarning ? ' ' + result.studioProjectWarning : '');
      showResult('Saved project attributes for wrestler ' + result.wrestlerId, result);
    } catch (error) { byId('attributeHint').textContent = error.message; }
    finally { byId('attributeLoad').disabled = false; }
  }

  function attributeFormChanges() {
    if(!state.attributes)throw new Error('Load the target wrestler first.');
    var changes={},nodes=document.querySelectorAll('[data-profile-attribute]');
    for(var i=0;i<nodes.length;i++){
      if(nodes[i].disabled)continue;
      var key=nodes[i].dataset.profileAttribute,field=state.attributes.fields.find(function(f){return String(f.index)===key;});
      if(!field||!field.editable||!nodes[i].value.trim())throw new Error('Every mapped field needs a valid value.');
      var value=Number(nodes[i].value);if(value===field.value)continue;
      var min=field.min===undefined?0:field.min,max=field.max===undefined?255:field.max;
      if(!Number.isInteger(value)||value<min||value>max)throw new Error(field.label+' must be an integer from '+min+' to '+max+'.');
      changes[key]=value;
    }
    return changes;
  }
  async function importAttributes() {
    if(!state.attributes||!api())return;
    var baseline=state.attributes,version=state.attributeVersion;
    try{
      var result=await api().importAttributes({wrestlerId:baseline.wrestlerId,expectedSha256:baseline.sha256});
      if(!result||result.canceled||version!==state.attributeVersion)return;
      var pending=attributeFormChanges(),merged=Object.assign({},pending,result.values);
      var fields=baseline.fields.map(function(field){return Object.prototype.hasOwnProperty.call(merged,String(field.index))?Object.assign({},field,{value:merged[String(field.index)]}):field;});
      displayAttributes(Object.assign({},baseline,{fields:fields}),true);
      byId('attributeRating').textContent='Imported values loaded; calculate OVR or save to refresh the reference rating.';
      byId('attributeHint').textContent='Loaded '+result.fieldCount+' mapped JSON values into the form. Save to apply them. Ignored fields: '+((result.ignored||[]).join(', ')||'none');
    }catch(error){byId('attributeHint').textContent=error.message;}
  }
  async function exportAttributes() {
    if(!state.attributes||!api())return;
    try{
      var result=await api().exportAttributes({wrestlerId:state.attributes.wrestlerId,expectedSha256:state.attributes.sha256,changes:attributeFormChanges()});
      if(result&&!result.canceled)byId('attributeHint').textContent='Exported mapped attributes to '+result.file+'. Project data was not saved.';
    }catch(error){byId('attributeHint').textContent=error.message;}
  }
  async function calculateAttributesRating() {
    if(!state.attributes||!api())return;
    var version=state.attributeVersion;
    try{
      var changes=attributeFormChanges(),values=Array.from({length:24},function(_,i){return Object.prototype.hasOwnProperty.call(changes,String(i))?changes[i]:state.attributes.fields.find(function(f){return f.index===i;}).value;});
      var rating=await api().calculateAttributesRating(values);
      if(version===state.attributeVersion)byId('attributeRating').textContent='Reference OVR: '+rating.overall+' · '+rating.basis;
    }catch(error){byId('attributeHint').textContent=error.message;}
  }
})();
