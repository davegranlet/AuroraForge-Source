'use strict';

/*
 * Aurora Forge — Universe profile inspector (READ-ONLY).
 *
 * Scope: structural inspection of a WWE 2K26 Universe profile JSON (schema v9 as
 * shipped by the Tribute Universe editor). It reports counts, per-show membership,
 * division/title usage and free-agent candidates, plus structural warnings.
 *
 * Hard guarantees:
 *   - This module opens files for reading only. It has no code path that creates,
 *     modifies or deletes anything on disk.
 *   - It never mutates the object it is given.
 *   - It refuses schema versions it does not understand instead of guessing, so a
 *     newer/older profile cannot be reported as if it were v9.
 *
 * It is NOT a writer, NOT a validator that can certify a file as game-loadable, and
 * it says nothing about game acceptance. See
 * docs/private/aug26/UNIVERSE-INSPECTOR-2026-11-12.md.
 *
 * Usage:
 *   const { inspect, inspectFile } = require('./universe-profile-inspector');
 *   const report = inspect(bufferOrPathOrObject);
 *   node universe-profile-inspector.js <file.json> [--json]
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SCHEMA_ID = 'aurora-forge-universe-profile-inspector/v1';
const SUPPORTED_SCHEMA_VERSIONS = Object.freeze([9]);

// Top-level arrays the v9 profile is expected to carry, with their redundant
// declared-count field (the shipped editor re-syncs these on save).
const ARRAY_SPEC = Object.freeze([
  ['shows', 'showCount'],
  ['titles', 'titleCount'],
  ['rivalries', 'rivalryCount'],
  ['statusEffects', 'statusEffectCount'],
  ['drafts', 'draftCount'],
  ['titleHistory', 'titleHistoryCount'],
]);

const ASSUMPTIONS = Object.freeze([
  'Membership is shows[].roster plus shows[].featured, and brandIndex is a property of a show, not of a wrestler.',
  'The profile only references wrestlers it uses; it does not enumerate the full superstar table, so the free-agent list can only contain IDs referenced somewhere in the file (rosters, featured, divisions, champions, title history, GMs, rivalry sides).',
  'sectionMask bits are not decoded here: the bit-to-section mapping is unknown, so only its presence/type is reported and it is never recomputed.',
  'titles[] is global with one champion each; "a show offers a belt" is expressed by that show\'s divisions[].beltId, so titleCount per show is the number of distinct belts in its divisions.',
  'IDs are read as JavaScript numbers. Values outside the safe integer range are flagged, because JSON.parse may already have lost precision for 64-bit IDs.',
  'Decimals are not truncated and nothing is normalised: the report describes the file exactly as provided, including stale *Count fields.',
]);

class UniverseProfileError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'UniverseProfileError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function typeName(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/*
 * Wrestler/belt IDs. 0 and negative values are the editor's "none/vacant" sentinel,
 * so they are excluded from the referenced-wrestler universe instead of being
 * reported as free agents.
 */
