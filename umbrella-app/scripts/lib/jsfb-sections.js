'use strict';

// Validates the canonical JSFB section map. The map is the single place that
// says what each native table is for, which section it belongs to, and which
// one editor system owns that section. verify-package.js calls this so the
// map cannot silently drift away from the 61-table inventory or the catalogue.

const fs = require('fs');
const path = require('path');

const WRITERS = new Set(['dedicated+duplicate', 'dedicated', 'duplicate', 'no-vector', 'field', 'refused']);
const STRUCTURAL_WRITERS = new Set(['dedicated+duplicate', 'dedicated', 'duplicate']);
const MIN_PURPOSE = 20;
const MIN_EVIDENCE = 10;

function loadSections(appRoot) {
  const file = path.join(appRoot, 'data', 'jsfb-sections.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function routeFile(route) {
  return String(route || '').split('#')[0].split('?')[0];
}

function normalize(filePath) {
  return String(filePath || '').replace(/\\/g, '/').toLowerCase();
}

// A structural writer's `tool` may be a bare script path
// ("animation/tools/jsfb-clone-append.js") or a path plus a short parenthetical
// qualifier ("umbrella-app/electron/services/roster-editor-service.js (attire
// transaction)"). Only a path-like token ending in `.js` counts as a file
// claim; a purely descriptive string with no script (e.g.
// "animation/tools/clips-codec (CutsceneNoRegistry append)") has nothing to
// resolve and is accepted as-is.
function toolScriptPath(tool) {
  const match = /([A-Za-z0-9_@.\\/-]+\.js)(?![A-Za-z0-9_.])/.exec(String(tool || ''));
  return match ? match[1] : null;
}

function validateSections(map, options) {
  const opts = options || {};
  const appRoot = opts.appRoot;
  const sortedTables = opts.sortedTables || null;
  const catalog = opts.catalog || null;
  // Tool paths in the map are repo-relative ("animation/tools/..."), while
  // appRoot points at umbrella-app/app, so the repo root is two levels up.
  const repoRoot = opts.repoRoot ? path.resolve(opts.repoRoot) : (appRoot ? path.resolve(appRoot, '..', '..') : null);
  const errors = [];

  if (!map || typeof map !== 'object') return ['section map is not an object'];
  if (map.schemaVersion !== 'auroraforge-jsfb-sections/v1') errors.push('wrong schemaVersion: ' + map.schemaVersion);
  if (!Array.isArray(map.sections) || !map.sections.length) errors.push('no sections declared');
  if (!Array.isArray(map.tables) || !map.tables.length) errors.push('no tables declared');

  const sections = Array.isArray(map.sections) ? map.sections : [];
  const tables = Array.isArray(map.tables) ? map.tables : [];

  if (map.tableCount !== tables.length) errors.push('tableCount ' + map.tableCount + ' does not match ' + tables.length + ' table rows');
  if (map.tableCount !== 61) errors.push('tableCount must be the 61-table editor scope, found ' + map.tableCount);

  const sectionById = new Map();
  for (const section of sections) {
    if (!section || !section.id) { errors.push('a section has no id'); continue; }
    if (sectionById.has(section.id)) errors.push('duplicate section id: ' + section.id);
    sectionById.set(section.id, section);
    if (!section.title) errors.push('section ' + section.id + ' has no title');
    if (!section.purpose || String(section.purpose).length < MIN_PURPOSE) errors.push('section ' + section.id + ' needs a purpose');
    if (!section.gap || String(section.gap).length < MIN_PURPOSE) errors.push('section ' + section.id + ' needs an explicit gap statement');
    if (!['structural', 'field'].includes(section.coverage)) errors.push('section ' + section.id + ' has an unknown coverage value');
    const editors = Array.isArray(section.editors) ? section.editors : (section.editor ? [section.editor] : []);
    if (editors.length !== 1) errors.push('section ' + section.id + ' must name exactly one editor system, found ' + editors.length);
    for (const editor of editors) {
      if (!editor || !editor.id || !editor.title) errors.push('section ' + section.id + ' has an incomplete editor');
      if (editor && appRoot) {
        const rel = routeFile(editor.route);
        if (!rel) errors.push('section ' + section.id + ' editor has no route');
        else if (!fs.existsSync(path.join(appRoot, rel))) errors.push('section ' + section.id + ' editor route does not exist: ' + rel);
      }
      if (editor && catalog && Array.isArray(catalog.capabilities)) {
        const capability = catalog.capabilities.find((item) => item.id === editor.id);
        if (!capability) errors.push('section ' + section.id + ' editor id is not in the catalogue: ' + editor.id);
        else if (routeFile(capability.route) !== routeFile(editor.route)) {
          errors.push('section ' + section.id + ' editor route ' + editor.route + ' disagrees with catalogue route ' + capability.route);
        }
      }
    }
  }

  const seenPaths = new Set();
  const sectionTableCount = new Map();
  for (const table of tables) {
    if (!table || !table.path) { errors.push('a table row has no path'); continue; }
    if (seenPaths.has(table.path)) errors.push('duplicate table path: ' + table.path);
    seenPaths.add(table.path);
    if (!/^[A-Za-z0-9]{4}$/.test(String(table.identifier || ''))) errors.push('table ' + table.path + ' has no valid 4-character identifier');
    const section = sectionById.get(table.section);
    if (!section) errors.push('table ' + table.path + ' names an unknown section: ' + table.section);
    else sectionTableCount.set(section.id, (sectionTableCount.get(section.id) || 0) + 1);
    if (!table.purpose || String(table.purpose).length < MIN_PURPOSE) errors.push('table ' + table.path + ' needs a purpose');
    if (!table.evidence || String(table.evidence).length < MIN_EVIDENCE) errors.push('table ' + table.path + ' needs evidence');
    if (!WRITERS.has(table.writer)) errors.push('table ' + table.path + ' has an unknown writer status: ' + table.writer);
    if (STRUCTURAL_WRITERS.has(table.writer)) {
      if (!table.tool) {
        errors.push('table ' + table.path + ' claims a structural writer but names no tool');
      } else if (repoRoot) {
        // A claim that names a script must name one that still exists, so a
        // renamed or deleted writer tool cannot linger as a structural proof.
        const toolPath = toolScriptPath(table.tool);
        if (toolPath && !fs.existsSync(path.resolve(repoRoot, toolPath))) {
          errors.push('table ' + table.path + ' names a tool that does not exist: ' + toolPath);
        }
      }
    }
    if (table.writer === 'field' && table.tool) {
      errors.push('table ' + table.path + ' claims no structural writer but names a tool');
    }
  }

  for (const section of sections) {
    if (!sectionTableCount.get(section.id)) errors.push('section ' + section.id + ' covers no tables');
    if (section.coverage === 'structural') {
      const owned = tables.filter((table) => table.section === section.id);
      const unproven = owned.filter((table) => table.writer === 'field' || table.writer === 'refused');
      if (unproven.length) errors.push('section ' + section.id + ' claims structural coverage but ' + unproven.map((table) => table.path).join(', ') + ' have no structural writer');
    }
  }

  if (Array.isArray(sortedTables)) {
    const expected = new Set(sortedTables.map(normalize));
    for (const table of tables) if (!expected.has(normalize(table.path))) errors.push('table not in the supplied sorted list: ' + table.path);
    for (const table of sortedTables) if (!seenPaths.has(table)) errors.push('missing from section map: ' + table);
  }

  return errors;
}

function sectionForTable(map, filePath) {
  const normalized = normalize(filePath);
  const tables = (map && map.tables) || [];
  let best = null;
  for (const table of tables) {
    const wanted = normalize(table.path);
    if (normalized.endsWith(wanted) && (!best || wanted.length > normalize(best.path).length)) best = table;
  }
  if (!best) return null;
  const section = ((map && map.sections) || []).find((item) => item.id === best.section) || null;
  return { table: best, section };
}

module.exports = { loadSections, validateSections, sectionForTable, WRITERS };
