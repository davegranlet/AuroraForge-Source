'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  readCrowdLayout,
  parseCrowdLayout,
  summarizeCrowdLayout,
} = require('./arena-crowd-layout');

const FIXTURES = path.join(__dirname, 'fixtures', 'crowd');
const LIGHT_FIXTURE = path.join(FIXTURES, 'Layout_Light_00.CAA_NXT.inst');
const CHAIR_FIXTURE = path.join(FIXTURES, 'Layout_Stadium_chair.00180.inst');

// Local evidence only; absent on a machine without the v116 reference extraction.
const V116_ARENA = 'D:/forge-files/tmp-full-v116-extract-fast/Arena';
const V116_ARENA_ALT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Arena';
const CORPUS_ARENA = fs.existsSync(V116_ARENA) ? V116_ARENA : (fs.existsSync(V116_ARENA_ALT) ? V116_ARENA_ALT : null);

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function closeTo(actual, expected, tolerance, label) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} is not within ${tolerance} of ${expected}`);
}

// ---------------------------------------------------------------------------
// synthetic builders, used only for the malformed-input cases
// ---------------------------------------------------------------------------

function chunk(id, payload) {
  const head = Buffer.alloc(8);
  head.write(id, 0, 'latin1');
  head.writeUInt32LE(payload.length, 4);
  return Buffer.concat([head, payload]);
}

function textChunk(names, options = {}) {
  const encoded = names.map((name) => Buffer.from(`${name}\0`, 'latin1'));
  const offsets = [];
  let cursor = 0;
  for (const entry of encoded) {
    offsets.push(cursor);
    cursor += entry.length;
  }
  const head = Buffer.alloc(4 + offsets.length * 4);
  head.writeUInt32LE(names.length, 0);
  offsets.forEach((offset, index) => head.writeUInt32LE(offset, 4 + index * 4));
  const body = Buffer.concat([head, ...encoded]);
  if (options.padToFour === false) return chunk('TEXT', body);
  const padded = Buffer.alloc(Math.ceil(body.length / 4) * 4);
  body.copy(padded);
  if (options.padValue) padded.fill(options.padValue, body.length);
  return chunk('TEXT', padded);
}

function instChunk(records, options = {}) {
  const stride = options.stride || 48;
  const head = Buffer.alloc(4);
  head.writeUInt32LE(records.length, 0);
  const body = Buffer.alloc(records.length * stride);
  records.forEach((record, index) => {
    record.forEach((value, k) => body.writeFloatLE(value, index * stride + k * 4));
  });
  return chunk('INST', Buffer.concat([head, body]));
}

function grpChunk(entries) {
  const head = Buffer.alloc(4);
  head.writeUInt32LE(entries.length, 0);
  const body = Buffer.alloc(entries.length * 16);
  entries.forEach((entry, index) => {
    entry.forEach((word, k) => body.writeUInt32LE(word, index * 16 + k * 4));
  });
  return chunk('GRP!', Buffer.concat([head, body]));
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

function buildInst({ magic = 'INST', version = 4, names = ['A', 'B'], records = [IDENTITY, IDENTITY, IDENTITY], groups = [[0, 2, 0, 15], [2, 1, 1, 5]], order, extraChunks = [] } = {}) {
  const header = Buffer.alloc(8);
  header.write(magic, 0, 'latin1');
  header.writeUInt32LE(version, 4);
  const ids = order || ['TEXT', 'INST', 'GRP!'];
  const parts = { TEXT: () => textChunk(names), INST: () => instChunk(records), 'GRP!': () => grpChunk(groups) };
  const body = ids.map((id) => parts[id]());
  return Buffer.concat([header, ...body, ...extraChunks, chunk('END!', Buffer.alloc(0))]);
}

// ---------------------------------------------------------------------------
// committed fixtures: real files, bytes unmodified
// ---------------------------------------------------------------------------

test('reads the 276-byte single-group fixture exactly', () => {
  const layout = readCrowdLayout(LIGHT_FIXTURE);
  assert.equal(layout.version, 4);
  assert.equal(layout.bytes, 276);
  assert.equal(layout.bytes, fs.statSync(LIGHT_FIXTURE).size);
  assert.deepEqual(layout.warnings, []);
  assert.equal(layout.groups.length, 1);

  const [group] = layout.groups;
  assert.equal(group.name, 'AP_ROOT_1');
  assert.equal(group.animId, 15);
  assert.equal(group.count, 4);
  assert.equal(group.members.length, 4);
  assert.equal(group.members[0].flags, null);
  assert.equal(group.members[0].matrix.length, 12);

  const expected = [
    1.1924880638503055e-8, 8.742279078433057e-8, 1, -680.3469848632812,
    5.6862261955752634e-15, -1, 8.742279078433057e-8, -1022.7060546875,
    1, 4.6437196434348255e-15, -1.1924880638503055e-8, 178.64578247070312,
  ];
  expected.forEach((value, index) => closeTo(group.members[0].matrix[index], value, 1e-9, `matrix[${index}]`));
});

test('reads the 8-group / 87-member chair fixture exactly', () => {
  const layout = readCrowdLayout(CHAIR_FIXTURE);
  assert.equal(layout.version, 4);
  assert.deepEqual(layout.warnings, []);
  assert.equal(layout.groups.length, 8);
  assert.deepEqual(layout.groups.map((group) => group.name), [
    'AP_ROOT_1', 'AP_ROOT_2', 'AP_ROOT_3', 'AP_ROOT_4',
    'AP_ROOT_5', 'AP_ROOT_6', 'AP_ROOT_7', 'AP_ROOT_8',
  ]);
  assert.deepEqual(layout.groups.map((group) => group.count), [11, 11, 13, 10, 10, 10, 11, 11]);
  assert.deepEqual(layout.groups.map((group) => group.animId), [2, 2, 2, 2, 2, 2, 2, 2]);
  assert.equal(layout.groups.reduce((total, group) => total + group.members.length, 0), 87);

  // 3x4 row-major affine transform: rotation rows, translation in column 3.
  const first = layout.groups[0].members[0].matrix;
  closeTo(first[0], 0.1396915465593338, 1e-9, 'r00');
  closeTo(first[2], 0.990195095539093, 1e-9, 'r02');
  closeTo(first[3], 863.8323364257812, 1e-9, 'tx');
  closeTo(first[7], 30.46645164489746, 1e-9, 'ty');
  closeTo(first[11], 338.7696533203125, 1e-9, 'tz');
});

test('summarizeCrowdLayout reports totals, anim ids and rotation health', () => {
  const summary = summarizeCrowdLayout(readCrowdLayout(CHAIR_FIXTURE));
  assert.equal(summary.groups, 8);
  assert.equal(summary.members, 87);
  assert.deepEqual(summary.animIds, [{ animId: 2, groups: 8, members: 87 }]);
  assert.deepEqual(summary.matrixFloats, [{ floats: 12, members: 87 }]);
  assert.equal(summary.names.distinct, 8);
  assert.equal(summary.transform.nonFiniteMembers, 0);
  assert.ok(summary.transform.orthonormalMaxError < 1e-6, `orthonormal error ${summary.transform.orthonormalMaxError}`);
  assert.ok(summary.transform.determinantMin > 0.9999 && summary.transform.determinantMax < 1.0001);
  assert.equal(summary.translationBounds.min[1], 30.46645164489746);
  assert.deepEqual(summary.warnings, []);
});

test('reading a layout never modifies the file', () => {
  for (const file of [LIGHT_FIXTURE, CHAIR_FIXTURE]) {
    const before = sha256(file);
    const bytesBefore = fs.statSync(file).size;
    readCrowdLayout(file);
    summarizeCrowdLayout(readCrowdLayout(file));
    assert.equal(sha256(file), before, `${file} changed after reading`);
    assert.equal(fs.statSync(file).size, bytesBefore);
  }
});

// ---------------------------------------------------------------------------
// malformed input is rejected, never guessed
// ---------------------------------------------------------------------------

test('rejects a file that is not an INST container', () => {
  assert.throws(() => parseCrowdLayout(Buffer.alloc(0)), /shorter than the 8-byte INST header/);
  assert.throws(() => parseCrowdLayout(Buffer.alloc(4)), /shorter than the 8-byte INST header/);
  assert.throws(() => parseCrowdLayout(Buffer.from('NOPE\0\0\0\0', 'latin1')), /magic is "NOPE"/);
  assert.throws(() => parseCrowdLayout(buildInst({ version: 5 })), /version is 5/);
  assert.throws(() => parseCrowdLayout('not a buffer'), /expects a Buffer/);
  assert.throws(() => readCrowdLayout(path.join(FIXTURES, 'missing.inst')), /cannot read/);
});

test('rejects a broken chunk stream', () => {
  const overrun = Buffer.from(buildInst());
  overrun.writeUInt32LE(999999, 12); // TEXT size
  assert.throws(() => parseCrowdLayout(overrun), /does not fit|needs bytes/);

  const truncated = buildInst().subarray(0, 40);
  assert.throws(() => parseCrowdLayout(truncated), /needs bytes|ends at/);

  const trailing = Buffer.concat([buildInst(), Buffer.from([0, 0, 0, 0])]);
  assert.throws(() => parseCrowdLayout(trailing), /needs bytes|ends at/);

  assert.throws(() => parseCrowdLayout(buildInst({ order: ['TEXT', 'INST'] })), /no "GRP!" chunk/);
  assert.throws(() => parseCrowdLayout(buildInst({ order: ['TEXT', 'INST', 'GRP!', 'TEXT'] })), /duplicate "TEXT" chunk/);

  const afterEnd = Buffer.concat([buildInst(), chunk('JUNK', Buffer.alloc(0))]);
  assert.throws(() => parseCrowdLayout(afterEnd), /last chunk is "JUNK"/);

  const badEnd = Buffer.from(buildInst());
  badEnd.writeUInt32LE(4, badEnd.length - 8 + 4); // END! declares 4 bytes but has none
  assert.throws(() => parseCrowdLayout(badEnd), /does not fit|needs bytes/);
});

test('rejects a broken TEXT table', () => {
  const hugeCount = Buffer.from(buildInst());
  hugeCount.writeUInt32LE(1 << 24, 16);
  assert.throws(() => parseCrowdLayout(hugeCount), /above the/);

  const badOffset = Buffer.from(buildInst());
  badOffset.writeUInt32LE(9999, 20);
  assert.throws(() => parseCrowdLayout(badOffset), /points outside the chunk/);

  const unterminatedPayload = Buffer.concat([
    (() => {
      const head = Buffer.alloc(8);
      head.writeUInt32LE(1, 0); // one string
      head.writeUInt32LE(0, 4); // at relative offset 0
      return head;
    })(),
    Buffer.from('AB', 'latin1'), // never NUL-terminated inside the chunk
  ]);
  const buffer = Buffer.concat([
    Buffer.from([0x49, 0x4e, 0x53, 0x54, 4, 0, 0, 0]),
    chunk('TEXT', unterminatedPayload),
    instChunk([IDENTITY, IDENTITY, IDENTITY]),
    grpChunk([[0, 2, 0, 15], [2, 1, 1, 5]]),
    chunk('END!', Buffer.alloc(0)),
  ]);
  assert.throws(() => parseCrowdLayout(buffer), /not NUL-terminated/);
});

test('rejects a broken group table', () => {
  const badEntrySize = Buffer.concat([
    Buffer.from([0x49, 0x4e, 0x53, 0x54, 4, 0, 0, 0]),
    textChunk(['A', 'B']),
    instChunk([IDENTITY, IDENTITY, IDENTITY]),
    (() => {
      const head = Buffer.alloc(4);
      head.writeUInt32LE(2, 0);
      return chunk('GRP!', Buffer.concat([head, Buffer.alloc(16)])); // 2 groups x 8 bytes
    })(),
    chunk('END!', Buffer.alloc(0)),
  ]);
  assert.throws(() => parseCrowdLayout(badEntrySize), /entries are 8 bytes/);

  assert.throws(
    () => parseCrowdLayout(buildInst({ groups: [[0, 2, 0, 15], [2, 1, 7, 5]] })),
    /entry 1 declares groupIndex 7/,
  );
  assert.throws(
    () => parseCrowdLayout(buildInst({ groups: [[1, 2, 0, 15], [3, 1, 1, 5]] })),
    /entry 0 declares memberStart 1/,
  );
  assert.throws(
    () => parseCrowdLayout(buildInst({ groups: [[0, 2, 0, 15], [2, 2, 1, 5]] })),
    /group member counts total 4 but INST declares 3/,
  );
  assert.throws(
    () => parseCrowdLayout(buildInst({ names: ['A', 'B', 'C'] })),
    /TEXT declares 3 names but GRP! declares 2 groups/,
  );
});

test('rejects a broken INST record array', () => {
  const oddStride = Buffer.concat([
    Buffer.from([0x49, 0x4e, 0x53, 0x54, 4, 0, 0, 0]),
    textChunk(['A', 'B']),
    (() => {
      const head = Buffer.alloc(4);
      head.writeUInt32LE(3, 0);
      return chunk('INST', Buffer.concat([head, Buffer.alloc(3 * 40)])); // 40-byte records
    })(),
    grpChunk([[0, 2, 0, 15], [2, 1, 1, 5]]),
    chunk('END!', Buffer.alloc(0)),
  ]);
  assert.throws(() => parseCrowdLayout(oddStride), /INST records are 40 bytes/);

  const notDivisible = Buffer.concat([
    Buffer.from([0x49, 0x4e, 0x53, 0x54, 4, 0, 0, 0]),
    textChunk(['A', 'B']),
    (() => {
      const head = Buffer.alloc(4);
      head.writeUInt32LE(3, 0);
      return chunk('INST', Buffer.concat([head, Buffer.alloc(3 * 48 + 4)]));
    })(),
    grpChunk([[0, 2, 0, 15], [2, 1, 1, 5]]),
    chunk('END!', Buffer.alloc(0)),
  ]);
  assert.throws(() => parseCrowdLayout(notDivisible), /is not divisible by 3 members/);
});

// ---------------------------------------------------------------------------
// tolerated variants produce warnings, not silent acceptance
// ---------------------------------------------------------------------------

test('flags a 64-byte record layout instead of pretending it is 3x4', () => {
  const records = [
    [1, 0, 0, 5, 0, 1, 0, 6, 0, 0, 1, 7, 0, 0, 0, 1],
    [1, 0, 0, 8, 0, 1, 0, 9, 0, 0, 1, 10, 0, 0, 0, 1],
  ];
  const head = Buffer.alloc(4);
  head.writeUInt32LE(records.length, 0);
  const body = Buffer.alloc(records.length * 64);
  records.forEach((record, index) => record.forEach((value, k) => body.writeFloatLE(value, index * 64 + k * 4)));
  const buffer = Buffer.concat([
    Buffer.from([0x49, 0x4e, 0x53, 0x54, 4, 0, 0, 0]),
    textChunk(['A', 'B']),
    chunk('INST', Buffer.concat([head, body])),
    grpChunk([[0, 1, 0, 15], [1, 1, 1, 5]]),
    chunk('END!', Buffer.alloc(0)),
  ]);
  const layout = parseCrowdLayout(buffer);
  assert.equal(layout.groups[0].members[0].matrix.length, 16);
  assert.ok(layout.warnings.some((warning) => /64 bytes/.test(warning)));
});

test('warns about a non-corpus chunk order and about non-zero TEXT padding', () => {
  const reordered = parseCrowdLayout(buildInst({ order: ['GRP!', 'TEXT', 'INST'] }));
  assert.ok(reordered.warnings.some((warning) => /chunk order is GRP!,TEXT,INST,END!/.test(warning)));

  const padded = Buffer.concat([
    Buffer.from([0x49, 0x4e, 0x53, 0x54, 4, 0, 0, 0]),
    // one 4-character name gives a 13-byte payload, so 3 bytes are pad
    textChunk(['ABCD'], { padValue: 0x41 }),
    instChunk([IDENTITY, IDENTITY]),
    grpChunk([[0, 2, 0, 15]]),
    chunk('END!', Buffer.alloc(0)),
  ]);
  const layout = parseCrowdLayout(padded);
  assert.ok(layout.warnings.some((warning) => /trailing bytes/.test(warning)));
});

// ---------------------------------------------------------------------------
// real corpus
// ---------------------------------------------------------------------------

function walkInst(dir, out) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (_error) {
    return out;
  }
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkInst(full, out);
    else if (entry.name.toLowerCase().endsWith('.inst')) out.push(full);
  }
  return out;
}

test('decodes three known stadium layouts with the expected counts', () => {
  if (!CORPUS_ARENA) {
    console.log('v116 reference extraction not present; skipping real-layout checks');
    return;
  }
  const expected = [
    ['Stadium/FleetCenter_New/Layout_Stadium_chair.inst', 74, 13565],
    ['Stadium/MetLifeStadium/Layout_Stadium_chair.inst', 66, 24643],
    ['Stadium/MSG/Layout_Stadium_chair.inst', 174, 6433],
    ['Parts/Petco_Park/Layout_Stadium_chair.inst', 22, 39441],
  ];
  for (const [relative, groups, members] of expected) {
    const file = path.join(CORPUS_ARENA, ...relative.split('/'));
    if (!fs.existsSync(file)) {
      console.log(`missing corpus sample ${file}; skipping`);
      continue;
    }
    const layout = readCrowdLayout(file);
    assert.equal(layout.groups.length, groups, `${relative} group count`);
    assert.equal(layout.groups.reduce((total, group) => total + group.count, 0), members, `${relative} member count`);
    assert.deepEqual(layout.warnings, [], `${relative} warnings`);
    assert.equal(layout.groups.reduce((total, group) => total + group.members.length, 0), members);
  }
});

test('decodes every .inst file in the corpus without error or warning', () => {
  if (!CORPUS_ARENA) {
    console.log('v116 reference extraction not present; skipping corpus sweep');
    return;
  }
  const files = walkInst(CORPUS_ARENA, []);
  assert.ok(files.length >= 90, `expected the full corpus, found ${files.length} files`);
  let groups = 0;
  let members = 0;
  for (const file of files) {
    const layout = readCrowdLayout(file);
    assert.deepEqual(layout.warnings, [], `${file}: ${layout.warnings.join('; ')}`);
    groups += layout.groups.length;
    members += layout.groups.reduce((total, group) => total + group.count, 0);
  }
  console.log(`decoded ${files.length} .inst files: ${groups} groups, ${members} members`);
  assert.ok(groups > 3000);
  assert.ok(members > 300000);
});