function asId(value) {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

function hasId(value) {
  const id = asId(value);
  return id !== null && id > 0;
}

function readSource(input) {
  if (Buffer.isBuffer(input)) {
    return {
      text: stripBom(input.toString('utf8')),
      meta: { kind: 'buffer', bytes: input.length, sha256: sha256(input) },
    };
  }
  if (input instanceof Uint8Array) {
    const buffer = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
    return {
      text: stripBom(buffer.toString('utf8')),
      meta: { kind: 'buffer', bytes: buffer.length, sha256: sha256(buffer) },
    };
  }
  if (typeof input === 'string') {
    if (/^[\[{]/.test(input.trimStart())) {
      const buffer = Buffer.from(input, 'utf8');
      return { text: stripBom(input), meta: { kind: 'json', bytes: buffer.length, sha256: sha256(buffer) } };
    }
    const resolved = path.resolve(input);
    if (!fs.existsSync(resolved)) {
      throw new UniverseProfileError(
        'INPUT_NOT_FOUND',
        `input is neither JSON text (does not start with "{") nor an existing file: ${input}`,
      );
    }
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) {
      throw new UniverseProfileError('INPUT_NOT_FILE', `expected a regular file, found a directory or device: ${resolved}`);
    }
    const buffer = fs.readFileSync(resolved);
    return {
      text: stripBom(buffer.toString('utf8')),
      meta: { kind: 'path', path: resolved, bytes: buffer.length, sha256: sha256(buffer) },
    };
  }
  if (isPlainObject(input)) {
    return { value: input, meta: { kind: 'object', bytes: null, sha256: null } };
  }
  throw new UniverseProfileError(
    'INVALID_INPUT',
    `inspect() accepts a Buffer, a JSON string, a file path or a profile object; received ${typeName(input)}`,
  );
}

function parseProfile(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new UniverseProfileError('INVALID_JSON', `profile is not valid JSON: ${error.message}`);
  }
  if (!isPlainObject(value)) {
    throw new UniverseProfileError('NOT_AN_OBJECT', `Universe profile must be a JSON object, found ${typeName(value)}`);
  }
  return value;
}

function requireSupportedVersion(value) {
  if (!('schemaVersion' in value)) {
    throw new UniverseProfileError(
      'SCHEMA_VERSION_MISSING',
      `profile has no schemaVersion field; this inspector only understands Universe profile schemaVersion ${SUPPORTED_SCHEMA_VERSIONS.join(', ')}. Refusing to analyse it.`,
    );
  }
  const version = value.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version)) {
    throw new UniverseProfileError(
      'SCHEMA_VERSION_INVALID',
      `profile schemaVersion is ${JSON.stringify(version)} (${typeName(version)}); expected the integer ${SUPPORTED_SCHEMA_VERSIONS.join(', ')}. Refusing to analyse it.`,
    );
  }
  if (!SUPPORTED_SCHEMA_VERSIONS.includes(version)) {
    throw new UniverseProfileError(
      'UNSUPPORTED_SCHEMA_VERSION',
      `Unsupported Universe profile schemaVersion ${version}; this inspector supports ${SUPPORTED_SCHEMA_VERSIONS.join(', ')} only. Refusing to analyse a profile whose schema it does not understand.`,
      { schemaVersion: version, supported: SUPPORTED_SCHEMA_VERSIONS.slice() },
    );
  }
  return version;
}

function collectIds(container, referenced, label) {
  for (const raw of container) {
    if (!hasId(raw)) continue;
    const id = asId(raw);
    if (!referenced.has(id)) referenced.set(id, new Set());
    referenced.get(id).add(label);
  }
}

