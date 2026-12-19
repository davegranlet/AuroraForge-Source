'use strict';

// Free Stable line: technically a 2.x release, displayed as "AuroraForge
// Stable", with its own Windows appId so it can live side-by-side with the
// 3-Series Development/Stable builds instead of replacing or sharing them.
const fs = require('node:fs');
const path = require('node:path');

const versionFile = path.join(__dirname, '2-series-version.txt');
const version = (process.env.AURORA_RELEASE_VERSION
  || (fs.existsSync(versionFile) ? fs.readFileSync(versionFile, 'utf8').trim() : '')
  || '2.3.3');
if (!/^2\.\d+\.\d+$/.test(version)) {
  throw new Error(`2-Series version must be 2.x.y, got ${JSON.stringify(version)}`);
}

module.exports = {
  appId: 'com.vikingstudios.auroraforgent100.stable',
  productName: 'AuroraForge Stable',
  copyright: 'Copyright Ac 2026 VikingStudios',
  directories: {
    app: 'build/runtime-staging',
    output: 'dist/2-series-installer',
    buildResources: 'installer'
  },
  extraMetadata: {
    version,
    productName: 'AuroraForge Stable'
  },
  asar: true,
  asarUnpack: ['app/tools/**'],
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: 'app/assets/img/app-icon.ico',
    artifactName: 'AuroraForge-NT100-Setup-${version}-${arch}.${ext}',
    // Authenticode when AURORA_SIGN_CERT_FILE / AURORA_SIGN_CERT_SUBJECT is set;
    // empty otherwise so a machine without a certificate still builds.
    ...require('./scripts/sign-windows-artifact').electronBuilderSignOptions()
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowElevation: true,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'AuroraForge Stable',
    runAfterFinish: true,
    deleteAppDataOnUninstall: false,
    include: 'installer.nsh'
  },
  publish: {
    provider: 'github',
    owner: 'davegranlet',
    repo: 'AuroraForge-FREE-Stable',
    releaseType: 'release'
  }
};
