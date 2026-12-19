'use strict';

// Roster / attire / GFX / entrance / music / team lint over plain row data.
//
// The reference tool reads Tribute's DevKit objects. Aurora's version reads
// our own tables and hands this module plain rows, so every rule is testable
// against synthetic data. The conditions and severities are the reference
// tool's (SPEC section 4); the row field names are ours.
//
// Dataset shape (all arrays optional):
//
//   roster:         [{ id, name, female? }]
//   charMap:        [{ wrestlerId, attireNum, mappedSlot, renderHash,
//                      attireMdl, attireMtls, basemodelMdl, basemodelMtls,
//                      casMdl, attireFolder, characterFolder }]
//   attires:        [{ wrestlerId, attireNum, mappedSlot, renderHash }]
//   gfx:            [{ gfxId, name, videoPath }]
//   gfxStars:       [{ ownerId, titantronGfxId, bannerGfxId, stageGfxId,
//                      apronGfxId, barricadeGfxId }]
//   profiles:       [{ wrestlerId, entranceTemplate, victoryTemplate }]
//   entranceTemplates: [{ templateId, hasMusic, musicIndexId }]
//   victoryTemplates:  [{ templateId }]   (falls back to entranceTemplates)
//   musicIds:       [id, ...]            (or a Set)
//   teams:          [{ teamId, index, name, affiliate, members: [id] }]
//   modelFolders:   [{ name, hashes: [hash, ...], sizeMb }]
//   usedModelHashes: Set | array        (char-map model hashes)
//   knownVideoHashes: Set | array        (.bk2 hashes in the bake trees)
//
// A rule whose external hash set is not supplied is skipped with a Note
// instead of guessing; silently reporting everything as broken is worse than
// saying the check could not run.

const { norm } = require('./names');

const LEVELS = { Problem: 0, Warning: 1, Note: 2 };

function finding(ruleId, level, area, item, what, extra = {}) {
  return { ruleId, level, area, item, what, fixText: '', careful: false, order: 0, ...extra };
}

function toSet(value) {
  // An empty set means "not supplied", not "nothing exists": SPEC section 7
  // item 9 requires skipping the check rather than reporting everything.
  if (value instanceof Set) return value.size === 0 ? null : value;
  if (Array.isArray(value)) return value.length === 0 ? null : new Set(value);
  return null;
}

function who(id, rosterNames) {
  return rosterNames.has(id) ? `${rosterNames.get(id)} (${id})` : `wrestler ${id}`;
}

// --- rule 1 and 2: roster names -------------------------------------------