function analyze(value, meta) {
  const warnings = [];
  const warn = (code, at, message) => warnings.push({ code, at, message });

  // ---- top-level arrays and declared counts -------------------------------
  const arrays = {};
  for (const [key] of ARRAY_SPEC) {
    const item = value[key];
    if (item === undefined) {
      warn('MISSING_ARRAY', key, `top-level "${key}" is missing; the v9 schema expects an array`);
      arrays[key] = [];
    } else if (!Array.isArray(item)) {
      warn('NOT_ARRAY', key, `top-level "${key}" must be an array, found ${typeName(item)}`);
      arrays[key] = [];
    } else {
      arrays[key] = item;
    }
  }

  const declaredCounts = {};
  const countMismatches = [];
  for (const [key, countKey] of ARRAY_SPEC) {
    const declared = value[countKey];
    if (declared === undefined) {
      declaredCounts[countKey] = null;
      warn('COUNT_FIELD_ABSENT', countKey, `declared count "${countKey}" is missing for "${key}"`);
      continue;
    }
    declaredCounts[countKey] = declared;
    if (typeof declared !== 'number' || !Number.isInteger(declared)) {
      warn('COUNT_FIELD_INVALID', countKey, `declared count "${countKey}" must be an integer, found ${typeName(declared)}`);
      continue;
    }
    if (declared !== arrays[key].length) {
      countMismatches.push({ field: countKey, declared, actual: arrays[key].length });
      warn(
        'COUNT_MISMATCH',
        countKey,
        `declared ${countKey}=${declared} but ${key}.length=${arrays[key].length}; the shipped editor re-syncs this on save`,
      );
    }
  }

  const sectionMask = value.sectionMask === undefined ? null : value.sectionMask;
  if (sectionMask !== null && (typeof sectionMask !== 'number' || !Number.isInteger(sectionMask))) {
    warn('SECTION_MASK_INVALID', 'sectionMask', `sectionMask must be an integer bit field, found ${typeName(sectionMask)}`);
  }

  // ---- shows -------------------------------------------------------------
  const referenced = new Map(); // wrestlerId -> Set(label)
  const assigned = new Set(); // roster + featured union
  const rosterUnion = new Set();
  const unsafeIds = new Set();
  const trackId = (id) => {
    if (!Number.isSafeInteger(id) && !unsafeIds.has(id)) {
      unsafeIds.add(id);
      warn('UNSAFE_INTEGER_ID', 'ids', `ID ${id} is outside the safe integer range; precision may already be lost at JSON.parse`);
    }
  };

  const shows = [];
  const membershipById = new Map(); // wrestlerId -> show labels
  const duplicateWithinShow = [];

  arrays.shows.forEach((show, index) => {
    const at = `shows[${index}]`;
    if (!isPlainObject(show)) {
      warn('SHOW_NOT_OBJECT', at, `show entry must be an object, found ${typeName(show)}`);
      shows.push({ index, valid: false, showName: null, brandIndex: null });
      return;
    }

    const showName = typeof show.showName === 'string' && show.showName.trim() !== '' ? show.showName : null;
    if (showName === null) warn('SHOW_NAME_MISSING', at, 'showName is missing or empty');
    const label = showName === null ? `shows[${index}]` : showName;

    let brandIndex = null;
    if (show.brandIndex === undefined) {
      warn('BRAND_INDEX_MISSING', `${at}.brandIndex`, `show "${label}" has no brandIndex`);
    } else if (typeof show.brandIndex !== 'number' || !Number.isInteger(show.brandIndex) || show.brandIndex < 0) {
      warn('BRAND_INDEX_INVALID', `${at}.brandIndex`, `brandIndex must be a non-negative integer, found ${JSON.stringify(show.brandIndex)}`);
    } else {
      brandIndex = show.brandIndex;
    }

    // roster
    const rosterIds = [];
    if (show.roster === undefined) {
      warn('ROSTER_MISSING', `${at}.roster`, `show "${label}" has no roster array`);
    } else if (!Array.isArray(show.roster)) {
      warn('ROSTER_NOT_ARRAY', `${at}.roster`, `roster must be an array, found ${typeName(show.roster)}`);
    } else {
      const seen = new Set();
      for (const raw of show.roster) {
        const id = asId(raw);
        if (id === null) {
          warn('ROSTER_ENTRY_INVALID', `${at}.roster`, `roster entry ${JSON.stringify(raw)} is not an integer ID`);
          continue;
        }
        trackId(id);
        if (seen.has(id)) {
          duplicateWithinShow.push({ show: label, wrestlerId: id });
          warn('ROSTER_DUPLICATE', `${at}.roster`, `wrestler ${id} appears more than once in "${label}"`);
        }
        seen.add(id);
        rosterIds.push(id);
        rosterUnion.add(id);
        assigned.add(id);
        if (!membershipById.has(id)) membershipById.set(id, []);
        if (!membershipById.get(id).includes(label)) membershipById.get(id).push(label);
        if (!referenced.has(id)) referenced.set(id, new Set());
        referenced.get(id).add('roster');
      }
    }
    const rosterSet = new Set(rosterIds);
    if (show.roster !== undefined && Array.isArray(show.roster) && show.rosterCount !== undefined) {
      if (typeof show.rosterCount !== 'number' || show.rosterCount !== rosterIds.length) {
        warn(
          'ROSTER_COUNT_MISMATCH',
          `${at}.rosterCount`,
          `declared rosterCount=${JSON.stringify(show.rosterCount)} but roster has ${rosterIds.length} usable entries`,
        );
      }
    }
    if (show.roster !== undefined && Array.isArray(show.roster) && rosterIds.length === 0) {
      warn('ROSTER_EMPTY', `${at}.roster`, `show "${label}" has an empty roster`);
    }

    // featured
    const featuredIds = [];
    if (show.featured !== undefined && !Array.isArray(show.featured)) {
      warn('FEATURED_NOT_ARRAY', `${at}.featured`, `featured must be an array, found ${typeName(show.featured)}`);
    } else if (Array.isArray(show.featured)) {
      for (const raw of show.featured) {
        const id = asId(raw);
        if (id === null) {
          warn('FEATURED_ENTRY_INVALID', `${at}.featured`, `featured entry ${JSON.stringify(raw)} is not an integer ID`);
          continue;
        }
        trackId(id);
        featuredIds.push(id);
        assigned.add(id);
        if (!referenced.has(id)) referenced.set(id, new Set());
        referenced.get(id).add('featured');
        if (!rosterSet.has(id)) {
          warn('FEATURED_NOT_IN_ROSTER', `${at}.featured`, `featured wrestler ${id} is not on "${label}" roster`);
        }
      }
      if (show.featuredCount !== undefined) {
        const declared = show.featuredCount;
        if (typeof declared !== 'number' || declared !== featuredIds.length) {
          warn(
            'FEATURED_COUNT_MISMATCH',
            `${at}.featuredCount`,
            `declared featuredCount=${JSON.stringify(declared)} but featured has ${featuredIds.length} usable entries`,
          );
        }
      }
    }

    // divisions (and the belts this show offers)
    const divisions = [];
    const beltIds = [];
    if (show.divisions !== undefined && !Array.isArray(show.divisions)) {
      warn('DIVISIONS_NOT_ARRAY', `${at}.divisions`, `divisions must be an array, found ${typeName(show.divisions)}`);
    } else if (Array.isArray(show.divisions)) {
      show.divisions.forEach((division, di) => {
        const dAt = `${at}.divisions[${di}]`;
        if (!isPlainObject(division)) {
          warn('DIVISION_NOT_OBJECT', dAt, `division entry must be an object, found ${typeName(division)}`);
          return;
        }
        const beltId = asId(division.beltId);
        if (beltId === null || beltId <= 0) {
          warn('DIVISION_BELT_ID_INVALID', dAt, `division beltId is ${JSON.stringify(division.beltId)}`);
        } else {
          trackId(beltId);
          if (!beltIds.includes(beltId)) beltIds.push(beltId);
        }
        const members = Array.isArray(division.members) ? division.members : [];
        if (division.members !== undefined && !Array.isArray(division.members)) {
          warn('DIVISION_MEMBERS_NOT_ARRAY', `${dAt}.members`, `members must be an array, found ${typeName(division.members)}`);
        }
        const memberIds = [];
        for (const raw of members) {
          const id = asId(raw);
          if (id === null) {
            warn('DIVISION_MEMBER_INVALID', `${dAt}.members`, `member ${JSON.stringify(raw)} is not an integer ID`);
            continue;
          }
          trackId(id);
          memberIds.push(id);
          if (!referenced.has(id)) referenced.set(id, new Set());
          referenced.get(id).add('division');
          if (show.roster !== undefined && Array.isArray(show.roster) && !rosterSet.has(id)) {
            warn('DIVISION_MEMBER_NOT_IN_ROSTER', `${dAt}.members`, `division member ${id} is not on "${label}" roster`);
          }
        }
        if (division.memberCount !== undefined) {
          if (typeof division.memberCount !== 'number' || division.memberCount !== memberIds.length) {
            warn(
              'DIVISION_MEMBER_COUNT_MISMATCH',
              `${dAt}.memberCount`,
              `declared memberCount=${JSON.stringify(division.memberCount)} but members has ${memberIds.length} usable entries`,
            );
          }
        }
        divisions.push({
          index: di,
          beltId,
          memberCount: memberIds.length,
          declaredMemberCount: division.memberCount === undefined ? null : division.memberCount,
          memberIds,
        });
      });
      if (show.divisionCount !== undefined) {
        const declared = show.divisionCount;
        if (typeof declared !== 'number' || declared !== show.divisions.length) {
          warn(
            'DIVISION_COUNT_MISMATCH',
            `${at}.divisionCount`,
            `declared divisionCount=${JSON.stringify(declared)} but divisions has ${show.divisions.length} entries`,
          );
        }
      }
    }

    const gmWrestlerId = asId(show.gmWrestlerId);
    if (hasId(show.gmWrestlerId)) {
      trackId(gmWrestlerId);
      if (!referenced.has(gmWrestlerId)) referenced.set(gmWrestlerId, new Set());
      referenced.get(gmWrestlerId).add('gm');
    }

    shows.push({
      index,
      valid: true,
      showName,
      brandIndex,
      rosterCount: rosterIds.length,
      rosterDeclaredCount: show.rosterCount === undefined ? null : show.rosterCount,
      featuredCount: featuredIds.length,
      featuredDeclaredCount: show.featuredCount === undefined ? null : show.featuredCount,
      divisionCount: divisions.length,
      divisionDeclaredCount: show.divisionCount === undefined ? null : show.divisionCount,
      titleCount: beltIds.length,
      titleBeltIds: beltIds,
      divisions,
      gmWrestlerId: gmWrestlerId === null ? null : gmWrestlerId,
      numMatches: typeof show.numMatches === 'number' ? show.numMatches : null,
      rosterIds,
      featuredIds,
    });
  });

  // Duplicate brand slots: two shows sharing a brandIndex is worth reporting even
  // though multi-show wrestler assignment itself is supported.
  const brandUse = new Map();
  for (const show of shows) {
    if (!show.valid || show.brandIndex === null) continue;
    if (!brandUse.has(show.brandIndex)) brandUse.set(show.brandIndex, []);
    brandUse.get(show.brandIndex).push(show.showName === null ? `shows[${show.index}]` : show.showName);
  }
  const duplicateBrands = [];
  for (const [brandIndex, names] of [...brandUse.entries()].sort((a, b) => a[0] - b[0])) {
    if (names.length > 1) {
      duplicateBrands.push({ brandIndex, shows: names });
      warn('BRAND_INDEX_DUPLICATE', `shows.brandIndex`, `brandIndex ${brandIndex} is used by ${names.length} shows: ${names.join(', ')}`);
    }
  }

  // ---- titles ------------------------------------------------------------
  const belts = new Map(); // beltId -> title entry
  const titles = [];
  arrays.titles.forEach((title, index) => {
    const at = `titles[${index}]`;
    if (!isPlainObject(title)) {
      warn('TITLE_NOT_OBJECT', at, `title entry must be an object, found ${typeName(title)}`);
      return;
    }
    const beltId = asId(title.beltId);
    if (beltId === null || beltId <= 0) {
      warn('TITLE_BELT_ID_INVALID', at, `title beltId is ${JSON.stringify(title.beltId)}`);
    } else {
      trackId(beltId);
      if (belts.has(beltId)) {
        warn('TITLE_DUPLICATE_BELT', at, `beltId ${beltId} already appears earlier in titles[]`);
      }
    }
    const champions = [];
    for (const key of ['primaryWrestlerId', 'partnerWrestlerId']) {
      if (!hasId(title[key])) continue;
      const id = asId(title[key]);
      trackId(id);
      champions.push(id);
      if (!referenced.has(id)) referenced.set(id, new Set());
      referenced.get(id).add('title');
    }
    const displayName = typeof title.displayName === 'string' && title.displayName.trim() !== '' ? title.displayName : null;
    if (displayName === null) warn('TITLE_DISPLAY_NAME_MISSING', at, 'displayName is missing or empty');
    const entry = {
      index,
      beltId,
      displayName,
      primaryWrestlerId: asId(title.primaryWrestlerId),
      partnerWrestlerId: asId(title.partnerWrestlerId),
      offeredBy: [],
    };
    titles.push(entry);
    if (beltId !== null && beltId > 0 && !belts.has(beltId)) belts.set(beltId, entry);
  });

  // Which shows offer each belt (via divisions), i.e. the "shared title" case.
  const sharedTitles = [];
  for (const show of shows) {
    if (!show.valid) continue;
    for (const beltId of show.titleBeltIds) {
      const entry = belts.get(beltId);
      if (!entry) {
        warn(
          'SHOW_BELT_NOT_IN_TITLES',
          `shows[${show.index}].divisions`,
          `show "${show.showName === null ? `shows[${show.index}]` : show.showName}" offers belt ${beltId}, which is absent from titles[]`,
        );
        continue;
      }
      entry.offeredBy.push(show.showName === null ? `shows[${show.index}]` : show.showName);
    }
  }
  for (const entry of titles) {
    if (entry.offeredBy.length > 1) {
      sharedTitles.push({ beltId: entry.beltId, displayName: entry.displayName, shows: entry.offeredBy.slice() });
      warn(
        'SHARED_TITLE',
        `titles[${entry.index}]`,
        `belt ${entry.beltId} is offered by ${entry.offeredBy.length} shows: ${entry.offeredBy.join(', ')} (supported state; dual-listed belts have reported side effects)`,
      );
    }
  }

  // ---- title history -----------------------------------------------------
  let titleHistoryRows = 0;
  arrays.titleHistory.forEach((row, index) => {
    const at = `titleHistory[${index}]`;
    if (!isPlainObject(row)) {
      warn('TITLE_HISTORY_NOT_OBJECT', at, `titleHistory entry must be an object, found ${typeName(row)}`);
      return;
    }
    titleHistoryRows += 1;
    const wrestlerId = asId(row.wrestlerId);
    if (wrestlerId === null || wrestlerId <= 0) {
      warn('TITLE_HISTORY_WRESTLER_INVALID', at, `wrestlerId is ${JSON.stringify(row.wrestlerId)}`);
    } else {
      trackId(wrestlerId);
      if (!referenced.has(wrestlerId)) referenced.set(wrestlerId, new Set());
      referenced.get(wrestlerId).add('titleHistory');
    }
    const beltId = asId(row.beltId);
    if (beltId === null || beltId <= 0) {
      warn('TITLE_HISTORY_BELT_INVALID', at, `beltId is ${JSON.stringify(row.beltId)}`);
    } else if (!belts.has(beltId)) {
      warn('TITLE_HISTORY_BELT_UNKNOWN', at, `beltId ${beltId} is absent from titles[]`);
    }
    for (const key of ['timesEarned', 'daysHeld']) {
      const raw = row[key];
      if (raw !== undefined && (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0)) {
        warn('TITLE_HISTORY_COUNTER_INVALID', `${at}.${key}`, `${key} must be a non-negative number, found ${JSON.stringify(raw)}`);
      }
    }
  });

  // ---- rivalries and drafts (referenced IDs / free-agent picks) ----------
  arrays.rivalries.forEach((rivalry, index) => {
    const at = `rivalries[${index}]`;
    if (!isPlainObject(rivalry)) {
      warn('RIVALRY_NOT_OBJECT', at, `rivalry entry must be an object, found ${typeName(rivalry)}`);
      return;
    }
    for (const key of ['side0', 'side1', 'headerIds']) {
      const side = rivalry[key];
      if (side === undefined) continue;
      if (!Array.isArray(side)) {
        warn('RIVALRY_SIDE_NOT_ARRAY', `${at}.${key}`, `${key} must be an array, found ${typeName(side)}`);
        continue;
      }
      // Rivalry side arrays are treated as candidate wrestler IDs: if they are
      // not wrestler IDs they can only add a candidate to the free-agent list,
      // never remove one.
      collectIds(side, referenced, `rivalry.${key}`);
    }
  });

  const drafts = [];
  arrays.drafts.forEach((draft, index) => {
    const at = `drafts[${index}]`;
    if (!isPlainObject(draft)) {
      warn('DRAFT_NOT_OBJECT', at, `draft entry must be an object, found ${typeName(draft)}`);
      return;
    }
    const freeAgentPicks = draft.freeAgentPicks === undefined ? null : draft.freeAgentPicks;
    if (freeAgentPicks !== null && (typeof freeAgentPicks !== 'number' || !Number.isInteger(freeAgentPicks) || freeAgentPicks < 0)) {
      warn('DRAFT_FREE_AGENT_PICKS_INVALID', `${at}.freeAgentPicks`, `freeAgentPicks must be a non-negative integer, found ${JSON.stringify(freeAgentPicks)}`);
    }
    drafts.push({
      index,
      name: typeof draft.name === 'string' && draft.name.trim() !== '' ? draft.name : null,
      instanceId: asId(draft.instanceId),
      freeAgentPicks,
      legendPicks: draft.legendPicks === undefined ? null : draft.legendPicks,
      participatingBrands: Array.isArray(draft.participatingBrands) ? draft.participatingBrands.slice() : [],
    });
  });

  // ---- free agents -------------------------------------------------------
  const freeAgents = [];
  for (const [wrestlerId, labels] of referenced) {
    if (assigned.has(wrestlerId)) continue;
    freeAgents.push({ wrestlerId, referencedBy: [...labels].sort() });
  }
  freeAgents.sort((a, b) => a.wrestlerId - b.wrestlerId);

  // ---- cross-show membership (informational, not a defect) ---------------
  const multiShow = [];
  for (const [wrestlerId, labels] of [...membershipById.entries()].sort((a, b) => a[0] - b[0])) {
    if (labels.length > 1) multiShow.push({ wrestlerId, shows: labels.slice() });
  }

  const rosterEntries = shows.reduce((sum, show) => sum + (show.valid ? show.rosterCount : 0), 0);
  const featuredEntries = shows.reduce((sum, show) => sum + (show.valid ? show.featuredCount : 0), 0);
  const divisionMembers = shows.reduce(
    (sum, show) => sum + (show.valid ? show.divisions.reduce((inner, division) => inner + division.memberCount, 0) : 0),
    0,
  );

  return {
    schema: SCHEMA_ID,
    readOnly: true,
    source: meta,
    schemaVersion: value.schemaVersion,
    supported: true,
    profile: {
      name: typeof value.name === 'string' ? value.name : null,
      eraYear: value.eraYear === undefined ? null : value.eraYear,
      calendarDay: value.calendarDay === undefined ? null : value.calendarDay,
      sectionMask,
      sectionMaskDecoded: false,
    },
    counts: {
      shows: arrays.shows.length,
      titles: arrays.titles.length,
      rivalries: arrays.rivalries.length,
      statusEffects: arrays.statusEffects.length,
      drafts: arrays.drafts.length,
      titleHistory: arrays.titleHistory.length,
    },
    declaredCounts,
    countMismatches,
    shows,
    titles,
    sharedTitles,
    drafts,
    totals: {
      rosterEntries,
      uniqueRosterMembers: rosterUnion.size,
      assignedWrestlers: assigned.size,
      featuredEntries,
      divisionMembers,
      belts: belts.size,
      titleHistoryRows,
      warnings: warnings.length,
    },
    membership: {
      multiShow,
      duplicateWithinShow,
      duplicateBrands,
    },
    freeAgents,
    warnings,
    assumptions: ASSUMPTIONS.slice(),
  };
}

