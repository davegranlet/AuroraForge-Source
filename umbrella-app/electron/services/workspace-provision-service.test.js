'use strict';
// Tests for workspace provisioning (base-file extraction from the user's game).
// The archive reader and the CAK helper are injected so these run offline.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  createWorkspaceProvisionService,
  safeRelative,
  formatCheck,
  looksLikeJsfb,
  looksLikeRawSdb,
} = require('./workspace-provision-service');

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function jsfbBytes(tag) {
  const buffer = Buffer.alloc(32);
  buffer.writeUInt32LE(12, 0);
  buffer.write('Game', 4, 'ascii');
  buffer.write(tag || 'test', 8, 'ascii');
  return buffer;
}

function rawSdbBytes() {
  const buffer = Buffer.alloc(24);
  buffer.writeUInt32LE(256, 0);
  buffer.writeUInt32LE(1, 4);
  buffer.writeUInt32LE(20, 8);
  buffer.writeUInt32LE(4, 12);
  buffer.writeUInt32LE(1, 16);
  buffer.write('ABCD', 20, 'ascii');
  return buffer;
}

function packedSdbBytes() {
  const buffer = Buffer.alloc(24);
  buffer.writeUInt32LE(467016616, 0);
  return buffer;
}

function makeCatalog(root, files) {
  const catalogPath = path.join(root, 'catalog.json');
  fs.writeFileSync(catalogPath, JSON.stringify({ schemaVersion: 1, capabilities: [], modsGoHere: { payloadRoot: 'ModsGoHere', requiredBaseFiles: files } }), 'utf8');
  return catalogPath;
}

function makeGameFolder(root, archiveName = 'bakedfile01.cak') {
  const game = path.join(root, 'game');
  fs.mkdirSync(game, { recursive: true });
  fs.writeFileSync(path.join(game, archiveName), Buffer.from('archive placeholder'));
  return game;
}

function hashOf(relative) {
  return 'h_' + String(relative).toLowerCase();
}

function makeOpenArchive(entries) {
  const files = entries.map((entry, index) => ({
    hash: hashOf(entry.relative),
    offset: String(index * 100),
    storedSize: entry.bytes.length,
    expandedSize: entry.bytes.length,
    compressed: false,
    protected: false,
    chunks: [{ end: entry.bytes.length, flag: 0 }],
    name: entry.relative,
  }));
  return () => ({ key: 123456789, files });
}

function writeByExtension(root, relative, kind) {
  const target = path.join(root, ...relative.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const body = kind === 'sdb' ? rawSdbBytes() : jsfbBytes(path.basename(relative));
  fs.writeFileSync(target, body);
  return body.length;
}

function makeHelper(root, options = {}) {
  const helper = path.join(root, 'AuroraCakHelper.exe');
  fs.writeFileSync(helper, Buffer.from('stub'));
  function runHelper(_helperPath, requestPath) {
    const request = JSON.parse(fs.readFileSync(requestPath, 'utf8'));
    const results = [];
    for (const entry of request.entries) {
      const kind = String(entry.relativePath).toLowerCase().endsWith('.sdb') ? 'sdb' : 'jsfb';
      if (options.packedSdb && kind === 'sdb') {
        const target = path.join(request.outputRoot, ...entry.relativePath.split('/'));
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, packedSdbBytes());
        results.push({ Id: entry.id, Ok: true, Path: target, Bytes: packedSdbBytes().length, Error: '' });
        continue;
      }
      const bytes = writeByExtension(request.outputRoot, entry.relativePath, kind);
      results.push({ Id: entry.id, Ok: true, Path: path.join(request.outputRoot, ...entry.relativePath.split('/')), Bytes: bytes, Error: '' });
    }
    return { status: 0, stdout: JSON.stringify({ results }), stderr: '' };
  }
  return { helper, runHelper };
}

