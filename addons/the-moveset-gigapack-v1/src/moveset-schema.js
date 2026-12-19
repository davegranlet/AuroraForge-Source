'use strict';
// Aurora Forge — moveset JSON validator.
//
// The format is a flat object: one integer per move slot (0 = not set, otherwise
// a move id) plus five fixed-length AI arrays. There is no character or team
// field anywhere in the file — identity lives in the file name and folder.
//
// Two id dialects appear in the corpus and they are validated differently:
//   * 1 .. 65535        a move id; every distinct value in the corpus except the
//                       ComboChain family resolves in the game's own move table
//   * > 65535           only ever in ComboChain_LSAway/LSMiddle/LSTowards, 3 per
//                       file in 204 of 216 files, none of them in the move table.
//                       Reported as a warning: the id space is unknown, not wrong.
//
// Nothing here invents a binary format. See SPEC.md §3 for what an importer would
// still need.

const { MOVE_SLOTS, AI_SLOTS, AI_SLOT_NAMES } = require('./slot-table');

const MAX_MOVE_ID = 0xFFFF;

const SEVERITY = { error: 'error', warning: 'warning', note: 'note' };

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

// Validates one parsed moveset object. Returns issues plus a small summary.
function validate(data, options = {}) {
  const issues = [];
  const allowUnknownSlots = options.allowUnknownSlots === true;

  if (!isPlainObject(data)) {
    issues.push({ severity: SEVERITY.error, code: 'not-an-object', message: 'the file is not a JSON object' });
    return { ok: false, issues, summary: { slots: 0, set: 0, unset: 0, aiSlots: 0 } };
  }

  const known = new Set(MOVE_SLOTS);
  const aiByName = new Map(AI_SLOTS.map((s) => [s.name, s]));
  let set = 0;
  let unset = 0;
  let aiSlots = 0;
  const comboIds = [];

  for (const [key, value] of Object.entries(data)) {
    const ai = aiByName.get(key);
    if (ai) {
      aiSlots++;
      if (!Array.isArray(value)) {
        issues.push({ severity: SEVERITY.error, code: 'ai-not-array', slot: key, message: `${key} must be an array` });
        continue;
      }
      if (!ai.lengths.includes(value.length)) {
        issues.push({
          severity: SEVERITY.warning, code: 'ai-length', slot: key,
          message: `${key} has ${value.length} entries; the corpus uses ${ai.lengths.join('/')}`
        });
      }
      const expected = ai.elementShapes[0].split(',').sort().join(',');
      value.forEach((element, index) => {
        if (!isPlainObject(element)) {
          issues.push({ severity: SEVERITY.error, code: 'ai-element', slot: key, index, message: `entry ${index} is not an object` });
          return;
        }
        const shape = Object.keys(element).sort().join(',');
        if (shape !== expected) {
          issues.push({
            severity: SEVERITY.error, code: 'ai-element-shape', slot: key, index,
            message: `entry ${index} has keys [${shape}], expected [${expected}]`
          });
        }
        for (const field of ['priority', 'timing', 'repetition']) {
          if (field in element && !Number.isInteger(element[field])) {
            issues.push({ severity: SEVERITY.error, code: 'ai-field-type', slot: key, index, message: `entry ${index}: ${field} is not an integer` });
          }
        }
        if ('moves' in element) {
          if (!Array.isArray(element.moves)) {
            issues.push({ severity: SEVERITY.error, code: 'ai-moves-type', slot: key, index, message: `entry ${index}: moves is not an array` });
          } else {
            element.moves.forEach((move, slot) => {
              if (!Number.isInteger(move) || move < 0 || move > MAX_MOVE_ID) {
                issues.push({
                  severity: SEVERITY.error, code: 'ai-move-range', slot: key, index,
                  message: `entry ${index} move ${slot} = ${move} is outside 0..${MAX_MOVE_ID}`
                });
              }
            });
          }
        }
      });
      continue;
    }

    if (!known.has(key)) {
      issues.push({
        severity: allowUnknownSlots ? SEVERITY.note : SEVERITY.error,
        code: 'unknown-slot', slot: key,
        message: `${key} is not a slot this format defines`
      });
      continue;
    }

    if (!Number.isInteger(value)) {
      issues.push({ severity: SEVERITY.error, code: 'not-an-integer', slot: key, message: `${key} must be an integer` });
      continue;
    }
    if (value === 0) { unset++; continue; }
    if (value < 0) {
      issues.push({ severity: SEVERITY.error, code: 'negative-id', slot: key, message: `${key} = ${value} is negative` });
      continue;
    }
    set++;
    if (value > MAX_MOVE_ID) {
      comboIds.push(value);
      issues.push({
        severity: SEVERITY.warning, code: 'unknown-id-space', slot: key,
        message: `${key} = ${value} is above the move-id range; the ComboChain family is the only slot that does this`
      });
    }
  }

  for (const slot of MOVE_SLOTS) {
    if (!(slot in data)) {
      issues.push({ severity: SEVERITY.note, code: 'missing-slot', slot, message: `${slot} is absent (treated as 0)` });
    }
  }
  if (aiSlots === 0) {
    issues.push({
      severity: SEVERITY.note, code: 'no-ai',
      message: 'no AI array present; 203 of the 216 corpus files carry them'
    });
  }

  const errors = issues.filter((i) => i.severity === SEVERITY.error).length;
  return {
    ok: errors === 0,
    issues,
    summary: { slots: Object.keys(data).length, set, unset, aiSlots, comboIds: comboIds.length }
  };
}

