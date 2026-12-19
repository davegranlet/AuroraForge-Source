'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const MOVIE_TABLE_RELATIVE = path.join('Movies', 'MovieDataTable.jsfb');
const CATEGORY_ROWS = [
  { category: 1, key: 'titantron', label: 'Titantron' },
  { category: 2, key: 'banner', label: 'Banner' },
  { category: 4, key: 'apron', label: 'Apron' },
  { category: 3, key: 'stage', label: 'Stage' },
  { category: 5, key: 'barricade', label: 'Barricade' }
];

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

function createMovieGfxService(options) {
  if (!options || !options.userDataDir || !options.sharedSdbService) {
    throw new Error('Movie GFX service requires userDataDir and the shared SDB service.');
  }

  let gfxWriterCache = null;
  let jsfbEditorCache = null;

  function jsfbEditor() {
    if (!jsfbEditorCache) {
      const { createJsfbEditorService } = require('./jsfb-editor-service');
      jsfbEditorCache = createJsfbEditorService({
        appRoot: options.appRoot || path.resolve(__dirname, '..', '..', 'app'),
        bundledToolPath: options.bundledToolPath || (() => '')
      });
    }
    return jsfbEditorCache;
  }

  function toolsDir() {
    const candidates = [
      path.resolve(__dirname, '../../../animation/tools'),
      options.bundledToolPath && options.bundledToolPath('entry-studio', 'tools'),
      options.bundledToolPath && options.bundledToolPath('sl', 'animation', 'tools')
    ].filter(Boolean);
    return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
  }

  function gfxWriter() {
    if (!gfxWriterCache) gfxWriterCache = require(path.join(toolsDir(), 'append-movie-gfx-records.js'));
    return gfxWriterCache;
  }

  function configuredPaths() {
    const state = options.sharedSdbService.getState();
    if (!state.configured || !state.modsGoHere) {
      throw new Error('Choose the shared ModsGoHere folder in Entry Studio or Roster Editors first.');
    }
    const root = path.resolve(state.modsGoHere);
    const rootStat = fs.lstatSync(root);
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error('The configured ModsGoHere path must be a regular folder.');
    const sdbFile = options.sharedSdbService.getEngSdbPath({ required: true });
    if (path.resolve(path.dirname(path.dirname(sdbFile))) !== root) {
      throw new Error('The configured shared SDB is outside the selected ModsGoHere folder.');
    }
    const movieFile = path.join(root, MOVIE_TABLE_RELATIVE);
    if (!fs.existsSync(movieFile)) throw new Error('ModsGoHere/Movies/MovieDataTable.jsfb is required to add character GFX.');
    const movieStat = fs.lstatSync(movieFile);
    if (!movieStat.isFile() || movieStat.isSymbolicLink()) throw new Error('MovieDataTable.jsfb must be a regular file, not a link.');
    return { root, sdbFile, movieFile };
  }

  function status() {
    const sharedSdb = options.sharedSdbService.getState();
    if (!sharedSdb.configured || !sharedSdb.modsGoHere) return { configured: false, sharedSdb };
    try {
      const paths = configuredPaths();
      const movie = fs.readFileSync(paths.movieFile);
      const graph = gfxWriter().parseGraph(movie);
      return {
        configured: true,
        root: paths.root,
        movieFile: paths.movieFile,
        movieSha256: sha256(movie),
        sharedSdb: { ...sharedSdb, engSdb: paths.sdbFile },
        counts: { gfx: graph.vectors[0].count, superstar: graph.vectors[1].count, arena: graph.vectors[2].count },
        nextIds: gfxWriter().getNextAvailableIds(movie)
      };
    } catch (error) {
      return { configured: true, root: sharedSdb.modsGoHere, sharedSdb, error: error.message };
    }
  }

  function readEngSdb() {
    const sdbFile = options.sharedSdbService.getEngSdbPath({ required: true });
    const stat = fs.lstatSync(sdbFile);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('ModsGoHere/Sdb/ENG.sdb must be a regular file.');
    const before = fs.readFileSync(sdbFile);
    const reader = require(path.join(toolsDir(), 'sdb-read.js'));
    const records = reader.readSdbRecords(before);
    let maxId = 0n;
    for (const record of records) {
      const id = BigInt(record.id >>> 0);
      if (id > maxId) maxId = id;
    }
    if (maxId >= 0xFFFFFFFFn) throw new Error('No unsigned SDB string IDs remain.');
    return { before, reader, nameId: Number(maxId + 1n) };
  }

  function makeBackupDir() {
    const root = path.join(options.userDataDir, 'movie-gfx-backups');
    fs.mkdirSync(root, { recursive: true });
    const dir = path.join(root, `${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(4).toString('hex')}`);
    fs.mkdirSync(dir, { recursive: false });
    return dir;
  }

  function replaceFile(temp, target) {
    fs.renameSync(temp, target);
  }

  function save(payload) {
    const paths = configuredPaths();
    const name = String(payload && payload.name || '').trim();
    if (!name || name.includes('\0')) throw new Error('Enter a GFX menu name without NUL characters.');
    const movieBefore = fs.readFileSync(paths.movieFile);
    const sdb = readEngSdb();
    const entries = CATEGORY_ROWS.map(({ category, key, label }) => {
      const value = payload && payload[key];
      if (value == null) return { category, mediaId: 0, nameId: sdb.nameId, bk2Hash: 0n };
      if (typeof value !== 'object') throw new Error(`${label} media ID must be an object value.`);
      const mediaId = value.mediaId == null || value.mediaId === '' ? 0 : value.mediaId;
      const bk2Hash = Number(mediaId) > 0 && value.bk2Hash != null && value.bk2Hash !== '' ? value.bk2Hash : 0n;
      return { category, mediaId, nameId: sdb.nameId, bk2Hash };
    });
    if (!entries.some((entry) => Number(entry.mediaId) > 0)) throw new Error('Enter at least one media ID greater than zero.');
    let movieResult = gfxWriter().appendMovieGfxRecords(movieBefore, entries);
    let templateResult = null;
    if (payload && payload.superstarTemplate) {
      templateResult = gfxWriter().upsertMovieSuperstarTemplate(movieResult.buffer, payload.superstarTemplate);
      movieResult = {
        ...movieResult,
        buffer: templateResult.buffer,
        outputSha256: templateResult.outputSha256,
        afterCounts: templateResult.afterCounts
      };
    }
    const sdbTemp = path.join(path.dirname(paths.sdbFile), `.ENG.sdb.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`);
    const movieTemp = path.join(path.dirname(paths.movieFile), `.MovieDataTable.jsfb.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`);
    let backupDir = '';
    let movieBackup = '';
    let sdbBackup = '';
    let movieCommitted = false;
    let sdbCommitted = false;
    try {
      const appendTool = path.join(toolsDir(), 'append_2k26_sdb_string.js');
      const appended = spawnSync(process.execPath, [appendTool, paths.sdbFile, sdbTemp, '--id', String(sdb.nameId), '--text', name], {
        encoding: 'utf8', windowsHide: true, maxBuffer: 4 * 1024 * 1024
      });
      if (appended.error) throw appended.error;
      if (appended.status !== 0) throw new Error((appended.stderr || appended.stdout || 'SDB append failed').trim());
      const sdbAfter = fs.readFileSync(sdbTemp);
      const verifiedName = sdb.reader.findSdbRecord(sdbAfter, sdb.nameId);
      if (!verifiedName || verifiedName.text !== name) throw new Error('New GFX menu name did not verify in ENG.sdb.');

      fs.writeFileSync(movieTemp, movieResult.buffer, { flag: 'wx' });
      if (!gfxWriter().parseGraph(fs.readFileSync(movieTemp))) throw new Error('Updated MovieDataTable did not reopen.');
      if (sha256(fs.readFileSync(paths.movieFile)) !== sha256(movieBefore) ||
          sha256(fs.readFileSync(paths.sdbFile)) !== sha256(sdb.before)) {
        throw new Error('MovieDataTable.jsfb or ENG.sdb changed during the operation; no files were committed.');
      }

      backupDir = makeBackupDir();
      movieBackup = path.join(backupDir, 'MovieDataTable.jsfb');
      sdbBackup = path.join(backupDir, 'ENG.sdb');
      fs.copyFileSync(paths.movieFile, movieBackup);
      fs.copyFileSync(paths.sdbFile, sdbBackup);

      replaceFile(movieTemp, paths.movieFile);
      movieCommitted = true;
      replaceFile(sdbTemp, paths.sdbFile);
      sdbCommitted = true;

      const movieOnDisk = fs.readFileSync(paths.movieFile);
      const sdbOnDisk = fs.readFileSync(paths.sdbFile);
      const reopened = gfxWriter().parseGraph(movieOnDisk);
      const nameOnDisk = sdb.reader.findSdbRecord(sdbOnDisk, sdb.nameId);
      if (!nameOnDisk || nameOnDisk.text !== name || reopened.vectors[0].count !== movieResult.afterCounts.gfx) {
        throw new Error('Committed GFX files did not pass the reopen check.');
      }
      return {
        root: paths.root,
        name,
        nameId: sdb.nameId,
        addedCategories: movieResult.appended.map((entry) => CATEGORY_ROWS.find((row) => row.category === entry.category).label),
        movieFile: paths.movieFile,
        sdbFile: paths.sdbFile,
        counts: movieResult.afterCounts,
        superstarTemplate: templateResult ? {
          operation: templateResult.operation,
          wrestler: templateResult.wrestler,
          rowOffset: templateResult.rowOffset
        } : null,
        nextIds: gfxWriter().getNextAvailableIds(movieOnDisk),
        operations: [
          { path: MOVIE_TABLE_RELATIVE, beforeSha256: sha256(movieBefore), afterSha256: sha256(movieOnDisk), bytesBefore: movieBefore.length, bytesAfter: movieOnDisk.length, backup: movieBackup },
          { path: 'Sdb/ENG.sdb', beforeSha256: sha256(sdb.before), afterSha256: sha256(sdbOnDisk), bytesBefore: sdb.before.length, bytesAfter: sdbOnDisk.length, backup: sdbBackup }
        ]
      };
    } catch (error) {
      const rollbackErrors = [];
      if (movieCommitted && movieBackup) {
        try { fs.copyFileSync(movieBackup, paths.movieFile); } catch (rollbackError) { rollbackErrors.push(`MovieDataTable rollback: ${rollbackError.message}`); }
      }
      if (sdbCommitted && sdbBackup) {
        try { fs.copyFileSync(sdbBackup, paths.sdbFile); } catch (rollbackError) { rollbackErrors.push(`ENG.sdb rollback: ${rollbackError.message}`); }
      }
      if (rollbackErrors.length) throw new Error(`${error.message}; ${rollbackErrors.join('; ')}. Backups: ${backupDir}`);
      throw error;
    } finally {
      for (const temporary of [sdbTemp, movieTemp]) if (fs.existsSync(temporary)) fs.rmSync(temporary, { force: true });
    }
  }

  // Every addressable field of MovieDataTable.jsfb, with references marked. The screen needs
  // this because the table holds titantron, banner, apron, stage and barricade rows that were
  // previously only counted, never edited.
  function listMovieFields() {
    const paths = configuredPaths();
    const listing = jsfbEditor().listFields(paths.movieFile);
    return {
      root: paths.root,
      movieFile: paths.movieFile,
      sha256: sha256(fs.readFileSync(paths.movieFile)),
      count: listing.count,
      fields: listing.fields
    };
  }

  // Same-width write of one MovieDataTable field, validated three ways: the generic writer
  // proves only the addressed bytes changed, the GFX parser proves the movie graph is intact,
  // and the value is read back from the written file before it replaces the workspace copy.
  function writeMovieField(payload) {
    const input = payload || {};
    const paths = configuredPaths();
    const movie = fs.readFileSync(paths.movieFile);
    const before = sha256(movie);
    const beforeGraph = gfxWriter().parseGraph(movie);
    const beforeCounts = beforeGraph.vectors.slice(0, 3).map((vector) => vector.count);

    const table = Number(input.table);
    const field = Number(input.field);
    if (!Number.isInteger(table) || !Number.isInteger(field)) throw new Error('A field edit needs the table offset and field id from the listing.');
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

    const temporary = path.join(path.dirname(paths.movieFile), `.MovieDataTable.jsfb.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
    try {
      jsfbEditor().writeFields(paths.movieFile, temporary, [patch]);
      const written = fs.readFileSync(temporary);
      const afterGraph = gfxWriter().parseGraph(written);
      const afterCounts = afterGraph.vectors.slice(0, 3).map((vector) => vector.count);
      if (afterCounts.join(',') !== beforeCounts.join(',')) {
        throw new Error('This write would change the MovieDataTable graph; nothing was applied.');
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

      const backupDir = makeBackupDir();
      const backup = path.join(backupDir, 'MovieDataTable.jsfb');
      fs.copyFileSync(paths.movieFile, backup);
      replaceFile(temporary, paths.movieFile);
      return {
        ok: true,
        movieFile: paths.movieFile,
        table,
        field,
        sub: patch.sub,
        readBack,
        readBackMatches,
        sourceSha256: before,
        writtenSha256: sha256(fs.readFileSync(paths.movieFile)),
        counts: { before: beforeCounts, after: afterCounts },
        backup
      };
    } finally {
      if (fs.existsSync(temporary)) fs.rmSync(temporary, { force: true });
    }
  }

  return { status, save, listMovieFields, writeMovieField };
}

module.exports = { createMovieGfxService, CATEGORY_ROWS, MOVIE_TABLE_RELATIVE };
