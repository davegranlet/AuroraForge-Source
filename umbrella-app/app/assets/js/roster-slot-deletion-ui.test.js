'use strict';

// UI tests for the confirmed wrestler-slot delete control. They drive the real
// page script against the real HTML ids and assert that the button stays
// disabled until the typed confirmation matches, that a multi-attire slot needs
// the explicit "delete every attire" switch, and that the exact identity is sent
// to the preload bridge.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../../roster-editors.html'), 'utf8');
const source = fs.readFileSync(path.join(__dirname, 'roster-editors.js'), 'utf8');

function table(exists = true, ids = [100]) {
  return { exists, ids, count: ids.length, bytes: 1, entries: [], errors: [], shapes: [], wrestlers: ids.map((id) => ({ id })) };
}

function status(mappingEntries) {
  return {
    payloadRoot: 'C:/aurora-project/ModsGoHere',
    projectRoot: 'C:/aurora-project',
    sharedSdb: { exists: true, engSdb: 'C:/aurora-project/ModsGoHere/Sdb/ENG.sdb' },
    tables: {
      arena: { ...table(), nameTableExists: true },
      charmapping: {
        ...table(true, mappingEntries.map((row) => row.wrestlerId)),
        rosterSlots: [...new Set(mappingEntries.map((row) => row.wrestlerId))],
        rosterNames: { 101: { name: 'TWO ATTIRE TEST', nameId: 1 } },
        rosterNameSource: '',
        rosterNameCount: 1,
        rosterNameError: '',
        entries: mappingEntries
      },
      charprofiletable: table(),
      charprofilepro: table(),
      facetextures: table(),
      teams: table(),
      cammove: { ...table(), shapes: [] },
      charmoveset: table()
    },
    attires: {
      exists: true,
      count: 2,
      entries: [
        { row: 0, rosterId: 101, attireNum: 0, linkId: 2404844229, unk1: 1 },
        { row: 1, rosterId: 101, attireNum: 1, linkId: 2053139788, unk1: 1 }
      ],
      unreadableRows: 0,
      error: ''
    }
  };
}

const MAPPING_ROWS = [
  { rowIndex: 0, wrestlerId: 101, fields: { wrestlerId: 101, attireNum: 0, newUnk2: 2404844229 } },
  { rowIndex: 1, wrestlerId: 101, fields: { wrestlerId: 101, attireNum: 1, newUnk2: 2053139788 } }
];

function page(api, extras) {
  const elements = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => [match[1], {
    value: '',
    disabled: true,
    hidden: false,
    checked: false,
    innerHTML: '',
    textContent: '',
    dataset: {},
    handlers: {},
    classList: { toggle() {} },
    addEventListener(type, callback) { this.handlers[type] = callback; }
  }]));
  let ready;
  vm.runInNewContext(source, {
    window: { WWE2K26Desktop: { rosterEditor: api, rosterExtras: extras } },
    document: {
      querySelectorAll() { return []; },
      getElementById(id) { assert.ok(elements.has(id), `missing HTML element ${id}`); return elements.get(id); },
      addEventListener(type, callback) { if (type === 'DOMContentLoaded') ready = callback; }
    }
  });
  ready();
  return (id) => elements.get(id);
}

test('the delete control stays disabled until the typed confirmation and multi-attire switch match', async () => {
  let calls = 0;
  const el = page({
    async chooseFolder() { return status(MAPPING_ROWS); },
    async status() { return null; }
  }, {
    async deleteWrestlerSlot() { calls += 1; throw new Error('not called'); }
  });
  await el('reChoose').handlers.click();
  assert.equal(el('deleteWrestlerPanel').hidden, false);

  el('deleteWrestlerId').value = '101';
  el('deleteWrestlerId').handlers.input();
  assert.equal(el('deleteWrestlerApply').disabled, true);
  assert.match(el('deleteWrestlerHint').textContent, /2 CharacterMapping attire row\(s\)/);

  el('deleteWrestlerConfirm').value = 'DELETE 101';
  el('deleteWrestlerConfirm').handlers.input();
  assert.equal(el('deleteWrestlerApply').disabled, true, 'a multi-attire slot needs removeAll');
  assert.match(el('deleteWrestlerHint').textContent, /delete every attire/);

  el('deleteWrestlerRemoveAll').checked = true;
  el('deleteWrestlerRemoveAll').handlers.change();
  assert.equal(el('deleteWrestlerApply').disabled, false);

  el('deleteWrestlerId').value = '99';
  el('deleteWrestlerId').handlers.input();
  assert.equal(el('deleteWrestlerApply').disabled, true);
  assert.match(el('deleteWrestlerHint').textContent, /protected\/default slot/);

  el('deleteWrestlerId').value = '101';
  el('deleteWrestlerConfirm').value = 'DELETE 102';
  el('deleteWrestlerId').handlers.input();
  assert.equal(el('deleteWrestlerApply').disabled, true);
  assert.match(el('deleteWrestlerHint').textContent, /Type DELETE 101 to confirm/);
  assert.equal(calls, 0, 'no request is made while the confirmation is wrong');
});

test('a confirmed delete sends the exact displayed identity and removeAll/copy flags', async () => {
  let payload;
  const el = page({
    async chooseFolder() { return status(MAPPING_ROWS); },
    async status() { return status(MAPPING_ROWS); }
  }, {
    async deleteWrestlerSlot(input) {
      payload = input;
      return {
        committed: true,
        copyRoot: 'C:/aurora-project-copy-2026-11-11',
        deletion: { wrestlerId: 101, expectedWrestlerId: 101, removeAll: true, removed: { charmapping: true, charprofiletable: true } },
        journalFile: 'C:/aurora-project/.aurora-backups/delete-wrestler-slot-x/transaction.json'
      };
    }
  });
  await el('reChoose').handlers.click();
  el('deleteWrestlerId').value = '101';
  el('deleteWrestlerConfirm').value = 'DELETE 101';
  el('deleteWrestlerRemoveAll').checked = true;
  el('deleteWrestlerWorkOnCopy').checked = true;
  el('deleteWrestlerId').handlers.input();
  assert.equal(el('deleteWrestlerApply').disabled, false);
  await el('deleteWrestlerApply').handlers.click();
  assert.equal(JSON.stringify(payload), JSON.stringify({
    wrestlerId: 101,
    expectedWrestlerId: 101,
    removeAll: true,
    copyProject: true
  }));
  assert.match(el('reResult').textContent, /Deleted wrestler slot 101/);
  assert.match(el('deleteWrestlerHint').textContent, /original project is untouched/);
  assert.equal(el('deleteWrestlerConfirm').value, '');
});
