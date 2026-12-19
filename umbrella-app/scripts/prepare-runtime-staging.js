const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const staging = path.join(root, 'build', 'runtime-staging');
if (process.env.AURORA_SKIP_TOOL_SYNC !== '1') {
  // Fail closed: a stale canonical scanner must never be allowed to replace the
  // fixed generated copy. No warn-and-continue path here.
  require('./sync-current-tools');
  // Refresh the loader files the app installs from Setup.
  require('./prepare-app-loader-assets');
}
function remove(target) {
  if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
}

const GENERATED_DIRS = new Set(['obj', 'bin', 'node_modules', 'target', '.vs', '__pycache__']);

function copyDir(src, dest, skip) {
  if (!fs.existsSync(src)) throw new Error(`Missing source directory: ${src}`);
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || /^HideCtrlData\.hidelink\.jsfb$/i.test(entry.name)) continue;
    // Owner key material is installed locally under ProgramData and must never
    // be staged into a package or source archive.
    if (/^(?:owner\.key|owner-private\.pem|owner-public\.pem)$/i.test(entry.name)) continue;
    if (entry.isDirectory() && GENERATED_DIRS.has(entry.name)) continue;
    // The tool library is shipped as an extra resource (resources/sl) instead
    // of inside app.asar.unpacked so its short paths stay short on disk.
    if (path.resolve(src) === path.join(root, 'app', 'tools') && entry.name === 'sl') continue;
    // Free release: the retired standalone converter preview carries its own
    // Patreon gate, so it is not shipped. The in-app converter is canonical.
    if (path.resolve(src) === path.join(root, 'app', 'tools') && entry.name === 'animation-converter') continue;
    if (skip && skip.has(entry.name)) continue;
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to, skip);
    else fs.copyFileSync(from, to);
  }
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function assertNoProtectedAssets(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) assertNoProtectedAssets(full);
    else if (/^HideCtrlData\.hidelink\.jsfb$/i.test(entry.name)) {
      throw new Error(`Protected asset must not be staged: ${full}`);
    }
  }
}

remove(staging);
remove(path.join(root, 'build', 'library'));
fs.mkdirSync(staging, { recursive: true });

copyDir(path.join(root, 'app'), path.join(staging, 'app'));
copyDir(path.join(root, 'electron'), path.join(staging, 'electron'));
copyDir(path.join(root, '..', 'animation', 'tools'), path.join(staging, 'app', 'tools', 'entry-studio', 'tools'), new Set(['__pycache__', 'ghidra', 'append-hide-ctrl-entry.js', 'append-hide-ctrl-entry.test.js']));

// Validate the staged copy itself. The canonical animation/tools copy wins in
// the staging tree, so a stale/corrupted canonical must abort the build.
try {
  require('./scanner-source-contract').assertStagedScanner(path.join(root, '..'), staging);
} catch (error) {
  remove(staging);
  throw error;
}

const foundrySource = [
  path.join(root, '..', 'cak-foundry'),
  path.join(root, '..', '..', 'cak-foundry')
].find((candidate) => fs.existsSync(path.join(candidate, 'scripts', 'bake-v93-cli.js')));
if (!foundrySource) throw new Error('CAK Foundry source was not found for the in-app converter bake');
const converterFoundry = path.join(staging, 'app', 'tools', 'converter-foundry');
fs.mkdirSync(path.join(converterFoundry, 'electron'), { recursive: true });
fs.mkdirSync(path.join(converterFoundry, 'scripts'), { recursive: true });
fs.copyFileSync(path.join(foundrySource, 'electron', 'game-versions.js'), path.join(converterFoundry, 'electron', 'game-versions.js'));
fs.copyFileSync(path.join(foundrySource, 'scripts', 'bake-v93-cli.js'), path.join(converterFoundry, 'scripts', 'bake-v93-cli.js'));

