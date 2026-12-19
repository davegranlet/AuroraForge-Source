'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const MAX_SCAN_FILES = 6000;
const MAX_TREE_NODES = 400;
const MAX_VECTOR_RECORDS = 200;
const MAX_FIELD_PREVIEWS = 24;
const MAX_DUPLICATE_TARGETS = 1000;
const DUPLICATE_SCHEMA = 'aurora-forge-jsfb-duplicate/v1';
const DUPLICATE_TARGETS_SCHEMA = 'aurora-forge-jsfb-duplicate-targets/v1';
const HIDE_CONTROL_BASENAME = 'hidectrldata.hidelink.jsfb';
const SECTION_MAP_FILE = path.join(__dirname, '..', '..', 'app', 'data', 'jsfb-sections.json');

let sectionMapCache = null;

function sectionMap() {
  if (sectionMapCache) return sectionMapCache;
  try {
    sectionMapCache = JSON.parse(fs.readFileSync(SECTION_MAP_FILE, 'utf8'));
  } catch (error) {
    sectionMapCache = { sections: [], tables: [] };
  }
  return sectionMapCache;
}

function sectionEntry(relativePath) {
  const normalized = String(relativePath || '').replace(/\\/g, '/').toLowerCase();
  let best = null;
  for (const table of sectionMap().tables || []) {
    const wanted = String(table.path || '').replace(/\\/g, '/').toLowerCase();
    if (normalized.endsWith(wanted) && (!best || wanted.length > best.path.length)) best = table;
  }
  if (!best) return null;
  const section = (sectionMap().sections || []).find((item) => item.id === best.section) || null;
  return { table: best, section };
}

