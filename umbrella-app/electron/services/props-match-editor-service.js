'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function createPropsMatchEditorService(options = {}) {
  const modulePath = path.resolve(options.modulePath || path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'append-props-position.js'));
  if (!fs.existsSync(modulePath)) throw new Error(`PropsPositions writer was not found: ${modulePath}`);
  const writer = require(modulePath);
  let jsfbCache = null;
  function jsfbEditor() {
    if (!jsfbCache) {
      const { createJsfbEditorService } = require('./jsfb-editor-service');
      jsfbCache = createJsfbEditorService({
        appRoot: options.appRoot || path.resolve(__dirname, '..', '..', 'app'),
        bundledToolPath: options.bundledToolPath || (() => '')
      });
    }
    return jsfbCache;
  }
  const referencePath = path.resolve(options.referencePath || path.join(path.dirname(modulePath), 'props-match-reference-v116.js'));
  if (!fs.existsSync(referencePath)) throw new Error(`v116 match reference map was not found: ${referencePath}`);
  const reference = require(referencePath);

  function inspectPositions(file) {
    const source = path.resolve(String(file || ''));
    const parsed = writer.parse(fs.readFileSync(source));
    return {
      file: source,
      ...parsed,
      matchRows: reference.annotateMatchRows(parsed.matchRows),
      reference: { version: reference.version, sourceHashes: reference.sourceHashes },
      referenceMatchOptions: reference.MATCH_OPTIONS_V116
    };
  }

  function inspectPropsSet(file) {
    const source = path.resolve(String(file || ''));
    const bytes = fs.readFileSync(source);
    if (bytes.length < 8 || bytes.subarray(4, 8).toString('ascii') !== 'Prop') {
      throw new Error('Selected PropsSet file does not have the expected Prop identifier.');
    }
    const name = writer.normalizePropsSetName(source);
    return {
      file: source,
      name,
      bytes: bytes.length,
      sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
      hash: `0x${writer.propsSetHashFromName(name).toString(16).toUpperCase().padStart(16, '0')}`,
      virtualPath: `Environment/PropsSet/${name}`
    };
  }

  function saveCopy(sourceFile, propsSetFile, outputFile, matchId) {
    const source = path.resolve(String(sourceFile || ''));
    const propsSet = inspectPropsSet(propsSetFile);
    const target = path.resolve(String(outputFile || ''));
    if (source === target) throw new Error('PropsPositions output must be a separate copy.');
    if (fs.existsSync(target)) throw new Error('PropsPositions output already exists; choose a new file name.');
    const sourceBytes = fs.readFileSync(source);
    const sourceSha256 = crypto.createHash('sha256').update(sourceBytes).digest('hex');
    const result = writer.appendPropsSetForMatch(sourceBytes, { matchId, propsSetName: propsSet.name });
    fs.writeFileSync(target, result.buffer, { flag: 'wx' });
    let verified;
    try {
      verified = inspectPositions(target);
      if (!verified.matchRows.some((row) => row.matchId === Number(matchId) && row.propsSetHash === result.propsSetHash)) {
        throw new Error('Saved PropsPositions copy failed to reopen with the new match-to-PropsSet link.');
      }
      const sourceAfter = crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex');
      if (sourceAfter !== sourceSha256) throw new Error('Source PropsPositions file changed while saving.');
    } catch (error) {
      fs.rmSync(target, { force: true });
      throw error;
    }
    return {
      file: target,
      ...verified,
      added: result.added,
      propsSet,
      sourceSha256,
      outputSha256: crypto.createHash('sha256').update(result.buffer).digest('hex')
    };
  }

  // Every addressable field of PropsPositions, with table/vector references marked.
  function listPositionFields(file) {
    const source = path.resolve(String(file || ''));
    const listing = jsfbEditor().listFields(source);
    return { file: source, count: listing.count, fields: listing.fields };
  }

  // Same-width write of one PropsPositions field into a copy. Three checks before it is kept:
  // only the addressed bytes changed (the field writer), the match rows still parse identically,
  // and the value reads back from the copy.
  function writePositionField(payload) {
    const input = payload || {};
    const source = path.resolve(String(input.file || input.sourceFile || ''));
    const target = path.resolve(String(input.output || ''));
    if (!input.output) throw new Error('Choose where to save the edited copy.');
    if (source === target) throw new Error('PropsPositions output must be a separate copy.');
    if (fs.existsSync(target)) throw new Error('PropsPositions output already exists; choose a new file name.');
    const table = Number(input.table);
    const field = Number(input.field);
    if (!Number.isInteger(table) || !Number.isInteger(field)) throw new Error('A field edit needs the table offset and field id.');

    const beforeBytes = fs.readFileSync(source);
    const beforeSha = crypto.createHash('sha256').update(beforeBytes).digest('hex');
    const beforeRows = JSON.stringify(writer.parse(beforeBytes).matchRows);

    const patch = { table, field };
    if (input.sub !== undefined && input.sub !== null && input.sub !== '') {
      const sub = Number(input.sub);
      if (!Number.isInteger(sub) || sub < 0) throw new Error('A slot number must be a whole number, 0 or greater.');
      patch.sub = sub;
    }
    if (input.hash !== undefined) patch.hash = String(input.hash).trim();
    else if (input.float !== undefined) patch.float = Number(input.float);
    else if (input.value !== undefined) patch.value = Number(input.value);
    else throw new Error('Enter a new value, a float, or a path hash.');

    const temporary = `${target}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    try {
      jsfbEditor().writeFields(source, temporary, [patch]);
      const written = fs.readFileSync(temporary);
      if (JSON.stringify(writer.parse(written).matchRows) !== beforeRows) {
        throw new Error('This write would change the PropsPositions rows; nothing was applied.');
      }
      const listed = jsfbEditor().listFields(temporary).fields.find((row) => row.table === table && row.field === field) || null;
      let readBack = listed;
      if (listed && patch.sub !== undefined) {
        const slot = (listed.slots || []).find((entry) => entry.sub === patch.sub) || null;
        readBack = slot ? { ...listed, sub: patch.sub, value: slot.value, f32: slot.f32, hex: slot.hex } : null;
      }
      let readBackMatches = false;
      if (readBack) {
        if (patch.hash !== undefined) readBackMatches = Boolean(readBack.u64le);
        else if (patch.float !== undefined) readBackMatches = Math.fround(readBack.f32) === Math.fround(patch.float);
        else readBackMatches = readBack.value === (Number(patch.value) >>> 0);
      }
      if (!readBackMatches) throw new Error('The written copy did not read back with the new value; nothing was applied.');
      fs.renameSync(temporary, target);
      return {
        file: target,
        table,
        field,
        sub: patch.sub,
        readBack,
        readBackMatches,
        sourceSha256: beforeSha,
        outputSha256: crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex'),
        sourceUnchanged: crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex') === beforeSha
      };
    } finally {
      if (fs.existsSync(temporary)) fs.rmSync(temporary, { force: true });
    }
  }

  return { inspectPositions, inspectPropsSet, saveCopy, listPositionFields, writePositionField };
}

module.exports = { createPropsMatchEditorService };
