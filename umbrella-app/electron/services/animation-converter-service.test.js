'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const { createAnimationConverterService } = require('./animation-converter-service');

function write(file, contents = '') {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

test('converter foundry shim falls back to the shipped sl/cak-foundry resources', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-converter-foundry-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const appRoot = path.join(root, 'app');
  const userDataDir = path.join(root, 'user-data');
  const resources = path.join(root, 'resources');
  const tools = path.join(resources, 'tools');

  for (const name of ['cak-reader.js', 'cak-v93-backend.js', 'archive-repackager.js', 'cak-v99-key.js']) {
    write(path.join(root, 'electron', name), `// ${name}\n`);
  }
  write(path.join(resources, 'sl', 'cak-foundry', 'electron', 'game-versions.js'), 'module.exports = {};\n');
  write(path.join(resources, 'sl', 'cak-foundry', 'scripts', 'bake-v93-cli.js'), '// bake\n');
  write(path.join(tools, 'cak-helper', 'AuroraCakHelper.exe'), 'helper');
  write(path.join(tools, 'cak-v93', 'FTribTool.exe'), 'baker');

  const bundledToolPath = (...parts) => {
    const direct = path.join(resources, ...parts);
    if (fs.existsSync(direct)) return direct;
    return path.join(tools, ...parts);
  };
  const service = createAnimationConverterService({ appRoot, userDataDir, bundledToolPath });
  const staleShim = path.join(userDataDir, 'animation-converter', 'foundry');
  write(path.join(staleShim, 'stale.txt'), 'stale');
  const shim = service._ensureFoundryShim();

  assert.ok(shim.startsWith(path.join(userDataDir, 'animation-converter', 'foundry-')));
  assert.notStrictEqual(shim, staleShim);
  assert.ok(fs.existsSync(path.join(staleShim, 'stale.txt')));
  assert.strictEqual(fs.readFileSync(path.join(shim, 'electron', 'game-versions.js'), 'utf8'), 'module.exports = {};\n');
  assert.strictEqual(fs.readFileSync(path.join(shim, 'scripts', 'bake-v93-cli.js'), 'utf8'), '// bake\n');
  assert.ok(fs.existsSync(path.join(shim, 'app', 'tools', 'cak-helper', 'AuroraCakHelper.exe')));
  assert.ok(fs.existsSync(path.join(shim, 'app', 'tools', 'cak-v93', 'FTribTool.exe')));
});

test('conversion matrix blocks source and target pairs that are not built yet', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-converter-matrix-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const appRoot = path.join(root, 'app');
  const userDataDir = path.join(root, 'user-data');
  const matrix = {
    schema: 'aurora-forge-conversion-matrix-v1',
    sourceGames: [{ id: '2k19', label: 'WWE 2K19' }, { id: '2k20', label: 'WWE 2K20' }],
    targetGames: [{ id: '2k25', label: 'WWE 2K25' }, { id: '2k26', label: 'WWE 2K26' }],
    pairs: [
      { source: '2k19', target: '2k26', status: 'available', reason: '' },
      { source: '2k19', target: '2k25', status: 'planned', reason: 'Needs a 2K25 skeleton refresh.' },
      { source: '2k20', target: '2k26', status: 'planned', reason: 'No in-app WWE 2K20 motion decoder yet.' }
    ]
  };
  write(path.join(appRoot, 'data', 'conversion-matrix.json'), JSON.stringify(matrix));

  const service = createAnimationConverterService({ appRoot, userDataDir, bundledToolPath: () => '' });
  const sourceFolder = path.join(root, 'WWE 2K19');
  const targetFolder = path.join(root, 'WWE 2K26');
  write(path.join(sourceFolder, 'WWE2K19_x64.exe'), 'game');
  write(path.join(targetFolder, 'WWE2K26_x64.exe'), 'game');

  assert.throws(
    () => service.buildLibrary({ game19Folder: sourceFolder, game26Folder: targetFolder, outputCak: path.join(root, 'out.cak'), sourceGame: '2k19', targetGame: '2k25' }),
    /cannot build 2k19 -> 2k25 yet\. Needs a 2K25 skeleton refresh\./
  );
  assert.throws(
    () => service.buildLibrary({ game19Folder: sourceFolder, game26Folder: targetFolder, outputCak: path.join(root, 'out.cak'), sourceGame: '2k20', targetGame: '2k26' }),
    /cannot build 2k20 -> 2k26 yet\. No in-app WWE 2K20 motion decoder yet\./
  );
});