function humanizeTableName(filePath) {
  const base = path.basename(String(filePath || '')).replace(/\.jsfb$/i, '');
  return base
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function duplicateError(message) {
  return new Error('Duplicate record: ' + message);
}

function readScalarAt(buffer, at, width) {
  if (width === 1) return buffer.readUInt8(at);
  if (width === 2) return buffer.readUInt16LE(at);
  if (width === 4) return buffer.readUInt32LE(at);
  return null;
}

function fieldBytesEqual(before, beforeAt, after, afterAt, size) {
  if (beforeAt + size > before.length || afterAt + size > after.length) return false;
  return before.subarray(beforeAt, beforeAt + size).equals(after.subarray(afterAt, afterAt + size));
}

function sha256Buffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

function createJsfbEditorService(options) {
  const appRoot = path.resolve(options.appRoot);
  const bundledToolPath = options.bundledToolPath;

  function firstExisting(candidates) {
    return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || candidates[0];
  }

  function toolsDir() {
    return firstExisting([
      path.join(appRoot, '..', '..', 'animation', 'tools'),
      bundledToolPath('entry-studio', 'tools'),
      bundledToolPath('sl', 'animation', 'tools')
    ]);
  }

  let libCache = null;
  function lib() {
    if (!libCache) libCache = require(path.join(toolsDir(), 'jsfb-append-lib.js'));
    return libCache;
  }

  let fieldEditorCache = null;
  function fieldEditor() {
    if (!fieldEditorCache) fieldEditorCache = require(path.join(toolsDir(), 'jsfb-field-editor.js'));
    return fieldEditorCache;
  }

  let cloneAppendCache = null;
  function cloneAppend() {
    if (!cloneAppendCache) cloneAppendCache = require(path.join(toolsDir(), 'jsfb-clone-append.js'));
    return cloneAppendCache;
  }

  let structAppenderCache = null;
  function structAppender() {
    if (!structAppenderCache) structAppenderCache = require(path.join(toolsDir(), 'jsfb-struct-appender.js'));
    return structAppenderCache;
  }

  // Read every addressable field so the page can offer a safe edit table.
  function listFields(file) {
    const resolved = path.resolve(String(file));
    const source = unwrappedSource(resolved);
    try {
      const fields = fieldEditor().listFields(source.file);
      return { file: resolved, count: fields.length, fields };
    } finally {
      source.cleanup();
    }
  }

  // Bounded variant for containers that are too large to walk in full on a click.
  function listFieldsBounded(file, options) {
    const resolved = path.resolve(String(file));
    const source = unwrappedSource(resolved);
    try {
      const result = fieldEditor().listFieldsBounded(source.file, options || {});
      return { file: resolved, ...result };
    } finally {
      source.cleanup();
    }
  }

  // Apply same-width field changes to a new file. The module verifies that no byte
  // outside the requested fields changed, and refuses to overwrite anything.
  function writeFields(file, output, patches) {
    const input = path.resolve(String(file));
    const target = path.resolve(String(output || ''));
    if (!target) throw new Error('Choose an output file.');
    if (input === target) throw new Error('Choose a different output file.');
    if (!Array.isArray(patches) || !patches.length) throw new Error('No field changes to write.');
    for (const patch of patches) {
      if (!patch || typeof patch.table !== 'number' || typeof patch.field !== 'number') throw new Error('A field change needs a table offset and field id.');
    }
    if (fs.existsSync(target)) throw new Error('Refusing to overwrite the output file.');
    const located = lib().locateJsfb(fs.readFileSync(input));
    if (!located) throw new Error('This file is not a readable JSFB.');
    if (located.wrapper !== 'none') {
      throw new Error(`This file is wrapped (${located.wrapper}). Aurora can open and inspect it, but it will not rewrite the wrapper yet. Save the unwrapped payload first.`);
    }
    return fieldEditor().applyPatches(input, target, patches);
  }

  function schemaFor(identifier, relativePath) {
    const normalized = String(relativePath || '').replace(/\\/g, '/').toLowerCase();
    const base = path.basename(normalized);
    const known = {
      Entr: { name: 'Entrance registry', purpose: 'Create-an-Entrance picker rows, names, motion fields, and section rows.', status: 'writer', route: 'entry-studio.html', action: 'Open Entry Studio' },
      Vict: { name: 'Victory registry', purpose: 'Victory motion rows selected by the victory picker.', status: 'writer', route: 'entry-studio.html', action: 'Open Entry Studio' },
      Cuts: { name: 'Cutscene registry', purpose: 'Cutscene picker rows and cutscene registration.', status: 'writer', route: 'entry-studio.html', action: 'Open Entry Studio' },
      CMov: { name: 'CAM move data', purpose: 'Create-a-Move registration and move-assignment rows.', status: 'writer', route: 'roster-editors.html#movedata', action: 'Open Move Data Editor' },
      Team: { name: 'Teams and stables', purpose: 'Team/stable registry rows and their detail records.', status: 'writer', route: 'roster-editors.html#teams', action: 'Open Team Editor' },
      Musi: { name: 'Music list', purpose: 'Entrance music tracks: music ID, title, and star name.', status: 'writer', route: 'audio-studio.html', action: 'Open Audio Studio' },
      StCr: { name: 'Create-an-Show', purpose: 'Show nameplates, designs, music, replay, transitions, and commentary tables.', status: 'inspect', route: '', action: '' },
      Aren: { name: 'Arena registry', purpose: 'Arena definitions, displayed-arena order, and Create-an-Arena assets.', status: 'inspect', route: '', action: '' },
      Movi: { name: 'Movie and titantron registry', purpose: 'Movie/titantron registration and superstar/arena tron packages.', status: 'writer', route: 'gfx-manager.html', action: 'Open GFX Manager' },
      Logo: { name: 'Logo and crowd-sign catalog', purpose: 'Logo, design, letter, and crowd-sign registration tables.', status: 'inspect', route: '', action: '' },
      Matc: { name: 'Match and rules data', purpose: 'Match creator tables, rule flags, scoring, and stipulations.', status: 'inspect', route: '', action: '' },
      Soun: { name: 'Menu soundtrack list', purpose: 'Global menu soundtrack entries.', status: 'inspect', route: '', action: '' },
      Supe: { name: 'Superstar presentation setup', purpose: 'Per-superstar titantron, entrance, and CAS presentation setup.', status: 'inspect', route: '', action: '' },
      Stab: { name: 'Stable announcement strings', purpose: 'Stable-name announcement records.', status: 'inspect', route: '', action: '' },
      Pres: { name: 'Lighting preset', purpose: 'LightShow lighting presets used by entrances and shows. Inspect here; no dedicated writer is claimed.', status: 'inspect', route: '', action: '' },
      Data: { name: 'Data table', purpose: 'A general JSFB data table. The exact schema depends on the native path.', status: 'inspect', route: '', action: '' },
      Play: { name: 'Play / face table', purpose: 'Player-default or face-texture registration depending on the native path.', status: 'inspect', route: '', action: '' }
    };

    let info = known[identifier] || { name: 'Generic JSFB table', purpose: 'A JSFB table without a schema-specific Aurora editor yet. Inspect it here; no safe writer is claimed.', status: 'inspect', route: '', action: '' };

    if (identifier === 'Movi' && base !== 'moviedatatable.jsfb') {
      info = { name: 'Movie registry structure', purpose: 'A Movi table without the MovieDataTable-specific Aurora editor route.', status: 'inspect', route: '', action: '' };
    }

    if (identifier === 'Char') {
      if (base === 'charactermapping.jsfb') info = { name: 'Character mapping', purpose: 'Character-to-model/asset mapping rows. This is the wrestler-slot registration table.', status: 'writer', route: 'roster-editors.html#wrestler', action: 'Open Wrestler Slot Editor' };
      else if (base === 'charprofiletable.jsfb') info = { name: 'Character profile table', purpose: 'Character profile rows and presentation references.', status: 'writer', route: 'roster-editors.html#details', action: 'Open Character Details Editor' };
      else if (base === 'charprofilepro.jsfb') info = { name: 'Character profile pro', purpose: 'Extended character profile rows used by the 2K25 pipeline.', status: 'writer', route: 'roster-editors.html#details', action: 'Open Character Details Editor' };
      else if (base === 'charmovesetdatatable.jsfb') info = { name: 'Character movesets', purpose: 'Per-character moveset graphs and moveset slot links.', status: 'writer', route: 'roster-editors.html#movesets', action: 'Open Moveset Editor' };
    }
    if (identifier === 'Play' && base === 'facetextures.jsfb') info = { name: 'Face texture registration', purpose: 'Face-texture registration rows used by the render/face pipeline.', status: 'writer', route: 'roster-editors.html#renders', action: 'Open Render & Face Editor' };
    if (base === 'stableentrancelistdata.jsfb') info = { name: 'Stable entrance list data', purpose: 'Stable entrance list rows: the entrance a team or stable uses.', status: 'inspect', route: '', action: '' };
    if (identifier === 'Data' && (base === 'pyrosfxdata.jsfb' || normalized.includes('pyro'))) info = { name: 'Pyro SFX data', purpose: 'Pyro sound-effect mapping table. Inspection only; no proven writer is present.', status: 'inspect', route: '', action: '' };

    // The section map is the canonical classifier: it is path-aware (several
    // tables share an identifier) and names the one editor system that owns
    // the table's section.
    const entry = sectionEntry(relativePath);
    let sectionFields = { section: '', sectionTitle: '', writer: '' };
    if (entry && entry.section && entry.section.editor) {
      const structural = ['dedicated+duplicate', 'dedicated', 'duplicate'].includes(entry.table.writer);
      const externalEditor = entry.section.editor.id !== 'jsfb-editor';
      const routeFile = String(entry.section.editor.route || '').split('#')[0];
      const routeMissing = !info.route || !fs.existsSync(path.join(__dirname, '..', '..', 'app', routeFile));
      const generic = info.name === 'Generic JSFB table';
      info = {
        name: entry.table.name || (generic ? humanizeTableName(relativePath) : info.name),
        purpose: entry.table.purpose,
        status: structural || (entry.table.writer === 'refused' && externalEditor) ? 'writer' : 'inspect',
        route: generic || routeMissing ? entry.section.editor.route : info.route,
        action: generic || routeMissing ? 'Open ' + entry.section.editor.title : info.action
      };
      sectionFields = { section: entry.section.id, sectionTitle: entry.section.title, writer: entry.table.writer };
    }

    return {
      identifier,
      ...sectionFields,
      ...info
    };
  }

  function scalarSummary(buffer, at, size) {
    const result = { size, offset: at };
    try {
      if (size >= 8) {
        result.u64 = buffer.readBigUInt64LE(at).toString();
        result.u32 = buffer.readUInt32LE(at);
        result.i32 = buffer.readInt32LE(at);
      } else if (size === 4) {
        result.u32 = buffer.readUInt32LE(at);
        result.i32 = buffer.readInt32LE(at);
        result.f32 = buffer.readFloatLE(at);
      } else if (size === 2) {
        result.u16 = buffer.readUInt16LE(at);
      } else if (size === 1) {
        result.u8 = buffer.readUInt8(at);
      }
    } catch (_error) {
      result.error = 'read out of bounds';
    }
    return result;
  }

  function tryVector(buffer, at) {
    if (at < 8 || at + 4 > buffer.length) return null;
    const count = buffer.readUInt32LE(at);
    if (count > 500000) return null;
    if (at + 4 + count * 4 > buffer.length) return null;
    const records = [];
    const limit = Math.min(count, 12);
    let tableHits = 0;
    for (let index = 0; index < limit; index += 1) {
      const slot = at + 4 + index * 4;
      const rel = buffer.readUInt32LE(slot);
      if (!rel) continue;
      const target = slot + rel;
      if (target < 0 || target + 4 > buffer.length) continue;
      if (lib().tableAt(buffer, target)) tableHits += 1;
    }
    if (count > 0 && tableHits === 0) return null;
    for (let index = 0; index < limit; index += 1) {
      const slot = at + 4 + index * 4;
      const rel = buffer.readUInt32LE(slot);
      if (!rel) continue;
      const target = slot + rel;
      if (lib().tableAt(buffer, target)) records.push({ index, offset: target });
    }
    return { count, offset: at, records };
  }

  function pointerTarget(buffer, field) {
    if (!field || field.size < 4) return null;
    const rel = buffer.readUInt32LE(field.at);
    if (!rel) return null;
    const target = field.at + rel;
    if (target <= field.at || target >= buffer.length) return null;
    return target;
  }

  function describeTable(buffer, tableOffset, depth, context) {
    if (context.nodes >= MAX_TREE_NODES) {
      context.truncated = true;
      return { kind: 'truncated' };
    }
    const resolved = lib().tableAt(buffer, tableOffset);
    if (!resolved) return null;
    if (context.visited.has(tableOffset)) return { kind: 'table', offset: tableOffset, repeated: true };
    context.visited.add(tableOffset);
    context.nodes += 1;
    const node = {
      kind: 'table',
      offset: tableOffset,
      vtableOffset: resolved.vtable,
      vtableBytes: resolved.vsize,
      objectBytes: resolved.osize,
      fields: []
    };
    for (const field of resolved.fields.slice(0, MAX_FIELD_PREVIEWS)) {
      const preview = { field: field.field, offset: field.at, size: field.size, scalar: scalarSummary(buffer, field.at, field.size) };
      const target = pointerTarget(buffer, field);
      if (target !== null) {
        // Movi's root fields are tables, but their first bytes can also look
        // like a short vector to the schema-agnostic vector heuristic. The
        // complete Tribute 26 MovieDataTable graph confirms root field 0/1/2
        // point to GFXList/Superstar/Arena tables respectively.
        const moviRootTable = context.identifier === 'Movi' && depth === 0 && field.field <= 2;
        const table = moviRootTable ? lib().tableAt(buffer, target) : null;
        const vector = table ? null : tryVector(buffer, target);
        if (table) {
          preview.pointer = { kind: 'table', offset: target };
          if (depth < 2) preview.child = describeTable(buffer, target, depth + 1, context);
        } else if (vector) {
          preview.pointer = { kind: 'vector', offset: target, count: vector.count };
          if (depth < 2) {
            preview.children = vector.records.slice(0, 8).map((record) => describeTable(buffer, record.offset, depth + 1, context)).filter(Boolean);
          }
        } else {
          const nestedTable = lib().tableAt(buffer, target);
          if (nestedTable && depth < 2) {
            preview.pointer = { kind: 'table', offset: target };
            preview.child = describeTable(buffer, target, depth + 1, context);
          }
        }
      }
      node.fields.push(preview);
    }
    return node;
  }

  function inspectBuffer(buffer, filePath) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 8) throw new Error('JSFB is shorter than 8 bytes');
    const header = lib().readHeader(buffer);
    const root = lib().tableAt(buffer, header.root);
    if (!root) throw new Error('JSFB root table is invalid');
    const identifier = header.ident;
    const schemaInfo = schemaFor(identifier, filePath);
    const context = { identifier, nodes: 0, visited: new Set(), truncated: false };
    const tree = describeTable(buffer, header.root, 0, context);

    const records = [];
    const rootField0 = root.fields.find((field) => field.field === 0);
    if (rootField0 && identifier !== 'Movi') {
      const target = pointerTarget(buffer, rootField0);
      if (target !== null) {
        const vector = tryVector(buffer, target);
        if (vector) {
          const limit = Math.min(vector.count, MAX_VECTOR_RECORDS);
          for (let index = 0; index < limit; index += 1) {
            const slot = vector.offset + 4 + index * 4;
            const rel = buffer.readUInt32LE(slot);
            if (!rel) continue;
            const recordAt = slot + rel;
            const resolved = lib().tableAt(buffer, recordAt);
            if (!resolved) continue;
            const fields = resolved.fields.slice(0, 8).map((field) => ({
              field: field.field,
              offset: field.at,
              size: field.size,
              scalar: scalarSummary(buffer, field.at, field.size)
            }));
            records.push({ index, offset: recordAt, vtableOffset: resolved.vtable, objectBytes: resolved.osize, fields });
          }
        }
      }
    }

    return {
      schema: 'aurora-forge-jsfb-editor/v1',
      file: filePath,
      bytes: buffer.length,
      sha256: sha256Buffer(buffer),
      identifier,
      rootOffset: header.root,
      rootTable: {
        offset: root.table,
        vtableOffset: root.vtable,
        vtableBytes: root.vsize,
        objectBytes: root.osize,
        fieldCount: root.fields.length
      },
      schemaInfo,
      tree,
      recordCount: records.length,
      records,
      truncated: context.truncated || records.length === MAX_VECTOR_RECORDS
    };
  }

  function inspectFile(filePath) {
    const resolved = path.resolve(filePath);
    const stat = fs.lstatSync(resolved);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Choose a regular .jsfb file');
    if (path.extname(resolved).toLowerCase() !== '.jsfb') throw new Error('Only .jsfb files can be opened here');
    const raw = fs.readFileSync(resolved);
    const located = lib().locateJsfb(raw);
    if (!located) {
      const head = raw.subarray(0, Math.min(16, raw.length)).toString('hex').replace(/(..)/g, '$1 ').trim();
      throw new Error(`This is not a readable JSFB: the first bytes (${head || 'empty'}) are not a FlatBuffer root. `
        + 'Aurora also tried a zlib container and 4-64 byte prefixes. If this file came out of a CAK, '
        + 'extract it with Aurora\'s CAK extractor so compressed payloads are decoded.');
    }
    const inspection = inspectBuffer(located.buffer, resolved);
    inspection.wrapper = located.wrapper;
    inspection.prefixBytes = located.offset;
    inspection.containerBytes = raw.length;
    return inspection;
  }

  // Field listing reads a path, so a wrapped file is unwrapped into a temp copy.
  function unwrappedSource(filePath) {
    const raw = fs.readFileSync(filePath);
    const located = lib().locateJsfb(raw);
    if (located && located.wrapper === 'none') return { file: filePath, cleanup: () => {} };
    if (!located) {
      const head = raw.subarray(0, Math.min(16, raw.length)).toString('hex').replace(/(..)/g, '$1 ').trim();
      throw new Error(`This is not a readable JSFB (first bytes: ${head || 'empty'}).`);
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-jsfb-'));
    const target = path.join(dir, 'unwrapped.jsfb');
    fs.writeFileSync(target, located.buffer);
    return { file: target, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
  }

  function scanFolder(folder) {
    const root = path.resolve(folder);
    const stat = fs.lstatSync(root);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Choose a regular folder');
    const groups = new Map();
    let total = 0;
    let shown = 0;
    let truncated = false;
    const walk = (dir) => {
      if (total >= MAX_SCAN_FILES) { truncated = true; return; }
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_error) { return; }
      for (const entry of entries) {
        if (total >= MAX_SCAN_FILES) { truncated = true; return; }
        const full = path.join(dir, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) { walk(full); continue; }
        if (!entry.name.toLowerCase().endsWith('.jsfb')) continue;
        total += 1;
        const relative = path.relative(root, full).replace(/\\/g, '/');
        let identifier = '';
        try {
          const fd = fs.openSync(full, 'r');
          const head = Buffer.alloc(8);
          fs.readSync(fd, head, 0, 8, 0);
          fs.closeSync(fd);
          identifier = head.toString('latin1', 4, 8);
        } catch (_error) { identifier = ''; }
        const top = relative.includes('/') ? relative.split('/')[0] : '(root)';
        if (!groups.has(top)) groups.set(top, { folder: top, files: [], identifiers: {} });
        const group = groups.get(top);
        group.files.push({ relativePath: relative, bytes: fs.statSync(full).size, identifier });
        group.identifiers[identifier || '(unknown)'] = (group.identifiers[identifier || '(unknown)'] || 0) + 1;
        shown += 1;
      }
    };
    walk(root);
    return {
      schema: 'aurora-forge-jsfb-scan/v1',
      root,
      total,
      shown,
      truncated,
      groups: [...groups.values()].sort((a, b) => a.folder.localeCompare(b.folder)).map((group) => ({
        folder: group.folder,
        count: group.files.length,
        identifiers: group.identifiers,
        files: group.files.slice(0, 400)
      }))
    };
  }

  function exportStructure(filePath, outputPath) {
    const inspection = inspectFile(filePath);
    const output = path.resolve(outputPath);
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, JSON.stringify(inspection, null, 2) + '\n', 'utf8');
    return { output, bytes: fs.statSync(output).size, identifier: inspection.identifier };
  }

  // Read-only structural comparison of two JSFB files. Field labels are not
  // assigned: the report carries offsets, widths, and raw values only, so it can
  // be used as evidence before any writer is attempted.
  function compareFiles(fileA, fileB) {
    const resolvedA = path.resolve(String(fileA || ''));
    const resolvedB = path.resolve(String(fileB || ''));
    for (const [resolved, label] of [[resolvedA, 'first'], [resolvedB, 'second']]) {
      const stat = fs.lstatSync(resolved);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`Choose a regular .jsfb file for the ${label} table`);
      if (path.extname(resolved).toLowerCase() !== '.jsfb') throw new Error('Only .jsfb files can be compared here');
    }
    const differ = require(path.join(toolsDir(), 'diff-jsfb-tables.js'));
    const diff = differ.diffJsfbFiles(resolvedA, resolvedB, { maxRecords: MAX_VECTOR_RECORDS });
    const summary = diff.summary;
    return {
      schema: 'aurora-forge-jsfb-compare/v1',
      a: { file: diff.a.file, bytes: diff.a.bytes, sha256: diff.a.sha256, identifier: diff.a.identifier, tableCount: diff.a.tableCount, recordCount: diff.a.recordCount },
      b: { file: diff.b.file, bytes: diff.b.bytes, sha256: diff.b.sha256, identifier: diff.b.identifier, tableCount: diff.b.tableCount, recordCount: diff.b.recordCount },
      summary: {
        byteEqual: summary.byteEqual,
        identifierEqual: summary.identifierEqual,
        bytesDelta: summary.bytesDelta,
        tableCountDelta: summary.tableCountDelta,
        recordCountDelta: summary.recordCountDelta,
        recordsSame: summary.recordsSame,
        recordsChanged: summary.recordsChanged,
        recordsAdded: summary.recordsAdded,
        recordsRemoved: summary.recordsRemoved,
        nestedVectorChanges: summary.nestedVectorChanges,
        stringsAdded: summary.stringsAdded,
        stringsRemoved: summary.stringsRemoved,
        shapeDeltas: summary.shapeDeltas
      },
      changes: diff.records
        .filter((record) => record.changes.length)
        .map((record) => ({
          index: record.index,
          tableOffset: record.a ? record.a.tableOffset : record.b.tableOffset,
          changes: record.changes.map((change) => ({
            path: change.path,
            kind: change.kind,
            field: change.field === undefined ? null : change.field,
            a: change.a ? { storageBytes: change.a.storageBytes, storageWidth: change.a.storageWidth, u32: change.a.u32, count: change.a.count, tableEntries: change.a.tableEntries, fields: change.a.fields ? change.a.fields.map((field) => field.storageBytes) : undefined } : null,
            b: change.b ? { storageBytes: change.b.storageBytes, storageWidth: change.b.storageWidth, u32: change.b.u32, count: change.b.count, tableEntries: change.b.tableEntries, fields: change.b.fields ? change.b.fields.map((field) => field.storageBytes) : undefined } : null
          }))
        })),
      truncated: diff.a.truncated || diff.b.truncated || diff.a.truncatedRecords || diff.b.truncatedRecords
    };
  }

  // ---------------------------------------------------------------------------
  // Structural writer: duplicate one record into the end of its own table
  // vector. It reuses animation/tools/jsfb-clone-append.js for table rows and
  // animation/tools/jsfb-struct-appender.js for inline struct arrays, never
  // rewrites an existing row, never overwrites an output file, and re-reads the
  // written bytes before reporting success.

  function requireWritableJsfb(file, label) {
    const resolved = path.resolve(String(file || ''));
    const stat = fs.lstatSync(resolved);
    if (!stat.isFile() || stat.isSymbolicLink()) throw duplicateError('choose a regular .jsfb file for the ' + label);
    if (path.extname(resolved).toLowerCase() !== '.jsfb') throw duplicateError('only .jsfb files can be used here');
    return resolved;
  }

  function requireNewOutput(input, output) {
    if (!output) throw duplicateError('choose an output file.');
    const target = path.resolve(String(output));
    if (target.toLowerCase() === input.toLowerCase()) throw duplicateError('choose an output file different from the input.');
    if (path.extname(target).toLowerCase() !== '.jsfb') throw duplicateError('the output file must end in .jsfb.');
    if (fs.existsSync(target)) throw duplicateError('refusing to overwrite the existing output file ' + target + '.');
    return target;
  }

  function writeNewFile(target, buffer) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    try {
      fs.writeFileSync(target, buffer, { flag: 'wx' });
    } catch (error) {
      if (error && error.code === 'EEXIST') throw duplicateError('refusing to overwrite the existing output file ' + target + '.');
      throw error;
    }
  }

  function parseIntegerOption(value, label) {
    if (typeof value === 'number') {
      if (!Number.isInteger(value) || value < 0) throw duplicateError(label + ' must be a non-negative integer.');
      return value;
    }
    const text = String(value == null ? '' : value).trim();
    if (/^0x[0-9a-f]+$/i.test(text)) return parseInt(text, 16);
    if (/^[0-9]+$/.test(text)) return parseInt(text, 10);
    throw duplicateError(label + ' must be a non-negative integer in decimal or 0x hex.');
  }

  // A table-record vector: count prefix plus one uoffset slot per row, and
  // every non-null slot resolves to a table. Nothing is inferred from scalar
  // values, so a vector of numbers or of inline structs is never treated as a
  // vector of records.
  function readTableVectorAt(buffer, offset) {
    if (!Number.isInteger(offset) || offset < 0 || offset + 4 > buffer.length) return null;
    const count = buffer.readUInt32LE(offset);
    if (count <= 0 || count > 500000) return null;
    if (offset + 4 + count * 4 > buffer.length) return null;
    const tables = [];
    let resolved = 0;
    for (let index = 0; index < count; index += 1) {
      const slot = offset + 4 + index * 4;
      const rel = buffer.readUInt32LE(slot);
      if (!rel) { tables.push(null); continue; }
      const target = slot + rel;
      if (target <= slot || !lib().tableAt(buffer, target)) return null;
      tables.push(target);
      resolved += 1;
    }
    if (!resolved) return null;
    return { offset, count, tables };
  }

  // Walk the reachable graph and return every table-record vector with its
  // owning table/field. Child tables reached through a vector are walked too,
  // but only up to maxDepth table hops from the root. Dense tables contain many
  // scalar words that can masquerade as tables, so an unbounded walk is not
  // usable on multi-megabyte files; a deeper vector can still be addressed by
  // supplying its offset explicitly.
  function listTableVectors(buffer, maxDepth = 2) {
    const header = lib().readHeader(buffer);
    const vectors = [];
    const seenTables = new Set([header.root]);
    const queue = [{ offset: header.root, depth: 0 }];
    let truncated = false;
    while (queue.length) {
      const { offset: tableOffset, depth } = queue.shift();
      const resolved = lib().tableAt(buffer, tableOffset);
      if (!resolved) continue;
      for (const field of resolved.fields) {
        // Only a 4-byte field can be a uoffset; 8-byte hashes and inline
        // structs are data, not references.
        if (field.size !== 4) continue;
        const target = field.at + buffer.readUInt32LE(field.at);
        if (target <= field.at || target + 4 > buffer.length) continue;
        if (lib().tableAt(buffer, target)) {
          if (depth + 1 > maxDepth) { truncated = true; continue; }
          if (!seenTables.has(target)) { seenTables.add(target); queue.push({ offset: target, depth: depth + 1 }); }
          continue;
        }
        const vector = readTableVectorAt(buffer, target);
        if (!vector) continue;
        vectors.push({ ...vector, ownerTable: resolved.table, field: field.field, depth });
        if (depth + 1 > maxDepth) { truncated = true; continue; }
        for (const row of vector.tables) {
          if (row === null || seenTables.has(row)) continue;
          seenTables.add(row);
          queue.push({ offset: row, depth: depth + 1 });
        }
      }
    }
    return { header, vectors, tables: [...seenTables], truncated };
  }

  function listDuplicateTargets(file) {
    const resolved = requireWritableJsfb(file, 'input');
    const buffer = fs.readFileSync(resolved);
    const { header, vectors, truncated } = listTableVectors(buffer);
    return {
      schema: DUPLICATE_TARGETS_SCHEMA,
      file: resolved,
      bytes: buffer.length,
      sha256: sha256Buffer(buffer),
      identifier: header.ident,
      vectorCount: vectors.length,
      truncated,
      vectors: vectors.map((vector) => {
        const records = [];
        const widths = new Map();
        const limit = Math.min(vector.count, MAX_DUPLICATE_TARGETS);
        for (let index = 0; index < limit; index += 1) {
          const tableOffset = vector.tables[index];
          if (tableOffset === null) { records.push({ index, offset: null }); continue; }
          const row = lib().tableAt(buffer, tableOffset);
          const idField = row ? lib().fieldByIndex(row, 0) : null;
          if (idField && [1, 2, 4].includes(idField.size)) widths.set(idField.size, (widths.get(idField.size) || 0) + 1);
          records.push({
            index,
            offset: tableOffset,
            objectBytes: row ? row.osize : null,
            vtableBytes: row ? row.vsize : null,
            idField: idField ? { field: 0, width: idField.size, value: readScalarAt(buffer, idField.at, idField.size) } : null
          });
        }
        let identity = null;
        if (widths.size === 1) {
          const [width] = [...widths.keys()];
          identity = { field: 0, width };
        }
        return {
          vectorOffset: vector.offset,
          ownerTable: vector.ownerTable,
          field: vector.field,
          count: vector.count,
          identity,
          records,
          truncated: vector.count > limit
        };
      })
    };
  }

  function chooseDuplicateVector(buffer, vectors, options) {
    const present = (value) => value !== undefined && value !== null && value !== '';
    const hasVector = present(options.vectorOffset);
    const hasRecord = present(options.recordOffset) || present(options.tableOffset);
    const hasIndex = present(options.recordIndex);
    const vectorOffset = hasVector ? parseIntegerOption(options.vectorOffset, 'vectorOffset') : null;
    const recordOffset = hasRecord
      ? parseIntegerOption(present(options.recordOffset) ? options.recordOffset : options.tableOffset, 'recordOffset')
      : null;
    const recordIndex = hasIndex ? parseIntegerOption(options.recordIndex, 'recordIndex') : null;

    if (vectorOffset !== null) {
      let vector = vectors.find((entry) => entry.offset === vectorOffset);
      if (!vector) {
        const direct = readTableVectorAt(buffer, vectorOffset);
        if (!direct) throw duplicateError('offset ' + vectorOffset + ' is not a table-record vector in this file.');
        vector = { ...direct, ownerTable: null, field: null };
      }
      if (recordOffset !== null && !vector.tables.includes(recordOffset)) {
        throw duplicateError('record offset ' + recordOffset + ' is not an element of vector ' + vectorOffset + '.');
      }
      let index = recordIndex;
      if (index === null && recordOffset !== null) index = vector.tables.indexOf(recordOffset);
      if (index === null) index = vector.count - 1;
      if (index < 0 || index >= vector.count) throw duplicateError('record index ' + index + ' is outside vector ' + vectorOffset + '.');
      return { vector, index };
    }
    if (recordOffset !== null) {
      const matches = vectors.filter((entry) => entry.tables.includes(recordOffset));
      if (matches.length === 0) throw duplicateError('record offset ' + recordOffset + ' is not an element of any table-record vector in this file. If it is nested deeper, supply its vector offset.');
      if (matches.length > 1) throw duplicateError('record offset ' + recordOffset + ' belongs to ' + matches.length + ' vectors; choose a vector offset.');
      return { vector: matches[0], index: matches[0].tables.indexOf(recordOffset) };
    }
    if (recordIndex !== null) {
      const header = lib().readHeader(buffer);
      let rootVectorOffset = null;
      try { rootVectorOffset = lib().followChain(buffer, header.root, [0]); } catch (_error) { rootVectorOffset = null; }
      const vector = vectors.find((entry) => entry.offset === rootVectorOffset);
      if (!vector) throw duplicateError('record index was given without a usable root vector; choose a vector offset.');
      if (recordIndex >= vector.count) throw duplicateError('record index ' + recordIndex + ' is outside the root vector.');
      return { vector, index: recordIndex };
    }
    throw duplicateError('choose a record index, a record table offset, or a vector offset.');
  }

  function describeCloneTargets(buffer, table, insertAt, delta) {
    const shared = [];
    for (const field of table.fields) {
      if (field.size !== 4) continue;
      const description = cloneAppend().describeTarget(buffer, table, field);
      if (description.kind !== 'table' && description.kind !== 'vector' && description.kind !== 'string') continue;
      shared.push({
        field: field.field,
        kind: description.kind,
        targetBefore: description.target,
        targetAfter: description.target + (description.target >= insertAt ? delta : 0)
      });
    }
    return shared;
  }

  function validateTableDuplicate(before, after, context) {
    const beforeHeader = context.beforeHeader;
    let afterCollected;
    try {
      afterCollected = cloneAppend().collectRefs(after);
    } catch (error) {
      throw duplicateError('re-read failed (' + error.message + ').');
    }
    if (afterCollected.ambiguous.length) {
      const first = afterCollected.ambiguous[0];
      throw duplicateError('re-read found an ambiguous reference at ' + first.pos + '.');
    }
    const afterHeader = lib().readHeader(after);
    if (afterHeader.ident !== beforeHeader.ident) throw duplicateError('re-read identifier changed.');
    if (!lib().tableAt(after, afterHeader.root)) throw duplicateError('re-read root table is invalid.');

    const beforeVector = lib().readVector(before, context.vectorOffset);
    const afterVector = lib().readVector(after, context.vectorOffset);
    if (afterVector.count !== beforeVector.count + 1) {
      throw duplicateError('re-read found ' + afterVector.count + ' rows in vector ' + context.vectorOffset + ', expected ' + (beforeVector.count + 1) + '; refusing this shape.');
    }

    const pointerPositions = new Set();
    for (const ref of context.refs) if (ref.kind === 'uoffset') pointerPositions.add(ref.pos);

    let identical = 0;
    for (let index = 0; index < beforeVector.count; index += 1) {
      const rowA = lib().tableAt(before, beforeVector.tables[index]);
      const rowB = lib().tableAt(after, afterVector.tables[index]);
      if (!rowA || !rowB) throw duplicateError('re-read could not resolve existing row ' + index + '.');
      if (rowA.osize !== rowB.osize || rowA.vsize !== rowB.vsize || rowA.fields.length !== rowB.fields.length) {
        throw duplicateError('existing row ' + index + ' changed shape.');
      }
      for (const fieldA of rowA.fields) {
        const fieldB = lib().fieldByIndex(rowB, fieldA.field);
        if (!fieldB || fieldB.size !== fieldA.size || fieldB.rel !== fieldA.rel) {
          throw duplicateError('existing row ' + index + ' field ' + fieldA.field + ' changed shape.');
        }
        if (pointerPositions.has(fieldA.at)) continue; // reference repair proves these
        if (!fieldBytesEqual(before, fieldA.at, after, fieldB.at, fieldA.size)) {
          throw duplicateError('existing row ' + index + ' field ' + fieldA.field + ' changed value.');
        }
      }
      identical += 1;
    }

    const template = lib().tableAt(before, beforeVector.tables[context.templateIndex]);
    if (!template) throw duplicateError('the template row is not a table.');
    const created = lib().tableAt(after, afterVector.tables[beforeVector.count]);
    if (!created) throw duplicateError('re-read could not resolve the appended row.');
    if (created.osize !== template.osize || created.vsize !== template.vsize || created.fields.length !== template.fields.length) {
      throw duplicateError('the appended row has a different shape from the template.');
    }
    const createdIdField = lib().fieldByIndex(created, context.idFieldId);
    if (!createdIdField || createdIdField.size !== context.idFieldWidth) {
      throw duplicateError('the appended row does not expose identity field ' + context.idFieldId + '.');
    }
    if (readScalarAt(after, createdIdField.at, createdIdField.size) !== context.newId) {
      throw duplicateError('the appended row does not carry the requested identity ' + context.newId + '.');
    }
    for (const fieldA of template.fields) {
      const fieldB = lib().fieldByIndex(created, fieldA.field);
      if (!fieldB || fieldB.size !== fieldA.size || fieldB.rel !== fieldA.rel) {
        throw duplicateError('the appended row field ' + fieldA.field + ' has a different shape.');
      }
      if (fieldA.field === context.idFieldId) continue;
      if (fieldA.size === 4) {
        const description = cloneAppend().describeTarget(before, template, fieldA);
        if (description.kind !== 'scalar' && description.kind !== 'ambiguous') {
          const expectedTarget = description.target + (description.target >= context.insertAt ? context.delta : 0);
          const actual = cloneAppend().describeTarget(after, created, fieldB);
          if (actual.kind !== description.kind || actual.target !== expectedTarget) {
            throw duplicateError('the appended row field ' + fieldA.field + ' resolves to an unexpected target; refusing this shape.');
          }
          continue;
        }
        if (description.kind === 'ambiguous') {
          throw duplicateError('the template row field ' + fieldA.field + ' is ambiguous between scalar and pointer; refusing this shape.');
        }
      }
      if (!fieldBytesEqual(before, fieldA.at, after, fieldB.at, fieldA.size)) {
        throw duplicateError('the appended row field ' + fieldA.field + ' does not match the template.');
      }
    }

    let referencesVerified = 0;
    try {
      referencesVerified = lib().verifyRefs(before, after, context.refs, context.insertAt, context.delta);
    } catch (error) {
      throw duplicateError('reference verification failed (' + error.message + ').');
    }

    const tablesBefore = context.beforeTables;
    const tablesAfter = [...afterCollected.tables];
    if (tablesAfter.length !== tablesBefore.size + 1) {
      throw duplicateError('re-read found ' + tablesAfter.length + ' reachable tables, expected ' + (tablesBefore.size + 1) + '.');
    }
    const shapeKey = (table) => table.osize + ':' + table.vsize + ':' + table.fields.length;
    const templateShape = shapeKey(template);
    const beforeShapes = new Map();
    const afterShapes = new Map();
    for (const offset of tablesBefore) {
      const table = lib().tableAt(before, offset);
      if (!table) continue;
      beforeShapes.set(shapeKey(table), (beforeShapes.get(shapeKey(table)) || 0) + 1);
    }
    for (const offset of tablesAfter) {
      const table = lib().tableAt(after, offset);
      if (!table) continue;
      afterShapes.set(shapeKey(table), (afterShapes.get(shapeKey(table)) || 0) + 1);
    }
    for (const [shape, count] of beforeShapes) {
      const expected = count + (shape === templateShape ? 1 : 0);
      if ((afterShapes.get(shape) || 0) !== expected) throw duplicateError('reachable table shape ' + shape + ' changed count.');
    }
    for (const shape of afterShapes.keys()) {
      if (!beforeShapes.has(shape)) throw duplicateError('re-read found an unexpected table shape ' + shape + '.');
    }

    return {
      countBefore: beforeVector.count,
      countAfter: afterVector.count,
      existingRowsIdentical: identical,
      appendedIndex: beforeVector.count,
      appendedOffset: created.table,
      appendedObjectBytes: created.osize,
      appendedVtableBytes: created.vsize,
      referencesVerified,
      tablesBefore: tablesBefore.size,
      tablesAfter: tablesAfter.length,
      shapesPreserved: true
    };
  }

  function duplicateRecord(file, output, options = {}) {
    const input = requireWritableJsfb(file, 'input');
    const target = requireNewOutput(input, output);
    const buffer = fs.readFileSync(input);
    const discovery = listTableVectors(buffer);
    const { header, vectors } = discovery;
    if (!vectors.length) {
      throw duplicateError(discovery.truncated
        ? 'no table-record vector was found within the reachable levels; supply a vector offset.'
        : 'this file has no table-record vector to duplicate into.');
    }
    const choice = chooseDuplicateVector(buffer, vectors, options);
    const vector = choice.vector;
    const templateOffset = vector.tables[choice.index];
    if (templateOffset === null) throw duplicateError('record ' + choice.index + ' is a null slot, not a table record.');
    const template = lib().tableAt(buffer, templateOffset);
    if (!template) throw duplicateError('record ' + choice.index + ' is not a table.');

    const idFieldId = options.idField === undefined || options.idField === null || options.idField === '' ? 0 : parseIntegerOption(options.idField, 'idField');
    const idField = lib().fieldByIndex(template, idFieldId);
    if (!idField) {
      throw duplicateError('record ' + choice.index + ' has no identity field ' + idFieldId + '; this table shape is not supported by the generic duplicator.');
    }
    if (idField.size !== 1 && idField.size !== 2 && idField.size !== 4) {
      throw duplicateError('identity field ' + idFieldId + ' is ' + idField.size + ' bytes; only 1, 2, or 4-byte scalar identities are supported.');
    }
    if (options.newId === undefined || options.newId === null || options.newId === '') throw duplicateError('enter the new identity value.');
    const newId = parseIntegerOption(options.newId, 'newId');
    const maxId = idField.size === 1 ? 0xff : idField.size === 2 ? 0xffff : 0xffffffff;
    if (newId > maxId) throw duplicateError('new identity ' + newId + ' does not fit in ' + idField.size + ' byte(s).');

    for (let index = 0; index < vector.count; index += 1) {
      const rowOffset = vector.tables[index];
      if (rowOffset === null) continue;
      const row = lib().tableAt(buffer, rowOffset);
      if (!row) continue;
      const rowIdField = lib().fieldByIndex(row, idFieldId);
      if (!rowIdField || rowIdField.size !== idField.size) continue;
      if (readScalarAt(buffer, rowIdField.at, rowIdField.size) === newId) {
        throw duplicateError('identity ' + newId + ' already exists in this table at record ' + index + '.');
      }
    }

    let refs;
    let beforeTables;
    try {
      const collected = cloneAppend().collectRefs(buffer);
      if (collected.ambiguous.length) {
        const first = collected.ambiguous[0];
        throw duplicateError(
          'ambiguous reference at ' + first.pos + ' (candidates: ' + first.candidates.join(', ') + '); refusing this table shape.'
        );
      }
      refs = collected.refs;
      beforeTables = collected.tables;
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      throw message.startsWith('Duplicate record:')
        ? error
        : duplicateError(message + '; refusing this table shape.');
    }

    let appended;
    try {
      appended = cloneAppend().appendClone(buffer, {
        vectorOffset: vector.offset,
        templateIndex: choice.index,
        patches: { [String(idFieldId)]: newId },
        refs
      });
    } catch (error) {
      throw duplicateError(error.message + '; refusing this table shape.');
    }
    const out = appended.buffer;

    const verification = validateTableDuplicate(buffer, out, {
      vectorOffset: vector.offset,
      templateIndex: choice.index,
      idFieldId,
      idFieldWidth: idField.size,
      newId,
      refs,
      insertAt: appended.insertAt,
      delta: appended.delta,
      beforeHeader: header,
      beforeTables
    });

    const sharedTargets = describeCloneTargets(buffer, template, appended.insertAt, appended.delta);
    const warnings = [
      'Structural verification only: this proves the table graph re-reads with one more record; it does not prove game/runtime acceptance.',
      'Child tables, vectors and strings carried by the template are shared with the new record (re-based to the shifted existing targets), not cloned.'
    ];
    if (template.fields.some((field) => field.size > 4)) {
      warnings.push('Inline fields wider than 4 bytes are copied verbatim; pointers embedded inside an inline struct are not re-based.');
    }

    writeNewFile(target, out);

    return {
      schema: DUPLICATE_SCHEMA,
      kind: 'table',
      input,
      output: target,
      identifier: header.ident,
      bytesBefore: buffer.length,
      bytesAfter: out.length,
      bytesDelta: out.length - buffer.length,
      sha256Before: sha256Buffer(buffer),
      sha256After: sha256Buffer(out),
      vector: { offset: vector.offset, ownerTable: vector.ownerTable, field: vector.field },
      countBefore: verification.countBefore,
      countAfter: verification.countAfter,
      template: {
        index: choice.index,
        offset: templateOffset,
        objectBytes: template.osize,
        vtableBytes: template.vsize,
        idField: { field: idFieldId, width: idField.size, value: readScalarAt(buffer, idField.at, idField.size) }
      },
      appended: {
        index: verification.appendedIndex,
        offset: verification.appendedOffset,
        objectBytes: verification.appendedObjectBytes,
        vtableBytes: verification.appendedVtableBytes,
        identity: { field: idFieldId, width: idField.size, value: newId }
      },
      sharedChildTargets: sharedTargets,
      verification: {
        reread: true,
        identifierPreserved: true,
        countDelta: verification.countAfter - verification.countBefore,
        existingRowsIdentical: verification.existingRowsIdentical,
        appendedRowPresent: true,
        appendedIdentityVerified: true,
        referencesVerified: verification.referencesVerified,
        tablesBefore: verification.tablesBefore,
        tablesAfter: verification.tablesAfter,
        shapesPreserved: verification.shapesPreserved
      },
      warnings
    };
  }

  // Inline struct arrays are a different FlatBuffer shape: the elements are
  // fixed-size values inside the vector body, with no per-element table. The
  // engine is animation/tools/jsfb-struct-appender.js; the identity word is
  // patched at a caller-chosen in-struct offset.
  function detectStructArray(buffer, valueOffset, explicitSize) {
    const sizes = [];
    if (explicitSize !== undefined && explicitSize !== null && explicitSize !== '') {
      const size = parseIntegerOption(explicitSize, 'structSize');
      if (size < 4 || size > 4096 || size % 4 !== 0) throw duplicateError('structSize must be a multiple of 4 between 4 and 4096.');
      sizes.push(size);
    } else {
      for (let size = 4; size <= 1024; size += 4) sizes.push(size);
    }
    const candidates = [];
    const seen = new Set();
    for (const size of sizes) {
      let array;
      try {
        array = structAppender().findStructVector(buffer, valueOffset, size);
      } catch (_error) {
        continue;
      }
      if (!array) continue;
      if (array.lenPrefix < 0 || array.lenPrefix + 4 > buffer.length) continue;
      if (array.arrayStart < 0 || array.arrayStart + array.count * size > buffer.length) continue;
      if (buffer.readUInt32LE(array.lenPrefix) !== array.count) continue;
      if (valueOffset < array.arrayStart || valueOffset >= array.arrayStart + array.count * size) continue;
      if ((valueOffset - array.arrayStart) % 4 !== 0) continue;
      let plausible = true;
      for (let index = 0; index < array.count; index += 1) {
        if (!structAppender().isNameId(buffer.readUInt32LE(array.arrayStart + index * size))) { plausible = false; break; }
      }
      if (!plausible) continue;
      const key = size + ':' + array.arrayStart;
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({ structSize: size, ...array });
    }
    if (!candidates.length) {
      throw duplicateError('no inline struct array with a name-id first field was found at value offset ' + valueOffset + '.');
    }
    if (candidates.length > 1) {
      throw duplicateError('several struct sizes fit that offset (' + candidates.map((entry) => entry.structSize).join(', ') + '); supply structSize.');
    }
    return candidates[0];
  }

  function duplicateStructRecord(file, output, options = {}) {
    const input = requireWritableJsfb(file, 'input');
    const target = requireNewOutput(input, output);
    const buffer = fs.readFileSync(input);
    if (options.valueOffset === undefined || options.valueOffset === null || options.valueOffset === '') {
      throw duplicateError('enter the absolute offset of the identity word inside a struct entry.');
    }
    const valueOffset = parseIntegerOption(options.valueOffset, 'valueOffset');
    if (valueOffset + 4 > buffer.length) throw duplicateError('value offset ' + valueOffset + ' is outside the file.');
    const array = detectStructArray(buffer, valueOffset, options.structSize);
    const relative = valueOffset - array.arrayStart;
    const templateIndex = Math.floor(relative / array.structSize);
    const fieldOffset = relative % array.structSize;
    const templateOffset = array.arrayStart + templateIndex * array.structSize;
    if (options.newValue === undefined || options.newValue === null || options.newValue === '') throw duplicateError('enter the new identity value.');
    const newValue = parseIntegerOption(options.newValue, 'newValue');
    if (newValue > 0xffffffff) throw duplicateError('newValue must fit in 4 bytes.');
    for (let index = 0; index < array.count; index += 1) {
      if (buffer.readUInt32LE(array.arrayStart + index * array.structSize + fieldOffset) === newValue) {
        throw duplicateError('value ' + newValue + ' already exists in this struct array at entry ' + index + '.');
      }
    }

    let out;
    try {
      out = structAppender().appendStruct(buffer, {
        structSize: array.structSize,
        templateOffset,
        fieldOffset,
        newValue,
        array
      });
    } catch (error) {
      throw duplicateError(error.message + '; refusing this struct shape.');
    }
    if (out.length !== buffer.length + array.structSize) throw duplicateError('the struct writer produced an unexpected size.');

    // Re-read: same array start, one more entry, previous entries byte-identical,
    // new entry equals the template except for the patched identity word. The
    // new identity is deliberately not a name-id, so the array can no longer be
    // rediscovered by the name-id heuristic; the known start and length prefix
    // are verified directly instead.
    if (out.readUInt32LE(array.lenPrefix) !== array.count + 1) {
      throw duplicateError('re-read found ' + out.readUInt32LE(array.lenPrefix) + ' struct entries, expected ' + (array.count + 1) + '.');
    }
    if (array.arrayStart + (array.count + 1) * array.structSize > out.length) {
      throw duplicateError('re-read found the struct array outside the file bounds.');
    }
    const previousBytes = array.count * array.structSize;
    if (!buffer.subarray(array.arrayStart, array.arrayStart + previousBytes).equals(out.subarray(array.arrayStart, array.arrayStart + previousBytes))) {
      throw duplicateError('re-read found an existing struct entry changed.');
    }
    const expectedEntry = Buffer.from(buffer.subarray(templateOffset, templateOffset + array.structSize));
    expectedEntry.writeUInt32LE(newValue >>> 0, fieldOffset);
    const actualEntry = out.subarray(array.arrayEnd, array.arrayEnd + array.structSize);
    if (!expectedEntry.equals(actualEntry)) throw duplicateError('the appended struct entry does not match the template plus the requested value.');

    // Independent reference proof: every uoffset that crossed the insertion
    // point must resolve to its shifted target.
    const uoffsets = structAppender().collectUoffsets(buffer);
    let referencesShifted = 0;
    for (const position of uoffsets) {
      const raw = buffer.readUInt32LE(position);
      const shiftedPosition = position + (position >= array.arrayEnd ? array.structSize : 0);
      const targetBefore = position + raw;
      const targetAfter = targetBefore + (targetBefore >= array.arrayEnd ? array.structSize : 0);
      if (shiftedPosition + out.readUInt32LE(shiftedPosition) !== targetAfter) {
        throw duplicateError('reference at ' + position + ' did not survive the struct insertion.');
      }
      referencesShifted += 1;
    }

    const beforeDiscovery = listTableVectors(buffer);
    const afterDiscovery = listTableVectors(out);
    const beforeHeader = beforeDiscovery.header;
    if (afterDiscovery.header.ident !== beforeHeader.ident || !lib().tableAt(out, afterDiscovery.header.root)) {
      throw duplicateError('re-read root table is invalid.');
    }
    if (afterDiscovery.tables.length !== beforeDiscovery.tables.length) throw duplicateError('struct insertion changed the reachable table count.');

    writeNewFile(target, out);

    return {
      schema: DUPLICATE_SCHEMA,
      kind: 'struct',
      input,
      output: target,
      identifier: beforeHeader.ident,
      bytesBefore: buffer.length,
      bytesAfter: out.length,
      bytesDelta: out.length - buffer.length,
      sha256Before: sha256Buffer(buffer),
      sha256After: sha256Buffer(out),
      vector: { offset: array.arrayStart - 4, arrayStart: array.arrayStart, lenPrefix: array.lenPrefix, structSize: array.structSize },
      countBefore: array.count,
      countAfter: array.count + 1,
      template: { index: templateIndex, offset: templateOffset, fieldOffset },
      appended: { index: array.count, offset: array.arrayEnd, fieldOffset, value: newValue },
      verification: {
        reread: true,
        identifierPreserved: true,
        countDelta: 1,
        previousEntriesIdentical: array.count,
        appendedEntryPresent: true,
        appendedValueVerified: true,
        referencesShifted,
        tablesBefore: beforeDiscovery.tables.length,
        tablesAfter: afterDiscovery.tables.length
      },
      warnings: [
        'Structural verification only: this proves the struct array re-reads with one more entry; it does not prove game/runtime acceptance.'
      ]
    };
  }

  return { inspectFile, scanFolder, exportStructure, compareFiles, schemaFor, listFields, writeFields, listFieldsBounded, listDuplicateTargets, duplicateRecord, duplicateStructRecord };
}

module.exports = { createJsfbEditorService };
