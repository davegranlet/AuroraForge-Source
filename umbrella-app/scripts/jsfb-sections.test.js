'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { loadSections, validateSections, sectionForTable } = require('./lib/jsfb-sections');

const appRoot = path.join(__dirname, '..', 'app');
const map = loadSections(appRoot);
const catalog = JSON.parse(fs.readFileSync(path.join(appRoot, 'data', 'not-tribute-2k26.json'), 'utf8'));

test('the section map covers every native table exactly once', () => {
  assert.deepStrictEqual(validateSections(map, { appRoot, catalog }), []);
  assert.strictEqual(map.tables.length, 61);
  assert.strictEqual(new Set(map.tables.map((table) => table.path)).size, 61);
});

test('every section names exactly one editor system that exists', () => {
  assert.strictEqual(map.sections.length, 14);
  for (const section of map.sections) {
    assert.ok(section.editor, section.id + ' has no editor');
    const route = section.editor.route.split('#')[0];
    assert.ok(fs.existsSync(path.join(appRoot, route)), section.id + ' route missing: ' + route);
    assert.ok(catalog.capabilities.some((item) => item.id === section.editor.id), section.id + ' editor missing from catalogue');
  }
});

test('structural coverage never sits above a field-only table', () => {
  for (const section of map.sections.filter((item) => item.coverage === 'structural')) {
    const owned = map.tables.filter((table) => table.section === section.id);
    assert.ok(owned.length > 0, section.id + ' owns no tables');
    assert.ok(owned.every((table) => table.writer !== 'field' && table.writer !== 'refused'), section.id + ' overclaims');
  }
});

test('a native path resolves to its section and owner', () => {
  const hit = sectionForTable(map, 'C:\\mods\\Entrances\\EntranceListData.jsfb');
  assert.ok(hit);
  assert.strictEqual(hit.table.path, 'Entrances/EntranceListData.jsfb');
  assert.strictEqual(hit.section.id, 'entrances');
  assert.strictEqual(hit.section.editor.route, 'entry-studio.html');
  assert.strictEqual(sectionForTable(map, 'C:\\mods\\Particle\\gamejptclconfig.jsfb').section.id, 'particles');
  assert.strictEqual(sectionForTable(map, 'C:\\mods\\unknown.jsfb'), null);
});

test('a structural writer must name a tool script that exists', () => {
  const broken = JSON.parse(JSON.stringify(map));
  const table = broken.tables.find((item) => item.writer === 'duplicate' && item.tool);
  assert.ok(table, 'expected a duplicate-writer row to mutate');
  table.tool = 'animation/tools/does-not-exist.js';
  const errors = validateSections(broken, { appRoot, catalog });
  assert.ok(
    errors.some((error) => error.includes('names a tool that does not exist: animation/tools/does-not-exist.js') && error.includes(table.path)),
    'expected a missing-tool error, got: ' + JSON.stringify(errors)
  );
});

test('the validator rejects a broken map', () => {
  const broken = JSON.parse(JSON.stringify(map));
  broken.sections = broken.sections.filter((section) => section.id !== 'particles');
  broken.tables.push({ ...broken.tables[0] });
  const errors = validateSections(broken, { appRoot, catalog });
  assert.ok(errors.some((error) => error.includes('unknown section: particles')));
  assert.ok(errors.some((error) => error.includes('duplicate table path')));
});
