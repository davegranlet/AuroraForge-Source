module.exports = {
  // Keep the 3.x supporter line side-by-side with the public 2.x line.
  // The 2.1.14 installer reused the old 3.x ID. Give the 3.x line its own ID
  // so both release families can be installed side by side.
  appId: 'com.vikingstudios.auroraforge.nt100.v3',
  productName: 'AuroraForge 3',
  copyright: 'Copyright © 2026 VikingStudios',
  directories: {
    app: 'build/runtime-staging',
    output: 'dist/installer',
    buildResources: 'installer'
  },
  asar: true,
  asarUnpack: ['app/tools/**'],
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: 'app/assets/img/app-icon.ico',
    artifactName: 'AuroraForge-Setup-${version}-${arch}.${ext}',
    // Authenticode when AURORA_SIGN_CERT_FILE / AURORA_SIGN_CERT_SUBJECT is set.
    ...require('./scripts/sign-windows-artifact').electronBuilderSignOptions()
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowElevation: true,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'AuroraForge 3',
    // Distinct productName/appId/shortcutName keep 3.x beside the existing 2.x install.
    runAfterFinish: true,
    deleteAppDataOnUninstall: false,
    include: 'installer.nsh'
  },
  publish: {
    provider: 'github',
    owner: 'davegranlet',
    repo: 'AuroraForge_Development_Branch',
    releaseType: 'release'
  }
};

