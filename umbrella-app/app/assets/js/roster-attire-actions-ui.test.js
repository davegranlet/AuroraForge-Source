'use strict';

// UI tests for the new attire inventory actions. They drive the real page script
// against the real HTML ids and assert the exact payloads sent to the preload
// bridge, including the project folder that scopes every write.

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

function status(attires) {
  return {
    payloadRoot: 'C:/aurora-project/ModsGoHere',
    projectRoot: 'C:/aurora-project',
    sharedSdb: { exists: true, engSdb: 'C:/aurora-project/ModsGoHere/Sdb/ENG.sdb' },
    tables: {
      arena: { ...table(), nameTableExists: true },
      charmapping: { ...table(true, [100]), rosterSlots: [100], rosterNames: {}, rosterNameSource: '', rosterNameCount: 0, rosterNameError: '' },
      charprofiletable: table(),
      charprofilepro: table(),
      facetextures: table(),
      teams: table(),
      cammove: { ...table(), shapes: [] },
      charmoveset: table()
    },
    attires: { exists: true, count: attires.length, entries: attires, unreadableRows: 0, error: '' }
  };
}

function page(api, extras) {
  const elements = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => [match[1], {
    value: '',
    disabled: true,
    hidden: false,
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

const ATTIRE_ROWS = [
  { row: 0, rosterId: 100, attireNum: 0, linkId: 1273033436, unk1: 1 },
  { row: 1, rosterId: 100, attireNum: 2, linkId: 0x90ABCDEF, unk1: 1 }
];

test('attire inventory exposes duplicate and remove controls only for the bridge and alternate rows', async () => {
  const el = page({
    async chooseFolder() { return status(ATTIRE_ROWS); },
    async status() { return null; }
  }, {
    async duplicateAttire() { throw new Error('not called'); },
    async removeAttire() { throw new Error('not called'); }
  });
  await el('reChoose').handlers.click();
  assert.equal(el('attireEditWrestler').disabled, false);
  el('attireEditWrestler').value = '100';
  el('attireEditWrestler').handlers.change();
  assert.equal(el('attireDuplicateApply').disabled, false);
  assert.equal(el('attireEditRow').value, '0');
  assert.equal(el('attireRemoveApply').disabled, true, 'the default slot cannot be removed');
  el('attireEditRow').value = '1';
  el('attireEditRow').handlers.change();
  assert.equal(el('attireRemoveApply').disabled, false);
  assert.match(el('attireEditRow').innerHTML, /attire 0 \(default\)/);
  assert.match(el('attireEditRow').innerHTML, /attire 2/);
  assert.equal(el('attires').hidden, false);
});

test('duplicate sends the loaded project folder, wrestler, source slot and optional target', async () => {
  let payload;
  const el = page({
    async chooseFolder() { return status(ATTIRE_ROWS); },
    async status() { return null; }
  }, {
    async duplicateAttire(input) {
      payload = input;
      return {
        duplicate: { wrestlerId: 100, sourceAttireNum: 0, attireNum: 3, sourceLinkId: 1273033436, linkId: 10401004 },
        backupDir: 'C:/aurora-project/.aurora-backups/add-attire-x'
      };
    }
  });
  await el('reChoose').handlers.click();
  el('attireEditWrestler').value = '100';
  el('attireEditWrestler').handlers.change();
  el('attireEditRow').value = '0';
  el('attireDupSlot').value = '3';
  await el('attireDuplicateApply').handlers.click();
  assert.equal(JSON.stringify(payload), JSON.stringify({
    wrestlerId: 100,
    sourceAttireNum: 0,
    copyProject: false,
    targetAttireNum: 3
  }));
  assert.match(el('attireEditHint').textContent, /three registration tables/);
  assert.match(el('attireEditHint').textContent, /Shared SDB unchanged/);
  assert.match(el('reResult').textContent, /Duplicated attire 0 as slot 3/);
});

test('duplicate leaves the target slot blank so the service picks the next free slot', async () => {
  let payload;
  const el = page({
    async chooseFolder() { return status(ATTIRE_ROWS); },
    async status() { return null; }
  }, {
    async duplicateAttire(input) {
      payload = input;
      return { duplicate: { wrestlerId: 100, sourceAttireNum: 2, attireNum: 1, linkId: 10401003 }, backupDir: 'b' };
    }
  });
  await el('reChoose').handlers.click();
  el('attireEditWrestler').value = '100';
  el('attireEditWrestler').handlers.change();
  el('attireEditRow').value = '1';
  el('attireDupSlot').value = '   ';
  await el('attireDuplicateApply').handlers.click();
  assert.equal(payload.sourceAttireNum, 2);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(payload, 'targetAttireNum'), false);
});

test('remove sends the displayed row and link identity and refuses the default slot in the UI', async () => {
  let payload;
  const el = page({
    async chooseFolder() { return status(ATTIRE_ROWS); },
    async status() { return null; }
  }, {
    async removeAttire(input) {
      payload = input;
      return {
        removal: { wrestlerId: 100, attireNum: 2, linkId: 0x90ABCDEF, removed: { costumes: true, mapping: true, profiles: true }, sdbChanged: false },
        backupDir: 'C:/aurora-project/.aurora-backups/add-attire-y'
      };
    }
  });
  await el('reChoose').handlers.click();
  el('attireEditWrestler').value = '100';
  el('attireEditWrestler').handlers.change();
  el('attireEditRow').value = '0';
  await el('attireRemoveApply').handlers.click();
  assert.strictEqual(payload, undefined, 'the default slot is refused before IPC');
  assert.match(el('reStatus').textContent, /default attire \(slot 0\) cannot be removed/);
  el('attireEditRow').value = '1';
  await el('attireRemoveApply').handlers.click();
  assert.equal(JSON.stringify(payload), JSON.stringify({
    wrestlerId: 100,
    costumeRow: 1,
    expectedLinkId: 0x90ABCDEF,
    expectedAttireNum: 2,
    copyProject: false
  }));
  assert.match(el('attireEditHint').textContent, /Outfit files and shared SDB unchanged/);
});

test('a service refusal is shown and the newly refreshed inventory controls stay usable', async () => {
  const el = page({
    async chooseFolder() { return status(ATTIRE_ROWS); },
    async status() { return status(ATTIRE_ROWS); }
  }, {
    async removeAttire() { throw new Error('Attire link 2404844229 is not registered exactly once in CharacterMapping (found 0); removal would orphan a row.'); }
  });
  await el('reChoose').handlers.click();
  el('attireEditWrestler').value = '100';
  el('attireEditWrestler').handlers.change();
  el('attireEditRow').value = '1';
  await el('attireRemoveApply').handlers.click();
  assert.match(el('reStatus').textContent, /not registered exactly once in CharacterMapping/);
  assert.match(el('attireEditHint').textContent, /not registered exactly once/);
  assert.equal(el('attireRemoveApply').disabled, false);
});

test('slot assignment uses the extras bridge, sends the loaded folder, and reports checked tables', async () => {
  let payload;
  const assigned = status(ATTIRE_ROWS);
  assigned.tables.charmapping.entries = [{ rowIndex: 0, wrestlerId: 100, name: 'TEST', fields: { wrestlerId: 100 } }];
  const el = page({
    async chooseFolder() { return assigned; },
    async status() { return null; }
  }, {
    async assignWrestlerSlot(input) {
      payload = input;
      return {
        operation: {
          action: 'roster-slot-assign',
          rowIndex: 0,
          previousWrestlerId: 100,
          wrestlerId: 15500,
          collisionTablesChecked: [
            { label: 'CharProfileTable', relativePath: 'Roster/CharProfileTable.jsfb', contains: false },
            { label: 'CostumesTable', relativePath: 'Characters/CostumesTable.jsfb', contains: false }
          ]
        }
      };
    }
  });
  await el('reChoose').handlers.click();
  el('cmRow').value = '0';
  el('cmRow').handlers.change();
  el('cmReplaceId').value = '15500';
  await el('cmReplaceApply').handlers.click();
  assert.equal(JSON.stringify(payload), JSON.stringify({
    operation: 'replace-wrestler-id',
    rowIndex: 0,
    expectedWrestlerId: 100,
    newWrestlerId: 15500
  }));
  assert.match(el('cmReplaceHint').textContent, /CharProfileTable, CostumesTable/);
  assert.match(el('reResult').textContent, /roster-slot-assign/);
});

test('slot assignment keeps the legacy editor channel when the extras bridge is absent', async () => {
  let legacy;
  const assigned = status(ATTIRE_ROWS);
  assigned.tables.charmapping.entries = [{ rowIndex: 0, wrestlerId: 100, name: 'TEST', fields: { wrestlerId: 100 } }];
  const el = page({
    async chooseFolder() { return assigned; },
    async status() { return null; },
    async applyCharacterMappingEdit(input) {
      legacy = input;
      return { operation: { rowIndex: 0, previousWrestlerId: 100, wrestlerId: 15501 } };
    }
  }, undefined);
  await el('reChoose').handlers.click();
  el('cmRow').value = '0';
  el('cmRow').handlers.change();
  el('cmReplaceId').value = '15501';
  await el('cmReplaceApply').handlers.click();
  assert.equal(legacy.newWrestlerId, 15501);
  assert.equal(el('cmReplaceId').value, '');
});