function makeService(root, gameFolder, entries, options = {}) {
  const catalogPath = makeCatalog(root, options.required || entries.map((entry) => entry.relative));
  const { helper, runHelper } = makeHelper(root, options);
  const service = createWorkspaceProvisionService({
    openArchive: makeOpenArchive(entries),
    fnv1a64: hashOf,
    catalogPath,
    indexCachePath: options.indexCachePath || '',
    helperPath: () => helper,
    oodlePath: () => '',
    runHelper,
    now: () => '2026-11-08T00:00:00.000Z',
  });
  return { service, catalogPath, helper };
}

function makeWorkspace(root) {
  const workspace = path.join(root, 'project');
  fs.mkdirSync(path.join(workspace, 'ModsGoHere'), { recursive: true });
  return workspace;
}

test('safeRelative rejects traversal and absolute paths', () => {
  assert.strictEqual(safeRelative('Audio/MusicList.jsfb'), 'Audio/MusicList.jsfb');
  assert.throws(() => safeRelative('../outside.jsfb'), /Unsafe/);
  assert.throws(() => safeRelative('/etc/passwd'), /Unsafe/);
  assert.throws(() => safeRelative('C:/windows/file.jsfb'), /Unsafe/);
  assert.throws(() => safeRelative('Audio//MusicList.jsfb'), /Unsafe/);
});

test('formatCheck accepts real headers and rejects packed SDB or garbage', () => {
  assert.strictEqual(looksLikeJsfb(jsfbBytes()), true);
  assert.strictEqual(looksLikeJsfb(Buffer.from('not a jsfb at all')), false);
  assert.strictEqual(looksLikeRawSdb(rawSdbBytes()), true);
  assert.strictEqual(looksLikeRawSdb(packedSdbBytes()), false);
  assert.strictEqual(formatCheck('Audio/MusicList.jsfb', jsfbBytes()), null);
  assert.strictEqual(formatCheck('Sdb/ENG.sdb', rawSdbBytes()), null);
  assert.match(formatCheck('Sdb/ENG.sdb', packedSdbBytes()), /packed/);
  assert.match(formatCheck('Audio/MusicList.jsfb', Buffer.from('garbage bytes')), /jsfb header/);
});

test('provision extracts missing base files and writes the report outside ModsGoHere', () => {
  const root = tempDir('aurora-provision-');
  const game = makeGameFolder(root);
  const entries = [
    { relative: 'Audio/MusicList.jsfb', bytes: jsfbBytes('music') },
    { relative: 'Sdb/ENG.sdb', bytes: rawSdbBytes() },
    { relative: 'Arena/ArenaData.jsfb', bytes: jsfbBytes('arena') },
  ];
  const { service } = makeService(root, game, entries);
  const workspace = makeWorkspace(root);

  const report = service.provision({ workspaceRoot: workspace, gameFolder: game });

  assert.strictEqual(report.counts.provisioned, 3, JSON.stringify(report.counts));
  assert.strictEqual(report.counts.failed || 0, 0);
  for (const entry of entries) {
    const target = path.join(workspace, 'ModsGoHere', ...entry.relative.split('/'));
    assert.ok(fs.existsSync(target), 'missing ' + entry.relative);
    assert.strictEqual(fs.statSync(target).size, entry.bytes.length);
  }
  assert.ok(fs.existsSync(path.join(workspace, 'PROVISION-REPORT.json')));
  assert.ok(!fs.existsSync(path.join(workspace, 'ModsGoHere', 'PROVISION-REPORT.json')), 'report must stay outside the payload root');
  assert.ok(!fs.existsSync(path.join(workspace, '.aurora-provision-staging')), 'staging must be cleaned up');

  const written = JSON.parse(fs.readFileSync(path.join(workspace, 'PROVISION-REPORT.json'), 'utf8'));
  assert.strictEqual(written.schema, 'auroraforge-workspace-provision-v2');
  assert.deepStrictEqual(written.files.map((row) => row.relative).sort(), entries.map((entry) => entry.relative).sort());
  for (const row of written.files) assert.match(row.sha256, /^[0-9A-F]{64}$/);
});

