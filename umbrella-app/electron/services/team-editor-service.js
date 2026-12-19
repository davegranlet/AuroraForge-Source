'use strict';

// Team and stable editor service for WWE 2K26 `Stable/TeamsTable.jsfb`
// (identifier: `Team`).
//
// Schema measured on two real tables (identifier `Team`, root -> f0 vector):
//   * Pinned skeleton fixture, 50 rows / 20,248 B, legacy TeamData layout:
//     record 12 B (f0 u16 id @+6, f1 uoffset @+8 -> detail);
//     detail 32 B (f0 u16 id @+6, f1..f5 child uoffsets, f6 scalar @+28);
//     detail f2 -> member vector, member f0 = u16 character id.
//   * Native v116 2K26 table, 46 rows / 17,168 B, current TeamData layout:
//     same 12 B record; detail 28 B with six fields (f0..f5), so f5 is the
//     last child pointer and there is no f6. Member rows and detail f2 match.
//   Both detail f1 tables are Team_Data at TeamData.f1, and both carry
//   Team_Data.name_0 / name_1 as u32 ENG.sdb string ids.
//
// This service deliberately does NOT reuse append-2k25-teams-entry.js for
// writing. That module clones the detail record but copies non-table children
// (the member vector) verbatim, which leaves the copied vector's relative
// slots pointing at the wrong addresses. Verified on the pinned fixture: a row
// appended by that tool parses at the record level, yet its member vector is
// corrupt. See the report/test evidence.
//
// Team names (measured, not assumed):
//   The schema shipped inside the game (`Team_TeamsTable_WWE2K26.fbs`, group 4
//   of the Meta schema database; the 2K25 group-3 schema names the same two
//   fields) defines `Team_Data.name_0:uint` and `Team_Data.name_1:uint`. Those
//   u32 values are ENG.sdb string ids: on the pinned fixture every readable
//   real team resolves through ENG.sdb to its own team name (49/49, e.g. team
//   100 -> "MOTOR CITY MACHINE GUNS"), the sentinel rows resolve to
//   "DUMMY_STABLE_NAME_0000", and the native v116 table resolves 45/45. There
//   is no name string inside TeamsTable itself, so a rename rewrites the two
//   name-id references and proves them against the ENG.sdb text.
//
// Supported writes (each writes a NEW file and re-reads it):
//   * createTeam  - add one team id by cloning a template record. The new
//                   detail shares the template's child records (name ids,
//                   entrance/attire data, members) because those records stay
//                   in place; only the record and detail id words are new.
//                   (Shape-gated to the 32-byte legacy detail, pre-existing.)
//   * changeMembers - append a rebuilt member vector at EOF and repoint the
//                   team's detail f2 field (add or remove one member).
//   * renameTeam  - repoint Team_Data.name_0/name_1 at an existing ENG.sdb
//                   string id. ENG.sdb is read-only here; this editor never
//                   invents a hash and never appends a name string.
//   * deleteTeam  - remove one top-level vector slot by compacting the slot
//                   array in place. No payload byte moves, so no other
//                   reference (record, detail, vtable, child vector) can be
//                   invalidated; the removed row's bytes stay as unreferenced
//                   tail data.
//
// Rename limit: adding a NEW name string is an ENG.sdb operation (shared SDB
// ownership, offset-keyed cipher, one CAK provider). This editor only repoints
// to a name that already exists in the supplied ENG.sdb.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createJsfbEditorService } = require('./jsfb-editor-service');

const IDENTIFIER = 'Team';
const MIN_NEW_TEAM_ID = 14000;
const MAX_TEAM_ID = 65534;
const MAX_MEMBERS_PER_TEAM = 32;
const MAX_TEAMS = 4096;
const CLONE_CHUNK_BYTES = 44; // record 12 + detail 32
const CLONE_SLOT_BYTES = 4;
const PROTECTED_TEAM_IDS = new Set([0, 65535]);

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

