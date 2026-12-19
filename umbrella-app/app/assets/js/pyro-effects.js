(function () {
  'use strict';

  const bridge = window.WWE2K26Desktop && window.WWE2K26Desktop.pyro ? window.WWE2K26Desktop.pyro : null;
  const MAX_RESULTS = 40;

  const state = {
    file: '',
    scan: null,
    catalogue: null,
    selectedIndex: null,
    changes: new Map(),
    outputFolder: '',
    report: null
  };

  const el = (id) => document.getElementById(id);
  const text = (id, value) => { const node = el(id); if (node) node.textContent = value; };
  const setDisabled = (id, value) => { const node = el(id); if (node) node.disabled = value; };

  function message(target, value, kind) {
    const node = el(target);
    if (!node) return;
    node.textContent = value;
    node.className = kind === 'error' ? 'cak-message cak-message-error' : 'cak-message';
  }

  function describeError(error) {
    const raw = error && error.message ? String(error.message) : String(error || '');
    // Electron prefixes IPC rejections; keep the part a user can act on.
    return raw.replace(/^Error invoking remote method '[^']+':\s*/, '').replace(/^Error:\s*/, '');
  }

  function shortHash(hash) {
    return `${hash.slice(0, 8)}…${hash.slice(-4)}`;
  }

  function row(cells, options) {
    const tr = document.createElement('tr');
    if (options && options.onClick) {
      tr.style.cursor = 'pointer';
      tr.addEventListener('click', options.onClick);
      if (options.selected) tr.className = 'is-selected';
    }
    for (const cell of cells) {
      const td = document.createElement(options && options.header ? 'th' : 'td');
      if (cell && typeof cell === 'object' && cell.node) td.appendChild(cell.node);
      else td.textContent = cell === undefined || cell === null ? '' : String(cell);
      tr.appendChild(td);
    }
    return tr;
  }

  function renderSlots() {
    const body = el('pyroSlots');
    const shell = el('pyroSlotsShell');
    if (!body || !shell) return;
    body.textContent = '';
    if (!state.scan) {
      shell.hidden = true;
      return;
    }
    shell.hidden = false;
    for (const entry of state.scan.entries) {
      const pending = state.changes.get(entry.index);
      const shownHash = pending ? pending.hash : entry.hash;
      const shownName = pending ? pending.name : (entry.effect.name || 'Unknown effect');
      const label = pending ? `${shownName} (new)` : shownName;
      const button = document.createElement('button');
      button.className = 'ai-btn secondary';
      button.type = 'button';
      button.textContent = state.selectedIndex === entry.index ? 'Selected' : 'Change';
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        selectSlot(entry.index);
      });
      const tr = row([entry.slotId === null ? 'default' : entry.slotId, label, shortHash(shownHash), { node: button }], {
        onClick: () => selectSlot(entry.index),
        selected: state.selectedIndex === entry.index
      });
      body.appendChild(tr);
    }
    const known = state.scan.entries.filter((entry) => entry.effect.known).length;
    text('pyroSlotsSummary', `${state.scan.slotCount} slots in ${state.scan.name}. ${known} of them name an effect Aurora recognises${state.scan.unknownEffects ? `, ${state.scan.unknownEffects} do not` : ''}.`);
  }

  function selectSlot(index) {
    var entry = state.scan && state.scan.entries.find(function (item) { return item.index === index; });
    if (!entry) return;
    state.selectedIndex = index;
    renderSlots();
    text('pyroTarget', 'Slot ' + (entry.slotId === null ? 'default' : entry.slotId) + ' currently uses ' + entry.effect.name + '. Choose its replacement below.');
    setDisabled('pyroEffectSearch', false);
    renderEffects(el('pyroEffectSearch') ? el('pyroEffectSearch').value : '');
    loadColours();
  }

  function ensureCatalogue() {
    if (state.catalogue || !bridge) return Promise.resolve(state.catalogue);
    return bridge.catalogue().then((data) => {
      state.catalogue = data;
      return data;
    });
  }

  function renderEffects(filter) {
    const list = el('pyroEffectList');
    const counts = el('pyroEffectCounts');
    if (!list) return;
    list.textContent = '';
    if (!state.catalogue) {
      text('pyroTarget', 'Reading the pyro catalogue…');
      ensureCatalogue().then((data) => {
        if (counts) {
          counts.hidden = false;
          counts.textContent = `${data.total} effects in the catalogue. ${data.byName} are pyro by name.`;
        }
        renderEffects(filter);
      }).catch((error) => message('pyroMessage', describeError(error), 'error'));
      return;
    }
    const needle = String(filter || '').trim().toLowerCase();
    const matches = state.catalogue.effects.filter((effect) => {
      if (!needle) return effect.byName;
      return effect.path.toLowerCase().includes(needle);
    });
    const shown = matches.slice(0, MAX_RESULTS);
    if (!shown.length) {
      const empty = document.createElement('p');
      empty.textContent = 'No effect matches that search.';
      list.appendChild(empty);
      return;
    }
    const table = document.createElement('table');
    table.className = 'cak-table';
    const head = document.createElement('thead');
    head.appendChild(row(['Effect', 'Where it lives', ''], { header: true }));
    table.appendChild(head);
    const body = document.createElement('tbody');
    for (const effect of shown) {
      const use = document.createElement('button');
      use.className = 'ai-btn secondary';
      use.type = 'button';
      use.textContent = 'Use This';
      use.addEventListener('click', () => applyEffect(effect));
      body.appendChild(row([effect.name, effect.folder, { node: use }]));
    }
    table.appendChild(body);
    list.appendChild(table);
    const note = document.createElement('p');
    note.textContent = matches.length > shown.length
      ? `Showing ${shown.length} of ${matches.length} matches. Type more of the name to narrow it.`
      : `${matches.length} match${matches.length === 1 ? '' : 'es'}.`;
    list.appendChild(note);
  }

  function applyEffect(effect) {
    if (state.selectedIndex === null) {
      message('pyroMessage', 'Select a slot first.', 'error');
      return;
    }
    const entry = state.scan.entries.find((item) => item.index === state.selectedIndex);
    if (!entry) return;
    if (entry.hash === effect.hash) state.changes.delete(entry.index);
    else state.changes.set(entry.index, { hash: effect.hash, name: effect.name, path: effect.path });
    message('pyroMessage', `${effect.name} is queued for slot ${entry.slotId === null ? 'default' : entry.slotId}.`);
    renderSlots();
    renderChanges();
  }

  function renderChanges() {
    const host = el('pyroChangeList');
    if (!host) return;
    host.textContent = '';
    if (!state.changes.size) {
      text('pyroChangesSummary', 'No changes yet.');
      setDisabled('clearPyroChanges', true);
      updateSaveState();
      return;
    }
    const ordered = [...state.changes.entries()].sort((a, b) => a[0] - b[0]);
    const list = document.createElement('ul');
    for (const [index, change] of ordered) {
      const entry = state.scan.entries.find((item) => item.index === index);
      const item = document.createElement('li');
      item.textContent = `Slot ${entry.slotId === null ? 'default' : entry.slotId}: ${entry.effect.name} → ${change.name} `;
      const undo = document.createElement('button');
      undo.className = 'ai-btn secondary';
      undo.type = 'button';
      undo.textContent = 'Undo';
      undo.addEventListener('click', () => {
        state.changes.delete(index);
        renderSlots();
        renderChanges();
      });
      item.appendChild(undo);
      list.appendChild(item);
    }
    host.appendChild(list);
    text('pyroChangesSummary', `${state.changes.size} slot${state.changes.size === 1 ? '' : 's'} will change.`);
    setDisabled('clearPyroChanges', false);
    updateSaveState();
  }

  function updateSaveState() {
    const confirmed = Boolean(el('pyroConfirm') && el('pyroConfirm').checked);
    const hasChanges = Boolean(state.scan && state.changes.size);
    setDisabled('savePyroWorkspace', !(hasChanges && confirmed));
    setDisabled('savePyroCopy', !(hasChanges && state.outputFolder && confirmed));
  }

  function request() {
    return {
      file: state.file,
      folder: state.outputFolder,
      changes: [...state.changes.entries()].map(([index, change]) => ({ index, hash: change.hash })),
      confirm: true
    };
  }

  function save() {
    if (!bridge) {
      message('pyroSaveMessage', 'Saving is not available in this build.', 'error');
      return;
    }
    if (!el('pyroConfirm') || !el('pyroConfirm').checked) {
      message('pyroSaveMessage', 'Tick the confirmation box first.', 'error');
      return;
    }
    setDisabled('savePyroCopy', true);
    message('pyroSaveMessage', 'Writing and verifying the copy…');
    bridge.write(request()).then((result) => {
      state.report = result.report;
      const host = el('pyroResult');
      if (host) {
        host.textContent = '';
        const lines = [
          `Saved ${result.report.output}`,
          `${result.report.sizeBytes} bytes (same size as the original)`,
          `Before ${result.report.sha256Before}`,
          `After  ${result.report.sha256After}`,
          `${result.report.changedSlots} slot(s) changed, read back and confirmed`
        ];
        const pre = document.createElement('pre');
        pre.textContent = lines.join('\n');
        host.appendChild(pre);
        const next = document.createElement('p');
        next.textContent = 'Next: bake this folder with CAK Foundry, then test it in game. Aurora cannot confirm playback.';
        host.appendChild(next);
      }
      message('pyroSaveMessage', 'Copy written and verified.');
      setDisabled('savePyroReport', false);
      // The new copy is now the file in hand; rescan so the table shows reality.
      state.file = result.written;
      text('pyroFile', result.written);
      state.changes.clear();
      return bridge.scan({ file: result.written }).then((scan) => {
        state.scan = scan;
        renderSlots();
        renderChanges();
      });
    }).catch((error) => {
      message('pyroSaveMessage', describeError(error), 'error');
      updateSaveState();
    });
  }

  function saveReport() {
    if (!bridge || !state.report) return;
    bridge.saveReport({ name: 'pyro-report.json', text: JSON.stringify(state.report, null, 2) }).then((result) => {
      if (result && !result.canceled) message('pyroSaveMessage', `Report saved to ${result.file}`);
    }).catch((error) => message('pyroSaveMessage', describeError(error), 'error'));
  }

  function scan() {
    if (!bridge) {
      message('pyroMessage', 'Reading pyro files is not available in this build.', 'error');
      return;
    }
    setDisabled('scanPyro', true);
    message('pyroMessage', 'Reading the file…');
    bridge.scan({ file: state.file }).then((result) => {
      state.scan = result;
      state.changes.clear();
      state.selectedIndex = null;
      message('pyroMessage', '');
      renderSlots();
      renderChanges();
      const firstKnown = result.entries.find((entry) => entry.effect.known);
      if (firstKnown) selectSlot(firstKnown.index);
      else if (el('pyroColourBody')) el('pyroColourBody').hidden = true;
    }).catch((error) => message('pyroMessage', describeError(error), 'error'))
      .then(() => setDisabled('scanPyro', false));
  }

  function chooseFile() {
    if (!bridge) {
      message('pyroMessage', 'Choosing a file is not available in this build.', 'error');
      return;
    }
    bridge.chooseFile().then((result) => {
      if (!result || result.canceled) return;
      state.file = result.file;
      state.scan = null;
      state.changes.clear();
      text('pyroFile', result.file);
      setDisabled('scanPyro', false);
      message('pyroMessage', 'File chosen. Reading its slots…');
      renderSlots();
      renderChanges();
      return scan();
    }).catch((error) => message('pyroMessage', describeError(error), 'error'));
  }

  function chooseOutput() {
    if (!bridge) {
      message('pyroSaveMessage', 'Choosing a folder is not available in this build.', 'error');
      return;
    }
    bridge.chooseOutput().then((result) => {
      if (!result || result.canceled) return;
      state.outputFolder = result.folder;
      text('pyroOutputFolder', result.folder);
      updateSaveState();
    }).catch((error) => message('pyroSaveMessage', describeError(error), 'error'));
  }

  function bind(id, handler) {
    const node = el(id);
    if (node) node.addEventListener('click', handler);
  }

  // ------------------------------------------------------------------ scene placements
  const placementState = { file: '', listing: null, pick: null };

  function placementMessage(value, isError) {
    message('placementMessage', value, isError ? 'error' : undefined);
  }

  async function choosePlacementFile() {
    if (!bridge) return;
    try {
      const result = await bridge.choosePlacementFile();
      if (!result || result.canceled) return;
      placementState.file = result.file;
      text('placementFile', result.file);
      setDisabled('listPlacements', false);
      placementMessage('File chosen. List its placements.');
    } catch (error) { placementMessage(describeError(error), true); }
  }

  async function listPlacements() {
    if (!bridge || !placementState.file) return;
    try {
      const listing = await bridge.listPlacements({ file: placementState.file });
      placementState.listing = listing;
      const shell = el('placementRowsShell');
      if (shell) shell.hidden = listing.placements.length === 0;
      const rows = el('placementRows');
      if (rows) {
        rows.textContent = '';
        listing.placements.forEach((placement) => {
          const tr = document.createElement('tr');
          tr.dataset.offset = String(placement.hashOffset);
          tr.style.cursor = 'pointer';
          const offset = document.createElement('td');
          offset.textContent = String(placement.hashOffset);
          const effect = document.createElement('td');
          effect.textContent = placement.effect.name;
          const position = document.createElement('td');
          position.textContent = placement.position.verified
            ? `${placement.position.x.toFixed(1)}, ${placement.position.y.toFixed(1)}, ${placement.position.z.toFixed(1)}`
            : 'layout not verified';
          const radio = document.createElement('td');
          const input = document.createElement('input');
          input.type = 'radio';
          input.name = 'placement-pick';
          input.value = String(placement.hashOffset);
          input.addEventListener('change', () => pickPlacement(placement.hashOffset));
          radio.appendChild(input);
          tr.append(offset, effect, position, radio);
          rows.appendChild(tr);
        });
      }
      if (!listing.placements.length) placementMessage('No pyro-catalogue effect was found in this file.', true);
      else placementMessage(`${listing.placements.length} placement(s) found. Select one to edit its position.`);
    } catch (error) { placementMessage(describeError(error), true); }
  }

  function pickPlacement(hashOffset) {
    const placement = (placementState.listing.placements || []).find((p) => String(p.hashOffset) === String(hashOffset));
    if (!placement) return;
    placementState.pick = placement;
    el('placementX').value = placement.position.verified ? placement.position.x.toFixed(2) : '';
    el('placementY').value = placement.position.verified ? placement.position.y.toFixed(2) : '';
    el('placementZ').value = placement.position.verified ? placement.position.z.toFixed(2) : '';
    setDisabled('placementSavePosition', !placement.position.verified);
    placementMessage(placement.position.verified
      ? `Placement ${placement.hashOffset} selected (${placement.effect.name}). Edit X/Y/Z and save a copy.`
      : `Placement ${placement.hashOffset} does not use the verified position layout; position editing is disabled for it.`,
      placement.position.verified !== true);
  }

  async function savePlacementPosition() {
    if (!bridge || !placementState.pick) return;
    try {
      const result = await bridge.writePlacement({
        file: placementState.file,
        hashOffset: placementState.pick.hashOffset,
        x: Number(el('placementX').value),
        y: Number(el('placementY').value),
        z: Number(el('placementZ').value),
        confirm: true
      });
      if (!result || result.canceled) return;
      if (!result.sourceUnchanged) { placementMessage('The source changed during the save; do not use the output.', true); return; }
      await listPlacements();
      placementMessage(`Saved ${result.output} · source unchanged · position read back (${result.position.x}, ${result.position.y}, ${result.position.z}).`);
    } catch (error) { placementMessage(describeError(error), true); }
  }

  // ------------------------------------------------------------------ sequence timing
  const sequenceState = { file: '', inspected: null, pick: null };

  function sequenceMessage(value, isError) {
    message('sequenceMessage', value, isError ? 'error' : undefined);
  }

  async function chooseSequenceFile() {
    if (!bridge) return;
    try {
      const result = await bridge.choosePlacementFile();
      if (!result || result.canceled) return;
      sequenceState.file = result.file;
      text('sequenceFile', result.file);
      setDisabled('readSequenceSteps', false);
      sequenceMessage('File chosen. Read its steps.');
    } catch (error) { sequenceMessage(describeError(error), true); }
  }

  async function readSequenceSteps() {
    if (!bridge || !sequenceState.file) return;
    try {
      sequenceState.inspected = await bridge.inspectSequence({ file: sequenceState.file });
      const inspected = sequenceState.inspected;
      const shell = el('sequenceStepsShell');
      if (shell) shell.hidden = inspected.steps.length === 0;
      const rows = el('sequenceSteps');
      if (rows) {
        rows.textContent = '';
        inspected.steps.forEach((step) => {
          const placement = inspected.placements.find((p) => p.table === step.placementTable);
          const tr = document.createElement('tr');
          const table = document.createElement('td');
          table.textContent = String(step.table);
          const id = document.createElement('td');
          id.textContent = step.stepId === null ? '—' : String(step.stepId);
          const time = document.createElement('td');
          time.textContent = String(step.time);
          const fires = document.createElement('td');
          fires.textContent = placement
            ? `${placement.x.toFixed(1)}, ${placement.y.toFixed(1)}, ${placement.z.toFixed(1)}`
            : `table ${step.placementTable}`;
          tr.append(table, id, time, fires);
          tr.style.cursor = 'pointer';
          tr.addEventListener('click', () => pickSequenceStep(step));
          rows.appendChild(tr);
        });
      }
      if (!inspected.steps.length) sequenceMessage('No timed steps were found in this file.', true);
      else sequenceMessage(`${inspected.placements.length} placement(s), ${inspected.steps.length} timed step(s). Select a row to change its time.`);
    } catch (error) { sequenceMessage(describeError(error), true); }
  }

  function pickSequenceStep(step) {
    sequenceState.pick = step;
    el('sequenceStepTable').value = String(step.table);
    el('sequenceNewTime').value = String(step.time);
    setDisabled('sequenceSaveTime', false);
    sequenceMessage(`Step table ${step.table} selected (time ${step.time}). Enter the new time and save a copy.`);
  }

  async function saveSequenceTime() {
    if (!bridge || !sequenceState.pick) return;
    try {
      const result = await bridge.writeSequenceTiming({
        file: sequenceState.file,
        table: sequenceState.pick.table,
        time: Number(el('sequenceNewTime').value),
        confirm: true
      });
      if (!result || result.canceled) return;
      if (!result.sourceUnchanged) { sequenceMessage('The source changed during the save; do not use the output.', true); return; }
      await readSequenceSteps();
      sequenceMessage(`Saved ${result.output} · source unchanged · step ${result.table} time ${result.before} → ${result.after}.`);
    } catch (error) { sequenceMessage(describeError(error), true); }
  }

  // ------------------------------------------------------------------ characters
  const characterState = { listing: null };

  function setSelectOptions(select, options) {
    select.textContent = '';
    for (const option of options) {
      const node = document.createElement('option');
      node.value = option.value;
      node.textContent = option.label;
      if (option.disabled) node.disabled = true;
      select.appendChild(node);
    }
  }

  async function loadCharacters() {
    if (!bridge) return;
    text('pyroSummary', 'Looking for the character pyro lists in ModsGoHere…');
    text('pyroCharacterNote', '');
    try {
      const listing = await bridge.characters();
      characterState.listing = listing;
      const select = el('pyroCharacter');
      if (!listing.present || !listing.count) {
        setSelectOptions(select, [{ value: '', label: listing.present ? 'The Particle/Superstar folder is empty' : 'No Particle/Superstar folder yet' }]);
        select.disabled = true;
        const prepare = el('preparePyroCharacters');
        if (prepare) prepare.hidden = false;
        text('pyroSummary', listing.present
          ? 'Your mods folder has Particle/Superstar but no character files in it.'
          : 'Your mods folder does not contain the character pyro lists yet.');
        text('pyroCharacterNote', 'Aurora can copy the stock character pyro lists out of your own game in one step. Nothing is written into the game folder.');
        return;
      }
      el('preparePyroCharacters').hidden = true;
      select.disabled = false;
      const options = [{ value: '', label: 'Choose a character…' }];
      for (const character of listing.characters) {
        options.push({
          value: character.file,
          label: `${character.id} · ${character.slots} slot${character.slots === 1 ? '' : 's'}${character.known ? ` · ${character.known} named` : ''}${character.error ? ' · unreadable' : ''}`,
          disabled: Boolean(character.error)
        });
      }
      setSelectOptions(select, options);
      text('pyroSummary', `${listing.count} character pyro list(s) in ${listing.folder}.`);
      text('pyroCharacterNote', 'Everything here is inside your mods folder. Aurora never writes into the game install.');
    } catch (error) {
      message('pyroMessage', describeError(error), 'error');
    }
  }

  async function chooseCharacter(file) {
    if (!file) return;
    state.file = file;
    state.scan = null;
    state.changes.clear();
    state.selectedIndex = null;
    text('pyroFile', file);
    renderSlots();
    renderChanges();
    await scan();
  }

  async function prepareCharacters() {
    if (!bridge) return;
    setDisabled('preparePyroCharacters', true);
    message('pyroMessage', 'Copying the stock character pyro lists from your game. This can take a minute the first time…');
    try {
      const result = await bridge.prepareCharacters();
      if (!result || !result.ok) {
        const reason = result && result.provisioning && result.provisioning.reason
          ? result.provisioning.reason
          : 'Aurora could not copy the pyro files.';
        throw new Error(reason);
      }
      await loadCharacters();
      message('pyroMessage', 'Character pyro lists are ready. Choose one above.');
    } catch (error) {
      message('pyroMessage', describeError(error), 'error');
    } finally {
      setDisabled('preparePyroCharacters', false);
    }
  }

  // ------------------------------------------------------------------ colours
  const colourState = { listing: null, selected: new Set() };

  function hexToHueSaturation(value) {
    const match = /^#?([0-9a-f]{6})$/i.exec(String(value || ''));
    if (!match) return { hue: 220, saturation: 1 };
    const number = parseInt(match[1], 16);
    const r = ((number >> 16) & 255) / 255;
    const g = ((number >> 8) & 255) / 255;
    const b = (number & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let hue = 0;
    if (d) {
      if (max === r) hue = ((g - b) / d) % 6;
      else if (max === g) hue = (b - r) / d + 2;
      else hue = (r - g) / d + 4;
      hue *= 60;
      if (hue < 0) hue += 360;
    }
    return { hue, saturation: max ? d / max : 0 };
  }

  function applyPreviewFilter() {
    if (!el('pyroColourPick')) return;
    const { hue } = hexToHueSaturation(el('pyroColourPick').value);
    const saturation = Number(el('pyroColourSaturation').value) / 100;
    const strength = Number(el('pyroColourStrength').value) / 100;
    document.querySelectorAll('[data-colour-preview]').forEach((image) => {
      image.style.filter = `hue-rotate(${Math.round(hue - 30)}deg) saturate(${(0.5 + saturation).toFixed(2)}) opacity(${(0.45 + 0.55 * strength).toFixed(2)})`;
    });
  }

  function renderColourTextures() {
    const host = el('pyroColourTextures');
    if (!host) return;
    host.textContent = '';
    if (!colourState.listing) return;
    for (const item of colourState.listing.colour) {
      const card = document.createElement('label');
      card.style.cssText = 'display:flex;gap:8px;align-items:flex-start;width:230px;border:1px solid rgba(255,255,255,0.12);border-radius:6px;padding:8px;cursor:pointer';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = colourState.selected.has(item.assetPath);
      check.disabled = !item.tintable || Boolean(item.error);
      check.addEventListener('change', () => {
        if (check.checked) colourState.selected.add(item.assetPath);
        else colourState.selected.delete(item.assetPath);
        setDisabled('pyroColourApply', !colourState.selected.size || !(colourState.listing && colourState.listing.writable));
      });
      card.appendChild(check);
      const box = document.createElement('div');
      box.style.cssText = 'display:flex;flex-direction:column;gap:4px;min-width:0';
      if (item.preview) {
        const image = document.createElement('img');
        image.src = item.preview;
        image.width = 150;
        image.height = Math.max(40, Math.round(150 * (item.previewHeight || 1) / (item.previewWidth || 1)));
        image.style.cssText = 'border-radius:4px;background:#000';
        image.setAttribute('data-colour-preview', '1');
        box.appendChild(image);
      } else {
        const note = document.createElement('div');
        note.textContent = item.error || item.previewError || 'No preview for this texture.';
        note.style.cssText = 'font-size:12px;color:#ff9b9b';
        box.appendChild(note);
      }
      const name = document.createElement('div');
      name.textContent = item.name;
      name.style.cssText = 'font-size:12px;word-break:break-all';
      box.appendChild(name);
      const meta = document.createElement('small');
      meta.textContent = `${item.width || '?'}×${item.height || '?'} ${item.format || ''}`;
      box.appendChild(meta);
      card.appendChild(box);
      host.appendChild(card);
    }
    applyPreviewFilter();
  }

  async function loadColours() {
    const body = el('pyroColourBody');
    if (!body) return;
    if (!state.scan || state.selectedIndex === null) { body.hidden = true; return; }
    const entry = state.scan.entries.find((item) => item.index === state.selectedIndex);
    if (!entry || !entry.effect.known) {
      body.hidden = true;
      text('pyroColourSummary', 'This slot points at an effect Aurora cannot name, so there is no known texture to recolour.');
      return;
    }
    body.hidden = false;
    colourState.listing = null;
    colourState.selected.clear();
    el('pyroColourTextures').textContent = '';
    setDisabled('pyroColourApply', true);
    message('pyroColourMessage', '');
    text('pyroColourSummary', `Reading the colour textures for ${entry.effect.name} from your game…`);
    try {
      const listing = await bridge.effectColours({ file: state.file, index: entry.index });
      colourState.listing = listing;
      colourState.selected = new Set(listing.colour.filter((item) => item.tintable && !item.error).map((item) => item.assetPath));
      renderColourTextures();
      text('pyroColourEffect', `${listing.effect.name} · ${listing.colour.length} colour texture(s)${listing.helper.length ? ` · ${listing.helper.length} helper map(s) left untouched` : ''}`);
      text('pyroColourSummary', listing.writable
        ? 'Pick a colour and apply it. Aurora writes the recoloured textures into your mods folder and keeps a backup of anything it replaces. The thumbnails are an approximation; apply, bake and test in game.'
        : (listing.note || 'This effect has no colour texture Aurora can recolour.'));
      setDisabled('pyroColourApply', !listing.writable || !colourState.selected.size);
    } catch (error) {
      text('pyroColourSummary', 'Aurora could not read this effect’s textures.');
      message('pyroColourMessage', describeError(error), 'error');
    }
  }

  async function applyColour() {
    if (!bridge || !colourState.listing || !colourState.selected.size) return;
    const { hue, saturation } = hexToHueSaturation(el('pyroColourPick').value);
    const strength = Number(el('pyroColourStrength').value) / 100;
    const saturationScale = Number(el('pyroColourSaturation').value) / 100;
    setDisabled('pyroColourApply', true);
    message('pyroColourMessage', 'Recolouring and writing into ModsGoHere…');
    try {
      const result = await bridge.recolour({
        file: state.file,
        index: state.selectedIndex,
        hue,
        saturation: saturation * saturationScale,
        strength,
        textures: [...colourState.selected]
      });
      const host = el('pyroColourResult');
      if (host) {
        host.textContent = '';
        const list = document.createElement('ul');
        for (const item of result.written) {
          const entry = document.createElement('li');
          entry.textContent = `${item.assetPath} · ${item.width}×${item.height} ${item.format} · ${item.blocks} blocks${item.backup ? ' · backup kept' : ''}`;
          list.appendChild(entry);
        }
        host.appendChild(list);
        const next = document.createElement('p');
        next.textContent = result.next;
        host.appendChild(next);
      }
      message('pyroColourMessage', `Recoloured ${result.written.length} texture(s) into ModsGoHere. Bake with CAK Foundry, then test in game.`);
    } catch (error) {
      message('pyroColourMessage', describeError(error), 'error');
    } finally {
      setDisabled('pyroColourApply', !colourState.selected.size);
    }
  }

  async function saveToWorkspace() {
    if (!bridge || !state.scan || !state.changes.size) return;
    if (!el('pyroConfirm') || !el('pyroConfirm').checked) {
      message('pyroSaveMessage', 'Tick the confirmation box first.', 'error');
      return;
    }
    setDisabled('savePyroWorkspace', true);
    message('pyroSaveMessage', 'Writing into ModsGoHere…');
    try {
      const result = await bridge.writeWorkspace({
        file: state.file,
        changes: [...state.changes.entries()].map(([index, change]) => ({ index, hash: change.hash })),
        confirm: true
      });
      state.report = result.report;
      state.changes.clear();
      message('pyroSaveMessage', `Saved ${result.written}${result.backup ? ` · backup ${result.backup}` : ''}. Bake with CAK Foundry, then test in game.`);
      state.file = result.written;
      text('pyroFile', result.written);
      await scan();
    } catch (error) {
      message('pyroSaveMessage', describeError(error), 'error');
    } finally {
      updateSaveState();
    }
  }

  bind('choosePyroFile', chooseFile);
  bind('scanPyro', scan);
  bind('refreshPyroCharacters', loadCharacters);
  bind('preparePyroCharacters', prepareCharacters);
  bind('pyroColourApply', applyColour);
  bind('savePyroWorkspace', saveToWorkspace);
  bind('choosePyroOutput', chooseOutput);
  bind('savePyroCopy', save);
  bind('savePyroReport', saveReport);
  bind('choosePlacementFile', choosePlacementFile);
  bind('listPlacements', listPlacements);
  bind('placementSavePosition', savePlacementPosition);
  bind('chooseSequenceFile', chooseSequenceFile);
  bind('readSequenceSteps', readSequenceSteps);
  bind('sequenceSaveTime', saveSequenceTime);
  bind('clearPyroChanges', () => {
    state.changes.clear();
    renderSlots();
    renderChanges();
  });
  const search = el('pyroEffectSearch');
  if (search) search.addEventListener('input', () => renderEffects(search.value));
  const confirm = el('pyroConfirm');
  if (confirm) confirm.addEventListener('change', updateSaveState);
  const characterSelect = el('pyroCharacter');
  if (characterSelect) characterSelect.addEventListener('change', () => chooseCharacter(characterSelect.value));
  for (const id of ['pyroColourPick', 'pyroColourSaturation', 'pyroColourStrength']) {
    const node = el(id);
    if (node) node.addEventListener('input', applyPreviewFilter);
  }

  if (!bridge) {
    message('pyroMessage', 'This page needs the desktop app. Open it from AuroraForge, not a browser.', 'error');
  }
  renderSlots();
  renderChanges();
  loadCharacters();
})();
