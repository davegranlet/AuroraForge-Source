'use strict';
// Copies the current free loader builds into the app so Setup can install and repair
// them without a separate download: WWE 2K26 (wwe26-loader) and WWE 2K25 (wwe2k25-loader).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const appRoot = path.resolve(__dirname, '..');
const repo = path.resolve(appRoot, '..');

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function packageLoader({ version, product, target, sources }) {
  const files = [];
  for (const [source, relative] of sources) {
    if (!fs.existsSync(source)) throw new Error(`Loader build artifact is missing: ${source}. Build the loader first.`);
    const destination = path.join(target, ...relative.split('/'));
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
    files.push({ relativePath: relative, sha256: sha256(destination), size: fs.statSync(destination).size });
  }
  fs.writeFileSync(path.join(target, 'manifest.json'), JSON.stringify({
    schema: 'aurora-forge-app-loader-bundle-v1',
    product,
    loaderVersion: version,
    files
  }, null, 2) + '\n', 'utf8');
  console.log(`App loader bundle ${product} ${version}: ${files.length} files in ${target}`);
}

const release = JSON.parse(fs.readFileSync(path.join(appRoot, 'loader-version.json'), 'utf8'));
const build26 = path.join(repo, 'loaders', 'Secure-DataCtrlLink-WWE2K26', 'build');
packageLoader({
  version: release.version,
  product: release.product || 'wwe26-loader',
  target: path.join(appRoot, 'app', 'tools', 'wwe26-loader'),
  sources: [
    [path.join(build26, 'dinput8.dll'), 'dinput8.dll'],
    [path.join(build26, 'plugins', 'AuroraForge.CAKModLoader.ftrib'), 'plugins/AuroraForge.CAKModLoader.ftrib'],
    [path.join(build26, 'plugins', 'AuroraForge.CustomMusicLoader.ftrib'), 'plugins/AuroraForge.CustomMusicLoader.ftrib']
  ]
});

const release25 = JSON.parse(fs.readFileSync(path.join(appRoot, 'loader-version-2k25.json'), 'utf8'));
const core25 = path.join(repo, 'loaders', 'Secure-DataCtrlLink-WWE2K25', 'build');
const addon25 = path.join(repo, 'loaders', 'Aurora-Forge-CAK-Mod-Loader-WWE2K25', 'build');
packageLoader({
  version: release25.version,
  product: release25.product || 'wwe2k25-loader',
  target: path.join(appRoot, 'app', 'tools', 'wwe2k25-loader'),
  sources: [
    [path.join(core25, 'dinput8.dll'), 'dinput8.dll'],
    [path.join(addon25, 'AuroraForge.CAKModLoader.ftrib'), 'plugins/AuroraForge.CAKModLoader.ftrib'],
    [path.join(core25, 'plugins', 'AuroraForge.CustomMusicLoader.ftrib'), 'plugins/AuroraForge.CustomMusicLoader.ftrib']
  ]
});