function ruleRosterNames(dataset, rosterNames) {
  const findings = [];
  const groups = new Map();
  const blanks = [];
  for (const row of dataset.roster) {
    const name = String(row.name ?? '');
    if (name.trim() === '') {
      blanks.push(finding('roster-blank-name', 'Warning', 'Roster', `wrestler ${row.id}`, 'No roster name.'));
      continue;
    }
    const key = norm(name);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  // The reference reports duplicate-name groups before blank names.
  for (const rows of groups.values()) {
    if (rows.length < 2) continue;
    findings.push(finding('roster-duplicate-name', 'Warning', 'Roster', rows[0].name,
      `Same name on ${rows.length} slots: ${rows.map((row) => row.id).join(', ')} - hard to tell apart in menus.`));
  }
  return [...findings, ...blanks];
}

// --- rules 3 and 4: character map -----------------------------------------

function ruleCharMap(dataset, rosterIds, rosterNames) {
  const findings = [];
  dataset.charMap.forEach((row, index) => {
    if (!rosterIds.has(row.wrestlerId)) {
      findings.push(finding('char-map-missing-wrestler', 'Problem', 'Character map', `row ${index}`,
        `Map row for wrestler ${row.wrestlerId} attire ${row.attireNum}, but that wrestler isn't on the roster.`,
        {
          fixText: 'Remove the map row',
          careful: true,
          order: 100000 + index,
          identity: { index, idField: 'wrestlerId', id: row.wrestlerId },
        }));
    }
  });
  const groups = new Map();
  for (const row of dataset.charMap) {
    const key = `${row.wrestlerId}:${row.attireNum}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  for (const [key, rows] of groups) {
    if (rows.length < 2) continue;
    const [wrestlerId, attireNum] = key.split(':');
    findings.push(finding('char-map-duplicate-slot', 'Warning', 'Character map', who(Number(wrestlerId), rosterNames),
      `Attire ${attireNum} has ${rows.length} map rows - only one is used.`));
  }
  return findings;
}

// --- rules 5, 6 and 7: attires --------------------------------------------

function ruleAttires(dataset, rosterNames) {
  const findings = [];
  const mapKeys = new Set(dataset.charMap.map((row) => `${row.wrestlerId}:${row.attireNum}`));
  for (const attire of dataset.attires) {
    const label = who(attire.wrestlerId, rosterNames);
    const slotLabel = attire.attireNum + 1;
    if (attire.mappedSlot < 0) {
      findings.push(finding('attire-unmapped', 'Warning', 'Attire', label,
        `Attire ${slotLabel} in the list isn't mapped to a model (Slot: N/A) - it shows the default body.`));
    } else if (attire.mappedSlot > 0 && !mapKeys.has(`${attire.wrestlerId}:${attire.mappedSlot}`)) {
      findings.push(finding('attire-missing-map-row', 'Problem', 'Attire', label,
        `Attire ${attire.mappedSlot} has no character-map row - the game can't find its model.`));
    }
    if (attire.renderHash === 0 || attire.renderHash === '0') {
      findings.push(finding('attire-no-render', 'Note', 'Attire', label,
        `Attire ${attire.mappedSlot >= 0 ? attire.mappedSlot : 'N/A'} has no render.`));
    }
  }
  return findings;
}

// --- rule 8: model folders ------------------------------------------------

function ruleModelFolders(dataset) {
  const findings = [];
  const used = toSet(dataset.usedModelHashes);
  if (!Array.isArray(dataset.modelFolders) || dataset.modelFolders.length === 0) return findings;
  if (!used) {
    findings.push(finding('model-folder-skip', 'Note', 'Model folder', 'BakeMe_Characters',
      'No character-map model hashes were supplied, so this check was skipped.'));
    return findings;
  }
  const unmatched = dataset.modelFolders.filter((folder) =>
    !(folder.hashes || []).some((hash) => used.has(hash)));
  const total = dataset.modelFolders.length;
  if (total > 4 && unmatched.length > total / 2) {
    findings.push(finding('model-folder-bailout', 'Note', 'Model folder', 'BakeMe_Characters',
      `${unmatched.length} of ${total} folders couldn't be matched to the character maps, so this check was skipped.`));
    return findings;
  }
  for (const folder of unmatched) {
    findings.push(finding('model-folder-unused', 'Warning', 'Model folder', folder.name,
      `Nothing in the character maps uses this folder (${folder.sizeMb ?? 0} MB baked for nothing).`,
      { fixText: 'Move it to _unused_models (tick it yourself)', careful: true }));
  }
  return findings;
}

// --- rules 9, 10 and 11: GFX ----------------------------------------------

