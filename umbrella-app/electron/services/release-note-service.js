'use strict';

// Shows a release note once per install after the app updates.
//
// The note is deliberately shown from the main process with a native dialog so
// it does not depend on which page the app happens to open at startup, and it is
// recorded in userData so it never repeats on every launch.

const fs = require('fs');
const path = require('path');

const DEFAULT_STATE_FILE = 'release-note-state.json';

function validNote(note) {
  return Boolean(note) && typeof note.id === 'string' && note.id.trim() !== ''
    && typeof note.body === 'string' && note.body.trim() !== '';
}

function createReleaseNoteService(options) {
  const app = options.app;
  const dialog = options.dialog;
  const getWindow = options.getWindow || (() => null);
  const userDataDir = options.userDataDir;
  const log = options.log || (() => {});
  const notesPath = options.notesPath || null;
  const stateFileName = options.stateFileName || DEFAULT_STATE_FILE;

  function loadNotes() {
    if (Array.isArray(options.notes)) return options.notes.filter(validNote);
    if (!notesPath) return [];
    try {
      const parsed = JSON.parse(fs.readFileSync(notesPath, 'utf8'));
      const list = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.notes) ? parsed.notes : [];
      return list.filter(validNote);
    } catch (error) {
      log('release note: cannot read notes (' + String(error.message || error) + ')');
      return [];
    }
  }

  function statePath() {
    return path.join(userDataDir, stateFileName);
  }

  function readSeen() {
    try {
      const parsed = JSON.parse(fs.readFileSync(statePath(), 'utf8'));
      if (Array.isArray(parsed && parsed.seen)) return parsed.seen.map(String);
      if (parsed && typeof parsed.seenNoteId === 'string') return [parsed.seenNoteId];
    } catch (_error) {
      // Missing or unreadable state simply means nothing has been shown yet.
    }
    return [];
  }

  function writeSeen(seen) {
    fs.mkdirSync(userDataDir, { recursive: true });
    const temporary = statePath() + '.tmp';
    fs.writeFileSync(temporary, JSON.stringify({ seen }, null, 2) + '\n', 'utf8');
    fs.renameSync(temporary, statePath());
  }

  async function show(note) {
    const box = {
      type: 'info',
      title: `Aurora Forge NT100 — ${app.getVersion()}`,
      message: note.title || 'A note from the developer',
      detail: note.body,
      buttons: ['Got it'],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    };
    const win = getWindow();
    if (win && typeof dialog.showMessageBox === 'function') await dialog.showMessageBox(win, box);
    else await dialog.showMessageBox(box);
  }

  // force shows the newest note even if it was already dismissed (Help menu).
  async function showPending({ force = false } = {}) {
    if (!force && !app.isPackaged) return { shown: false, reason: 'not-packaged' };

    const notes = loadNotes();
    if (!notes.length) return { shown: false, reason: 'no-notes' };

    const note = notes[notes.length - 1];
    const seen = readSeen();
    if (!force && seen.includes(note.id)) return { shown: false, reason: 'already-seen', id: note.id };

    try {
      await show(note);
    } catch (error) {
      log('release note: dialog failed (' + String(error.message || error) + ')');
      return { shown: false, reason: 'dialog-error', id: note.id, error: String(error.message || error) };
    }

    if (!seen.includes(note.id)) {
      try {
        writeSeen(seen.concat(note.id).slice(-25));
      } catch (error) {
        log('release note: could not record dismissal (' + String(error.message || error) + ')');
      }
    }
    return { shown: true, id: note.id };
  }

  function getState() {
    const notes = loadNotes();
    const seen = readSeen();
    const note = notes.length ? notes[notes.length - 1] : null;
    return {
      latestId: note ? note.id : null,
      pending: Boolean(note) && !seen.includes(note.id),
      seen
    };
  }

  return { showPending, getState };
}

module.exports = { createReleaseNoteService };