test('provision keeps a differing user file unless overwrite is explicit', () => {
  const root = tempDir('aurora-provision-keep-');
  const game = makeGameFolder(root);
  const entries = [{ relative: 'Audio/MusicList.jsfb', bytes: jsfbBytes('music') }];
  const { service } = makeService(root, game, entries);
  const workspace = makeWorkspace(root);
  const target = path.join(workspace, 'ModsGoHere', 'Audio', 'MusicList.jsfb');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, Buffer.concat([jsfbBytes('edited-by-user'), Buffer.alloc(64, 0x41)]));

  const kept = service.provision({ workspaceRoot: workspace, gameFolder: game });
  assert.strictEqual(kept.counts.kept, 1);
  assert.match(fs.readFileSync(target).toString('ascii'), /edited-by-user/);

  const replaced = service.provision({ workspaceRoot: workspace, gameFolder: game, overwrite: true });
  assert.strictEqual(replaced.counts.provisioned, 1);
  assert.doesNotMatch(fs.readFileSync(target).toString('ascii'), /edited-by-user/);
});

test('provision reports missing files instead of inventing them', () => {
  const root = tempDir('aurora-provision-missing-');
  const game = makeGameFolder(root);
  const entries = [{ relative: 'Audio/MusicList.jsfb', bytes: jsfbBytes('music') }];
  const { service } = makeService(root, game, entries, {
    required: ['Audio/MusicList.jsfb', 'Rules/GameTypeData.jsfb'],
  });
  const workspace = makeWorkspace(root);
  const report = service.provision({ workspaceRoot: workspace, gameFolder: game });
  assert.strictEqual(report.counts.provisioned, 1);
  assert.strictEqual(report.counts['missing-from-game'], 1);
  assert.ok(!fs.existsSync(path.join(workspace, 'ModsGoHere', 'Rules', 'GameTypeData.jsfb')));
});

test('provision discards a payload that fails its format check', () => {
  const root = tempDir('aurora-provision-packed-');
  const game = makeGameFolder(root);
  const entries = [{ relative: 'Sdb/ENG.sdb', bytes: rawSdbBytes() }];
  const { service } = makeService(root, game, entries, { packedSdb: true });
  const workspace = makeWorkspace(root);
  const report = service.provision({ workspaceRoot: workspace, gameFolder: game });
  assert.strictEqual(report.counts.unsupported, 1);
  assert.match(report.files[0].reason, /packed/);
  assert.ok(!fs.existsSync(path.join(workspace, 'ModsGoHere', 'Sdb', 'ENG.sdb')), 'packed sdb must not be placed');
});

test('provision is idempotent for an identical file', () => {
  const root = tempDir('aurora-provision-idempotent-');
  const game = makeGameFolder(root);
  const entries = [{ relative: 'Audio/MusicList.jsfb', bytes: jsfbBytes('music') }];
  const { service } = makeService(root, game, entries);
  const workspace = makeWorkspace(root);
  service.provision({ workspaceRoot: workspace, gameFolder: game });
  const second = service.provision({ workspaceRoot: workspace, gameFolder: game });
  assert.strictEqual(second.counts.identical, 1);
  assert.strictEqual(second.counts.provisioned || 0, 0);
});