/**
 * Inspect a Universe profile. Accepts a Buffer, a JSON string, a file path, or an
 * already-parsed object. Returns a report object; never writes and never mutates.
 *
 * @param {Buffer|Uint8Array|string|object} input
 * @returns {object} report
 * @throws {UniverseProfileError} INVALID_JSON | NOT_AN_OBJECT | SCHEMA_VERSION_MISSING
 *   | SCHEMA_VERSION_INVALID | UNSUPPORTED_SCHEMA_VERSION | INPUT_NOT_FOUND | INPUT_NOT_FILE
 */
function inspect(input) {
  const { text, value, meta } = readSource(input);
  const profile = value === undefined ? parseProfile(text) : value;
  requireSupportedVersion(profile);
  return analyze(profile, meta);
}

function inspectFile(file) {
  if (typeof file !== 'string' || file.trim() === '') {
    throw new UniverseProfileError('INVALID_INPUT', 'inspectFile() requires a file path');
  }
  return inspect(file);
}

function formatText(report) {
  const lines = [];
  const source = report.source.kind === 'path' ? report.source.path : `<${report.source.kind}>`;
  lines.push('Aurora Forge — Universe profile inspector (read-only)');
  lines.push(`Source: ${source}`);
  if (report.source.sha256) lines.push(`sha256: ${report.source.sha256}`);
  const { counts } = report;
  lines.push(
    `schemaVersion: ${report.schemaVersion}   name: ${JSON.stringify(report.profile.name)}   eraYear: ${report.profile.eraYear}   calendarDay: ${report.profile.calendarDay}`,
  );
  lines.push(
    `Counts: shows ${counts.shows} | titles ${counts.titles} | rivalries ${counts.rivalries} | drafts ${counts.drafts} | titleHistory ${counts.titleHistory} | statusEffects ${counts.statusEffects}`,
  );
  if (report.countMismatches.length > 0) {
    const parts = report.countMismatches.map((m) => `${m.field} ${m.declared}≠${m.actual}`);
    lines.push(`Declared-count mismatches: ${parts.join(', ')}`);
  }
  lines.push('');
  for (const show of report.shows) {
    if (!show.valid) {
      lines.push(`show[${show.index}] <invalid entry>`);
      continue;
    }
    lines.push(
      `show[${show.index}] ${JSON.stringify(show.showName)} brand=${show.brandIndex} roster=${show.rosterCount} featured=${show.featuredCount} divisions=${show.divisionCount} titles=${show.titleCount}`,
    );
    if (show.divisions.length > 0) {
      const divisionText = show.divisions.map((d) => `belt ${d.beltId}(${d.memberCount})`).join(', ');
      lines.push(`   divisions: ${divisionText}`);
    }
  }
  lines.push('');
  const freeIds = report.freeAgents.map((f) => f.wrestlerId);
  lines.push(`Free-agent candidates (${freeIds.length}): ${freeIds.length === 0 ? 'none' : freeIds.join(', ')}`);
  if (report.sharedTitles.length > 0) {
    const shared = report.sharedTitles.map((t) => `belt ${t.beltId} → ${t.shows.join(' + ')}`).join('; ');
    lines.push(`Shared titles (${report.sharedTitles.length}): ${shared}`);
  }
  if (report.membership.multiShow.length > 0) {
    const multi = report.membership.multiShow.map((m) => `${m.wrestlerId} (${m.shows.join(' + ')})`).join('; ');
    lines.push(`Wrestlers on more than one show (${report.membership.multiShow.length}): ${multi}`);
  }
  if (report.warnings.length > 0) {
    lines.push('');
    lines.push(`Warnings (${report.warnings.length}):`);
    for (const warning of report.warnings) {
      lines.push(`  [${warning.code}] ${warning.at}: ${warning.message}`);
    }
  } else {
    lines.push('');
    lines.push('Warnings: none');
  }
  return lines.join('\n');
}

