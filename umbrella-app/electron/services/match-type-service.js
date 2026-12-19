'use strict';
// Match-type catalogue service. Reads the three parallel match-type tables,
// resolves names through the raw ENG.sdb with the documented dual-codec reader,
// and can write a verified field copy or append a new match type through the
// existing tools. It never modifies a source table and never chooses a folder.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { createJsfbEditorService } = require('./jsfb-editor-service');

const TABLE_FILES = ['Rules/GameTypeData.jsfb', 'Rules/TagRuleData.jsfb', 'MatchCreator/MatchCreatorTables.jsfb'];

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function createMatchTypeService({ appRoot, bundledToolPath, getModsRoot }) {
  let toolCache = null;
  let jsfbCache = null;
  let sdbReaderCache = null;

  function jsfbService() {
    if (!jsfbCache) {
      const resolveBundled = typeof bundledToolPath === 'function' ? bundledToolPath : () => '';
      jsfbCache = createJsfbEditorService({ appRoot, bundledToolPath: resolveBundled });
    }
    return jsfbCache;
  }

  function toolCandidates(name) {
    const candidates = [];
    if (typeof bundledToolPath === 'function') {
      candidates.push(bundledToolPath('entry-studio', 'tools', name));
    }
    candidates.push(path.join(__dirname, '..', '..', '..', 'animation', 'tools', name));
    return candidates;
  }

  function toolFile(name) {
    for (const candidate of toolCandidates(name)) {
      if (candidate && fs.existsSync(candidate)) return candidate;
    }
    throw new Error('Match-type tool was not found in the bundled tools or the repository: ' + name);
  }

  function toolModule() {
    if (!toolCache) toolCache = require(toolFile('match-type-catalogue.js'));
    return toolCache;
  }

  function sdbReader() {
    if (!sdbReaderCache) sdbReaderCache = require(path.join(path.dirname(toolFile('match-type-catalogue.js')), 'sdb-read.js'));
    return sdbReaderCache;
  }

  function bundledSdb() {
    return path.join(appRoot, 'skeletons', '14000-base', 'BakeMe', 'Sdb', 'ENG.sdb');
  }

  function configuredRoot() {
    try {
      const root = typeof getModsRoot === 'function' ? String(getModsRoot() || '') : '';
      return root && fs.existsSync(path.join(root, 'Rules', 'GameTypeData.jsfb')) ? root : '';
    } catch (error) {
      return '';
    }
  }

  // Name the folder the app is actually using when it is configured but empty, so the
  // message says what to do instead of asking the user to guess which folder is wanted.
  function missingRootMessage() {
    let configured = '';
    try {
      configured = typeof getModsRoot === 'function' ? String(getModsRoot() || '') : '';
    } catch (error) {
      configured = '';
    }
    if (!configured) {
      return 'Choose the folder that contains Rules/GameTypeData.jsfb and MatchCreator/MatchCreatorTables.jsfb. '
        + 'If you have not set a mods folder yet, do that in Setup first.';
    }
    return 'Your mods folder ' + configured + ' does not contain Rules/GameTypeData.jsfb yet. '
      + 'AuroraForge fills it from your game install when you choose the folder in Setup; '
      + 'if it is still empty, re-open Setup and choose the folder again with the game folder set, '
      + 'or point this editor at the BakeMe folder that holds those tables.';
  }

  function validRoot(root) {
    const resolved = path.resolve(String(root || ''));
    if (!fs.existsSync(resolved)) throw new Error('Match-type folder does not exist: ' + resolved);
    const stat = fs.lstatSync(resolved);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Choose a real folder, not a file or link: ' + resolved);
    for (const rel of ['Rules/GameTypeData.jsfb', 'Rules/TagRuleData.jsfb', 'MatchCreator/MatchCreatorTables.jsfb']) {
      if (!fs.existsSync(path.join(resolved, ...rel.split('/')))) {
        throw new Error('That folder does not contain ' + rel + '. Choose the mods folder or BakeMe folder that holds MatchCreator and Rules.');
      }
    }
    return resolved;
  }

  function inspect(payload) {
    const requested = payload && payload.root;
    const root = validRoot(requested || configuredRoot() || (() => {
      throw new Error(missingRootMessage());
    })());
    let sdbPath = payload && payload.sdbPath ? path.resolve(String(payload.sdbPath)) : path.join(root, 'Sdb', 'ENG.sdb');
    let sdbFallback = false;
    if (!fs.existsSync(sdbPath) && !(payload && payload.sdbPath) && fs.existsSync(path.join(root, 'ENG.sdb'))) {
      sdbPath = path.join(root, 'ENG.sdb');
    }
    if (!fs.existsSync(sdbPath)) {
      const bundled = bundledSdb();
      if (!fs.existsSync(bundled)) {
        throw new Error('No Sdb/ENG.sdb beside the tables and no bundled reference SDB; names cannot be resolved.');
      }
      sdbPath = bundled;
      sdbFallback = true;
    }
    const stat = fs.lstatSync(sdbPath);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('The ENG.sdb path must be a regular file, not a folder or link.');
    const report = toolModule().catalogue({ root, sdbPath });
    return { ok: true, sdbFallback, ...report };
  }

  // Same-width scalar edit through the existing JSFB field writer. The source
  // table is never modified: the caller supplies a new output path, the writer
  // proves no byte outside the field changed, and the result is re-read here.
  function writeField(payload) {
    const input = payload || {};
    const root = validRoot(input.root);
    const tableFile = String(input.tableFile || '').replace(/\\/g, '/');
    if (!TABLE_FILES.includes(tableFile)) {
      throw new Error('Choose one of the three match-type tables: ' + TABLE_FILES.join(', '));
    }
    if (!Number.isInteger(input.table) || !Number.isInteger(input.field)) {
      throw new Error('A field edit needs the table offset and field id from the catalogue.');
    }
    if (input.float === undefined && input.value === undefined && input.hash === undefined) {
      throw new Error('Enter a new value for the field.');
    }
    const hasSub = input.sub !== undefined && input.sub !== null && input.sub !== '';
    const sub = hasSub ? Number(input.sub) : undefined;
    if (hasSub && (!Number.isInteger(sub) || sub < 0)) {
      throw new Error('A slot number must be a whole number, 0 or greater.');
    }
    const source = path.resolve(root, ...tableFile.split('/'));
    const output = path.resolve(String(input.output || ''));
    if (!input.output) throw new Error('Choose where to save the edited copy.');
    if (output === source) throw new Error('Choose a different output file; the source table is never overwritten.');
    if (fs.existsSync(output)) throw new Error('Refusing to overwrite an existing output file.');

    const beforeHash = sha256(source);
    const beforeBytes = fs.statSync(source).size;
    const patch = { table: input.table, field: input.field };
    if (sub !== undefined) patch.sub = sub;
    if (input.hash !== undefined) patch.hash = String(input.hash).trim();
    else if (input.float !== undefined) patch.float = Number(input.float);
    else patch.value = Number(input.value);
    const result = jsfbService().writeFields(source, output, [patch]);

    const afterFields = jsfbService().listFields(output).fields;
    const listed = afterFields.find((row) => row.table === input.table && row.field === input.field) || null;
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
      table: input.table,
      field: input.field,
      bytesBefore: beforeBytes,
      bytesAfter: fs.statSync(output).size,
      sha256Before: result.sha256Before,
      sha256After: result.sha256After,
      originalHashBefore: beforeHash,
      originalUnchanged: beforeHash === sha256(source),
      readBack,
      readBackMatches
    };
  }

  // Append a new match type through the existing append-2k26-matchtype-entry
  // tool. The source folder is never modified; the user chooses an empty output
  // folder, and the result is re-read before it is reported.
  function appendMatchType(payload) {
    const input = payload || {};
    const root = validRoot(input.root);
    const template = Number(input.template);
    const id = Number(input.id);
    const composition = String(input.composition || '').trim();
    const rule = String(input.rule || '').trim();
    if (!Number.isInteger(template) || template < 0) throw new Error('Choose a template row index from the catalogue.');
    if (!Number.isInteger(id) || id < 1 || id > 0xffffffff) throw new Error('Enter a whole-number id for the new match type.');
    if (!composition) throw new Error('Enter the composition name, for example ONE ON ONE.');
    if (!rule) throw new Error('Enter the rule name, for example NORMAL.');
    const outputDir = path.resolve(String(input.outputDir || ''));
    if (!input.outputDir) throw new Error('Choose an empty output folder for the new match type.');
    if (!fs.existsSync(outputDir)) throw new Error('The output folder does not exist: ' + outputDir);
    const outStat = fs.lstatSync(outputDir);
    if (!outStat.isDirectory() || outStat.isSymbolicLink()) throw new Error('Choose a real output folder, not a file or link.');
    if (fs.readdirSync(outputDir).length) throw new Error('Choose an empty output folder; nothing will be overwritten.');
    const sdbPath = path.resolve(String(input.sdbPath || path.join(root, 'Sdb', 'ENG.sdb')));
    if (!fs.existsSync(sdbPath)) throw new Error('The matching Sdb/ENG.sdb is required to add a new name: ' + sdbPath);
    const encoding = sdbReader().readSdbRecordsAuto(fs.readFileSync(sdbPath)).encoding;
    if (encoding !== '2k26-offset-keyed') {
      throw new Error('Appending a name requires the 2K26 offset-keyed ENG.sdb; this file is ' + encoding + '.');
    }

    const before = Object.fromEntries(TABLE_FILES.map((rel) => [rel, sha256(path.join(root, ...rel.split('/')))]));
    const args = [
      toolFile('append-2k26-matchtype-entry.js'),
      '--workdir', root,
      '--outdir', outputDir,
      '--template', String(template),
      '--id', String(id),
      '--composition', composition,
      '--rule', rule,
      '--sdb', sdbPath
    ];
    let stdout = '';
    try {
      stdout = execFileSync(process.execPath, args, { encoding: 'utf8' });
    } catch (error) {
      throw new Error('Match-type append failed: ' + String((error.stdout || '') + (error.stderr || '') || error.message).trim());
    }
    const receiptPath = path.join(outputDir, 'RECEIPT.json');
    if (!fs.existsSync(receiptPath)) throw new Error('The append tool did not write RECEIPT.json.');
    const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
    const sdbOut = path.join(outputDir, path.basename(sdbPath));
    const after = toolModule().catalogue({ root: outputDir, sdbPath: sdbOut });
    const added = after.matchTypes.find((row) => row.id === id) || null;
    const sourceUnchanged = TABLE_FILES.every((rel) => sha256(path.join(root, ...rel.split('/'))) === before[rel]);
    return {
      ok: true,
      outputDir,
      receipt,
      stdout,
      sourceUnchanged,
      rowsBefore: receipt.tables.gameType ? receipt.tables.gameType.countBefore : null,
      rowsAfter: after.matchTypes.length,
      added: added ? { id: added.id, composition: added.composition, rule: added.rule, index: added.index } : null,
      namesResolved: Boolean(added && added.composition === composition && added.rule === rule)
    };
  }

  return { inspect, writeField, appendMatchType, validRoot, bundledSdb };
}

module.exports = { createMatchTypeService };
