'use strict';

// Save Browser page. It can inspect a save and write an edited JSON-member copy;
// the service refuses to overwrite the input file or an existing destination.

(function () {
  const $ = (id) => document.getElementById(id);
  const api = window.WWE2K26Desktop && window.WWE2K26Desktop.gameSave;
  let currentFile = '';
  let current = null;
  const MAX_EDITABLE_JSON_CHARS = 4 * 1024 * 1024;

  function text(value) {
    $('output').textContent = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  }

  function showError(error) {
    text(`Error: ${error && error.message ? error.message : String(error)}`);
  }

  async function refreshStatus() {
    try {
      const status = await api.status();
      $('key-status').textContent = status.present
        ? 'A key is stored for this machine.'
        : 'No key stored yet. Paste your own 32-byte key to read saves.';
    } catch (error) {
      showError(error);
    }
  }

  function render(result) {
    current = result;
    $('header').textContent = JSON.stringify({
      file: result.file,
      header: result.header,
      bytes: result.bytes,
      uncompressedBytes: result.uncompressedBytes,
      compressedBytes: result.compressedBytes,
    }, null, 2);

    const container = $('members');
    container.textContent = '';
    for (const member of result.members) {
      const block = document.createElement('details');
      block.style.margin = '8px 0';
      const summary = document.createElement('summary');
      summary.textContent = `member ${member.id} — ${member.bytes} bytes${member.json ? ' (JSON)' : ''}`;
      block.appendChild(summary);
      const jsonText = member.json !== null && member.bytes <= MAX_EDITABLE_JSON_CHARS
        ? JSON.stringify(member.json)
        : '';
      if (member.json !== null && member.bytes <= MAX_EDITABLE_JSON_CHARS) {
        const body = document.createElement('textarea');
        body.dataset.saveMemberIndex = String(member.index);
        body.dataset.originalJson = jsonText;
        body.value = JSON.stringify(member.json, null, 2);
        body.setAttribute('aria-label', `JSON data for save member ${member.id}`);
        body.style.cssText = 'display:block;width:100%;min-height:220px;box-sizing:border-box;font-family:monospace;white-space:pre;overflow:auto';
        body.addEventListener('input', updateSaveButton);
        block.appendChild(body);
      } else {
        const body = document.createElement('pre');
        body.style.whiteSpace = 'pre-wrap';
        body.style.maxHeight = '30vh';
        body.style.overflow = 'auto';
        body.textContent = member.json !== null
          ? 'JSON member is larger than the 4 MiB edit limit. It will be preserved unchanged.'
          : member.preview;
        block.appendChild(body);
      }
      container.appendChild(block);
    }
    updateSaveButton();
  }

  function collectEdits() {
    const edits = [];
    for (const editor of document.querySelectorAll('textarea[data-save-member-index]')) {
      let value;
      try { value = JSON.parse(editor.value); }
      catch { throw new Error(`Member ${editor.dataset.saveMemberIndex} contains invalid JSON.`); }
      if (JSON.stringify(value) !== editor.dataset.originalJson) {
        edits.push({ index: Number(editor.dataset.saveMemberIndex), json: value });
      }
    }
    return edits;
  }

  function updateSaveButton() {
    const button = $('save-copy');
    if (!button) return;
    try {
      button.disabled = !current || collectEdits().length === 0;
      $('save-copy-note').textContent = button.disabled
        ? 'Change a valid JSON member below to enable Save edited copy. Binary members stay unchanged.'
        : 'Ready to save a new copy. The source file will remain untouched.';
    } catch (error) {
      button.disabled = true;
      $('save-copy-note').textContent = error.message;
    }
  }

  if (!api) {
    $('key-status').textContent = 'This page needs the desktop app.';
    return;
  }

  $('key-save').onclick = async () => {
    try {
      const key = $('key-input').value.trim();
      if (!key) return;
      const result = await api.storeKey(key);
      $('key-input').value = '';
      text({ stored: result });
      await refreshStatus();
    } catch (error) {
      showError(error);
    }
  };

  $('key-clear').onclick = async () => {
    try {
      text(await api.clearKey());
      await refreshStatus();
    } catch (error) {
      showError(error);
    }
  };

  $('choose').onclick = async () => {
    try {
      const result = await api.choose();
      if (result.canceled) return;
      currentFile = result.path;
      $('file').textContent = currentFile;
      $('open').disabled = false;
      $('key-derive').disabled = false;
      render({ file: currentFile, ...(await api.inspect(currentFile)), members: [] });
    } catch (error) {
      showError(error);
    }
  };

  $('key-derive').onclick = async () => {
    try {
      if (!currentFile) return;
      text('Reading candidate keys from your DLL and testing them against this save…');
      const result = await api.deriveKey(currentFile);
      if (result && result.canceled) { text('Cancelled.'); return; }
      text({ derived: true, candidatesTested: result.candidates, header: result.header });
      await refreshStatus();
      render(await api.open(currentFile));
    } catch (error) {
      showError(error);
    }
  };

  $('open').onclick = async () => {
    try {
      if (!currentFile) return;
      text('Decrypting…');
      render(await api.open(currentFile));
      text('Opened. JSON members can be edited below; binary members are preserved when you save a copy.');
    } catch (error) {
      showError(error);
    }
  };

  $('save-copy').onclick = async () => {
    try {
      if (!currentFile) return;
      const edits = collectEdits();
      if (!edits.length) throw new Error('Make a JSON member change first.');
      $('save-copy').disabled = true;
      text('Compressing, saving, and reopening the new copy for verification…');
      const result = await api.saveCopy(currentFile, edits);
      if (result.canceled) { text('Save cancelled; no file was written.'); return; }
      currentFile = result.outputPath;
      $('file').textContent = currentFile;
      if (current) {
        current.file = currentFile;
        $('header').textContent = JSON.stringify({
          file: current.file,
          header: current.header,
          bytes: current.bytes,
          uncompressedBytes: current.uncompressedBytes,
          compressedBytes: current.compressedBytes,
        }, null, 2);
      }
      text({ savedCopy: result.outputPath, editedMemberIds: result.editedMemberIds, bytes: result.outputBytes, verified: result.verified, originalUntouched: true });
      for (const editor of document.querySelectorAll('textarea[data-save-member-index]')) {
        editor.dataset.originalJson = JSON.stringify(JSON.parse(editor.value));
      }
      updateSaveButton();
    } catch (error) {
      showError(error);
      updateSaveButton();
    }
  };

  void refreshStatus();
})();
