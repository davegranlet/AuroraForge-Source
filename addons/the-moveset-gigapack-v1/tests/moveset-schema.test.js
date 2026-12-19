'use strict';
// Tests for the moveset JSON validator.
//
// Layer 1 uses synthetic files, so every rule is exercised with no reference data.
// Layer 2 runs over the 216-file corpus and over the game's move table; both skip
// cleanly when the paths are absent.

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const schema = require('../src/moveset-schema');

let checks = 0;
const failures = [];
function check(name, fn) {
  checks++;
  try { fn(); } catch (error) { failures.push(`${name}: ${error.message}`); }
}

// ------------------------------------------------------------------ synthetic ---

function synth(overrides = {}) {
  const file = {};
  for (const slot of schema.MOVE_SLOTS) file[slot] = 0;
  file.Front_Light_Attack_Neutral = 40184;
  file.Signature_In_Ring_RT_X_1 = 50550;
  for (const ai of schema.AI_SLOTS) {
    file[ai.name] = Array.from({ length: ai.lengths[0] }, () => {
      const element = { priority: 2, timing: 0, repetition: 0 };
      if (ai.elementShapes[0].includes('moves')) element.moves = new Array(10).fill(357);
      return element;
    });
  }
  return { ...file, ...overrides };
}

const codes = (result) => result.issues.map((i) => i.code);

check('a well-formed synthetic file validates with no errors', () => {
  const result = schema.validate(synth());
  assert.equal(result.ok, true, JSON.stringify(result.issues.filter((i) => i.severity === 'error')));
  assert.equal(result.summary.comboIds, 0);
  assert.equal(result.summary.aiSlots, 5);
});

check('unknown slots are errors', () => {
  const result = schema.validate(synth({ Not_A_Slot: 1 }));
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('unknown-slot'));
});

check('a non-integer value is an error', () => {
  const result = schema.validate(synth({ Front_Light_Attack_Neutral: '40184' }));
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('not-an-integer'));
});

check('a negative id is an error', () => {
  const result = schema.validate(synth({ Front_Light_Attack_Neutral: -1 }));
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('negative-id'));
});

check('0 means not set and is accepted', () => {
  const result = schema.validate(synth({ Front_Light_Attack_Neutral: 0 }));
  assert.equal(result.ok, true);
  assert.equal(result.summary.unset, schema.MOVE_SLOTS.length - 1); // every move slot unset but one
});

check('an id above 0xFFFF is a warning, not an error', () => {
  const result = schema.validate(synth({ ComboChain_LSAway: 115995576 }));
  assert.equal(result.ok, true, 'the unknown id space must not fail the file');
  assert.ok(codes(result).includes('unknown-id-space'));
  assert.equal(result.summary.comboIds, 1);
});

check('an AI slot that is not an array is an error', () => {
  const result = schema.validate(synth({ MoveAI: 3 }));
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('ai-not-array'));
});

check('an AI element with the wrong shape is an error', () => {
  const file = synth();
  file.MoveAI[4] = { priority: 1 };
  const result = schema.validate(file);
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('ai-element-shape'));
});

check('an AI sequence with an out-of-range move is an error', () => {
  const file = synth();
  file.AISequences[0].moves[3] = 70000;
  const result = schema.validate(file);
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('ai-move-range'));
});

check('an AI array of an unexpected length is a warning', () => {
  const file = synth();
  file.MoveAI = file.MoveAI.slice(0, 10);
  const result = schema.validate(file);
  assert.equal(result.ok, true);
  assert.ok(codes(result).includes('ai-length'));
});

check('files without AI arrays validate, with a note', () => {
  const file = synth();
  for (const ai of schema.AI_SLOTS) delete file[ai.name];
  const result = schema.validate(file);
  assert.equal(result.ok, true);
  assert.ok(codes(result).includes('no-ai'));
});

check('missing slots are notes, not errors', () => {
  const file = synth();
  delete file.Front_Light_Attack_Neutral;
  const result = schema.validate(file);
  assert.equal(result.ok, true);
  assert.ok(codes(result).includes('missing-slot'));
});

check('not an object at all is refused', () => {
  assert.equal(schema.validate([]).ok, false);
  assert.equal(schema.validate('x').ok, false);
});

check('the schema vocabulary is the corpus union', () => {
  assert.equal(schema.MOVE_SLOTS.length, 403);
  assert.equal(schema.AI_SLOTS.length, 5);
  assert.ok(schema.MOVE_SLOTS.includes('Front_Light_Attack_Neutral'));
  assert.ok(schema.AI_SLOT_NAMES.includes('AISequences'));
});

// ------------------------------------------------------------ corpus layer ---