function ruleGfx(dataset, rosterIds, rosterNames) {
  const findings = [];
  const menuIds = new Set(dataset.gfx.map((row) => row.gfxId));
  const knownVideos = toSet(dataset.knownVideoHashes);
  if (dataset.gfx.some((row) => row.gfxId >= 13000) && !knownVideos) {
    findings.push(finding('gfx-video-skip', 'Note', 'GFX', 'GFX list',
      'No .bk2 hash set was supplied, so the custom-video check was skipped.'));
  }
  if (knownVideos) {
    for (const row of dataset.gfx) {
      if (row.gfxId >= 13000 && row.videoPath !== 0 && !knownVideos.has(row.videoPath)) {
        findings.push(finding('gfx-video-missing', 'Note', 'GFX', `GFX ${row.gfxId} ${row.name ?? ''}`.trim(),
          "Its video isn't in your BakeMe folders - fine if another mod (.cak) has it, otherwise it plays nothing."));
      }
    }
  }
  dataset.gfxStars.forEach((row, index) => {
    if (!rosterIds.has(Number(row.ownerId))) {
      findings.push(finding('gfx-star-missing-owner', 'Problem', 'GFX', `superstar row ${index}`,
        `GFX row for wrestler ${row.ownerId}, who isn't on the roster.`,
        {
          fixText: 'Remove the GFX row',
          careful: true,
          order: 200000 + index,
          identity: { index, idField: 'ownerId', id: Number(row.ownerId) },
        }));
      return;
    }
    const missing = [
      ['titantron', row.titantronGfxId],
      ['banner', row.bannerGfxId],
      ['stage', row.stageGfxId],
      ['apron', row.apronGfxId],
      ['barricade', row.barricadeGfxId],
    ].filter(([, id]) => id !== 0 && !menuIds.has(id))
      .map(([label, id]) => `${label} ${id}`);
    if (missing.length > 0) {
      findings.push(finding('gfx-star-missing-ids', 'Problem', 'GFX', who(Number(row.ownerId), rosterNames),
        `Uses GFX ids that aren't in the GFX list: ${missing.join(', ')}.`));
    }
  });
  return findings;
}

// --- rules 12 and 13: entrances and music ---------------------------------

function ruleEntrances(dataset, rosterById, rosterNames) {
  const findings = [];
  const entranceIds = new Set((dataset.entranceTemplates || []).map((row) => row.templateId));
  const victoryIds = new Set((dataset.victoryTemplates || dataset.entranceTemplates || []).map((row) => row.templateId));
  const musicIds = toSet(dataset.musicIds);
  const templatesById = new Map((dataset.entranceTemplates || []).map((row) => [row.templateId, row]));
  const seenTemplates = new Set();

  for (const profile of dataset.profiles) {
    const label = who(profile.wrestlerId, rosterNames);
    const female = Boolean(rosterById.get(profile.wrestlerId)?.female);
    const fallback = female ? 124 : 100;
    const badEntrance = profile.entranceTemplate !== 0 && !entranceIds.has(profile.entranceTemplate);
    const badVictory = profile.victoryTemplate !== 0 && !victoryIds.has(profile.victoryTemplate);
    if (badEntrance || badVictory) {
      const parts = [];
      if (badEntrance) parts.push(`Entrance template ${profile.entranceTemplate} doesn't exist.`);
      if (badVictory) parts.push(`Victory template ${profile.victoryTemplate} doesn't exist.`);
      findings.push(finding('entrance-template-missing', 'Problem', 'Entrance', label, parts.join(' '),
        { fixText: `Use the default (${fallback})`, identity: { idField: 'wrestlerId', id: profile.wrestlerId } }));
    }
    if (badEntrance || !seenTemplates.add(profile.entranceTemplate)) continue;
    const template = templatesById.get(profile.entranceTemplate);
    if (template && template.hasMusic && template.musicIndexId !== 0) {
      if (!musicIds) {
        findings.push(finding('music-check-skip', 'Note', 'Music', `entrance template ${profile.entranceTemplate}`,
          'No music id list was supplied, so the music check was skipped.'));
      } else if (!musicIds.has(template.musicIndexId)) {
        findings.push(finding('entrance-music-missing', 'Problem', 'Music', `entrance template ${profile.entranceTemplate}`,
          `Uses music ${template.musicIndexId}, which isn't in the music list - the entrance is silent (used by ${rosterNames.get(profile.wrestlerId) ?? profile.wrestlerId} and maybe others).`));
      }
    }
  }
  return findings;
}

// --- rules 14 and 15: teams ------------------------------------------------

function ruleTeams(dataset, rosterIds) {
  const findings = [];
  for (const team of dataset.teams) {
    const label = `${team.name === '' ? `team ${team.teamId}` : team.name}${team.affiliate ? ' (affiliate)' : ''}`;
    if (!Array.isArray(team.members) || team.members.length === 0) {
      findings.push(finding('team-no-members', 'Warning', 'Team', label, 'Has no members.'));
      continue;
    }
    const missing = team.members.filter((id) => !rosterIds.has(id));
    if (missing.length === 0) continue;
    const keep = team.members.filter((id) => rosterIds.has(id));
    findings.push(finding('team-members-missing', 'Problem', 'Team', label,
      `Members not on the roster: ${missing.join(', ')}.`,
      keep.length > 0
        ? { fixText: 'Remove them from the team', identity: { idField: 'teamId', id: team.teamId } }
        : {}));
  }
  return findings;
}

