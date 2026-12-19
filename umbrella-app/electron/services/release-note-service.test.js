'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createReleaseNoteService } = require('./release-note-service');

function fixture(t, overrides = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-release-note-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const notesPath = path.join(root, 'release-notes.json');
  fs.writeFileSync(notesPath, JSON.stringify({
    notes: [{ id: 'note-one', title: 'Aurora Forge is 25% of the product', body: 'Line one.\n\nLine two.' }]
  }), 'utf8');
  const shown = [];
  const service = createReleaseNoteService({
    app: { isPackaged: true, getVersion: () => '2.2.7' },
    dialog: { showMessageBox: async (...args) => { shown.push(args[args.length - 1]); return { response: 0 }; } },
    getWindow: () => null,
    userDataDir: path.join(root, 'user-data'),
    notesPath,
    ...overrides
  });
  return { root, notesPath, service, shown };
}

test('the note is shown once and then not again', async (t) => {
  const { service, shown } = fixture(t);

  const first = await service.showPending();
  assert.equal(first.shown, true);
  assert.equal(first.id, 'note-one');
  assert.equal(shown.length, 1);
  assert.equal(shown[0].title, 'Aurora Forge NT100 — 2.2.7');
  assert.equal(shown[0].message, 'Aurora Forge is 25% of the product');
  assert.match(shown[0].detail, /Line one\.\n\nLine two\./, 'paragraph breaks are preserved');

  const second = await service.showPending();
  assert.equal(second.shown, false);
  assert.equal(second.reason, 'already-seen');
  assert.equal(shown.length, 1, 'no second dialog');
});

test('the dismissal survives a new service instance', async (t) => {
  const { root, notesPath, service } = fixture(t);
  await service.showPending();

  const shown = [];
  const restarted = createReleaseNoteService({
    app: { isPackaged: true, getVersion: () => '2.2.7' },
    dialog: { showMessageBox: async (...args) => { shown.push(args[args.length - 1]); return { response: 0 }; } },
    getWindow: () => null,
    userDataDir: path.join(root, 'user-data'),
    notesPath
  });
  const result = await restarted.showPending();
  assert.equal(result.shown, false);
  assert.equal(shown.length, 0);
});

test('a new note is shown after one was already dismissed', async (t) => {
  const { root, notesPath, service } = fixture(t);
  await service.showPending();

  fs.writeFileSync(notesPath, JSON.stringify({
    notes: [
      { id: 'note-one', title: 'Old', body: 'Old body' },
      { id: 'note-two', title: 'New', body: 'New body' }
    ]
  }), 'utf8');

  const shown = [];
  const restarted = createReleaseNoteService({
    app: { isPackaged: true, getVersion: () => '2.2.7' },
    dialog: { showMessageBox: async (...args) => { shown.push(args[args.length - 1]); return { response: 0 }; } },
    getWindow: () => null,
    userDataDir: path.join(root, 'user-data'),
    notesPath
  });
  const result = await restarted.showPending();
  assert.equal(result.shown, true);
  assert.equal(result.id, 'note-two');
  assert.equal(shown[0].message, 'New');
});

test('an unreadable state file does not suppress the note', async (t) => {
  const { root, service } = fixture(t);
  const stateDir = path.join(root, 'user-data');
  fs.mkdirSync(stateDir, { recursive: true });
  fs.writeFileSync(path.join(stateDir, 'release-note-state.json'), 'not json', 'utf8');

  const result = await service.showPending();
  assert.equal(result.shown, true, 'a corrupt state file means the note has not been seen');
});

test('no packaged build and no force means no dialog', async (t) => {
  const { service, shown } = fixture(t, { app: { isPackaged: false, getVersion: () => '2.2.7' } });
  const result = await service.showPending();
  assert.equal(result.shown, false);
  assert.equal(result.reason, 'not-packaged');
  assert.equal(shown.length, 0);

  const forced = await service.showPending({ force: true });
  assert.equal(forced.shown, true, 'the Help menu can still open it from a dev build');
});

test('force shows the note even after it was dismissed', async (t) => {
  const { service, shown } = fixture(t);
  await service.showPending();
  const again = await service.showPending({ force: true });
  assert.equal(again.shown, true);
  assert.equal(shown.length, 2);
});

test('a missing or empty notes file is a no-op', async (t) => {
  const { root, notesPath, service } = fixture(t);
  fs.rmSync(notesPath);
  assert.equal((await service.showPending()).reason, 'no-notes');

  fs.writeFileSync(notesPath, JSON.stringify({ notes: [{ id: '', body: '' }] }), 'utf8');
  assert.equal((await service.showPending()).reason, 'no-notes');
});

test('a failing dialog is reported and does not mark the note as seen', async (t) => {
  const { root, notesPath, service } = fixture(t, {
    dialog: { showMessageBox: async () => { throw new Error('no display'); } }
  });

  const result = await service.showPending();
  assert.equal(result.shown, false);
  assert.equal(result.reason, 'dialog-error');

  const shown = [];
  const retry = createReleaseNoteService({
    app: { isPackaged: true, getVersion: () => '2.2.7' },
    dialog: { showMessageBox: async (...args) => { shown.push(args[args.length - 1]); return { response: 0 }; } },
    getWindow: () => null,
    userDataDir: path.join(root, 'user-data'),
    notesPath
  });
  assert.equal((await retry.showPending()).shown, true, 'the note is not lost');
});

test('getState reports what is pending', async (t) => {
  const { service } = fixture(t);
  assert.deepEqual(service.getState(), { latestId: 'note-one', pending: true, seen: [] });
  await service.showPending();
  assert.deepEqual(service.getState(), { latestId: 'note-one', pending: false, seen: ['note-one'] });
});
