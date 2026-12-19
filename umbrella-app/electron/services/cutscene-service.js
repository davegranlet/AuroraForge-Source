'use strict';
// Cutscene editor service: read the registry and list tables, write a verified
// same-width field copy, append a registry row through the existing clips-codec
// appender, or duplicate a cast/fallback row through the existing JSFB writer.
// Source tables are never modified and no folder is chosen on the user's behalf.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createJsfbEditorService } = require('./jsfb-editor-service');

const TABLE_FILES = [
  'Cutscene/CutsceneNoRegistry.jsfb',
  'Cutscene/ListData/CutsceneCastData.jsfb',
  'Cutscene/ListData/CutsceneFallbackData.jsfb'
];
const LIST_FILES = TABLE_FILES.slice(1);

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function createCutsceneService({ appRoot, bundledToolPath, getModsRoot }) {
  let jsfbCache = null;
  let catalogueCache = null;
  let appendCache = null;
  let locateCache = null;
  let findCache = null;

  function jsfbService() {
    if (!jsfbCache) {
      const resolveBundled = typeof bundledToolPath === 'function' ? bundledToolPath : () => '';
      jsfbCache = createJsfbEditorService({ appRoot, bundledToolPath: resolveBundled });
    }
    return jsfbCache;
  }

  function toolFile(name) {
    const parts = name.split('/');
    const candidates = [];
    if (typeof bundledToolPath === 'function') candidates.push(bundledToolPath('entry-studio', 'tools', ...parts));
    candidates.push(path.join(__dirname, '..', '..', '..', 'animation', 'tools', ...parts));
    for (const candidate of candidates) {
      if (candidate && fs.existsSync(candidate)) return candidate;
    }
    throw new Error('Cutscene tool was not found in the bundled tools or the repository: ' + name);
  }

  function catalogueModule() {
    if (!catalogueCache) catalogueCache = require(toolFile('cutscene-catalogue.js'));
    return catalogueCache;
  }
  function appendModule() {
    if (!appendCache) appendCache = require(toolFile('clips-codec/append-cutscene-entry.js'));
    return appendCache;
  }
  function locateModule() {
    if (!locateCache) locateCache = require(toolFile('clips-codec/locate-cutscene-vector.js'));
    return locateCache;
  }
  function findModule() {
    if (!findCache) findCache = require(toolFile('clips-codec/find-cutscene-entry.js'));
    return findCache;
  }

  function bundledSdb() {
    return path.join(appRoot, 'skeletons', '14000-base', 'BakeMe', 'Sdb', 'ENG.sdb');
  }

  function configuredRoot() {
    try {
      const root = typeof getModsRoot === 'function' ? String(getModsRoot() || '') : '';
      return root && fs.existsSync(path.join(root, 'Cutscene', 'CutsceneNoRegistry.jsfb')) ? root : '';
    } catch (error) {
      return '';
    }
  }

  function validRoot(root) {
    const requested = String(root || '');
    if (!requested) throw new Error('Choose the mods folder or BakeMe folder that contains Cutscene/CutsceneNoRegistry.jsfb.');
    const resolved = path.resolve(requested);
    if (!fs.existsSync(resolved)) throw new Error('Cutscene folder does not exist: ' + resolved);
    const stat = fs.lstatSync(resolved);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Choose a real folder, not a file or link: ' + resolved);
    if (!fs.existsSync(path.join(resolved, 'Cutscene', 'CutsceneNoRegistry.jsfb'))) {
      throw new Error('That folder does not contain Cutscene/CutsceneNoRegistry.jsfb.');
    }
    return resolved;
  }

  function sdbFor(root, requested) {
    let sdbPath = requested ? path.resolve(String(requested)) : path.join(root, 'Sdb', 'ENG.sdb');
    let fallback = false;
    if (!fs.existsSync(sdbPath) && !requested && fs.existsSync(path.join(root, 'ENG.sdb'))) sdbPath = path.join(root, 'ENG.sdb');
    if (!fs.existsSync(sdbPath)) {
      sdbPath = bundledSdb();
      fallback = true;
    }
    if (!fs.existsSync(sdbPath)) throw new Error('No Sdb/ENG.sdb beside the tables and no bundled reference SDB.');
    return { sdbPath, fallback };
  }

  function inspect(payload) {
    const input = payload || {};
    const root = validRoot(input.root || configuredRoot());
    const sdb = sdbFor(root, input.sdbPath);
    const report = catalogueModule().catalogue({ root, sdbPath: sdb.sdbPath });
    return { ok: true, sdbFallback: sdb.fallback, ...report };
  }

  function writeField(payload) {
    const input = payload || {};
    const root = validRoot(input.root);
    const tableFile = String(input.tableFile || '').replace(/\\/g, '/');
    if (!TABLE_FILES.includes(tableFile)) throw new Error('Choose a cutscene table: ' + TABLE_FILES.join(', '));
    if (!Number.isInteger(input.table) || !Number.isInteger(input.field)) throw new Error('A field edit needs the table offset and field id from the catalogue.');
    if (input.float === undefined && input.value === undefined && input.hash === undefined) throw new Error('Enter a new value for the field.');
    const hasSub = input.sub !== undefined && input.sub !== null && input.sub !== '';
    const sub = hasSub ? Number(input.sub) : undefined;
    if (hasSub && (!Number.isInteger(sub) || sub < 0)) throw new Error('A slot number must be a whole number, 0 or greater.');
    const source = path.resolve(root, ...tableFile.split('/'));
    if (!fs.existsSync(source)) throw new Error('That table is not present in this folder: ' + tableFile);
    const output = path.resolve(String(input.output || ''));
    if (!input.output) throw new Error('Choose where to save the edited copy.');
    if (output === source) throw new Error('Choose a different output file; the source table is never overwritten.');
    if (fs.existsSync(output)) throw new Error('Refusing to overwrite an existing output file.');

    const before = sha256(source);
    const beforeBytes = fs.statSync(source).size;
    const patch = { table: input.table, field: input.field };
    if (sub !== undefined) patch.sub = sub;
    if (input.hash !== undefined) patch.hash = String(input.hash).trim();
    else if (input.float !== undefined) patch.float = Number(input.float);
    else patch.value = Number(input.value);
    const result = jsfbService().writeFields(source, output, [patch]);
    const listed = jsfbService().listFields(output).fields.find((row) => row.table === input.table && row.field === input.field) || null;
    let readBack = listed;
    if (listed && sub !== undefined) {
      const slot = (listed.slots || []).find((entry) => entry.sub === sub) || null;
      readBack = slot ? { ...listed, sub, value: slot.value, f32: slot.f32, hex: slot.hex } : null;
    }
    const touched = (result.touched && result.touched[0]) || null;
    let readBackMatches = false;
    if (readBack) {
      if (patch.hash !== undefined) {
        readBackMatches = Boolean(touched && readBack.u64le && String(touched.to).toLowerCase() === String(readBack.u64le).toLowerCase());
      } else if (patch.float !== undefined) {
        readBackMatches = Math.fround(readBack.f32) === Math.fround(patch.float);
      } else {
        readBackMatches = readBack.value === (Number(patch.value) >>> 0);
      }
    }
    return {
      ok: true,
      input: source,
      output,
      tableFile,
      bytesBefore: beforeBytes,
      bytesAfter: fs.statSync(output).size,
      sha256Before: result.sha256Before,
      sha256After: result.sha256After,
      originalUnchanged: before === sha256(source),
      readBack,
      readBackMatches
    };
  }

  function appendRegistry(payload) {
    const input = payload || {};
    const root = validRoot(input.root);
    const templateId = Number(input.templateId);
    const newId = Number(input.newId);
    const nameId = Number(input.nameId);
    if (!Number.isInteger(templateId)) throw new Error('Choose a template registry id.');
    if (!Number.isInteger(newId) || newId < 1) throw new Error('Enter a whole-number id for the new cutscene.');
    if (!Number.isInteger(nameId) || nameId < 1) throw new Error('Enter an existing ENG.sdb name id.');
    const source = path.join(root, 'Cutscene', 'CutsceneNoRegistry.jsfb');
    const output = path.resolve(String(input.output || ''));
    if (!input.output) throw new Error('Choose where to save the new registry table.');
    if (output === source) throw new Error('Choose a different output file; the source table is never overwritten.');
    if (fs.existsSync(output)) throw new Error('Refusing to overwrite an existing output file.');

    const before = sha256(source);
    const buffer = fs.readFileSync(source);
    const beforeCount = locateModule().locateCutsceneVector(buffer).count;
    const next = appendModule().appendCutsceneEntry(buffer, { templateId, newId, newNameStringId: nameId });
    fs.writeFileSync(output, next, { flag: 'wx' });
    const after = fs.readFileSync(output);
    const count = locateModule().locateCutsceneVector(after).count;
    const entry = findModule().findCutsceneEntry(after, newId);
    const nameWritten = entry ? after.readUInt32LE(entry.table + 12) : null;
    return {
      ok: true,
      input: source,
      output,
      countBefore: beforeCount,
      countAfter: count,
      newId,
      nameId,
      nameWritten,
      originalUnchanged: before === sha256(source),
      verified: count === beforeCount + 1 && nameWritten === nameId
    };
  }

  function duplicateRow(payload) {
    const input = payload || {};
    const root = validRoot(input.root);
    const tableFile = String(input.tableFile || '').replace(/\\/g, '/');
    if (!LIST_FILES.includes(tableFile)) throw new Error('Duplicate is available for the cast and fallback list tables only.');
    if (!Number.isInteger(input.vectorOffset) || !Number.isInteger(input.recordIndex)) throw new Error('Choose a row from the catalogue.');
    if (!Number.isInteger(input.newId) || input.newId < 1) throw new Error('Enter a whole-number identity value.');
    const source = path.resolve(root, ...tableFile.split('/'));
    if (!fs.existsSync(source)) throw new Error('That table is not present in this folder: ' + tableFile);
    const output = path.resolve(String(input.output || ''));
    if (!input.output) throw new Error('Choose where to save the duplicated copy.');
    if (output === source) throw new Error('Choose a different output file; the source table is never overwritten.');
    if (fs.existsSync(output)) throw new Error('Refusing to overwrite an existing output file.');
    const before = sha256(source);
    const report = jsfbService().duplicateRecord(source, output, {
      vectorOffset: input.vectorOffset,
      recordIndex: input.recordIndex,
      idField: 0,
      newId: input.newId
    });
    return { ok: true, tableFile, originalUnchanged: before === sha256(source), ...report };
  }

  return { inspect, writeField, appendRegistry, duplicateRow, validRoot };
}

module.exports = { createCutsceneService };