test('provision decodes the game SDB container with the bundled decoder', () => {
  const root = tempDir('aurora-provision-sdb-');
  const game = makeGameFolder(root);
  const entries = [{ relative: 'Sdb/ENG.sdb', bytes: packedSdbBytes() }];
  const toolDir = path.join(root, 'tools');
  fs.mkdirSync(toolDir, { recursive: true });
  // Stub decoder: any container becomes a valid one-record raw SDB.
  fs.writeFileSync(path.join(toolDir, 'sdb-container-2k26.js'), [
    "'use strict';",
    'module.exports = { decodeContainer: () => {',
    '  const out = Buffer.alloc(24);',
    '  out.writeUInt32LE(256, 0);',
    '  out.writeUInt32LE(1, 4);',
    '  out.writeUInt32LE(20, 8);',
    '  out.writeUInt32LE(4, 12);',
    '  out.writeUInt32LE(1, 16);',
    "  out.write('ABCD', 20, 'ascii');",
    '  return out;',
    '} };',
    '',
  ].join('\n'), 'utf8');
  const catalogPath = makeCatalog(root, ['Sdb/ENG.sdb']);
  const { helper, runHelper } = makeHelper(root);
  const service = createWorkspaceProvisionService({
    openArchive: makeOpenArchive(entries),
    fnv1a64: hashOf,
    catalogPath,
    helperPath: () => helper,
    oodlePath: () => '',
    runHelper,
    toolDir,
    now: () => '2026-11-08T00:00:00.000Z',
  });
  const workspace = makeWorkspace(root);
  const report = service.provision({ workspaceRoot: workspace, gameFolder: game });
  assert.strictEqual(report.counts.provisioned, 1, JSON.stringify(report.files));
  const written = fs.readFileSync(path.join(workspace, 'ModsGoHere', 'Sdb', 'ENG.sdb'));
  assert.strictEqual(written.readUInt32LE(0), 256, 'decoded file must be a raw SDB');
  assert.strictEqual(written.readUInt32LE(4), 1);
  assert.notDeepStrictEqual(written, packedSdbBytes(), 'container bytes must be replaced by the decoded SDB');
});

test('the archive index cache is reused for an unchanged game folder', () => {
  const root = tempDir('aurora-provision-cache-');
  const game = makeGameFolder(root);
  const entries = [{ relative: 'Audio/MusicList.jsfb', bytes: jsfbBytes('music') }];
  const cachePath = path.join(root, 'cache', 'cak-index.json');
  const catalogPath = makeCatalog(root, ['Audio/MusicList.jsfb']);
  const { helper, runHelper } = makeHelper(root);
  let opened = 0;
  const service = createWorkspaceProvisionService({
    openArchive: () => { opened++; return makeOpenArchive(entries)(); },
    fnv1a64: hashOf,
    catalogPath,
    indexCachePath: cachePath,
    helperPath: () => helper,
    oodlePath: () => '',
    runHelper,
    now: () => '2026-11-08T00:00:00.000Z',
  });
  const workspace = makeWorkspace(root);
  service.provision({ workspaceRoot: workspace, gameFolder: game });
  assert.strictEqual(opened, 1);
  const second = service.provision({ workspaceRoot: workspace, gameFolder: game });
  assert.strictEqual(opened, 1, 'second run must resolve from the cache');
  assert.strictEqual(second.counts['missing-from-game'] || 0, 0, 'cached hits must still resolve to the same file');
  assert.strictEqual(second.counts.identical, 1, 'the cached run must report the file as identical');
  assert.strictEqual(second.counts['failed'] || 0, 0);
  assert.ok(fs.existsSync(cachePath));
});

test('requiredFiles expands requiredBaseFolders from the bundled base set', () => {
  const service = createWorkspaceProvisionService({
    openArchive: () => ({ files: [], key: 0 }),
    fnv1a64: hashOf,
    catalogPath: path.join(__dirname, '..', '..', 'app', 'data', 'not-tribute-2k26.json'),
    skeletonRoot: path.join(__dirname, '..', '..', 'app', 'skeletons', '14000-base', 'BakeMe'),
  });
  const files = service.requiredFiles();
  assert.ok(files.includes('Audio/RingAnnouncer.jsfb'));
  assert.ok(files.includes('Particle/Superstar/0103.jsfb'), 'the character pyro lists must be part of the base set');
  assert.strictEqual(files.filter((file) => file.startsWith('Particle/Superstar/')).length, 382);
  assert.strictEqual(new Set(files.map((file) => file.toLowerCase())).size, files.length, 'no duplicate entries');
});

test('fetchFiles refuses to run without a game folder and target folder', () => {
  const service = createWorkspaceProvisionService({
    openArchive: () => ({ files: [], key: 0 }),
    fnv1a64: hashOf,
    catalogPath: path.join(__dirname, '..', '..', 'app', 'data', 'not-tribute-2k26.json'),
  });
  assert.throws(() => service.fetchFiles({ relativePaths: ['Textures/x.dds'] }), /game folder and a target folder/i);
});