// A set of every u32 that appears in the game's move table. Membership is a
// necessary condition for a move id, not a sufficient one: the table is a flat
// buffer, so a value can occur as part of another number. Absence, on the other
// hand, is meaningful.
function buildMoveIdSet(buffer) {
  const ids = new Set();
  const limit = buffer.length - 4;
  for (let at = 0; at <= limit; at += 4) ids.add(buffer.readUInt32LE(at));
  return ids;
}

// Referential check: every move id in the file must exist in the game's table.
function checkReferences(data, moveIds) {
  const issues = [];
  for (const [key, value] of Object.entries(data)) {
    if (AI_SLOT_NAMES.includes(key) || !Number.isInteger(value) || value === 0) continue;
    if (value > MAX_MOVE_ID) continue; // unknown id space, reported structurally
    if (!moveIds.has(value)) {
      issues.push({ severity: SEVERITY.warning, code: 'id-not-in-table', slot: key, message: `${key} = ${value} is not a word in the game's move table` });
    }
  }
  return issues;
}

// Which keys the repository's existing moveset importer would reject.
// `animation/tools/moveset-json-2k26.js` accepts 401 named slots plus the five AI
// arrays; anything else throws "Unsupported moveset JSON key". That list is the
// authority for importability, so this module reuses it instead of duplicating a
// second vocabulary.
function importerVocabulary() {
  try {
    // Repo-relative: the importer's own vocabulary is the authority, so it is
    // read from its home rather than duplicated here.
    const path = require('node:path');
    const names = require(path.join(__dirname, '..', '..', '..', 'animation', 'tools', 'moveset-2k26-names.json'));
    return new Set([...names.map((n) => n.exportKey), ...AI_SLOT_NAMES]);
  } catch (error) {
    return null;
  }
}

function importerCoverage(data, vocabulary = importerVocabulary()) {
  if (!vocabulary) return { known: false, importable: null, unsupportedKeys: [] };
  const unsupportedKeys = Object.keys(data).filter((k) => !vocabulary.has(k) && k !== '_aurora');
  return { known: true, importable: unsupportedKeys.length === 0, unsupportedKeys };
}

module.exports = {
  MAX_MOVE_ID,
  SEVERITY,
  MOVE_SLOTS,
  AI_SLOTS,
  AI_SLOT_NAMES,
  validate,
  buildMoveIdSet,
  checkReferences,
  importerCoverage,
  importerVocabulary
};