// --- runner ----------------------------------------------------------------

function runLint(dataset = {}) {
  const data = {
    roster: [],
    charMap: [],
    attires: [],
    gfx: [],
    gfxStars: [],
    profiles: [],
    entranceTemplates: [],
    musicIds: [],
    teams: [],
    modelFolders: [],
    ...dataset,
  };
  data.roster = Array.isArray(data.roster) ? data.roster : [];
  data.charMap = Array.isArray(data.charMap) ? data.charMap : [];
  data.attires = Array.isArray(data.attires) ? data.attires : [];
  data.gfx = Array.isArray(data.gfx) ? data.gfx : [];
  data.gfxStars = Array.isArray(data.gfxStars) ? data.gfxStars : [];
  data.profiles = Array.isArray(data.profiles) ? data.profiles : [];
  data.entranceTemplates = Array.isArray(data.entranceTemplates) ? data.entranceTemplates : [];
  data.teams = Array.isArray(data.teams) ? data.teams : [];
  data.modelFolders = Array.isArray(data.modelFolders) ? data.modelFolders : [];

  const rosterIds = new Set(data.roster.map((row) => row.id));
  const rosterNames = new Map(data.roster.map((row) => [row.id, String(row.name ?? '')]));
  const rosterById = new Map(data.roster.map((row) => [row.id, row]));

  const findings = [
    ...ruleRosterNames(data, rosterNames),
    ...ruleCharMap(data, rosterIds, rosterNames),
    ...ruleAttires(data, rosterNames),
    ...ruleModelFolders(data),
    ...ruleGfx(data, rosterIds, rosterNames),
    ...ruleEntrances(data, rosterById, rosterNames),
    ...ruleTeams(data, rosterIds),
  ];
  findings.sort((a, b) => {
    const levelDiff = (LEVELS[a.level] ?? 9) - (LEVELS[b.level] ?? 9);
    if (levelDiff !== 0) return levelDiff;
    if (a.area < b.area) return -1;
    if (a.area > b.area) return 1;
    return 0;
  });
  return findings;
}

// Re-read the row at its old index and compare the identity field before
// mutating. Indices are positional: a list that shifted between the check and
// the fix would otherwise delete the wrong row.
function removeGuarded(list, index, readRow, idField, label) {
  const before = list[index];
  const row = readRow(index);
  const expected = before ? before[idField] : undefined;
  const actual = row ? row[idField] : undefined;
  if (!row || actual !== expected) {
    throw new Error(`${label} changed - check again`);
  }
  return list.splice(index, 1)[0];
}

// Ticked fixes run in descending Order, each in its own try/catch. A failure
// is collected, not thrown, matching the reference batch behaviour.
function applyTickedFixes(findings, { readRow, removeRow } = {}) {
  const ticked = findings
    .filter((item) => item.ticked && item.identity)
    .sort((a, b) => b.order - a.order);
  const done = [];
  const failed = [];
  const skipped = [];
  for (const item of ticked) {
    if (!Number.isInteger(item.identity.index)) {
      // Team fixes rewrite members rather than removing a positional row.
      skipped.push({ item, reason: 'identity is not positional' });
      continue;
    }
    try {
      const row = readRow(item.identity.index);
      const actual = row ? row[item.identity.idField] : undefined;
      if (!row || actual !== item.identity.id) {
        throw new Error(`${item.area} ${item.item} changed - check again`);
      }
      removeRow(item.identity.index);
      done.push(item);
    } catch (error) {
      failed.push({ item, error: error.message });
    }
  }
  return { done, failed, skipped };
}

module.exports = {
  LEVELS,
  runLint,
  removeGuarded,
  applyTickedFixes,
};
