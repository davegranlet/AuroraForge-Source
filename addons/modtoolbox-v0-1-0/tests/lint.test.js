'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { norm, base } = require('../src/names');
const lint = require('../src/lint');

function ids(findings) {
  return findings.map((item) => item.ruleId);
}

test('name normalisation matches the reference rules', () => {
  assert.equal(norm('The Rock'), 'rock');
  assert.equal(norm('D’Lo Brown'), 'dlo brown');
  assert.equal(norm('Hulk Hogan Jr'), 'hulk hogan');
  assert.equal(norm('André the Giant'), 'andr the giant');
  assert.equal(norm('The Hardy Boyz'), 'hardy boyz');
  assert.equal(base('John Cena (1998)'), 'john cena');
  assert.equal(base('The Undertaker 2020'), 'undertaker');
  assert.equal(base('Stone Cold Steve Austin'), 'stone cold steve austin');
});

test('rules 1 and 2: duplicate and blank roster names', () => {
  const findings = lint.runLint({
    roster: [
      { id: 1, name: 'The Rock' },
      { id: 2, name: 'rock' },
      { id: 3, name: '   ' },
    ],
  });
  assert.deepEqual(ids(findings), ['roster-duplicate-name', 'roster-blank-name']);
  assert.equal(findings[0].level, 'Warning');
});

test('rule 3: character-map row for a wrestler not on the roster', () => {
  const findings = lint.runLint({
    roster: [{ id: 1, name: 'A' }],
    charMap: [{ wrestlerId: 9, attireNum: 0, mappedSlot: 1 }],
  });
  assert.deepEqual(ids(findings), ['char-map-missing-wrestler']);
  const finding = findings[0];
  assert.equal(finding.level, 'Problem');
  assert.equal(finding.order, 100000);
  assert.equal(finding.careful, true);
  assert.deepEqual(finding.identity, { index: 0, idField: 'wrestlerId', id: 9 });
});

test('rule 4: duplicate (wrestlerId, attireNum) map rows', () => {
  const findings = lint.runLint({
    roster: [{ id: 1, name: 'A' }],
    charMap: [
      { wrestlerId: 1, attireNum: 2 },
      { wrestlerId: 1, attireNum: 2 },
    ],
  });
  assert.deepEqual(ids(findings), ['char-map-duplicate-slot']);
  assert.equal(findings[0].level, 'Warning');
});

test('rules 5, 6 and 7: attires unmapped, missing map rows, no render', () => {
  const findings = lint.runLint({
    roster: [{ id: 1, name: 'A' }],
    charMap: [{ wrestlerId: 1, attireNum: 2 }],
    attires: [
      { wrestlerId: 1, attireNum: 0, mappedSlot: -1, renderHash: 5 },
      { wrestlerId: 1, attireNum: 1, mappedSlot: 5, renderHash: 6 },
      { wrestlerId: 1, attireNum: 2, mappedSlot: 2, renderHash: 0 },
    ],
  });
  assert.deepEqual(ids(findings), ['attire-missing-map-row', 'attire-unmapped', 'attire-no-render']);
  assert.equal(findings[0].level, 'Problem');
  assert.equal(findings[1].level, 'Warning');
  assert.equal(findings[2].level, 'Note');
});

test('rule 8: unused model folders and the bail-out', () => {
  const used = new Set(['h1']);
  const findings = lint.runLint({
    usedModelHashes: used,
    modelFolders: [
      { name: 'used', hashes: ['h1'], sizeMb: 1 },
      { name: 'unused', hashes: ['h2'], sizeMb: 2 },
    ],
  });
  assert.deepEqual(ids(findings), ['model-folder-unused']);
  assert.equal(findings[0].area, 'Model folder');
  assert.equal(findings[0].careful, true);

  const bail = lint.runLint({
    usedModelHashes: used,
    modelFolders: [1, 2, 3, 4, 5].map((n) => ({ name: `f${n}`, hashes: [`h${n}`], sizeMb: n })),
  });
  assert.deepEqual(ids(bail), ['model-folder-bailout']);
  assert.equal(bail[0].level, 'Note');
});

test('rule 8 without hashes is skipped with a note instead of mass-reporting', () => {
  const findings = lint.runLint({ modelFolders: [{ name: 'a' }, { name: 'b' }] });
  assert.deepEqual(ids(findings), ['model-folder-skip']);
});

test('rule 9: custom GFX video not in the bake trees', () => {
  const missing = lint.runLint({
    gfx: [{ gfxId: 13001, name: 'custom', videoPath: 777 }],
    knownVideoHashes: new Set([888]),
  });
  assert.deepEqual(ids(missing), ['gfx-video-missing']);
  assert.equal(missing[0].level, 'Note');

  const present = lint.runLint({
    gfx: [{ gfxId: 13001, name: 'custom', videoPath: 777 }],
    knownVideoHashes: new Set([777]),
  });
  assert.deepEqual(ids(present), []);

  const skipped = lint.runLint({ gfx: [{ gfxId: 13001, videoPath: 777 }] });
  assert.deepEqual(ids(skipped), ['gfx-video-skip']);
});

test('rules 10 and 11: GFX star owner and referenced ids', () => {
  const findings = lint.runLint({
    roster: [{ id: 1, name: 'A' }],
    gfx: [{ gfxId: 100 }],
    gfxStars: [
      { ownerId: 7, titantronGfxId: 0, bannerGfxId: 0, stageGfxId: 0, apronGfxId: 0, barricadeGfxId: 0 },
      { ownerId: 1, titantronGfxId: 500, bannerGfxId: 0, stageGfxId: 0, apronGfxId: 0, barricadeGfxId: 0 },
    ],
  });
  assert.deepEqual(ids(findings), ['gfx-star-missing-owner', 'gfx-star-missing-ids']);
  assert.equal(findings[0].order, 200000);
  assert.deepEqual(findings[0].identity, { index: 0, idField: 'ownerId', id: 7 });
  assert.equal(findings[1].level, 'Problem');
});