function main(argv) {
  const args = argv.filter((arg) => arg !== '--json');
  const json = argv.includes('--json');
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    process.stdout.write(
      [
        'Aurora Forge — Universe profile inspector (read-only)',
        '',
        'Usage: node universe-profile-inspector.js <UniverseProfile_SlotNN.json> [--json]',
        '',
        'Reads only. Produces no files. Refuses any schemaVersion other than 9.',
        '',
      ].join('\n'),
    );
    return args.length === 0 ? 1 : 0;
  }
  const file = args[0];
  try {
    const report = inspectFile(file);
    process.stdout.write(`${json ? JSON.stringify(report, null, 2) : formatText(report)}\n`);
    return 0;
  } catch (error) {
    if (error instanceof UniverseProfileError) {
      process.stderr.write(`universe-profile-inspector: ${error.code}: ${error.message}\n`);
      return error.code === 'UNSUPPORTED_SCHEMA_VERSION' || error.code === 'SCHEMA_VERSION_MISSING' ? 2 : 1;
    }
    process.stderr.write(`universe-profile-inspector: ${error && error.stack ? error.stack : String(error)}\n`);
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = {
  SCHEMA_ID,
  SUPPORTED_SCHEMA_VERSIONS,
  ASSUMPTIONS,
  UniverseProfileError,
  inspect,
  inspectFile,
  analyze,
  formatText,
  main,
};
