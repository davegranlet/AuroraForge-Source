'use strict';

const test = require('node:test');
const assert = require('node:assert');

const ipc = require('./team-editor-ipc');
const bridge = require('../preload/team-editor-bridge');

test('team editor bridge channels are all registered and unique', () => {
  const channels = [];
  ipc.register((channel) => { channels.push(channel); }, {
    dialog: {},
    bundledToolPath: () => '',
    modsDefaultPath: () => ''
  });
  assert.deepStrictEqual(channels.slice().sort(), [
    'desktop:team-editor-create',
    'desktop:team-editor-delete',
    'desktop:team-editor-inspect',
    'desktop:team-editor-members',
    'desktop:team-editor-open',
    'desktop:team-editor-rename',
    'desktop:team-editor-sdb-open',
    'desktop:team-editor-stable-choose-root',
    'desktop:team-editor-stable-duplicate-row',
    'desktop:team-editor-stable-inspect',
    'desktop:team-editor-stable-write-field'
  ]);
  assert.strictEqual(new Set(channels).size, channels.length);
  assert.strictEqual(bridge.name, 'teamEditor');
  for (const channel of Object.values(bridge.methods)) {
    assert.ok(channels.includes(channel), `bridge channel ${channel} must be registered`);
  }
});

test('team editor IPC handlers open, clone, edit members, rename and delete through service', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const fixture = path.join(__dirname, '..', '..', '..', 'animation', 'analysis', 'this-is-the-test-cak', 'extracted-root', 'Stable', 'TeamsTable.jsfb');
  const skeletonFixture = path.join(__dirname, '..', '..', 'app', 'skeletons', '14000-base', 'BakeMe', 'Stable', 'TeamsTable.jsfb');
  if (!fs.existsSync(fixture) && !fs.existsSync(skeletonFixture)) return; // fixtures are local, git-ignored inputs
  const table = fs.existsSync(fixture) ? fixture : skeletonFixture;
  const sdb = path.join(__dirname, '..', '..', 'app', 'skeletons', '14000-base', 'BakeMe', 'Sdb', 'ENG.sdb');
  if (!fs.existsSync(sdb)) return;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'team-ipc-'));
  const openResults = [[table], [sdb]];
  const outputs = [
    path.join(dir, 'clone.jsfb'),
    path.join(dir, 'members.jsfb'),
    path.join(dir, 'deleted.jsfb'),
    path.join(dir, 'renamed.jsfb')
  ];
  const handlers = new Map();
  ipc.register((channel, listener) => handlers.set(channel, listener), {
    dialog: {
      showOpenDialog: async () => ({ canceled: false, filePaths: openResults.shift() || [] }),
      showSaveDialog: async () => ({ canceled: false, filePath: outputs.shift() })
    },
    bundledToolPath: (...parts) => path.join(__dirname, '..', '..', 'app', 'tools', ...parts),
    modsDefaultPath: () => dir
  });

  const opened = await handlers.get('desktop:team-editor-open')(null);
  assert.strictEqual(opened.ok, true);
  assert.strictEqual(opened.inspection.count, 50);
  assert.strictEqual(opened.inspection.teams.find((team) => team.teamId === 65).members.length, 5);

  const chosenSdb = await handlers.get('desktop:team-editor-sdb-open')(null);
  assert.strictEqual(chosenSdb.ok, true);
  assert.strictEqual(chosenSdb.file, sdb);

  const inspected = handlers.get('desktop:team-editor-inspect')(null, { file: table, engSdb: sdb });
  assert.ok(['2k26-offset-keyed', 'legacy-rolling-xor'].includes(inspected.inspection.engSdb.encoding), 'detected encoding: ' + inspected.inspection.engSdb.encoding);
  assert.strictEqual(inspected.inspection.teams.find((team) => team.teamId === 100).name0Text, 'MOTOR CITY MACHINE GUNS');

  const cloned = await handlers.get('desktop:team-editor-create')(null, { file: table, templateTeamId: 100, newTeamId: 14020, engSdb: sdb });
  assert.strictEqual(cloned.ok, true);
  assert.strictEqual(cloned.inspection.count, 51);
  assert.deepStrictEqual(cloned.inspection.teams.find((team) => team.teamId === 14020).members, [1342, 1343]);

  const added = await handlers.get('desktop:team-editor-members')(null, { file: cloned.output, teamId: 14020, add: 1499, engSdb: sdb });
  assert.strictEqual(added.ok, true);
  assert.deepStrictEqual(added.inspection.teams.find((team) => team.teamId === 14020).members, [1342, 1343, 1499]);

  const deleted = await handlers.get('desktop:team-editor-delete')(null, { file: added.output, teamId: 14020 });
  assert.strictEqual(deleted.ok, true);
  assert.strictEqual(deleted.beforeCount, 51);
  assert.strictEqual(deleted.afterCount, 50);
  assert.strictEqual(deleted.inspection.count, 50);
  assert.ok(!deleted.inspection.teams.some((team) => team.teamId === 14020));

  const renamed = await handlers.get('desktop:team-editor-rename')(null, {
    file: table,
    teamId: 100,
    engSdb: sdb,
    name: 'THE BLOODLINE'
  });
  assert.strictEqual(renamed.ok, true);
  assert.strictEqual(renamed.beforeName0Text, 'MOTOR CITY MACHINE GUNS');
  assert.strictEqual(renamed.nameText, 'THE BLOODLINE');
  assert.strictEqual(renamed.inspection.teams.find((team) => team.teamId === 100).name0Text, 'THE BLOODLINE');
});