test('rule 12: entrance and victory templates that do not exist', () => {
  const findings = lint.runLint({
    roster: [{ id: 1, name: 'A', female: true }],
    profiles: [{ wrestlerId: 1, entranceTemplate: 9, victoryTemplate: 0 }],
    entranceTemplates: [{ templateId: 8 }],
  });
  assert.deepEqual(ids(findings), ['entrance-template-missing']);
  assert.equal(findings[0].fixText, 'Use the default (124)');

  const victoryOnly = lint.runLint({
    roster: [{ id: 1, name: 'A' }],
    profiles: [{ wrestlerId: 1, entranceTemplate: 8, victoryTemplate: 77 }],
    entranceTemplates: [{ templateId: 8 }],
    victoryTemplates: [{ templateId: 76 }],
  });
  assert.deepEqual(ids(victoryOnly), ['entrance-template-missing']);
  assert.ok(victoryOnly[0].what.includes('Victory template 77'));
});

test('applyTickedFixes skips identities that are not positional rows', () => {
  const findings = [
    { ticked: true, order: 1, area: 'Team', item: 'T', identity: { idField: 'teamId', id: 2 } },
  ];
  const result = lint.applyTickedFixes(findings, { readRow: () => ({}), removeRow: () => {} });
  assert.equal(result.done.length, 0);
  assert.equal(result.skipped.length, 1);
  assert.equal(result.skipped[0].reason, 'identity is not positional');
});

test('rule 13: entrance music that is not in the music list', () => {
  const findings = lint.runLint({
    roster: [{ id: 1, name: 'A' }],
    profiles: [{ wrestlerId: 1, entranceTemplate: 8, victoryTemplate: 0 }],
    entranceTemplates: [{ templateId: 8, hasMusic: true, musicIndexId: 42 }],
    musicIds: [7],
  });
  assert.deepEqual(ids(findings), ['entrance-music-missing']);
  assert.equal(findings[0].level, 'Problem');

  const skipped = lint.runLint({
    roster: [{ id: 1, name: 'A' }],
    profiles: [{ wrestlerId: 1, entranceTemplate: 8, victoryTemplate: 0 }],
    entranceTemplates: [{ templateId: 8, hasMusic: true, musicIndexId: 42 }],
  });
  assert.deepEqual(ids(skipped), ['music-check-skip']);
});

test('rules 14 and 15: empty teams and members not on the roster', () => {
  const findings = lint.runLint({
    roster: [{ id: 1, name: 'A' }],
    teams: [
      { teamId: 1, name: 'Empty', members: [] },
      { teamId: 2, name: 'Broken', members: [1, 9] },
      { teamId: 3, name: 'AllGone', members: [8, 9] },
    ],
  });
  assert.deepEqual(ids(findings), ['team-members-missing', 'team-members-missing', 'team-no-members']);
  const broken = findings.find((item) => item.what.includes('9'));
  assert.equal(broken.fixText, 'Remove them from the team');
  const allGone = findings.find((item) => item.item === 'AllGone');
  assert.equal(allGone.fixText, '');
});

test('findings sort by level then area', () => {
  const findings = lint.runLint({
    roster: [{ id: 1, name: 'A' }],
    teams: [{ teamId: 1, name: 'T', members: [9] }],
    charMap: [{ wrestlerId: 9, attireNum: 0 }],
  });
  assert.deepEqual(findings.map((item) => item.level), ['Problem', 'Problem']);
  assert.ok(findings.findIndex((item) => item.area === 'Character map')
    < findings.findIndex((item) => item.area === 'Team'));
});

test('removeGuarded re-reads the identity before mutating', () => {
  const rows = [{ wrestlerId: 1 }, { wrestlerId: 2 }, { wrestlerId: 3 }];
  const removed = lint.removeGuarded(rows, 1, (index) => rows[index], 'wrestlerId', 'map row 1');
  assert.equal(removed.wrestlerId, 2);
  assert.deepEqual(rows.map((row) => row.wrestlerId), [1, 3]);
  assert.throws(() => lint.removeGuarded(rows, 1, () => ({ wrestlerId: 99 }), 'wrestlerId', 'map row 1'),
    /changed - check again/);
});

test('applyTickedFixes runs in descending order and stops a shifted list from deleting the wrong row', () => {
  const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const findings = [
    { ticked: true, order: 100000, area: 'Character map', item: 'row 0', identity: { index: 0, idField: 'id', id: 1 } },
    { ticked: true, order: 100001, area: 'Character map', item: 'row 1', identity: { index: 1, idField: 'id', id: 2 } },
  ];
  const result = lint.applyTickedFixes(findings, {
    readRow: (index) => rows[index],
    removeRow: (index) => rows.splice(index, 1),
  });
  assert.equal(result.done.length, 2);
  assert.deepEqual(rows.map((row) => row.id), [3]);

  const shifted = [{ id: 9 }, { id: 3 }];
  const second = lint.applyTickedFixes(findings, {
    readRow: (index) => shifted[index],
    removeRow: (index) => shifted.splice(index, 1),
  });
  assert.equal(second.done.length, 0);
  assert.equal(second.failed.length, 2);
  assert.ok(second.failed.every((item) => item.error.includes('changed - check again')));
  assert.deepEqual(shifted.map((row) => row.id), [9, 3]);
});
