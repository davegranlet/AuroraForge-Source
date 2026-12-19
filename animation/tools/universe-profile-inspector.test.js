'use strict';

/*
 * Tests for the read-only Universe profile inspector.
 *
 * Every fixture used here is SYNTHETIC and is written to a throwaway temp directory.
 * No real save, no real exported profile, and no repo fixture is read or written.
 */

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const toolPath = path.join(__dirname, 'universe-profile-inspector.js');
const { inspect, inspectFile, SUPPORTED_SCHEMA_VERSIONS, UniverseProfileError } = require('./universe-profile-inspector');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-universe-inspector-'));
const fixturePath = path.join(tmpRoot, 'synthetic-UniverseProfile-v9.json');
const unsupportedPath = path.join(tmpRoot, 'synthetic-UniverseProfile-v8.json');

after(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

function buildFixture() {
  return {
    schemaVersion: 9,
    name: 'SYNTHETIC TEST UNIVERSE',
    eraYear: 2026,
    sectionMask: 31,
    calendarDay: 12,
    shows: [
      {
        showName: 'SYNTHETIC ALPHA',
        gmWrestlerId: 101,
        numMatches: 4,
        brandIndex: 0,
        roster: [101, 102, 103],
        rosterCount: 3,
        featured: [101, 102],
        featuredCount: 2,
        divisions: [
          { beltId: 9001, members: [101, 102], memberCount: 2 },
          { beltId: 9002, members: [103], memberCount: 1 },
        ],
        divisionCount: 2,
        matchTablePresent: true,
      },
      {
        showName: 'SYNTHETIC BETA',
        gmWrestlerId: 0,
        numMatches: 3,
        brandIndex: 1,
        roster: [201, 202],
        rosterCount: 2,
        featured: [201],
        featuredCount: 1,
        divisions: [{ beltId: 9003, members: [201, 202], memberCount: 2 }],
        divisionCount: 1,
        matchTablePresent: false,
      },
    ],
    showCount: 2,
    titles: [
      { beltId: 9001, primaryWrestlerId: 101, partnerWrestlerId: 0, displayName: 'Alpha World' },
      { beltId: 9002, primaryWrestlerId: 103, partnerWrestlerId: 0, displayName: 'Alpha Television' },
      { beltId: 9003, primaryWrestlerId: 201, partnerWrestlerId: 202, displayName: 'Beta Tag' },
    ],
    titleCount: 3,
    titleHistory: [
      { wrestlerId: 101, beltId: 9001, timesEarned: 2, daysHeld: 120 },
      { wrestlerId: 301, beltId: 9001, timesEarned: 1, daysHeld: 30 },
      { wrestlerId: 201, beltId: 9003, timesEarned: 1, daysHeld: 14 },
    ],
    titleHistoryCount: 3,
    rivalries: [],
    rivalryCount: 0,
    drafts: [
      {
        name: 'Synthetic Draft',
        instanceId: 7001,
        calendarMonth: 4,
        calendarWeek: 2,
        participatingBrands: [0, 1],
        supplementBrandId: 0,
        draftRounds: 5,
        maxDraftPicks: 10,
        picksPerRound: 5,
        championPicks: 0,
        teamPicks: 0,
        prePickReserves: 0,
        teamSplitting: false,
        freeAgentPicks: 2,
        legendPicks: 0,
      },
    ],
    draftCount: 1,
    statusEffects: [],
    statusEffectCount: 0,
  };
}

function cloneFixture(mutate) {
  const value = structuredClone(buildFixture());
  if (typeof mutate === 'function') mutate(value);
  return value;
}

function warningCodes(report) {
  return report.warnings.map((warning) => warning.code);
}

const fixtureBytes = Buffer.from(`${JSON.stringify(buildFixture(), null, 2)}\n`, 'utf8');
fs.writeFileSync(fixturePath, fixtureBytes);
fs.writeFileSync(unsupportedPath, Buffer.from(`${JSON.stringify({ ...buildFixture(), schemaVersion: 8 }, null, 2)}\n`, 'utf8'));

test('clean synthetic v9 profile: counts, per-show report, free agents, no warnings', () => {
  const report = inspect(fixtureBytes);

  assert.equal(report.schema, 'aurora-forge-universe-profile-inspector/v1');
  assert.equal(report.readOnly, true);
  assert.equal(report.schemaVersion, 9);
  assert.equal(report.supported, true);
  assert.equal(report.source.kind, 'buffer');
  assert.equal(report.source.bytes, fixtureBytes.length);

  assert.deepEqual(report.counts, {
    shows: 2,
    titles: 3,
    rivalries: 0,
    statusEffects: 0,
    drafts: 1,
    titleHistory: 3,
  });
  assert.deepEqual(report.declaredCounts, {
    showCount: 2,
    titleCount: 3,
    rivalryCount: 0,
    statusEffectCount: 0,
    draftCount: 1,
    titleHistoryCount: 3,
  });
  assert.deepEqual(report.countMismatches, []);

  assert.equal(report.shows.length, 2);
  const alpha = report.shows[0];
  assert.equal(alpha.showName, 'SYNTHETIC ALPHA');
  assert.equal(alpha.brandIndex, 0);
  assert.equal(alpha.rosterCount, 3);
  assert.equal(alpha.featuredCount, 2);
  assert.equal(alpha.divisionCount, 2);
  assert.equal(alpha.titleCount, 2);
  assert.deepEqual(alpha.titleBeltIds, [9001, 9002]);
  assert.deepEqual(
    alpha.divisions.map((division) => [division.beltId, division.memberCount]),
    [
      [9001, 2],
      [9002, 1],
    ],
  );

  const beta = report.shows[1];
  assert.equal(beta.showName, 'SYNTHETIC BETA');
  assert.equal(beta.brandIndex, 1);
  assert.equal(beta.rosterCount, 2);
  assert.equal(beta.featuredCount, 1);
  assert.equal(beta.divisionCount, 1);
  assert.equal(beta.titleCount, 1);
  assert.deepEqual(beta.titleBeltIds, [9003]);

  assert.deepEqual(report.totals, {
    rosterEntries: 5,
    uniqueRosterMembers: 5,
    assignedWrestlers: 5,
    featuredEntries: 3,
    divisionMembers: 5,
    belts: 3,
    titleHistoryRows: 3,
    warnings: 0,
  });

  assert.deepEqual(report.freeAgents, [{ wrestlerId: 301, referencedBy: ['titleHistory'] }]);
  assert.deepEqual(report.sharedTitles, []);
  assert.deepEqual(report.membership.multiShow, []);
  assert.deepEqual(report.membership.duplicateWithinShow, []);
  assert.deepEqual(report.warnings, []);

  assert.equal(report.profile.name, 'SYNTHETIC TEST UNIVERSE');
  assert.equal(report.profile.eraYear, 2026);
  assert.equal(report.profile.sectionMask, 31);
  assert.equal(report.profile.sectionMaskDecoded, false);
  assert.ok(Array.isArray(report.assumptions) && report.assumptions.length > 0);
});

test('free-agent candidates are referenced IDs that appear in no roster or featured list', () => {
  const value = cloneFixture((profile) => {
    // A champion who is on no roster, plus a GM who is on no roster.
    profile.titles[1].primaryWrestlerId = 401;
    profile.shows[1].gmWrestlerId = 402;
  });
  const report = inspect(value);
  assert.deepEqual(
    report.freeAgents.map((entry) => entry.wrestlerId),
    [301, 401, 402],
  );
  assert.deepEqual(report.freeAgents[1].referencedBy, ['title']);
  assert.deepEqual(report.freeAgents[2].referencedBy, ['gm']);
  // Unassigned, but referenced, is still counted in the assigned/total split.
  assert.equal(report.totals.assignedWrestlers, 5);
});

test('the zero/vacant ID sentinel is never reported as a free agent', () => {
  const value = cloneFixture((profile) => {
    profile.shows[1].gmWrestlerId = 0;
    profile.titles[2].partnerWrestlerId = 0;
    profile.titleHistory.push({ wrestlerId: 0, beltId: 9003, timesEarned: 0, daysHeld: 0 });
    profile.titleHistoryCount = profile.titleHistory.length;
  });
  const value2 = structuredClone(value);
  const report = inspect(value2);
  assert.deepEqual(
    report.freeAgents.map((entry) => entry.wrestlerId),
    [301],
  );
});

test('membership on more than one show is reported as informational, not a warning', () => {
  const value = cloneFixture((profile) => {
    profile.shows[1].roster.push(101);
    profile.shows[1].rosterCount = profile.shows[1].roster.length;
  });
  const report = inspect(value);
  assert.deepEqual(report.membership.multiShow, [
    { wrestlerId: 101, shows: ['SYNTHETIC ALPHA', 'SYNTHETIC BETA'] },
  ]);
  assert.deepEqual(report.warnings, []);
});

test('declared count that disagrees with the array is reported', () => {
  const report = inspect(cloneFixture((profile) => {
    profile.showCount = 99;
  }));
  assert.deepEqual(report.countMismatches, [{ field: 'showCount', declared: 99, actual: 2 }]);
  assert.ok(warningCodes(report).includes('COUNT_MISMATCH'));
});

test('a missing top-level array is reported instead of being invented', () => {
  const value = cloneFixture((profile) => {
    delete profile.shows;
    delete profile.showCount;
  });
  const report = inspect(value);
  const codes = warningCodes(report);
  assert.ok(codes.includes('MISSING_ARRAY'));
  assert.ok(codes.includes('COUNT_FIELD_ABSENT'));
  assert.equal(report.counts.shows, 0);
  assert.deepEqual(report.shows, []);
});

test('featured wrestler outside the roster is a warning', () => {
  const report = inspect(cloneFixture((profile) => {
    profile.shows[0].featured.push(999);
    profile.shows[0].featuredCount = profile.shows[0].featured.length;
  }));
  assert.ok(warningCodes(report).includes('FEATURED_NOT_IN_ROSTER'));
});

test('two shows sharing a brandIndex is a warning', () => {
  const report = inspect(cloneFixture((profile) => {
    profile.shows[1].brandIndex = 0;
  }));
  assert.ok(warningCodes(report).includes('BRAND_INDEX_DUPLICATE'));
  assert.deepEqual(report.membership.duplicateBrands, [
    { brandIndex: 0, shows: ['SYNTHETIC ALPHA', 'SYNTHETIC BETA'] },
  ]);
});

test('a show offering a belt that is absent from titles[] is a warning', () => {
  const report = inspect(cloneFixture((profile) => {
    profile.shows[1].divisions.push({ beltId: 9042, members: [201], memberCount: 1 });
    profile.shows[1].divisionCount = profile.shows[1].divisions.length;
  }));
  assert.ok(warningCodes(report).includes('SHOW_BELT_NOT_IN_TITLES'));
  assert.deepEqual(report.shows[1].titleBeltIds, [9003, 9042]);
});

test('titleHistory rows pointing at an unknown belt are a warning', () => {
  const report = inspect(cloneFixture((profile) => {
    profile.titleHistory.push({ wrestlerId: 101, beltId: 9999, timesEarned: 1, daysHeld: 1 });
    profile.titleHistoryCount = profile.titleHistory.length;
  }));
  assert.ok(warningCodes(report).includes('TITLE_HISTORY_BELT_UNKNOWN'));
});

test('a belt offered by two shows is surfaced as a shared title', () => {
  const report = inspect(cloneFixture((profile) => {
    profile.shows[1].divisions.push({ beltId: 9001, members: [201], memberCount: 1 });
    profile.shows[1].divisionCount = profile.shows[1].divisions.length;
  }));
  assert.deepEqual(report.sharedTitles, [
    { beltId: 9001, displayName: 'Alpha World', shows: ['SYNTHETIC ALPHA', 'SYNTHETIC BETA'] },
  ]);
  assert.ok(warningCodes(report).includes('SHARED_TITLE'));
});

test('unsupported schemaVersion is refused with a clear message', () => {
  for (const version of [8, 10, 0, -1]) {
    assert.throws(
      () => inspect(cloneFixture((profile) => {
        profile.schemaVersion = version;
      })),
      (error) => {
        assert.ok(error instanceof UniverseProfileError);
        assert.equal(error.code, 'UNSUPPORTED_SCHEMA_VERSION');
        assert.match(error.message, /Universe profile schemaVersion/);
        assert.match(error.message, new RegExp(String(version).replace('.', '\\.')));
        assert.match(error.message, /Refusing/);
        return true;
      },
      `schemaVersion ${version} must be refused`,
    );
  }
  assert.deepEqual(SUPPORTED_SCHEMA_VERSIONS, [9]);
});

test('missing or non-integer schemaVersion is refused, not defaulted', () => {
  for (const version of [undefined, null, '9', 'v9', {}, [], 9.5]) {
    assert.throws(
      () => inspect(cloneFixture((profile) => {
        profile.schemaVersion = version;
      })),
      (error) => {
        assert.ok(error instanceof UniverseProfileError);
        assert.ok(['SCHEMA_VERSION_MISSING', 'SCHEMA_VERSION_INVALID'].includes(error.code));
        assert.match(error.message, /Refusing/);
        return true;
      },
      `schemaVersion ${JSON.stringify(version)} must be refused`,
    );
  }
});

test('invalid JSON and non-object JSON are rejected', () => {
  assert.throws(() => inspect('{ not json'), (error) => error.code === 'INVALID_JSON');
  assert.throws(() => inspect('[1,2,3]'), (error) => error.code === 'NOT_AN_OBJECT');
  assert.throws(() => inspect(42), (error) => error.code === 'INVALID_INPUT');
});

test('inspectFile reads a path and leaves the file and directory byte-identical', () => {
  const beforeHash = crypto.createHash('sha256').update(fs.readFileSync(fixturePath)).digest('hex');
  const beforeStat = fs.statSync(fixturePath);
  const beforeEntries = fs.readdirSync(tmpRoot).sort();

  const report = inspectFile(fixturePath);
  const byPath = inspect(fixturePath); // path auto-detected from a string

  const afterHash = crypto.createHash('sha256').update(fs.readFileSync(fixturePath)).digest('hex');
  const afterStat = fs.statSync(fixturePath);

  assert.equal(report.source.kind, 'path');
  assert.equal(report.source.path, path.resolve(fixturePath));
  assert.equal(report.source.sha256, beforeHash);
  assert.equal(report.source.bytes, fixtureBytes.length);
  assert.deepEqual(byPath.freeAgents, report.freeAgents);
  assert.deepEqual(byPath.counts, report.counts);

  assert.equal(afterHash, beforeHash);
  assert.equal(afterStat.size, beforeStat.size);
  assert.equal(afterStat.mtimeMs, beforeStat.mtimeMs);
  assert.deepEqual(fs.readdirSync(tmpRoot).sort(), beforeEntries);
});

test('the inspector module contains no write-capable filesystem call', () => {
  const source = fs.readFileSync(toolPath, 'utf8');
  const forbidden = [
    'writeFileSync',
    'writeFile(',
    'appendFileSync',
    'appendFile(',
    'createWriteStream',
    'openSync',
    'mkdirSync',
    'rmSync',
    'unlinkSync',
    'copyFileSync',
    'renameSync',
    'truncateSync',
  ];
  for (const token of forbidden) {
    assert.equal(source.includes(token), false, `inspector must not contain ${token}`);
  }
  // Only read-side fs calls are allowed.
  const fsCalls = [...source.matchAll(/fs\.(\w+)\(/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(fsCalls)].sort(), ['existsSync', 'readFileSync', 'statSync']);
});

test('CLI --json prints a machine-readable report', () => {
  const stdout = execFileSync(process.execPath, [toolPath, fixturePath, '--json'], { encoding: 'utf8' });
  const report = JSON.parse(stdout);
  assert.equal(report.schema, 'aurora-forge-universe-profile-inspector/v1');
  assert.equal(report.counts.shows, 2);
  assert.deepEqual(report.freeAgents.map((entry) => entry.wrestlerId), [301]);
  assert.equal(report.warnings.length, 0);
});

test('CLI human output names the shows and the free agents', () => {
  const stdout = execFileSync(process.execPath, [toolPath, fixturePath], { encoding: 'utf8' });
  assert.match(stdout, /read-only/);
  assert.match(stdout, /SYNTHETIC ALPHA/);
  assert.match(stdout, /SYNTHETIC BETA/);
  assert.match(stdout, /Free-agent candidates \(1\): 301/);
  assert.match(stdout, /Warnings: none/);
});

test('CLI exits 2 when the schemaVersion is unsupported', () => {
  try {
    execFileSync(process.execPath, [toolPath, unsupportedPath], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    assert.fail('expected the CLI to refuse a v8 profile');
  } catch (error) {
    assert.equal(error.status, 2);
    assert.match(String(error.stderr), /UNSUPPORTED_SCHEMA_VERSION/);
    assert.match(String(error.stderr), /supports 9 only/);
  }
});

test('CLI writes no output files next to the input', () => {
  const before = fs.readdirSync(tmpRoot).sort();
  execFileSync(process.execPath, [toolPath, fixturePath, '--json'], { encoding: 'utf8' });
  assert.deepEqual(fs.readdirSync(tmpRoot).sort(), before);
});