const pkg = readJson(path.join(root, 'package.json'));
const runtimeVersion = process.env.AURORA_RELEASE_VERSION || pkg.version;
const is2Series = /^2\./.test(runtimeVersion);
const runtimeProductName = is2Series ? 'AuroraForge Stable' : 'AuroraForge NT100 3';
const runtimePackage = {
  name: is2Series ? 'auroraforge-nt100-stable' : pkg.name,
  productName: runtimeProductName,
  version: runtimeVersion,
  description: 'Portable runtime for AuroraForge NT100.',
  main: 'electron/main.js',
  private: true,
  license: pkg.license || 'UNLICENSED'
};

fs.writeFileSync(path.join(staging, 'package.json'), JSON.stringify(runtimePackage, null, 2) + '\n');

if (/^2\./.test(runtimeVersion)) {
  // Brand every shipped workbench page for the free channel. The source pages
  // remain untouched so the separate 3-Series build keeps its own identity.
  const appDir = path.join(staging, 'app');
  const textFiles = [];
  function collectText(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'tools') collectText(file);
      } else if (/\.(?:html|js|json)$/i.test(entry.name)) textFiles.push(file);
    }
  }
  collectText(appDir);
  function brandText(value) {
    return value.replace(/AuroraForge NT100 3(?![\d.])/g, 'AuroraForge Stable')
      .replace(/AuroraForge NT100 3\.0a/gi, `AuroraForge Stable ${runtimeVersion}`)
      .replace(/3\.0a workspace/gi, 'Stable workspace')
      .replace(/3\.0a access/gi, 'Stable access')
      .replace(/3\.0a/gi, 'Stable')
      .replace(/3\.0\.\d+/g, runtimeVersion)
      .replaceAll(pkg.version, runtimeVersion)
      .replace(/2\.1\.14/g, runtimeVersion)
      .replace(/VERIFIED ALPHA/g, 'FREE RELEASE')
      .replace(/Verified Alpha/g, 'Free Release')
      .replace(/Patreon \+ Discord required/g, 'No membership required')
      .replace(/Patreon and Discord verifier is back/gi, 'free release is available')
      .replace(/access to the compiled 2-Series build is verified through Patreon and the linked Discord VIP role/gi, 'the 2-Series build is free to use')
      .replace(/The 2-Series source is not published yet[^<.]*/gi, 'The 2-Series source is published')
      .replace(/Sign in with Patreon to verify your 2-Series access\./g, 'The 2-Series app is free to use.');
  }
  for (const file of textFiles) {
    const original = fs.readFileSync(file, 'utf8');
    const branded = brandText(original);
    if (branded !== original) fs.writeFileSync(file, branded, 'utf8');
  }

  // The free line now ships the same layout and feature set as the current source.
  // Only the edition label differs; no page is replaced with a frozen snapshot.

  const faq = path.join(appDir, 'faq.html');
  if (fs.existsSync(faq)) {
    let html = fs.readFileSync(faq, 'utf8');
    html = html.replace(/<section class="ai-panel app-panel"><h2>Is it free\?<\/h2>.*?<\/section>/s, `<section class="ai-panel app-panel"><h2>Is it free?</h2><p>Yes. AuroraForge NT100 ${runtimeVersion} is free to use. No Patreon tier and no Discord role are required.</p></section>`)
      .replace(/<section class="ai-panel app-panel"><h2>Do I need Patreon\?<\/h2>.*?<\/section>/s, '<section class="ai-panel app-panel"><h2>Do I need Patreon?</h2><p>No. Patreon and Discord are optional and are not required to use the free app or loaders.</p></section>')
      .replace(/<section class="ai-panel app-panel"><h2>What is new in [^<]*\?<\/h2>.*?<\/section>/s, `<section class="ai-panel app-panel"><h2>What is in this release?</h2><p>${runtimeVersion} carries the current editors, archive tools and animation workflows. Check each editor for its supported operations.</p></section>`)
      .replace(/<section class="ai-panel app-panel"><h2>Who makes AuroraForge NT100\?<\/h2>.*?<\/section>/s, '<section class="ai-panel app-panel"><h2>Who makes AuroraForge NT100?</h2><p>AuroraForge is built by a modder under VikingStudios. This build is free to use.</p></section>')
      .replace(/<section class="ai-panel app-panel"><h2>Is the source available\?<\/h2>.*?<\/section>/s, `<section class="ai-panel app-panel"><h2>Is the source available?</h2><p>This release is distributed as a compiled build; source is not included with it. Third-party components retain their own licenses.</p></section>`)
      .replace(/<section class="ai-panel app-panel"><h2>Is it open source\?<\/h2>.*?<\/section>/s, '<section class="ai-panel app-panel"><h2>Is it open source?</h2><p>The app is free to use. Source is not included with this release. Third-party components retain their own licenses.</p></section>');
    fs.writeFileSync(faq, html, 'utf8');
  }
  const configFiles = [
    path.join(staging, 'app', 'config', 'app-config.json'),
    path.join(staging, 'app', 'app-manifest.json')
  ];
  for (const file of configFiles) {
    if (!fs.existsSync(file)) continue;
    const config = readJson(file);
    config.release = '2-Series';
    config.releaseTitle = 'Stable';
    if (config.distributionGoal) config.distributionGoal = 'windows_x64_setup_and_linux_x64_tar_gz';
    fs.writeFileSync(file, JSON.stringify(config, null, 2) + '\n', 'utf8');
  }
  const about = path.join(staging, 'app', 'about.html');
  if (fs.existsSync(about)) {
    let html = fs.readFileSync(about, 'utf8');
    html = html.replaceAll('3.0a', '2-Series').replaceAll('v3.0.2', `v${runtimeVersion}`)
      .replace('Access uses an active Patreon tier plus the linked Discord VIP role.', 'No Patreon tier or Discord role is required.')
      .replace('Inside the editors there are no artificial feature limits or crippled exports; access to the compiled build is verified through Patreon and Discord.', 'Inside the editors there are no artificial feature limits or crippled exports, and the app does not require Patreon or Discord.')
      .replace(/<p><strong>Support model:<\/strong>[\s\S]*?<\/p>/s, '<p><strong>Support model:</strong> AuroraForge NT100 is free to use. Patreon and Discord are optional and are not required to mod.</p>')
      .replace(/<p>Public source archives are available now[\s\S]*?<\/p>/s, '<p>This release is distributed as a compiled build; source is not included with it. The Character Viewer uses Three.js, OBJLoader, and OrbitControls under the MIT License. The DDS Converter includes Microsoft DirectXTex <code>texconv.exe</code> under the MIT License. Required third-party license notices are included with the app.</p>')
      .replace(/<span>Every completed major update remains usable;[\s\S]*?<\/span>/s, '<span>Every completed major update remains usable; the free build needs no membership.</span>')
      .replace(/<span>Main app, tools, loaders, and one-off utilities have public[\s\S]*?<\/span>/s, '<span>This release is distributed as a compiled build; source is not included with it.</span>');
    fs.writeFileSync(about, html, 'utf8');
  }
}

const runtimeReadme = [
  'AuroraForge NT100',
  'Portable runtime staging folder.',
  '',
  'Generated automatically for packaging the portable Windows or Linux app.'
].join('\n');

fs.writeFileSync(path.join(staging, 'README_RUNTIME_STAGING.txt'), runtimeReadme + '\n');

assertNoProtectedAssets(staging);

// Every helper the app shells out to must be in the package. A source archive does not
// carry compiled binaries, so a build from one silently shipped without them and the
// feature failed at the point of use instead of at build time.
const REQUIRED_TOOLS = [
  'app/tools/cak-helper/AuroraCakHelper.exe',
  'app/tools/cak-v93/FTribTool.exe',
  'app/tools/texconv/texconv.exe',
  'app/tools/pac19-helper/AuroraPac19Helper.exe',
  'app/tools/wwe2k25-loader/dinput8.dll',
  'app/tools/ffmpeg/ffmpeg.exe'
];
const missingTools = REQUIRED_TOOLS.filter((relative) => !fs.existsSync(path.join(staging, ...relative.split('/'))));
if (missingTools.length) {
  throw new Error('Runtime staging is missing required tools: ' + missingTools.join(', '));
}

console.log('Runtime staging prepared: ' + staging);