const ROOT = process.env.AURORA_ADDONS_INPUT
  ? path.join(process.env.AURORA_ADDONS_INPUT, 'The Moveset Gigapack V1')
  : path.join(__dirname, '__no_input__');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.toLowerCase().endsWith('.json')) out.push(full);
  }
  return out;
}

if (fs.existsSync(ROOT)) {
  const files = walk(ROOT).sort();
  const parsed = files.map((file) => JSON.parse(fs.readFileSync(file, 'utf8')));

  check('all 216 corpus files validate with no structural errors', () => {
    assert.equal(files.length, 216);
    const bad = [];
    for (let i = 0; i < files.length; i++) {
      const result = schema.validate(parsed[i]);
      if (!result.ok) bad.push(`${path.basename(files[i])}: ${result.issues.filter((x) => x.severity === 'error').map((x) => x.code).join(',')}`);
    }
    assert.deepEqual(bad, []);
  });

  check('every corpus file is a flat object of the documented slots', () => {
    const keyCounts = new Map();
    for (const data of parsed) for (const key of Object.keys(data)) keyCounts.set(key, (keyCounts.get(key) || 0) + 1);
    assert.equal(keyCounts.size, 408, '403 move slots + 5 AI slots');
    // The corpus has five coverage classes, which is the format's own versioning:
    // every file (308 keys), 205 (Unknown__17..22), 204 (WeightDetection_*),
    // 203 (the five AI arrays), 11 (Unlisted_Waiting_for_Opponent*).
    const allowed = new Set([216, 205, 204, 203, 11]);
    const classes = new Map();
    for (const [key, count] of keyCounts) {
      classes.set(count, (classes.get(count) || 0) + 1);
      assert.ok(allowed.has(count), `${key} appears in ${count} files, which the schema does not explain`);
    }
    assert.deepEqual([...classes.entries()].sort((a, b) => b[0] - a[0]),
      [[216, 308], [205, 6], [204, 87], [203, 5], [11, 2]]);
  });

  check('the ComboChain family is the only id space above 0xFFFF', () => {
    const slots = new Set();
    let filesWithBig = 0;
    for (const data of parsed) {
      let big = 0;
      for (const [key, value] of Object.entries(data)) {
        if (Number.isInteger(value) && value > schema.MAX_MOVE_ID) { slots.add(key); big++; }
      }
      if (big) filesWithBig++;
    }
    assert.deepEqual([...slots].sort(), ['ComboChain_LSAway', 'ComboChain_LSMiddle', 'ComboChain_LSTowards']);
    assert.equal(filesWithBig, 204);
  });

  check('205 of 216 files are importable by the repository importer as they stand', () => {
    const vocabulary = schema.importerVocabulary();
    assert.ok(vocabulary, 'moveset-2k26-names.json should be readable');
    let importable = 0;
    const blocked = [];
    for (let i = 0; i < files.length; i++) {
      const coverage = schema.importerCoverage(parsed[i], vocabulary);
      if (coverage.importable) importable++;
      else blocked.push({ file: path.basename(files[i]), keys: coverage.unsupportedKeys });
    }
    assert.equal(importable, 205, `importable ${importable}/216`);
    assert.equal(blocked.length, 11);
    for (const entry of blocked) {
      assert.deepEqual(entry.keys.sort(), ['Unlisted_Waiting_for_Opponent', 'Unlisted_Waiting_for_Opponent_1'],
        `${entry.file} should be blocked only by the two Unlisted slots`);
    }
  });

  const EXTRACT = process.env.AURORA_2K26_EXTRACT
    || 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root';
  const TABLE = path.join(EXTRACT, 'MoveData', 'CAMMoveData.jsfb');

  if (fs.existsSync(TABLE)) {
    const moveIds = schema.buildMoveIdSet(fs.readFileSync(TABLE));

    check('at least 97% of the distinct move ids exist in the game move table', () => {
      const distinct = new Set();
      for (const data of parsed) for (const value of Object.values(data)) {
        if (Number.isInteger(value) && value > 0 && value <= schema.MAX_MOVE_ID) distinct.add(value);
      }
      let found = 0;
      for (const id of distinct) if (moveIds.has(id)) found++;
      const ratio = found / distinct.size;
      assert.ok(ratio >= 0.97, `only ${(ratio * 100).toFixed(2)}% of ${distinct.size} ids resolve`);
    });

    check('no unset or AI value is mistaken for a missing id', () => {
      const issues = schema.checkReferences(parsed[0], moveIds);
      assert.ok(issues.every((i) => i.code === 'id-not-in-table'));
    });
  } else {
    console.log(`SKIP: move table not present at ${TABLE}`);
  }
} else {
  console.log(`SKIP: corpus not present at ${ROOT}`);
}

console.log(`${checks} checks, ${failures.length} failures`);
for (const f of failures) console.log('FAIL: ' + f);
process.exit(failures.length ? 1 : 0);