function createTeamEditorService(options) {
  const opts = options || {};
  const appRoot = path.resolve(opts.appRoot || path.join(__dirname, '..', '..', 'app'));
  const bundledToolPath = typeof opts.bundledToolPath === 'function' ? opts.bundledToolPath : null;

  function firstExisting(candidates) {
    return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || candidates[0];
  }

  function toolsDir() {
    return firstExisting([
      opts.toolsDir,
      path.join(appRoot, '..', '..', 'animation', 'tools'),
      bundledToolPath ? bundledToolPath('entry-studio', 'tools') : null,
      bundledToolPath ? bundledToolPath('sl', 'animation', 'tools') : null
    ]);
  }

  let libCache = null;
  function lib() {
    if (!libCache) libCache = require(path.join(toolsDir(), 'jsfb-append-lib.js'));
    return libCache;
  }

  let sdbLibCache = null;
  function sdbLib() {
    if (!sdbLibCache) sdbLibCache = require(path.join(toolsDir(), 'sdb-read.js'));
    return sdbLibCache;
  }

  // ------------------------------------------------------------- ENG.sdb ---
  // Team names are u32 string ids from Sdb/ENG.sdb. Two real 2K26 files were
  // measured: the current offset-keyed pool and an older rolling-XOR pool, both
  // carrying version 256 and the same string ids. A small sample is decoded with
  // both codecs; the one that yields readable text is used and reported. An
  // unreadable file is an error, never a guess. Records are decoded on demand so
  // opening a table does not decode a 7 MB string pool.
  const engCache = new Map();

  function parseSdbTable(buffer) {
    if (buffer.length < 8) throw new Error('SDB header is truncated');
    const version = buffer.readUInt32LE(0);
    const count = buffer.readUInt32LE(4);
    const tableEnd = 8 + count * 12;
    if (tableEnd > buffer.length) throw new Error('SDB record table exceeds the file');
    const records = [];
    const byId = new Map();
    for (let index = 0; index < count; index += 1) {
      const at = 8 + index * 12;
      const offset = buffer.readUInt32LE(at);
      const length = buffer.readUInt32LE(at + 4);
      const id = buffer.readUInt32LE(at + 8) >>> 0;
      if (offset < tableEnd || offset + length > buffer.length) throw new Error(`SDB record ${index} points outside the string pool`);
      if (byId.has(id)) throw new Error(`SDB record id ${id} is duplicated`);
      const record = { index, offset, length, id };
      records.push(record);
      byId.set(id, record);
    }
    return { version, count, records, byId };
  }

  function readEngSdb(file) {
    const raw = String(file || '').trim();
    if (!raw) throw new Error('Choose the matching Sdb/ENG.sdb. Team names are ENG.sdb string ids, so a rename cannot be proven without that file.');
    const resolved = path.resolve(raw);
    if (!fs.existsSync(resolved)) throw new Error(`ENG.sdb not found: ${resolved}`);
    const stat = fs.lstatSync(resolved);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('The ENG.sdb path must be a regular file, not a folder or link.');
    const key = `${resolved}|${stat.size}|${stat.mtimeMs}`;
    if (engCache.has(key)) return engCache.get(key);

    const buffer = fs.readFileSync(resolved);
    const reader = sdbLib();
    const transform26 = require(path.join(toolsDir(), 'sdb-2k26.js')).transform;
    const table = parseSdbTable(buffer);
    if (!table.records.length) throw new Error(`${resolved} contains no strings; choose a populated ENG.sdb.`);

    function decodeRecord(record, mode) {
      const payload = buffer.subarray(record.offset, record.offset + record.length);
      const bytes = mode === 'legacy' ? reader.decode(payload, record.offset) : transform26(payload, record.offset);
      return bytes.toString('utf8');
    }

    const modes = [
      { mode: '2k26', encoding: '2k26-offset-keyed' },
      { mode: 'legacy', encoding: 'legacy-rolling-xor' }
    ];
    const step = Math.max(1, Math.floor(table.records.length / 200));
    const sample = [];
    for (let index = 0; index < table.records.length; index += step) sample.push(table.records[index]);
    let chosen = null;
    for (const candidate of modes) {
      let seen = 0;
      let good = 0;
      for (const record of sample) {
        const text = decodeRecord(record, candidate.mode);
        if (!text) continue;
        seen += 1;
        if (!text.includes('\uFFFD') && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text) && /[A-Za-z]/.test(text)) good += 1;
      }
      const quality = seen ? good / seen : 0;
      if (!chosen || quality > chosen.quality) chosen = { ...candidate, quality };
    }
    if (!chosen || chosen.quality < 0.9) {
      throw new Error(`Could not decode ${resolved} as name text (best sample match ${chosen ? chosen.quality.toFixed(2) : '0.00'}); no name was read and nothing was changed.`);
    }

    const textCache = new Map();
    let textIndex = null;
    function textOf(id) {
      const wanted = id >>> 0;
      if (textCache.has(wanted)) return textCache.get(wanted);
      const record = table.byId.get(wanted);
      const text = record ? decodeRecord(record, chosen.mode) : null;
      textCache.set(wanted, text);
      return text;
    }
    function idsForText(text) {
      if (!textIndex) {
        textIndex = new Map();
        for (const record of table.records) {
          const value = decodeRecord(record, chosen.mode);
          if (!textIndex.has(value)) textIndex.set(value, []);
          textIndex.get(value).push(record.id);
        }
      }
      return textIndex.get(text) || [];
    }

    const result = {
      file: resolved,
      sha256: sha256(buffer),
      bytes: buffer.length,
      records: table.records.length,
      encoding: chosen.encoding,
      textOf,
      idsForText
    };
    engCache.set(key, result);
    return result;
  }

  function nameText(eng, id) {
    if (!eng || id === null || id === undefined) return null;
    return eng.textOf(id);
  }

  function resolveNameTarget(eng, input) {
    if (input.nameId !== undefined && input.nameId !== null && String(input.nameId).trim() !== '') {
      const id = Number(input.nameId);
      if (!Number.isInteger(id) || id < 0 || id > 0xffffffff) throw new Error('Enter a whole-number ENG.sdb name id.');
      const text = eng.textOf(id);
      if (text === null) throw new Error(`ENG.sdb id ${id} does not exist in ${eng.file}; refusing to point a team name at a missing string.`);
      return { nameId: id >>> 0, text, matchedIds: [id >>> 0] };
    }
    if (input.name !== undefined && input.name !== null && String(input.name).length) {
      const text = String(input.name);
      const ids = eng.idsForText(text);
      if (!ids.length) {
        throw new Error(`"${text}" is not an existing string in ${eng.file}. This editor never adds names to ENG.sdb; create the name with the SDB/name tooling first, then rename the team to it.`);
      }
      const sorted = ids.slice().sort((a, b) => a - b);
      return { nameId: sorted[0], text, matchedIds: sorted };
    }
    throw new Error('Enter the new team name, or an existing ENG.sdb name id.');
  }

  // Accept a table file or a payload root / BakeMe folder that contains it.
  function resolveTablePath(input) {
    const raw = String(input || '').trim();
    if (!raw) throw new Error('Choose a TeamsTable.jsfb file or the folder that contains Stable/TeamsTable.jsfb.');
    const resolved = path.resolve(raw);
    if (!fs.existsSync(resolved)) throw new Error(`Path not found: ${resolved}`);
    const stat = fs.statSync(resolved);
    if (stat.isDirectory()) {
      const nested = path.join(resolved, 'Stable', 'TeamsTable.jsfb');
      if (!fs.existsSync(nested)) throw new Error(`No Stable/TeamsTable.jsfb inside ${resolved}`);
      return nested;
    }
    return resolved;
  }

  function readTable(buffer) {
    const L = lib();
    const header = L.readHeader(buffer, IDENTIFIER);
    if (header.ident !== IDENTIFIER) throw new Error(`Expected a ${IDENTIFIER} table, saw ${header.ident}`);
    const vectorOffset = L.followChain(buffer, header.root, [0]);
    const vector = L.readVector(buffer, vectorOffset);
    if (vector.count > MAX_TEAMS) throw new Error(`Team count ${vector.count} exceeds the supported limit`);

    function readMemberRows(detailResolved) {
      const field = L.fieldByIndex(detailResolved, 2);
      if (!field || field.size < 4) return { ok: false, reason: 'detail has no member pointer field f2' };
      const vectorPos = field.at + buffer.readUInt32LE(field.at);
      if (vectorPos + 4 > buffer.length) return { ok: false, reason: 'member vector points outside the file' };
      const count = buffer.readUInt32LE(vectorPos);
      if (count > MAX_MEMBERS_PER_TEAM) return { ok: false, reason: `member count ${count} exceeds the supported limit` };
      if (vectorPos + 4 + count * 4 > buffer.length) return { ok: false, reason: 'member vector overruns the file' };
      const members = [];
      for (let index = 0; index < count; index++) {
        const slot = vectorPos + 4 + index * 4;
        const target = slot + buffer.readUInt32LE(slot);
        const member = L.tableAt(buffer, target);
        if (!member) return { ok: false, reason: `member slot ${index} does not point at a table` };
        const idField = L.fieldByIndex(member, 0);
        if (!idField || idField.size < 2) return { ok: false, reason: `member slot ${index} has no u16 id` };
        const copyable = member.fields.every((f) => f.size <= 2);
        members.push({
          index,
          characterId: buffer.readUInt16LE(idField.at),
          tableOffset: target,
          vtable: member.vtable,
          tableBytes: member.osize,
          vtableBytes: member.vsize,
          copyable
        });
      }
      return { ok: true, vectorPos, count, members };
    }

    // Team_Data.name_0 / name_1 (schema: Team_TeamsTable_WWE2K26, group 4).
    // Both are u32 ENG.sdb string ids, not hashes computed from a name.
    function readNameRows(detailResolved) {
      const dataField = L.fieldByIndex(detailResolved, 1);
      if (!dataField || dataField.size < 4) return { ok: false, reason: 'detail has no Team_Data pointer field f1' };
      const dataPos = dataField.at + buffer.readUInt32LE(dataField.at);
      if (dataPos + 4 > buffer.length) return { ok: false, reason: 'Team_Data pointer points outside the file' };
      const data = L.tableAt(buffer, dataPos);
      if (!data) return { ok: false, reason: 'Team_Data is not a table' };
      const name0Field = L.fieldByIndex(data, 0);
      const name1Field = L.fieldByIndex(data, 1);
      if (!name0Field || name0Field.size !== 4) return { ok: false, reason: 'Team_Data.name_0 is missing or not a u32' };
      if (!name1Field || name1Field.size !== 4) return { ok: false, reason: 'Team_Data.name_1 is missing or not a u32' };
      return {
        ok: true,
        dataPos,
        name0Field,
        name1Field,
        name0: buffer.readUInt32LE(name0Field.at) >>> 0,
        name1: buffer.readUInt32LE(name1Field.at) >>> 0
      };
    }

    const teams = [];
    let unreadableRows = 0;
    for (let index = 0; index < vector.count; index++) {
      const recordOffset = vector.tables[index];
      if (recordOffset === null || recordOffset === undefined) {
        teams.push({ index, readable: false, reason: 'empty slot' });
        unreadableRows += 1;
        continue;
      }
      const record = L.tableAt(buffer, recordOffset);
      if (!record) {
        teams.push({ index, recordOffset, readable: false, reason: 'record is not a table' });
        unreadableRows += 1;
        continue;
      }
      const idField = L.fieldByIndex(record, 0);
      const detailField = L.fieldByIndex(record, 1);
      if (!idField || idField.size < 2 || !detailField || detailField.size < 4) {
        teams.push({ index, recordOffset, readable: false, reason: 'record lacks the id/detail fields' });
        unreadableRows += 1;
        continue;
      }
      const teamId = buffer.readUInt16LE(idField.at);
      const detailOffset = detailField.at + buffer.readUInt32LE(detailField.at);
      const detail = L.tableAt(buffer, detailOffset);
      if (!detail) {
        teams.push({ index, recordOffset, teamId, readable: false, reason: 'detail is not a table' });
        unreadableRows += 1;
        continue;
      }
      const detailIdField = L.fieldByIndex(detail, 0);
      const memberInfo = readMemberRows(detail);
      const nameInfo = readNameRows(detail);
      teams.push({
        index,
        recordOffset,
        recordVtable: record.vtable,
        teamId,
        sentinel: index < 3 || teamId >= 65000,
        detailOffset,
        detailVtable: detail.vtable,
        detailIdWord: detailIdField && detailIdField.size >= 2 ? buffer.readUInt16LE(detailIdField.at) : null,
        readable: true,
        namesReadable: nameInfo.ok,
        nameError: nameInfo.ok ? '' : nameInfo.reason,
        name0: nameInfo.ok ? nameInfo.name0 : null,
        name1: nameInfo.ok ? nameInfo.name1 : null,
        name0At: nameInfo.ok ? nameInfo.name0Field.at : null,
        name1At: nameInfo.ok ? nameInfo.name1Field.at : null,
        teamDataOffset: nameInfo.ok ? nameInfo.dataPos : null,
        membersReadable: memberInfo.ok,
        memberError: memberInfo.ok ? '' : memberInfo.reason,
        memberVectorOffset: memberInfo.ok ? memberInfo.vectorPos : null,
        memberCount: memberInfo.ok ? memberInfo.count : null,
        members: memberInfo.ok ? memberInfo.members : [],
        membersText: memberInfo.ok ? memberInfo.members.map((m) => m.characterId) : null
      });
    }
    return { header, vectorOffset, count: vector.count, teams, unreadableRows };
  }

  function summarize(model) {
    return model.teams.map((team) => ({
      index: team.index,
      teamId: team.readable ? team.teamId : null,
      detailOffset: team.readable ? team.detailOffset : null,
      detailIdWord: team.readable ? team.detailIdWord : null,
      members: team.membersText
    }));
  }

  function findTeam(model, teamId) {
    const match = model.teams.find((team) => team.readable && team.teamId === teamId);
    if (!match) throw new Error(`Team id ${teamId} was not found in this table.`);
    return match;
  }

  // A destructive operation must never act on an ambiguous id.
  function findUniqueTeam(model, teamId, action) {
    const matches = model.teams.filter((team) => team.readable && team.teamId === teamId);
    if (!matches.length) throw new Error(`Team id ${teamId} was not found in this table.`);
    if (matches.length > 1) {
      throw new Error(`Team id ${teamId} appears in ${matches.length} rows; refusing to ${action} an ambiguous id.`);
    }
    return matches[0];
  }

  function assertOperableTeam(team, teamId, action) {
    if (team.sentinel) throw new Error(`Team id ${teamId} is a sentinel slot, not a real team; refusing to ${action} it.`);
    if (PROTECTED_TEAM_IDS.has(teamId)) throw new Error(`Team id ${teamId} is protected; refusing to ${action} it.`);
    if (team.index < 3) throw new Error(`Row ${team.index + 1} is a protected sentinel row; refusing to ${action} it.`);
  }

  function inspectBuffer(buffer, options) {
    const settings = options || {};
    const eng = settings.engSdb ? readEngSdb(settings.engSdb) : null;
    const model = readTable(buffer);
    const teams = model.teams.map((team) => {
      const name0Text = team.readable && eng ? nameText(eng, team.name0) : null;
      const name1Text = team.readable && eng ? nameText(eng, team.name1) : null;
      return {
        index: team.index,
        teamId: team.readable ? team.teamId : null,
        readable: team.readable,
        sentinel: Boolean(team.sentinel),
        reason: team.readable ? '' : team.reason,
        detailOffset: team.readable ? team.detailOffset : null,
        memberCount: team.memberCount,
        members: team.membersText,
        membersReadable: team.membersReadable,
        memberError: team.memberError,
        namesReadable: team.readable ? Boolean(team.namesReadable) : false,
        nameError: team.readable ? team.nameError : '',
        name0: team.readable ? team.name0 : null,
        name1: team.readable ? team.name1 : null,
        name0Text,
        name1Text,
        namesResolved: team.readable && team.namesReadable && eng
          ? Boolean(name0Text !== null && name1Text !== null)
          : false
      };
    });
    return {
      identifier: IDENTIFIER,
      bytes: buffer.length,
      sha256: sha256(buffer),
      count: model.count,
      readableTeams: teams.filter((team) => team.readable).length,
      unreadableRows: model.unreadableRows,
      engSdb: eng ? { file: eng.file, sha256: eng.sha256, bytes: eng.bytes, records: eng.records, encoding: eng.encoding } : null,
      teams,
      limits: {
        nameVisible: false,
        nameSource: 'Sdb/ENG.sdb (Team_Data.name_0 / name_1 u32 string ids)',
        rename: true,
        deleteTeam: true,
        renameNeedsEngSdb: true,
        note: 'TeamsTable stores no team-name string. Each team\'s name is two u32 ENG.sdb string ids (Team_Data.name_0 / name_1). Choose the matching ENG.sdb to read the names; rename repoints those ids at a name that already exists in ENG.sdb and never adds a string to the SDB. Delete removes the team\'s top-level vector slot only; ENG.sdb names and references from other assets are not removed.'
      }
    };
  }

  function inspect(file, options) {
    const tablePath = resolveTablePath(file);
    const buffer = fs.readFileSync(tablePath);
    const settings = typeof options === 'string' ? { engSdb: options } : (options || {});
    return { file: tablePath, ...inspectBuffer(buffer, settings) };
  }

  function assertOutputPath(inputPath, outputPath) {
    if (!outputPath) throw new Error('Choose an output file. This editor never overwrites the source.');
    const input = path.resolve(String(inputPath));
    const output = path.resolve(String(outputPath));
    if (input.toLowerCase() === output.toLowerCase()) throw new Error('Choose a different output path; the source file is never overwritten.');
    if (!/\.jsfb$/i.test(output)) throw new Error('The output file must keep the .jsfb extension.');
    if (fs.existsSync(output)) throw new Error(`Refusing to overwrite an existing file: ${output}`);
    return { input, output };
  }

  function writeNewFile(outputPath, buffer) {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    try {
      fs.writeFileSync(outputPath, buffer, { flag: 'wx' });
    } catch (error) {
      if (error && error.code === 'EEXIST') throw new Error(`Refusing to overwrite an existing file: ${outputPath}`);
      throw error;
    }
  }

  // ---------------------------------------------------------------- clone ---
  // Grow the top-level vector by one slot at the head of the file and place the
  // new record+detail in a fixed 44-byte chunk immediately after that slot.
  // Every original byte after the insertion point moves by the same delta, so
  // all relative offsets inside the moved data stay valid. The new detail's
  // five child pointers are rebased onto the moved template children, which
  // means the clone shares the template's child records.
  function buildClone(buffer, template, newTeamId) {
    const L = lib();
    const model = readTable(buffer);
    if (model.teams.some((team) => team.teamId === newTeamId)) {
      throw new Error(`Team id ${newTeamId} already exists; refusing a duplicate id.`);
    }
    if (!template.readable) throw new Error('The template team is not readable.');
    if (!template.membersReadable) throw new Error(`The template member list is unreadable (${template.memberError}); choose another template.`);
    const templateRecord = L.tableAt(buffer, template.recordOffset);
    if (!templateRecord || templateRecord.osize !== 12) {
      throw new Error('The template record is not the expected 12-byte shape.');
    }
    const templateIdField = L.fieldByIndex(templateRecord, 0);
    const templateDetailField = L.fieldByIndex(templateRecord, 1);
    if (!templateIdField || templateIdField.rel !== 6 || !templateDetailField || templateDetailField.rel !== 8) {
      throw new Error('The template record does not use the measured id/detail layout.');
    }

    const insertAt = model.vectorOffset + 4 + model.count * 4;
    const refs = L.collectSlots(buffer, {
      vec: model.vectorOffset,
      count: model.count,
      countOff: model.vectorOffset,
      slotsOff: model.vectorOffset + 4,
      tables: model.teams.map((team) => (team.readable ? team.recordOffset : null))
    });
    const spliced = L.spliceAppendAt(buffer, {
      vec: model.vectorOffset,
      count: model.count,
      countOff: model.vectorOffset,
      slotsOff: model.vectorOffset + 4,
      tables: model.teams.map((team) => (team.readable ? team.recordOffset : null))
    }, CLONE_CHUNK_BYTES, refs);

    const out = spliced.buffer;
    const delta = spliced.delta;
    const recordPos = spliced.chunkPos;
    const detailPos = recordPos + 12;
    const shifted = (pos) => pos + (pos >= insertAt ? delta : 0);

    out.writeUInt32LE(recordPos - spliced.newSlotPos, spliced.newSlotPos);

    buffer.subarray(template.recordOffset, template.recordOffset + 12).copy(out, recordPos);
    out.writeInt32LE(recordPos - shifted(template.recordVtable), recordPos);
    out.writeUInt16LE(newTeamId & 0xffff, recordPos + 6);
    out.writeUInt32LE(detailPos - (recordPos + 8), recordPos + 8);

    const detailResolved = L.tableAt(buffer, template.detailOffset);
    if (!detailResolved || detailResolved.osize !== 32) throw new Error('The template detail is not the expected 32-byte shape.');
    buffer.subarray(template.detailOffset, template.detailOffset + 32).copy(out, detailPos);
    out.writeInt32LE(detailPos - shifted(template.detailVtable), detailPos);

    const detailIdField = L.fieldByIndex(detailResolved, 0);
    if (!detailIdField || detailIdField.size < 2) throw new Error('The template detail has no u16 id field.');
    out.writeUInt16LE(newTeamId & 0xffff, detailPos + (detailIdField.at - template.detailOffset));

    for (const fieldNumber of [1, 2, 3, 4, 5]) {
      const field = L.fieldByIndex(detailResolved, fieldNumber);
      if (!field || field.size < 4) throw new Error(`The template detail is missing pointer field f${fieldNumber}.`);
      const oldTarget = field.at + buffer.readUInt32LE(field.at);
      const newTarget = shifted(oldTarget);
      const fieldPos = detailPos + (field.at - template.detailOffset);
      const relative = newTarget - fieldPos;
      if (relative < 0) throw new Error('A shared child record sits before the new detail; refusing to write a backward offset.');
      out.writeUInt32LE(relative, fieldPos);
    }

    return { buffer: out, insertAt, delta, recordPos, detailPos };
  }

  function validateClone(before, after, templateTeamId, newTeamId, built) {
    const beforeModel = readTable(before);
    const afterModel = readTable(after);
    if (afterModel.count !== beforeModel.count + 1) {
      throw new Error(`Clone validation failed: count ${beforeModel.count} -> ${afterModel.count}, expected +1.`);
    }
    const { insertAt, delta } = built;
    if (before.subarray(0, 24).compare(after.subarray(0, 24)) !== 0) {
      throw new Error('Clone validation failed: the file head changed unexpectedly.');
    }
    if (after.readUInt32LE(beforeModel.vectorOffset) !== beforeModel.count + 1) {
      throw new Error('Clone validation failed: the top-level count was not incremented.');
    }
    // Every original slot must point at its moved record.
    for (let i = 0; i < beforeModel.count; i++) {
      const slot = beforeModel.vectorOffset + 4 + i * 4;
      const beforeRel = before.readUInt32LE(slot);
      if (!beforeRel) continue;
      const newRel = beforeRel + delta;
      if (after.readUInt32LE(slot) !== newRel) {
        throw new Error(`Clone validation failed: vector slot ${i} was not rebased.`);
      }
    }
    if (after.readUInt32LE(insertAt) !== CLONE_SLOT_BYTES) {
      throw new Error('Clone validation failed: the new vector slot does not point at the new record.');
    }
    // The whole moved tail must be byte-identical.
    if (before.subarray(insertAt).compare(after.subarray(insertAt + delta)) !== 0) {
      throw new Error('Clone validation failed: original table bytes changed after the insertion point.');
    }
    // Existing teams must re-parse with identical ids and member lists.
    const beforeSummary = summarize(beforeModel);
    const afterSummary = summarize(afterModel);
    for (const row of beforeSummary) {
      const match = afterSummary.find((entry) => entry.index === row.index);
      if (!match || match.teamId !== row.teamId || JSON.stringify(match.members) !== JSON.stringify(row.members) ||
        match.detailIdWord !== row.detailIdWord) {
        throw new Error(`Clone validation failed: team row ${row.index} changed.`);
      }
    }
    const template = findTeam(beforeModel, templateTeamId);
    const created = afterModel.teams.find((team) => team.readable && team.teamId === newTeamId);
    if (!created) throw new Error('Clone validation failed: the new team id is not readable in the output.');
    if (created.index !== beforeModel.count) throw new Error('Clone validation failed: the new team is not the appended row.');
    if (created.detailIdWord === null || (created.detailIdWord & 0xffff) !== (newTeamId & 0xffff)) {
      throw new Error('Clone validation failed: the new detail id word does not mirror the new team id.');
    }
    if (JSON.stringify(created.membersText) !== JSON.stringify(template.membersText)) {
      throw new Error('Clone validation failed: the clone does not expose the template member list.');
    }
    const L = lib();
    const templateDetail = L.tableAt(before, template.detailOffset);
    const createdDetail = L.tableAt(after, created.detailOffset);
    if (!templateDetail || !createdDetail) throw new Error('Clone validation failed: a detail table does not resolve.');
    for (const fieldNumber of [1, 2, 3, 4, 5]) {
      const beforeField = L.fieldByIndex(templateDetail, fieldNumber);
      const afterField = L.fieldByIndex(createdDetail, fieldNumber);
      if (!beforeField || !afterField) throw new Error(`Clone validation failed: detail f${fieldNumber} is missing.`);
      const beforeTarget = beforeField.at + before.readUInt32LE(beforeField.at);
      const afterTarget = afterField.at + after.readUInt32LE(afterField.at);
      if (afterTarget !== beforeTarget + delta) {
        throw new Error(`Clone validation failed: detail f${fieldNumber} does not point at the moved template child.`);
      }
    }
    return { created, template };
  }

  function createTeam(payload) {
    const input = payload || {};
    const tablePath = resolveTablePath(input.file);
    const newTeamId = Number(input.newTeamId);
    const templateTeamId = Number(input.templateTeamId);
    if (!Number.isInteger(newTeamId)) throw new Error('Enter a whole-number new team id.');
    if (newTeamId < MIN_NEW_TEAM_ID || newTeamId > MAX_TEAM_ID) {
      throw new Error(`New team ids must be between ${MIN_NEW_TEAM_ID} and ${MAX_TEAM_ID}.`);
    }
    if (!Number.isInteger(templateTeamId)) throw new Error('Enter a whole-number template team id.');
    const { input: sourcePath, output } = assertOutputPath(tablePath, input.output);

    const before = fs.readFileSync(sourcePath);
    const beforeModel = readTable(before);
    const template = findTeam(beforeModel, templateTeamId);
    if (template.sentinel) throw new Error(`Team id ${templateTeamId} is a sentinel slot; choose a real team as the template.`);
    const built = buildClone(before, template, newTeamId);
    validateClone(before, built.buffer, templateTeamId, newTeamId, built);

    writeNewFile(output, built.buffer);
    let written;
    try {
      written = fs.readFileSync(output);
      const result = validateClone(before, written, templateTeamId, newTeamId, built);
      return {
        ok: true,
        file: sourcePath,
        output,
        sourceSha256: sha256(before),
        outputSha256: sha256(written),
        sourceBytes: before.length,
        outputBytes: written.length,
        templateTeamId,
        newTeamId,
        createdRow: result.created.index,
        members: result.created.membersText,
        note: 'The new team shares the template child records (name hash, entrance/attire data and member list) because those records are referenced, not copied. Adding or removing a member for the new team gives it a private member vector.'
      };
    } catch (error) {
      try { fs.unlinkSync(output); } catch (_removeError) { /* keep the original validation error */ }
      throw error;
    }
  }

  // --------------------------------------------------------------- members ---
  function findMemberTemplate(model) {
    for (const team of model.teams) {
      if (!team.readable) continue;
      for (const member of team.members) {
        if (member.copyable) return member;
      }
    }
    return null;
  }

  function readMemberSource(buffer, member) {
    const L = lib();
    const table = L.tableAt(buffer, member.tableOffset);
    const idField = table && L.fieldByIndex(table, 0);
    return {
      bytes: buffer.subarray(member.tableOffset, member.tableOffset + table.osize),
      osize: table.osize,
      idAt: idField.at
    };
  }

  function memberShapeIsCopyable(buffer, member) {
    const L = lib();
    const table = L.tableAt(buffer, member.tableOffset);
    if (!table || !table.fields.length) return false;
    if (!table.fields.every((field) => field.size <= 2)) return false;
    const idField = L.fieldByIndex(table, 0);
    return Boolean(idField && idField.size >= 2);
  }

  function buildMemberChange(buffer, team, nextIds) {
    const L = lib();
    if (!team.membersReadable) throw new Error(`Cannot edit members: ${team.memberError}`);
    if (nextIds.length > MAX_MEMBERS_PER_TEAM) throw new Error(`A team can hold at most ${MAX_MEMBERS_PER_TEAM} members here.`);
    const templates = team.members.length ? team.members : [];
    const fallback = templates.find((member) => memberShapeIsCopyable(buffer, member)) || null;
    const anyCopyable = fallback || (() => {
      const model = readTable(buffer);
      return findMemberTemplate(model);
    })();
    if (nextIds.length > 0 && !anyCopyable) {
      throw new Error('No copyable member table exists in this file; cannot build a member row.');
    }
    if (templates.length && !templates.every((member) => memberShapeIsCopyable(buffer, member))) {
      throw new Error('At least one existing member row has a shape this editor cannot copy safely.');
    }
    if (!templates.length && !anyCopyable) {
      throw new Error('An empty team needs a member template, and none exists in this file.');
    }

    const vecPos = (buffer.length + 3) & ~3;
    const leadingPad = vecPos - buffer.length;
    const slotsPos = vecPos + 4;
    const count = nextIds.length;
    const existingById = new Map(team.members.map((member) => [member.characterId, member]));
    const shape = anyCopyable || templates[0];
    const rows = nextIds.map((id) => existingById.get(id) || shape);
    const placements = [];
    let cursor = slotsPos + count * 4;
    for (let i = 0; i < count; i++) {
      const tableBytes = readMemberSource(buffer, rows[i]).osize;
      cursor = (cursor + 3) & ~3;
      placements.push({ at: cursor, member: rows[i], tableBytes });
      cursor += tableBytes;
    }
    const total = ((cursor + 3) & ~3) - vecPos;
    const out = Buffer.concat([buffer, Buffer.alloc(leadingPad + total, 0)]);
    out.writeUInt32LE(count, vecPos);
    for (let i = 0; i < count; i++) {
      const slot = slotsPos + i * 4;
      const placement = placements[i];
      out.writeUInt32LE(placement.at - slot, slot);
      const source = readMemberSource(buffer, placement.member);
      source.bytes.copy(out, placement.at);
      out.writeInt32LE(placement.at - placement.member.vtable, placement.at);
      out.writeUInt16LE(nextIds[i] & 0xffff, placement.at + (source.idAt - placement.member.tableOffset));
    }
    const detailResolved = L.tableAt(buffer, team.detailOffset);
    const memberField = L.fieldByIndex(detailResolved, 2);
    if (!memberField || memberField.size < 4) throw new Error('The detail record has no member pointer field.');
    out.writeUInt32LE(vecPos - memberField.at, memberField.at);
    return { buffer: out, vecPos, detailFieldAt: memberField.at, memberField };
  }

  function validateMemberChange(before, after, teamId, expectedMembers, built) {
    const beforeModel = readTable(before);
    const afterModel = readTable(after);
    if (after.length <= before.length) throw new Error('Member validation failed: the output did not grow.');
    if (after.subarray(0, built.detailFieldAt).compare(before.subarray(0, built.detailFieldAt)) !== 0) {
      throw new Error('Member validation failed: bytes before the member pointer changed.');
    }
    if (after.subarray(built.detailFieldAt + 4, before.length).compare(before.subarray(built.detailFieldAt + 4)) !== 0) {
      throw new Error('Member validation failed: bytes outside the member pointer field changed.');
    }
    for (const row of beforeModel.teams) {
      const match = afterModel.teams[row.index];
      if (!match) throw new Error(`Member validation failed: row ${row.index} disappeared.`);
      if (row.teamId === null) continue; // covered byte-for-byte by the prefix check above
      if (match.teamId !== row.teamId) {
        throw new Error(`Member validation failed: row ${row.index} now reports team ${match.teamId}.`);
      }
      if (row.teamId === teamId) continue;
      if (JSON.stringify(match.membersText) !== JSON.stringify(row.membersText)) {
        throw new Error(`Member validation failed: team ${row.teamId} members changed.`);
      }
      if (match.detailOffset !== row.detailOffset) throw new Error(`Member validation failed: team ${row.teamId} detail moved.`);
    }
    const target = findTeam(afterModel, teamId);
    if (JSON.stringify(target.membersText) !== JSON.stringify(expectedMembers)) {
      throw new Error(`Member validation failed: expected ${JSON.stringify(expectedMembers)}, read ${JSON.stringify(target.membersText)}.`);
    }
    const beforeTeam = findTeam(beforeModel, teamId);
    const beforeById = new Map(beforeTeam.members.map((member) => [member.characterId, member]));
    for (let index = 0; index < expectedMembers.length; index++) {
      const survivor = beforeById.get(expectedMembers[index]);
      if (!survivor) continue; // this is the newly added member
      const copy = target.members[index];
      if (!copy || copy.tableBytes !== survivor.tableBytes) {
        throw new Error(`Member validation failed: member ${expectedMembers[index]} changed shape.`);
      }
      if (before.subarray(survivor.tableOffset + 4, survivor.tableOffset + survivor.tableBytes)
        .compare(after.subarray(copy.tableOffset + 4, copy.tableOffset + copy.tableBytes)) !== 0) {
        throw new Error(`Member validation failed: member ${expectedMembers[index]} lost its original flag/data bytes.`);
      }
    }
    const vectorPos = after.readUInt32LE(built.detailFieldAt) + built.detailFieldAt;
    if (vectorPos !== built.vecPos) throw new Error('Member validation failed: the member pointer does not resolve to the rebuilt vector.');
    if (after.readUInt32LE(vectorPos) !== expectedMembers.length) {
      throw new Error('Member validation failed: the rebuilt member vector count is wrong.');
    }
    for (let index = 0; index < expectedMembers.length; index++) {
      const slot = vectorPos + 4 + index * 4;
      const relative = after.readUInt32LE(slot);
      if (!relative) throw new Error(`Member validation failed: slot ${index} is empty.`);
      const tablePos = slot + relative;
      const table = lib().tableAt(after, tablePos);
      if (!table) throw new Error(`Member validation failed: slot ${index} does not point at a table.`);
      const idField = lib().fieldByIndex(table, 0);
      if (!idField || after.readUInt16LE(idField.at) !== expectedMembers[index]) {
        throw new Error(`Member validation failed: slot ${index} id mismatch.`);
      }
    }
    return target;
  }

  function changeMembers(payload) {
    const input = payload || {};
    const tablePath = resolveTablePath(input.file);
    const teamId = Number(input.teamId);
    if (!Number.isInteger(teamId)) throw new Error('Select a team before changing members.');
    const { input: sourcePath, output } = assertOutputPath(tablePath, input.output);

    const before = fs.readFileSync(sourcePath);
    const beforeModel = readTable(before);
    const team = findTeam(beforeModel, teamId);
    if (team.sentinel) throw new Error(`Team id ${teamId} is a sentinel slot, not a real team.`);
    if (!team.membersReadable) throw new Error(`Team ${teamId} member list is unreadable: ${team.memberError}`);
    const current = team.membersText.slice();

    let next;
    if (input.add !== undefined && input.remove !== undefined) {
      throw new Error('Choose either add or remove for one member change, not both.');
    }
    if (input.add !== undefined) {
      const id = Number(input.add);
      if (!Number.isInteger(id) || id < 1 || id > MAX_TEAM_ID) throw new Error('Enter a whole-number member character id.');
      if (current.includes(id)) throw new Error(`Character id ${id} is already a member of team ${teamId}; refusing a duplicate.`);
      if (current.length >= MAX_MEMBERS_PER_TEAM) throw new Error(`Team ${teamId} already has ${MAX_MEMBERS_PER_TEAM} members.`);
      next = current.concat([id]);
    } else if (input.remove !== undefined) {
      const id = Number(input.remove);
      if (!Number.isInteger(id)) throw new Error('Enter a whole-number member character id to remove.');
      if (!current.includes(id)) throw new Error(`Character id ${id} is not a member of team ${teamId}.`);
      next = current.filter((value) => value !== id);
    } else {
      throw new Error('Choose add or remove for the member change.');
    }

    const built = buildMemberChange(before, team, next);
    validateMemberChange(before, built.buffer, teamId, next, built);
    writeNewFile(output, built.buffer);
    let written;
    try {
      written = fs.readFileSync(output);
      validateMemberChange(before, written, teamId, next, built);
      return {
        ok: true,
        file: sourcePath,
        output,
        sourceSha256: sha256(before),
        outputSha256: sha256(written),
        sourceBytes: before.length,
        outputBytes: written.length,
        teamId,
        beforeMembers: current,
        afterMembers: next,
        added: input.add !== undefined ? Number(input.add) : null,
        removed: input.remove !== undefined ? Number(input.remove) : null,
        changedFieldAt: built.detailFieldAt
      };
    } catch (error) {
      try { fs.unlinkSync(output); } catch (_removeError) { /* keep the original validation error */ }
      throw error;
    }
  }

  // --------------------------------------------------------------- rename ---
  // Team_Data.name_0 / name_1 are u32 ENG.sdb string ids. Rename writes the two
  // id words only; every other byte must stay identical. The caller supplies the
  // ENG.sdb that must contain the current and the target strings.
  function buildRename(buffer, team, name0Id, name1Id) {
    if (!team.namesReadable) throw new Error(`Team ${team.teamId} has no usable name fields: ${team.nameError}`);
    const out = Buffer.from(buffer);
    out.writeUInt32LE(name0Id >>> 0, team.name0At);
    out.writeUInt32LE(name1Id >>> 0, team.name1At);
    return { buffer: out, name0At: team.name0At, name1At: team.name1At };
  }

  function validateRename(before, after, teamId, expected, built, eng) {
    if (after.length !== before.length) throw new Error('Rename validation failed: the file length changed.');
    const first = Math.min(built.name0At, built.name1At);
    const second = Math.max(built.name0At, built.name1At);
    if (before.subarray(0, first).compare(after.subarray(0, first)) !== 0) {
      throw new Error('Rename validation failed: bytes before the name fields changed.');
    }
    if (before.subarray(first + 4, second).compare(after.subarray(first + 4, second)) !== 0) {
      throw new Error('Rename validation failed: bytes between the name fields changed.');
    }
    if (before.subarray(second + 4).compare(after.subarray(second + 4)) !== 0) {
      throw new Error('Rename validation failed: bytes outside the name fields changed.');
    }
    const beforeModel = readTable(before);
    const afterModel = readTable(after);
    if (afterModel.count !== beforeModel.count) throw new Error('Rename validation failed: the team count changed.');
    const beforeRows = summarize(beforeModel);
    const afterRows = summarize(afterModel);
    if (afterRows.length !== beforeRows.length) throw new Error('Rename validation failed: the row count changed.');
    for (const row of beforeRows) {
      const match = afterRows[row.index];
      if (!match || match.teamId !== row.teamId || match.detailOffset !== row.detailOffset ||
        match.detailIdWord !== row.detailIdWord || JSON.stringify(match.members) !== JSON.stringify(row.members)) {
        throw new Error(`Rename validation failed: team row ${row.index} changed.`);
      }
    }
    const target = afterModel.teams.find((team) => team.readable && team.teamId === teamId);
    if (!target) throw new Error('Rename validation failed: the renamed team is missing from the output.');
    if (target.name0 !== expected.name0Id || target.name1 !== expected.name1Id) {
      throw new Error('Rename validation failed: the output does not carry the requested name ids.');
    }
    const read0 = nameText(eng, target.name0);
    const read1 = nameText(eng, target.name1);
    if (read0 !== expected.name0Text || read1 !== expected.name1Text) {
      throw new Error('Rename validation failed: the new name ids do not resolve to the requested ENG.sdb text.');
    }
    return target;
  }

  function renameTeam(payload) {
    const input = payload || {};
    const tablePath = resolveTablePath(input.file);
    const teamId = Number(input.teamId);
    if (!Number.isInteger(teamId)) throw new Error('Select a team before renaming it.');
    const eng = readEngSdb(input.engSdb);
    const { input: sourcePath, output } = assertOutputPath(tablePath, input.output);

    const before = fs.readFileSync(sourcePath);
    const beforeModel = readTable(before);
    const team = findUniqueTeam(beforeModel, teamId, 'rename');
    assertOperableTeam(team, teamId, 'rename');
    if (input.expectedTeamId !== undefined && Number(input.expectedTeamId) !== teamId) {
      throw new Error(`Rename refused: expected team id ${input.expectedTeamId} but the selected row is team ${teamId}.`);
    }
    if (input.expectedRowIndex !== undefined && Number(input.expectedRowIndex) !== team.index) {
      throw new Error(`Rename refused: expected row ${Number(input.expectedRowIndex) + 1} but team ${teamId} is row ${team.index + 1}.`);
    }
    if (!team.namesReadable) throw new Error(`Team ${teamId} has no usable name fields: ${team.nameError}`);
    const beforeName0Text = nameText(eng, team.name0);
    const beforeName1Text = nameText(eng, team.name1);
    if (beforeName0Text === null) {
      throw new Error(`Team ${teamId} name_0 id ${team.name0} is not in ${eng.file}; refusing to rename a team whose current name cannot be proven.`);
    }
    if (beforeName1Text === null) {
      throw new Error(`Team ${teamId} name_1 id ${team.name1} is not in ${eng.file}; refusing to rename a team whose current name cannot be proven.`);
    }
    if (input.expectedName0 !== undefined && Number(input.expectedName0) !== team.name0) {
      throw new Error(`Rename refused: expected name_0 id ${input.expectedName0} but the team has ${team.name0}. The table changed since it was inspected.`);
    }
    if (input.expectedName1 !== undefined && Number(input.expectedName1) !== team.name1) {
      throw new Error(`Rename refused: expected name_1 id ${input.expectedName1} but the team has ${team.name1}. The table changed since it was inspected.`);
    }

    const target = resolveNameTarget(eng, input);
    const sharedWith = beforeModel.teams
      .filter((row) => row.readable && !row.sentinel && row.index !== team.index && nameText(eng, row.name0) === target.text)
      .map((row) => row.teamId);
    let name1Target = target;
    if (input.name1Id !== undefined && input.name1Id !== null && String(input.name1Id).trim() !== '') {
      const id = Number(input.name1Id);
      if (!Number.isInteger(id) || id < 0 || id > 0xffffffff) throw new Error('Enter a whole-number ENG.sdb name id for name_1.');
      const text = eng.textOf(id);
      if (text === null) throw new Error(`ENG.sdb id ${id} does not exist in ${eng.file}; refusing to point name_1 at a missing string.`);
      name1Target = { nameId: id >>> 0, text, matchedIds: [id >>> 0] };
    }
    if (target.text === beforeName0Text) {
      throw new Error(`Team ${teamId} already uses the name "${target.text}"; nothing to change.`);
    }

    const expected = {
      name0Id: target.nameId,
      name1Id: name1Target.nameId,
      name0Text: target.text,
      name1Text: name1Target.text
    };
    const built = buildRename(before, team, expected.name0Id, expected.name1Id);
    validateRename(before, built.buffer, teamId, expected, built, eng);

    let wrote = false;
    try {
      writeNewFile(output, built.buffer);
      wrote = true;
      const written = fs.readFileSync(output);
      validateRename(before, written, teamId, expected, built, eng);
      return {
        ok: true,
        file: sourcePath,
        output,
        sourceSha256: sha256(before),
        outputSha256: sha256(written),
        sourceBytes: before.length,
        outputBytes: written.length,
        teamId,
        rowIndex: team.index,
        beforeName0: team.name0,
        beforeName1: team.name1,
        beforeName0Text,
        beforeName1Text,
        nameId: expected.name0Id,
        nameText: expected.name0Text,
        name1Id: expected.name1Id,
        name1Text: expected.name1Text,
        matchedNameIds: target.matchedIds,
        sharedNameTeamIds: sharedWith,
        changedFieldsAt: [built.name0At, built.name1At],
        engSdb: eng.file,
        engSdbEncoding: eng.encoding,
        note: 'Only Team_Data.name_0 / name_1 changed. The ENG.sdb file itself was read, not written: the new name must already exist there.'
      };
    } catch (error) {
      if (wrote) {
        try { fs.unlinkSync(output); } catch (_removeError) { /* keep the original validation error */ }
      }
      throw error;
    }
  }

  // --------------------------------------------------------------- delete ---
  // Remove one top-level vector slot by compacting the slot array in place.
  // No payload byte moves, so the record, detail, vtable and child-vector
  // offsets of every surviving team stay exactly where they were. Slot i after
  // the removed index moves left by 4 bytes while its target stays put, so its
  // relative offset grows by 4. The old last slot word is zeroed; the removed
  // record/detail bytes remain in the file as unreferenced data (they may be
  // shared with a clone, so they must not be erased).
  //
  // TeamData.sub_teams TagTeam ids are local to their parent team, not top-level
  // team references: team 1's sub-team id 1 resolves to "TAMA TONGA & TONGA
  // LOA", while top-level team 1 is "THE BLOODLINE". Delete therefore does not
  // gate on id collisions with embedded sub-team rows.
  function buildDelete(buffer, model, index) {
    const slotsOff = model.vectorOffset + 4;
    const out = Buffer.from(buffer);
    out.writeUInt32LE(model.count - 1, model.vectorOffset);
    for (let i = index; i < model.count - 1; i += 1) {
      const src = slotsOff + (i + 1) * 4;
      const dst = slotsOff + i * 4;
      const relative = buffer.readUInt32LE(src);
      out.writeUInt32LE(relative === 0 ? 0 : relative + 4, dst);
    }
    out.writeUInt32LE(0, slotsOff + (model.count - 1) * 4);
    return { buffer: out, removedSlotAt: slotsOff + index * 4, slotsOff };
  }

  function validateDelete(before, after, beforeModel, targetIndex, removedTeamId, built) {
    if (after.length !== before.length) throw new Error('Delete validation failed: the file length changed.');
    const afterModel = readTable(after);
    if (afterModel.count !== beforeModel.count - 1) {
      throw new Error(`Delete validation failed: count ${beforeModel.count} -> ${afterModel.count}, expected -1.`);
    }
    const vectorOffset = beforeModel.vectorOffset;
    if (before.subarray(0, vectorOffset).compare(after.subarray(0, vectorOffset)) !== 0) {
      throw new Error('Delete validation failed: the file header changed.');
    }
    if (after.readUInt32LE(vectorOffset) !== beforeModel.count - 1) {
      throw new Error('Delete validation failed: the top-level count was not decremented.');
    }
    const oldVectorEnd = vectorOffset + 4 + beforeModel.count * 4;
    if (before.subarray(oldVectorEnd).compare(after.subarray(oldVectorEnd)) !== 0) {
      throw new Error('Delete validation failed: payload bytes after the team vector changed.');
    }
    const slotsOff = vectorOffset + 4;
    for (let newIndex = 0; newIndex < afterModel.count; newIndex += 1) {
      const oldIndex = newIndex < targetIndex ? newIndex : newIndex + 1;
      const oldSlot = slotsOff + oldIndex * 4;
      const newSlot = slotsOff + newIndex * 4;
      const oldRel = before.readUInt32LE(oldSlot);
      const newRel = after.readUInt32LE(newSlot);
      const oldTarget = oldRel ? oldSlot + oldRel : null;
      const newTarget = newRel ? newSlot + newRel : null;
      if (oldTarget !== newTarget) {
        throw new Error(`Delete validation failed: vector slot ${newIndex} no longer resolves to its original record.`);
      }
    }
    const beforeRows = summarize(beforeModel);
    const afterRows = summarize(afterModel);
    if (afterRows.length !== beforeRows.length - 1) throw new Error('Delete validation failed: the row count did not drop by one.');
    for (let newIndex = 0; newIndex < afterRows.length; newIndex += 1) {
      const oldRow = beforeRows[newIndex < targetIndex ? newIndex : newIndex + 1];
      const newRow = afterRows[newIndex];
      if (oldRow.teamId !== newRow.teamId || oldRow.detailIdWord !== newRow.detailIdWord ||
        oldRow.detailOffset !== newRow.detailOffset || JSON.stringify(oldRow.members) !== JSON.stringify(newRow.members)) {
        throw new Error(`Delete validation failed: surviving row ${newIndex} changed (was row ${oldRow.index}).`);
      }
    }
    if (afterRows.some((row) => row.teamId === removedTeamId)) {
      throw new Error(`Delete validation failed: team ${removedTeamId} is still present in the output.`);
    }
    const removedRecordOffset = beforeModel.teams[targetIndex].recordOffset;
    for (let newIndex = 0; newIndex < afterModel.count; newIndex += 1) {
      const slot = slotsOff + newIndex * 4;
      const relative = after.readUInt32LE(slot);
      if (relative && slot + relative === removedRecordOffset) {
        throw new Error('Delete validation failed: a remaining slot still points at the removed record.');
      }
    }
    if (built.removedSlotAt !== slotsOff + targetIndex * 4) {
      throw new Error('Delete validation failed: internal slot address mismatch.');
    }
    return afterModel;
  }

  function deleteTeam(payload) {
    const input = payload || {};
    const tablePath = resolveTablePath(input.file);
    const teamId = Number(input.teamId);
    if (!Number.isInteger(teamId)) throw new Error('Select a team before deleting it.');
    const { input: sourcePath, output } = assertOutputPath(tablePath, input.output);

    const before = fs.readFileSync(sourcePath);
    const beforeModel = readTable(before);
    const team = findUniqueTeam(beforeModel, teamId, 'delete');
    assertOperableTeam(team, teamId, 'delete');
    if (input.expectedTeamId !== undefined && Number(input.expectedTeamId) !== teamId) {
      throw new Error(`Delete refused: expected team id ${input.expectedTeamId} but the table has team ${teamId} at the selected row.`);
    }
    if (input.expectedRowIndex !== undefined && Number(input.expectedRowIndex) !== team.index) {
      throw new Error(`Delete refused: expected row ${Number(input.expectedRowIndex) + 1} but team ${teamId} is row ${team.index + 1}.`);
    }
    const L = lib();
    const vector = L.readVector(before, beforeModel.vectorOffset);
    const aliases = vector.tables.filter((target) => target === team.recordOffset).length;
    if (aliases !== 1) {
      throw new Error(`Delete refused: row ${team.index + 1} shares its record with ${aliases - 1} other slot(s); deleting one slot would not remove the team.`);
    }

    const built = buildDelete(before, beforeModel, team.index);
    validateDelete(before, built.buffer, beforeModel, team.index, teamId, built);

    let wrote = false;
    try {
      writeNewFile(output, built.buffer);
      wrote = true;
      const written = fs.readFileSync(output);
      validateDelete(before, written, beforeModel, team.index, teamId, built);
      return {
        ok: true,
        file: sourcePath,
        output,
        sourceSha256: sha256(before),
        outputSha256: sha256(written),
        sourceBytes: before.length,
        outputBytes: written.length,
        teamId,
        removedRow: team.index,
        removedMembers: team.membersText,
        beforeCount: beforeModel.count,
        afterCount: beforeModel.count - 1,
        removedSlotAt: built.removedSlotAt,
        note: 'One top-level vector slot was removed in place. Every surviving team keeps its id, member list and payload offset. ENG.sdb strings and other assets that reference this team id were not modified.'
      };
    } catch (error) {
      if (wrote) {
        try { fs.unlinkSync(output); } catch (_removeError) { /* keep the original validation error */ }
      }
      throw error;
    }
  }

  let jsfbEditorCache = null;
  function jsfbEditor() {
    if (!jsfbEditorCache) {
      jsfbEditorCache = createJsfbEditorService({
        appRoot,
        bundledToolPath: bundledToolPath || (() => '')
      });
    }
    return jsfbEditorCache;
  }

  const STABLE_FILES = {
    announce: 'Stable/StableAnnounceStrings.jsfb',
    entrance: 'Cutscene/ListData/StableEntranceListData.jsfb'
  };

  function stableRoot(root) {
    if (!root) throw new Error('Choose the folder that contains Stable/StableAnnounceStrings.jsfb.');
    const resolved = path.resolve(String(root));
    if (!fs.existsSync(resolved)) throw new Error('Stable folder does not exist: ' + resolved);
    const stat = fs.lstatSync(resolved);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Choose a real folder, not a file or link: ' + resolved);
    return resolved;
  }

  function inspectStableTables(payload) {
    const root = stableRoot(payload && payload.root);
    const fieldCache = new Map();
    const result = { ok: true, root, tables: {} };
    for (const [key, rel] of Object.entries(STABLE_FILES)) {
      const file = path.join(root, ...rel.split('/'));
      if (!fs.existsSync(file)) {
        result.tables[key] = { file: rel, present: false, count: 0, rows: [] };
        continue;
      }
      const targets = jsfbEditor().listDuplicateTargets(file);
      const vector = targets.vectors.reduce((best, item) => (!best || item.count > best.count ? item : best), null);
      if (!fieldCache.has(file)) {
        const grouped = new Map();
        for (const field of jsfbEditor().listFields(file).fields) {
          if (!grouped.has(field.table)) grouped.set(field.table, []);
          grouped.get(field.table).push({ field: field.field, size: field.width, value: field.value });
        }
        fieldCache.set(file, grouped);
      }
      const grouped = fieldCache.get(file);
      const rows = (vector ? vector.records : []).map((record) => ({
        index: record.index,
        table: record.offset,
        fields: record.offset == null ? [] : (grouped.get(record.offset) || [])
      }));
      result.tables[key] = { file: rel, present: true, bytes: fs.statSync(file).size, count: vector ? vector.count : rows.length, vectorOffset: vector ? vector.vectorOffset : null, rows };
    }
    return result;
  }

  function writeStableField(payload) {
    const input = payload || {};
    const root = stableRoot(input.root);
    const tableFile = String(input.tableFile || '').replace(/\\/g, '/');
    if (!Object.values(STABLE_FILES).includes(tableFile)) throw new Error('Choose StableAnnounceStrings or StableEntranceListData.');
    if (!Number.isInteger(input.table) || !Number.isInteger(input.field)) throw new Error('A field edit needs the table offset and field id.');
    if (input.float === undefined && input.value === undefined && input.hash === undefined) throw new Error('Enter a new value for the field.');
    const hasSub = input.sub !== undefined && input.sub !== null && input.sub !== '';
    const sub = hasSub ? Number(input.sub) : undefined;
    if (hasSub && (!Number.isInteger(sub) || sub < 0)) throw new Error('A slot number must be a whole number, 0 or greater.');
    const source = path.join(root, ...tableFile.split('/'));
    if (!fs.existsSync(source)) throw new Error('That stable table is not present: ' + tableFile);
    const output = path.resolve(String(input.output || ''));
    if (!input.output) throw new Error('Choose where to save the edited copy.');
    if (output === source) throw new Error('Choose a different output file; the source table is never overwritten.');
    if (fs.existsSync(output)) throw new Error('Refusing to overwrite an existing output file.');
    const before = sha256(fs.readFileSync(source));
    const beforeBytes = fs.statSync(source).size;
    const patch = { table: input.table, field: input.field };
    if (sub !== undefined) patch.sub = sub;
    if (input.hash !== undefined) patch.hash = String(input.hash).trim();
    else if (input.float !== undefined) patch.float = Number(input.float);
    else patch.value = Number(input.value);
    const result = jsfbEditor().writeFields(source, output, [patch]);
    const listed = jsfbEditor().listFields(output).fields.find((row) => row.table === input.table && row.field === input.field) || null;
    let readBack = listed;
    if (listed && sub !== undefined) {
      const slot = (listed.slots || []).find((entry) => entry.sub === sub) || null;
      readBack = slot ? { ...listed, sub, value: slot.value, f32: slot.f32, hex: slot.hex } : null;
    }
    const touched = (result.touched && result.touched[0]) || null;
    let readBackMatches = false;
    if (readBack) {
      if (patch.hash !== undefined) readBackMatches = Boolean(touched && readBack.u64le && String(touched.to).toLowerCase() === String(readBack.u64le).toLowerCase());
      else if (patch.float !== undefined) readBackMatches = Math.fround(readBack.f32) === Math.fround(patch.float);
      else readBackMatches = readBack.value === (Number(patch.value) >>> 0);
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
      originalUnchanged: before === sha256(fs.readFileSync(source)),
      readBack,
      readBackMatches
    };
  }

  function duplicateStableRow(payload) {
    const input = payload || {};
    const root = stableRoot(input.root);
    const tableFile = String(input.tableFile || '').replace(/\\/g, '/');
    if (!Object.values(STABLE_FILES).includes(tableFile)) throw new Error('Choose StableAnnounceStrings or StableEntranceListData.');
    if (!Number.isInteger(input.vectorOffset) || !Number.isInteger(input.recordIndex)) throw new Error('Choose a row from the table first.');
    if (!Number.isInteger(input.newId) || input.newId < 1) throw new Error('Enter a whole-number identity value.');
    const source = path.join(root, ...tableFile.split('/'));
    if (!fs.existsSync(source)) throw new Error('That stable table is not present: ' + tableFile);
    const output = path.resolve(String(input.output || ''));
    if (!input.output) throw new Error('Choose where to save the duplicated copy.');
    if (output === source) throw new Error('Choose a different output file; the source table is never overwritten.');
    if (fs.existsSync(output)) throw new Error('Refusing to overwrite an existing output file.');
    const before = sha256(fs.readFileSync(source));
    const report = jsfbEditor().duplicateRecord(source, output, {
      vectorOffset: input.vectorOffset,
      recordIndex: input.recordIndex,
      idField: 0,
      newId: input.newId
    });
    return { ok: true, tableFile, originalUnchanged: before === sha256(fs.readFileSync(source)), ...report };
  }

  return {
    resolveTablePath,
    inspect,
    inspectBuffer,
    createTeam,
    changeMembers,
    renameTeam,
    deleteTeam,
    inspectStableTables,
    writeStableField,
    duplicateStableRow
  };
}

module.exports = {
  createTeamEditorService,
  IDENTIFIER,
  MIN_NEW_TEAM_ID,
  MAX_TEAM_ID
};
